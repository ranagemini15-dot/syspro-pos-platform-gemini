package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func saleMasterSelectSQL(defaultStatus, defaultPayStatus string) string {
	return fmt.Sprintf(`
		SELECT
			penjualan_id,
			kode_penjualan,
			COALESCE(tanggal, CURRENT_DATE),
			kode_pameran,
			kode_sales_type,
			event_code,
			promo_code_id,
			pic_event_id,
			cust_kode,
			cust_name,
			cust_phone::text,
			kode_payment,
			nama_bank,
			nomor_rekening::text,
			keterangan,
			COALESCE(status, %s),
			COALESCE(total, 0)::float8,
			COALESCE(diskon, 0)::float8,
			COALESCE(rounding_amount, 0)::float8,
			COALESCE(grand_total, 0)::float8,
			COALESCE(user_entry, ''),
			COALESCE(waktu, NOW()),
			COALESCE(uang, 0)::float8,
			COALESCE(kembalian, 0)::float8,
			qris_payload,
			COALESCE(payment_status, %s),
			COALESCE(is_paid, false),
			COALESCE(paid_amount, 0)::float8,
			paid_at
		FROM public.t_penjualan_master
	`, defaultStatus, defaultPayStatus)
}

// GetSaleByCode fetches master, line items, payments, and multi-layer discount audit logs for receipt rendering or lookup.
func (r *SalesRepository) GetSaleByCode(ctx context.Context, kodePenjualan string) (*domain.SaleTransaction, error) {
	code := strings.TrimSpace(kodePenjualan)
	if code == "" {
		return nil, domain.ErrNotFound
	}

	tenantFilter := domain.EffectiveTenantFilter(ctx)
	query := saleMasterSelectSQL("'N'", "'OPEN'") + `
		WHERE kode_penjualan = $1
		  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
		LIMIT 1
	`

	master, err := scanSaleMaster(r.pool.QueryRow(ctx, query, code, tenantFilter))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("get sale master: %w", err)
	}

	items, err := r.loadSaleDetails(ctx, r.pool, master.KodePenjualan)
	if err != nil {
		return nil, err
	}
	payments, err := r.loadSalePayments(ctx, r.pool, master.KodePenjualan)
	if err != nil {
		return nil, err
	}
	appliedDiscounts := r.loadSaleDiscountLogs(ctx, master.KodePenjualan)

	return &domain.SaleTransaction{
		Master:           master,
		Items:            items,
		Payments:         payments,
		AppliedDiscounts: appliedDiscounts,
	}, nil
}

func (r *SalesRepository) loadSaleDiscountLogs(ctx context.Context, kodePenjualan string) []domain.AppliedDiscountLog {
	rows, err := r.pool.Query(ctx, `
		SELECT
			seq_item,
			kode_produk,
			COALESCE(apply_stage, 'ITEM'),
			COALESCE(priority, 1),
			discount_id,
			promotion_id,
			event_id,
			COALESCE(discount_name, ''),
			COALESCE(base_amount, 0)::float8,
			COALESCE(discount_amount, 0)::float8
		FROM public.t_penjualan_discount_log
		WHERE kode_penjualan = $1
		ORDER BY apply_stage ASC, priority ASC, id ASC
	`, kodePenjualan)
	if err != nil {
		return nil
	}
	defer rows.Close()

	logs := make([]domain.AppliedDiscountLog, 0)
	for rows.Next() {
		var dl domain.AppliedDiscountLog
		if err := rows.Scan(
			&dl.SeqItem,
			&dl.KodeProduk,
			&dl.ApplyStage,
			&dl.Priority,
			&dl.DiscountID,
			&dl.PromotionID,
			&dl.EventID,
			&dl.DiscountName,
			&dl.BaseAmount,
			&dl.DiscountAmount,
		); err != nil {
			return logs
		}
		logs = append(logs, dl)
	}
	return logs
}

