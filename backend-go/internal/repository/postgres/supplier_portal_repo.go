package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func normalizeSupplierSubRole(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "SALES_OPS", "FINANCE", "WAREHOUSE":
		return strings.ToUpper(strings.TrimSpace(raw))
	default:
		return "OWNER"
	}
}

// --- Backoffice Admin Management of B2B Supplier Portal Accounts ---

func (r *BackofficeRepository) ListSupplierPortalAccounts(ctx context.Context, kodeSuplier string) ([]domain.SupplierPortalAccount, error) {
	code := strings.TrimSpace(kodeSuplier)
	if code == "" {
		return nil, fmt.Errorf("%w: kode_suplier wajib diisi", domain.ErrInvalidInput)
	}
	var tenantArg any
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		tenantArg = *tf
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			`+sqlInt64Expr("u.user_id")+`,
			COALESCE(u.tenant_id, 1)::bigint,
			COALESCE(BTRIM(u.supplier_code), ''),
			COALESCE(s.nama_suplier, ''),
			COALESCE(u.user_name, ''),
			COALESCE(NULLIF(BTRIM(u.full_name), ''), COALESCE(u.name, u.user_name, '')),
			COALESCE(u.email, ''),
			COALESCE(u.phone, ''),
			COALESCE(NULLIF(BTRIM(u.supplier_sub_role), ''), 'OWNER'),
			`+sqlBoolExpr("u.active")+`,
			u.created_at
		FROM public.t_user u
		LEFT JOIN public.t_suplier s ON UPPER(BTRIM(s.kode_suplier)) = UPPER(BTRIM(u.supplier_code))
		WHERE u.deleted_at IS NULL
		  AND u.role_id = $1
		  AND UPPER(BTRIM(COALESCE(u.supplier_code, ''))) = UPPER($2)
		  AND ($3::bigint IS NULL OR u.tenant_id = $3::bigint)
		ORDER BY u.created_at DESC NULLS LAST, u.user_name ASC
	`, domain.RoleIDSupplier, code, tenantArg)
	if err != nil {
		return nil, fmt.Errorf("list supplier portal accounts: %w", err)
	}
	defer rows.Close()

	out := make([]domain.SupplierPortalAccount, 0)
	for rows.Next() {
		var a domain.SupplierPortalAccount
		if err := rows.Scan(
			&a.UserID, &a.TenantID, &a.SupplierCode, &a.SupplierName,
			&a.UserName, &a.FullName, &a.Email, &a.Phone,
			&a.SupplierSubRole, &a.IsActive, &a.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertSupplierPortalAccount(ctx context.Context, in domain.SupplierPortalAccountUpsertInput, actor string) (*domain.SupplierPortalAccount, error) {
	supCode := strings.TrimSpace(in.SupplierCode)
	uname := strings.TrimSpace(in.UserName)
	fullName := strings.TrimSpace(in.FullName)
	if supCode == "" || uname == "" || fullName == "" {
		return nil, fmt.Errorf("%w: supplier_code, user_name, dan full_name wajib diisi", domain.ErrInvalidInput)
	}
	subRole := normalizeSupplierSubRole(in.SupplierSubRole)
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	activeFlag := "1"
	if !isActive {
		activeFlag = "0"
	}

	tenantID := effectiveWriteTenantID(ctx)
	var supTenant *int64
	var supName string
	if err := r.pool.QueryRow(ctx, `
		SELECT tenant_id, COALESCE(nama_suplier, kode_suplier)
		FROM public.t_suplier
		WHERE UPPER(BTRIM(kode_suplier)) = UPPER($1)
		LIMIT 1
	`, supCode).Scan(&supTenant, &supName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: supplier %s tidak ditemukan", domain.ErrNotFound, supCode)
		}
		return nil, err
	}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && supTenant != nil && *supTenant != *tf {
		return nil, domain.ErrForbidden
	}
	if supTenant != nil && *supTenant > 0 {
		tenantID = *supTenant
	}

	var hashStr string
	if strings.TrimSpace(in.Password) != "" {
		if len(strings.TrimSpace(in.Password)) < 6 {
			return nil, fmt.Errorf("%w: password minimal 6 karakter", domain.ErrInvalidInput)
		}
		h, err := bcrypt.GenerateFromPassword([]byte(strings.TrimSpace(in.Password)), bcrypt.DefaultCost)
		if err != nil {
			return nil, fmt.Errorf("hash supplier password: %w", err)
		}
		hashStr = string(h)
	} else if in.UserID <= 0 {
		return nil, fmt.Errorf("%w: password wajib diisi untuk akun supplier baru (minimal 6 karakter)", domain.ErrInvalidInput)
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.UserID > 0 {
			savedID = in.UserID
			var existingRole *int64
			var existingTenant *int64
			if err := tx.QueryRow(ctx, `
				SELECT role_id, tenant_id FROM public.t_user
				WHERE BTRIM(user_id::text) = $1 AND deleted_at IS NULL
			`, strconv.FormatInt(in.UserID, 10)).Scan(&existingRole, &existingTenant); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return domain.ErrNotFound
				}
				return err
			}
			if existingRole == nil || *existingRole != domain.RoleIDSupplier {
				return fmt.Errorf("%w: akun ini bukan akun Portal B2B Supplier", domain.ErrForbidden)
			}
			if tf := domain.EffectiveTenantFilter(ctx); tf != nil && existingTenant != nil && *existingTenant != *tf {
				return domain.ErrForbidden
			}

			if hashStr != "" {
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_user
					SET full_name = $2, name = $3, email = NULLIF($4, ''), phone = NULLIF($5, ''),
					    supplier_sub_role = $6, active = $7,
					    password = LEFT($8::text, 60)::varchar, password_hash = $8::text,
					    updated_by = $9, updated_at = NOW()
					WHERE BTRIM(user_id::text) = $1
				`, strconv.FormatInt(in.UserID, 10), truncateString(fullName, 120), truncateString(fullName, 60),
					strings.TrimSpace(in.Email), strings.TrimSpace(in.Phone),
					subRole, activeFlag, hashStr, truncateString(actor, 50)); err != nil {
					return fmt.Errorf("update supplier account with password: %w", err)
				}
			} else {
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_user
					SET full_name = $2, name = $3, email = NULLIF($4, ''), phone = NULLIF($5, ''),
					    supplier_sub_role = $6, active = $7,
					    updated_by = $8, updated_at = NOW()
					WHERE BTRIM(user_id::text) = $1
				`, strconv.FormatInt(in.UserID, 10), truncateString(fullName, 120), truncateString(fullName, 60),
					strings.TrimSpace(in.Email), strings.TrimSpace(in.Phone),
					subRole, activeFlag, truncateString(actor, 50)); err != nil {
					return fmt.Errorf("update supplier account: %w", err)
				}
			}
		} else {
			var dup bool
			_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_user WHERE LOWER(user_name) = LOWER($1))`, uname).Scan(&dup)
			if dup {
				return fmt.Errorf("%w: username %q sudah digunakan", domain.ErrInvalidInput, uname)
			}
			var nextID int64
			_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(`+sqlInt64Expr("user_id")+`), 0) + 1 FROM public.t_user`).Scan(&nextID)
			savedID = nextID

			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_user (
					user_id, user_name, name, full_name, email, phone,
					password, password_hash,
					role_id, tenant_id, user_scope_level, active, is_login,
					user_type, external_note, supplier_code, supplier_sub_role,
					created_by, created_at
				)
				VALUES (
					$1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''),
					LEFT($7::text, 60)::varchar, $7::text,
					$8, $9, 'TENANT', $10, false,
					'OUTSOURCE', $11, $12, $13,
					$14, NOW()
				)
			`, strconv.FormatInt(nextID, 10), truncateString(uname, 60),
				truncateString(fullName, 60), truncateString(fullName, 120),
				strings.TrimSpace(in.Email), strings.TrimSpace(in.Phone),
				hashStr, domain.RoleIDSupplier, tenantID, activeFlag,
				truncateString("B2B Supplier Portal: "+supName+" ("+supCode+")", 250),
				supCode, subRole, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert supplier portal account: %w", err)
			}
		}

		// Pastikan portal_enabled otomatis aktif saat akun dibuat/diaktifkan
		if isActive {
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_suplier
				SET portal_enabled = TRUE, tenant_id = COALESCE(tenant_id, $2), updated_at = NOW()
				WHERE UPPER(BTRIM(kode_suplier)) = UPPER($1)
			`, supCode, tenantID)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &domain.SupplierPortalAccount{
		UserID:          savedID,
		TenantID:        tenantID,
		SupplierCode:    supCode,
		SupplierName:    supName,
		UserName:        uname,
		FullName:        fullName,
		Email:           strings.TrimSpace(in.Email),
		Phone:           strings.TrimSpace(in.Phone),
		SupplierSubRole: subRole,
		IsActive:        isActive,
	}, nil
}

func (r *BackofficeRepository) SetSupplierPortalAccountActive(ctx context.Context, userID int64, active bool, actor string) error {
	if userID <= 0 {
		return fmt.Errorf("%w: user_id tidak valid", domain.ErrInvalidInput)
	}
	var roleID *int64
	var tenantID *int64
	if err := r.pool.QueryRow(ctx, `
		SELECT role_id, tenant_id FROM public.t_user WHERE BTRIM(user_id::text) = $1 AND deleted_at IS NULL
	`, strconv.FormatInt(userID, 10)).Scan(&roleID, &tenantID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if roleID == nil || *roleID != domain.RoleIDSupplier {
		return domain.ErrForbidden
	}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && tenantID != nil && *tenantID != *tf {
		return domain.ErrForbidden
	}
	flag := "0"
	if active {
		flag = "1"
	}
	_, err := r.pool.Exec(ctx, `
		UPDATE public.t_user SET active = $2, updated_by = $3, updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, strconv.FormatInt(userID, 10), flag, truncateString(actor, 50))
	return err
}

