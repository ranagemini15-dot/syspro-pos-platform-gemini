package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// --- 1. PAKET BUNDLING (t_paket + t_paket_detail) ---

func (r *BackofficeRepository) ListPaketBundling(ctx context.Context) ([]domain.PaketBundlingRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(kode_paket, ''), COALESCE(nama_paket, ''), COALESCE(satuan_paket, 'PKT'),
		       COALESCE(harga_paket, 0)::float8, COALESCE(diskon_paket, 0)::float8,
		       COALESCE(pajak_paket, 0)::float8, COALESCE(kode_event, ''), COALESCE(remark, '')
		FROM public.t_paket
		ORDER BY kode_paket ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.PaketBundlingRow, 0)
	byCode := make(map[string]int)
	for rows.Next() {
		var p domain.PaketBundlingRow
		if err := rows.Scan(&p.KodePaket, &p.NamaPaket, &p.SatuanPaket, &p.HargaPaket, &p.DiskonPaket, &p.PajakPaket, &p.KodeEvent, &p.Remark); err != nil {
			return nil, err
		}
		p.Items = []domain.PaketDetailItem{}
		byCode[p.KodePaket] = len(out)
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	dRows, dErr := r.pool.Query(ctx, `
		SELECT COALESCE(d.kode_paket, ''), COALESCE(d.kode_produk, ''),
		       COALESCE(pr.nama_produk, d.kode_produk, ''),
		       COALESCE(d.jumlah, 1)::float8, COALESCE(d.harga, 0)::float8, COALESCE(d.seq, 1)
		FROM public.t_paket_detail d
		LEFT JOIN public.t_produk pr ON pr.kode_produk = d.kode_produk
		ORDER BY d.kode_paket ASC, d.seq ASC
	`)
	if dErr == nil {
		defer dRows.Close()
		for dRows.Next() {
			var kp string
			var it domain.PaketDetailItem
			if dRows.Scan(&kp, &it.KodeProduk, &it.NamaProduk, &it.Jumlah, &it.Harga, &it.Seq) == nil {
				if idx, ok := byCode[kp]; ok {
					out[idx].Items = append(out[idx].Items, it)
				}
			}
		}
	}
	return out, nil
}

func (r *BackofficeRepository) UpsertPaketBundling(ctx context.Context, in domain.PaketBundlingUpsertInput, actor string) (*domain.PaketBundlingRow, error) {
	code := strings.TrimSpace(in.KodePaket)
	name := strings.TrimSpace(in.NamaPaket)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: kode_paket dan nama_paket wajib diisi", domain.ErrInvalidInput)
	}
	satuan := strings.TrimSpace(in.SatuanPaket)
	if satuan == "" {
		satuan = "PKT"
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var exists bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_paket WHERE kode_paket = $1)`, code).Scan(&exists)
		if exists {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_paket
				SET nama_paket = $2, satuan_paket = $3, harga_paket = $4, diskon_paket = $5,
				    kode_event = NULLIF($6, ''), remark = NULLIF($7, ''), update_by = $8, update_date = NOW()
				WHERE kode_paket = $1
			`, code, name, satuan, in.HargaPaket, in.DiskonPaket, strings.TrimSpace(in.KodeEvent), strings.TrimSpace(in.Remark), truncateString(actor, 50)); err != nil {
				return err
			}
		} else {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_paket (kode_paket, nama_paket, satuan_paket, harga_paket, diskon_paket, pajak_paket, kode_event, remark, insert_by, insert_date)
				VALUES ($1, $2, $3, $4, $5, 0, NULLIF($6, ''), NULLIF($7, ''), $8, NOW())
			`, code, name, satuan, in.HargaPaket, in.DiskonPaket, strings.TrimSpace(in.KodeEvent), strings.TrimSpace(in.Remark), truncateString(actor, 50)); err != nil {
				return err
			}
		}

		_, _ = tx.Exec(ctx, `DELETE FROM public.t_paket_detail WHERE kode_paket = $1`, code)
		for idx, it := range in.Items {
			pcode := strings.TrimSpace(it.KodeProduk)
			if pcode == "" || it.Jumlah <= 0 {
				continue
			}
			seq := it.Seq
			if seq <= 0 {
				seq = idx + 1
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_paket_detail (kode_paket, kode_produk, jumlah, harga, seq)
				VALUES ($1, $2, $3, $4, $5)
			`, code, pcode, it.Jumlah, it.Harga, seq); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	all, err := r.ListPaketBundling(ctx)
	if err != nil {
		return nil, err
	}
	for i := range all {
		if all[i].KodePaket == code {
			return &all[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) DeletePaketBundling(ctx context.Context, kodePaket string) error {
	code := strings.TrimSpace(kodePaket)
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		_, _ = tx.Exec(ctx, `DELETE FROM public.t_paket_detail WHERE kode_paket = $1`, code)
		tag, err := tx.Exec(ctx, `DELETE FROM public.t_paket WHERE kode_paket = $1`, code)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		return nil
	})
}

// --- 2. REKAP POTONG GAJI HRD (DEDUKSI) ---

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

// --- 3. KOMISI PIC EVENT (t_event + t_sales + t_penjualan_master + t_sales_event_commission) ---

