package postgres

import (
	"context"
	"fmt"
	"strings"

	"syspro-pos/backend/internal/domain"
)

func (r *BackofficeRepository) GetDashboardSummary(ctx context.Context, startDate, endDate, kodePameran string) (*domain.DashboardSummary, error) {
	start, end := normalizeDateRange(startDate, endDate)
	kp := strings.TrimSpace(kodePameran)
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	summary := &domain.DashboardSummary{
		PaymentBreakdown: []domain.PaymentBreakdown{},
		DailyTrend:       []domain.DailySalesPoint{},
		TopProducts:      []domain.TopProductRow{},
		LowStockItems:    []domain.StockLocationRow{},
	}

	err := r.pool.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN UPPER(COALESCE(status, 'N')) = 'N' THEN COALESCE(grand_total, 0) ELSE 0 END), 0)::float8,
			COALESCE(SUM(CASE WHEN UPPER(COALESCE(status, 'N')) = 'N' THEN COALESCE(diskon, 0) ELSE 0 END), 0)::float8,
			COUNT(*) FILTER (WHERE UPPER(COALESCE(status, 'N')) = 'N'),
			COUNT(*) FILTER (WHERE UPPER(COALESCE(status, 'N')) = 'H'),
			COUNT(*) FILTER (WHERE UPPER(COALESCE(status, 'N')) = 'C')
		FROM public.t_penjualan_master
		WHERE COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
		  AND ($4::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $4::bigint)
	`, start, end, kp, tenantFilter).Scan(
		&summary.TotalRevenue,
		&summary.TotalDiscount,
		&summary.TransactionCount,
		&summary.HeldCount,
		&summary.VoidCount,
	)
	if err != nil {
		return nil, fmt.Errorf("dashboard sales summary: %w", err)
	}

	// COGS & Gross Profit reguler (is_complimentary = FALSE) + Beban Promosi/Hadiah terpisah (cost_bearer = INTERNAL)
	var dashPosGiftCost float64
	_ = r.pool.QueryRow(ctx, `
SELECT
COALESCE(SUM(CASE WHEN COALESCE(d.is_complimentary, FALSE) = FALSE
THEN COALESCE(NULLIF(d.hpp_snapshot, 0), pr.hpp, 0) * COALESCE(d.jumlah, 0) ELSE 0 END), 0)::float8,
COALESCE(SUM(CASE WHEN COALESCE(d.is_complimentary, FALSE) = TRUE AND UPPER(COALESCE(d.cost_bearer, 'INTERNAL')) = 'INTERNAL'
THEN COALESCE(NULLIF(d.hpp_snapshot, 0), pr.hpp, 0) * COALESCE(d.jumlah, 0) ELSE 0 END), 0)::float8
FROM public.t_penjualan_detail d
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
LEFT JOIN public.t_produk pr ON pr.kode_produk = d.kode_produk
WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
  AND UPPER(COALESCE(m.status, 'N')) = 'N'
  AND COALESCE(d.is_bundle_child, FALSE) = FALSE
  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
  AND ($4::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $4::bigint)
`, start, end, kp, tenantFilter).Scan(&summary.TotalCOGS, &dashPosGiftCost)
	var dashGIPromoCost float64
	_ = r.pool.QueryRow(ctx, `
