package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func timeNowYYMM() string {
	return time.Now().Format("0601")
}

// --- Company Setup CRUD (t_org_tenant, t_org_entity, t_org_branch) ---

func (r *BackofficeRepository) UpsertTenant(ctx context.Context, in domain.TenantUpsertInput, actor string) (*domain.OrgTenantOption, error) {
	code := strings.TrimSpace(in.TenantCode)
	name := strings.TrimSpace(in.TenantName)
	curr := strings.TrimSpace(in.BaseCurrencyCode)
	if curr == "" {
		curr = "IDR"
	}
	brandName := strings.TrimSpace(in.BrandName)
	appTitle := strings.TrimSpace(in.AppTitle)
	appSubtitle := strings.TrimSpace(in.AppSubtitle)
	logoURL := strings.TrimSpace(in.LogoURL)
	themeMode := normalizeThemeMode(in.DefaultThemeMode)
	themePreset := normalizeThemePreset(in.DefaultThemePreset)
	primaryColor := strings.TrimSpace(in.PrimaryColor)

	var id int64
	if in.TenantID > 0 {
		id = in.TenantID
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_org_tenant
			SET tenant_code = $2, tenant_name = $3, tenant_type = NULLIF($4, ''),
			    base_currency_code = $5, brand_name = NULLIF($6, ''), legal_name = NULLIF($7, ''),
			    is_active = $8, logo_url = COALESCE(NULLIF($9, ''), logo_url),
			    app_title = NULLIF($10, ''), app_subtitle = NULLIF($11, ''),
			    default_theme_mode = $12, default_theme_preset = $13,
			    primary_color = NULLIF($14, ''),
			    updated_by = $15, updated_at = NOW()
			WHERE tenant_id = $1
		`, id, code, name, strings.TrimSpace(in.TenantType), curr, brandName, strings.TrimSpace(in.LegalName),
			in.IsActive, logoURL, appTitle, appSubtitle, themeMode, themePreset, primaryColor, truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_org_tenant: %w", err)
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_org_tenant (
				tenant_code, tenant_name, tenant_type, base_currency_code, brand_name, legal_name,
				is_active, logo_url, app_title, app_subtitle, default_theme_mode, default_theme_preset,
				primary_color, created_by, created_at
			)
			VALUES (
				$1, $2, NULLIF($3, ''), $4, NULLIF($5, ''), NULLIF($6, ''),
				$7, COALESCE(NULLIF($8, ''), '/syaamil-group-logo.svg'), NULLIF($9, ''), NULLIF($10, ''),
				$11, $12, NULLIF($13, ''), $14, NOW()
			)
			RETURNING tenant_id
		`, code, name, strings.TrimSpace(in.TenantType), curr, brandName, strings.TrimSpace(in.LegalName),
			in.IsActive, logoURL, appTitle, appSubtitle, themeMode, themePreset, primaryColor, truncateString(actor, 50)).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_org_tenant: %w", err)
		}
	}
	return &domain.OrgTenantOption{
		TenantID:           id,
		TenantCode:         code,
		TenantName:         name,
		BrandName:          brandName,
		BaseCurrencyCode:   curr,
		LogoURL:            logoURL,
		AppTitle:           appTitle,
		AppSubtitle:        appSubtitle,
		DefaultThemeMode:   themeMode,
		DefaultThemePreset: themePreset,
		PrimaryColor:       primaryColor,
	}, nil
}

func (r *BackofficeRepository) UpsertEntity(ctx context.Context, in domain.EntityUpsertInput, actor string) (*domain.OrgEntityOption, error) {
	code := strings.TrimSpace(in.EntityCode)
	name := strings.TrimSpace(in.EntityName)
	curr := strings.TrimSpace(in.BaseCurrencyCode)
	if curr == "" {
		curr = "IDR"
	}
	var id int64
	if in.EntityID > 0 {
		id = in.EntityID
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_org_entity
			SET tenant_id = $2, entity_code = $3, entity_name = $4, legal_name = NULLIF($5, ''),
			    npwp = NULLIF($6, ''), base_currency_code = $7, is_active = $8, updated_by = $9, updated_at = NOW()
			WHERE entity_id = $1
		`, id, in.TenantID, code, name, strings.TrimSpace(in.LegalName), strings.TrimSpace(in.NPWP), curr, in.IsActive, truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_org_entity: %w", err)
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_org_entity (tenant_id, entity_code, entity_name, legal_name, npwp, base_currency_code, is_active, created_by, created_at)
			VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6, $7, $8, NOW())
			RETURNING entity_id
		`, in.TenantID, code, name, strings.TrimSpace(in.LegalName), strings.TrimSpace(in.NPWP), curr, in.IsActive, truncateString(actor, 50)).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_org_entity: %w", err)
		}
	}
	return &domain.OrgEntityOption{EntityID: id, TenantID: in.TenantID, EntityCode: code, EntityName: name}, nil
}

