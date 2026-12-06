package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

const cfgKeyDeviceAllowlistMode = "pos.device_allowlist_mode"

type TerminalAllowlistRepository struct {
	pool *pgxpool.Pool
}

func NewTerminalAllowlistRepository(pool *pgxpool.Pool) *TerminalAllowlistRepository {
	return &TerminalAllowlistRepository{pool: pool}
}

func (r *TerminalAllowlistRepository) GetAllowlistMode(ctx context.Context) (string, error) {
	var raw string
	err := r.pool.QueryRow(ctx, `
SELECT COALESCE(config_value, '')
FROM public.t_app_config
WHERE config_key = $1
LIMIT 1
`, cfgKeyDeviceAllowlistMode).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.DeviceAllowlistModeAuditOnly, nil
	}
	if err != nil {
		return domain.DeviceAllowlistModeAuditOnly, fmt.Errorf("read device allowlist mode: %w", err)
	}
	return domain.NormalizeDeviceAllowlistMode(raw), nil
}

func (r *TerminalAllowlistRepository) SetAllowlistMode(ctx context.Context, mode string) error {
	norm := domain.NormalizeDeviceAllowlistMode(mode)
	tag, err := r.pool.Exec(ctx, `
UPDATE public.t_app_config
SET config_value = $2
WHERE config_key = $1
`, cfgKeyDeviceAllowlistMode, norm)
	if err != nil {
		return fmt.Errorf("update allowlist mode: %w", err)
	}
	if tag.RowsAffected() == 0 {
		_, err = r.pool.Exec(ctx, `
INSERT INTO public.t_app_config (config_key, config_value)
VALUES ($1, $2)
`, cfgKeyDeviceAllowlistMode, norm)
		if err != nil {
			return fmt.Errorf("insert allowlist mode: %w", err)
		}
	}
	return nil
}

const selectTerminalDeviceSQL = `
SELECT
t.terminal_id,
COALESCE(t.terminal_code, ''),
COALESCE(t.terminal_name, ''),
t.outlet_id,
COALESCE(o.outlet_code, ''),
COALESCE(o.outlet_name, ''),
t.tenant_id,
t.device_id,
t.machine_name,
t.ip_address,
t.mac_address,
COALESCE(t.is_active, true),
COALESCE(NULLIF(BTRIM(t.device_status), ''), 'ACTIVE'),
COALESCE(NULLIF(BTRIM(t.enrollment_method), ''), 'MANUAL'),
t.approved_by,
t.approved_at,
t.revoked_by,
t.revoked_at,
t.revoke_reason,
t.last_access_at,
t.created_at
FROM public.t_terminal t
LEFT JOIN public.t_org_outlet o ON o.outlet_id = t.outlet_id
`

func scanTerminalDeviceRow(sc interface{ Scan(dest ...any) error }) (domain.RegisteredTerminalDevice, error) {
	var d domain.RegisteredTerminalDevice
	err := sc.Scan(
		&d.TerminalID, &d.TerminalCode, &d.TerminalName,
		&d.OutletID, &d.OutletCode, &d.OutletName,
		&d.TenantID, &d.DeviceID, &d.MachineName, &d.IPAddress, &d.MacAddress,
		&d.IsActive, &d.DeviceStatus, &d.EnrollmentMethod,
		&d.ApprovedBy, &d.ApprovedAt, &d.RevokedBy, &d.RevokedAt, &d.RevokeReason,
		&d.LastAccessAt, &d.CreatedAt,
	)
	return d, err
}

func (r *TerminalAllowlistRepository) FindDeviceByID(ctx context.Context, deviceID string) (*domain.RegisteredTerminalDevice, error) {
	clean := strings.TrimSpace(deviceID)
	if clean == "" {
		return nil, domain.ErrNotFound
	}
	d, err := scanTerminalDeviceRow(r.pool.QueryRow(ctx, selectTerminalDeviceSQL+`
WHERE t.device_id = $1
  AND t.deleted_at IS NULL
LIMIT 1
`, clean))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("find terminal by device_id: %w", err)
	}
	return &d, nil
}