func (r *SalesRepository) loadSaleDetails(ctx context.Context, exec queryExecutor, kodePenjualan string) ([]domain.SaleDetail, error) {
	const query = `
		SELECT
			d.kode_penjualan,
			d.kode_produk,
			COALESCE(p.nama_produk, d.kode_produk),
			COALESCE(d.jumlah, 0)::float8,
			COALESCE(d.diskon_persen, 0)::float8,
			COALESCE(d.diskon_angka, 0)::float8,
			COALESCE(d.harga, 0)::float8,
			COALESCE(d.total, 0)::float8,
			COALESCE(d.harga_net, 0)::float8,
			COALESCE(d.seq, 0),
			COALESCE(d.cashier_id, ''),
			COALESCE(d.pameran_id, ''),
			COALESCE(d.payment_method, 'cash'),
			d.device_id,
COALESCE(d.tax_amount, 0)::float8,
COALESCE(d.service_charge, 0)::float8,
COALESCE(d.is_complimentary, FALSE),
d.complimentary_reason,
d.cost_bearer,
d.complimentary_approved_by,
d.complimentary_note,
COALESCE(d.hpp_snapshot, 0)::float8,
COALESCE(d.created_at, NOW())
FROM public.t_penjualan_detail d
		LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
		WHERE d.kode_penjualan = $1
		ORDER BY COALESCE(d.seq, 0) ASC, d.kode_produk ASC
	`

	rows, err := exec.Query(ctx, query, kodePenjualan)
	if err != nil {
		return nil, fmt.Errorf("load sale details: %w", err)
	}
	defer rows.Close()

	items := make([]domain.SaleDetail, 0)
	for rows.Next() {
		var d domain.SaleDetail
		if err := rows.Scan(
			&d.KodePenjualan,
			&d.KodeProduk,
			&d.NamaProduk,
			&d.Jumlah,
			&d.DiskonPersen,
			&d.DiskonAngka,
			&d.Harga,
			&d.Total,
			&d.HargaNet,
			&d.Seq,
			&d.CashierID,
			&d.PameranID,
			&d.PaymentMethod,
			&d.DeviceID,
			&d.TaxAmount,
			&d.ServiceCharge,
			&d.IsComplimentary,
			&d.ComplimentaryReason,
			&d.CostBearer,
			&d.ComplimentaryApprovedBy,
			&d.ComplimentaryNote,
			&d.HPPSnapshot,
			&d.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan sale detail: %w", err)
		}
		items = append(items, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate sale details: %w", err)
	}
	enrichSaleDetailsBundleMeta(ctx, exec, kodePenjualan, items)
	return items, nil
}

func (r *SalesRepository) loadSalePayments(ctx context.Context, exec queryExecutor, kodePenjualan string) ([]domain.SalePayment, error) {
	query := fmt.Sprintf(`
		SELECT
			payment_id,
			kode_penjualan,
			payment_method,
			COALESCE(amount, 0)::float8,
			payment_status,
			%s,
			pameran_id,
			device_id,
			COALESCE(transaction_time, NOW())
		FROM public.t_payment
		WHERE kode_penjualan = $1
		ORDER BY payment_id ASC
	`, sqlInt64Expr("cashier_id"))

	rows, err := exec.Query(ctx, query, kodePenjualan)
	if err != nil {
		return nil, fmt.Errorf("load sale payments: %w", err)
	}
	defer rows.Close()

	payments := make([]domain.SalePayment, 0)
	for rows.Next() {
		var p domain.SalePayment
		if err := rows.Scan(
			&p.PaymentID,
			&p.KodePenjualan,
			&p.PaymentMethod,
			&p.Amount,
			&p.PaymentStatus,
			&p.CashierID,
			&p.PameranID,
			&p.DeviceID,
			&p.TransactionTime,
		); err != nil {
			return nil, fmt.Errorf("scan sale payment: %w", err)
		}
		payments = append(payments, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate sale payments: %w", err)
	}
	return payments, nil
}

func loadSaleMasterForUpdateTx(ctx context.Context, tx pgx.Tx, kodePenjualan string) (*domain.SaleMaster, error) {
	query := saleMasterSelectSQL("'N'", "'OPEN'") + `
		WHERE kode_penjualan = $1
		FOR UPDATE
	`
	m, err := scanSaleMaster(tx.QueryRow(ctx, query, strings.TrimSpace(kodePenjualan)))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("lock sale master: %w", err)
	}
	return &m, nil
}

func scanSaleMaster(scanner interface{ Scan(dest ...any) error }) (domain.SaleMaster, error) {
	var m domain.SaleMaster
	err := scanner.Scan(
		&m.PenjualanID,
		&m.KodePenjualan,
		&m.Tanggal,
		&m.KodePameran,
		&m.KodeSalesType,
		&m.EventCode,
		&m.PromoCodeID,
		&m.PicEventID,
		&m.CustKode,
		&m.CustName,
		&m.CustPhone,
		&m.KodePayment,
		&m.NamaBank,
		&m.NomorRekening,
		&m.Keterangan,
		&m.Status,
		&m.Total,
		&m.Diskon,
		&m.RoundingAmount,
		&m.GrandTotal,
		&m.UserEntry,
		&m.Waktu,
		&m.Uang,
		&m.Kembalian,
		&m.QRISPayload,
		&m.PaymentStatus,
		&m.IsPaid,
		&m.PaidAmount,
		&m.PaidAt,
	)
	if err != nil {
		return domain.SaleMaster{}, err
	}
	return m, nil
}
