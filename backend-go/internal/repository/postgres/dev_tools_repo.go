package postgres

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// --- Super Admin Console (role_id = 99): frmEntryUpdate, frmQueryConsole, & PerformResetData ---

// ListAppVersions ports frmEntryUpdate.vb LoadHistoryData (public.t_app_version).
func (r *BackofficeRepository) ListAppVersions(ctx context.Context) ([]domain.AppVersionRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			id,
			COALESCE(version_number, ''),
			version_code::bigint,
			COALESCE(download_url, ''),
			COALESCE(release_note, ''),
			COALESCE(is_mandatory, false),
			COALESCE(is_active, true),
			COALESCE(TO_CHAR(release_date AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'), ''),
			COALESCE(created_by, '')
		FROM public.t_app_version
		ORDER BY release_date DESC NULLS LAST, id DESC
	`)
	if err != nil {
		return nil, fmt.Errorf("list app versions: %w", err)
	}
	defer rows.Close()

	items := make([]domain.AppVersionRow, 0)
	for rows.Next() {
		var v domain.AppVersionRow
		if err := rows.Scan(
			&v.ID, &v.VersionNumber, &v.VersionCode,
			&v.DownloadURL, &v.ReleaseNote,
			&v.IsMandatory, &v.IsActive,
			&v.ReleaseDate, &v.CreatedBy,
		); err != nil {
			return nil, err
		}
		items = append(items, v)
	}
	return items, rows.Err()
}

// CreateAppVersion ports frmEntryUpdate.vb btnSave (registers a new release in public.t_app_version).
func (r *BackofficeRepository) CreateAppVersion(ctx context.Context, in domain.AppVersionUpsertInput, actor, machine string) (*domain.AppVersionRow, error) {
	ver := clampUTF8(strings.TrimSpace(in.VersionNumber), 20)
	dlURL := strings.TrimSpace(in.DownloadURL)
	if ver == "" || dlURL == "" {
		return nil, fmt.Errorf("%w: nomor versi dan URL download wajib diisi", domain.ErrInvalidInput)
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var dup bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_app_version WHERE LOWER(BTRIM(version_number)) = LOWER($1))`, ver).Scan(&dup)
		if dup {
			return fmt.Errorf("%w: versi %s sudah terdaftar di riwayat rilis", domain.ErrInvalidInput, ver)
		}
		_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) + 1 FROM public.t_app_version`).Scan(&savedID)
		_, err := tx.Exec(ctx, `
			INSERT INTO public.t_app_version (
				id, version_number, version_code, download_url, release_note,
				is_mandatory, is_active, release_date, created_by
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), $8)
		`, savedID, ver, in.VersionCode, dlURL, strings.TrimSpace(in.ReleaseNote), in.IsMandatory, isActive, truncateString(actor, 50))
		return err
	})
	if err != nil {
		return nil, err
	}

	_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
		EventCategory: "MAINTENANCE",
		Username:      actor,
		MachineName:   machine,
		ModuleName:    "Manajemen Updater (frmEntryUpdate)",
		Description:   fmt.Sprintf("Rilis versi baru %s (mandatory=%v) -> %s", ver, in.IsMandatory, dlURL),
	})

	all, err := r.ListAppVersions(ctx)
	if err != nil {
		return nil, err
	}
	for i := range all {
		if all[i].ID == savedID {
			return &all[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) UpdateAppVersionFlags(ctx context.Context, id int64, isActive, isMandatory *bool) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_app_version
		SET is_active = COALESCE($2, is_active),
		    is_mandatory = COALESCE($3, is_mandatory)
		WHERE id = $1
	`, id, isActive, isMandatory)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func stripLeadingSQLComments(raw string) string {
	s := strings.TrimSpace(raw)
	for {
		if strings.HasPrefix(s, "--") {
			if nl := strings.IndexByte(s, '\n'); nl >= 0 {
				s = strings.TrimSpace(s[nl+1:])
				continue
			}
			return ""
		}
		if strings.HasPrefix(s, "/*") {
			if end := strings.Index(s, "*/"); end >= 0 {
				s = strings.TrimSpace(s[end+2:])
				continue
			}
			return ""
		}
		break
	}
	return s
}

func isReadOnlySQL(cleaned string) bool {
	fields := strings.Fields(cleaned)
	if len(fields) == 0 {
		return true
	}
	first := strings.ToUpper(fields[0])
	switch first {
	case "SELECT", "SHOW", "EXPLAIN", "VALUES", "TABLE":
		upper := strings.ToUpper(cleaned)
		if strings.Contains(upper, " INTO ") && first == "SELECT" {
			return false
		}
		return true
	case "WITH":
		upper := strings.ToUpper(cleaned)
		for _, kw := range []string{"INSERT ", "UPDATE ", "DELETE ", "TRUNCATE ", "DROP ", "ALTER ", "CREATE "} {
			if strings.Contains(upper, kw) {
				return false
			}
		}
		return true
	default:
		return false
	}
}