func (r *BackofficeRepository) ListEventCommissions(
	ctx context.Context,
	startDate, endDate, kodeEvent string,
	salesID int64,
) ([]domain.EventCommissionRow, error) {
	start, end := normalizeDateRange(startDate, endDate)
	evFilter := strings.TrimSpace(kodeEvent)

	rows, err := r.pool.Query(ctx, `
		WITH tx_scoped AS (
			SELECT
				e.event_id,
				COALESCE(m.pic_event_id, e.event_sls_id, 0)::bigint AS effective_sales_id,
				m.kode_penjualan,
				COALESCE(m.grand_total, 0)::float8 AS grand_total,
				COALESCE(m.pic_commission_pct, 0)::float8 AS snap_pct,
				COALESCE(m.pic_commission_amount, 0)::float8 AS snap_amt
			FROM public.t_event e
			INNER JOIN public.t_penjualan_master m
				ON LOWER(BTRIM(COALESCE(m.event_code, ''))) = LOWER(BTRIM(COALESCE(e.kode_event, '')))
			WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
			  AND COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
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
			COALESCE(c.nama_customer, s.kode_customer, 'Tanpa PIC'),
			COALESCE(s.kode_customer, ''),
			COALESCE(NULLIF(BTRIM(s.pic_type), ''), 'KARYAWAN'),
			COUNT(tx.kode_penjualan)::bigint AS tx_count,
			COALESCE(SUM(tx.grand_total), 0)::float8 AS total_omzet,
			COALESCE(
				sec.commission_percentage,
				NULLIF(MAX(tx.snap_pct), 0),
				NULLIF(e.event_sls_comm_prctg, 0),
				s.default_commission_pct,
				0
			)::float8 AS commission_percentage,
			COALESCE(
				NULLIF(sec.commission_amount, 0),
				ROUND(COALESCE(SUM(
					CASE
						WHEN tx.snap_amt > 0 THEN tx.snap_amt
						ELSE tx.grand_total * (COALESCE(NULLIF(e.event_sls_comm_prctg, 0), s.default_commission_pct, 0) / 100.0)
					END
				), 0)::numeric, 2)
			)::float8 AS commission_amount,
			COALESCE(sec.is_paid, false),
			COALESCE(TO_CHAR(sec.paid_date, 'YYYY-MM-DD'), '')
		FROM event_pic_pairs ep
		INNER JOIN public.t_event e ON e.event_id = ep.event_id
		LEFT JOIN public.t_sales s ON s.sales_id = ep.sales_id AND ep.sales_id > 0
		LEFT JOIN public.t_customer c
			ON c.customer_id = s.customer_id
			OR (s.kode_customer IS NOT NULL AND LOWER(c.kode_customer) = LOWER(s.kode_customer))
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
		GROUP BY
			e.event_id, e.kode_event, e.nama_event,
			e.event_start_date, e.event_end_date,
			e.is_all_day, e.event_start_time, e.event_end_time,
			e.event_status, e.is_active, e.event_closed_at, e.event_sls_comm_prctg,
			ep.sales_id, c.nama_customer, s.kode_customer, s.pic_type, s.default_commission_pct,
			sec.commission_percentage, sec.commission_amount, sec.is_paid, sec.paid_date
		ORDER BY
			total_omzet DESC,
			e.event_start_date DESC NULLS LAST,
			e.event_start_time ASC NULLS FIRST,
			e.event_id DESC
		LIMIT 200
	`, start, end, evFilter, salesID)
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
			&row.SalesID, &row.NamaPIC, &row.KodeCustomer, &row.PICType,
			&row.TxCount, &row.TotalOmzet,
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

// --- 4. SMART CFD SIGNAGE (t_cfd_ads, t_cfd_ticker, t_broadcast_msg) ---

func (r *BackofficeRepository) GetCFDSignage(ctx context.Context, activeOnly bool, previewTemplateID int64) (*domain.CFDSignagePayload, error) {
	res := &domain.CFDSignagePayload{
		Ads:        []domain.CFDAdRow{},
		Tickers:    []domain.CFDTickerRow{},
		Broadcasts: []domain.BroadcastMsgRow{},
	}

	adFilter := ""
	if activeOnly {
		adFilter = `
			WHERE COALESCE(is_active, false) = true
			  AND (start_date IS NULL OR start_date <= CURRENT_DATE)
			  AND (end_date IS NULL OR end_date >= CURRENT_DATE)
			  AND (
			      start_time IS NULL OR end_time IS NULL
			      OR (CASE WHEN start_time <= end_time
			               THEN LOCALTIME BETWEEN start_time AND end_time
			               ELSE (LOCALTIME >= start_time OR LOCALTIME <= end_time)
			          END)
			  )`
	}
	if aRows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(slot_name, ''), COALESCE(target_level, 'ALL'), COALESCE(target_id, 'GLOBAL'),
		       COALESCE(NULLIF(media_url, ''), NULLIF(file_url, ''), '/default-product.svg'),
		       COALESCE(is_active, true), COALESCE(show_idle, true), COALESCE(show_side, true), COALESCE(file_name, ''),
		       COALESCE(sort_order, id),
		       COALESCE(TO_CHAR(start_date, 'YYYY-MM-DD'), ''),
		       COALESCE(TO_CHAR(end_date, 'YYYY-MM-DD'), ''),
		       COALESCE(TO_CHAR(start_time, 'HH24:MI'), ''),
		       COALESCE(TO_CHAR(end_time, 'HH24:MI'), '')
		FROM public.t_cfd_ads `+adFilter+` ORDER BY COALESCE(sort_order, id) ASC, id ASC
	`); err == nil {
		for aRows.Next() {
			var a domain.CFDAdRow
			if aRows.Scan(
				&a.ID, &a.SlotName, &a.TargetLevel, &a.TargetID, &a.MediaURL,
				&a.IsActive, &a.ShowIdle, &a.ShowSide, &a.FileName,
				&a.SortOrder, &a.StartDate, &a.EndDate, &a.StartTime, &a.EndTime,
			) == nil {
				res.Ads = append(res.Ads, a)
			}
		}
		aRows.Close()
	}

	tkFilter := ""
	if activeOnly {
		tkFilter = "WHERE COALESCE(is_active, false) = true"
	}
	if tRows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(message, ''), COALESCE(target_level, 'ALL'), COALESCE(target_id, 'GLOBAL'), COALESCE(is_active, true)
		FROM public.t_cfd_ticker `+tkFilter+` ORDER BY id ASC
	`); err == nil {
		for tRows.Next() {
			var t domain.CFDTickerRow
			if tRows.Scan(&t.ID, &t.Message, &t.TargetLevel, &t.TargetID, &t.IsActive) == nil {
				res.Tickers = append(res.Tickers, t)
			}
		}
		tRows.Close()
	}

	bcFilter := ""
	if activeOnly {
		bcFilter = "WHERE COALESCE(is_active, false) = true AND (start_time IS NULL OR start_time <= NOW()) AND (end_time IS NULL OR end_time >= NOW())"
	}
	if bRows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(target_level, 'ALL'), COALESCE(target_id, 'GLOBAL'), COALESCE(message_text, ''),
		       COALESCE(TO_CHAR(start_time, 'YYYY-MM-DD HH24:MI'), ''),
		       COALESCE(TO_CHAR(end_time, 'YYYY-MM-DD HH24:MI'), ''),
		       COALESCE(is_active, true)
		FROM public.t_broadcast_msg `+bcFilter+` ORDER BY id DESC
	`); err == nil {
		for bRows.Next() {
			var b domain.BroadcastMsgRow
			if bRows.Scan(&b.ID, &b.TargetLevel, &b.TargetID, &b.MessageText, &b.StartTime, &b.EndTime, &b.IsActive) == nil {
				res.Broadcasts = append(res.Broadcasts, b)
			}
		}
		bRows.Close()
	}

	// Populate branding, slide interval, and active promo highlights for Standby CFD showcase
	cfg, _ := r.GetPOSSettings(ctx)
	res.StoreName = "SYAAMIL STORE"
	res.IdleIntervalSec = 6
	if cfg != nil {
		if strings.TrimSpace(cfg.StoreDisplayName) != "" {
			res.StoreName = cfg.StoreDisplayName
		}
		res.StoreAddress = cfg.StoreAddress
		if cfg.CFDIdleIntervalSec >= 2 {
			res.IdleIntervalSec = cfg.CFDIdleIntervalSec
		}
	}
	// Pull latest configured terminal shop name & logo if present
	var hwShop, hwAddr, hwLogo string
	if err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(shop_name_header, ''), COALESCE(shop_address_header, ''), COALESCE(logo_url, '')
		FROM public.t_terminal_setting
		WHERE COALESCE(logo_url, '') <> '' OR COALESCE(shop_name_header, '') <> ''
		ORDER BY updated_at DESC NULLS LAST, setting_id DESC
		LIMIT 1
	`).Scan(&hwShop, &hwAddr, &hwLogo); err == nil {
		if strings.TrimSpace(hwShop) != "" {
			res.StoreName = hwShop
		}
		if strings.TrimSpace(hwAddr) != "" {
			res.StoreAddress = hwAddr
		}
		res.LogoURL = hwLogo
	}
	res.ActivePromos = make([]string, 0)
	if pRows, err := r.pool.Query(ctx, `
		SELECT COALESCE(promotion_name, '')
		FROM public.t_promotion
		WHERE COALESCE(is_active, false) = true
		  AND (start_date IS NULL OR start_date <= CURRENT_DATE)
		  AND (end_date IS NULL OR end_date >= CURRENT_DATE)
		ORDER BY promotion_id DESC
		LIMIT 6
	`); err == nil {
		for pRows.Next() {
			var pn string
			if pRows.Scan(&pn) == nil && strings.TrimSpace(pn) != "" {
				res.ActivePromos = append(res.ActivePromos, strings.TrimSpace(pn))
			}
		}
		pRows.Close()
	}

	// CFD Thank-You QR & Feedback preferences (t_app_config)
	res.ShowThankYouQR = true
	if cRows, err := r.pool.Query(ctx, `
		SELECT config_key, COALESCE(config_value, '')
		FROM public.t_app_config
		WHERE config_key IN ('cfd.show_thankyou_qr', 'cfd.feedback_url')
	`); err == nil {
		for cRows.Next() {
			var k, v string
			if cRows.Scan(&k, &v) == nil {
				switch k {
				case "cfd.show_thankyou_qr":
					res.ShowThankYouQR = parseConfigBool(v, true)
				case "cfd.feedback_url":
					res.FeedbackBaseURL = strings.TrimSpace(v)
				}
			}
		}
		cRows.Close()
	}

	// Smart Upsell recommendations for active transaction screen (prioritizing promo & pictured products)
	res.UpsellProducts = make([]domain.CFDUpsellItem, 0)
	if uRows, err := r.pool.Query(ctx, `
		SELECT p.kode_produk,
		       COALESCE(p.nama_produk, ''),
		       COALESCE(p.harga, 0)::float8,
		       COALESCE(BTRIM(p.image_url), ''),
		       COALESCE((
		           SELECT CASE
		               WHEN pb.benefit_type = 'bogo' THEN 'BOGO'
		               WHEN COALESCE(pb.discount_percentage, 0) > 0 THEN 'DISKON ' || ROUND(pb.discount_percentage)::text || '%'
		               WHEN COALESCE(pb.discount_fixed_amount, 0) > 0 THEN 'HEMAT PROMO'
		               ELSE 'PROMO'
		           END
		           FROM public.t_promotion_products pp
		           INNER JOIN public.t_promotion pr ON pr.promotion_id = pp.promotion_id
		           LEFT JOIN public.t_promotion_benefits pb ON pb.promotion_id = pr.promotion_id
		           WHERE pp.product_id = p.kode_produk
		             AND COALESCE(pr.is_active, false) = true
		             AND COALESCE(pr.is_deleted, false) = false
		             AND (pr.start_date IS NULL OR pr.start_date::date <= CURRENT_DATE)
		             AND (pr.end_date IS NULL OR pr.end_date::date >= CURRENT_DATE)
		           ORDER BY pr.promotion_id DESC
		           LIMIT 1
		       ), '') AS promo_badge
		FROM public.t_produk p
		WHERE COALESCE(BTRIM(p.status_aktif), 'N') = 'Y'
		  AND COALESCE(p.harga, 0) > 0
		ORDER BY
		  CASE WHEN EXISTS (
		      SELECT 1
		      FROM public.t_promotion_products pp
		      INNER JOIN public.t_promotion pr ON pr.promotion_id = pp.promotion_id
		      WHERE pp.product_id = p.kode_produk
		        AND COALESCE(pr.is_active, false) = true
		        AND COALESCE(pr.is_deleted, false) = false
		  ) THEN 0 ELSE 1 END,
		  CASE WHEN COALESCE(BTRIM(p.image_url), '') <> '' THEN 0 ELSE 1 END,
		  COALESCE(p.diskon, 0) DESC,
		  p.kode_produk ASC
		LIMIT 6
	`); err == nil {
		for uRows.Next() {
			var u domain.CFDUpsellItem
			if uRows.Scan(&u.KodeProduk, &u.NamaProduk, &u.Harga, &u.ImageURL, &u.PromoBadge) == nil {
				res.UpsellProducts = append(res.UpsellProducts, u)
			}
		}
		uRows.Close()
	}

	// Resolve Active Visual Template (Preview override -> Active Date/Yearly Schedule -> Default Template)
	activeTpl, schedName := r.resolveActiveCFDTemplate(ctx, previewTemplateID)
	res.ActiveTemplate = activeTpl
	res.ActiveScheduleName = schedName
	if !activeOnly {
		res.Templates, _ = r.ListCFDTemplates(ctx)
		res.Schedules, _ = r.ListCFDTemplateSchedules(ctx)
	}

	return res, nil
}

const cfdTemplateSelectCols = `
	t.id, COALESCE(t.template_code, ''), COALESCE(t.template_name, ''), COALESCE(t.category, 'CUSTOM'),
	COALESCE(t.layout_mode, 'split_right'),
	COALESCE(t.bg_from, '#020617'), COALESCE(t.bg_via, '#0f172a'), COALESCE(t.bg_to, '#020617'),
	COALESCE(t.accent_color, '#6366f1'), COALESCE(t.ornament, 'none'),
	COALESCE(t.greeting_badge, 'Siap Melayani Anda'), COALESCE(t.headline, 'Selamat Datang di {store}'),
	COALESCE(t.subheadline, ''), COALESCE(t.ticker_override, ''),
	COALESCE(t.show_clock, true), COALESCE(t.show_promos, true), COALESCE(t.show_broadcast, true),
	COALESCE(t.show_payment_badges, true), COALESCE(t.show_ticker, true),
	COALESCE(t.is_default, false), COALESCE(t.is_active, true)
`