func (r *BackofficeRepository) UpsertBranch(ctx context.Context, in domain.BranchUpsertInput, actor string) (*domain.OrgBranchOption, error) {
	code := strings.TrimSpace(in.BranchCode)
	name := strings.TrimSpace(in.BranchName)
	var id int64
	if in.BranchID > 0 {
		id = in.BranchID
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_org_branch
			SET entity_id = $2, branch_code = $3, branch_name = $4, branch_type = NULLIF($5, ''),
			    cost_center_code = NULLIF($6, ''), is_active = $7, updated_by = $8, updated_at = NOW()
			WHERE branch_id = $1
		`, id, in.EntityID, code, name, strings.TrimSpace(in.BranchType), strings.TrimSpace(in.CostCenterCode), in.IsActive, truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_org_branch: %w", err)
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_org_branch (entity_id, branch_code, branch_name, branch_type, cost_center_code, is_active, created_by, created_at)
			VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6, $7, NOW())
			RETURNING branch_id
		`, in.EntityID, code, name, strings.TrimSpace(in.BranchType), strings.TrimSpace(in.CostCenterCode), in.IsActive, truncateString(actor, 50)).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_org_branch: %w", err)
		}
	}
	return &domain.OrgBranchOption{BranchID: id, EntityID: in.EntityID, BranchCode: code, BranchName: name}, nil
}

// --- Customers, Categories, Suppliers, Banks, Payment Methods & Terminals ---

