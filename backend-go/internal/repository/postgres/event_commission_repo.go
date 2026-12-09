package postgres

import (
	"context"
	"fmt"
	"math"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// --- 1. REKAP POTONG GAJI HRD (DEDUKSI) — ANTI-DUPLIKAT & ANTI-DOUBLE PAYROLL LOCK ---

func (r *BackofficeRepository) ListDeduksiPayrollReport(
	ctx context.Context,
	startDate, endDate string,
	onlyUnreported bool,
) ([]domain.DeduksiReportRow, error) {
	start, end := normalizeDateRange(startDate, endDate)
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	rows, err := r.pool.Query(ctx, `
		WITH deduksi_pay AS (
			SELECT
				p.kode_penjualan,
				COALESCE(SUM(COALESCE(p.amount, 0)), 0)::float8 AS deduksi_amount
			FROM public.t_payment p
			WHERE LOWER(COALESCE(p.payment_method, '')) = 'deduksi'
			  AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
			GROUP BY p.kode_penjualan
		),
		cust_dedup AS (
			SELECT DISTINCT ON (LOWER(BTRIM(COALESCE(kode_customer, ''))))
				LOWER(BTRIM(COALESCE(kode_customer, ''))) AS cust_key,
				nama_customer,
				telepon_customer
			FROM public.t_customer
			WHERE NULLIF(BTRIM(COALESCE(kode_customer, '')), '') IS NOT NULL
			ORDER BY LOWER(BTRIM(COALESCE(kode_customer, ''))), customer_id DESC
		)
		SELECT
			m.kode_penjualan,
			COALESCE(TO_CHAR(COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD'), ''),
			COALESCE(m.kode_pameran, ''),
			COALESCE(m.cust_kode, ''),
			COALESCE(NULLIF(m.cust_name, ''), c.nama_customer, '-'),
			COALESCE(m.cust_phone::text, c.telepon_customer, ''),
			COALESCE(NULLIF(dp.deduksi_amount, 0), m.grand_total, 0)::float8,
			COALESCE(m.grand_total, 0)::float8,
			COALESCE(m.keterangan, ''),
			COALESCE(m.user_entry, ''),
			COALESCE(m.deduksi_reported_batch, ''),
			COALESCE(TO_CHAR(m.deduksi_reported_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'), '')
		FROM public.t_penjualan_master m
		INNER JOIN deduksi_pay dp ON dp.kode_penjualan = m.kode_penjualan
		LEFT JOIN cust_dedup c ON c.cust_key = LOWER(BTRIM(COALESCE(m.cust_kode, '')))
		WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND ($3::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $3::bigint)
		  AND ($4::boolean = FALSE OR NULLIF(BTRIM(COALESCE(m.deduksi_reported_batch, '')), '') IS NULL)
		ORDER BY m.waktu DESC, m.kode_penjualan DESC
	`, start, end, tenantFilter, onlyUnreported)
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
			&row.ReportedBatch, &row.ReportedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// LockDeduksiPayrollBatch atomically stamps deduksi_reported_batch (DED-YYMM-XXXXX) onto all
// unreported deduksi invoices in the period so HRD payroll can never deduct the same invoice twice.
func (r *BackofficeRepository) LockDeduksiPayrollBatch(
	ctx context.Context,
	startDate, endDate, actor string,
) (*domain.LockDeduksiPayrollResult, error) {
	start, end := normalizeDateRange(startDate, endDate)
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	tenantID := int64(1)
	if tenantFilter != nil && *tenantFilter > 0 {
		tenantID = *tenantFilter
	}

	res := &domain.LockDeduksiPayrollResult{}
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		batchNo, err := nextERPDocNo(ctx, tx, tenantID, "DED", "DED")
		if err != nil {
			return err
		}
		res.BatchNo = batchNo

		var lockedCount int64
		var totalAmt float64
		err = tx.QueryRow(ctx, `
			WITH target AS (
				SELECT
					m.kode_penjualan,
					COALESCE(SUM(COALESCE(p.amount, 0)), COALESCE(m.grand_total, 0))::float8 AS amt
				FROM public.t_penjualan_master m
				INNER JOIN public.t_payment p
					ON p.kode_penjualan = m.kode_penjualan
					AND LOWER(COALESCE(p.payment_method, '')) = 'deduksi'
					AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
				WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
				  AND COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
				  AND ($3::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $3::bigint)
				  AND NULLIF(BTRIM(COALESCE(m.deduksi_reported_batch, '')), '') IS NULL
				GROUP BY m.kode_penjualan, m.grand_total
			),
			upd AS (
				UPDATE public.t_penjualan_master m
				SET deduksi_reported_batch = $4,
				    deduksi_reported_at    = NOW()
				FROM target t
				WHERE m.kode_penjualan = t.kode_penjualan
				  AND NULLIF(BTRIM(COALESCE(m.deduksi_reported_batch, '')), '') IS NULL
				RETURNING t.amt
			)
			SELECT COUNT(*)::bigint, COALESCE(SUM(amt), 0)::float8 FROM upd
		`, start, end, tenantFilter, batchNo).Scan(&lockedCount, &totalAmt)
		if err != nil {
			return err
		}
		if lockedCount == 0 {
			return fmt.Errorf("%w: tidak ada faktur deduksi baru (belum terkunci) pada periode %s s/d %s", domain.ErrInvalidInput, start, end)
		}
		res.LockedCount = lockedCount
		res.TotalAmount = math.Round(totalAmt*100) / 100
		return nil
	})
	if err != nil {
		return nil, err
	}
	return res, nil
}

