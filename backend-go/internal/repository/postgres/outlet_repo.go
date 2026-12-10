package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
)

type OutletRepository struct {
	pool *pgxpool.Pool
}

func NewOutletRepository(pool *pgxpool.Pool) *OutletRepository {
	return &OutletRepository{pool: pool}
}

var outletSelectColumns = fmt.Sprintf(`
	o.outlet_id,
	o.tenant_id,
	COALESCE(o.entity_id, b.entity_id),
	o.branch_id,
	o.default_warehouse_id,
	COALESCE(wh.warehouse_code, ''),
	COALESCE(e.entity_name, ''),
	COALESCE(e.legal_name, ''),
	COALESCE(e.npwp, ''),
	COALESCE(e.alamat, ''),
	COALESCE(e.phone, ''),
	COALESCE(e.logo_url, ''),
	COALESCE(NULLIF(BTRIM(t.brand_name), ''), COALESCE(t.tenant_name, '')),
	COALESCE(NULLIF(BTRIM(t.logo_url), ''), '/syaamil-group-logo.svg'),
	COALESCE(b.branch_name, ''),
	COALESCE(o.outlet_code, ''),
	COALESCE(o.outlet_name, ''),
	o.outlet_type,
	o.alamat,
	o.kota,
	o.phone,
	COALESCE(o.logo_url, ''),
	%s,
	%s,
	COALESCE(o.tax_rate, 0)::float8,
	COALESCE(o.service_charge_rate, 0)::float8,
	COALESCE(NULLIF(BTRIM(o.rounding_mode), ''), 'NONE'),
	COALESCE(NULLIF(o.rounding_value, 0), 100),
	COALESCE(o.is_tax_included, true),
	COALESCE(o.is_current_event, false),
	o.receipt_header,
	o.receipt_header_2,
	o.receipt_footer,
	o.receipt_footer_2,
	%s
`, sqlBoolExpr("o.is_active"), sqlBoolExpr("o.is_pkp"), sqlBoolExpr("o.use_sesi_kasir"))

const outletJoinHierarchy = `
	LEFT JOIN public.t_org_branch b ON b.branch_id = o.branch_id
	LEFT JOIN public.t_org_entity e ON e.entity_id = COALESCE(o.entity_id, b.entity_id)
	LEFT JOIN public.t_org_tenant t ON t.tenant_id = COALESCE(o.tenant_id, e.tenant_id)
	LEFT JOIN public.t_inv_warehouse wh ON wh.warehouse_id = o.default_warehouse_id
`

// FindAccessibleOutlets resolves active outlets accessible by the user following the strict
// 4-level NullMeansAll hierarchy (t_org_tenant -> t_org_entity -> t_org_branch -> t_org_outlet):
//   - Super Admin / Developer (role_id = 99 or branch_id = 0) gets full access (Blueprint §4.1).
//   - When t_user_scope rows exist, each NULL in (tenant_id, entity_id, branch_id, outlet_id)
//     means "all at that level", while non-NULL restricts strictly to that parent tenant/entity/branch/outlet.
//   - When t_user_scope has no rows, falls back to the user's own (tenant_id, entity_id, branch_id, outlet_id)
//     with the exact same NullMeansAll semantics.
func (r *OutletRepository) FindAccessibleOutlets(ctx context.Context, user *domain.User, scopes []domain.UserScope) ([]domain.Outlet, error) {
	if user == nil {
		return []domain.Outlet{}, nil
	}

	var (
		rows pgx.Rows
		err  error
	)

	if user.IsSuperAdmin() {
		query := `SELECT ` + outletSelectColumns + `
			FROM public.t_org_outlet o` + outletJoinHierarchy + `
			WHERE ` + sqlBoolExpr("o.is_active") + `
			ORDER BY COALESCE(o.is_current_event, false) DESC, o.outlet_id ASC`
		rows, err = r.pool.Query(ctx, query)
	} else if len(scopes) > 0 {
		query := `SELECT DISTINCT ` + outletSelectColumns + `
			FROM public.t_org_outlet o` + outletJoinHierarchy + `
			WHERE ` + sqlBoolExpr("o.is_active") + `
			  AND EXISTS (
			    SELECT 1
			    FROM public.t_user_scope s
			    WHERE BTRIM(s.user_id::text) = $1
			      AND (s.tenant_id IS NULL OR COALESCE(o.tenant_id, e.tenant_id) = s.tenant_id)
			      AND (s.entity_id IS NULL OR COALESCE(o.entity_id, b.entity_id) = s.entity_id)
			      AND (s.branch_id IS NULL OR o.branch_id = s.branch_id)
			      AND (s.outlet_id IS NULL OR o.outlet_id = s.outlet_id)
			  )
			ORDER BY COALESCE(o.is_current_event, false) DESC, o.outlet_id ASC`
		rows, err = r.pool.Query(ctx, query, fmt.Sprintf("%d", user.UserID))
	} else {
		// NullMeansAll fallback using direct user hierarchy fields when t_user_scope has no rows.
		effOutletID := user.EffectiveOutletID()
		query := `SELECT DISTINCT ` + outletSelectColumns + `
			FROM public.t_org_outlet o` + outletJoinHierarchy + `
			WHERE ` + sqlBoolExpr("o.is_active") + `
			  AND ($1::bigint IS NULL OR COALESCE(o.tenant_id, e.tenant_id) = $1)
			  AND ($2::bigint IS NULL OR COALESCE(o.entity_id, b.entity_id) = $2)
			  AND ($3::bigint IS NULL OR o.branch_id = $3)
			  AND ($4::bigint IS NULL OR o.outlet_id = $4)
			ORDER BY COALESCE(o.is_current_event, false) DESC, o.outlet_id ASC`
		rows, err = r.pool.Query(ctx, query, user.TenantID, user.EntityID, user.BranchID, effOutletID)
	}
	if err != nil {
		return nil, fmt.Errorf("find accessible outlets: %w", err)
	}
	defer rows.Close()

	outlets := make([]domain.Outlet, 0)
	for rows.Next() {
		o, err := scanOutlet(rows)
		if err != nil {
			return nil, err
		}
		outlets = append(outlets, o)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate outlets: %w", err)
	}
	return outlets, nil
}