func (r *BackofficeRepository) ResetSupplierPortalPassword(ctx context.Context, userID int64, newPassword, actor string) error {
	pwd := strings.TrimSpace(newPassword)
	if userID <= 0 || len(pwd) < 6 {
		return fmt.Errorf("%w: password baru minimal 6 karakter", domain.ErrInvalidInput)
	}
	var roleID *int64
	var tenantID *int64
	if err := r.pool.QueryRow(ctx, `
		SELECT role_id, tenant_id FROM public.t_user WHERE BTRIM(user_id::text) = $1 AND deleted_at IS NULL
	`, strconv.FormatInt(userID, 10)).Scan(&roleID, &tenantID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if roleID == nil || *roleID != domain.RoleIDSupplier {
		return domain.ErrForbidden
	}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && tenantID != nil && *tenantID != *tf {
		return domain.ErrForbidden
	}
	h, err := bcrypt.GenerateFromPassword([]byte(pwd), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET password = LEFT($2::text, 60)::varchar, password_hash = $2::text, updated_by = $3, updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, strconv.FormatInt(userID, 10), string(h), truncateString(actor, 50))
	return err
}

// --- Hard-Scoped B2B Supplier Portal Read Endpoints (/api/v1/supplier/*) ---

func (r *BackofficeRepository) loadSupplierPortalProfile(ctx context.Context, tenantID int64, supplierCode, subRole string) (*domain.SupplierPortalProfile, error) {
	var p domain.SupplierPortalProfile
	err := r.pool.QueryRow(ctx, `
		SELECT
			COALESCE(BTRIM(kode_suplier), ''),
			COALESCE(nama_suplier, kode_suplier),
			COALESCE(kota_suplier, ''),
			COALESCE(telepon_suplier, ''),
			COALESCE(email_suplier, ''),
			COALESCE(kontak_suplier, ''),
			COALESCE(NULLIF(BTRIM(business_model), ''), 'OUTRIGHT'),
			COALESCE(portal_enabled, false),
			COALESCE(portal_show_retail_price, false),
			COALESCE(lead_time_days, 7),
			COALESCE(payment_terms_days, 30),
			COALESCE(min_order_qty, 1)
		FROM public.t_suplier
		WHERE UPPER(BTRIM(kode_suplier)) = UPPER($1)
		  AND ($2::bigint <= 0 OR tenant_id IS NULL OR tenant_id = $2::bigint)
		LIMIT 1
	`, supplierCode, tenantID).Scan(
		&p.KodeSuplier, &p.NamaSuplier, &p.KotaSuplier, &p.TeleponSuplier,
		&p.EmailSuplier, &p.KontakSuplier, &p.BusinessModel,
		&p.PortalEnabled, &p.PortalShowRetailPrice,
		&p.LeadTimeDays, &p.PaymentTermsDays, &p.MinOrderQty,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: profil supplier tidak ditemukan", domain.ErrNotFound)
		}
		return nil, err
	}
	if !p.PortalEnabled {
		return nil, fmt.Errorf("%w: akses Portal B2B untuk supplier ini sedang dinonaktifkan oleh Administrator", domain.ErrForbidden)
	}
	p.SupplierSubRole = normalizeSupplierSubRole(subRole)
	return &p, nil
}