// --- 2. KOMISI PIC EVENT — ANTI-DOUBLE-COUNTING & BATCH SETTLEMENT LOCK ---

func (r *BackofficeRepository) ListEventCommissions(
	ctx context.Context,
	startDate, endDate, kodeEvent string,
	salesID int64,
	picType string,
	onlyUnpaid bool,
) ([]domain.EventCommissionRow, error) {
	start, end := normalizeDateRange(startDate, endDate)
	evFilter := strings.TrimSpace(kodeEvent)
	picTypeFilter := strings.ToUpper(strings.TrimSpace(picType))
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	rows, err := r.pool.Query(ctx, `
		WITH event_dedup AS (
			SELECT DISTINCT ON (LOWER(BTRIM(COALESCE(kode_event, ''))))
				event_id,
				kode_event,
				event_sls_id
			FROM public.t_event
			WHERE NULLIF(BTRIM(COALESCE(kode_event, '')), '') IS NOT NULL
			  AND ($6::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $6::bigint)
			ORDER BY LOWER(BTRIM(COALESCE(kode_event, ''))), event_id DESC
		),
		tx_line_split AS (
			SELECT
				e.event_id,
				COALESCE(m.pic_event_id, e.event_sls_id, 0)::bigint AS effective_sales_id,
				m.kode_penjualan,
				COALESCE(m.grand_total, 0)::float8 AS grand_total,
				COALESCE(m.pic_commission_pct, 0)::float8 AS snap_pct,
				(m.pic_commission_settlement_id IS NOT NULL OR UPPER(COALESCE(m.pic_commission_status, '')) = 'PAID') AS is_tx_paid,
				COALESCE(SUM(CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE COALESCE(d.total, 0) END), 0)::float8 AS detail_sum,
				COALESCE(SUM(
					CASE
						WHEN NULLIF(UPPER(BTRIM(COALESCE(s0.origin_supplier_code, ''))), '') IS NOT NULL
						 AND UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER(BTRIM(COALESCE(s0.origin_supplier_code, '')))
						THEN CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE COALESCE(d.total, 0) END
						ELSE 0
					END
				), 0)::float8 AS raw_own,
				COALESCE(SUM(
					CASE
						WHEN NULLIF(UPPER(BTRIM(COALESCE(s0.origin_supplier_code, ''))), '') IS NULL
						  OR UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) <> UPPER(BTRIM(COALESCE(s0.origin_supplier_code, '')))
						THEN CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE COALESCE(d.total, 0) END
						ELSE 0
					END
				), 0)::float8 AS raw_comm
			FROM event_dedup e
			INNER JOIN public.t_penjualan_master m
				ON LOWER(BTRIM(COALESCE(m.event_code, ''))) = LOWER(BTRIM(COALESCE(e.kode_event, '')))
			LEFT JOIN public.t_sales s0
				ON s0.sales_id = COALESCE(m.pic_event_id, e.event_sls_id, 0)
			LEFT JOIN public.t_penjualan_detail d
				ON d.kode_penjualan = m.kode_penjualan
				AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
			LEFT JOIN public.t_produk p
				ON p.kode_produk = d.kode_produk
			WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
			  AND COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
			  AND ($6::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $6::bigint)
			GROUP BY
				e.event_id,
				COALESCE(m.pic_event_id, e.event_sls_id, 0),
				m.kode_penjualan,
				m.grand_total,
				m.pic_commission_pct,
				m.pic_commission_settlement_id,
				m.pic_commission_status
		),
		tx_scoped AS (
			SELECT
				event_id,
				effective_sales_id,
				kode_penjualan,
				grand_total,
				snap_pct,
				is_tx_paid,
				CASE WHEN detail_sum > 0 THEN ROUND((grand_total * (raw_own / detail_sum))::numeric, 2)::float8 ELSE 0::float8 END AS own_omzet,
				CASE WHEN detail_sum > 0 THEN ROUND((grand_total * (raw_comm / detail_sum))::numeric, 2)::float8 ELSE grand_total END AS comm_omzet
			FROM tx_line_split
		),
		latest_stl AS (
			SELECT DISTINCT ON (event_id, sales_id)
				event_id,
				sales_id,
				settlement_no,
				commission_percentage,
				settled_at
			FROM public.t_pic_commission_settlement
			WHERE status = 'PAID'
			  AND ($6::bigint IS NULL OR tenant_id = $6::bigint)
			ORDER BY event_id, sales_id, settlement_id DESC
		),
		legacy_sec AS (
			SELECT DISTINCT ON (event_id, sales_id)
				event_id,
				sales_id,
				commission_percentage,
				is_paid,
				paid_date
			FROM public.t_sales_event_commission
			ORDER BY event_id, sales_id, commission_id DESC
		),
		event_pic_pairs AS (
			SELECT event_id, effective_sales_id AS sales_id FROM tx_scoped
			UNION
			SELECT e.event_id, COALESCE(e.event_sls_id, 0)::bigint AS sales_id
			FROM public.t_event e
			WHERE ($6::bigint IS NULL OR e.tenant_id IS NULL OR e.tenant_id = $6::bigint)
			  AND (
				$3 <> ''
				OR e.event_end_date IS NULL
				OR e.event_end_date >= ($1::date - INTERVAL '90 days')
			  )
		),
		agg AS (
			SELECT
				e.event_id,
				COALESCE(BTRIM(e.kode_event), '') AS kode_event,
				COALESCE(e.nama_event, '') AS nama_event,
				COALESCE(TO_CHAR(e.event_start_date, 'YYYY-MM-DD'), '') AS event_start_date,
				COALESCE(TO_CHAR(e.event_end_date, 'YYYY-MM-DD'), '') AS event_end_date,
				COALESCE(e.is_all_day, true) AS is_all_day,
				COALESCE(TO_CHAR(e.event_start_time, 'HH24:MI'), '') AS event_start_time,
				COALESCE(TO_CHAR(e.event_end_time, 'HH24:MI'), '') AS event_end_time,
				CASE
					WHEN COALESCE(e.is_all_day, true) = true THEN 'All Day'
					WHEN e.event_start_time IS NOT NULL AND e.event_end_time IS NOT NULL
						THEN TO_CHAR(e.event_start_time, 'HH24:MI') || '–' || TO_CHAR(e.event_end_time, 'HH24:MI')
					ELSE 'All Day'
				END AS sesi_jam,
				COALESCE(e.event_status, 'Aktif') AS event_status,
				(COALESCE(e.is_active, true) = true AND e.event_closed_at IS NULL) AS is_active,
				ep.sales_id,
				COALESCE(c.nama_customer, s.employee_id, 'Tanpa PIC') AS nama_pic,
				COALESCE(c.kode_customer, s.employee_id, '') AS kode_customer,
				COALESCE(NULLIF(BTRIM(s.pic_type), ''), 'KARYAWAN') AS pic_type,
				COALESCE(UPPER(BTRIM(s.origin_supplier_code)), '') AS origin_supplier_code,
				-- Active reporting columns: when $7 (onlyUnpaid) is TRUE, count STRICTLY unpaid invoices (0% double-counting!)
				COUNT(tx.kode_penjualan) FILTER (WHERE $7::boolean = FALSE OR NOT tx.is_tx_paid)::bigint AS tx_count,
				COALESCE(SUM(tx.grand_total) FILTER (WHERE $7::boolean = FALSE OR NOT tx.is_tx_paid), 0)::float8 AS total_omzet,
				COALESCE(SUM(tx.own_omzet) FILTER (WHERE $7::boolean = FALSE OR NOT tx.is_tx_paid), 0)::float8 AS own_supplier_omzet,
				COALESCE(SUM(tx.comm_omzet) FILTER (WHERE $7::boolean = FALSE OR NOT tx.is_tx_paid), 0)::float8 AS commissionable_omzet,
				-- Always expose already-paid invoice count & omzet in this date range for full transparency
				COUNT(tx.kode_penjualan) FILTER (WHERE tx.is_tx_paid)::bigint AS paid_tx_count,
				COALESCE(SUM(tx.comm_omzet) FILTER (WHERE tx.is_tx_paid), 0)::float8 AS paid_comm_omzet,
				COUNT(tx.kode_penjualan) FILTER (WHERE NOT tx.is_tx_paid)::bigint AS unpaid_tx_count,
				COALESCE(
					NULLIF(MAX(tx.snap_pct), 0),
					NULLIF(stl.commission_percentage, 0),
					NULLIF(sec.commission_percentage, 0),
					NULLIF(e.event_sls_comm_prctg, 0),
					s.default_commission_pct,
					0
				)::float8 AS comm_pct,
				COALESCE(stl.settlement_no, '') AS settlement_no,
				COALESCE(TO_CHAR(COALESCE(stl.settled_at, sec.paid_date) AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD'), '') AS paid_date
			FROM event_pic_pairs ep
			INNER JOIN public.t_event e ON e.event_id = ep.event_id
			LEFT JOIN public.t_sales s ON s.sales_id = ep.sales_id AND ep.sales_id > 0
			LEFT JOIN public.t_customer c ON c.customer_id = s.customer_id
			LEFT JOIN tx_scoped tx
				ON tx.event_id = ep.event_id
				AND tx.effective_sales_id = ep.sales_id
			LEFT JOIN latest_stl stl
				ON stl.event_id = ep.event_id
				AND stl.sales_id = ep.sales_id
			LEFT JOIN legacy_sec sec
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
				stl.settlement_no, stl.commission_percentage, stl.settled_at,
				sec.commission_percentage, sec.paid_date
		)
		SELECT
			event_id, kode_event, nama_event,
			event_start_date, event_end_date,
			is_all_day, event_start_time, event_end_time, sesi_jam,
			event_status, is_active,
			sales_id, nama_pic, kode_customer, pic_type, origin_supplier_code,
			tx_count, total_omzet, own_supplier_omzet, commissionable_omzet,
			comm_pct,
			ROUND((commissionable_omzet * (comm_pct / 100.0))::numeric, 2)::float8 AS commission_amount,
			paid_tx_count,
			paid_comm_omzet,
			ROUND((paid_comm_omzet * (comm_pct / 100.0))::numeric, 2)::float8 AS paid_commission_amount,
			settlement_no,
			(paid_tx_count > 0 AND unpaid_tx_count = 0) AS is_paid,
			paid_date
		FROM agg
		ORDER BY
			total_omzet DESC,
			event_start_date DESC NULLS LAST,
			event_start_time ASC NULLS FIRST,
			event_id DESC
		LIMIT 200
	`, start, end, evFilter, salesID, picTypeFilter, tenantFilter, onlyUnpaid)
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
			&row.CommPercentage, &row.CommissionAmount,
			&row.AlreadyPaidTxCount, &row.AlreadyPaidOmzet, &row.AlreadyPaidCommission,
			&row.SettlementNo, &row.IsPaid, &row.PaidDate,
		); err != nil {
			return nil, fmt.Errorf("scan event commission: %w", err)
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// SettleEventCommission atomically locks ONLY unsettled invoices (pic_commission_settlement_id IS NULL)
// under a new KOM-YYMM-XXXXX batch in t_pic_commission_settlement when IsPaid=true, preventing 100% double-payout.
func (r *BackofficeRepository) SettleEventCommission(ctx context.Context, in domain.SettleCommissionInput, actor string) error {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	tenantID := int64(1)
	if tenantFilter != nil && *tenantFilter > 0 {
		tenantID = *tenantFilter
	}
	if strings.TrimSpace(actor) == "" {
		actor = "admin"
	}

	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.IsPaid {
			start, end := normalizeDateRange(in.StartDate, in.EndDate)
			useDateRange := strings.TrimSpace(in.StartDate) != "" && strings.TrimSpace(in.EndDate) != ""

			// Re-verify unsettled invoices atomically inside TX so no invoice can ever be paid twice!
			var txCount int64
			var totOmzet, ownOmzet, commOmzet float64
			err := tx.QueryRow(ctx, `
				WITH tx_line_split AS (
					SELECT
						m.kode_penjualan,
						COALESCE(m.grand_total, 0)::float8 AS grand_total,
						COALESCE(SUM(CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE COALESCE(d.total, 0) END), 0)::float8 AS detail_sum,
						COALESCE(SUM(
							CASE
								WHEN NULLIF(UPPER(BTRIM(COALESCE(s0.origin_supplier_code, ''))), '') IS NOT NULL
								 AND UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER(BTRIM(COALESCE(s0.origin_supplier_code, '')))
								THEN CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE COALESCE(d.total, 0) END ELSE 0
							END
						), 0)::float8 AS raw_own,
						COALESCE(SUM(
							CASE
								WHEN NULLIF(UPPER(BTRIM(COALESCE(s0.origin_supplier_code, ''))), '') IS NULL
								  OR UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) <> UPPER(BTRIM(COALESCE(s0.origin_supplier_code, '')))
								THEN CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE COALESCE(d.total, 0) END ELSE 0
							END
						), 0)::float8 AS raw_comm
					FROM public.t_event e
					INNER JOIN public.t_penjualan_master m
						ON LOWER(BTRIM(COALESCE(m.event_code, ''))) = LOWER(BTRIM(COALESCE(e.kode_event, '')))
					LEFT JOIN public.t_sales s0 ON s0.sales_id = $2
					LEFT JOIN public.t_penjualan_detail d ON d.kode_penjualan = m.kode_penjualan
					LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
					WHERE e.event_id = $1
					  AND COALESCE(m.pic_event_id, e.event_sls_id, 0) = $2
					  AND UPPER(COALESCE(m.status, 'N')) = 'N'
					  AND m.pic_commission_settlement_id IS NULL
					  AND UPPER(COALESCE(m.pic_commission_status, 'UNPAID')) <> 'PAID'
					  AND ($3::boolean = FALSE OR COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $4::date AND $5::date)
					GROUP BY m.kode_penjualan, m.grand_total
				)
				SELECT
					COUNT(*)::bigint,
					COALESCE(SUM(grand_total), 0)::float8,
					COALESCE(SUM(CASE WHEN detail_sum > 0 THEN ROUND((grand_total * (raw_own / detail_sum))::numeric, 2) ELSE 0 END), 0)::float8,
					COALESCE(SUM(CASE WHEN detail_sum > 0 THEN ROUND((grand_total * (raw_comm / detail_sum))::numeric, 2) ELSE grand_total END), 0)::float8
				FROM tx_line_split
			`, in.EventID, in.SalesID, useDateRange, start, end).Scan(&txCount, &totOmzet, &ownOmzet, &commOmzet)
			if err != nil {
				return err
			}
			if txCount == 0 {
				return fmt.Errorf("%w: seluruh faktur komisi PIC pada periode ini sudah pernah dibayar (anti-double payout)", domain.ErrInvalidInput)
			}

			stlNo, err := nextERPDocNo(ctx, tx, tenantID, "KOM", "KOM")
			if err != nil {
				return err
			}
			commAmt := math.Round(commOmzet*(in.CommissionPercentage/100.0)*100) / 100

			var settlementID int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_pic_commission_settlement (
					tenant_id, settlement_no, event_id, sales_id, period_start, period_end,
					tx_count, total_omzet, own_supplier_omzet, commissionable_omzet,
					commission_percentage, commission_amount, status, settled_by, notes
				)
				VALUES ($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9,$10,$11,$12,'PAID',$13,NULLIF($14,''))
				RETURNING settlement_id
			`, tenantID, stlNo, in.EventID, in.SalesID, start, end,
				txCount, totOmzet, ownOmzet, commOmzet,
				in.CommissionPercentage, commAmt, truncateString(actor, 60), strings.TrimSpace(in.Notes),
			).Scan(&settlementID); err != nil {
				return fmt.Errorf("insert t_pic_commission_settlement: %w", err)
			}

			// Lock strictly those unsettled invoices atomically
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_penjualan_master m
				SET pic_commission_settlement_id = $6,
				    pic_commission_status        = 'PAID',
				    pic_commission_paid_at       = NOW()
				FROM public.t_event e
				WHERE e.event_id = $1
				  AND LOWER(BTRIM(COALESCE(m.event_code, ''))) = LOWER(BTRIM(COALESCE(e.kode_event, '')))
				  AND COALESCE(m.pic_event_id, e.event_sls_id, 0) = $2
				  AND UPPER(COALESCE(m.status, 'N')) = 'N'
				  AND m.pic_commission_settlement_id IS NULL
				  AND UPPER(COALESCE(m.pic_commission_status, 'UNPAID')) <> 'PAID'
				  AND ($3::boolean = FALSE OR COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $4::date AND $5::date)
			`, in.EventID, in.SalesID, useDateRange, start, end, settlementID); err != nil {
				return err
			}

			// Keep legacy summary table synced cleanly (additive)
			var exists bool
			_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_sales_event_commission WHERE event_id = $1 AND sales_id = $2)`, in.EventID, in.SalesID).Scan(&exists)
			if exists {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_sales_event_commission
					SET commission_percentage = $3,
					    commission_amount     = COALESCE(commission_amount, 0) + $4,
					    is_paid               = true,
					    paid_date             = NOW(),
					    updated_at            = NOW()
					WHERE event_id = $1 AND sales_id = $2
				`, in.EventID, in.SalesID, in.CommissionPercentage, commAmt)
			} else {
				var nextID int64
				_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(commission_id), 0) + 1 FROM public.t_sales_event_commission`).Scan(&nextID)
				_, _ = tx.Exec(ctx, `
					INSERT INTO public.t_sales_event_commission (commission_id, sales_id, event_id, commission_percentage, commission_amount, is_paid, paid_date, created_at, updated_at)
					VALUES ($1, $2, $3, $4, $5, true, NOW(), NOW(), NOW())
				`, nextID, in.SalesID, in.EventID, in.CommissionPercentage, commAmt)
			}
			return nil
		}

		// Reversal / Void latest PAID settlement batch for (event_id, sales_id)
		var latestID int64
		_ = tx.QueryRow(ctx, `
			SELECT settlement_id
			FROM public.t_pic_commission_settlement
			WHERE event_id = $1 AND sales_id = $2 AND status = 'PAID'
			ORDER BY settlement_id DESC
			LIMIT 1
		`, in.EventID, in.SalesID).Scan(&latestID)

		if latestID > 0 {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_pic_commission_settlement
				SET status = 'VOIDED', voided_by = $2, voided_at = NOW()
				WHERE settlement_id = $1
			`, latestID, truncateString(actor, 60)); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_penjualan_master
				SET pic_commission_settlement_id = NULL,
				    pic_commission_status        = 'UNPAID',
				    pic_commission_paid_at       = NULL
				WHERE pic_commission_settlement_id = $1
			`, latestID); err != nil {
				return err
			}
		} else {
			// Legacy fallback release
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_penjualan_master m
				SET pic_commission_status  = 'UNPAID',
				    pic_commission_paid_at = NULL
				FROM public.t_event e
				WHERE e.event_id = $1
				  AND LOWER(BTRIM(COALESCE(m.event_code, ''))) = LOWER(BTRIM(COALESCE(e.kode_event, '')))
				  AND COALESCE(m.pic_event_id, e.event_sls_id, 0) = $2
				  AND UPPER(COALESCE(m.status, 'N')) = 'N'
			`, in.EventID, in.SalesID); err != nil {
				return err
			}
		}

		_, _ = tx.Exec(ctx, `
			UPDATE public.t_sales_event_commission
			SET is_paid = false, paid_date = NULL, updated_at = NOW()
			WHERE event_id = $1 AND sales_id = $2
		`, in.EventID, in.SalesID)
		return nil
	})
}

// --- 3. RIWAYAT SHIFT KASIR HARIAN (F4 POS — WIB) ---

// ListCashierShiftHistory returns today's (WIB) sales for the current cashier/pameran for quick F4 Shift History in POS.
func (r *BackofficeRepository) ListCashierShiftHistory(ctx context.Context, userName string, kodePameran string) ([]domain.PenjualanPameranRow, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	rows, err := r.pool.Query(ctx, `
		SELECT
			m.penjualan_id,
			m.kode_penjualan,
			COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date, `+sqlLocalDateWIB+`),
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
		WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) = `+sqlLocalDateWIB+`
		  AND UPPER(COALESCE(m.status, 'N')) IN ('N', 'C')
		  AND ($1 = '' OR LOWER(COALESCE(m.user_entry, '')) = LOWER($1))
		  AND ($2 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($2))
		  AND ($3::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $3::bigint)
		ORDER BY m.waktu DESC, m.penjualan_id DESC
		LIMIT 80
	`, strings.TrimSpace(userName), strings.TrimSpace(kodePameran), tenantFilter)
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
