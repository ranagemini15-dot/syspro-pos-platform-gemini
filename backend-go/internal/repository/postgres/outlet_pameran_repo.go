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
	query := `SELECT ` + pameranSelectColumns + `
		FROM public.t_pameran p
		ORDER BY ` + sqlBoolExpr("p.is_current_event") + ` DESC, p.kode_pameran ASC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.Pameran, 0)
	for rows.Next() {
		var p domain.Pameran
		if err := rows.Scan(
			&p.KodePameran, &p.PameranID, &p.NamaPameran, &p.IsCurrentEvent,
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

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.IsCurrentEvent {
			_, _ = tx.Exec(ctx, `UPDATE public.t_pameran SET is_current_event = 'N' WHERE LOWER(kode_pameran) <> LOWER($1)`, code)
		}

		var exists bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_pameran WHERE LOWER(kode_pameran) = LOWER($1))`, code).Scan(&exists)
		if exists {
			_, err := tx.Exec(ctx, `
				UPDATE public.t_pameran
				SET nama_pameran = $2,
				    is_current_event = $3,
				    tax_rate = $4,
				    service_charge_rate = $5,
				    rounding_mode = NULLIF($6, ''),
				    rounding_value = $7,
				    currency_symbol = $8,
				    is_tax_included = $9,
				    header_struk_1 = NULLIF($10, ''),
				    header_struk_2 = NULLIF($11, ''),
				    footer_struk_1 = NULLIF($12, ''),
				    footer_struk_2 = NULLIF($13, ''),
				    is_active = true,
				    updated_at = NOW()
				WHERE LOWER(kode_pameran) = LOWER($1)
			`, code, strings.TrimSpace(in.NamaPameran), currFlag, in.TaxRate, in.ServiceChargeRate,
				strings.TrimSpace(in.RoundingMode), in.RoundingValue, currency, in.IsTaxIncluded,
				strings.TrimSpace(in.HeaderStruk1), strings.TrimSpace(in.HeaderStruk2),
				strings.TrimSpace(in.FooterStruk1), strings.TrimSpace(in.FooterStruk2))
			return err
		}

		var nextID int64
		_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(pameran_id), 0) + 1 FROM public.t_pameran`).Scan(&nextID)
		_, err := tx.Exec(ctx, `
			INSERT INTO public.t_pameran (
				pameran_id, kode_pameran, nama_pameran, is_current_event,
				tax_rate, service_charge_rate, rounding_mode, rounding_value,
				currency_symbol, is_tax_included, header_struk_1, header_struk_2,
				footer_struk_1, footer_struk_2, is_active, tanggal_entry, created_at
			)
			VALUES (
				$1, $2, $3, $4,
				$5, $6, NULLIF($7, ''), $8,
				$9, $10, NULLIF($11, ''), NULLIF($12, ''),
				NULLIF($13, ''), NULLIF($14, ''), true, NOW(), NOW()
			)
		`, nextID, code, strings.TrimSpace(in.NamaPameran), currFlag,
			in.TaxRate, in.ServiceChargeRate, strings.TrimSpace(in.RoundingMode), in.RoundingValue,
			currency, in.IsTaxIncluded, strings.TrimSpace(in.HeaderStruk1), strings.TrimSpace(in.HeaderStruk2),
			strings.TrimSpace(in.FooterStruk1), strings.TrimSpace(in.FooterStruk2))
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("upsert t_pameran: %w", err)
	}

	pRepo := NewPameranRepository(r.pool)
	return pRepo.FindByKodePameran(ctx, code)
}

func (r *BackofficeRepository) ListOutlets(ctx context.Context) ([]domain.Outlet, error) {
	query := `SELECT ` + outletSelectColumns + ` FROM public.t_org_outlet o ORDER BY o.outlet_id ASC`
	rows, err := r.pool.Query(ctx, query)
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
	if code == "" {
		return nil, fmt.Errorf("%w: outlet_code is required", domain.ErrInvalidInput)
	}

	var outletID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		branchID := in.BranchID
		if branchID <= 0 {
			_ = tx.QueryRow(ctx, `SELECT branch_id FROM public.t_org_branch ORDER BY branch_id ASC LIMIT 1`).Scan(&branchID)
			if branchID <= 0 {
				branchID = 1
			}
		}

		if in.OutletID > 0 {
			_, err := tx.Exec(ctx, `
				UPDATE public.t_org_outlet
				SET branch_id = $2,
				    outlet_code = $3,
				    outlet_name = $4,
				    outlet_type = NULLIF($5, ''),
				    is_active = $6,
				    is_pkp = $7,
				    tax_rate = $8,
				    service_charge_rate = $9,
				    receipt_header = NULLIF($10, ''),
				    receipt_header_2 = NULLIF($11, ''),
				    receipt_footer = NULLIF($12, ''),
				    receipt_footer_2 = NULLIF($13, ''),
				    use_sesi_kasir = $14,
				    updated_at = NOW()
				WHERE outlet_id = $1
			`, in.OutletID, branchID, code, strings.TrimSpace(in.OutletName), strings.TrimSpace(in.OutletType),
				in.IsActive, in.IsPKP, in.TaxRate, in.ServiceChargeRate,
				strings.TrimSpace(in.ReceiptHeader), strings.TrimSpace(in.ReceiptHeader2),
				strings.TrimSpace(in.ReceiptFooter), strings.TrimSpace(in.ReceiptFooter2), in.UseSesiKasir)
			outletID = in.OutletID
			return err
		}

		var existingID int64
		if err := tx.QueryRow(ctx, `SELECT outlet_id FROM public.t_org_outlet WHERE LOWER(outlet_code) = LOWER($1) LIMIT 1`, code).Scan(&existingID); err == nil && existingID > 0 {
			_, err := tx.Exec(ctx, `
				UPDATE public.t_org_outlet
				SET outlet_name = $2, outlet_type = NULLIF($3, ''), is_active = $4, is_pkp = $5,
				    tax_rate = $6, service_charge_rate = $7, receipt_header = NULLIF($8, ''),
				    receipt_header_2 = NULLIF($9, ''), receipt_footer = NULLIF($10, ''),
				    receipt_footer_2 = NULLIF($11, ''), use_sesi_kasir = $12, updated_at = NOW()
				WHERE outlet_id = $1
			`, existingID, strings.TrimSpace(in.OutletName), strings.TrimSpace(in.OutletType), in.IsActive, in.IsPKP,
				in.TaxRate, in.ServiceChargeRate, strings.TrimSpace(in.ReceiptHeader), strings.TrimSpace(in.ReceiptHeader2),
				strings.TrimSpace(in.ReceiptFooter), strings.TrimSpace(in.ReceiptFooter2), in.UseSesiKasir)
			outletID = existingID
			return err
		}

		var nextID int64
		_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(outlet_id), 0) + 1 FROM public.t_org_outlet`).Scan(&nextID)
		err := tx.QueryRow(ctx, `
			INSERT INTO public.t_org_outlet (
				outlet_id, branch_id, outlet_code, outlet_name, outlet_type,
				is_active, is_pkp, tax_rate, service_charge_rate,
				receipt_header, receipt_header_2, receipt_footer, receipt_footer_2,
				use_sesi_kasir, created_at, updated_at
			)
			VALUES (
				$1, $2, $3, $4, NULLIF($5, ''),
				$6, $7, $8, $9,
				NULLIF($10, ''), NULLIF($11, ''), NULLIF($12, ''), NULLIF($13, ''),
				$14, NOW(), NOW()
			)
			RETURNING outlet_id
		`, nextID, branchID, code, strings.TrimSpace(in.OutletName), strings.TrimSpace(in.OutletType),
			in.IsActive, in.IsPKP, in.TaxRate, in.ServiceChargeRate,
			strings.TrimSpace(in.ReceiptHeader), strings.TrimSpace(in.ReceiptHeader2),
			strings.TrimSpace(in.ReceiptFooter), strings.TrimSpace(in.ReceiptFooter2), in.UseSesiKasir).Scan(&outletID)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("upsert t_org_outlet: %w", err)
	}

	oRepo := NewOutletRepository(r.pool)
	return oRepo.FindByCodeOrID(ctx, code, &outletID)
}