func formatSQLCellValue(v any) any {
	if v == nil {
		return nil
	}
	switch val := v.(type) {
	case time.Time:
		return val.Format("2006-01-02 15:04:05")
	case []byte:
		return string(val)
	case [16]byte:
		return fmt.Sprintf("%x", val[:])
	default:
		return val
	}
}

func isDevDangerToolsEnabled() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv("ALLOW_DEV_DANGER_TOOLS")), "true")
}

// ExecuteDeveloperSQL ports frmQueryConsole.vb btnExecute_Click strictly for Developer (role_id = 99).
func (r *BackofficeRepository) ExecuteDeveloperSQL(ctx context.Context, in domain.QueryConsoleRequest, actor, machine string) (*domain.QueryConsoleResult, error) {
	cleaned := stripLeadingSQLComments(in.SQL)
	if cleaned == "" {
		return nil, fmt.Errorf("%w: perintah SQL tidak boleh kosong", domain.ErrInvalidInput)
	}

	upper := strings.ToUpper(cleaned)
	for _, forbidden := range []string{
		"DROP DATABASE", "DROP SCHEMA PUBLIC", "ALTER SYSTEM", "COPY ", "PG_READ_SERVER_FILES",
		"TRUNCATE TABLE T_USER", "TRUNCATE T_USER", "TRUNCATE PUBLIC.T_USER", "DROP TABLE T_USER", "DROP TABLE PUBLIC.T_USER",
	} {
		if strings.Contains(upper, forbidden) {
			return nil, fmt.Errorf("%w: perintah %s diblokir demi keamanan inti sistem", domain.ErrForbidden, forbidden)
		}
	}

	maxRows := in.MaxRows
	if maxRows <= 0 || maxRows > 1000 {
		maxRows = 500
	}

	readMode := isReadOnlySQL(cleaned)
	if !readMode && !in.AllowWrite {
		return nil, fmt.Errorf("%w: query ini mengandung perintah modifikasi data (DML/DDL). Aktifkan konfirmasi eksekusi tulis terlebih dahulu", domain.ErrInvalidInput)
	}
	if !readMode && !isDevDangerToolsEnabled() {
		return nil, fmt.Errorf("%w: eksekusi SQL tulis (DML/DDL) dinonaktifkan di lingkungan ini (set ALLOW_DEV_DANGER_TOOLS=true hanya saat maintenance)", domain.ErrForbidden)
	}

	qCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	start := time.Now()
	res := &domain.QueryConsoleResult{
		Columns: []string{},
		Rows:    [][]any{},
	}

	if readMode {
		res.Mode = "READ"
		err := database.WithTx(qCtx, r.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
			rows, err := tx.Query(qCtx, in.SQL)
			if err != nil {
				return err
			}
			defer rows.Close()

			descs := rows.FieldDescriptions()
			cols := make([]string, len(descs))
			for i, d := range descs {
				cols[i] = string(d.Name)
			}
			res.Columns = cols

			for rows.Next() {
				if len(res.Rows) >= maxRows {
					res.Truncated = true
					break
				}
				vals, vErr := rows.Values()
				if vErr != nil {
					return vErr
				}
				formatted := make([]any, len(vals))
				for i, cell := range vals {
					formatted[i] = formatSQLCellValue(cell)
				}
				res.Rows = append(res.Rows, formatted)
			}
			res.CommandTag = rows.CommandTag().String()
			return rows.Err()
		})
		res.DurationMs = time.Since(start).Milliseconds()
		if err != nil {
			_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
				EventCategory: "ERROR",
				Username:      actor,
				MachineName:   machine,
				ModuleName:    "frmQueryConsole_Execute",
				Description:   "SQL Read Error",
				ErrorMessage:  err.Error(),
				StackTrace:    truncateString(cleaned, 500),
			})
			return nil, fmt.Errorf("%w: SQL Error: %v", domain.ErrInvalidInput, err)
		}
		res.RowCount = len(res.Rows)
		snippet := cleaned
		if len(snippet) > 80 {
			snippet = snippet[:80] + "..."
		}
		_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
			EventCategory: "SQL_READ",
			Username:      actor,
			MachineName:   machine,
			ModuleName:    "SQL Query Console (frmQueryConsole)",
			Description:   fmt.Sprintf("Run SELECT (%d rows, %dms): %s", res.RowCount, res.DurationMs, snippet),
		})
		return res, nil
	}

	res.Mode = "WRITE"
	err := database.WithTx(qCtx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		tag, execErr := tx.Exec(qCtx, in.SQL)
		if execErr != nil {
			return execErr
		}
		res.AffectedRows = tag.RowsAffected()
		res.CommandTag = tag.String()
		return nil
	})
	res.DurationMs = time.Since(start).Milliseconds()
	if err != nil {
		_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
			EventCategory: "ERROR",
			Username:      actor,
			MachineName:   machine,
			ModuleName:    "frmQueryConsole_Execute",
			Description:   "SQL Write Error",
			ErrorMessage:  err.Error(),
			StackTrace:    truncateString(cleaned, 1000),
		})
		return nil, fmt.Errorf("%w: SQL Error: %v", domain.ErrInvalidInput, err)
	}

	_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
		EventCategory: "SQL_EXECUTE_DANGER",
		Username:      actor,
		MachineName:   machine,
		ModuleName:    "SQL Query Console (frmQueryConsole)",
		Description:   fmt.Sprintf("Run DML (%s, affected=%d): %s", res.CommandTag, res.AffectedRows, truncateString(cleaned, 1500)),
	})
	return res, nil
}

