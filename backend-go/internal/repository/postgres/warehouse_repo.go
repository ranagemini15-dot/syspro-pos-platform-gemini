package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

var allowedWarehouseTypes = map[string]bool{
	"CENTRAL_DC":     true,
	"BRANCH_WH":      true,
	"STORE_STOCK":    true,
	"EXHIBITION_BOX": true,
	"TRANSIT":        true,
	"QUARANTINE":     true,
}

var allowedLocationTypes = map[string]bool{
	"STORAGE":    true,
	"PICKING":    true,
	"RECEIVING":  true,
	"STAGING":    true,
	"QUARANTINE": true,
	"DAMAGED":    true,
}

// ListWarehouses lists warehouses strictly isolated by tenant_id with optional Entity/Branch/Outlet filters.
func (r *BackofficeRepository) ListWarehouses(ctx context.Context, filter domain.WarehouseFilter) ([]domain.Warehouse, error) {
	where := []string{"1=1"}
	args := make([]any, 0, 8)
	argIdx := 1

	if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil {
		where = append(where, fmt.Sprintf("w.tenant_id = $%d", argIdx))
		args = append(args, *tenantFilter)
		argIdx++
	}
	if !filter.IncludeInactive {
		where = append(where, "COALESCE(w.is_active, TRUE) = TRUE")
	}
	if filter.EntityID != nil && *filter.EntityID > 0 {
		where = append(where, fmt.Sprintf("w.entity_id = $%d", argIdx))
		args = append(args, *filter.EntityID)
		argIdx++
	}
	if filter.BranchID != nil && *filter.BranchID > 0 {
		where = append(where, fmt.Sprintf("w.branch_id = $%d", argIdx))
		args = append(args, *filter.BranchID)
		argIdx++
	}
	if filter.OutletID != nil && *filter.OutletID > 0 {
		where = append(where, fmt.Sprintf("w.outlet_id = $%d", argIdx))
		args = append(args, *filter.OutletID)
		argIdx++
	}
	if wtype := strings.ToUpper(strings.TrimSpace(filter.WarehouseType)); wtype != "" && wtype != "ALL" {
		where = append(where, fmt.Sprintf("UPPER(COALESCE(w.warehouse_type, '')) = $%d", argIdx))
		args = append(args, wtype)
		argIdx++
	}
	if q := strings.TrimSpace(filter.Search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf(
			"(w.warehouse_code ILIKE $%d OR w.warehouse_name ILIKE $%d OR COALESCE(e.entity_name,'') ILIKE $%d OR COALESCE(b.branch_name,'') ILIKE $%d OR COALESCE(o.outlet_name,'') ILIKE $%d)",
			argIdx, argIdx, argIdx, argIdx, argIdx,
		))
		args = append(args, like)
		argIdx++
	}

	query := `
		SELECT
			w.warehouse_id,
			COALESCE(w.tenant_id, 1),
			w.entity_id,
			e.entity_code,
			e.entity_name,
			w.branch_id,
			b.branch_code,
			b.branch_name,
			w.outlet_id,
			o.outlet_code,
			o.outlet_name,
			w.warehouse_code,
			w.warehouse_name,
			COALESCE(NULLIF(BTRIM(w.warehouse_type), ''), 'STORE_STOCK'),
			w.address,
			w.phone,
			COALESCE(w.allow_negative_stock, FALSE),
			COALESCE(w.is_active, TRUE),
			(o.default_warehouse_id IS NOT NULL AND o.default_warehouse_id = w.warehouse_id) AS is_default_for_outlet,
			COALESCE(loc_stats.total_cnt, 0) AS location_count,
			COALESCE(loc_stats.active_cnt, 0) AS active_location_count,
			w.created_by,
			w.updated_by,
			w.created_at,
			w.updated_at
		FROM public.t_inv_warehouse w
		LEFT JOIN public.t_org_entity e ON e.entity_id = w.entity_id
		LEFT JOIN public.t_org_branch b ON b.branch_id = w.branch_id
		LEFT JOIN public.t_org_outlet o ON o.outlet_id = w.outlet_id
		LEFT JOIN LATERAL (
			SELECT
				COUNT(*)::int AS total_cnt,
				COUNT(*) FILTER (WHERE COALESCE(l.is_active, TRUE))::int AS active_cnt
			FROM public.t_inv_location l
			WHERE l.warehouse_id = w.warehouse_id
		) loc_stats ON TRUE
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY COALESCE(w.is_active, TRUE) DESC, w.entity_id ASC NULLS LAST, w.warehouse_code ASC`

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.Warehouse, 0)
	for rows.Next() {
		var w domain.Warehouse
		if err := rows.Scan(
			&w.WarehouseID,
			&w.TenantID,
			&w.EntityID,
			&w.EntityCode,
			&w.EntityName,
			&w.BranchID,
			&w.BranchCode,
			&w.BranchName,
			&w.OutletID,
			&w.OutletCode,
			&w.OutletName,
			&w.WarehouseCode,
			&w.WarehouseName,
			&w.WarehouseType,
			&w.Address,
			&w.Phone,
			&w.AllowNegativeStock,
			&w.IsActive,
			&w.IsDefaultForOutlet,
			&w.LocationCount,
			&w.ActiveLocationCount,
			&w.CreatedBy,
			&w.UpdatedBy,
			&w.CreatedAt,
			&w.UpdatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, w)
	}
	return items, rows.Err()
}