func scanCFDTemplate(scanner interface{ Scan(dest ...any) error }) (domain.CFDTemplateRow, error) {
	var t domain.CFDTemplateRow
	err := scanner.Scan(
		&t.ID, &t.TemplateCode, &t.TemplateName, &t.Category,
		&t.LayoutMode,
		&t.BgFrom, &t.BgVia, &t.BgTo,
		&t.AccentColor, &t.Ornament,
		&t.GreetingBadge, &t.Headline,
		&t.Subheadline, &t.TickerOverride,
		&t.ShowClock, &t.ShowPromos, &t.ShowBroadcast,
		&t.ShowPaymentBadges, &t.ShowTicker,
		&t.IsDefault, &t.IsActive,
	)
	return t, err
}

func (r *BackofficeRepository) resolveActiveCFDTemplate(ctx context.Context, previewTemplateID int64) (*domain.CFDTemplateRow, string) {
	if previewTemplateID > 0 {
		row := r.pool.QueryRow(ctx, `SELECT `+cfdTemplateSelectCols+` FROM public.t_cfd_template t WHERE t.id = $1 LIMIT 1`, previewTemplateID)
		if t, err := scanCFDTemplate(row); err == nil {
			return &t, "Preview Template"
		}
	}

	// 1. Check active scheduled templates for today (supports both exact date range and yearly repeating holidays e.g. 10 November)
	var schedName string
	var t domain.CFDTemplateRow
	err := r.pool.QueryRow(ctx, `
		SELECT `+cfdTemplateSelectCols+`, COALESCE(s.schedule_name, '')
		FROM public.t_cfd_template_schedule s
		INNER JOIN public.t_cfd_template t ON t.id = s.template_id
		WHERE COALESCE(s.is_active, false) = true
		  AND COALESCE(t.is_active, false) = true
		  AND (
		      (COALESCE(s.repeat_yearly, false) = false AND CURRENT_DATE BETWEEN s.start_date AND s.end_date)
		      OR (
		          COALESCE(s.repeat_yearly, false) = true
		          AND (
		              CASE
		                  WHEN TO_CHAR(s.start_date, 'MM-DD') <= TO_CHAR(s.end_date, 'MM-DD')
		                      THEN TO_CHAR(CURRENT_DATE, 'MM-DD') BETWEEN TO_CHAR(s.start_date, 'MM-DD') AND TO_CHAR(s.end_date, 'MM-DD')
		                  ELSE (
		                      TO_CHAR(CURRENT_DATE, 'MM-DD') >= TO_CHAR(s.start_date, 'MM-DD')
		                      OR TO_CHAR(CURRENT_DATE, 'MM-DD') <= TO_CHAR(s.end_date, 'MM-DD')
		                  )
		              END
		          )
		      )
		  )
		  AND (
		      s.start_time IS NULL OR s.end_time IS NULL
		      OR (CASE WHEN s.start_time <= s.end_time
		               THEN LOCALTIME BETWEEN s.start_time AND s.end_time
		               ELSE (LOCALTIME >= s.start_time OR LOCALTIME <= s.end_time)
		          END)
		  )
		ORDER BY s.priority DESC, (s.end_date - s.start_date) ASC, s.id DESC
		LIMIT 1
	`).Scan(
		&t.ID, &t.TemplateCode, &t.TemplateName, &t.Category,
		&t.LayoutMode,
		&t.BgFrom, &t.BgVia, &t.BgTo,
		&t.AccentColor, &t.Ornament,
		&t.GreetingBadge, &t.Headline,
		&t.Subheadline, &t.TickerOverride,
		&t.ShowClock, &t.ShowPromos, &t.ShowBroadcast,
		&t.ShowPaymentBadges, &t.ShowTicker,
		&t.IsDefault, &t.IsActive, &schedName,
	)
	if err == nil {
		return &t, schedName
	}

	// 2. Fallback to default template
	row := r.pool.QueryRow(ctx, `
		SELECT `+cfdTemplateSelectCols+`
		FROM public.t_cfd_template t
		WHERE COALESCE(t.is_active, true) = true
		ORDER BY COALESCE(t.is_default, false) DESC, t.id ASC
		LIMIT 1
	`)
	if defTpl, err := scanCFDTemplate(row); err == nil {
		return &defTpl, ""
	}
	return nil, ""
}

func (r *BackofficeRepository) ListCFDTemplates(ctx context.Context) ([]domain.CFDTemplateRow, error) {
	out := make([]domain.CFDTemplateRow, 0)
	rows, err := r.pool.Query(ctx, `
		SELECT `+cfdTemplateSelectCols+`
		FROM public.t_cfd_template t
		ORDER BY COALESCE(t.is_default, false) DESC, t.id ASC
	`)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if t, err := scanCFDTemplate(rows); err == nil {
			out = append(out, t)
		}
	}
	return out, rows.Err()
}

func slugifyTemplateCode(name string) string {
	lower := strings.ToLower(strings.TrimSpace(name))
	var b strings.Builder
	prevDash := false
	for _, r := range lower {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			prevDash = false
		} else if !prevDash && b.Len() > 0 {
			b.WriteByte('-')
			prevDash = true
		}
	}
	s := strings.Trim(b.String(), "-")
	if s == "" {
		s = "custom-template"
	}
	return clampUTF8(s, 48)
}

func (r *BackofficeRepository) UpsertCFDTemplate(ctx context.Context, in domain.CFDTemplateRow) (*domain.CFDTemplateRow, error) {
	in.TemplateName = clampUTF8(in.TemplateName, 120)
	if in.TemplateName == "" {
		return nil, fmt.Errorf("nama template wajib diisi")
	}
	if strings.TrimSpace(in.Category) == "" {
		in.Category = "CUSTOM"
	}
	in.Category = clampUTF8(strings.ToUpper(in.Category), 40)
	switch in.LayoutMode {
	case "split_right", "split_left", "cinema_full", "spotlight_center":
	default:
		in.LayoutMode = "split_right"
	}
	if strings.TrimSpace(in.BgFrom) == "" {
		in.BgFrom = "#020617"
	}
	if strings.TrimSpace(in.BgVia) == "" {
		in.BgVia = "#0f172a"
	}
	if strings.TrimSpace(in.BgTo) == "" {
		in.BgTo = "#020617"
	}
	if strings.TrimSpace(in.AccentColor) == "" {
		in.AccentColor = "#6366f1"
	}
	if strings.TrimSpace(in.Ornament) == "" {
		in.Ornament = "none"
	}
	in.GreetingBadge = clampUTF8(in.GreetingBadge, 120)
	in.Headline = clampUTF8(in.Headline, 160)
	in.Subheadline = strings.TrimSpace(in.Subheadline)
	in.TickerOverride = strings.TrimSpace(in.TickerOverride)

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.IsDefault {
			if _, err := tx.Exec(ctx, `UPDATE public.t_cfd_template SET is_default = false WHERE is_default = true`); err != nil {
				return err
			}
		}
		if in.ID > 0 {
			_, err := tx.Exec(ctx, `
				UPDATE public.t_cfd_template
				SET template_name = $2, category = $3, layout_mode = $4,
				    bg_from = $5, bg_via = $6, bg_to = $7, accent_color = $8, ornament = $9,
				    greeting_badge = $10, headline = $11, subheadline = $12, ticker_override = $13,
				    show_clock = $14, show_promos = $15, show_broadcast = $16,
				    show_payment_badges = $17, show_ticker = $18,
				    is_default = $19, is_active = $20, updated_at = NOW()
				WHERE id = $1
			`, in.ID, in.TemplateName, in.Category, in.LayoutMode,
				in.BgFrom, in.BgVia, in.BgTo, in.AccentColor, in.Ornament,
				in.GreetingBadge, in.Headline, in.Subheadline, in.TickerOverride,
				in.ShowClock, in.ShowPromos, in.ShowBroadcast,
				in.ShowPaymentBadges, in.ShowTicker,
				in.IsDefault, in.IsActive)
			return err
		}

		if strings.TrimSpace(in.TemplateCode) == "" {
			in.TemplateCode = fmt.Sprintf("%s-%d", slugifyTemplateCode(in.TemplateName), time.Now().Unix()%100000)
		} else {
			in.TemplateCode = clampUTF8(strings.TrimSpace(in.TemplateCode), 64)
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_cfd_template (
				template_code, template_name, category, layout_mode,
				bg_from, bg_via, bg_to, accent_color, ornament,
				greeting_badge, headline, subheadline, ticker_override,
				show_clock, show_promos, show_broadcast, show_payment_badges, show_ticker,
				is_default, is_active, created_at, updated_at
			) VALUES (
				$1, $2, $3, $4,
				$5, $6, $7, $8, $9,
				$10, $11, $12, $13,
				$14, $15, $16, $17, $18,
				$19, $20, NOW(), NOW()
			)
			RETURNING id
		`, in.TemplateCode, in.TemplateName, in.Category, in.LayoutMode,
			in.BgFrom, in.BgVia, in.BgTo, in.AccentColor, in.Ornament,
			in.GreetingBadge, in.Headline, in.Subheadline, in.TickerOverride,
			in.ShowClock, in.ShowPromos, in.ShowBroadcast, in.ShowPaymentBadges, in.ShowTicker,
			in.IsDefault, in.IsActive).Scan(&in.ID)
	})
	return &in, err
}

func (r *BackofficeRepository) SetDefaultCFDTemplate(ctx context.Context, id int64) error {
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE public.t_cfd_template SET is_default = false`); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_cfd_template SET is_default = true, is_active = true, updated_at = NOW() WHERE id = $1`, id)
		return err
	})
}

func (r *BackofficeRepository) DeleteCFDTemplate(ctx context.Context, id int64) error {
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var total int
		_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_cfd_template`).Scan(&total)
		if total <= 1 {
			return fmt.Errorf("minimal harus tersisa 1 template CFD aktif")
		}
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_cfd_template WHERE id = $1`, id); err != nil {
			return err
		}
		// Ensure one default always remains
		var hasDefault bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_cfd_template WHERE is_default = true)`).Scan(&hasDefault)
		if !hasDefault {
			_, _ = tx.Exec(ctx, `UPDATE public.t_cfd_template SET is_default = true WHERE id = (SELECT id FROM public.t_cfd_template ORDER BY id ASC LIMIT 1)`)
		}
		return nil
	})
}