func (r *BackofficeRepository) ListCustomers(ctx context.Context, q string, limit int) ([]domain.Customer, error) {
	if limit <= 0 {
		limit = 500
	} else if limit > 5000 {
		limit = 5000
	}
	like := "%" + strings.TrimSpace(q) + "%"
	rows, err := r.pool.Query(ctx, `
		SELECT `+customerSelectColumns+`
		FROM public.t_customer c
		LEFT JOIN public.t_customer_membership cm ON cm.customer_id = c.customer_id
		LEFT JOIN public.t_membership m ON m.membership_id = cm.membership_id
		WHERE $1 = '' OR c.kode_customer ILIKE $2 OR c.nama_customer ILIKE $2 OR COALESCE(c.telepon_customer, '') ILIKE $2
		ORDER BY c.nama_customer ASC
		LIMIT $3
	`, strings.TrimSpace(q), like, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Customer, 0)
	for rows.Next() {
		c, err := scanCustomer(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertCustomer(ctx context.Context, in domain.CustomerUpsertInput, actor string) (*domain.Customer, error) {
	yn := func(b bool) string {
		if b {
			return "Y"
		}
		return "N"
	}
	actorClean := truncateString(actor, 50)
	var id int64
	var resolvedMemID *int64

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.CustomerID > 0 {
			id = in.CustomerID
			_, err := tx.Exec(ctx, `
				UPDATE public.t_customer
				SET kode_customer = CASE WHEN NULLIF(BTRIM(COALESCE(sync_source, '')), '') IS NOT NULL OR UPPER(BTRIM(COALESCE(is_employee, 'N'))) = 'Y' THEN kode_customer ELSE $2 END,
				    nama_customer = CASE WHEN NULLIF(BTRIM(COALESCE(sync_source, '')), '') IS NOT NULL OR UPPER(BTRIM(COALESCE(is_employee, 'N'))) = 'Y' THEN nama_customer ELSE $3 END,
				    alamat_customer = NULLIF($4, ''),
				    telepon_customer = NULLIF($5, ''),
				    is_employee = CASE WHEN NULLIF(BTRIM(COALESCE(sync_source, '')), '') IS NOT NULL OR UPPER(BTRIM(COALESCE(is_employee, 'N'))) = 'Y' THEN is_employee ELSE $6 END,
				    is_institution = $7,
				    is_member = $8,
				    remark = CASE WHEN NULLIF(BTRIM(COALESCE(sync_source, '')), '') IS NOT NULL OR UPPER(BTRIM(COALESCE(is_employee, 'N'))) = 'Y' THEN remark ELSE NULLIF($9, '') END,
				    updated_by = $10, updated_at = NOW()
				WHERE customer_id = $1
			`, id, strings.TrimSpace(in.KodeCustomer), strings.TrimSpace(in.NamaCustomer),
				strings.TrimSpace(in.AlamatCustomer), strings.TrimSpace(in.TeleponCustomer),
				yn(in.IsEmployee), yn(in.IsInstitution), yn(in.IsMember),
				strings.TrimSpace(in.Remark), actorClean)
			if err != nil {
				return fmt.Errorf("update t_customer: %w", err)
			}
		} else {
			tenantID := int64(1)
			if tc, ok := domain.TenantContextFrom(ctx); ok && tc.TenantID > 0 {
				tenantID = tc.TenantID
			}
			err := tx.QueryRow(ctx, `
				INSERT INTO public.t_customer (tenant_id, kode_customer, nama_customer, alamat_customer, telepon_customer, is_employee, is_institution, is_member, remark, created_by, created_at)
				VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6, $7, $8, NULLIF($9, ''), $10, NOW())
				RETURNING customer_id
			`, tenantID, strings.TrimSpace(in.KodeCustomer), strings.TrimSpace(in.NamaCustomer),
				strings.TrimSpace(in.AlamatCustomer), strings.TrimSpace(in.TeleponCustomer),
				yn(in.IsEmployee), yn(in.IsInstitution), yn(in.IsMember),
				strings.TrimSpace(in.Remark), actorClean).Scan(&id)
			if err != nil {
				return fmt.Errorf("insert t_customer: %w", err)
			}
		}

		// Sinkronisasi tier membership di public.t_customer_membership dari master public.t_membership
		if in.IsMember {
			var targetMemID int64
			var validityDays int
			if in.MembershipID != nil && *in.MembershipID >= 0 {
				if err := tx.QueryRow(ctx, `
					SELECT membership_id, COALESCE(validity_days, 0)
					FROM public.t_membership
					WHERE membership_id = $1
					LIMIT 1
				`, *in.MembershipID).Scan(&targetMemID, &validityDays); err != nil {
					return fmt.Errorf("%w: level membership #%d tidak ditemukan di master t_membership", domain.ErrInvalidInput, *in.MembershipID)
				}
			} else {
				if err := tx.QueryRow(ctx, `
					SELECT membership_id, COALESCE(validity_days, 0)
					FROM public.t_membership
					WHERE COALESCE(is_active, true) = true
					  AND COALESCE(UPPER(BTRIM(tier_code)), '') <> 'EMPLOYEE'
					ORDER BY COALESCE(tier_order, membership_id) ASC, membership_id ASC
					LIMIT 1
				`).Scan(&targetMemID, &validityDays); err != nil {
					targetMemID = 0
					validityDays = 0
				}
			}
			resolvedMemID = &targetMemID

			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_customer_membership (
					customer_id, membership_id, joined_at, expires_at,
					total_spent, total_points, cashback_balance, is_active, created_at, created_by
				)
				VALUES (
					$1, $2, NOW(),
					CASE WHEN $3::int > 0 THEN NOW() + ($3::int * INTERVAL '1 day') ELSE NULL END,
					0, 0, 0, true, NOW(), $4
				)
				ON CONFLICT (customer_id) DO UPDATE SET
					membership_id = EXCLUDED.membership_id,
					is_active = true,
					expires_at = CASE
						WHEN $3::int > 0 THEN NOW() + ($3::int * INTERVAL '1 day')
						ELSE NULL
					END,
					updated_at = NOW(),
					updated_by = $4
			`, id, targetMemID, validityDays, actorClean); err != nil {
				return fmt.Errorf("upsert t_customer_membership: %w", err)
			}
		} else {
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_customer_membership
				SET is_active = false, updated_at = NOW(), updated_by = $2
				WHERE customer_id = $1 AND COALESCE(is_active, true) = true
			`, id, actorClean)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &domain.Customer{
		CustomerID:    id,
		KodeCustomer:  strings.TrimSpace(in.KodeCustomer),
		NamaCustomer:  strings.TrimSpace(in.NamaCustomer),
		IsEmployee:    in.IsEmployee,
		IsInstitution: in.IsInstitution,
		IsMember:      in.IsMember,
		MembershipID:  resolvedMemID,
	}, nil
}

// QuickAddMember ports frmMemberQuickAdd.vb for POS cashiers:
// normalizes Indonesian phone (08... -> 628...), checks duplicate phone in t_customer,
// generates CST-yyMMxxxxx code, inserts into t_customer + Basic membership in t_customer_membership.
func (r *BackofficeRepository) QuickAddMember(ctx context.Context, in domain.QuickAddMemberInput, actor string) (*domain.Customer, error) {
	name := strings.TrimSpace(in.NamaCustomer)
	if name == "" {
		return nil, fmt.Errorf("%w: nama pelanggan wajib diisi", domain.ErrInvalidInput)
	}

	digits, phone62, phone08 := normalizeIndonesianPhoneDigits(in.TeleponCustomer)
	if digits == "" {
		return nil, fmt.Errorf("%w: nomor telepon wajib diisi", domain.ErrInvalidInput)
	}
	if !strings.HasPrefix(phone62, "62") || len(phone62) < 10 || len(phone62) > 15 {
		return nil, fmt.Errorf("%w: nomor telepon harus 10-15 digit (format 08... atau 628...)", domain.ErrInvalidInput)
	}

	var existingCode, existingName string
	err := r.pool.QueryRow(ctx, `
		SELECT kode_customer, nama_customer
		FROM public.t_customer
		WHERE REGEXP_REPLACE(COALESCE(telepon_customer, ''), '[^0-9]', '', 'g') IN ($1, $2)
		LIMIT 1
	`, phone62, phone08).Scan(&existingCode, &existingName)
	if err == nil && existingCode != "" {
		return nil, fmt.Errorf("%w: nomor telepon %s sudah terdaftar atas nama %s (%s)", domain.ErrInvalidInput, phone62, existingName, existingCode)
	}

	isMember := true
	if in.IsMember != nil {
		isMember = *in.IsMember
	}
	memFlag := "N"
	if isMember {
		memFlag = "Y"
	}
	instFlag := "N"
	if in.IsInstitution {
		instFlag = "Y"
	}

	var created domain.Customer
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		prefix := "CST-" + timeNowYYMM()
		var maxSuffix int
		_ = tx.QueryRow(ctx, `
			SELECT COALESCE(MAX(NULLIF(REGEXP_REPLACE(SUBSTRING(kode_customer FROM $2), '[^0-9]', '', 'g'), '')::int), 0)
			FROM public.t_customer
			WHERE kode_customer LIKE $1
		`, prefix+"%", len(prefix)+1).Scan(&maxSuffix)
		newCode := fmt.Sprintf("%s%05d", prefix, maxSuffix+1)

		var custID int64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_customer (
				kode_customer, nama_customer, alamat_customer, telepon_customer,
				is_employee, is_institution, is_member, created_by, created_at
			)
			VALUES ($1, $2, NULLIF($3, ''), $4, 'N', $5, $6, $7, NOW())
			RETURNING customer_id
		`, newCode, truncateString(name, 100), strings.TrimSpace(in.AlamatCustomer), phone62, instFlag, memFlag, truncateString(actor, 50)).Scan(&custID); err != nil {
			return fmt.Errorf("insert quick-add t_customer: %w", err)
		}

		var memID int64 = 0
		memName := "Basic"
		if isMember {
			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_customer_membership (
					customer_id, membership_id, joined_at, total_spent, total_points, cashback_balance, is_active, created_at, created_by
				)
				VALUES ($1, 0, NOW(), 0, 0, 0, true, NOW(), $2)
				ON CONFLICT DO NOTHING
			`, custID, truncateString(actor, 50))
		}

		phoneCopy := phone62
		created = domain.Customer{
			CustomerID:       custID,
			KodeCustomer:     newCode,
			NamaCustomer:     name,
			AlamatCustomer:   strPtrNonEmpty(in.AlamatCustomer),
			TeleponCustomer:  &phoneCopy,
			IsEmployee:       false,
			IsInstitution:    in.IsInstitution,
			IsMember:         isMember,
			MembershipID:     &memID,
			MembershipName:   &memName,
			MembershipActive: isMember,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &created, nil
}

func (r *BackofficeRepository) ListCategories(ctx context.Context) ([]domain.KategoriRow, error) {
	rows, err := r.pool.Query(ctx, `SELECT id_kategori, COALESCE(nama_kategori, '') FROM public.t_kategori ORDER BY nama_kategori ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.KategoriRow, 0)
	for rows.Next() {
		var k domain.KategoriRow
		if err := rows.Scan(&k.IDKategori, &k.NamaKategori); err != nil {
			return nil, err
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertCategory(ctx context.Context, id int64, name string) (*domain.KategoriRow, error) {
	n := strings.TrimSpace(name)
	if n == "" {
		return nil, fmt.Errorf("%w: nama_kategori is required", domain.ErrInvalidInput)
	}
	if id > 0 {
		_, err := r.pool.Exec(ctx, `UPDATE public.t_kategori SET nama_kategori = $2 WHERE id_kategori = $1`, id, n)
		if err != nil {
			return nil, err
		}
		return &domain.KategoriRow{IDKategori: id, NamaKategori: n}, nil
	}
	var newID int64
	if err := r.pool.QueryRow(ctx, `INSERT INTO public.t_kategori (nama_kategori) VALUES ($1) RETURNING id_kategori`, n).Scan(&newID); err != nil {
		return nil, err
	}
	return &domain.KategoriRow{IDKategori: newID, NamaKategori: n}, nil
}

func (r *BackofficeRepository) ListSuppliers(ctx context.Context) ([]domain.SuplierRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT kode_suplier, COALESCE(nama_suplier, ''), alamat_suplier, telepon_suplier, kontak_suplier, kota_suplier, email_suplier, `+sqlBoolExpr("is_active")+`
		FROM public.t_suplier
		ORDER BY nama_suplier ASC
		LIMIT 200
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.SuplierRow, 0)
	for rows.Next() {
		var s domain.SuplierRow
		if err := rows.Scan(&s.KodeSuplier, &s.NamaSuplier, &s.AlamatSuplier, &s.TeleponSuplier, &s.KontakSuplier, &s.KotaSuplier, &s.EmailSuplier, &s.IsActive); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertSupplier(ctx context.Context, in domain.SuplierRow) (*domain.SuplierRow, error) {
	code := strings.TrimSpace(in.KodeSuplier)
	name := strings.TrimSpace(in.NamaSuplier)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: kode_suplier and nama_suplier are required", domain.ErrInvalidInput)
	}
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_suplier
		SET nama_suplier = $2, alamat_suplier = $3, telepon_suplier = $4, kontak_suplier = $5,
		    kota_suplier = $6, email_suplier = $7, is_active = $8, updated_at = NOW()
		WHERE kode_suplier = $1
	`, code, name, in.AlamatSuplier, in.TeleponSuplier, in.KontakSuplier, in.KotaSuplier, in.EmailSuplier, in.IsActive)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		_, err = r.pool.Exec(ctx, `
			INSERT INTO public.t_suplier (kode_suplier, nama_suplier, alamat_suplier, telepon_suplier, kontak_suplier, kota_suplier, email_suplier, is_active, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
		`, code, name, in.AlamatSuplier, in.TeleponSuplier, in.KontakSuplier, in.KotaSuplier, in.EmailSuplier, in.IsActive)
		if err != nil {
			return nil, err
		}
	}
	return &in, nil
}

func (r *BackofficeRepository) ListBanks(ctx context.Context, activeOnly bool) ([]domain.BankRow, error) {
	whereClause := ""
	if activeOnly {
		whereClause = "WHERE " + sqlBoolExpr("is_active")
	}
	rows, err := r.pool.Query(ctx, `
		SELECT bank_id, COALESCE(bank_code, ''), COALESCE(bank_name, ''),
		       bank_branch, bank_account_name, bank_account_number,
		       bank_type, bank_qris_nmid, bank_qris_mid, bank_qris_mcc,
		       bank_qris_raw, bank_city, bank_postal_code, bank_pameran_id,
		       `+sqlBoolExpr("is_active")+`
		FROM public.t_bank
		`+whereClause+`
		ORDER BY bank_name ASC, bank_id ASC
		LIMIT 200
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.BankRow, 0)
	for rows.Next() {
		var b domain.BankRow
		if err := rows.Scan(
			&b.BankID, &b.BankCode, &b.BankName,
			&b.BankBranch, &b.BankAccountName, &b.BankAccountNumber,
			&b.BankType, &b.BankQrisNMID, &b.BankQrisMID, &b.BankQrisMCC,
			&b.BankQrisRaw, &b.BankCity, &b.BankPostalCode, &b.BankPameranID,
			&b.IsActive,
		); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListBankCodes(ctx context.Context, activeOnly bool) ([]domain.BankCodeRow, error) {
	whereClause := ""
	if activeOnly {
		whereClause = "WHERE " + sqlBoolExpr("is_active")
	}
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(bank_code, ''), COALESCE(bank_name, ''), category, `+sqlBoolExpr("is_active")+`
		FROM public.t_bank_kode
		`+whereClause+`
		ORDER BY bank_name ASC, bank_code ASC
		LIMIT 300
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.BankCodeRow, 0)
	for rows.Next() {
		var row domain.BankCodeRow
		if err := rows.Scan(&row.BankCode, &row.BankName, &row.Category, &row.IsActive); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// UpsertBank ports frmMasterBank.vb Save (INSERT/UPDATE into public.t_bank).
func (r *BackofficeRepository) UpsertBank(ctx context.Context, in domain.BankUpsertInput, actor string) (*domain.BankRow, error) {
	code := strings.TrimSpace(in.BankCode)
	name := strings.TrimSpace(in.BankName)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: bank_code and bank_name are required", domain.ErrInvalidInput)
	}
	bankType := strings.ToUpper(strings.TrimSpace(in.BankType))
	switch bankType {
	case "TRANSFER", "QRIS", "VA", "EWALLET":
	default:
		if strings.TrimSpace(in.BankQrisRaw) != "" {
			bankType = "QRIS"
		} else {
			bankType = "TRANSFER"
		}
	}

	var savedID int64
	if in.BankID > 0 {
		savedID = in.BankID
		tag, err := r.pool.Exec(ctx, `
			UPDATE public.t_bank
			SET bank_code = $2,
			    bank_name = $3,
			    bank_branch = NULLIF($4, ''),
			    bank_account_name = NULLIF($5, ''),
			    bank_account_number = NULLIF($6, ''),
			    bank_type = $7,
			    bank_qris_nmid = NULLIF($8, ''),
			    bank_qris_mid = NULLIF($9, ''),
			    bank_qris_mcc = NULLIF($10, ''),
			    bank_qris_raw = NULLIF($11, ''),
			    bank_city = NULLIF($12, ''),
			    bank_postal_code = NULLIF($13, ''),
			    is_active = $14,
			    updated_by = $15,
			    updated_at = NOW()
			WHERE bank_id = $1
		`, in.BankID, code, name, strings.TrimSpace(in.BankBranch), strings.TrimSpace(in.BankAccountName),
			strings.TrimSpace(in.BankAccountNumber), bankType, strings.TrimSpace(in.BankQrisNMID),
			strings.TrimSpace(in.BankQrisMID), strings.TrimSpace(in.BankQrisMCC), strings.TrimSpace(in.BankQrisRaw),
			strings.TrimSpace(in.BankCity), strings.TrimSpace(in.BankPostalCode), in.IsActive, truncateString(actor, 50))
		if err != nil {
			return nil, fmt.Errorf("update t_bank: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil, domain.ErrNotFound
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_bank (
				bank_code, bank_name, bank_branch, bank_account_name, bank_account_number,
				bank_type, bank_qris_nmid, bank_qris_mid, bank_qris_mcc, bank_qris_raw,
				bank_city, bank_postal_code, is_active, created_by, created_at, updated_by, updated_at
			)
			VALUES (
				$1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''),
				$6, NULLIF($7, ''), NULLIF($8, ''), NULLIF($9, ''), NULLIF($10, ''),
				NULLIF($11, ''), NULLIF($12, ''), $13, $14, NOW(), $14, NOW()
			)
			RETURNING bank_id
		`, code, name, strings.TrimSpace(in.BankBranch), strings.TrimSpace(in.BankAccountName),
			strings.TrimSpace(in.BankAccountNumber), bankType, strings.TrimSpace(in.BankQrisNMID),
			strings.TrimSpace(in.BankQrisMID), strings.TrimSpace(in.BankQrisMCC), strings.TrimSpace(in.BankQrisRaw),
			strings.TrimSpace(in.BankCity), strings.TrimSpace(in.BankPostalCode), in.IsActive, truncateString(actor, 50)).Scan(&savedID)
		if err != nil {
			return nil, fmt.Errorf("insert t_bank: %w", err)
		}
	}

	items, err := r.ListBanks(ctx, false)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].BankID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) SetBankActive(ctx context.Context, bankID int64, active bool, actor string) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_bank
		SET is_active = $2, updated_by = $3, updated_at = NOW()
		WHERE bank_id = $1
	`, bankID, active, truncateString(actor, 50))
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// ListPaymentMethods reads dynamically from public.t_pay_methode (with payment_active = 'Y'/'N'),
// enriched with public.t_lookup (category = 'payment_method') and public.pay_mstr metadata.
func (r *BackofficeRepository) ListPaymentMethods(ctx context.Context, activeOnly bool) ([]domain.PaymentMethodRow, error) {
	whereClause := ""
	if activeOnly {
		whereClause = "WHERE UPPER(BTRIM(COALESCE(pm.payment_active, 'N'))) = 'Y'"
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			pm.id_payment,
			COALESCE(BTRIM(pm.kode_payment), ''),
			COALESCE(BTRIM(pm.nama_payment), ''),
			UPPER(BTRIM(COALESCE(pm.cash_payment, 'N'))) = 'Y',
			COALESCE(BTRIM(pm.tax_status_payment), 'Y'),
			COALESCE(BTRIM(pm.tax_type_payment), 'E'),
			pm.kategory_payment,
			UPPER(BTRIM(COALESCE(pm.payment_active, 'N'))) = 'Y',
			COALESCE(m.is_need_bank, false),
			COALESCE(m.is_need_refno, false),
			COALESCE(m.service_fee, pm.service_payment, 0)::float8
		FROM public.t_pay_methode pm
		LEFT JOIN public.pay_mstr m
			ON BTRIM(COALESCE(m.pay_code, '')) = BTRIM(COALESCE(pm.kode_payment, ''))
			OR LOWER(BTRIM(COALESCE(m.pay_name, ''))) = LOWER(BTRIM(COALESCE(pm.nama_payment, '')))
		`+whereClause+`
		ORDER BY pm.id_payment ASC
		LIMIT 100
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	lookupByCode := make(map[string]int)
	if lRows, lErr := r.pool.Query(ctx, `
		SELECT lookup_id, LOWER(BTRIM(COALESCE(lookup_code, '')))
		FROM public.t_lookup
		WHERE category = 'payment_method' AND `+sqlBoolExpr("is_active")+`
	`); lErr == nil {
		for lRows.Next() {
			var lid int
			var lcode string
			if lRows.Scan(&lid, &lcode) == nil && lcode != "" {
				lookupByCode[lcode] = lid
			}
		}
		lRows.Close()
	}

	out := make([]domain.PaymentMethodRow, 0)
	for rows.Next() {
		var p domain.PaymentMethodRow
		if err := rows.Scan(
			&p.PayID, &p.PayCode, &p.PayName,
			&p.CashPayment, &p.TaxStatus, &p.TaxType, &p.PayCategory,
			&p.IsActive, &p.IsNeedBank, &p.IsNeedRefno, &p.ServiceFee,
		); err != nil {
			return nil, err
		}
		p.MethodKey = normalizePaymentMethod(p.PayName)
		if p.MethodKey == domain.PaymentMethodCash && strings.TrimSpace(p.PayCode) != "" && p.PayCode != "01" {
			p.MethodKey = normalizePaymentMethod(p.PayCode)
		}
		if lid, ok := lookupByCode[p.MethodKey]; ok {
			v := lid
			p.LookupID = &v
		}
		switch p.MethodKey {
		case domain.PaymentMethodQRIS:
			p.IsNeedBank = true
		case domain.PaymentMethodDebitCard, domain.PaymentMethodCreditCard, domain.PaymentMethodTransfer:
			p.IsNeedBank = true
			p.IsNeedRefno = true
		case domain.PaymentMethodDeduksi:
			p.RequiresEmployee = true
			p.IsNeedBank = false
			p.IsNeedRefno = false
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// UpsertPaymentMethod creates/updates a row in public.t_pay_methode (and syncs public.pay_mstr).
func (r *BackofficeRepository) UpsertPaymentMethod(ctx context.Context, in domain.PaymentMethodUpsertInput, actor string) (*domain.PaymentMethodRow, error) {
	code := strings.TrimSpace(in.PayCode)
	name := strings.TrimSpace(in.PayName)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: pay_code and pay_name are required", domain.ErrInvalidInput)
	}
	activeFlag := "N"
	if in.IsActive {
		activeFlag = "Y"
	}
	cashFlag := "N"
	if in.CashPayment {
		cashFlag = "Y"
	}
	taxStatus := strings.ToUpper(strings.TrimSpace(in.TaxStatus))
	if taxStatus == "" {
		taxStatus = "Y"
	}
	taxType := strings.ToUpper(strings.TrimSpace(in.TaxType))
	if taxType == "" {
		taxType = "E"
	}
	cat := strings.ToUpper(strings.TrimSpace(in.PayCategory))
	switch cat {
	case "CASH", "BANK", "QRIS", "EWALLET", "OTHER":
	default:
		switch normalizePaymentMethod(name) {
		case domain.PaymentMethodCash:
			cat = "CASH"
		case domain.PaymentMethodQRIS:
			cat = "QRIS"
		case domain.PaymentMethodEWallet:
			cat = "EWALLET"
		case domain.PaymentMethodDeduksi:
			cat = "OTHER"
		default:
			cat = "BANK"
		}
	}

	var savedID int64
	if in.PayID > 0 {
		savedID = in.PayID
		tag, err := r.pool.Exec(ctx, `
			UPDATE public.t_pay_methode
			SET kode_payment = $2,
			    nama_payment = $3,
			    cash_payment = $4,
			    tax_status_payment = $5,
			    tax_type_payment = $6,
			    service_payment = $7,
			    payment_active = $8,
			    kategory_payment = $9
			WHERE id_payment = $1
		`, in.PayID, code, name, cashFlag, taxStatus, taxType, int(in.ServiceFee), activeFlag, cat)
		if err != nil {
			return nil, fmt.Errorf("update t_pay_methode: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil, domain.ErrNotFound
		}
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_pay_methode (
				id_payment, kode_payment, nama_payment, cash_payment,
				tax_status_payment, tax_type_payment, service_payment,
				payment_active, kategory_payment
			)
			VALUES (
				COALESCE((SELECT MAX(id_payment) FROM public.t_pay_methode), 0) + 1,
				$1, $2, $3, $4, $5, $6, $7, $8
			)
			RETURNING id_payment
		`, code, name, cashFlag, taxStatus, taxType, int(in.ServiceFee), activeFlag, cat).Scan(&savedID)
		if err != nil {
			return nil, fmt.Errorf("insert t_pay_methode: %w", err)
		}
	}

	_, _ = r.pool.Exec(ctx, `
		UPDATE public.pay_mstr
		SET pay_name = $2, pay_category = $3, is_need_bank = $4, is_need_refno = $5,
		    service_fee = $6, is_active = $7, updated_by = $8, updated_at = NOW()
		WHERE BTRIM(COALESCE(pay_code, '')) = $1
	`, code, name, cat, in.IsNeedBank, in.IsNeedRefno, in.ServiceFee, in.IsActive, truncateString(actor, 50))

	items, err := r.ListPaymentMethods(ctx, false)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].PayID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) SetPaymentMethodActive(ctx context.Context, payID int64, active bool, actor string) error {
	activeFlag := "N"
	if active {
		activeFlag = "Y"
	}
	var payCode string
	err := r.pool.QueryRow(ctx, `
		UPDATE public.t_pay_methode
		SET payment_active = $2
		WHERE id_payment = $1
		RETURNING COALESCE(BTRIM(kode_payment), '')
	`, payID, activeFlag).Scan(&payCode)
	if err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return err
	}
	if payCode != "" {
		_, _ = r.pool.Exec(ctx, `
			UPDATE public.pay_mstr
			SET is_active = $2, updated_by = $3, updated_at = NOW()
			WHERE BTRIM(COALESCE(pay_code, '')) = $1
		`, payCode, active, truncateString(actor, 50))
	}
	return nil
}

