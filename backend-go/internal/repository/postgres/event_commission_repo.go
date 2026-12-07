package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// --- 1. REKAP POTONG GAJI HRD (DEDUKSI) ---

func (r *BackofficeRepository) ListDeduksiPayrollReport(ctx context.Context, startDate, endDate string) ([]domain.DeduksiReportRow, error) {
	start, end := normalizeDateRange(startDate, endDate)
	rows, err := r.pool.Query(ctx, `
		SELECT
			m.kode_penjualan,
			COALESCE(TO_CHAR(COALESCE(m.tanggal, m.waktu::date), 'YYYY-MM-DD'), ''),
			COALESCE(m.kode_pameran, ''),
			COALESCE(m.cust_kode, ''),
			COALESCE(NULLIF(m.cust_name, ''), c.nama_customer, '-'),
			COALESCE(m.cust_phone::text, c.telepon_customer, ''),
			COALESCE(p.amount, m.grand_total, 0)::float8,
			COALESCE(m.grand_total, 0)::float8,
			COALESCE(m.keterangan, ''),
			COALESCE(m.user_entry, '')
		FROM public.t_penjualan_master m
		INNER JOIN public.t_payment p ON p.kode_penjualan = m.kode_penjualan
		LEFT JOIN public.t_customer c ON LOWER(c.kode_customer) = LOWER(COALESCE(m.cust_kode, ''))
		WHERE LOWER(COALESCE(p.payment_method, '')) = 'deduksi'
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		ORDER BY m.waktu DESC, m.kode_penjualan DESC
	`, start, end)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.DeduksiReportRow, 0)
	for rows.Next() {
		var row domain.DeduksiReportRow
		if err := rows.Scan(
			&row.KodePenjualan, &row.Tanggal, &row.KodePameran,
			&row.CustKode, &row.CustName, &row.CustPhone,
			&row.Amount, &row.GrandTotal, &row.Keterangan, &row.UserEntry,
		); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// --- 2. KOMISI PIC EVENT (t_event + t_sales + t_penjualan_master + t_sales_event_commission) ---

func (r *BackofficeRepository) ListEventCommissions(
	ctx context.Context,
	startDate, endDate, kodeEvent string,
	salesID int64,
	picType string,
) ([]domain.EventCommissionRow, error) {
	start, end := normalizeDateRange(startDate, endDate)
	evFilter := strings.TrimSpace(kodeEvent)
	picTypeFilter := strings.ToUpper(strings.TrimSpace(picType))

	rows, err := r.pool.Query(ctx, `
		WITH tx_line_split AS (
			SELECT
				e.event_id,
				COALESCE(m.pic_event_id, e.event_sls_id, 0)::bigint AS effective_sales_id,
				m.kode_penjualan,
				COALESCE(m.grand_total, 0)::float8 AS grand_total,
				COALESCE(m.pic_commission_pct, 0)::float8 AS snap_pct,
				COALESCE(SUM(COALESCE(d.total, 0)), 0)::float8 AS detail_sum,
				COALESCE(SUM(
					CASE
						WHEN NULLIF(UPPER(BTRIM(COALESCE(s0.origin_supplier_code, ''))), '') IS NOT NULL
						 AND UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER(BTRIM(COALESCE(s0.origin_supplier_code, '')))
						THEN COALESCE(d.total, 0)
						ELSE 0
					END
				), 0)::float8 AS raw_own,
				COALESCE(SUM(
					CASE
						WHEN NULLIF(UPPER(BTRIM(COALESCE(s0.origin_supplier_code, ''))), '') IS NULL
						  OR UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) <> UPPER(BTRIM(COALESCE(s0.origin_supplier_code, '')))
						THEN COALESCE(d.total, 0)
						ELSE 0
					END
				), 0)::float8 AS raw_comm
			FROM public.t_event e
			INNER JOIN public.t_penjualan_master m
				ON LOWER(BTRIM(COALESCE(m.event_code, ''))) = LOWER(BTRIM(COALESCE(e.kode_event, '')))
			LEFT JOIN public.t_sales s0
				ON s0.sales_id = COALESCE(m.pic_event_id, e.event_sls_id, 0)
			LEFT JOIN public.t_penjualan_detail d
				ON d.kode_penjualan = m.kode_penjualan
			LEFT JOIN public.t_produk p
				ON p.kode_produk = d.kode_produk
			WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
			  AND COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
			GROUP BY e.event_id, COALESCE(m.pic_event_id, e.event_sls_id, 0), m.kode_penjualan, m.grand_total, m.pic_commission_pct
		),
		tx_scoped AS (
			SELECT
				event_id,
				effective_sales_id,
				kode_penjualan,
				grand_total,
				snap_pct,
				CASE WHEN detail_sum > 0 THEN ROUND((grand_total * (raw_own / detail_sum))::numeric, 2)::float8 ELSE 0::float8 END AS own_omzet,
				CASE WHEN detail_sum > 0 THEN ROUND((grand_total * (raw_comm / detail_sum))::numeric, 2)::float8 ELSE grand_total END AS comm_omzet
			FROM tx_line_split
		),
		event_pic_pairs AS (
			SELECT event_id, effective_sales_id AS sales_id FROM tx_scoped
			UNION
			SELECT e.event_id, COALESCE(e.event_sls_id, 0)::bigint AS sales_id
			FROM public.t_event e
			WHERE $3 <> ''
			   OR e.event_end_date IS NULL
			   OR e.event_end_date >= ($1::date - INTERVAL '90 days')
		)
		SELECT
			e.event_id,
			COALESCE(BTRIM(e.kode_event), ''),
			COALESCE(e.nama_event, ''),
			COALESCE(TO_CHAR(e.event_start_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(e.event_end_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.is_all_day, true),
			COALESCE(TO_CHAR(e.event_start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(e.event_end_time, 'HH24:MI'), ''),
			CASE
				WHEN COALESCE(e.is_all_day, true) = true THEN 'All Day'
				WHEN e.event_start_time IS NOT NULL AND e.event_end_time IS NOT NULL
					THEN TO_CHAR(e.event_start_time, 'HH24:MI') || '–' || TO_CHAR(e.event_end_time, 'HH24:MI')
				ELSE 'All Day'
			END AS sesi_jam,
			COALESCE(e.event_status, 'Aktif'),
			(COALESCE(e.is_active, true) = true AND e.event_closed_at IS NULL) AS is_active,
			ep.sales_id,
			COALESCE(c.nama_customer, s.employee_id, 'Tanpa PIC'),
			COALESCE(c.kode_customer, s.employee_id, ''),
			COALESCE(NULLIF(BTRIM(s.pic_type), ''), 'KARYAWAN'),
			COALESCE(UPPER(BTRIM(s.origin_supplier_code)), ''),
			COUNT(tx.kode_penjualan)::bigint AS tx_count,
			COALESCE(SUM(tx.grand_total), 0)::float8 AS total_omzet,
			COALESCE(SUM(tx.own_omzet), 0)::float8 AS own_supplier_omzet,
			COALESCE(SUM(tx.comm_omzet), 0)::float8 AS commissionable_omzet,
			COALESCE(
				sec.commission_percentage,
				NULLIF(MAX(tx.snap_pct), 0),
				NULLIF(e.event_sls_comm_prctg, 0),
				s.default_commission_pct,
				0
			)::float8 AS commission_percentage,
			COALESCE(
				NULLIF(sec.commission_amount, 0),
				ROUND(
					(COALESCE(SUM(tx.comm_omzet), 0) * (
						COALESCE(
							sec.commission_percentage,
							NULLIF(MAX(tx.snap_pct), 0),
							NULLIF(e.event_sls_comm_prctg, 0),
							s.default_commission_pct,
							0
						) / 100.0
					))::numeric,
					2
				)
			)::float8 AS commission_amount,
			COALESCE(sec.is_paid, false),
			COALESCE(TO_CHAR(sec.paid_date, 'YYYY-MM-DD'), '')
		FROM event_pic_pairs ep
		INNER JOIN public.t_event e ON e.event_id = ep.event_id
		LEFT JOIN public.t_sales s ON s.sales_id = ep.sales_id AND ep.sales_id > 0
		LEFT JOIN public.t_customer c
			ON c.customer_id = s.customer_id
		LEFT JOIN tx_scoped tx
			ON tx.event_id = ep.event_id
			AND tx.effective_sales_id = ep.sales_id
		LEFT JOIN public.t_sales_event_commission sec
			ON sec.event_id = ep.event_id
			AND sec.sales_id = ep.sales_id
		WHERE (
			$3 = ''
			OR LOWER(BTRIM(COALESCE(e.kode_event, ''))) = LOWER($3)
			OR COALESCE(e.nama_event, '') ILIKE '%' || $3 || '%'
		)
		  AND ($4::bigint = 0 OR ep.sales_id = $4::bigint)
		  AND (
			$5 = ''
			OR ($5 = 'EKSTERNAL' AND UPPER(BTRIM(COALESCE(s.pic_type, 'KARYAWAN'))) <> 'KARYAWAN')
			OR UPPER(BTRIM(COALESCE(s.pic_type, 'KARYAWAN'))) = $5
		  )
		GROUP BY
			e.event_id, e.kode_event, e.nama_event,
			e.event_start_date, e.event_end_date,
			e.is_all_day, e.event_start_time, e.event_end_time,
			e.event_status, e.is_active, e.event_closed_at, e.event_sls_comm_prctg,
			ep.sales_id, c.nama_customer, c.kode_customer, s.employee_id, s.pic_type,
			s.origin_supplier_code, s.default_commission_pct,
			sec.commission_percentage, sec.commission_amount, sec.is_paid, sec.paid_date
		ORDER BY
			total_omzet DESC,
			e.event_start_date DESC NULLS LAST,
			e.event_start_time ASC NULLS FIRST,
			e.event_id DESC
		LIMIT 200
	`, start, end, evFilter, salesID, picTypeFilter)
	if err != nil {
		return nil, fmt.Errorf("list event commissions: %w", err)
	}
	defer rows.Close()

	out := make([]domain.EventCommissionRow, 0)
	for rows.Next() {
		var row domain.EventCommissionRow
		if err := rows.Scan(
			&row.EventID, &row.KodeEvent, &row.NamaEvent,
			&row.EventStartDate, &row.EventEndDate,
			&row.IsAllDay, &row.EventStartTime, &row.EventEndTime, &row.SesiJam,
			&row.EventStatus, &row.IsActive,
			&row.SalesID, &row.NamaPIC, &row.KodeCustomer, &row.PICType, &row.OriginSupplierCode,
			&row.TxCount, &row.TotalOmzet, &row.OwnSupplierOmzet, &row.CommissionableOmzet,
			&row.CommPercentage, &row.CommissionAmount, &row.IsPaid, &row.PaidDate,
		); err != nil {
			return nil, fmt.Errorf("scan event commission: %w", err)
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) SettleEventCommission(ctx context.Context, in domain.SettleCommissionInput, actor string) error {
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var exists bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_sales_event_commission WHERE event_id = $1 AND sales_id = $2)`, in.EventID, in.SalesID).Scan(&exists)
		if exists {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_sales_event_commission
				SET commission_percentage = $3, commission_amount = $4, is_paid = $5,
				    paid_date = CASE WHEN $5 THEN NOW() ELSE NULL END, updated_at = NOW()
				WHERE event_id = $1 AND sales_id = $2
			`, in.EventID, in.SalesID, in.CommissionPercentage, in.CommissionAmount, in.IsPaid); err != nil {
				return err
			}
		} else {
			var nextID int64
			_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(commission_id), 0) + 1 FROM public.t_sales_event_commission`).Scan(&nextID)
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_sales_event_commission (commission_id, sales_id, event_id, commission_percentage, commission_amount, is_paid, paid_date, created_at, updated_at)
				VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 THEN NOW() ELSE NULL END, NOW(), NOW())
			`, nextID, in.SalesID, in.EventID, in.CommissionPercentage, in.CommissionAmount, in.IsPaid); err != nil {
				return err
			}
		}

		// Sinkronkan status settlement ke baris transaksi terkait di t_penjualan_master
		_, err := tx.Exec(ctx, `
			UPDATE public.t_penjualan_master m
			SET pic_commission_status  = CASE WHEN $3 THEN 'PAID' ELSE 'UNPAID' END,
			    pic_commission_paid_at = CASE WHEN $3 THEN NOW() ELSE NULL END
			FROM public.t_event e
			WHERE e.event_id = $1
			  AND LOWER(BTRIM(COALESCE(m.event_code, ''))) = LOWER(BTRIM(COALESCE(e.kode_event, '')))
			  AND COALESCE(m.pic_event_id, e.event_sls_id, 0) = $2
			  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		`, in.EventID, in.SalesID, in.IsPaid)
		return err
	})
}