func (r *BackofficeRepository) ListCFDTemplateSchedules(ctx context.Context) ([]domain.CFDTemplateScheduleRow, error) {
	out := make([]domain.CFDTemplateScheduleRow, 0)
	rows, err := r.pool.Query(ctx, `
		SELECT s.id, s.template_id, COALESCE(t.template_name, ''), COALESCE(t.template_code, ''),
		       COALESCE(t.layout_mode, 'split_right'), COALESCE(t.accent_color, '#6366f1'),
		       COALESCE(s.schedule_name, ''),
		       TO_CHAR(s.start_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.end_date, 'YYYY-MM-DD'),
		       COALESCE(TO_CHAR(s.start_time, 'HH24:MI'), ''),
		       COALESCE(TO_CHAR(s.end_time, 'HH24:MI'), ''),
		       COALESCE(s.repeat_yearly, false),
		       COALESCE(s.priority, 10),
		       COALESCE(s.is_active, true)
		FROM public.t_cfd_template_schedule s
		INNER JOIN public.t_cfd_template t ON t.id = s.template_id
		ORDER BY s.is_active DESC, s.priority DESC, TO_CHAR(s.start_date, 'MM-DD') ASC, s.id ASC
	`)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var s domain.CFDTemplateScheduleRow
		if rows.Scan(
			&s.ID, &s.TemplateID, &s.TemplateName, &s.TemplateCode,
			&s.LayoutMode, &s.AccentColor,
			&s.ScheduleName, &s.StartDate, &s.EndDate, &s.StartTime, &s.EndTime,
			&s.RepeatYearly, &s.Priority, &s.IsActive,
		) == nil {
			out = append(out, s)
		}
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertCFDTemplateSchedule(ctx context.Context, in domain.CFDTemplateScheduleRow) (*domain.CFDTemplateScheduleRow, error) {
	in.ScheduleName = clampUTF8(in.ScheduleName, 140)
	in.StartDate = strings.TrimSpace(in.StartDate)
	in.EndDate = strings.TrimSpace(in.EndDate)
	in.StartTime = strings.TrimSpace(in.StartTime)
	in.EndTime = strings.TrimSpace(in.EndTime)
	if in.EndDate == "" {
		in.EndDate = in.StartDate
	}
	if in.Priority <= 0 {
		in.Priority = 10
	}
	if in.ID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_cfd_template_schedule
			SET template_id = $2, schedule_name = $3,
			    start_date = $4::date, end_date = $5::date,
			    start_time = NULLIF($6, '')::time, end_time = NULLIF($7, '')::time,
			    repeat_yearly = $8, priority = $9, is_active = $10, updated_at = NOW()
			WHERE id = $1
		`, in.ID, in.TemplateID, in.ScheduleName, in.StartDate, in.EndDate, in.StartTime, in.EndTime, in.RepeatYearly, in.Priority, in.IsActive)
		return &in, err
	}
	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_cfd_template_schedule (
			template_id, schedule_name, start_date, end_date, start_time, end_time,
			repeat_yearly, priority, is_active, created_at, updated_at
		) VALUES (
			$1, $2, $3::date, $4::date, NULLIF($5, '')::time, NULLIF($6, '')::time,
			$7, $8, $9, NOW(), NOW()
		)
		RETURNING id
	`, in.TemplateID, in.ScheduleName, in.StartDate, in.EndDate, in.StartTime, in.EndTime, in.RepeatYearly, in.Priority, in.IsActive).Scan(&in.ID)
	return &in, err
}

func (r *BackofficeRepository) DeleteCFDTemplateSchedule(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM public.t_cfd_template_schedule WHERE id = $1`, id)
	return err
}

func clampUTF8(s string, maxRunes int) string {
	s = strings.TrimSpace(s)
	if maxRunes <= 0 {
		return ""
	}
	runes := []rune(s)
	if len(runes) <= maxRunes {
		return s
	}
	return string(runes[:maxRunes])
}

func (r *BackofficeRepository) UpsertCFDAd(ctx context.Context, in domain.CFDAdRow) (*domain.CFDAdRow, error) {
	in.SlotName = clampUTF8(in.SlotName, 255)
	if in.SlotName == "" {
		in.SlotName = "Banner Promo CFD"
	}
	in.MediaURL = strings.TrimSpace(in.MediaURL)
	if in.MediaURL == "" {
		in.MediaURL = "/default-product.svg"
	}
	in.TargetLevel = clampUTF8(in.TargetLevel, 20)
	if in.TargetLevel == "" {
		in.TargetLevel = "ALL"
	}
	in.TargetID = clampUTF8(in.TargetID, 100)
	if in.TargetID == "" {
		in.TargetID = "GLOBAL"
	}
	in.FileName = clampUTF8(in.FileName, 255)
	in.StartDate = strings.TrimSpace(in.StartDate)
	in.EndDate = strings.TrimSpace(in.EndDate)
	in.StartTime = strings.TrimSpace(in.StartTime)
	in.EndTime = strings.TrimSpace(in.EndTime)
	if in.ID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_cfd_ads
			SET slot_name = $2, target_level = $3, target_id = $4, media_url = $5,
			    is_active = $6, show_idle = $7, show_side = $8, file_name = NULLIF($9, ''),
			    sort_order = CASE WHEN $10 > 0 THEN $10 ELSE sort_order END,
			    start_date = NULLIF($11, '')::date,
			    end_date = NULLIF($12, '')::date,
			    start_time = NULLIF($13, '')::time,
			    end_time = NULLIF($14, '')::time
			WHERE id = $1
		`, in.ID, in.SlotName, in.TargetLevel, in.TargetID, in.MediaURL, in.IsActive, in.ShowIdle, in.ShowSide, in.FileName,
			in.SortOrder, in.StartDate, in.EndDate, in.StartTime, in.EndTime)
		return &in, err
	}
	var nextID int64
	var nextOrder int
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) + 1, COALESCE(MAX(sort_order), 0) + 1 FROM public.t_cfd_ads`).Scan(&nextID, &nextOrder)
	if in.SortOrder <= 0 {
		in.SortOrder = nextOrder
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO public.t_cfd_ads (
			id, tenant_id, slot_name, target_level, target_id, media_url,
			is_active, show_idle, show_side, file_name,
			sort_order, start_date, end_date, start_time, end_time, created_at
		)
		VALUES (
			$1, 1, $2, $3, $4, $5,
			$6, $7, $8, NULLIF($9, ''),
			$10, NULLIF($11, '')::date, NULLIF($12, '')::date, NULLIF($13, '')::time, NULLIF($14, '')::time, NOW()
		)
	`, nextID, in.SlotName, in.TargetLevel, in.TargetID, in.MediaURL,
		in.IsActive, in.ShowIdle, in.ShowSide, in.FileName,
		in.SortOrder, in.StartDate, in.EndDate, in.StartTime, in.EndTime)
	in.ID = nextID
	return &in, err
}

func (r *BackofficeRepository) ReorderCFDAds(ctx context.Context, orderedIDs []int64) error {
	if len(orderedIDs) == 0 {
		return nil
	}
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		for idx, id := range orderedIDs {
			if id <= 0 {
				continue
			}
			if _, err := tx.Exec(ctx, `UPDATE public.t_cfd_ads SET sort_order = $2 WHERE id = $1`, id, idx+1); err != nil {
				return err
			}
		}
		return nil
	})
}

func (r *BackofficeRepository) SaveCFDPrefs(ctx context.Context, in domain.CFDPrefsRequest) error {
	interval := in.IdleIntervalSec
	if interval < 2 {
		interval = 2
	}
	if interval > 60 {
		interval = 60
	}
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		entries := [][4]string{
			{"global.cfd_idle_interval_sec", strconv.Itoa(interval), "Interval rotasi slide banner CFD (detik)", "global"},
			{"cfd.show_thankyou_qr", strconv.FormatBool(in.ShowThankYouQR), "Tampilkan QR Struk Digital & Rating pada layar Terima Kasih CFD", "cfd"},
			{"cfd.feedback_url", strings.TrimSpace(in.FeedbackBaseURL), "URL kustom survei/rating pelanggan CFD (kosong = bawaan)", "cfd"},
		}
		for _, e := range entries {
			if err := upsertAppConfigTx(ctx, tx, e[0], e[1], e[2], e[3]); err != nil {
				return err
			}
		}
		return nil
	})
}