func (r *TerminalAllowlistRepository) ListRegisteredDevices(ctx context.Context) ([]domain.RegisteredTerminalDevice, error) {
	rows, err := r.pool.Query(ctx, selectTerminalDeviceSQL+`
WHERE t.deleted_at IS NULL
  AND COALESCE(UPPER(BTRIM(t.device_status)), 'ACTIVE') <> 'REMOVED'
ORDER BY
CASE WHEN t.device_id IS NOT NULL AND BTRIM(t.device_id) <> '' THEN 0 ELSE 1 END ASC,
COALESCE(t.last_access_at, t.created_at) DESC NULLS LAST,
t.terminal_code ASC
LIMIT 200
`)
	if err != nil {
		return nil, fmt.Errorf("list registered terminal devices: %w", err)
	}
	defer rows.Close()

	items := make([]domain.RegisteredTerminalDevice, 0)
	for rows.Next() {
		d, err := scanTerminalDeviceRow(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, d)
	}
	return items, rows.Err()
}

func (r *TerminalAllowlistRepository) ListActiveOutletsBrief(ctx context.Context) ([]domain.PublicOutletBrief, error) {
	rows, err := r.pool.Query(ctx, `
SELECT outlet_id, COALESCE(outlet_code, ''), COALESCE(outlet_name, '')
FROM public.t_org_outlet
WHERE COALESCE(is_active, true) = true
ORDER BY outlet_id ASC
LIMIT 100
`)
	if err != nil {
		return nil, fmt.Errorf("list active outlets brief: %w", err)
	}
	defer rows.Close()

	out := make([]domain.PublicOutletBrief, 0)
	for rows.Next() {
		var o domain.PublicOutletBrief
		if err := rows.Scan(&o.OutletID, &o.OutletCode, &o.OutletName); err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	return out, rows.Err()
}

func resolveOutletOrgTx(ctx context.Context, tx pgx.Tx, outletID int64) (tenantID, entityID, branchID int64, outletCode string, err error) {
	var tid, eid, bid *int64
	err = tx.QueryRow(ctx, `
SELECT
o.outlet_code,
o.branch_id,
b.entity_id,
e.tenant_id
FROM public.t_org_outlet o
LEFT JOIN public.t_org_branch b ON b.branch_id = o.branch_id
LEFT JOIN public.t_org_entity e ON e.entity_id = b.entity_id
WHERE o.outlet_id = $1
LIMIT 1
`, outletID).Scan(&outletCode, &bid, &eid, &tid)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, 0, 0, "", fmt.Errorf("%w: outlet_id %d tidak ditemukan", domain.ErrInvalidInput, outletID)
	}
	if err != nil {
		return 0, 0, 0, "", err
	}
	tenantID, entityID, branchID = 1, 1, 1
	if tid != nil && *tid > 0 {
		tenantID = *tid
	}
	if eid != nil && *eid > 0 {
		entityID = *eid
	}
	if bid != nil && *bid > 0 {
		branchID = *bid
	}
	return tenantID, entityID, branchID, strings.TrimSpace(outletCode), nil
}

func sanitizeTerminalCode(raw string) string {
	up := strings.ToUpper(strings.TrimSpace(raw))
	var b strings.Builder
	for _, r := range up {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
		if b.Len() >= 24 {
			break
		}
	}
	return b.String()
}