func (r *BackofficeRepository) GetSupplierPortalOverview(ctx context.Context, tenantID int64, supplierCode, subRole, startDate, endDate string) (*domain.SupplierPortalOverview, error) {
	profile, err := r.loadSupplierPortalProfile(ctx, tenantID, supplierCode, subRole)
	if err != nil {
		return nil, err
	}
	sd := strings.TrimSpace(startDate)
	ed := strings.TrimSpace(endDate)
	nowWIB := time.Now().In(wibLocation)
	if sd == "" {
		sd = nowWIB.AddDate(0, 0, -29).Format("2006-01-02")
	}
	if ed == "" {
		ed = nowWIB.Format("2006-01-02")
	}

	stockRows, err := r.ListSupplierPortalStock(ctx, tenantID, supplierCode, subRole, "", "ALL")
	if err != nil {
		return nil, err
	}

	out := &domain.SupplierPortalOverview{
		Profile:   *profile,
		StartDate: sd,
		EndDate:   ed,
		TotalSKU:  len(stockRows),
	}
	for _, sr := range stockRows {
		out.TotalStockQty += sr.QtyStock
		out.TotalStockValueHPP += sr.StockValueHPP
		switch sr.StockStatus {
		case "OUT_OF_STOCK":
			out.OutOfStockCount++
		case "LOW_STOCK":
			out.LowStockCount++
		case "DEAD_STOCK":
			out.DeadStockCount++
		}
	}

	var omzetBersih float64
	_ = r.pool.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(d.jumlah), 0)::float8,
			COALESCE(SUM(d.jumlah * COALESCE(p.hpp, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(d.total, d.jumlah * (COALESCE(d.harga, 0) - COALESCE(d.diskon_angka, 0)))), 0)::float8
		FROM public.t_penjualan_detail d
		JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
		JOIN public.t_produk p ON p.kode_produk = d.kode_produk
		WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
		  AND m.tanggal BETWEEN $3::date AND $4::date
		  AND COALESCE(m.status, 'N') = 'N'
	`, profile.KodeSuplier, tenantID, sd, ed).Scan(&out.QtySoldPeriod, &out.TotalHPPPeriod, &omzetBersih)
	if profile.PortalShowRetailPrice {
		out.OmzetBersihPeriod = omzetBersih
	}

	_ = r.pool.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(gi.qty_received), 0)::float8,
			COALESCE(SUM(gi.qty_received * gi.landed_unit_cost), 0)::float8,
			COUNT(DISTINCT g.grn_id)::int
		FROM public.t_scm_goods_receipt g
		JOIN public.t_scm_goods_receipt_item gi ON gi.grn_id = g.grn_id
		WHERE g.status = 'POSTED'
		  AND UPPER(BTRIM(COALESCE(g.kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR g.tenant_id = $2::bigint)
		  AND g.grn_date BETWEEN $3::date AND $4::date
	`, profile.KodeSuplier, tenantID, sd, ed).Scan(&out.QtyGRNPeriod, &out.ValGRNPeriod, &out.PostedGRNCount)

	_ = r.pool.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM public.t_scm_purchase_order
		WHERE UPPER(BTRIM(COALESCE(kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR tenant_id = $2::bigint)
		  AND status IN ('SUBMITTED', 'APPROVED', 'PARTIAL_RECEIVED')
	`, profile.KodeSuplier, tenantID).Scan(&out.OpenPOCount)

	denom := out.QtySoldPeriod + out.TotalStockQty
	if denom > 0 {
		out.SellThroughPct = math.Round((out.QtySoldPeriod/denom)*1000) / 10
	}
	return out, nil
}

func (r *BackofficeRepository) ListSupplierPortalStock(ctx context.Context, tenantID int64, supplierCode, subRole, search, statusFilter string) ([]domain.SupplierPortalStockRow, error) {
	profile, err := r.loadSupplierPortalProfile(ctx, tenantID, supplierCode, subRole)
	if err != nil {
		return nil, err
	}
	since30 := time.Now().In(wibLocation).AddDate(0, 0, -29).Format("2006-01-02")
	qSearch := strings.TrimSpace(search)

	rows, err := r.pool.Query(ctx, `
		WITH prod AS (
			SELECT
				p.kode_produk,
				COALESCE(BTRIM(p.kode_barcode), '') AS kode_barcode,
				COALESCE(p.nama_produk, p.kode_produk) AS nama_produk,
				COALESCE(p.category, '') AS category,
				COALESCE(p.hpp, 0)::float8 AS hpp,
				COALESCE(p.harga, 0)::float8 AS retail_price
			FROM public.t_produk p
			WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
			  AND COALESCE(p.status_aktif, 'Y') = 'Y'
			  AND ($2::bigint <= 0 OR p.tenant_id IS NULL OR p.tenant_id = $2::bigint)
			  AND ($3 = '' OR p.kode_produk ILIKE '%' || $3 || '%' OR p.nama_produk ILIKE '%' || $3 || '%' OR COALESCE(p.kode_barcode, '') ILIKE '%' || $3 || '%')
		),
		stk AS (
			SELECT
				sl.kode_produk,
				COALESCE(SUM(COALESCE(sl.qty_fisik, 0)), 0)::float8 AS qty_stock
			FROM public.t_stok_lokasi sl
			JOIN prod p ON p.kode_produk = sl.kode_produk
			WHERE ($2::bigint <= 0 OR sl.tenant_id IS NULL OR sl.tenant_id = $2::bigint)
			GROUP BY sl.kode_produk
		),
		s30 AS (
			SELECT
				d.kode_produk,
				COALESCE(SUM(d.jumlah), 0)::float8 AS qty_sold_30d
			FROM public.t_penjualan_detail d
			JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
			JOIN prod p ON p.kode_produk = d.kode_produk
			WHERE m.tanggal >= $4::date
			  AND COALESCE(m.status, 'N') = 'N'
			  AND ($2::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
			GROUP BY d.kode_produk
		)
		SELECT
			p.kode_produk, p.kode_barcode, p.nama_produk, p.category,
			p.hpp, p.retail_price,
			COALESCE(st.qty_stock, 0)::float8,
			COALESCE(s30.qty_sold_30d, 0)::float8
		FROM prod p
		LEFT JOIN stk st ON st.kode_produk = p.kode_produk
		LEFT JOIN s30 ON s30.kode_produk = p.kode_produk
		ORDER BY COALESCE(s30.qty_sold_30d, 0) DESC, p.nama_produk ASC
		LIMIT 500
	`, profile.KodeSuplier, tenantID, qSearch, since30)
	if err != nil {
		return nil, fmt.Errorf("list supplier portal stock: %w", err)
	}
	defer rows.Close()

	// Load warehouse breakdown per SKU for this supplier
	whMap := make(map[string][]domain.SupplierStockWarehouseBreakdown)
	if wRows, wErr := r.pool.Query(ctx, `
		SELECT
			sl.kode_produk,
			COALESCE(NULLIF(BTRIM(w.warehouse_name), ''), COALESCE(NULLIF(BTRIM(sl.kode_lokasi), ''), 'Gudang Utama')),
			COALESCE(SUM(COALESCE(sl.qty_fisik, 0)), 0)::float8
		FROM public.t_stok_lokasi sl
		JOIN public.t_produk p ON p.kode_produk = sl.kode_produk
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = sl.warehouse_id
		WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR sl.tenant_id IS NULL OR sl.tenant_id = $2::bigint)
		  AND COALESCE(sl.qty_fisik, 0) <> 0
		GROUP BY sl.kode_produk, 2
		ORDER BY 3 DESC
	`, profile.KodeSuplier, tenantID); wErr == nil {
		for wRows.Next() {
			var kp, wn string
			var q float64
			if wRows.Scan(&kp, &wn, &q) == nil {
				whMap[kp] = append(whMap[kp], domain.SupplierStockWarehouseBreakdown{WarehouseName: wn, Qty: q})
			}
		}
		wRows.Close()
	}

	leadDays := float64(profile.LeadTimeDays)
	if leadDays <= 0 {
		leadDays = 7
	}
	targetCoverDays := leadDays + 14 // safety stock target = lead time + 14 hari
	filterUpper := strings.ToUpper(strings.TrimSpace(statusFilter))

	out := make([]domain.SupplierPortalStockRow, 0)
	for rows.Next() {
		var row domain.SupplierPortalStockRow
		var retailPrice float64
		if err := rows.Scan(
			&row.KodeProduk, &row.KodeBarcode, &row.NamaProduk, &row.Category,
			&row.HPP, &retailPrice, &row.QtyStock, &row.QtySold30D,
		); err != nil {
			return nil, err
		}
		if profile.PortalShowRetailPrice {
			row.RetailPrice = retailPrice
		}
		row.StockValueHPP = row.QtyStock * row.HPP
		row.AvgDailySales = math.Round((row.QtySold30D/30.0)*100) / 100
		if denom := row.QtySold30D + row.QtyStock; denom > 0 {
			row.SellThrough30DPct = math.Round((row.QtySold30D/denom)*1000) / 10
		}

		if row.AvgDailySales > 0 {
			doi := math.Round((row.QtyStock/row.AvgDailySales)*10) / 10
			row.DOIDays = &doi
		}

		switch {
		case row.QtyStock <= 0:
			row.StockStatus = "OUT_OF_STOCK"
		case row.AvgDailySales == 0 && row.QtyStock > 0:
			row.StockStatus = "DEAD_STOCK"
		case row.DOIDays != nil && *row.DOIDays <= leadDays+3:
			row.StockStatus = "LOW_STOCK"
		default:
			row.StockStatus = "HEALTHY"
		}

		if row.AvgDailySales > 0 {
			needed := math.Ceil(row.AvgDailySales*targetCoverDays - row.QtyStock)
			if needed > 0 {
				sug := int(needed)
				if sug < profile.MinOrderQty {
					sug = profile.MinOrderQty
				}
				row.SuggestedRestockQty = sug
			}
		} else if row.QtyStock <= 0 {
			row.SuggestedRestockQty = profile.MinOrderQty
		}

		row.Warehouses = whMap[row.KodeProduk]

		if filterUpper != "" && filterUpper != "ALL" && row.StockStatus != filterUpper {
			continue
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) ListSupplierPortalSales(ctx context.Context, tenantID int64, supplierCode, subRole, startDate, endDate, mode, settlementFilter string) (*domain.SupplierPortalSalesResult, error) {
	profile, err := r.loadSupplierPortalProfile(ctx, tenantID, supplierCode, subRole)
	if err != nil {
		return nil, err
	}
	sd := strings.TrimSpace(startDate)
	ed := strings.TrimSpace(endDate)
	nowWIB := time.Now().In(wibLocation)
	if sd == "" {
		sd = nowWIB.AddDate(0, 0, -29).Format("2006-01-02")
	}
	if ed == "" {
		ed = nowWIB.Format("2006-01-02")
	}
	cleanMode := "sku"
	if strings.EqualFold(strings.TrimSpace(mode), "detail") {
		cleanMode = "detail"
	}
	cleanFilter := strings.ToUpper(strings.TrimSpace(settlementFilter))
	switch cleanFilter {
	case "UNSETTLED", "SETTLED", "ALL":
	default:
		// Default UNSETTLED = hanya barang terjual yang belum pernah di-closing (anti-double reporting!)
		cleanFilter = "UNSETTLED"
	}

	res := &domain.SupplierPortalSalesResult{
		Mode:             cleanMode,
		SettlementFilter: cleanFilter,
		StartDate:        sd,
		EndDate:          ed,
		ShowRetailPrice:  profile.PortalShowRetailPrice,
		Items:            make([]domain.SupplierPortalSalesRow, 0),
	}

	// Always inform how much in this date range has already been closed/settled (transparency + anti-double)
	_ = r.pool.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(d.jumlah), 0)::float8,
			COALESCE(SUM(d.jumlah * COALESCE(p.hpp, 0)), 0)::float8
		FROM public.t_penjualan_detail d
		JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
		JOIN public.t_produk p ON p.kode_produk = d.kode_produk
		WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
		  AND m.tanggal BETWEEN $3::date AND $4::date
		  AND COALESCE(m.status, 'N') = 'N'
		  AND d.supplier_settlement_id IS NOT NULL
	`, profile.KodeSuplier, tenantID, sd, ed).Scan(&res.AlreadySettledQty, &res.AlreadySettledHPP)

	settlementCond := ""
	switch cleanFilter {
	case "UNSETTLED":
		settlementCond = " AND d.supplier_settlement_id IS NULL "
	case "SETTLED":
		settlementCond = " AND d.supplier_settlement_id IS NOT NULL "
	}

	if cleanMode == "sku" {
		rows, err := r.pool.Query(ctx, `
			SELECT
				p.kode_produk,
				COALESCE(p.nama_produk, p.kode_produk),
				COALESCE(SUM(d.jumlah), 0)::float8 AS qty_sold,
				COALESCE(p.hpp, 0)::float8 AS unit_hpp,
				COALESCE(SUM(d.jumlah * COALESCE(p.hpp, 0)), 0)::float8 AS total_hpp,
				COALESCE(AVG(COALESCE(d.harga, 0)), 0)::float8 AS retail_price,
				COALESCE(SUM(GREATEST((d.jumlah * COALESCE(d.harga, 0)) - COALESCE(d.total, d.jumlah * COALESCE(d.harga, 0)), 0)), 0)::float8 AS diskon_item,
				COALESCE(SUM(COALESCE(d.total, d.jumlah * COALESCE(d.harga, 0))), 0)::float8 AS omzet_bersih
			FROM public.t_penjualan_detail d
			JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
			JOIN public.t_produk p ON p.kode_produk = d.kode_produk
			WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
			  AND ($2::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
			  AND m.tanggal BETWEEN $3::date AND $4::date
			  AND COALESCE(m.status, 'N') = 'N'
			`+settlementCond+`
			GROUP BY p.kode_produk, p.nama_produk, p.hpp
			ORDER BY qty_sold DESC, total_hpp DESC
			LIMIT 500
		`, profile.KodeSuplier, tenantID, sd, ed)
		if err != nil {
			return nil, fmt.Errorf("list supplier portal sales by sku: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var it domain.SupplierPortalSalesRow
			var retailP, discI, omzetB float64
			if err := rows.Scan(&it.KodeProduk, &it.NamaProduk, &it.QtySold, &it.UnitHPP, &it.TotalHPP, &retailP, &discI, &omzetB); err != nil {
				return nil, err
			}
			if profile.PortalShowRetailPrice {
				it.RetailPrice = retailP
				it.DiskonItem = discI
				it.OmzetBersih = omzetB
				res.TotalOmzetBersih += omzetB
			}
			res.TotalQty += it.QtySold
			res.TotalHPP += it.TotalHPP
			res.Items = append(res.Items, it)
		}
		return res, rows.Err()
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			COALESCE(TO_CHAR(m.tanggal, 'YYYY-MM-DD'), ''),
			COALESCE(m.kode_penjualan, ''),
			COALESCE(NULLIF(BTRIM(o.outlet_name), ''), COALESCE(m.kode_pameran, 'Outlet')),
			p.kode_produk,
			COALESCE(p.nama_produk, p.kode_produk),
			COALESCE(st.settlement_no, ''),
			COALESCE(st.status, 'UNSETTLED'),
			COALESCE(d.jumlah, 0)::float8,
			COALESCE(p.hpp, 0)::float8,
			(COALESCE(d.jumlah, 0) * COALESCE(p.hpp, 0))::float8,
			COALESCE(d.harga, 0)::float8,
			GREATEST((COALESCE(d.jumlah, 0) * COALESCE(d.harga, 0)) - COALESCE(d.total, COALESCE(d.jumlah, 0) * COALESCE(d.harga, 0)), 0)::float8,
			COALESCE(d.total, COALESCE(d.jumlah, 0) * COALESCE(d.harga, 0))::float8
		FROM public.t_penjualan_detail d
		JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
		JOIN public.t_produk p ON p.kode_produk = d.kode_produk
		LEFT JOIN public.t_org_outlet o ON o.outlet_id = m.outlet_id
		LEFT JOIN public.t_scm_supplier_settlement st ON st.settlement_id = d.supplier_settlement_id
		WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
		  AND m.tanggal BETWEEN $3::date AND $4::date
		  AND COALESCE(m.status, 'N') = 'N'
		`+settlementCond+`
		ORDER BY m.tanggal DESC, m.kode_penjualan DESC
		LIMIT 1000
	`, profile.KodeSuplier, tenantID, sd, ed)
	if err != nil {
		return nil, fmt.Errorf("list supplier portal sales detail: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var it domain.SupplierPortalSalesRow
		var retailP, discI, omzetB float64
		if err := rows.Scan(
			&it.Tanggal, &it.InvoiceNo, &it.OutletName, &it.KodeProduk, &it.NamaProduk,
			&it.SettlementNo, &it.SettlementStatus,
			&it.QtySold, &it.UnitHPP, &it.TotalHPP, &retailP, &discI, &omzetB,
		); err != nil {
			return nil, err
		}
		if profile.PortalShowRetailPrice {
			it.RetailPrice = retailP
			it.DiskonItem = discI
			it.OmzetBersih = omzetB
			res.TotalOmzetBersih += omzetB
		}
		res.TotalQty += it.QtySold
		res.TotalHPP += it.TotalHPP
		res.Items = append(res.Items, it)
	}
	return res, rows.Err()
}

func (r *BackofficeRepository) ListSupplierPortalOrders(ctx context.Context, tenantID int64, supplierCode, subRole string) (*domain.SupplierPortalOrdersResult, error) {
	profile, err := r.loadSupplierPortalProfile(ctx, tenantID, supplierCode, subRole)
	if err != nil {
		return nil, err
	}

	res := &domain.SupplierPortalOrdersResult{
		PurchaseOrders: make([]domain.SupplierPortalPORow, 0),
		GoodsReceipts:  make([]domain.SupplierPortalGRNRow, 0),
	}

	if poRows, err := r.pool.Query(ctx, `
		SELECT
			po.po_id,
			COALESCE(po.po_no, ''),
			COALESCE(TO_CHAR(po.po_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(po.expected_date, 'YYYY-MM-DD'), ''),
			COALESCE(w.warehouse_name, ''),
			COALESCE(po.status, 'DRAFT'),
			COALESCE(po.supplier_ack_status, 'PENDING'),
			COALESCE(TO_CHAR(po.supplier_eta_date, 'YYYY-MM-DD'), ''),
			COALESCE(po.supplier_ack_by, ''),
			COALESCE(po.supplier_ack_note, ''),
			COALESCE((SELECT COUNT(*)::int FROM public.t_scm_asn_shipment a WHERE a.po_id = po.po_id AND a.status <> 'CANCELLED'), 0),
			COALESCE((SELECT COUNT(*)::int FROM public.t_scm_purchase_order_item i WHERE i.po_id = po.po_id), 0),
			COALESCE((SELECT SUM(i.qty_ordered) FROM public.t_scm_purchase_order_item i WHERE i.po_id = po.po_id), 0)::float8,
			COALESCE((SELECT SUM(i.qty_received) FROM public.t_scm_purchase_order_item i WHERE i.po_id = po.po_id), 0)::float8,
			COALESCE(po.grand_total, 0)::float8,
			COALESCE(po.notes, '')
		FROM public.t_scm_purchase_order po
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = po.warehouse_id
		WHERE UPPER(BTRIM(COALESCE(po.kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR po.tenant_id = $2::bigint)
		  AND po.status <> 'DRAFT'
		ORDER BY po.po_date DESC, po.po_id DESC
		LIMIT 100
	`, profile.KodeSuplier, tenantID); err == nil {
		for poRows.Next() {
			var po domain.SupplierPortalPORow
			if poRows.Scan(
				&po.POID, &po.PONumber, &po.PODate, &po.ExpectedDate, &po.WarehouseName,
				&po.Status, &po.SupplierAckStatus, &po.SupplierETADate, &po.SupplierAckBy, &po.SupplierAckNote,
				&po.ASNCount, &po.TotalItems, &po.TotalQtyOrder, &po.TotalQtyRecv, &po.GrandTotal, &po.Notes,
			) == nil {
				res.PurchaseOrders = append(res.PurchaseOrders, po)
			}
		}
		poRows.Close()
	}

	if grnRows, err := r.pool.Query(ctx, `
		SELECT
			g.grn_id,
			COALESCE(g.grn_no, ''),
			COALESCE(TO_CHAR(g.grn_date, 'YYYY-MM-DD'), ''),
			COALESCE(po.po_no, ''),
			COALESCE(g.asn_no, ''),
			COALESCE(g.supplier_doc_no, ''),
			COALESCE(w.warehouse_name, ''),
			COALESCE(g.status, 'POSTED'),
			COALESCE(g.has_discrepancy, FALSE),
			COALESCE(g.discrepancy_summary, ''),
			COALESCE((SELECT COUNT(*)::int FROM public.t_scm_goods_receipt_item i WHERE i.grn_id = g.grn_id), 0),
			COALESCE((SELECT SUM(i.qty_received) FROM public.t_scm_goods_receipt_item i WHERE i.grn_id = g.grn_id), 0)::float8,
			(COALESCE(g.total_cost, 0) + COALESCE(g.landed_cost_add, 0))::float8,
			COALESCE(g.notes, '')
		FROM public.t_scm_goods_receipt g
		LEFT JOIN public.t_scm_purchase_order po ON po.po_id = g.po_id
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = g.warehouse_id
		WHERE UPPER(BTRIM(COALESCE(g.kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR g.tenant_id = $2::bigint)
		ORDER BY g.grn_date DESC, g.grn_id DESC
		LIMIT 100
	`, profile.KodeSuplier, tenantID); err == nil {
		for grnRows.Next() {
			var grn domain.SupplierPortalGRNRow
			if grnRows.Scan(
				&grn.GRNID, &grn.GRNNumber, &grn.GRNDate, &grn.PONumber, &grn.ASNNumber, &grn.ReferenceDocNo,
				&grn.WarehouseName, &grn.Status, &grn.HasDiscrepancy, &grn.DiscrepancySummary,
				&grn.TotalItems, &grn.TotalQtyRecv, &grn.GrandTotal, &grn.Notes,
			) == nil {
				res.GoodsReceipts = append(res.GoodsReceipts, grn)
			}
		}
		grnRows.Close()
	}

	return res, nil
}