SELECT COALESCE(SUM(total_hpp), 0)::float8
FROM public.t_goods_issue_master
WHERE status = 'APPROVED'
  AND UPPER(cost_bearer) = 'INTERNAL'
  AND (tanggal AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date
  AND ($3 = '' OR LOWER(kode_pameran) = LOWER($3))
  AND ($4::bigint IS NULL OR tenant_id = $4::bigint)
`, start, end, kp, tenantFilter).Scan(&dashGIPromoCost)
	summary.PromoGiftCost = roundCurrency(dashPosGiftCost + dashGIPromoCost)
	summary.GrossProfit = roundCurrency(summary.TotalRevenue - summary.TotalCOGS)
	if summary.TotalRevenue > 0 {
		summary.ProfitMarginPct = roundCurrency((summary.GrossProfit / summary.TotalRevenue) * 100)
	}

	_ = r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_produk WHERE BTRIM(COALESCE(status_aktif, 'N')) = 'Y'`).Scan(&summary.ActiveProducts)
	_ = r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_customer`).Scan(&summary.TotalCustomers)
	_ = r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_sesi_kasir WHERE UPPER(COALESCE(status_sesi, '')) = 'OPEN'`).Scan(&summary.OpenCashierSession)

	rows, err := r.pool.Query(ctx, `
		SELECT
			COALESCE(NULLIF(p.payment_method, ''), 'cash') AS method,
			COUNT(DISTINCT p.kode_penjualan),
			COALESCE(SUM(p.amount), 0)::float8
		FROM public.t_payment p
		INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = p.kode_penjualan
		WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		  AND ($4::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $4::bigint)
		GROUP BY 1
		ORDER BY 3 DESC
	`, start, end, kp, tenantFilter)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var pb domain.PaymentBreakdown
			if rows.Scan(&pb.PaymentMethod, &pb.TxCount, &pb.TotalAmount) == nil {
				summary.PaymentBreakdown = append(summary.PaymentBreakdown, pb)
			}
		}
	}

	// Daily revenue trend for chart
	if dRows, dErr := r.pool.Query(ctx, `
		SELECT
			TO_CHAR(COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD') AS d,
			COUNT(*),
			COALESCE(SUM(COALESCE(total, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(diskon, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(grand_total, 0)), 0)::float8
		FROM public.t_penjualan_master
		WHERE COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
		  AND ($4::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $4::bigint)
		GROUP BY 1
		ORDER BY 1 ASC
	`, start, end, kp, tenantFilter); dErr == nil {
		for dRows.Next() {
			var pt domain.DailySalesPoint
			if dRows.Scan(&pt.Tanggal, &pt.TxCount, &pt.TotalGross, &pt.TotalDisc, &pt.GrandTotal) == nil {
				summary.DailyTrend = append(summary.DailyTrend, pt)
			}
		}
		dRows.Close()
	}

	// Top 5 products in period (with image_url)
	if tRows, tErr := r.pool.Query(ctx, `
		SELECT
			d.kode_produk,
			COALESCE(MAX(pr.nama_produk), d.kode_produk),
			MAX(NULLIF(BTRIM(pr.image_url), '')),
			COALESCE(SUM(COALESCE(d.jumlah, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(d.total, 0)), 0)::float8
		FROM public.t_penjualan_detail d
		INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
		LEFT JOIN public.t_produk pr ON pr.kode_produk = d.kode_produk
		WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND COALESCE(d.is_bundle_child, FALSE) = FALSE
		  AND COALESCE(d.is_complimentary, FALSE) = FALSE
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		  AND ($4::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $4::bigint)
		GROUP BY d.kode_produk
		ORDER BY 5 DESC, 4 DESC
		LIMIT 5
	`, start, end, kp, tenantFilter); tErr == nil {
		for tRows.Next() {
			var tp domain.TopProductRow
			if tRows.Scan(&tp.KodeProduk, &tp.NamaProduk, &tp.ImageURL, &tp.TotalQty, &tp.TotalSales) == nil {
				summary.TopProducts = append(summary.TopProducts, tp)
			}
		}
		tRows.Close()
	}

	// Low stock alerts (t_stok_lokasi with fallback to t_stok_pameran, threshold <= 5)
	var lokasiCount int64
	_ = r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_stok_lokasi`).Scan(&lokasiCount)
	if lokasiCount > 0 {
		_ = r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_stok_lokasi WHERE (COALESCE(qty_fisik, 0) - COALESCE(qty_booked, 0)) <= 5`).Scan(&summary.LowStockCount)
		if lRows, lErr := r.pool.Query(ctx, `
			SELECT sl.kode_cabang, sl.kode_produk, p.kode_barcode, COALESCE(p.nama_produk, sl.kode_produk),
			       COALESCE(sl.qty_fisik, 0)::float8, COALESCE(sl.qty_booked, 0)::float8,
			       (COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0))::float8,
			       sl.rak_display, COALESCE(p.harga, 0)::float8
			FROM public.t_stok_lokasi sl
			LEFT JOIN public.t_produk p ON p.kode_produk = sl.kode_produk
			WHERE (COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0)) <= 5
			ORDER BY (COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0)) ASC, p.nama_produk ASC
			LIMIT 8
		`); lErr == nil {
			for lRows.Next() {
				var ls domain.StockLocationRow
				if lRows.Scan(&ls.KodeCabang, &ls.KodeProduk, &ls.KodeBarcode, &ls.NamaProduk, &ls.QtyFisik, &ls.QtyBooked, &ls.QtyAvailable, &ls.RakDisplay, &ls.Harga) == nil {
					summary.LowStockItems = append(summary.LowStockItems, ls)
				}
			}
			lRows.Close()
		}
	} else {
		_ = r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_stok_pameran WHERE COALESCE(jumlah, 0) <= 5`).Scan(&summary.LowStockCount)
		if lRows, lErr := r.pool.Query(ctx, `
			SELECT COALESCE(sp.kode_pameran, 'PAMERAN'), sp.kode_barang, p.kode_barcode, COALESCE(p.nama_produk, sp.kode_barang),
			       COALESCE(sp.jumlah, 0)::float8, 0::float8, COALESCE(sp.jumlah, 0)::float8,
			       NULL::text, COALESCE(p.harga, 0)::float8
			FROM public.t_stok_pameran sp
			LEFT JOIN public.t_produk p ON p.kode_produk = sp.kode_barang
			WHERE COALESCE(sp.jumlah, 0) <= 5
			ORDER BY sp.jumlah ASC, p.nama_produk ASC
			LIMIT 8
		`); lErr == nil {
			for lRows.Next() {
				var ls domain.StockLocationRow
				if lRows.Scan(&ls.KodeCabang, &ls.KodeProduk, &ls.KodeBarcode, &ls.NamaProduk, &ls.QtyFisik, &ls.QtyBooked, &ls.QtyAvailable, &ls.RakDisplay, &ls.Harga) == nil {
					summary.LowStockItems = append(summary.LowStockItems, ls)
				}
			}
			lRows.Close()
		}
	}

	return summary, nil
}

// ListPenjualanPameran ports gv_master query from frmPenjualanPameran.vb with strict NullMeansAll filtering.
func (r *BackofficeRepository) ListPenjualanPameran(ctx context.Context, filter domain.PenjualanPameranFilter) (*domain.PenjualanPameranListResult, error) {
	start, end := normalizeDateRange(filter.StartDate, filter.EndDate)
	kp := strings.TrimSpace(filter.KodePameran)
	kodeProduk := strings.TrimSpace(filter.KodeProduk)
	status := strings.ToUpper(strings.TrimSpace(filter.Status))
	q := strings.TrimSpace(filter.Query)
	like := "%" + q + "%"
	limit := filter.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	res := &domain.PenjualanPameranListResult{
		Items: []domain.PenjualanPameranRow{},
	}

	err := r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*),
			COALESCE(SUM(COALESCE(m.total, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(m.diskon, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(m.grand_total, 0)), 0)::float8
		FROM public.t_penjualan_master m
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		  AND ($4 = '' OR UPPER(COALESCE(m.status, 'N')) = $4)
		  AND (
		    $5 = ''
		    OR m.kode_penjualan ILIKE $6
		    OR COALESCE(m.cust_name, '') ILIKE $6
		    OR COALESCE(m.cust_kode, '') ILIKE $6
		    OR COALESCE(m.user_entry, '') ILIKE $6
		  )
		  AND (
		    $7 = ''
		    OR EXISTS (
		      SELECT 1
		      FROM public.t_penjualan_detail d
		      WHERE d.kode_penjualan = m.kode_penjualan
		        AND LOWER(BTRIM(COALESCE(d.kode_produk, ''))) = LOWER($7)
		    )
		  )
	`, start, end, kp, status, q, like, kodeProduk).Scan(&res.TotalCount, &res.SumTotal, &res.SumDiskon, &res.SumGrandTotal)
	if err != nil {
		return nil, fmt.Errorf("count penjualan pameran: %w", err)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			m.penjualan_id,
			m.kode_penjualan,
			COALESCE(m.tanggal, m.waktu::date, CURRENT_DATE),
			m.kode_pameran,
			COALESCE(p.nama_pameran, COALESCE(m.kode_pameran, '-')),
			COALESCE(st.nama_sales_type, 'Reguler'),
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
			COALESCE(
				lkp.lookup_value,
				pm.nama_payment,
				(SELECT pay.payment_method FROM public.t_payment pay WHERE pay.kode_penjualan = m.kode_penjualan ORDER BY pay.payment_id ASC LIMIT 1),
				'cash'
			),
			COALESCE(m.uang, 0)::float8,
			COALESCE(m.kembalian, 0)::float8,
			COALESCE(m.user_entry, ''),
			COALESCE(m.waktu, NOW()),
			COALESCE(m.payment_status, 'OPEN')
		FROM public.t_penjualan_master m
		LEFT JOIN public.t_pameran p ON LOWER(p.kode_pameran) = LOWER(COALESCE(m.kode_pameran, ''))
		LEFT JOIN public.t_sales_type st ON st.kode_sales_type = COALESCE(m.kode_sales_type::text, '')
		LEFT JOIN public.t_event ev ON LOWER(ev.kode_event) = LOWER(COALESCE(m.event_code, ''))
		LEFT JOIN public.t_promotion pr ON pr.promotion_id = m.promo_code_id
		LEFT JOIN public.t_lookup lkp ON lkp.lookup_id = m.kode_payment AND lkp.category = 'payment_method'
		LEFT JOIN public.t_pay_methode pm ON pm.id_payment = m.kode_payment OR pm.kode_payment = COALESCE(m.kode_payment::text, '')
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		  AND ($4 = '' OR UPPER(COALESCE(m.status, 'N')) = $4)
		  AND (
		    $5 = ''
		    OR m.kode_penjualan ILIKE $6
		    OR COALESCE(m.cust_name, '') ILIKE $6
		    OR COALESCE(m.cust_kode, '') ILIKE $6
		    OR COALESCE(m.user_entry, '') ILIKE $6
		  )
		  AND (
		    $9 = ''
		    OR EXISTS (
		      SELECT 1
		      FROM public.t_penjualan_detail d
		      WHERE d.kode_penjualan = m.kode_penjualan
		        AND LOWER(BTRIM(COALESCE(d.kode_produk, ''))) = LOWER($9)
		    )
		  )
		ORDER BY m.waktu DESC, m.penjualan_id DESC
		LIMIT $7 OFFSET $8
	`, start, end, kp, status, q, like, limit, offset, kodeProduk)
	if err != nil {
		return nil, fmt.Errorf("list penjualan pameran: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var row domain.PenjualanPameranRow
		if err := rows.Scan(
			&row.PenjualanID,
			&row.KodePenjualan,
			&row.Tanggal,
			&row.KodePameran,
			&row.NamaPameran,
			&row.SalesTypeName,
			&row.EventCode,
			&row.NamaEvent,
			&row.PromotionName,
			&row.CustKode,
			&row.CustName,
			&row.CustPhone,
			&row.Status,
			&row.Total,
			&row.Diskon,
			&row.GrandTotal,
			&row.KodePaymentName,
			&row.Uang,
			&row.Kembalian,
			&row.UserEntry,
			&row.Waktu,
			&row.PaymentStatus,
		); err != nil {
			return nil, fmt.Errorf("scan penjualan pameran row: %w", err)
		}
		res.Items = append(res.Items, row)
	}
	return res, rows.Err()
}

func (r *BackofficeRepository) GetPenjualanDetail(ctx context.Context, kodePenjualan string) ([]domain.SaleDetail, error) {
	return r.salesRepo.loadSaleDetails(ctx, r.pool, strings.TrimSpace(kodePenjualan))
}

func (r *BackofficeRepository) GetSalesReport(ctx context.Context, startDate, endDate, kodePameran string) (*domain.SalesReportResult, error) {
	start, end := normalizeDateRange(startDate, endDate)
	kp := strings.TrimSpace(kodePameran)
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	rep := &domain.SalesReportResult{
		StartDate:        start,
		EndDate:          end,
		KodePameran:      kp,
		DailyTrend:       []domain.DailySalesPoint{},
		PaymentBreakdown: []domain.PaymentBreakdown{},
		TopProducts:      []domain.TopProductRow{},
		NonSalesIssues:   []domain.GoodsIssueSalesGridRow{},
	}

	err := r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*),
			COALESCE(SUM(COALESCE(total, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(diskon, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(grand_total, 0)), 0)::float8
		FROM public.t_penjualan_master
		WHERE COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
		  AND ($4::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $4::bigint)
	`, start, end, kp, tenantFilter).Scan(&rep.TransactionCount, &rep.TotalGross, &rep.TotalDiscount, &rep.GrandTotal)
	if err != nil {
		return nil, fmt.Errorf("sales report summary: %w", err)
	}
	if rep.TransactionCount > 0 {
		rep.AvgBasketSize = roundCurrency(rep.GrandTotal / float64(rep.TransactionCount))
	}

	// COGS & Gross Profit reguler (tanpa distorsi hadiah/complimentary) + Beban Promosi/Hadiah + Grid Non-Penjualan (Goods Issue)
	var posGiftPromoHPP float64
	_ = r.pool.QueryRow(ctx, `
SELECT
COALESCE(SUM(CASE WHEN COALESCE(d.is_complimentary, FALSE) = FALSE
THEN COALESCE(NULLIF(d.hpp_snapshot, 0), pr.hpp, 0) * COALESCE(d.jumlah, 0) ELSE 0 END), 0)::float8,
COALESCE(SUM(CASE WHEN COALESCE(d.is_complimentary, FALSE) = TRUE AND UPPER(COALESCE(d.cost_bearer, 'INTERNAL')) = 'INTERNAL'
THEN COALESCE(NULLIF(d.hpp_snapshot, 0), pr.hpp, 0) * COALESCE(d.jumlah, 0) ELSE 0 END), 0)::float8,
COALESCE(SUM(CASE WHEN COALESCE(d.is_complimentary, FALSE) = TRUE
THEN COALESCE(d.jumlah, 0) ELSE 0 END), 0)::float8
FROM public.t_penjualan_detail d
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
LEFT JOIN public.t_produk pr ON pr.kode_produk = d.kode_produk
WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
  AND UPPER(COALESCE(m.status, 'N')) = 'N'
  AND COALESCE(d.is_bundle_child, FALSE) = FALSE
  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
  AND ($4::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $4::bigint)
`, start, end, kp, tenantFilter).Scan(&rep.TotalCOGS, &posGiftPromoHPP, &rep.ComplimentaryQty)
	rep.GrossProfit = roundCurrency(rep.GrandTotal - rep.TotalCOGS)
	if rep.GrandTotal > 0 {
		rep.ProfitMarginPct = roundCurrency((rep.GrossProfit / rep.GrandTotal) * 100)
	}

	// Integrasi Goods Issue (APPROVED) untuk baris bawah Grid Laporan Penjualan Toko (Payment Type: Hadiah/Sponsor)
	if giRows, giErr := r.pool.Query(ctx, `
SELECT
m.issue_id,
m.no_issue,
COALESCE(TO_CHAR(m.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'), ''),
m.kode_pameran,
m.issue_type,
m.cost_bearer,
m.recipient_name,
m.cost_center,
d.kode_produk,
d.nama_produk,
d.qty::float8,
d.hpp_unit::float8,
d.total_hpp::float8,
d.harga_retail_ref::float8,
COALESCE(m.approved_by, '')
FROM public.t_goods_issue_master m
INNER JOIN public.t_goods_issue_detail d ON d.issue_id = m.issue_id
WHERE m.status = 'APPROVED'
  AND (m.tanggal AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date
  AND ($3 = '' OR LOWER(m.kode_pameran) = LOWER($3))
  AND ($4::bigint IS NULL OR m.tenant_id = $4::bigint)
ORDER BY m.tanggal ASC, m.issue_id ASC, d.seq ASC
`, start, end, kp, tenantFilter); giErr == nil {
		defer giRows.Close()
		var giInternalHPP, giQty float64
		for giRows.Next() {
			var gr domain.GoodsIssueSalesGridRow
			gr.PaymentType = "Hadiah/Sponsor"
			gr.Omzet = 0
			if giRows.Scan(
				&gr.IssueID, &gr.NoIssue, &gr.Tanggal, &gr.KodePameran,
				&gr.IssueType, &gr.CostBearer, &gr.RecipientName, &gr.CostCenter,
				&gr.KodeProduk, &gr.NamaProduk, &gr.Qty, &gr.HPPUnit,
				&gr.TotalHPP, &gr.HargaRetailRef, &gr.ApprovedBy,
			) == nil {
				rep.NonSalesIssues = append(rep.NonSalesIssues, gr)
				giQty += gr.Qty
				if strings.EqualFold(gr.CostBearer, domain.CostBearerInternal) {
					giInternalHPP += gr.TotalHPP
				}
			}
		}
		rep.GoodsIssueCost = roundCurrency(giInternalHPP)
		rep.GoodsIssueQty = giQty
	}
	rep.PromoGiftCost = roundCurrency(posGiftPromoHPP + rep.GoodsIssueCost)

	// Daily trend
	dRows, err := r.pool.Query(ctx, `
		SELECT
			TO_CHAR(COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD') AS d,
			COUNT(*),
			COALESCE(SUM(COALESCE(total, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(diskon, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(grand_total, 0)), 0)::float8
		FROM public.t_penjualan_master
		WHERE COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
		  AND ($4::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $4::bigint)
		GROUP BY 1
		ORDER BY 1 ASC
	`, start, end, kp, tenantFilter)
	if err == nil {
		defer dRows.Close()
		for dRows.Next() {
			var pt domain.DailySalesPoint
			if dRows.Scan(&pt.Tanggal, &pt.TxCount, &pt.TotalGross, &pt.TotalDisc, &pt.GrandTotal) == nil {
				rep.DailyTrend = append(rep.DailyTrend, pt)
			}
		}
	}

	// Payment breakdown
	pRows, err := r.pool.Query(ctx, `
		SELECT
			COALESCE(NULLIF(p.payment_method, ''), 'cash'),
			COUNT(DISTINCT p.kode_penjualan),
			COALESCE(SUM(p.amount), 0)::float8
		FROM public.t_payment p
		INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = p.kode_penjualan
		WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		  AND ($4::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $4::bigint)
		GROUP BY 1
		ORDER BY 3 DESC
	`, start, end, kp, tenantFilter)
	if err == nil {
		defer pRows.Close()
		for pRows.Next() {
			var pb domain.PaymentBreakdown
			if pRows.Scan(&pb.PaymentMethod, &pb.TxCount, &pb.TotalAmount) == nil {
				rep.PaymentBreakdown = append(rep.PaymentBreakdown, pb)
			}
		}
	}

	// Top selling products
	tRows, err := r.pool.Query(ctx, `
		SELECT
			d.kode_produk,
			COALESCE(MAX(pr.nama_produk), d.kode_produk),
			MAX(NULLIF(BTRIM(pr.image_url), '')),
			COALESCE(SUM(COALESCE(d.jumlah, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(d.total, 0)), 0)::float8
		FROM public.t_penjualan_detail d
		INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
		LEFT JOIN public.t_produk pr ON pr.kode_produk = d.kode_produk
		WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND COALESCE(d.is_bundle_child, FALSE) = FALSE
		  AND COALESCE(d.is_complimentary, FALSE) = FALSE
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		  AND ($4::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $4::bigint)
		GROUP BY d.kode_produk
		ORDER BY 5 DESC, 4 DESC
		LIMIT 20
	`, start, end, kp, tenantFilter)
	if err == nil {
		defer tRows.Close()
		for tRows.Next() {
			var tp domain.TopProductRow
			if tRows.Scan(&tp.KodeProduk, &tp.NamaProduk, &tp.ImageURL, &tp.TotalQty, &tp.TotalSales) == nil {
				rep.TopProducts = append(rep.TopProducts, tp)
			}
		}
	}

	return rep, nil
}

