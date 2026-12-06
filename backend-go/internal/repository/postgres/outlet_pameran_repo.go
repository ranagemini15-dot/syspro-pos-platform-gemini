package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func (r *BackofficeRepository) ListPameran(ctx context.Context) ([]domain.Pameran, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var (
		rows pgx.Rows
		err  error
	)
	if tenantFilter != nil {
		query := `SELECT ` + pameranSelectColumns + `
			FROM public.t_pameran p
			WHERE (p.tenant_id IS NULL OR p.tenant_id = $1)
			ORDER BY ` + sqlBoolExpr("p.is_current_event") + ` DESC, p.kode_pameran ASC`
		rows, err = r.pool.Query(ctx, query, *tenantFilter)
	} else {
		query := `SELECT ` + pameranSelectColumns + `
			FROM public.t_pameran p
			ORDER BY ` + sqlBoolExpr("p.is_current_event") + ` DESC, p.kode_pameran ASC`
		rows, err = r.pool.Query(ctx, query)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.Pameran, 0)
	for rows.Next() {
		var p domain.Pameran
		if err := rows.Scan(
			&p.KodePameran, &p.PameranID, &p.TenantID, &p.OutletID, &p.NamaPameran, &p.IsCurrentEvent,
			&p.TaxRate, &p.ServiceChargeRate, &p.RoundingMode, &p.RoundingValue,
			&p.CurrencySymbol, &p.IsTaxIncluded, &p.HeaderStruk1, &p.HeaderStruk2,
			&p.FooterStruk1, &p.FooterStruk2,
		); err != nil {
			return nil, err
		}
		items = append(items, p)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) UpsertPameran(ctx context.Context, in domain.PameranUpsertInput) (*domain.Pameran, error) {
	code := strings.TrimSpace(in.KodePameran)
	if code == "" {
		return nil, fmt.Errorf("%w: kode_pameran is required", domain.ErrInvalidInput)
	}
	currFlag := "N"
	if in.IsCurrentEvent {
		currFlag = "Y"
	}
	currency := strings.TrimSpace(in.CurrencySymbol)
	if currency == "" {
		currency = "Rp"
	}
	roundingMode := strings.ToUpper(strings.TrimSpace(in.RoundingMode))
	if roundingMode == "" {
		roundingMode = "NONE"
	}
	roundingVal := in.RoundingValue
	if roundingVal <= 0 {
		roundingVal = 100
	}

	tenantFilter := domain.EffectiveTenantFilter(ctx)
	writeTenantID := int64(1)
	if tw := domain.EffectiveTenantWriteID(ctx); tw != nil && *tw > 0 {
		writeTenantID = *tw
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var existingTenantID *int64
		var linkedOutletID *int64
		exists := false
		if err := tx.QueryRow(ctx, `
			SELECT tenant_id, outlet_id
			FROM public.t_pameran
			WHERE LOWER(kode_pameran) = LOWER($1)
			LIMIT 1
		`, code).Scan(&existingTenantID, &linkedOutletID); err == nil {
			exists = true
		}

		if exists && tenantFilter != nil && existingTenantID != nil && *existingTenantID != *tenantFilter {
			return domain.ErrForbidden
		}
		effTenantID := writeTenantID
		if existingTenantID != nil && *existingTenantID > 0 {
			effTenantID = *existingTenantID
		}

		if in.IsCurrentEvent {
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_pameran
				SET is_current_event = 'N'
				WHERE LOWER(kode_pameran) <> LOWER($1)
				  AND (tenant_id IS NULL OR tenant_id = $2)
			`, code, effTenantID)
		}

		if exists {
			_, err := tx.Exec(ctx, `
				UPDATE public.t_pameran
				SET nama_pameran = $2,
				    is_current_event = $3,
				    tax_rate = $4,
				    service_charge_rate = $5,
				    rounding_mode = $6,
				    rounding_value = $7,
				    currency_symbol = $8,
				    is_tax_included = $9,
				    header_struk_1 = NULLIF($10, ''),
				    header_struk_2 = NULLIF($11, ''),
				    footer_struk_1 = NULLIF($12, ''),
				    footer_struk_2 = NULLIF($13, ''),
				    tenant_id = COALESCE(tenant_id, $14),
				    is_active = true,
				    updated_at = NOW()
				WHERE LOWER(kode_pameran) = LOWER($1)
			`, code, strings.TrimSpace(in.NamaPameran), currFlag, in.TaxRate, in.ServiceChargeRate,
				roundingMode, roundingVal, currency, in.IsTaxIncluded,
				strings.TrimSpace(in.HeaderStruk1), strings.TrimSpace(in.HeaderStruk2),
				strings.TrimSpace(in.FooterStruk1), strings.TrimSpace(in.FooterStruk2), effTenantID)
			if err != nil {
				return err
			}
		} else {
			var nextID int64
			_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(pameran_id), 0) + 1 FROM public.t_pameran`).Scan(&nextID)
			_, err := tx.Exec(ctx, `
				INSERT INTO public.t_pameran (
					pameran_id, tenant_id, kode_pameran, nama_pameran, is_current_event,
					tax_rate, service_charge_rate, rounding_mode, rounding_value,
					currency_symbol, is_tax_included, header_struk_1, header_struk_2,
					footer_struk_1, footer_struk_2, is_active, tanggal_entry, created_at
				)
				VALUES (
					$1, $2, $3, $4, $5,
					$6, $7, $8, $9,
					$10, $11, NULLIF($12, ''), NULLIF($13, ''),
					NULLIF($14, ''), NULLIF($15, ''), true, NOW(), NOW()
				)
			`, nextID, effTenantID, code, strings.TrimSpace(in.NamaPameran), currFlag,
				in.TaxRate, in.ServiceChargeRate, roundingMode, roundingVal,
				currency, in.IsTaxIncluded, strings.TrimSpace(in.HeaderStruk1), strings.TrimSpace(in.HeaderStruk2),
				strings.TrimSpace(in.FooterStruk1), strings.TrimSpace(in.FooterStruk2))
			if err != nil {
				return err
			}
		}

		// Keep linked t_org_outlet operational settings synchronized when bridged
		if linkedOutletID != nil && *linkedOutletID > 0 {
			if in.IsCurrentEvent {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_org_outlet
					SET is_current_event = false
					WHERE outlet_id <> $1 AND tenant_id = $2
				`, *linkedOutletID, effTenantID)
			}
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_org_outlet
				SET outlet_name = $2,
				    is_current_event = $3,
				    tax_rate = $4,
				    service_charge_rate = $5,
				    rounding_mode = $6,
				    rounding_value = $7,
				    is_tax_included = $8,
				    receipt_header = NULLIF($9, ''),
				    receipt_header_2 = NULLIF($10, ''),
				    receipt_footer = NULLIF($11, ''),
				    receipt_footer_2 = NULLIF($12, ''),
				    updated_at = NOW()
				WHERE outlet_id = $1
			`, *linkedOutletID, strings.TrimSpace(in.NamaPameran), in.IsCurrentEvent, in.TaxRate, in.ServiceChargeRate,
				roundingMode, roundingVal, in.IsTaxIncluded,
				strings.TrimSpace(in.HeaderStruk1), strings.TrimSpace(in.HeaderStruk2),
				strings.TrimSpace(in.FooterStruk1), strings.TrimSpace(in.FooterStruk2))
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("upsert t_pameran: %w", err)
	}

	pRepo := NewPameranRepository(r.pool)
	return pRepo.FindByKodePameran(ctx, code)
}

func (r *BackofficeRepository) ListOutlets(ctx context.Context) ([]domain.Outlet, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var (
		rows pgx.Rows
		err  error
	)
	if tenantFilter != nil {
		query := `SELECT ` + outletSelectColumns + `
			FROM public.t_org_outlet o` + outletJoinHierarchy + `
			WHERE COALESCE(o.tenant_id, e.tenant_id) = $1
			ORDER BY COALESCE(o.is_current_event, false) DESC, o.outlet_id ASC`
		rows, err = r.pool.Query(ctx, query, *tenantFilter)
	} else {
		query := `SELECT ` + outletSelectColumns + `
			FROM public.t_org_outlet o` + outletJoinHierarchy + `
			ORDER BY COALESCE(o.is_current_event, false) DESC, o.outlet_id ASC`
		rows, err = r.pool.Query(ctx, query)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.Outlet, 0)
	for rows.Next() {
		o, err := scanOutlet(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, o)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) UpsertOutlet(ctx context.Context, in domain.OutletUpsertInput) (*domain.Outlet, error) {
	code := strings.TrimSpace(in.OutletCode)
	name := strings.TrimSpace(in.OutletName)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: outlet_code dan outlet_name wajib diisi", domain.ErrInvalidInput)
	}

	outletType := strings.ToUpper(strings.TrimSpace(in.OutletType))
	switch outletType {
	case "STORE", "EXHIBITION", "WAREHOUSE", "ONLINE", "POPUP", "KIOSK", "MALL", "CONSIGNMENT":
	default:
		if outletType == "" {
			outletType = "STORE"
		}
	}

	roundingMode := strings.ToUpper(strings.TrimSpace(in.RoundingMode))
	switch roundingMode {
	case "NONE", "NEAREST", "UP", "DOWN":
	default:
		roundingMode = "NONE"
	}
	roundingVal := in.RoundingValue
	if roundingVal <= 0 {
		roundingVal = 100
	}
	isTaxIncluded := true
	if in.IsTaxIncluded != nil {
		isTaxIncluded = *in.IsTaxIncluded
	}

	tenantFilter := domain.EffectiveTenantFilter(ctx)

	var outletID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		branchID := in.BranchID
		if branchID <= 0 {
			if tenantFilter != nil {
				_ = tx.QueryRow(ctx, `
					SELECT branch_id FROM public.t_org_branch
					WHERE tenant_id = $1 AND `+sqlBoolExpr("is_active")+`
					ORDER BY branch_id ASC LIMIT 1
				`, *tenantFilter).Scan(&branchID)
			} else {
				_ = tx.QueryRow(ctx, `
					SELECT branch_id FROM public.t_org_branch
					WHERE `+sqlBoolExpr("is_active")+`
					ORDER BY branch_id ASC LIMIT 1
				`).Scan(&branchID)
			}
			if branchID <= 0 {
				return fmt.Errorf("%w: branch_id wajib dipilih (belum ada cabang aktif)", domain.ErrInvalidInput)
			}
		}

		// Derive parent (tenant_id, entity_id) strictly from t_org_branch (enforced by Composite FKs)
		var tenantID, entityID int64
		if err := tx.QueryRow(ctx, `
			SELECT b.tenant_id, b.entity_id
			FROM public.t_org_branch b
			WHERE b.branch_id = $1
			LIMIT 1
		`, branchID).Scan(&tenantID, &entityID); err != nil {
			return fmt.Errorf("%w: cabang (branch_id=%d) tidak ditemukan", domain.ErrInvalidInput, branchID)
		}

		if tenantFilter != nil && tenantID != *tenantFilter {
			return domain.ErrForbidden
		}

		var oldCode string
		if in.OutletID > 0 {
			var existingTenantID int64
			if err := tx.QueryRow(ctx, `
				SELECT COALESCE(tenant_id, 0), COALESCE(outlet_code, '')
				FROM public.t_org_outlet
				WHERE outlet_id = $1
				LIMIT 1
			`, in.OutletID).Scan(&existingTenantID, &oldCode); err != nil {
				return domain.ErrNotFound
			}
			if tenantFilter != nil && existingTenantID > 0 && existingTenantID != *tenantFilter {
				return domain.ErrForbidden
			}
		}

		if in.IsCurrentEvent {
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_org_outlet
				SET is_current_event = false
				WHERE tenant_id = $1 AND outlet_id <> $2
			`, tenantID, in.OutletID)
		}

		if in.OutletID > 0 {
			_, err := tx.Exec(ctx, `
				UPDATE public.t_org_outlet
				SET tenant_id = $2,
				    entity_id = $3,
				    branch_id = $4,
				    outlet_code = $5,
				    outlet_name = $6,
				    outlet_type = $7,
				    alamat = NULLIF($8, ''),
				    kota = NULLIF($9, ''),
				    provinsi = NULLIF($10, ''),
				    kode_pos = NULLIF($11, ''),
				    phone = NULLIF($12, ''),
				    email = NULLIF($13, ''),
				    manager_name = NULLIF($14, ''),
				    manager_phone = NULLIF($15, ''),
				    operating_hours = NULLIF($16, ''),
				    maps_url = NULLIF($17, ''),
				    logo_url = NULLIF($18, ''),
				    is_active = $19,
				    is_pkp = $20,
				    tax_rate = $21,
				    service_charge_rate = $22,
				    rounding_mode = $23,
				    rounding_value = $24,
				    is_tax_included = $25,
				    is_current_event = $26,
				    receipt_header = NULLIF($27, ''),
				    receipt_header_2 = NULLIF($28, ''),
				    receipt_footer = NULLIF($29, ''),
				    receipt_footer_2 = NULLIF($30, ''),
				    use_sesi_kasir = $31,
				    updated_at = NOW()
				WHERE outlet_id = $1
			`, in.OutletID, tenantID, entityID, branchID, code, name, outletType,
				strings.TrimSpace(in.Alamat), strings.TrimSpace(in.Kota),
				strings.TrimSpace(in.Provinsi), strings.TrimSpace(in.KodePos),
				strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email),
				strings.TrimSpace(in.ManagerName), strings.TrimSpace(in.ManagerPhone),
				strings.TrimSpace(in.OperatingHours), strings.TrimSpace(in.MapsURL),
				strings.TrimSpace(in.LogoURL),
				in.IsActive, in.IsPKP, in.TaxRate, in.ServiceChargeRate,
				roundingMode, roundingVal, isTaxIncluded, in.IsCurrentEvent,
				strings.TrimSpace(in.ReceiptHeader), strings.TrimSpace(in.ReceiptHeader2),
				strings.TrimSpace(in.ReceiptFooter), strings.TrimSpace(in.ReceiptFooter2), in.UseSesiKasir)
			if err != nil {
				return err
			}
			outletID = in.OutletID
		} else {
			var existingID int64
			var existingTenantID int64
			if err := tx.QueryRow(ctx, `
				SELECT outlet_id, COALESCE(tenant_id, 0)
				FROM public.t_org_outlet
				WHERE LOWER(outlet_code) = LOWER($1)
				LIMIT 1
			`, code).Scan(&existingID, &existingTenantID); err == nil && existingID > 0 {
				if tenantFilter != nil && existingTenantID > 0 && existingTenantID != *tenantFilter {
					return domain.ErrForbidden
				}
				_, err := tx.Exec(ctx, `
					UPDATE public.t_org_outlet
					SET tenant_id = $2,
					    entity_id = $3,
					    branch_id = $4,
					    outlet_name = $5,
					    outlet_type = $6,
					    alamat = NULLIF($7, ''),
					    kota = NULLIF($8, ''),
					    provinsi = NULLIF($9, ''),
					    kode_pos = NULLIF($10, ''),
					    phone = NULLIF($11, ''),
					    email = NULLIF($12, ''),
					    manager_name = NULLIF($13, ''),
					    manager_phone = NULLIF($14, ''),
					    operating_hours = NULLIF($15, ''),
					    maps_url = NULLIF($16, ''),
					    logo_url = NULLIF($17, ''),
					    is_active = $18,
					    is_pkp = $19,
					    tax_rate = $20,
					    service_charge_rate = $21,
					    rounding_mode = $22,
					    rounding_value = $23,
					    is_tax_included = $24,
					    is_current_event = $25,
					    receipt_header = NULLIF($26, ''),
					    receipt_header_2 = NULLIF($27, ''),
					    receipt_footer = NULLIF($28, ''),
					    receipt_footer_2 = NULLIF($29, ''),
					    use_sesi_kasir = $30,
					    updated_at = NOW()
					WHERE outlet_id = $1
				`, existingID, tenantID, entityID, branchID, name, outletType,
					strings.TrimSpace(in.Alamat), strings.TrimSpace(in.Kota),
					strings.TrimSpace(in.Provinsi), strings.TrimSpace(in.KodePos),
					strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email),
					strings.TrimSpace(in.ManagerName), strings.TrimSpace(in.ManagerPhone),
					strings.TrimSpace(in.OperatingHours), strings.TrimSpace(in.MapsURL),
					strings.TrimSpace(in.LogoURL),
					in.IsActive, in.IsPKP, in.TaxRate, in.ServiceChargeRate,
					roundingMode, roundingVal, isTaxIncluded, in.IsCurrentEvent,
					strings.TrimSpace(in.ReceiptHeader), strings.TrimSpace(in.ReceiptHeader2),
					strings.TrimSpace(in.ReceiptFooter), strings.TrimSpace(in.ReceiptFooter2), in.UseSesiKasir)
				if err != nil {
					return err
				}
				outletID = existingID
			} else {
				var nextID int64
				_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(outlet_id), 0) + 1 FROM public.t_org_outlet`).Scan(&nextID)
				if err := tx.QueryRow(ctx, `
					INSERT INTO public.t_org_outlet (
						outlet_id, tenant_id, entity_id, branch_id, outlet_code, outlet_name, outlet_type,
						alamat, kota, provinsi, kode_pos, phone, email, manager_name, manager_phone, operating_hours, maps_url,
						logo_url, is_active, is_pkp, tax_rate, service_charge_rate,
						rounding_mode, rounding_value, is_tax_included, is_current_event,
						receipt_header, receipt_header_2, receipt_footer, receipt_footer_2,
						use_sesi_kasir, created_at, updated_at
					)
					VALUES (
						$1, $2, $3, $4, $5, $6, $7,
						NULLIF($8, ''), NULLIF($9, ''), NULLIF($10, ''), NULLIF($11, ''),
						NULLIF($12, ''), NULLIF($13, ''), NULLIF($14, ''), NULLIF($15, ''), NULLIF($16, ''), NULLIF($17, ''),
						NULLIF($18, ''), $19, $20, $21, $22,
						$23, $24, $25, $26,
						NULLIF($27, ''), NULLIF($28, ''), NULLIF($29, ''), NULLIF($30, ''),
						$31, NOW(), NOW()
					)
					RETURNING outlet_id
				`, nextID, tenantID, entityID, branchID, code, name, outletType,
					strings.TrimSpace(in.Alamat), strings.TrimSpace(in.Kota),
					strings.TrimSpace(in.Provinsi), strings.TrimSpace(in.KodePos),
					strings.TrimSpace(in.Phone), strings.TrimSpace(in.Email),
					strings.TrimSpace(in.ManagerName), strings.TrimSpace(in.ManagerPhone),
					strings.TrimSpace(in.OperatingHours), strings.TrimSpace(in.MapsURL),
					strings.TrimSpace(in.LogoURL),
					in.IsActive, in.IsPKP, in.TaxRate, in.ServiceChargeRate,
					roundingMode, roundingVal, isTaxIncluded, in.IsCurrentEvent,
					strings.TrimSpace(in.ReceiptHeader), strings.TrimSpace(in.ReceiptHeader2),
					strings.TrimSpace(in.ReceiptFooter), strings.TrimSpace(in.ReceiptFooter2), in.UseSesiKasir).Scan(&outletID); err != nil {
					return err
				}
			}
		}

		syncPrimaryOrgAddressUpsert(ctx, tx, tenantID, "OUTLET", outletID, "OPERATIONAL", "Alamat Lokasi Outlet",
			in.Alamat, in.Kota, in.Provinsi, in.KodePos, in.Phone, in.Email, in.ManagerName, in.MapsURL, "backoffice")

		// Atomic SSOT Bridge: auto-sync t_org_outlet -> t_pameran for backward-compatible POS & reports
		currFlag := "N"
		if in.IsCurrentEvent {
			currFlag = "Y"
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_pameran
				SET is_current_event = 'N'
				WHERE (tenant_id IS NULL OR tenant_id = $1)
				  AND COALESCE(outlet_id, -1) <> $2
				  AND LOWER(kode_pameran) <> LOWER($3)
			`, tenantID, outletID, code)
		}

		var existingPameranCode string
		pErr := tx.QueryRow(ctx, `
			SELECT kode_pameran
			FROM public.t_pameran
			WHERE outlet_id = $1 OR LOWER(kode_pameran) = LOWER($2) OR ($3 <> '' AND LOWER(kode_pameran) = LOWER($3))
			ORDER BY (outlet_id = $1) DESC
			LIMIT 1
		`, outletID, code, oldCode).Scan(&existingPameranCode)

		if pErr == nil && existingPameranCode != "" {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_pameran
				SET tenant_id = $2,
				    outlet_id = $3,
				    nama_pameran = $4,
				    tipe_lokasi = $5,
				    alamat_lokasi = NULLIF($6, ''),
				    kota = NULLIF($7, ''),
				    telepon = NULLIF($8, ''),
				    is_current_event = $9,
				    tax_rate = $10,
				    service_charge_rate = $11,
				    rounding_mode = $12,
				    rounding_value = $13,
				    is_tax_included = $14,
				    header_struk_1 = NULLIF($15, ''),
				    header_struk_2 = NULLIF($16, ''),
				    footer_struk_1 = NULLIF($17, ''),
				    footer_struk_2 = NULLIF($18, ''),
				    is_active = $19,
				    updated_at = NOW()
				WHERE kode_pameran = $1
			`, existingPameranCode, tenantID, outletID, name, outletType,
				strings.TrimSpace(in.Alamat), strings.TrimSpace(in.Kota), strings.TrimSpace(in.Phone),
				currFlag, in.TaxRate, in.ServiceChargeRate,
				roundingMode, roundingVal, isTaxIncluded,
				strings.TrimSpace(in.ReceiptHeader), strings.TrimSpace(in.ReceiptHeader2),
				strings.TrimSpace(in.ReceiptFooter), strings.TrimSpace(in.ReceiptFooter2), in.IsActive); err != nil {
				return fmt.Errorf("sync update t_pameran: %w", err)
			}
		} else {
			var nextPameranID int64
			_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(pameran_id), 0) + 1 FROM public.t_pameran`).Scan(&nextPameranID)
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_pameran (
					pameran_id, tenant_id, outlet_id, kode_pameran, nama_pameran,
					tipe_lokasi, alamat_lokasi, kota, telepon, is_current_event,
					tax_rate, service_charge_rate, rounding_mode, rounding_value,
					currency_symbol, is_tax_included, header_struk_1, header_struk_2,
					footer_struk_1, footer_struk_2, is_active, tanggal_entry, created_at
				)
				VALUES (
					$1, $2, $3, $4, $5,
					$6, NULLIF($7, ''), NULLIF($8, ''), NULLIF($9, ''), $10,
					$11, $12, $13, $14,
					'Rp', $15, NULLIF($16, ''), NULLIF($17, ''),
					NULLIF($18, ''), NULLIF($19, ''), $20, NOW(), NOW()
				)
			`, nextPameranID, tenantID, outletID, code, name,
				outletType, strings.TrimSpace(in.Alamat), strings.TrimSpace(in.Kota), strings.TrimSpace(in.Phone), currFlag,
				in.TaxRate, in.ServiceChargeRate, roundingMode, roundingVal,
				isTaxIncluded, strings.TrimSpace(in.ReceiptHeader), strings.TrimSpace(in.ReceiptHeader2),
				strings.TrimSpace(in.ReceiptFooter), strings.TrimSpace(in.ReceiptFooter2), in.IsActive); err != nil {
				return fmt.Errorf("sync insert t_pameran: %w", err)
			}
		}

		// Auto-provision default operational warehouse in t_inv_warehouse if outlet does not yet have one
		var currentWhID *int64
		_ = tx.QueryRow(ctx, `SELECT default_warehouse_id FROM public.t_org_outlet WHERE outlet_id = $1`, outletID).Scan(&currentWhID)
		if currentWhID == nil || *currentWhID <= 0 {
			whCode := "WH-" + strings.ToUpper(code)
			whType := "STORE_STOCK"
			switch outletType {
			case "EXHIBITION", "POPUP":
				whType = "EXHIBITION_STOCK"
			case "WAREHOUSE":
				whType = "CENTRAL_DC"
			}
			var whID int64
			if err := tx.QueryRow(ctx, `
				SELECT warehouse_id FROM public.t_inv_warehouse
				WHERE outlet_id = $1 OR LOWER(warehouse_code) = LOWER($2)
				LIMIT 1
			`, outletID, whCode).Scan(&whID); err != nil || whID <= 0 {
				_ = tx.QueryRow(ctx, `
					INSERT INTO public.t_inv_warehouse (
						tenant_id, entity_id, branch_id, outlet_id,
						warehouse_code, warehouse_name, warehouse_type,
						address, phone, allow_negative_stock, is_active, created_at
					)
					VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, ''), NULLIF($9, ''), true, true, NOW())
					RETURNING warehouse_id
				`, tenantID, entityID, branchID, outletID, whCode, "Gudang "+name, whType,
					strings.TrimSpace(in.Alamat), strings.TrimSpace(in.Phone)).Scan(&whID)
			}
			if whID > 0 {
				_, _ = tx.Exec(ctx, `UPDATE public.t_org_outlet SET default_warehouse_id = $2 WHERE outlet_id = $1`, outletID, whID)
			}
		}

		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("upsert t_org_outlet: %w", err)
	}

	oRepo := NewOutletRepository(r.pool)
	return oRepo.FindByCodeOrID(ctx, code, &outletID)
}