func (r *BackofficeRepository) SubmitCFDFeedback(ctx context.Context, in domain.CFDFeedbackRow) (*domain.CFDFeedbackRow, error) {
	if in.Rating < 1 || in.Rating > 5 {
		return nil, fmt.Errorf("rating harus antara 1 sampai 5")
	}
	kode := clampUTF8(in.KodePenjualan, 64)
	term := clampUTF8(in.TerminalID, 64)
	comment := clampUTF8(in.Comment, 600)
	var out domain.CFDFeedbackRow
	out.KodePenjualan = kode
	out.TerminalID = term
	out.Rating = in.Rating
	out.Comment = comment

	if kode != "" {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_cfd_feedback (kode_penjualan, terminal_id, rating, comment, created_at)
			VALUES ($1, NULLIF($2, ''), $3, NULLIF($4, ''), NOW())
			ON CONFLICT (kode_penjualan) WHERE kode_penjualan IS NOT NULL AND kode_penjualan <> ''
			DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, created_at = NOW()
			RETURNING id, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
		`, kode, term, in.Rating, comment).Scan(&out.ID, &out.CreatedAt)
		return &out, err
	}
	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_cfd_feedback (terminal_id, rating, comment, created_at)
		VALUES (NULLIF($1, ''), $2, NULLIF($3, ''), NOW())
		RETURNING id, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
	`, term, in.Rating, comment).Scan(&out.ID, &out.CreatedAt)
	return &out, err
}

func (r *BackofficeRepository) ListCFDFeedback(ctx context.Context, limit int) (*domain.CFDFeedbackSummary, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	summary := &domain.CFDFeedbackSummary{
		Items: make([]domain.CFDFeedbackRow, 0),
	}
	_ = r.pool.QueryRow(ctx, `
		SELECT COALESCE(ROUND(AVG(rating)::numeric, 2), 0)::float8, COUNT(*)
		FROM public.t_cfd_feedback
	`).Scan(&summary.AverageRating, &summary.TotalCount)

	rows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(kode_penjualan, ''), COALESCE(terminal_id, ''), rating, COALESCE(comment, ''),
		       TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
		FROM public.t_cfd_feedback
		ORDER BY created_at DESC, id DESC
		LIMIT $1
	`, limit)
	if err != nil {
		return summary, nil
	}
	defer rows.Close()
	for rows.Next() {
		var row domain.CFDFeedbackRow
		if rows.Scan(&row.ID, &row.KodePenjualan, &row.TerminalID, &row.Rating, &row.Comment, &row.CreatedAt) == nil {
			summary.Items = append(summary.Items, row)
		}
	}
	return summary, nil
}

func (r *BackofficeRepository) GetPublicReceipt(ctx context.Context, kodePenjualan string) (*domain.PublicReceiptPayload, error) {
	kode := strings.TrimSpace(kodePenjualan)
	if kode == "" {
		return nil, domain.ErrNotFound
	}
	sale, err := r.salesRepo.GetSaleByCode(ctx, kode)
	if err != nil {
		return nil, err
	}

	cfg, _ := r.GetPOSSettings(ctx)
	storeName := "SYAAMIL STORE"
	storeAddr := ""
	footer := "Terima kasih telah berbelanja!"
	if cfg != nil {
		if strings.TrimSpace(cfg.StoreDisplayName) != "" {
			storeName = cfg.StoreDisplayName
		}
		storeAddr = cfg.StoreAddress
		if strings.TrimSpace(cfg.ReceiptFooter) != "" {
			footer = cfg.ReceiptFooter
		}
	}
	var hwShop, hwAddr, hwLogo, hwFooter string
	if err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(shop_name_header, ''), COALESCE(shop_address_header, ''), COALESCE(logo_url, ''), COALESCE(receipt_footer, '')
		FROM public.t_terminal_setting
		WHERE COALESCE(logo_url, '') <> '' OR COALESCE(shop_name_header, '') <> ''
		ORDER BY updated_at DESC NULLS LAST, setting_id DESC
		LIMIT 1
	`).Scan(&hwShop, &hwAddr, &hwLogo, &hwFooter); err == nil {
		if strings.TrimSpace(hwShop) != "" {
			storeName = hwShop
		}
		if strings.TrimSpace(hwAddr) != "" {
			storeAddr = hwAddr
		}
		if strings.TrimSpace(hwFooter) != "" {
			footer = hwFooter
		}
	}

	items := make([]domain.PublicReceiptItem, 0, len(sale.Items))
	for _, d := range sale.Items {
		name := d.NamaProduk
		if strings.TrimSpace(name) == "" {
			name = d.KodeProduk
		}
		items = append(items, domain.PublicReceiptItem{
			KodeProduk:   d.KodeProduk,
			NamaProduk:   name,
			Qty:          d.Jumlah,
			Harga:        d.Harga,
			DiskonPersen: d.DiskonPersen,
			Total:        d.Total,
		})
	}

	out := &domain.PublicReceiptPayload{
		KodePenjualan: sale.Master.KodePenjualan,
		Tanggal:       sale.Master.Waktu.Format("02 Jan 2006 15:04"),
		StoreName:     storeName,
		StoreAddress:  storeAddr,
		LogoURL:       hwLogo,
		ReceiptFooter: footer,
		Subtotal:      sale.Master.Total,
		Diskon:        sale.Master.Diskon,
		GrandTotal:    sale.Master.GrandTotal,
		Uang:          sale.Master.Uang,
		Kembalian:     sale.Master.Kembalian,
		Items:         items,
	}

	var fb domain.CFDFeedbackRow
	if err := r.pool.QueryRow(ctx, `
		SELECT id, COALESCE(kode_penjualan, ''), COALESCE(terminal_id, ''), rating, COALESCE(comment, ''),
		       TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
		FROM public.t_cfd_feedback
		WHERE kode_penjualan = $1
		LIMIT 1
	`, kode).Scan(&fb.ID, &fb.KodePenjualan, &fb.TerminalID, &fb.Rating, &fb.Comment, &fb.CreatedAt); err == nil {
		out.ExistingFeedback = &fb
	}

	return out, nil
}

func (r *BackofficeRepository) UpsertCFDTicker(ctx context.Context, in domain.CFDTickerRow) (*domain.CFDTickerRow, error) {
	in.TargetLevel = clampUTF8(in.TargetLevel, 20)
	if in.TargetLevel == "" {
		in.TargetLevel = "ALL"
	}
	in.TargetID = clampUTF8(in.TargetID, 100)
	if in.TargetID == "" {
		in.TargetID = "GLOBAL"
	}
	if in.ID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_cfd_ticker
			SET message = $2, target_level = $3, target_id = $4, is_active = $5
			WHERE id = $1
		`, in.ID, strings.TrimSpace(in.Message), in.TargetLevel, in.TargetID, in.IsActive)
		return &in, err
	}
	var nextID int64
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) + 1 FROM public.t_cfd_ticker`).Scan(&nextID)
	_, err := r.pool.Exec(ctx, `
		INSERT INTO public.t_cfd_ticker (id, message, target_level, target_id, is_active, created_at)
		VALUES ($1, $2, $3, $4, $5, NOW())
	`, nextID, strings.TrimSpace(in.Message), in.TargetLevel, in.TargetID, in.IsActive)
	in.ID = nextID
	return &in, err
}

func (r *BackofficeRepository) UpsertBroadcastMsg(ctx context.Context, in domain.BroadcastMsgRow) (*domain.BroadcastMsgRow, error) {
	in.TargetLevel = clampUTF8(in.TargetLevel, 20)
	if in.TargetLevel == "" {
		in.TargetLevel = "ALL"
	}
	in.TargetID = clampUTF8(in.TargetID, 100)
	if in.TargetID == "" {
		in.TargetID = "GLOBAL"
	}
	if in.ID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_broadcast_msg
			SET message_text = $2, target_level = $3, target_id = $4, is_active = $5
			WHERE id = $1
		`, in.ID, strings.TrimSpace(in.MessageText), in.TargetLevel, in.TargetID, in.IsActive)
		return &in, err
	}
	var nextID int64
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) + 1 FROM public.t_broadcast_msg`).Scan(&nextID)
	_, err := r.pool.Exec(ctx, `
		INSERT INTO public.t_broadcast_msg (id, tenant_id, target_level, target_id, message_text, start_time, is_active)
		VALUES ($1, 1, $2, $3, $4, NOW(), $5)
	`, nextID, in.TargetLevel, in.TargetID, strings.TrimSpace(in.MessageText), in.IsActive)
	in.ID = nextID
	return &in, err
}

func (r *BackofficeRepository) DeleteCFDAd(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM public.t_cfd_ads WHERE id = $1`, id)
	return err
}

func (r *BackofficeRepository) DeleteCFDTicker(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM public.t_cfd_ticker WHERE id = $1`, id)
	return err
}

