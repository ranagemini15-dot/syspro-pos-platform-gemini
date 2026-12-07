package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// ListPICs returns event/group PICs from public.t_sales joined with public.t_customer,
// isolated by effective tenant_id.
func (r *BackofficeRepository) ListPICs(ctx context.Context, query, picType string, onlyActive bool) ([]domain.PICRow, error) {
	q := strings.TrimSpace(query)
	pt := strings.ToUpper(strings.TrimSpace(picType))
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	rows, err := r.pool.Query(ctx, `
		SELECT
			s.sales_id,
			s.customer_id,
			s.tenant_id,
			COALESCE(BTRIM(c.kode_customer), ''),
			COALESCE(c.nama_customer, ''),
			(UPPER(BTRIM(COALESCE(c.is_employee, 'N'))) = 'Y'),
			COALESCE(NULLIF(BTRIM(s.pic_type), ''), 'KARYAWAN'),
			COALESCE(s.default_commission_pct, 0)::float8,
			COALESCE(NULLIF(BTRIM(s.payout_method), ''), 'TRANSFER'),
			s.bank_account_info,
			s.assigned_area,
			s.organization_name,
			s.origin_supplier_code,
			COALESCE(NULLIF(BTRIM(s.phone), ''), NULLIF(BTRIM(c.telepon_customer), '')),
			s.notes,
			COALESCE(s.is_active, true)
		FROM public.t_sales s
		INNER JOIN public.t_customer c ON c.customer_id = s.customer_id
		WHERE ($1::bigint IS NULL OR s.tenant_id IS NULL OR s.tenant_id = $1)
		  AND ($2 = '' OR UPPER(BTRIM(COALESCE(s.pic_type, 'KARYAWAN'))) = $2)
		  AND (NOT $3::boolean OR COALESCE(s.is_active, true) = true)
		  AND (
			$4 = ''
			OR COALESCE(c.nama_customer, '') ILIKE '%' || $4 || '%'
			OR COALESCE(c.kode_customer, '') ILIKE '%' || $4 || '%'
			OR COALESCE(s.organization_name, '') ILIKE '%' || $4 || '%'
			OR COALESCE(s.assigned_area, '') ILIKE '%' || $4 || '%'
			OR COALESCE(s.phone, '') ILIKE '%' || $4 || '%'
			OR COALESCE(c.telepon_customer, '') ILIKE '%' || $4 || '%'
		  )
		ORDER BY COALESCE(s.is_active, true) DESC, c.nama_customer ASC
		LIMIT 300
	`, tenantFilter, pt, onlyActive, q)
	if err != nil {
		return nil, fmt.Errorf("list pics: %w", err)
	}
	defer rows.Close()

	out := make([]domain.PICRow, 0)
	for rows.Next() {
		var row domain.PICRow
		if err := rows.Scan(
			&row.SalesID, &row.CustomerID, &row.TenantID,
			&row.KodeCustomer, &row.NamaPIC, &row.IsEmployee,
			&row.PICType, &row.DefaultCommPct, &row.PayoutMethod,
			&row.BankAccountInfo, &row.AssignedArea, &row.OrganizationName, &row.OriginSupplierCode,
			&row.Phone, &row.Notes, &row.IsActive,
		); err != nil {
			return nil, fmt.Errorf("scan pic row: %w", err)
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// UpsertPIC registers or updates a KARYAWAN (linked to active HRIS customer)
// or external PIC (MITRA_EKSTERNAL / TOUR_LEADER / OUTSOURCE_EO) atomically.
func (r *BackofficeRepository) UpsertPIC(ctx context.Context, in domain.PICUpsertInput) (*domain.PICRow, error) {
	picType, ok := domain.NormalizePICType(in.PICType)
	if !ok {
		return nil, fmt.Errorf("%w: pic_type harus KARYAWAN, MITRA_EKSTERNAL, TOUR_LEADER, atau OUTSOURCE_EO", domain.ErrInvalidInput)
	}
	if in.DefaultCommPct < 0 || in.DefaultCommPct > 100 {
		return nil, fmt.Errorf("%w: default_commission_pct harus antara 0 dan 100", domain.ErrInvalidInput)
	}

	payoutMethod := strings.ToUpper(strings.TrimSpace(in.PayoutMethod))
	if payoutMethod == "" {
		if picType == domain.PICTypeKaryawan {
			payoutMethod = "TRANSFER"
		} else {
			payoutMethod = "TUNAI"
		}
	}
	if payoutMethod != "TUNAI" && payoutMethod != "TRANSFER" && payoutMethod != "PAYROLL" {
		return nil, fmt.Errorf("%w: payout_method harus TUNAI, TRANSFER, atau PAYROLL", domain.ErrInvalidInput)
	}

	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}

	orgName := clampUTF8(strings.TrimSpace(in.OrganizationName), 120)
	originSup := strings.ToUpper(clampUTF8(strings.TrimSpace(in.OriginSupplierCode), 30))
	phone := clampUTF8(strings.TrimSpace(in.Phone), 30)
	area := clampUTF8(strings.TrimSpace(in.AssignedArea), 120)
	bankInfo := clampUTF8(strings.TrimSpace(in.BankAccountInfo), 150)
	notes := clampUTF8(strings.TrimSpace(in.Notes), 255)
	namaPIC := clampUTF8(strings.TrimSpace(in.NamaPIC), 100)

	tenantID := int64(1)
	if tc, okTC := domain.TenantContextFrom(ctx); okTC && tc.TenantID > 0 {
		tenantID = tc.TenantID
	}

	var savedSalesID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var custID int64
		var empCode string

		if in.SalesID > 0 {
			// Edit existing PIC
			var existingCustID int64
			var existingIsEmp bool
			if err := tx.QueryRow(ctx, `
				SELECT s.customer_id, (UPPER(BTRIM(COALESCE(c.is_employee, 'N'))) = 'Y')
				FROM public.t_sales s
				INNER JOIN public.t_customer c ON c.customer_id = s.customer_id
				WHERE s.sales_id = $1
				  AND ($2::bigint IS NULL OR s.tenant_id IS NULL OR s.tenant_id = $2)
			`, in.SalesID, domain.EffectiveTenantFilter(ctx)).Scan(&existingCustID, &existingIsEmp); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return domain.ErrNotFound
				}
				return fmt.Errorf("lookup pic %d: %w", in.SalesID, err)
			}
			custID = existingCustID

			// Update external non-employee customer display name & phone (never mutate HRIS-synced employee rows)
			if !existingIsEmp && namaPIC != "" {
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_customer
					SET nama_customer = $2,
					    telepon_customer = COALESCE(NULLIF($3, ''), telepon_customer),
					    remark = COALESCE(NULLIF($4, ''), remark),
					    updated_at = NOW()
					WHERE customer_id = $1
					  AND COALESCE(BTRIM(sync_source), '') = ''
					  AND UPPER(BTRIM(COALESCE(is_employee, 'N'))) <> 'Y'
				`, custID, namaPIC, clampUTF8(phone, 20), clampUTF8(orgName, 40)); err != nil {
					return fmt.Errorf("update external pic customer: %w", err)
				}
			}

			if _, err := tx.Exec(ctx, `
				UPDATE public.t_sales
				SET pic_type = $2,
				    default_commission_pct = $3,
				    commission_rate = $3,
				    payout_method = $4,
				    bank_account_info = NULLIF($5, ''),
				    assigned_area = NULLIF($6, ''),
				    organization_name = NULLIF($7, ''),
				    origin_supplier_code = NULLIF($12, ''),
				    phone = NULLIF($8, ''),
				    notes = NULLIF($9, ''),
				    is_active = $10,
				    tenant_id = COALESCE(tenant_id, $11),
				    updated_at = NOW()
				WHERE sales_id = $1
			`, in.SalesID, picType, in.DefaultCommPct, payoutMethod, bankInfo, area, orgName, phone, notes, isActive, tenantID, originSup); err != nil {
				return fmt.Errorf("update t_sales: %w", err)
			}
			savedSalesID = in.SalesID
			return nil
		}

		// Create / link new PIC
		if picType == domain.PICTypeKaryawan {
			if in.CustomerID <= 0 {
				return fmt.Errorf("%w: untuk PIC tipe KARYAWAN wajib memilih karyawan aktif dari daftar HRIS", domain.ErrInvalidInput)
			}
			var isEmp bool
			var custKode, custPhone string
			if err := tx.QueryRow(ctx, `
				SELECT
					(UPPER(BTRIM(COALESCE(is_employee, 'N'))) = 'Y'),
					COALESCE(BTRIM(kode_customer), ''),
					COALESCE(BTRIM(telepon_customer), '')
				FROM public.t_customer
				WHERE customer_id = $1
				  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
			`, in.CustomerID, domain.EffectiveTenantFilter(ctx)).Scan(&isEmp, &custKode, &custPhone); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: data karyawan tidak ditemukan", domain.ErrNotFound)
				}
				return err
			}
			if !isEmp {
				return fmt.Errorf("%w: pelanggan terpilih bukan karyawan aktif HRIS; pilih tipe MITRA_EKSTERNAL atau TOUR_LEADER untuk non-karyawan", domain.ErrInvalidInput)
			}
			custID = in.CustomerID
			empCode = custKode
			if phone == "" {
				phone = custPhone
			}
		} else {
			// External PIC (MITRA_EKSTERNAL / TOUR_LEADER / OUTSOURCE_EO)
			if in.CustomerID > 0 {
				var isEmp bool
				if err := tx.QueryRow(ctx, `
					SELECT (UPPER(BTRIM(COALESCE(is_employee, 'N'))) = 'Y')
					FROM public.t_customer
					WHERE customer_id = $1
					  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
				`, in.CustomerID, domain.EffectiveTenantFilter(ctx)).Scan(&isEmp); err != nil {
					if errors.Is(err, pgx.ErrNoRows) {
						return domain.ErrNotFound
					}
					return err
				}
				if isEmp {
					return fmt.Errorf("%w: karyawan aktif HRIS harus didaftarkan dengan tipe PIC KARYAWAN", domain.ErrInvalidInput)
				}
				custID = in.CustomerID
			} else {
				if namaPIC == "" {
					return fmt.Errorf("%w: nama PIC eksternal wajib diisi", domain.ErrInvalidInput)
				}
				var nextCustNum int64
				_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(customer_id), 0) + 1 FROM public.t_customer`).Scan(&nextCustNum)
				picCode := fmt.Sprintf("PIC-%05d", nextCustNum)
				if err := tx.QueryRow(ctx, `
					INSERT INTO public.t_customer (
						tenant_id, kode_customer, nama_customer, telepon_customer, remark,
						is_employee, is_member, is_institution, created_at, updated_at
					)
					VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), 'N', 'N', 'N', NOW(), NOW())
					RETURNING customer_id
				`, tenantID, picCode, namaPIC, clampUTF8(phone, 20), clampUTF8(orgName, 40)).Scan(&custID); err != nil {
					return fmt.Errorf("insert external pic customer: %w", err)
				}
			}
		}

		// Upsert into t_sales by unique customer_id so re-registering an existing customer reactivates cleanly
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_sales (
				tenant_id, customer_id, employee_id, commission_rate, assigned_area,
				hire_date, is_active, pic_type, default_commission_pct,
				payout_method, bank_account_info, organization_name, origin_supplier_code, phone, notes,
				created_at, updated_at
			)
			VALUES (
				$1, $2, NULLIF($3, ''), $4, NULLIF($5, ''),
				CURRENT_DATE, $6, $7, $4,
				$8, NULLIF($9, ''), NULLIF($10, ''), NULLIF($13, ''), NULLIF($11, ''), NULLIF($12, ''),
				NOW(), NOW()
			)
			ON CONFLICT (customer_id) DO UPDATE SET
				tenant_id = COALESCE(public.t_sales.tenant_id, EXCLUDED.tenant_id),
				employee_id = COALESCE(EXCLUDED.employee_id, public.t_sales.employee_id),
				commission_rate = EXCLUDED.commission_rate,
				assigned_area = EXCLUDED.assigned_area,
				is_active = EXCLUDED.is_active,
				pic_type = EXCLUDED.pic_type,
				default_commission_pct = EXCLUDED.default_commission_pct,
				payout_method = EXCLUDED.payout_method,
				bank_account_info = EXCLUDED.bank_account_info,
				organization_name = EXCLUDED.organization_name,
				origin_supplier_code = EXCLUDED.origin_supplier_code,
				phone = EXCLUDED.phone,
				notes = EXCLUDED.notes,
				updated_at = NOW()
			RETURNING sales_id
		`, tenantID, custID, empCode, in.DefaultCommPct, area, isActive, picType, payoutMethod, bankInfo, orgName, phone, notes, originSup).Scan(&savedSalesID); err != nil {
			return fmt.Errorf("upsert t_sales: %w", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListPICs(ctx, "", "", false)
	if err == nil {
		for i := range items {
			if items[i].SalesID == savedSalesID {
				return &items[i], nil
			}
		}
	}
	return &domain.PICRow{
		SalesID:        savedSalesID,
		PICType:        picType,
		DefaultCommPct: in.DefaultCommPct,
		PayoutMethod:   payoutMethod,
		IsActive:       isActive,
	}, nil
}

// SetPICStatus activates or deactivates a PIC in public.t_sales.
func (r *BackofficeRepository) SetPICStatus(ctx context.Context, salesID int64, isActive bool) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_sales
		SET is_active = $2, updated_at = NOW()
		WHERE sales_id = $1
		  AND ($3::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $3)
	`, salesID, isActive, domain.EffectiveTenantFilter(ctx))
	if err != nil {
		return fmt.Errorf("set pic status: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}