// --- 3. RIWAYAT SHIFT KASIR HARIAN (F4 POS — WIB) ---

// ListCashierShiftHistory returns today's (WIB) sales for the current cashier/pameran for quick F4 Shift History in POS.
func (r *BackofficeRepository) ListCashierShiftHistory(ctx context.Context, userName string, kodePameran string) ([]domain.PenjualanPameranRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			m.penjualan_id,
			m.kode_penjualan,
			COALESCE(m.tanggal, m.waktu::date, `+sqlLocalDateWIB+`),
			m.kode_pameran,
			COALESCE(p.nama_pameran, COALESCE(m.kode_pameran, '-')),
			COALESCE(st.nama_sales_type, 'Store'),
			m.event_code,
			COALESCE(ev.nama_event, COALESCE(m.event_code, '-')),
			COALESCE(pr.promotion_name, '-'),
			m.cust_kode,
			m.cust_name,
			m.cust_phone::text,
			COALESCE(m.status, 'N'),
			COALESCE(m.total, 0)::float8,
			COALESCE(m.diskon, 0)::float8,
			COALESCE(m.grand_total, 0)::float8,
			COALESCE((SELECT pay.payment_method FROM public.t_payment pay WHERE pay.kode_penjualan = m.kode_penjualan ORDER BY pay.payment_id ASC LIMIT 1), 'cash'),
			COALESCE(m.uang, 0)::float8,
			COALESCE(m.kembalian, 0)::float8,
			COALESCE(m.user_entry, ''),
			COALESCE(m.waktu, NOW()),
			COALESCE(m.payment_status, 'PAID')
		FROM public.t_penjualan_master m
		LEFT JOIN public.t_pameran p ON LOWER(p.kode_pameran) = LOWER(COALESCE(m.kode_pameran, ''))
		LEFT JOIN public.t_sales_type st ON st.kode_sales_type = COALESCE(m.kode_sales_type::text, '')
		LEFT JOIN public.t_event ev ON LOWER(ev.kode_event) = LOWER(COALESCE(m.event_code, ''))
		LEFT JOIN public.t_promotion pr ON pr.promotion_id = m.promo_code_id
		WHERE COALESCE(m.tanggal, m.waktu::date) = `+sqlLocalDateWIB+`
		  AND UPPER(COALESCE(m.status, 'N')) IN ('N', 'C')
		  AND ($1 = '' OR LOWER(COALESCE(m.user_entry, '')) = LOWER($1))
		  AND ($2 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($2))
		ORDER BY m.waktu DESC, m.penjualan_id DESC
		LIMIT 80
	`, strings.TrimSpace(userName), strings.TrimSpace(kodePameran))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.PenjualanPameranRow, 0)
	for rows.Next() {
		var row domain.PenjualanPameranRow
		if err := rows.Scan(
			&row.PenjualanID, &row.KodePenjualan, &row.Tanggal, &row.KodePameran, &row.NamaPameran,
			&row.SalesTypeName, &row.EventCode, &row.NamaEvent, &row.PromotionName,
			&row.CustKode, &row.CustName, &row.CustPhone, &row.Status,
			&row.Total, &row.Diskon, &row.GrandTotal, &row.KodePaymentName,
			&row.Uang, &row.Kembalian, &row.UserEntry, &row.Waktu, &row.PaymentStatus,
		); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}