func (r *BackofficeRepository) DeleteBroadcastMsg(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM public.t_broadcast_msg WHERE id = $1`, id)
	return err
}

// --- 5. ENTERPRISE AUDIT TRAIL (t_audit_log) ---

func (r *BackofficeRepository) RecordAuditLog(ctx context.Context, userID, actionType, tableName, recordID string, oldVal, newVal any, ipAddr, notes string) {
	oldJSON, _ := json.Marshal(oldVal)
	newJSON, _ := json.Marshal(newVal)
	_, _ = r.pool.Exec(ctx, `
		INSERT INTO public.t_audit_log (user_id, action_type, table_name, record_id, action_timestamp, old_value, new_value, ip_address, device_info, notes)
		VALUES ($1, $2, $3, $4, NOW(), $5, $6, NULLIF($7, ''), 'SYSPro Web POS', NULLIF($8, ''))
	`, truncateString(userID, 50), truncateString(actionType, 30), truncateString(tableName, 50),
		truncateString(recordID, 60), string(oldJSON), string(newJSON), truncateString(ipAddr, 45), truncateString(notes, 200))
}

func (r *BackofficeRepository) ListAuditLogs(ctx context.Context, tableFilter, actionFilter string, limit int) ([]domain.AuditLogRow, error) {
	if limit <= 0 || limit > 300 {
		limit = 150
	}
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(log_id, 0), COALESCE(user_id, ''), COALESCE(action_type, ''),
		       COALESCE(table_name, ''), COALESCE(record_id, ''),
		       COALESCE(TO_CHAR(action_timestamp, 'YYYY-MM-DD HH24:MI:SS'), ''),
		       COALESCE(old_value, ''), COALESCE(new_value, ''),
		       COALESCE(ip_address, ''), COALESCE(device_info, ''), COALESCE(notes, '')
		FROM public.t_audit_log
		WHERE ($1 = '' OR LOWER(COALESCE(table_name, '')) = LOWER($1))
		  AND ($2 = '' OR LOWER(COALESCE(action_type, '')) = LOWER($2))
		ORDER BY action_timestamp DESC, log_id DESC
		LIMIT $3
	`, strings.TrimSpace(tableFilter), strings.TrimSpace(actionFilter), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.AuditLogRow, 0)
	for rows.Next() {
		var row domain.AuditLogRow
		if err := rows.Scan(
			&row.LogID, &row.UserID, &row.ActionType, &row.TableName, &row.RecordID,
			&row.ActionTimestamp, &row.OldValue, &row.NewValue,
			&row.IPAddress, &row.DeviceInfo, &row.Notes,
		); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// ListCashierShiftHistory returns today's sales for the current cashier/pameran for quick F4 Shift History in POS.
func (r *BackofficeRepository) ListCashierShiftHistory(ctx context.Context, userName string, kodePameran string) ([]domain.PenjualanPameranRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			m.penjualan_id,
			m.kode_penjualan,
			COALESCE(m.tanggal, m.waktu::date, CURRENT_DATE),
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
		WHERE COALESCE(m.tanggal, m.waktu::date) = CURRENT_DATE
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

// --- 6. POS, STORE & GLOBAL SETTINGS (t_app_config) ---

func parseConfigBool(raw string, def bool) bool {
	trimmed := strings.ToLower(strings.TrimSpace(raw))
	if trimmed == "" {
		return def
	}
	return trimmed != "false" && trimmed != "0" && trimmed != "no"
}

func defaultPOSSettings() domain.POSSettings {
	return domain.POSSettings{
		AllowNegativeStock:    true,
		RequireShiftOpen:      false,
		AutoPrintReceipt:      true,
		AutoKickDrawer:        true,
		AllowManualDiscount:   true,
		MaxCashierDiscountPct: 100,
		StoreDisplayName:      "Syaamil Store",
		StoreAddress:          "",
		StorePhone:            "",
		ReceiptHeader:         "",
		ReceiptFooter:         "Terima kasih telah berbelanja!",
		DefaultTaxPPNPct:      0,
		TaxInclusive:          true,
		EnableLoyaltyPoints:   true,
		CFDIdleIntervalSec:    6,
	}
}

func (r *BackofficeRepository) GetPOSSettings(ctx context.Context) (*domain.POSSettings, error) {
	out := defaultPOSSettings()
	rows, err := r.pool.Query(ctx, `
		SELECT config_key, COALESCE(config_value, '')
		FROM public.t_app_config
		WHERE COALESCE(is_active, true) = true
	`)
	if err != nil {
		return &out, nil
	}
	defer rows.Close()

	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			continue
		}
		switch k {
		case "pos.allow_negative_stock":
			out.AllowNegativeStock = parseConfigBool(v, true)
		case "pos.require_shift_open":
			out.RequireShiftOpen = parseConfigBool(v, false)
		case "pos.auto_print_receipt":
			out.AutoPrintReceipt = parseConfigBool(v, true)
		case "pos.auto_kick_drawer":
			out.AutoKickDrawer = parseConfigBool(v, true)
		case "pos.allow_manual_discount":
			out.AllowManualDiscount = parseConfigBool(v, true)
		case "pos.max_cashier_discount_pct":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 && f <= 100 {
				out.MaxCashierDiscountPct = f
			}
		case "store.display_name":
			if strings.TrimSpace(v) != "" {
				out.StoreDisplayName = v
			}
		case "store.address":
			out.StoreAddress = v
		case "store.phone":
			out.StorePhone = v
		case "store.receipt_header":
			out.ReceiptHeader = v
		case "store.receipt_footer":
			out.ReceiptFooter = v
		case "global.default_tax_ppn_pct":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 && f <= 100 {
				out.DefaultTaxPPNPct = f
			}
		case "global.tax_inclusive":
			out.TaxInclusive = parseConfigBool(v, true)
		case "global.enable_loyalty_points":
			out.EnableLoyaltyPoints = parseConfigBool(v, true)
		case "global.cfd_idle_interval_sec":
			if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= 2 && n <= 60 {
				out.CFDIdleIntervalSec = n
			}
		}
	}
	return &out, nil
}

func (r *BackofficeRepository) SavePOSSettings(ctx context.Context, in domain.POSSettings, actor string) (*domain.POSSettings, error) {
	oldCfg, _ := r.GetPOSSettings(ctx)
	if in.MaxCashierDiscountPct < 0 {
		in.MaxCashierDiscountPct = 0
	} else if in.MaxCashierDiscountPct > 100 {
		in.MaxCashierDiscountPct = 100
	}
	if in.DefaultTaxPPNPct < 0 {
		in.DefaultTaxPPNPct = 0
	} else if in.DefaultTaxPPNPct > 100 {
		in.DefaultTaxPPNPct = 100
	}
	if in.CFDIdleIntervalSec < 2 {
		in.CFDIdleIntervalSec = 6
	}

	type kv struct {
		key, val, desc, cat string
	}
	entries := []kv{
		{"pos.allow_negative_stock", strconv.FormatBool(in.AllowNegativeStock), "Izinkan transaksi kasir saat stok produk 0 atau minus tanpa PIN supervisor", "pos"},
		{"pos.require_shift_open", strconv.FormatBool(in.RequireShiftOpen), "Wajibkan kasir membuka shift sebelum transaksi", "pos"},
		{"pos.auto_print_receipt", strconv.FormatBool(in.AutoPrintReceipt), "Cetak struk otomatis setelah pembayaran berhasil", "pos"},
		{"pos.auto_kick_drawer", strconv.FormatBool(in.AutoKickDrawer), "Buka laci kasir otomatis untuk transaksi tunai", "pos"},
		{"pos.allow_manual_discount", strconv.FormatBool(in.AllowManualDiscount), "Izinkan diskon manual di layar kasir", "pos"},
		{"pos.max_cashier_discount_pct", strconv.FormatFloat(in.MaxCashierDiscountPct, 'f', -1, 64), "Batas maksimum diskon manual kasir (%)", "pos"},
		{"store.display_name", strings.TrimSpace(in.StoreDisplayName), "Nama toko pada header struk & layar", "store"},
		{"store.address", strings.TrimSpace(in.StoreAddress), "Alamat toko pada struk", "store"},
		{"store.phone", strings.TrimSpace(in.StorePhone), "Nomor telepon toko pada struk", "store"},
		{"store.receipt_header", strings.TrimSpace(in.ReceiptHeader), "Catatan header struk", "store"},
		{"store.receipt_footer", strings.TrimSpace(in.ReceiptFooter), "Catatan footer struk", "store"},
		{"global.default_tax_ppn_pct", strconv.FormatFloat(in.DefaultTaxPPNPct, 'f', -1, 64), "Tarif PPN default (%)", "global"},
		{"global.tax_inclusive", strconv.FormatBool(in.TaxInclusive), "Harga produk sudah termasuk pajak (PPN inklusif)", "global"},
		{"global.enable_loyalty_points", strconv.FormatBool(in.EnableLoyaltyPoints), "Aktifkan perolehan & penukaran poin member", "global"},
		{"global.cfd_idle_interval_sec", strconv.Itoa(in.CFDIdleIntervalSec), "Interval rotasi slide banner CFD (detik)", "global"},
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		for _, e := range entries {
			if err := upsertAppConfigTx(ctx, tx, e.key, e.val, e.desc, e.cat); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	r.RecordAuditLog(ctx, actor, "UPDATE", "t_app_config", "pos_global_store_settings", oldCfg, in, "", "Update Pengaturan POS / Toko / Global")
	return &in, nil
}

func upsertAppConfigTx(ctx context.Context, tx pgx.Tx, key, val, desc, cat string) error {
	tag, err := tx.Exec(ctx, `
		UPDATE public.t_app_config
		SET config_value = $2,
		    description = COALESCE(NULLIF($3, ''), description),
		    category = COALESCE(NULLIF($4, ''), category),
		    is_active = true,
		    updated_at = NOW()
		WHERE config_key = $1
	`, key, val, desc, cat)
	if err != nil {
		return err
	}
	if tag.RowsAffected() > 0 {
		return nil
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO public.t_app_config (config_key, config_value, description, category, is_active, updated_at)
		VALUES ($1, $2, $3, $4, true, NOW())
	`, key, val, desc, cat)
	return err
}

// --- 7. MASTER TERMINAL POS (t_terminal) ---

func (r *BackofficeRepository) UpsertTerminal(ctx context.Context, in domain.TerminalUpsertInput, actor string) (*domain.TerminalRow, error) {
	code := strings.ToUpper(strings.TrimSpace(in.TerminalCode))
	name := strings.TrimSpace(in.TerminalName)
	if code == "" || name == "" {
		return nil, fmt.Errorf("kode dan nama terminal wajib diisi")
	}

	var out domain.TerminalRow
	if in.TerminalID > 0 {
		err := r.pool.QueryRow(ctx, `
			UPDATE public.t_terminal
			SET terminal_code = $2,
			    terminal_name = $3,
			    outlet_id = $4,
			    machine_name = NULLIF($5, ''),
			    ip_address = NULLIF($6, ''),
			    mac_address = NULLIF($7, ''),
			    is_active = $8,
			    updated_at = NOW()
			WHERE terminal_id = $1
			RETURNING terminal_id, terminal_code, terminal_name, outlet_id, machine_name, ip_address, COALESCE(is_active, true)
		`, in.TerminalID, code, name, in.OutletID, derefString(in.MachineName), derefString(in.IPAddress), derefString(in.MacAddress), in.IsActive).
			Scan(&out.TerminalID, &out.TerminalCode, &out.TerminalName, &out.OutletID, &out.MachineName, &out.IPAddress, &out.IsActive)
		if err != nil {
			return nil, err
		}
		r.RecordAuditLog(ctx, actor, "UPDATE", "t_terminal", code, nil, out, "", "Update master terminal POS")
		return &out, nil
	}

	var nextID int64
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(terminal_id), 0) + 1 FROM public.t_terminal`).Scan(&nextID)
	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_terminal (terminal_id, terminal_code, terminal_name, outlet_id, machine_name, ip_address, mac_address, is_active, created_at, updated_at)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''), NULLIF($7, ''), $8, NOW(), NOW())
		RETURNING terminal_id, terminal_code, terminal_name, outlet_id, machine_name, ip_address, COALESCE(is_active, true)
	`, nextID, code, name, in.OutletID, derefString(in.MachineName), derefString(in.IPAddress), derefString(in.MacAddress), in.IsActive).
		Scan(&out.TerminalID, &out.TerminalCode, &out.TerminalName, &out.OutletID, &out.MachineName, &out.IPAddress, &out.IsActive)
	if err != nil {
		return nil, err
	}
	r.RecordAuditLog(ctx, actor, "INSERT", "t_terminal", code, nil, out, "", "Tambah master terminal POS")
	return &out, nil
}

func (r *BackofficeRepository) SetTerminalStatus(ctx context.Context, terminalID int64, active bool, actor string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE public.t_terminal SET is_active = $2, updated_at = NOW() WHERE terminal_id = $1
	`, terminalID, active)
	if err == nil {
		r.RecordAuditLog(ctx, actor, "UPDATE", "t_terminal", strconv.FormatInt(terminalID, 10), nil, map[string]any{"is_active": active}, "", "Toggle status terminal POS")
	}
	return err
}