// UpsertWarehouse atomically creates or updates a warehouse, validates hierarchy ownership,
// auto-seeds a default MAIN rack/bin for new warehouses, and optionally sets it as outlet default.
func (r *BackofficeRepository) UpsertWarehouse(ctx context.Context, in domain.WarehouseUpsertInput, actor string) (*domain.Warehouse, error) {
	code := strings.ToUpper(strings.TrimSpace(in.WarehouseCode))
	name := strings.TrimSpace(in.WarehouseName)
	wtype := strings.ToUpper(strings.TrimSpace(in.WarehouseType))
	if wtype == "" {
		wtype = "STORE_STOCK"
	}
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: kode gudang dan nama gudang wajib diisi", domain.ErrInvalidInput)
	}
	if in.EntityID <= 0 {
		return nil, fmt.Errorf("%w: entitas (PT) pemilik gudang wajib dipilih", domain.ErrInvalidInput)
	}
	if !allowedWarehouseTypes[wtype] {
		return nil, fmt.Errorf("%w: tipe gudang tidak valid (%s)", domain.ErrInvalidInput, wtype)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// 1. Validate Entity and resolve authoritative tenant_id
		var entityTenantID int64
		if err := tx.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_entity WHERE entity_id = $1`, in.EntityID).Scan(&entityTenantID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return fmt.Errorf("%w: entitas (PT) tidak ditemukan", domain.ErrInvalidInput)
			}
			return err
		}

		// Tenant boundary enforcement for non-developer users
		if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil && *tenantFilter != entityTenantID {
			return fmt.Errorf("%w: Anda tidak memiliki akses ke entitas di tenant lain", domain.ErrForbidden)
		}

		// 2. Validate optional Branch belongs to Entity
		branchID := in.BranchID
		if branchID != nil && *branchID <= 0 {
			branchID = nil
		}
		if branchID != nil {
			var bEntityID int64
			if err := tx.QueryRow(ctx, `SELECT entity_id FROM public.t_org_branch WHERE branch_id = $1`, *branchID).Scan(&bEntityID); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: cabang tidak ditemukan", domain.ErrInvalidInput)
				}
				return err
			}
			if bEntityID != in.EntityID {
				return fmt.Errorf("%w: cabang yang dipilih bukan bagian dari entitas (PT) tersebut", domain.ErrInvalidInput)
			}
		}

		// 3. Validate optional Outlet belongs to Entity (and sync branch_id if omitted)
		outletID := in.OutletID
		if outletID != nil && *outletID <= 0 {
			outletID = nil
		}
		if outletID != nil {
			var oEntityID int64
			var oBranchID *int64
			if err := tx.QueryRow(ctx, `SELECT entity_id, branch_id FROM public.t_org_outlet WHERE outlet_id = $1`, *outletID).Scan(&oEntityID, &oBranchID); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: outlet tidak ditemukan", domain.ErrInvalidInput)
				}
				return err
			}
			if oEntityID != in.EntityID {
				return fmt.Errorf("%w: outlet yang dipilih bukan bagian dari entitas (PT) tersebut", domain.ErrInvalidInput)
			}
			if branchID == nil && oBranchID != nil {
				branchID = oBranchID
			}
		}

		if in.WarehouseID > 0 {
			// Ensure target warehouse belongs to same tenant before update
			var existingTenantID int64
			if err := tx.QueryRow(ctx, `SELECT COALESCE(tenant_id, 1) FROM public.t_inv_warehouse WHERE warehouse_id = $1`, in.WarehouseID).Scan(&existingTenantID); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: gudang tidak ditemukan", domain.ErrNotFound)
				}
				return err
			}
			if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil && *tenantFilter != existingTenantID {
				return fmt.Errorf("%w: akses gudang lintas tenant ditolak", domain.ErrForbidden)
			}

			_, err := tx.Exec(ctx, `
				UPDATE public.t_inv_warehouse
				SET tenant_id            = $2,
				    entity_id            = $3,
				    branch_id            = $4,
				    outlet_id            = $5,
				    warehouse_code       = $6,
				    warehouse_name       = $7,
				    warehouse_type       = $8,
				    address              = $9,
				    phone                = $10,
				    allow_negative_stock = $11,
				    is_active            = $12,
				    updated_by           = $13,
				    updated_at           = NOW()
				WHERE warehouse_id = $1`,
				in.WarehouseID, entityTenantID, in.EntityID, branchID, outletID,
				code, name, wtype, trimNilPtr(in.Address), trimNilPtr(in.Phone),
				in.AllowNegativeStock, in.IsActive, actor,
			)
			if err != nil {
				return translateWarehousePgErr(err, "kode gudang sudah digunakan")
			}

			// Propagate tenant_id & entity_id to child locations for strict consistency
			_, err = tx.Exec(ctx, `
				UPDATE public.t_inv_location
				SET tenant_id = $2, entity_id = $3, updated_at = NOW()
				WHERE warehouse_id = $1`,
				in.WarehouseID, entityTenantID, in.EntityID,
			)
			if err != nil {
				return err
			}
			savedID = in.WarehouseID
		} else {
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_inv_warehouse (
					tenant_id, entity_id, branch_id, outlet_id,
					warehouse_code, warehouse_name, warehouse_type,
					address, phone, allow_negative_stock, is_active,
					created_by, updated_by, created_at, updated_at
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,NOW(),NOW())
				RETURNING warehouse_id`,
				entityTenantID, in.EntityID, branchID, outletID,
				code, name, wtype, trimNilPtr(in.Address), trimNilPtr(in.Phone),
				in.AllowNegativeStock, in.IsActive, actor,
			).Scan(&savedID); err != nil {
				return translateWarehousePgErr(err, "kode gudang sudah digunakan")
			}

			// Auto-seed default MAIN bin/location for immediate WMS readiness
			_, err := tx.Exec(ctx, `
				INSERT INTO public.t_inv_location (
					tenant_id, entity_id, warehouse_id,
					location_code, location_name, location_type,
					is_default, is_active, created_by, updated_by, created_at, updated_at
				)
				VALUES ($1, $2, $3, 'MAIN', 'Lokasi Utama Gudang', 'STORAGE', TRUE, TRUE, $4, $4, NOW(), NOW())
				ON CONFLICT DO NOTHING`,
				entityTenantID, in.EntityID, savedID, actor,
			)
			if err != nil {
				return err
			}
		}

		// Optionally set this warehouse as the default operational warehouse for the linked outlet
		if in.SetAsOutletDefault && outletID != nil {
			_, err := tx.Exec(ctx, `
				UPDATE public.t_org_outlet
				SET default_warehouse_id = $2, updated_at = NOW()
				WHERE outlet_id = $1 AND tenant_id = $3`,
				*outletID, savedID, entityTenantID,
			)
			if err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	list, err := r.ListWarehouses(ctx, domain.WarehouseFilter{IncludeInactive: true})
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].WarehouseID == savedID {
			return &list[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

// SetWarehouseStatus toggles is_active on a warehouse within tenant boundary.
func (r *BackofficeRepository) SetWarehouseStatus(ctx context.Context, warehouseID int64, isActive bool, actor string) error {
	if warehouseID <= 0 {
		return fmt.Errorf("%w: warehouse_id tidak valid", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	var (
		ct  pgconn.CommandTag
		err error
	)
	if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil {
		ct, err = r.pool.Exec(ctx, `
			UPDATE public.t_inv_warehouse
			SET is_active = $2, updated_by = $3, updated_at = NOW()
			WHERE warehouse_id = $1 AND tenant_id = $4`,
			warehouseID, isActive, actor, *tenantFilter,
		)
	} else {
		ct, err = r.pool.Exec(ctx, `
			UPDATE public.t_inv_warehouse
			SET is_active = $2, updated_by = $3, updated_at = NOW()
			WHERE warehouse_id = $1`,
			warehouseID, isActive, actor,
		)
	}
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// ListWarehouseLocations returns all rack/bin locations inside a warehouse (strictly tenant-verified).
func (r *BackofficeRepository) ListWarehouseLocations(ctx context.Context, warehouseID int64, includeInactive bool) ([]domain.WarehouseLocation, error) {
	if warehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id tidak valid", domain.ErrInvalidInput)
	}

	where := []string{"l.warehouse_id = $1", "l.deleted_at IS NULL"}
	args := []any{warehouseID}
	argIdx := 2
	if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil {
		where = append(where, fmt.Sprintf("w.tenant_id = $%d", argIdx))
		args = append(args, *tenantFilter)
		argIdx++
	}
	if !includeInactive {
		where = append(where, "COALESCE(l.is_active, TRUE) = TRUE")
	}

	query := `
		SELECT
			l.location_id,
			COALESCE(l.tenant_id, w.tenant_id, 1),
			COALESCE(l.entity_id, w.entity_id),
			l.warehouse_id,
			w.warehouse_code,
			w.warehouse_name,
			l.location_code,
			COALESCE(l.location_name, l.location_code),
			COALESCE(NULLIF(BTRIM(l.location_type), ''), 'STORAGE'),
			l.aisle,
			l.rack,
			l.bin,
			l.description,
			COALESCE(l.is_default, FALSE),
			COALESCE(l.is_active, TRUE),
			l.created_by,
			l.updated_by,
			l.created_at,
			l.updated_at
		FROM public.t_inv_location l
		JOIN public.t_inv_warehouse w ON w.warehouse_id = l.warehouse_id
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY COALESCE(l.is_default, FALSE) DESC, COALESCE(l.is_active, TRUE) DESC, l.location_code ASC`

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.WarehouseLocation, 0)
	for rows.Next() {
		var loc domain.WarehouseLocation
		if err := rows.Scan(
			&loc.LocationID,
			&loc.TenantID,
			&loc.EntityID,
			&loc.WarehouseID,
			&loc.WarehouseCode,
			&loc.WarehouseName,
			&loc.LocationCode,
			&loc.LocationName,
			&loc.LocationType,
			&loc.Aisle,
			&loc.Rack,
			&loc.Bin,
			&loc.Description,
			&loc.IsDefault,
			&loc.IsActive,
			&loc.CreatedBy,
			&loc.UpdatedBy,
			&loc.CreatedAt,
			&loc.UpdatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, loc)
	}
	return items, rows.Err()
}

// UpsertWarehouseLocation creates or updates a rack/bin inside a warehouse atomically.
func (r *BackofficeRepository) UpsertWarehouseLocation(ctx context.Context, in domain.WarehouseLocationUpsertInput, actor string) (*domain.WarehouseLocation, error) {
	code := strings.ToUpper(strings.TrimSpace(in.LocationCode))
	name := strings.TrimSpace(in.LocationName)
	ltype := strings.ToUpper(strings.TrimSpace(in.LocationType))
	if ltype == "" {
		ltype = "STORAGE"
	}
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: kode rak/lokasi dan nama rak wajib diisi", domain.ErrInvalidInput)
	}
	if !allowedLocationTypes[ltype] {
		return nil, fmt.Errorf("%w: tipe rak tidak valid (%s)", domain.ErrInvalidInput, ltype)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Verify parent warehouse & inherit tenant_id + entity_id
		var whTenantID int64
		var whEntityID *int64
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(tenant_id, 1), entity_id
			FROM public.t_inv_warehouse
			WHERE warehouse_id = $1`, in.WarehouseID).Scan(&whTenantID, &whEntityID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return fmt.Errorf("%w: gudang induk tidak ditemukan", domain.ErrNotFound)
			}
			return err
		}
		if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil && *tenantFilter != whTenantID {
			return fmt.Errorf("%w: akses rak lintas tenant ditolak", domain.ErrForbidden)
		}

		// Ensure only 1 default location per warehouse if is_default = true
		if in.IsDefault {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_inv_location
				SET is_default = FALSE, updated_at = NOW()
				WHERE warehouse_id = $1 AND location_id <> $2 AND is_default = TRUE`,
				in.WarehouseID, in.LocationID,
			); err != nil {
				return err
			}
		}

		if in.LocationID > 0 {
			ct, err := tx.Exec(ctx, `
				UPDATE public.t_inv_location
				SET tenant_id     = $2,
				    entity_id     = $3,
				    location_code = $4,
				    location_name = $5,
				    location_type = $6,
				    aisle         = $7,
				    rack          = $8,
				    bin           = $9,
				    description   = $10,
				    is_default    = $11,
				    is_active     = $12,
				    updated_by    = $13,
				    updated_at    = NOW()
				WHERE location_id = $1 AND warehouse_id = $14`,
				in.LocationID, whTenantID, whEntityID, code, name, ltype,
				trimNilPtr(in.Aisle), trimNilPtr(in.Rack), trimNilPtr(in.Bin), trimNilPtr(in.Description),
				in.IsDefault, in.IsActive, actor, in.WarehouseID,
			)
			if err != nil {
				return translateWarehousePgErr(err, "kode rak sudah digunakan di gudang ini")
			}
			if ct.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
			savedID = in.LocationID
		} else {
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_inv_location (
					tenant_id, entity_id, warehouse_id,
					location_code, location_name, location_type,
					aisle, rack, bin, description,
					is_default, is_active, created_by, updated_by, created_at, updated_at
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,NOW(),NOW())
				RETURNING location_id`,
				whTenantID, whEntityID, in.WarehouseID, code, name, ltype,
				trimNilPtr(in.Aisle), trimNilPtr(in.Rack), trimNilPtr(in.Bin), trimNilPtr(in.Description),
				in.IsDefault, in.IsActive, actor,
			).Scan(&savedID); err != nil {
				return translateWarehousePgErr(err, "kode rak sudah digunakan di gudang ini")
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListWarehouseLocations(ctx, in.WarehouseID, true)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].LocationID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

// SetWarehouseLocationStatus toggles active status on a rack/bin within tenant boundary.
func (r *BackofficeRepository) SetWarehouseLocationStatus(ctx context.Context, locationID int64, isActive bool, actor string) error {
	if locationID <= 0 {
		return fmt.Errorf("%w: location_id tidak valid", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	var (
		ct  pgconn.CommandTag
		err error
	)
	if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil {
		ct, err = r.pool.Exec(ctx, `
			UPDATE public.t_inv_location l
			SET is_active = $2, updated_by = $3, updated_at = NOW()
			FROM public.t_inv_warehouse w
			WHERE l.location_id = $1 AND w.warehouse_id = l.warehouse_id AND w.tenant_id = $4`,
			locationID, isActive, actor, *tenantFilter,
		)
	} else {
		ct, err = r.pool.Exec(ctx, `
			UPDATE public.t_inv_location
			SET is_active = $2, updated_by = $3, updated_at = NOW()
			WHERE location_id = $1`,
			locationID, isActive, actor,
		)
	}
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// DeleteWarehouseLocation performs an audit-safe soft-decommission on a non-default rack/bin
// with zero stock on hand, archiving its code so the original code can be reused while preserving
// historical GRN/transfer/opname references.
func (r *BackofficeRepository) DeleteWarehouseLocation(ctx context.Context, locationID int64) error {
	if locationID <= 0 {
		return fmt.Errorf("%w: location_id tidak valid", domain.ErrInvalidInput)
	}

	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var isDefault bool
		var whTenantID int64
		var locCode string
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(l.is_default, FALSE), COALESCE(w.tenant_id, 1), COALESCE(l.location_code, '')
			FROM public.t_inv_location l
			JOIN public.t_inv_warehouse w ON w.warehouse_id = l.warehouse_id
			WHERE l.location_id = $1
			  AND l.deleted_at IS NULL`, locationID).Scan(&isDefault, &whTenantID, &locCode); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil && *tenantFilter != whTenantID {
			return fmt.Errorf("%w: akses rak lintas tenant ditolak", domain.ErrForbidden)
		}
		if isDefault {
			return fmt.Errorf("%w: rak default utama tidak dapat dihapus; tetapkan rak lain sebagai default terlebih dahulu", domain.ErrInvalidInput)
		}

		var refCount int
		_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_inv_stock_on_hand WHERE location_id = $1 AND COALESCE(qty_on_hand, 0) <> 0`, locationID).Scan(&refCount)
		if refCount > 0 {
			return fmt.Errorf("%w: rak masih memiliki saldo stok aktif (%d baris), pindahkan stok atau nonaktifkan saja", domain.ErrInvalidInput, refCount)
		}

		archivedCode := truncateString(fmt.Sprintf("DEL-%d-%s", locationID, strings.TrimSpace(locCode)), 30)
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_inv_location
			SET location_code = $2,
			    is_active = FALSE,
			    deleted_at = NOW(),
			    updated_at = NOW()
			WHERE location_id = $1
		`, locationID, archivedCode); err != nil {
			return translateWarehousePgErr(err, "gagal mengarsipkan rak gudang")
		}
		return nil
	})
}

func trimNilPtr(s *string) *string {
	if s == nil {
		return nil
	}
	v := strings.TrimSpace(*s)
	if v == "" {
		return nil
	}
	return &v
}

func translateWarehousePgErr(err error, msg string) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && (pgErr.Code == "23505" || pgErr.Code == "23503") {
		return fmt.Errorf("%w: %s", domain.ErrInvalidInput, msg)
	}
	return err
}