func (r *BackofficeRepository) GetSupplierSalesReport(
	ctx context.Context,
	startDate string,
	endDate string,
	kodePameran string,
	queryStr string,
) ([]domain.SupplierSalesReportRow, error) {
	const sqlQuery = `
		WITH sup_dedup AS (
			SELECT DISTINCT ON (LOWER(BTRIM(kode_suplier)))
				LOWER(BTRIM(kode_suplier)) AS sup_key,
				nama_suplier,
				kota_suplier,
				telepon_suplier
			FROM public.t_suplier
			WHERE NULLIF(BTRIM(COALESCE(kode_suplier, '')), '') IS NOT NULL
			ORDER BY LOWER(BTRIM(kode_suplier)), kode_suplier ASC
		)
		SELECT
			COALESCE(NULLIF(BTRIM(p.kode_suplier), ''), 'NON-SUPPLIER') AS kode_suplier,
			COALESCE(
				NULLIF(BTRIM(s.nama_suplier), ''),
				NULLIF(BTRIM(p.nama_suplier), ''),
				'Tanpa Supplier'
			) AS nama_suplier,
			COALESCE(s.kota_suplier, '') AS kota_suplier,
			COALESCE(s.telepon_suplier, '') AS telepon_suplier,
			COUNT(DISTINCT pm.kode_penjualan)::int AS jumlah_faktur,
			COUNT(DISTINCT p.kode_produk)::int AS jumlah_sku,
COALESCE(SUM(CASE WHEN COALESCE(pd.is_complimentary, FALSE) = FALSE OR UPPER(COALESCE(pd.cost_bearer, 'INTERNAL')) = 'INTERNAL' THEN pd.jumlah ELSE 0 END), 0)::float8 AS total_qty,
COALESCE(SUM(CASE WHEN COALESCE(pd.is_complimentary, FALSE) = FALSE THEN pd.jumlah * pd.harga ELSE 0 END), 0)::float8 AS omzet_kotor,
COALESCE(SUM(CASE WHEN COALESCE(pd.is_complimentary, FALSE) = FALSE THEN GREATEST((pd.jumlah * pd.harga) - COALESCE(pd.total, pd.jumlah * pd.harga), 0) ELSE 0 END), 0)::float8 AS total_diskon_item,
COALESCE(SUM(CASE WHEN COALESCE(pd.is_complimentary, FALSE) = FALSE THEN pd.total ELSE 0 END), 0)::float8 AS omzet_bersih,
COALESCE(SUM(CASE WHEN COALESCE(pd.is_complimentary, FALSE) = FALSE OR UPPER(COALESCE(pd.cost_bearer, 'INTERNAL')) = 'INTERNAL' THEN pd.jumlah * COALESCE(NULLIF(pd.hpp_snapshot, 0), p.hpp, 0) ELSE 0 END), 0)::float8 AS total_hpp
		FROM public.t_penjualan_detail pd
		INNER JOIN public.t_penjualan_master pm
			ON pm.kode_penjualan = pd.kode_penjualan
		LEFT JOIN public.t_produk p
			ON p.kode_produk = pd.kode_produk
		LEFT JOIN sup_dedup s
			ON s.sup_key = LOWER(BTRIM(p.kode_suplier))
		WHERE UPPER(COALESCE(pm.status, 'N')) = 'N'
		AND COALESCE(pd.is_bundle_parent, FALSE) = FALSE
		  AND ($1 = '' OR COALESCE(pm.tanggal, (pm.waktu AT TIME ZONE 'Asia/Jakarta')::date) >= $1::date)
		  AND ($2 = '' OR COALESCE(pm.tanggal, (pm.waktu AT TIME ZONE 'Asia/Jakarta')::date) <= $2::date)
		  AND ($3 = '' OR LOWER(COALESCE(pm.kode_pameran, '')) = LOWER($3))
		  AND (
			$4 = ''
			OR COALESCE(p.kode_suplier, '') ILIKE '%' || $4 || '%'
			OR COALESCE(s.nama_suplier, p.nama_suplier, '') ILIKE '%' || $4 || '%'
		  )
		GROUP BY
			COALESCE(NULLIF(BTRIM(p.kode_suplier), ''), 'NON-SUPPLIER'),
			COALESCE(
				NULLIF(BTRIM(s.nama_suplier), ''),
				NULLIF(BTRIM(p.nama_suplier), ''),
				'Tanpa Supplier'
			),
			COALESCE(s.kota_suplier, ''),
			COALESCE(s.telepon_suplier, '')
		ORDER BY omzet_bersih DESC, nama_suplier ASC
	`

	rows, err := r.pool.Query(
		ctx,
		sqlQuery,
		strings.TrimSpace(startDate),
		strings.TrimSpace(endDate),
		strings.TrimSpace(kodePameran),
		strings.TrimSpace(queryStr),
	)
	if err != nil {
		return nil, fmt.Errorf("get supplier sales report: %w", err)
	}
	defer rows.Close()

	items := make([]domain.SupplierSalesReportRow, 0)
	for rows.Next() {
		var row domain.SupplierSalesReportRow
		if err := rows.Scan(
			&row.KodeSuplier,
			&row.NamaSuplier,
			&row.KotaSuplier,
			&row.TeleponSuplier,
			&row.JumlahFaktur,
			&row.JumlahSKU,
			&row.TotalQty,
			&row.OmzetKotor,
			&row.TotalDiskonItem,
			&row.OmzetBersih,
			&row.TotalHPP,
		); err != nil {
			return nil, fmt.Errorf("scan supplier sales report: %w", err)
		}
		items = append(items, row)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) GetSupplierSalesDetails(
	ctx context.Context,
	kodeSuplier string,
	startDate string,
	endDate string,
	kodePameran string,
) ([]domain.SupplierSalesDetailRow, error) {
	const sqlQuery = `
		SELECT
			TO_CHAR(pm.tanggal, 'YYYY-MM-DD') AS tanggal,
			pm.kode_penjualan,
			pd.kode_produk,
			CASE WHEN COALESCE(pd.is_bundle_child, FALSE) = TRUE THEN COALESCE(p.nama_produk, pd.kode_produk) || ' [Paket ' || COALESCE(pd.bundle_code, '') || ']' ELSE COALESCE(p.nama_produk, pd.kode_produk) END AS nama_produk,
			COALESCE(pd.jumlah, 0)::float8 AS qty,
			CASE WHEN COALESCE(pd.is_bundle_child, FALSE) = TRUE AND COALESCE(pd.jumlah, 0) > 0 THEN ROUND((COALESCE(pd.allocated_revenue, 0) / pd.jumlah)::numeric, 2)::float8 ELSE COALESCE(pd.harga, 0)::float8 END AS harga,
			COALESCE(pd.diskon_angka, 0)::float8 AS diskon_angka,
			CASE WHEN COALESCE(pd.is_bundle_child, FALSE) = TRUE AND COALESCE(pd.jumlah, 0) > 0 THEN ROUND((COALESCE(pd.allocated_revenue, 0) / pd.jumlah)::numeric, 2)::float8 ELSE COALESCE(pd.harga_net, 0)::float8 END AS harga_net,
			CASE WHEN COALESCE(pd.is_bundle_child, FALSE) = TRUE THEN COALESCE(pd.allocated_revenue, 0)::float8 ELSE COALESCE(pd.total, 0)::float8 END AS total,
CASE
WHEN COALESCE(pd.is_complimentary, FALSE) = TRUE AND UPPER(COALESCE(pd.cost_bearer, '')) = 'SUPPLIER' THEN 0::float8
ELSE COALESCE(pd.jumlah * COALESCE(NULLIF(pd.hpp_snapshot, 0), p.hpp, 0), 0)::float8
END AS hpp
		FROM public.t_penjualan_detail pd
		INNER JOIN public.t_penjualan_master pm
			ON pm.kode_penjualan = pd.kode_penjualan
		LEFT JOIN public.t_produk p
			ON p.kode_produk = pd.kode_produk
		WHERE COALESCE(pm.status, 'N') = 'N'
		AND COALESCE(pd.is_bundle_parent, FALSE) = FALSE
		  AND (
			($1 = 'NON-SUPPLIER' AND NULLIF(BTRIM(COALESCE(p.kode_suplier, '')), '') IS NULL)
			OR LOWER(BTRIM(COALESCE(p.kode_suplier, ''))) = LOWER(BTRIM($1))
		  )
		  AND ($2 = '' OR pm.tanggal >= $2::date)
		  AND ($3 = '' OR pm.tanggal <= $3::date)
		  AND ($4 = '' OR LOWER(COALESCE(pm.kode_pameran, '')) = LOWER($4))
		ORDER BY pm.tanggal DESC, pm.kode_penjualan DESC, pd.seq ASC
	`

	rows, err := r.pool.Query(
		ctx,
		sqlQuery,
		strings.TrimSpace(kodeSuplier),
		strings.TrimSpace(startDate),
		strings.TrimSpace(endDate),
		strings.TrimSpace(kodePameran),
	)
	if err != nil {
		return nil, fmt.Errorf("get supplier sales details: %w", err)
	}
	defer rows.Close()

	items := make([]domain.SupplierSalesDetailRow, 0)
	for rows.Next() {
		var row domain.SupplierSalesDetailRow
		if err := rows.Scan(
			&row.Tanggal,
			&row.KodePenjualan,
			&row.KodeProduk,
			&row.NamaProduk,
			&row.Qty,
			&row.Harga,
			&row.DiskonAngka,
			&row.HargaNet,
			&row.Total,
			&row.HPP,
		); err != nil {
			return nil, fmt.Errorf("scan supplier sales detail: %w", err)
		}
		items = append(items, row)
	}
	return items, rows.Err()
}