func derefString(s *string) string {
	if s == nil {
		return ""
	}
	return strings.TrimSpace(*s)
}

// --- 8. HARDWARE SETTINGS (t_terminal_setting / frmSettingHardware 4-Tab) ---

func defaultHardwareSetting(terminalName string) domain.TerminalHardwareSetting {
	term := strings.TrimSpace(terminalName)
	if term == "" {
		term = "TERM-01"
	}
	return domain.TerminalHardwareSetting{
		TerminalName:          term,
		DisplayMode:           "Universal Web/HDMI",
		CustomerDisplayPort:   "/display/" + term,
		DisplayPairingCode:    "SEC-1024",
		IsShowDisplay:         true,
		IsShowAds:             true,
		PrinterName:           "Default Thermal Printer",
		ReportPrinterName:     "",
		PaperSize:             "80mm",
		PrintMode:             1,
		PrinterConnectionType: 0,
		IsAutoCut:             true,
		IsAutoPrint:           true,
		RawPrintLineCount:     4,
		FooterMessage:         "Terima kasih telah berbelanja!",
		ShopNameHeader:        "SYAAMIL STORE",
		ShopAddressHeader:     "",
		LogoURL:               "",
		LabelPrinterName:      "",
		LabelProtocol:         "TSPL",
		LabelMediaSensor:      "GAP",
		LabelPresetName:       "33 x 15 mm (2 Kolom - Xprinter)",
		LabelCols:             2,
		LabelWidthMM:          33,
		LabelHeightMM:         15,
		LabelGapColMM:         2,
		LabelGapRowMM:         2,
		LabelBmOffsetMM:       0,
		LabelOffsetXMM:        1.5,
		LabelOffsetYMM:        1.0,
		LabelDPI:              203,
		LabelDarkness:         8,
		LabelSpeed:            4,
		LabelBarcodeHeight:    44,
		LabelShowName:         true,
		LabelShowPrice:        true,
		CashDrawerPort:        "Printer Driven",
		IsAutoOpenDrawer:      true,
	}
}

const hardwareSelectCols = `
	setting_id,
	COALESCE(terminal_name, ''),
	COALESCE(display_mode, 'Universal Web/HDMI'),
	COALESCE(customer_display_port, ''),
	COALESCE(display_pairing_code, ''),
	COALESCE(is_show_display, true),
	COALESCE(is_show_ads, true),
	COALESCE(printer_name, ''),
	COALESCE(report_printer_name, ''),
	COALESCE(paper_size, '80mm'),
	COALESCE(print_mode, 1),
	COALESCE(printer_connection_type, 0),
	COALESCE(is_auto_cut, true),
	COALESCE(is_auto_print, true),
	COALESCE(raw_print_line_count, 4),
	COALESCE(footer_message, ''),
	COALESCE(shop_name_header, ''),
	COALESCE(shop_address_header, ''),
	COALESCE(logo_url, ''),
	COALESCE(label_printer_name, ''),
	COALESCE(label_protocol, 'TSPL'),
	COALESCE(label_media_sensor, 'GAP'),
	COALESCE(label_preset_name, '33 x 15 mm (2 Kolom - Xprinter)'),
	COALESCE(label_cols, 2),
	COALESCE(label_width_mm, 33)::float8,
	COALESCE(label_height_mm, 15)::float8,
	COALESCE(label_gap_col_mm, 2)::float8,
	COALESCE(label_gap_row_mm, 2)::float8,
	COALESCE(label_bm_offset_mm, 0)::float8,
	COALESCE(label_offset_x_mm, 1.5)::float8,
	COALESCE(label_offset_y_mm, 1.0)::float8,
	COALESCE(label_dpi, 203),
	COALESCE(label_darkness, 8),
	COALESCE(label_speed, 4),
	COALESCE(label_barcode_height, 44),
	COALESCE(label_show_name, true),
	COALESCE(label_show_price, true),
	COALESCE(cash_drawer_port, 'Printer Driven'),
	COALESCE(is_auto_open_drawer, true),
	COALESCE(TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI:SS'), ''),
	COALESCE(updated_by, '')
`

func scanHardwareRow(scan func(dest ...any) error, h *domain.TerminalHardwareSetting) error {
	return scan(
		&h.SettingID, &h.TerminalName,
		&h.DisplayMode, &h.CustomerDisplayPort, &h.DisplayPairingCode, &h.IsShowDisplay, &h.IsShowAds,
		&h.PrinterName, &h.ReportPrinterName, &h.PaperSize, &h.PrintMode, &h.PrinterConnectionType,
		&h.IsAutoCut, &h.IsAutoPrint, &h.RawPrintLineCount, &h.FooterMessage,
		&h.ShopNameHeader, &h.ShopAddressHeader, &h.LogoURL,
		&h.LabelPrinterName, &h.LabelProtocol, &h.LabelMediaSensor, &h.LabelPresetName,
		&h.LabelCols, &h.LabelWidthMM, &h.LabelHeightMM, &h.LabelGapColMM, &h.LabelGapRowMM,
		&h.LabelBmOffsetMM, &h.LabelOffsetXMM, &h.LabelOffsetYMM, &h.LabelDPI,
		&h.LabelDarkness, &h.LabelSpeed, &h.LabelBarcodeHeight, &h.LabelShowName, &h.LabelShowPrice,
		&h.CashDrawerPort, &h.IsAutoOpenDrawer,
		&h.UpdatedAt, &h.UpdatedBy,
	)
}