// FindByCodeOrID looks up an outlet by outlet_id (when provided) or outlet_code.
func (r *OutletRepository) FindByCodeOrID(ctx context.Context, outletCode string, outletID *int64) (*domain.Outlet, error) {
	var (
		row pgx.Row
	)

	if outletID != nil && *outletID > 0 {
		query := `SELECT ` + outletSelectColumns + `
			FROM public.t_org_outlet o` + outletJoinHierarchy + `
			WHERE o.outlet_id = $1
			LIMIT 1`
		row = r.pool.QueryRow(ctx, query, *outletID)
	} else {
		code := strings.TrimSpace(outletCode)
		if code == "" {
			return nil, domain.ErrNotFound
		}
		query := `SELECT ` + outletSelectColumns + `
			FROM public.t_org_outlet o` + outletJoinHierarchy + `
			WHERE LOWER(o.outlet_code) = LOWER($1)
			LIMIT 1`
		row = r.pool.QueryRow(ctx, query, code)
	}

	o, err := scanOutlet(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find outlet by code or id: %w", err)
	}
	return &o, nil
}

func scanOutlet(scanner interface{ Scan(dest ...any) error }) (domain.Outlet, error) {
	var o domain.Outlet
	err := scanner.Scan(
		&o.OutletID,
		&o.TenantID,
		&o.EntityID,
		&o.BranchID,
		&o.DefaultWarehouseID,
		&o.DefaultWarehouseCode,
		&o.EntityName,
		&o.EntityLegalName,
		&o.EntityNPWP,
		&o.EntityAlamat,
		&o.EntityPhone,
		&o.EntityLogoURL,
		&o.TenantBrandName,
		&o.TenantLogoURL,
		&o.BranchName,
		&o.OutletCode,
		&o.OutletName,
		&o.OutletType,
		&o.Alamat,
		&o.Kota,
		&o.Phone,
		&o.LogoURL,
		&o.IsActive,
		&o.IsPKP,
		&o.TaxRate,
		&o.ServiceChargeRate,
		&o.RoundingMode,
		&o.RoundingValue,
		&o.IsTaxIncluded,
		&o.IsCurrentEvent,
		&o.ReceiptHeader,
		&o.ReceiptHeader2,
		&o.ReceiptFooter,
		&o.ReceiptFooter2,
		&o.UseSesiKasir,
	)
	if err != nil {
		return domain.Outlet{}, err
	}
	return o, nil
}

// PameranRepository provides PostgreSQL access to public.t_pameran.
type PameranRepository struct {
	pool *pgxpool.Pool
}

func NewPameranRepository(pool *pgxpool.Pool) *PameranRepository {
	return &PameranRepository{pool: pool}
}

var pameranSelectColumns = fmt.Sprintf(`
	p.kode_pameran,
	p.pameran_id,
	p.tenant_id,
	p.outlet_id,
	COALESCE(p.nama_pameran, ''),
	%s,
	COALESCE(p.tax_rate, 0)::float8,
	COALESCE(p.service_charge_rate, 0)::float8,
	p.rounding_mode,
	COALESCE(p.rounding_value, 0)::float8,
	p.currency_symbol,
	%s,
	p.header_struk_1,
	p.header_struk_2,
	p.footer_struk_1,
	p.footer_struk_2
`, sqlBoolExpr("p.is_current_event"), sqlBoolExpr("p.is_tax_included"))