func registerDeviceInTx(ctx context.Context, tx pgx.Tx, p domain.RegisterDeviceParams) (int64, error) {
	devID := strings.TrimSpace(p.DeviceID)
	if devID == "" {
		return 0, fmt.Errorf("%w: device_id wajib diisi", domain.ErrInvalidInput)
	}
	if p.OutletID <= 0 {
		return 0, fmt.Errorf("%w: outlet_id wajib dipilih", domain.ErrInvalidInput)
	}
	tenantID, entityID, branchID, outletCode, err := resolveOutletOrgTx(ctx, tx, p.OutletID)
	if err != nil {
		return 0, err
	}

	termName := strings.TrimSpace(p.TerminalName)
	if termName == "" {
		if strings.TrimSpace(p.MachineName) != "" {
			termName = fmt.Sprintf("Kasir %s", strings.TrimSpace(p.MachineName))
		} else {
			termName = fmt.Sprintf("Kasir %s", outletCode)
		}
	}
	if len(termName) > 95 {
		termName = termName[:95]
	}

	method := strings.TrimSpace(p.EnrollmentMethod)
	if method == "" {
		method = domain.EnrollMethodManual
	}
	actor := strings.TrimSpace(p.ApprovedBy)
	if actor == "" {
		actor = "system"
	}

	// 1) Jika device_id sudah pernah terdaftar -> re-bind & aktifkan ulang
	var existingID int64
	err = tx.QueryRow(ctx, `
SELECT terminal_id
FROM public.t_terminal
WHERE device_id = $1
LIMIT 1
`, devID).Scan(&existingID)
	if err == nil && existingID > 0 {
		_, err = tx.Exec(ctx, `
UPDATE public.t_terminal
SET terminal_name = $2,
    outlet_id = $3,
    tenant_id = $4,
    entity_id = $5,
    branch_id = $6,
    machine_name = COALESCE(NULLIF($7, ''), machine_name),
    ip_address = COALESCE(NULLIF($8, ''), ip_address),
    user_agent = COALESCE(NULLIF($9, ''), user_agent),
    is_active = true,
    device_status = 'ACTIVE',
    enrollment_method = $10,
    approved_by = $11,
    approved_at = NOW(),
    revoked_by = NULL,
    revoked_at = NULL,
    revoke_reason = NULL,
    last_access_at = NOW(),
    updated_at = NOW()
WHERE terminal_id = $1
`, existingID, termName, p.OutletID, tenantID, entityID, branchID,
			strings.TrimSpace(p.MachineName), strings.TrimSpace(p.IPAddress),
			strings.TrimSpace(p.UserAgent), method, actor)
		return existingID, err
	}

	// 2) Tentukan terminal_code unik; jika kode diminta sudah ada & belum terikat device_id -> ikat baris tersebut
	baseCode := sanitizeTerminalCode(p.TerminalCode)
	if baseCode == "" {
		baseCode = sanitizeTerminalCode("KASIR-" + outletCode)
	}
	if baseCode == "" {
		baseCode = "KASIR"
	}

	var unboundID int64
	err = tx.QueryRow(ctx, `
SELECT terminal_id
FROM public.t_terminal
WHERE UPPER(terminal_code) = UPPER($1)
  AND (device_id IS NULL OR BTRIM(device_id) = '')
LIMIT 1
`, baseCode).Scan(&unboundID)
	if err == nil && unboundID > 0 {
		_, err = tx.Exec(ctx, `
UPDATE public.t_terminal
SET terminal_name = $2,
    outlet_id = $3,
    tenant_id = $4,
    entity_id = $5,
    branch_id = $6,
    device_id = $7,
    machine_name = COALESCE(NULLIF($8, ''), machine_name),
    ip_address = COALESCE(NULLIF($9, ''), ip_address),
    user_agent = COALESCE(NULLIF($10, ''), user_agent),
    is_active = true,
    device_status = 'ACTIVE',
    enrollment_method = $11,
    approved_by = $12,
    approved_at = NOW(),
    revoked_by = NULL,
    revoked_at = NULL,
    revoke_reason = NULL,
    last_access_at = NOW(),
    updated_at = NOW()
WHERE terminal_id = $1
`, unboundID, termName, p.OutletID, tenantID, entityID, branchID,
			devID, strings.TrimSpace(p.MachineName), strings.TrimSpace(p.IPAddress),
			strings.TrimSpace(p.UserAgent), method, actor)
		return unboundID, err
	}

	finalCode := baseCode
	for seq := 1; seq <= 99; seq++ {
		var exists bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_terminal WHERE UPPER(terminal_code) = UPPER($1))`, finalCode).Scan(&exists)
		if !exists {
			break
		}
		finalCode = fmt.Sprintf("%s-%02d", baseCode, seq)
		if len(finalCode) > 30 {
			finalCode = finalCode[:30]
		}
	}

	var newID int64
	err = tx.QueryRow(ctx, `
INSERT INTO public.t_terminal (
terminal_code, terminal_name, outlet_id, tenant_id, entity_id, branch_id,
device_id, machine_name, ip_address, user_agent,
is_active, device_status, enrollment_method,
approved_by, approved_at, last_access_at, created_at, updated_at
) VALUES (
$1, $2, $3, $4, $5, $6,
$7, NULLIF($8, ''), NULLIF($9, ''), NULLIF($10, ''),
true, 'ACTIVE', $11,
$12, NOW(), NOW(), NOW(), NOW()
)
RETURNING terminal_id
`, finalCode, termName, p.OutletID, tenantID, entityID, branchID,
		devID, strings.TrimSpace(p.MachineName), strings.TrimSpace(p.IPAddress),
		strings.TrimSpace(p.UserAgent), method, actor).Scan(&newID)
	if err != nil {
		return 0, fmt.Errorf("insert registered terminal: %w", err)
	}
	return newID, nil
}

func (r *TerminalAllowlistRepository) getDeviceByTerminalID(ctx context.Context, terminalID int64) (*domain.RegisteredTerminalDevice, error) {
	d, err := scanTerminalDeviceRow(r.pool.QueryRow(ctx, selectTerminalDeviceSQL+`
WHERE t.terminal_id = $1
LIMIT 1
`, terminalID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (r *TerminalAllowlistRepository) RegisterDevice(ctx context.Context, params domain.RegisterDeviceParams) (*domain.RegisteredTerminalDevice, error) {
	var termID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		id, txErr := registerDeviceInTx(ctx, tx, params)
		termID = id
		return txErr
	})
	if err != nil {
		return nil, err
	}
	return r.getDeviceByTerminalID(ctx, termID)
}

func (r *TerminalAllowlistRepository) RevokeDevice(ctx context.Context, terminalID int64, actor, reason string) (*domain.RegisteredTerminalDevice, error) {
	cleanActor := strings.TrimSpace(actor)
	if cleanActor == "" {
		cleanActor = "admin"
	}
	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		cleanReason = "Izin perangkat dicabut oleh " + cleanActor
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var devID *string
		err := tx.QueryRow(ctx, `
UPDATE public.t_terminal
SET is_active = false,
    device_status = 'REVOKED',
    revoked_by = $2,
    revoked_at = NOW(),
    revoke_reason = $3,
    updated_at = NOW()
WHERE terminal_id = $1
RETURNING device_id
`, terminalID, cleanActor, cleanReason).Scan(&devID)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		// Putus seketika sesi aktif pada perangkat yang dicabut
		if devID != nil && strings.TrimSpace(*devID) != "" {
			_, _ = tx.Exec(ctx, `
UPDATE public.t_user_sessions
SET status = 'KICKED',
    logout_at = NOW(),
    revoked_by = $2,
    revoke_reason = $3
WHERE device_id = $1 AND status = 'ACTIVE'
`, strings.TrimSpace(*devID), cleanActor, cleanReason)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.getDeviceByTerminalID(ctx, terminalID)
}

func (r *TerminalAllowlistRepository) ReactivateDevice(ctx context.Context, terminalID int64, actor string) (*domain.RegisteredTerminalDevice, error) {
	cleanActor := strings.TrimSpace(actor)
	if cleanActor == "" {
		cleanActor = "admin"
	}
	tag, err := r.pool.Exec(ctx, `
UPDATE public.t_terminal
SET is_active = true,
    device_status = 'ACTIVE',
    approved_by = $2,
    approved_at = NOW(),
    revoked_by = NULL,
    revoked_at = NULL,
    revoke_reason = NULL,
    updated_at = NOW()
WHERE terminal_id = $1
`, terminalID, cleanActor)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrNotFound
	}
	return r.getDeviceByTerminalID(ctx, terminalID)
}

func deleteOrDetachTerminalInTx(ctx context.Context, tx pgx.Tx, terminalID int64, actor string) (*domain.DeleteDeviceResult, error) {
	var termCode string
	var devID *string
	err := tx.QueryRow(ctx, `
SELECT COALESCE(terminal_code, ''), device_id
FROM public.t_terminal
WHERE terminal_id = $1
  AND deleted_at IS NULL
LIMIT 1
`, terminalID).Scan(&termCode, &devID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	// Putus sesi aktif perangkat terlebih dahulu bila ada
	cleanDevID := ""
	if devID != nil {
		cleanDevID = strings.TrimSpace(*devID)
	}
	if cleanDevID != "" {
		_, _ = tx.Exec(ctx, `
UPDATE public.t_user_sessions
SET status = 'KICKED',
    logout_at = NOW(),
    revoked_by = $2,
    revoke_reason = $3
WHERE device_id = $1 AND status = 'ACTIVE'
`, cleanDevID, actor, "Perangkat di-decommission oleh "+actor)
	}

	// Pure Soft-Decommission (enterprise audit-safe):
	// 1. Arsipkan terminal_code agar kode lama bebas dipakai ulang tanpa bentrok unique constraint.
	// 2. Simpan ex-device_id pada revoke_reason sebelum mengosongkan device_id = NULL.
	// 3. Tandai device_status = 'REMOVED', is_active = false, deleted_at = NOW(), deleted_by = actor.
	archivedCode := truncateString(fmt.Sprintf("DEL-%d-%s", terminalID, termCode), 30)
	auditReason := "Decommission oleh " + actor
	if cleanDevID != "" {
		auditReason = fmt.Sprintf("Decommission oleh %s (ex-device: %s)", actor, cleanDevID)
	}
	auditReason = truncateString(auditReason, 200)

	if _, updErr := tx.Exec(ctx, `
UPDATE public.t_terminal
SET terminal_code = $2,
    device_id = NULL,
    is_active = false,
    device_status = 'REMOVED',
    revoked_by = $3,
    revoked_at = COALESCE(revoked_at, NOW()),
    revoke_reason = $4,
    deleted_at = NOW(),
    deleted_by = $3,
    updated_at = NOW()
WHERE terminal_id = $1
`, terminalID, archivedCode, truncateString(actor, 60), auditReason); updErr != nil {
		return nil, fmt.Errorf("decommission terminal %d: %w", terminalID, updErr)
	}

	return &domain.DeleteDeviceResult{
		TerminalID:   terminalID,
		TerminalCode: termCode,
		Action:       "DECOMMISSIONED",
	}, nil
}

func (r *TerminalAllowlistRepository) DeleteDevice(ctx context.Context, terminalID int64, actor string) (*domain.DeleteDeviceResult, error) {
	cleanActor := strings.TrimSpace(actor)
	if cleanActor == "" {
		cleanActor = "admin"
	}
	var res *domain.DeleteDeviceResult
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		out, txErr := deleteOrDetachTerminalInTx(ctx, tx, terminalID, cleanActor)
		if txErr != nil {
			return txErr
		}
		res = out
		return nil
	})
	if err != nil {
		return nil, err
	}
	return res, nil
}

func (r *TerminalAllowlistRepository) PurgeRevokedDevices(ctx context.Context, actor string) (*domain.PurgeRevokedDevicesResult, error) {
	cleanActor := strings.TrimSpace(actor)
	if cleanActor == "" {
		cleanActor = "admin"
	}
	res := &domain.PurgeRevokedDevicesResult{}
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
SELECT terminal_id
FROM public.t_terminal
WHERE deleted_at IS NULL
  AND UPPER(BTRIM(COALESCE(device_status, ''))) = 'REVOKED'
  AND device_id IS NOT NULL
  AND BTRIM(device_id) <> ''
ORDER BY terminal_id ASC
`)
		if err != nil {
			return fmt.Errorf("query revoked terminals: %w", err)
		}
		ids := make([]int64, 0)
		for rows.Next() {
			var id int64
			if err := rows.Scan(&id); err != nil {
				rows.Close()
				return err
			}
			ids = append(ids, id)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}

		for _, id := range ids {
			out, delErr := deleteOrDetachTerminalInTx(ctx, tx, id, cleanActor)
			if delErr != nil {
				return delErr
			}
			if out.Action == "DELETED" {
				res.DeletedCount++
			} else {
				res.DetachedCount++
			}
			res.TotalCleaned++
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return res, nil
}