func (r *BackofficeRepository) ListHardwareSettings(ctx context.Context) ([]domain.TerminalHardwareSetting, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+hardwareSelectCols+` FROM public.t_terminal_setting ORDER BY terminal_name ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.TerminalHardwareSetting, 0)
	for rows.Next() {
		var h domain.TerminalHardwareSetting
		if err := scanHardwareRow(rows.Scan, &h); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) GetHardwareSetting(ctx context.Context, terminalName string) (*domain.TerminalHardwareSetting, error) {
	term := strings.TrimSpace(terminalName)
	if term == "" {
		term = "TERM-01"
	}
	var h domain.TerminalHardwareSetting
	err := scanHardwareRow(r.pool.QueryRow(ctx, `
		SELECT `+hardwareSelectCols+`
		FROM public.t_terminal_setting
		WHERE LOWER(terminal_name) = LOWER($1)
		LIMIT 1
	`, term).Scan, &h)
	if err != nil {
		def := defaultHardwareSetting(term)
		return &def, nil
	}
	return &h, nil
}

func (r *BackofficeRepository) SaveHardwareSetting(ctx context.Context, in domain.TerminalHardwareSetting, actor string) (*domain.TerminalHardwareSetting, error) {
	term := strings.TrimSpace(in.TerminalName)
	if term == "" {
		return nil, fmt.Errorf("terminal_name wajib diisi")
	}
	if strings.TrimSpace(in.PaperSize) == "" {
		in.PaperSize = "80mm"
	}
	if strings.TrimSpace(in.DisplayMode) == "" {
		in.DisplayMode = "Universal Web/HDMI"
	}
	if strings.TrimSpace(in.LabelProtocol) == "" {
		in.LabelProtocol = "TSPL"
	}
	if strings.TrimSpace(in.LabelMediaSensor) == "" {
		in.LabelMediaSensor = "GAP"
	}
	if in.LabelCols <= 0 {
		in.LabelCols = 2
	}
	if in.LabelWidthMM <= 0 {
		in.LabelWidthMM = 33
	}
	if in.LabelHeightMM <= 0 {
		in.LabelHeightMM = 15
	}
	if in.LabelDPI <= 0 {
		in.LabelDPI = 203
	}
	if in.LabelDarkness <= 0 {
		in.LabelDarkness = 8
	}
	if in.LabelSpeed <= 0 {
		in.LabelSpeed = 4
	}
	if in.LabelBarcodeHeight <= 0 {
		in.LabelBarcodeHeight = 44
	}
	if in.RawPrintLineCount < 0 {
		in.RawPrintLineCount = 4
	}

	var existingID int64
	_ = r.pool.QueryRow(ctx, `
		SELECT setting_id FROM public.t_terminal_setting WHERE LOWER(terminal_name) = LOWER($1) LIMIT 1
	`, term).Scan(&existingID)

	if existingID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_terminal_setting
			SET terminal_name = $2,
			    display_mode = $3,
			    customer_display_port = $4,
			    display_pairing_code = $5,
			    is_show_display = $6,
			    is_show_ads = $7,
			    printer_name = $8,
			    report_printer_name = $9,
			    paper_size = $10,
			    print_mode = $11,
			    printer_connection_type = $12,
			    is_auto_cut = $13,
			    is_auto_print = $14,
			    raw_print_line_count = $15,
			    footer_message = $16,
			    shop_name_header = $17,
			    shop_address_header = $18,
			    logo_url = $19,
			    label_printer_name = $20,
			    label_protocol = $21,
			    label_media_sensor = $22,
			    label_preset_name = $23,
			    label_cols = $24,
			    label_width_mm = $25,
			    label_height_mm = $26,
			    label_gap_col_mm = $27,
			    label_gap_row_mm = $28,
			    label_bm_offset_mm = $29,
			    label_offset_x_mm = $30,
			    label_offset_y_mm = $31,
			    label_dpi = $32,
			    label_darkness = $33,
			    label_speed = $34,
			    label_barcode_height = $35,
			    label_show_name = $36,
			    label_show_price = $37,
			    cash_drawer_port = $38,
			    is_auto_open_drawer = $39,
			    updated_at = NOW(),
			    updated_by = $40
			WHERE setting_id = $1
		`, existingID, term,
			strings.TrimSpace(in.DisplayMode), strings.TrimSpace(in.CustomerDisplayPort), strings.TrimSpace(in.DisplayPairingCode),
			in.IsShowDisplay, in.IsShowAds,
			strings.TrimSpace(in.PrinterName), strings.TrimSpace(in.ReportPrinterName), strings.TrimSpace(in.PaperSize),
			in.PrintMode, in.PrinterConnectionType, in.IsAutoCut, in.IsAutoPrint, in.RawPrintLineCount,
			strings.TrimSpace(in.FooterMessage), strings.TrimSpace(in.ShopNameHeader), strings.TrimSpace(in.ShopAddressHeader), strings.TrimSpace(in.LogoURL),
			strings.TrimSpace(in.LabelPrinterName), strings.TrimSpace(in.LabelProtocol), strings.TrimSpace(in.LabelMediaSensor), strings.TrimSpace(in.LabelPresetName),
			in.LabelCols, in.LabelWidthMM, in.LabelHeightMM, in.LabelGapColMM, in.LabelGapRowMM,
			in.LabelBmOffsetMM, in.LabelOffsetXMM, in.LabelOffsetYMM, in.LabelDPI,
			in.LabelDarkness, in.LabelSpeed, in.LabelBarcodeHeight, in.LabelShowName, in.LabelShowPrice,
			strings.TrimSpace(in.CashDrawerPort), in.IsAutoOpenDrawer, actor)
		if err != nil {
			return nil, err
		}
	} else {
		var nextID int64
		_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(setting_id), 0) + 1 FROM public.t_terminal_setting`).Scan(&nextID)
		_, err := r.pool.Exec(ctx, `
			INSERT INTO public.t_terminal_setting (
				setting_id, terminal_name,
				display_mode, customer_display_port, display_pairing_code, is_show_display, is_show_ads,
				printer_name, report_printer_name, paper_size, print_mode, printer_connection_type,
				is_auto_cut, is_auto_print, raw_print_line_count, footer_message,
				shop_name_header, shop_address_header, logo_url,
				label_printer_name, label_protocol, label_media_sensor, label_preset_name,
				label_cols, label_width_mm, label_height_mm, label_gap_col_mm, label_gap_row_mm,
				label_bm_offset_mm, label_offset_x_mm, label_offset_y_mm, label_dpi,
				label_darkness, label_speed, label_barcode_height, label_show_name, label_show_price,
				cash_drawer_port, is_auto_open_drawer, updated_at, updated_by
			) VALUES (
				$1, $2,
				$3, $4, $5, $6, $7,
				$8, $9, $10, $11, $12,
				$13, $14, $15, $16,
				$17, $18, $19,
				$20, $21, $22, $23,
				$24, $25, $26, $27, $28,
				$29, $30, $31, $32,
				$33, $34, $35, $36, $37,
				$38, $39, NOW(), $40
			)
		`, nextID, term,
			strings.TrimSpace(in.DisplayMode), strings.TrimSpace(in.CustomerDisplayPort), strings.TrimSpace(in.DisplayPairingCode),
			in.IsShowDisplay, in.IsShowAds,
			strings.TrimSpace(in.PrinterName), strings.TrimSpace(in.ReportPrinterName), strings.TrimSpace(in.PaperSize),
			in.PrintMode, in.PrinterConnectionType, in.IsAutoCut, in.IsAutoPrint, in.RawPrintLineCount,
			strings.TrimSpace(in.FooterMessage), strings.TrimSpace(in.ShopNameHeader), strings.TrimSpace(in.ShopAddressHeader), strings.TrimSpace(in.LogoURL),
			strings.TrimSpace(in.LabelPrinterName), strings.TrimSpace(in.LabelProtocol), strings.TrimSpace(in.LabelMediaSensor), strings.TrimSpace(in.LabelPresetName),
			in.LabelCols, in.LabelWidthMM, in.LabelHeightMM, in.LabelGapColMM, in.LabelGapRowMM,
			in.LabelBmOffsetMM, in.LabelOffsetXMM, in.LabelOffsetYMM, in.LabelDPI,
			in.LabelDarkness, in.LabelSpeed, in.LabelBarcodeHeight, in.LabelShowName, in.LabelShowPrice,
			strings.TrimSpace(in.CashDrawerPort), in.IsAutoOpenDrawer, actor)
		if err != nil {
			return nil, err
		}
	}
	r.RecordAuditLog(ctx, actor, "UPSERT", "t_terminal_setting", term, nil, in, "", "Update pengaturan hardware & logo nota terminal POS")
	return r.GetHardwareSetting(ctx, term)
}

// --- 9. COMMUNICATION SETTINGS (t_email_config + t_app_config) ---

func (r *BackofficeRepository) GetCommunicationSettings(ctx context.Context) (*domain.CommunicationSettings, error) {
	out := &domain.CommunicationSettings{
		SMTPPort: 587,
		IsSSL:    true,
	}
	_ = r.pool.QueryRow(ctx, `
		SELECT COALESCE(smtp_host, ''), COALESCE(smtp_port, 587), COALESCE(smtp_user, ''),
		       COALESCE(smtp_pass, ''), COALESCE(sender_name, ''), COALESCE(is_ssl, true)
		FROM public.t_email_config
		ORDER BY id DESC
		LIMIT 1
	`).Scan(&out.SMTPHost, &out.SMTPPort, &out.SMTPUser, &out.SMTPPass, &out.SenderName, &out.IsSSL)

	rows, err := r.pool.Query(ctx, `
		SELECT config_key, COALESCE(config_value, '')
		FROM public.t_app_config
		WHERE config_key IN ('WA_API_URL', 'WA_API_TOKEN', 'WA_DEFAULT_NUMBER', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID')
	`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var k, v string
			if err := rows.Scan(&k, &v); err != nil {
				continue
			}
			switch k {
			case "WA_API_URL":
				out.WaAPIURL = v
			case "WA_API_TOKEN":
				out.WaAPIToken = v
			case "WA_DEFAULT_NUMBER":
				out.WaDefaultNumber = v
			case "TELEGRAM_BOT_TOKEN":
				out.TelegramToken = v
			case "TELEGRAM_CHAT_ID":
				out.TelegramChatID = v
			}
		}
	}
	return out, nil
}

func (r *BackofficeRepository) SaveCommunicationSettings(ctx context.Context, in domain.CommunicationSettings, actor string) (*domain.CommunicationSettings, error) {
	if in.SMTPPort <= 0 {
		in.SMTPPort = 587
	}
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_email_config`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_email_config (id, smtp_host, smtp_port, smtp_user, smtp_pass, sender_name, is_ssl, is_active)
			VALUES (1, $1, $2, $3, $4, $5, $6, true)
		`, strings.TrimSpace(in.SMTPHost), in.SMTPPort, strings.TrimSpace(in.SMTPUser), in.SMTPPass, strings.TrimSpace(in.SenderName), in.IsSSL); err != nil {
			return err
		}

		entries := []struct {
			k, v, d string
		}{
			{"WA_API_URL", strings.TrimSpace(in.WaAPIURL), "WhatsApp Gateway API Endpoint URL"},
			{"WA_API_TOKEN", strings.TrimSpace(in.WaAPIToken), "WhatsApp Gateway API Token"},
			{"WA_DEFAULT_NUMBER", strings.TrimSpace(in.WaDefaultNumber), "Nomor WhatsApp Pengirim / Default"},
			{"TELEGRAM_BOT_TOKEN", strings.TrimSpace(in.TelegramToken), "Telegram Bot API Token"},
			{"TELEGRAM_CHAT_ID", strings.TrimSpace(in.TelegramChatID), "Telegram Group / Admin Chat ID"},
		}
		for _, e := range entries {
			if err := upsertAppConfigTx(ctx, tx, e.k, e.v, e.d, "COMMUNICATION"); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	r.RecordAuditLog(ctx, actor, "UPDATE", "t_email_config", "communication", nil, map[string]any{
		"smtp_host": in.SMTPHost, "smtp_port": in.SMTPPort, "smtp_user": in.SMTPUser, "wa_api_url": in.WaAPIURL, "telegram_chat_id": in.TelegramChatID,
	}, "", "Update pengaturan komunikasi (Email SMTP, WhatsApp, Telegram)")
	return r.GetCommunicationSettings(ctx)
}