// GetPOSPaymentConfig returns active payment methods, merchant banks/QRIS, and bank codes.
func (r *BackofficeRepository) GetPOSPaymentConfig(ctx context.Context) (*domain.POSPaymentConfigResult, error) {
	methods, err := r.ListPaymentMethods(ctx, true)
	if err != nil {
		return nil, err
	}
	banks, err := r.ListBanks(ctx, true)
	if err != nil {
		return nil, err
	}
	bankCodes, err := r.ListBankCodes(ctx, true)
	if err != nil {
		bankCodes = []domain.BankCodeRow{}
	}
	return &domain.POSPaymentConfigResult{
		PaymentMethods: methods,
		Banks:          banks,
		BankCodes:      bankCodes,
	}, nil
}

func (r *BackofficeRepository) ListTerminals(ctx context.Context) ([]domain.TerminalRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT terminal_id, COALESCE(terminal_code, ''), COALESCE(terminal_name, ''), outlet_id, machine_name, ip_address, `+sqlBoolExpr("is_active")+`
		FROM public.t_terminal
		ORDER BY terminal_code ASC
		LIMIT 100
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.TerminalRow, 0)
	for rows.Next() {
		var t domain.TerminalRow
		if err := rows.Scan(&t.TerminalID, &t.TerminalCode, &t.TerminalName, &t.OutletID, &t.MachineName, &t.IPAddress, &t.IsActive); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}