func (r *TerminalAllowlistRepository) TouchDeviceAccess(ctx context.Context, terminalID int64, ipAddr, machineName string) error {
	_, err := r.pool.Exec(ctx, `
UPDATE public.t_terminal
SET last_access_at = NOW(),
    ip_address = COALESCE(NULLIF($2, ''), ip_address),
    machine_name = COALESCE(NULLIF($3, ''), machine_name)
WHERE terminal_id = $1
`, terminalID, strings.TrimSpace(ipAddr), strings.TrimSpace(machineName))
	return err
}

func (r *TerminalAllowlistRepository) CreatePairingCode(
	ctx context.Context,
	tenantID, outletID int64,
	code, prefix, note, actor string,
	expiresAt time.Time,
) (*domain.TerminalPairingCode, error) {
	if tenantID <= 0 {
		tenantID = 1
	}
	cleanCode := strings.ToUpper(strings.TrimSpace(code))
	cleanPrefix := sanitizeTerminalCode(prefix)
	if cleanPrefix == "" {
		cleanPrefix = "KASIR"
	}

	var id int64
	err := r.pool.QueryRow(ctx, `
INSERT INTO public.t_terminal_pairing_codes (
tenant_id, outlet_id, pairing_code, terminal_prefix, note, created_by, expires_at
) VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING code_id
`, tenantID, outletID, cleanCode, cleanPrefix, strings.TrimSpace(note), strings.TrimSpace(actor), expiresAt).Scan(&id)
	if err != nil {
		return nil, fmt.Errorf("insert pairing code: %w", err)
	}

	var out domain.TerminalPairingCode
	err = r.pool.QueryRow(ctx, `
SELECT
p.code_id, p.tenant_id, p.outlet_id, COALESCE(o.outlet_code, ''), COALESCE(o.outlet_name, ''),
p.pairing_code, p.terminal_prefix, p.note, p.created_by, p.expires_at,
p.used_at, p.used_by_device_id, p.used_terminal_id, p.created_at
FROM public.t_terminal_pairing_codes p
LEFT JOIN public.t_org_outlet o ON o.outlet_id = p.outlet_id
WHERE p.code_id = $1
`, id).Scan(
		&out.CodeID, &out.TenantID, &out.OutletID, &out.OutletCode, &out.OutletName,
		&out.PairingCode, &out.TerminalPrefix, &out.Note, &out.CreatedBy, &out.ExpiresAt,
		&out.UsedAt, &out.UsedByDeviceID, &out.UsedTerminalID, &out.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	out.IsExpired = time.Now().After(out.ExpiresAt)
	return &out, nil
}

func (r *TerminalAllowlistRepository) ListPairingCodes(ctx context.Context, includeUsed bool) ([]domain.TerminalPairingCode, error) {
	where := "WHERE p.used_at IS NULL AND p.expires_at > NOW()"
	if includeUsed {
		where = ""
	}
	rows, err := r.pool.Query(ctx, fmt.Sprintf(`
SELECT
p.code_id, p.tenant_id, p.outlet_id, COALESCE(o.outlet_code, ''), COALESCE(o.outlet_name, ''),
p.pairing_code, p.terminal_prefix, p.note, p.created_by, p.expires_at,
p.used_at, p.used_by_device_id, p.used_terminal_id, p.created_at
FROM public.t_terminal_pairing_codes p
LEFT JOIN public.t_org_outlet o ON o.outlet_id = p.outlet_id
%s
ORDER BY p.created_at DESC
LIMIT 50
`, where))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	now := time.Now()
	out := make([]domain.TerminalPairingCode, 0)
	for rows.Next() {
		var p domain.TerminalPairingCode
		if err := rows.Scan(
			&p.CodeID, &p.TenantID, &p.OutletID, &p.OutletCode, &p.OutletName,
			&p.PairingCode, &p.TerminalPrefix, &p.Note, &p.CreatedBy, &p.ExpiresAt,
			&p.UsedAt, &p.UsedByDeviceID, &p.UsedTerminalID, &p.CreatedAt,
		); err != nil {
			return nil, err
		}
		p.IsExpired = now.After(p.ExpiresAt)
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *TerminalAllowlistRepository) ConsumePairingCodeAndRegister(
	ctx context.Context,
	pairingCode string,
	params domain.RegisterDeviceParams,
) (*domain.RegisteredTerminalDevice, error) {
	normCode := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(pairingCode), " ", ""))
	if normCode == "" {
		return nil, fmt.Errorf("%w: kode aktivasi wajib diisi", domain.ErrInvalidInput)
	}

	var termID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var codeID, outletID int64
		var prefix, createdBy string
		var expiresAt time.Time
		var usedAt *time.Time

		err := tx.QueryRow(ctx, `
SELECT code_id, outlet_id, terminal_prefix, created_by, expires_at, used_at
FROM public.t_terminal_pairing_codes
WHERE UPPER(REPLACE(pairing_code, '-', '')) = UPPER(REPLACE($1, '-', ''))
FOR UPDATE
`, normCode).Scan(&codeID, &outletID, &prefix, &createdBy, &expiresAt, &usedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("%w: kode aktivasi tidak ditemukan", domain.ErrInvalidInput)
		}
		if err != nil {
			return err
		}
		if usedAt != nil {
			return fmt.Errorf("%w: kode aktivasi sudah pernah digunakan", domain.ErrInvalidInput)
		}
		if time.Now().After(expiresAt) {
			return fmt.Errorf("%w: kode aktivasi sudah kedaluwarsa, minta kode baru ke Admin/Supervisor", domain.ErrInvalidInput)
		}

		params.OutletID = outletID
		if strings.TrimSpace(params.TerminalCode) == "" {
			params.TerminalCode = prefix
		}
		params.EnrollmentMethod = domain.EnrollMethodPairingCode
		params.ApprovedBy = createdBy

		id, txErr := registerDeviceInTx(ctx, tx, params)
		if txErr != nil {
			return txErr
		}
		termID = id

		_, err = tx.Exec(ctx, `
UPDATE public.t_terminal_pairing_codes
SET used_at = NOW(),
    used_by_device_id = $2,
    used_terminal_id = $3
WHERE code_id = $1
`, codeID, strings.TrimSpace(params.DeviceID), termID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.getDeviceByTerminalID(ctx, termID)
}

func (r *TerminalAllowlistRepository) ImportDevicesFromSessions(
	ctx context.Context,
	actor string,
	defaultOutletID int64,
) (*domain.ImportDevicesResult, error) {
	if defaultOutletID <= 0 {
		_ = r.pool.QueryRow(ctx, `SELECT outlet_id FROM public.t_org_outlet WHERE COALESCE(is_active, true) = true ORDER BY outlet_id ASC LIMIT 1`).Scan(&defaultOutletID)
	}
	if defaultOutletID <= 0 {
		return nil, fmt.Errorf("%w: belum ada outlet aktif di t_org_outlet", domain.ErrInvalidInput)
	}

	type sessDevice struct {
		deviceID     string
		terminalID   string
		computerName string
		ipAddr       string
		userAgent    string
	}
	rows, err := r.pool.Query(ctx, `
SELECT DISTINCT ON (s.device_id)
s.device_id,
COALESCE(s.terminal_id, ''),
COALESCE(s.computer_name, ''),
COALESCE(s.ip_address, ''),
COALESCE(s.user_agent, '')
FROM public.t_user_sessions s
WHERE s.device_id IS NOT NULL
  AND BTRIM(s.device_id) <> ''
  AND s.user_agent NOT ILIKE 'Go-http-client%'
ORDER BY s.device_id, s.last_seen_at DESC
`)
	if err != nil {
		return nil, err
	}
	var candidates []sessDevice
	for rows.Next() {
		var sd sessDevice
		if rows.Scan(&sd.deviceID, &sd.terminalID, &sd.computerName, &sd.ipAddr, &sd.userAgent) == nil {
			candidates = append(candidates, sd)
		}
	}
	rows.Close()

	res := &domain.ImportDevicesResult{
		Items: make([]domain.RegisteredTerminalDevice, 0),
	}
	for _, sd := range candidates {
		if existing, err := r.FindDeviceByID(ctx, sd.deviceID); err == nil && existing != nil {
			res.SkippedCount++
			continue
		}
		name := sd.computerName
		if name == "" {
			name = sd.terminalID
		}
		created, err := r.RegisterDevice(ctx, domain.RegisterDeviceParams{
			DeviceID:         sd.deviceID,
			TerminalCode:     sd.terminalID,
			TerminalName:     fmt.Sprintf("%s (Auto-Import)", name),
			OutletID:         defaultOutletID,
			MachineName:      sd.computerName,
			IPAddress:        sd.ipAddr,
			UserAgent:        sd.userAgent,
			EnrollmentMethod: domain.EnrollMethodAutoImport,
			ApprovedBy:       actor,
		})
		if err != nil {
			res.SkippedCount++
			continue
		}
		res.ImportedCount++
		res.Items = append(res.Items, *created)
	}
	return res, nil
}