func (r *BackofficeRepository) countTableIfExists(ctx context.Context, tableName string) domain.TableRowCount {
	info := domain.TableRowCount{TableName: tableName}
	var reg *string
	if err := r.pool.QueryRow(ctx, `SELECT to_regclass($1)::text`, "public."+tableName).Scan(&reg); err != nil || reg == nil || *reg == "" {
		return info
	}
	info.Exists = true
	_ = r.pool.QueryRow(ctx, fmt.Sprintf(`SELECT COUNT(*) FROM public.%s`, pgx.Identifier{tableName}.Sanitize())).Scan(&info.RowCount)
	return info
}

// PreviewResetTransactionData inspects live row counts of transactional vs master tables before any reset.
func (r *BackofficeRepository) PreviewResetTransactionData(ctx context.Context) (*domain.ResetTransactionsPreview, error) {
	txTables := []string{"t_penjualan_detail", "t_penjualan_header", "t_penjualan", "t_stok_kartu", "t_stok_mutasi"}
	masterTables := []string{"t_produk", "t_user", "t_user_role", "t_customer", "t_menu", "t_pameran"}

	out := &domain.ResetTransactionsPreview{
		TransactionTables: make([]domain.TableRowCount, 0, len(txTables)),
		ProtectedTables:   make([]domain.TableRowCount, 0, len(masterTables)),
	}
	for _, t := range txTables {
		out.TransactionTables = append(out.TransactionTables, r.countTableIfExists(ctx, t))
	}
	for _, t := range masterTables {
		out.ProtectedTables = append(out.ProtectedTables, r.countTableIfExists(ctx, t))
	}
	return out, nil
}

// ResetTransactionData ports frmMDI.vb PerformResetData() with real Super Admin password verification & audit log.
func (r *BackofficeRepository) ResetTransactionData(ctx context.Context, superAdminUserID int64, in domain.ResetTransactionsInput, actor, machine string) ([]string, error) {
	if !isDevDangerToolsEnabled() {
		return nil, fmt.Errorf("%w: Reset Transaksi dinonaktifkan demi keamanan produksi (set ALLOW_DEV_DANGER_TOOLS=true hanya saat maintenance)", domain.ErrForbidden)
	}

	if strings.TrimSpace(in.ConfirmPhrase) != "RESET TRANSAKSI" {
		return nil, fmt.Errorf("%w: ketik tepat frasa konfirmasi 'RESET TRANSAKSI'", domain.ErrInvalidInput)
	}

	var pwHash, pwLegacy *string
	var roleID int64
	err := r.pool.QueryRow(ctx, `
		SELECT password_hash, password, COALESCE(role_id, 0)
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, fmt.Sprintf("%d", superAdminUserID)).Scan(&pwHash, &pwLegacy, &roleID)
	if err != nil {
		return nil, domain.ErrInvalidCredentials
	}
	if roleID != domain.RoleIDDeveloper {
		return nil, domain.ErrForbidden
	}
	if !verifyStoredPassword(strings.TrimSpace(in.Password), pwHash, pwLegacy) {
		return nil, fmt.Errorf("%w: password Super Admin tidak sesuai", domain.ErrInvalidCredentials)
	}

	candidates := []string{"t_penjualan_detail", "t_penjualan_header", "t_stok_kartu", "t_stok_mutasi"}
	existing := make([]string, 0, len(candidates))
	quoted := make([]string, 0, len(candidates))
	for _, t := range candidates {
		var reg *string
		if qErr := r.pool.QueryRow(ctx, `SELECT to_regclass($1)::text`, "public."+t).Scan(&reg); qErr == nil && reg != nil && *reg != "" {
			existing = append(existing, t)
			quoted = append(quoted, "public."+pgx.Identifier{t}.Sanitize())
		}
	}
	if len(quoted) > 0 {
		sqlStmt := fmt.Sprintf("TRUNCATE TABLE %s RESTART IDENTITY CASCADE", strings.Join(quoted, ", "))
		if err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			_, execErr := tx.Exec(ctx, sqlStmt)
			return execErr
		}); err != nil {
			return nil, fmt.Errorf("reset transaction tables: %w", err)
		}
	}

	_ = r.InsertSystemLog(ctx, domain.SystemLogInsertInput{
		EventCategory: "MAINTENANCE",
		Username:      actor,
		MachineName:   machine,
		ModuleName:    "Super Admin Console (ACTION_RESET)",
		Description:   fmt.Sprintf("RESET TRANSACTION DATA dieksekusi oleh Super Admin. Tabel dibersihkan: %v", existing),
	})

	return existing, nil
}