// FindAccessiblePameran resolves exhibitions/events accessible to the user.
// Enforces tenant_id boundary for non-super-admin users.
func (r *PameranRepository) FindAccessiblePameran(ctx context.Context, user *domain.User, scopes []domain.UserScope) ([]domain.Pameran, error) {
	if user == nil {
		return []domain.Pameran{}, nil
	}

	hasBroadScope := user.IsSuperAdmin()
	var scopedTenantID *int64
	if !user.IsSuperAdmin() {
		if user.TenantID != nil && *user.TenantID > 0 {
			scopedTenantID = user.TenantID
		}
		for _, s := range scopes {
			if scopedTenantID == nil && s.TenantID != nil && *s.TenantID > 0 {
				scopedTenantID = s.TenantID
			}
			if s.OutletID == nil && s.BranchID == nil {
				hasBroadScope = true
			}
		}
	}

	var (
		rows pgx.Rows
		err  error
	)

	if hasBroadScope || user.PameranID == nil {
		if scopedTenantID != nil {
			query := `SELECT ` + pameranSelectColumns + `
				FROM public.t_pameran p
				WHERE (p.tenant_id IS NULL OR p.tenant_id = $1)
				ORDER BY ` + sqlBoolExpr("p.is_current_event") + ` DESC, p.kode_pameran ASC`
			rows, err = r.pool.Query(ctx, query, *scopedTenantID)
		} else {
			query := `SELECT ` + pameranSelectColumns + `
				FROM public.t_pameran p
				ORDER BY ` + sqlBoolExpr("p.is_current_event") + ` DESC, p.kode_pameran ASC`
			rows, err = r.pool.Query(ctx, query)
		}
	} else {
		if scopedTenantID != nil {
			query := `SELECT ` + pameranSelectColumns + `
				FROM public.t_pameran p
				WHERE (p.tenant_id IS NULL OR p.tenant_id = $2)
				  AND (p.pameran_id = $1 OR ` + sqlBoolExpr("p.is_current_event") + `)
				ORDER BY ` + sqlBoolExpr("p.is_current_event") + ` DESC, p.kode_pameran ASC`
			rows, err = r.pool.Query(ctx, query, *user.PameranID, *scopedTenantID)
		} else {
			query := `SELECT ` + pameranSelectColumns + `
				FROM public.t_pameran p
				WHERE p.pameran_id = $1 OR ` + sqlBoolExpr("p.is_current_event") + `
				ORDER BY ` + sqlBoolExpr("p.is_current_event") + ` DESC, p.kode_pameran ASC`
			rows, err = r.pool.Query(ctx, query, *user.PameranID)
		}
	}
	if err != nil {
		return nil, fmt.Errorf("find accessible pameran: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Pameran, 0)
	for rows.Next() {
		var p domain.Pameran
		if err := rows.Scan(
			&p.KodePameran,
			&p.PameranID,
			&p.TenantID,
			&p.OutletID,
			&p.NamaPameran,
			&p.IsCurrentEvent,
			&p.TaxRate,
			&p.ServiceChargeRate,
			&p.RoundingMode,
			&p.RoundingValue,
			&p.CurrencySymbol,
			&p.IsTaxIncluded,
			&p.HeaderStruk1,
			&p.HeaderStruk2,
			&p.FooterStruk1,
			&p.FooterStruk2,
		); err != nil {
			return nil, fmt.Errorf("scan pameran: %w", err)
		}
		items = append(items, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate pameran: %w", err)
	}
	return items, nil
}

// FindByKodePameran looks up a single exhibition/event configuration by its PK kode_pameran.
func (r *PameranRepository) FindByKodePameran(ctx context.Context, kodePameran string) (*domain.Pameran, error) {
	code := strings.TrimSpace(kodePameran)
	if code == "" {
		return nil, domain.ErrNotFound
	}
	query := `SELECT ` + pameranSelectColumns + `
		FROM public.t_pameran p
		WHERE LOWER(p.kode_pameran) = LOWER($1)
		LIMIT 1`

	var p domain.Pameran
	err := r.pool.QueryRow(ctx, query, code).Scan(
		&p.KodePameran,
		&p.PameranID,
		&p.TenantID,
		&p.OutletID,
		&p.NamaPameran,
		&p.IsCurrentEvent,
		&p.TaxRate,
		&p.ServiceChargeRate,
		&p.RoundingMode,
		&p.RoundingValue,
		&p.CurrencySymbol,
		&p.IsTaxIncluded,
		&p.HeaderStruk1,
		&p.HeaderStruk2,
		&p.FooterStruk1,
		&p.FooterStruk2,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find pameran by kode_pameran: %w", err)
	}
	return &p, nil
}
