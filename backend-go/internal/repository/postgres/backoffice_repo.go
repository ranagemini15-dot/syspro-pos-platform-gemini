package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type BackofficeRepository struct {
	pool      *pgxpool.Pool
	salesRepo *SalesRepository
}

func NewBackofficeRepository(pool *pgxpool.Pool, salesRepo *SalesRepository) *BackofficeRepository {
	return &BackofficeRepository{pool: pool, salesRepo: salesRepo}
}

func (r *BackofficeRepository) GetDashboardSummary(ctx context.Context, startDate, endDate, kodePameran string) (*domain.DashboardSummary, error) {
	start, end := normalizeDateRange(startDate, endDate)
	kp := strings.TrimSpace(kodePameran)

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
		WHERE COALESCE(tanggal, waktu::date) BETWEEN $1::date AND $2::date
		  AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
	`, start, end, kp).Scan(
		&summary.TotalRevenue,
		&summary.TotalDiscount,
		&summary.TransactionCount,
		&summary.HeldCount,
		&summary.VoidCount,
	)
	if err != nil {
		return nil, fmt.Errorf("dashboard sales summary: %w", err)
	}

	// COGS & Gross Profit from t_penjualan_detail + t_produk.hpp
	_ = r.pool.QueryRow(ctx, `
		SELECT COALESCE(SUM(COALESCE(pr.hpp, 0) * COALESCE(d.jumlah, 0)), 0)::float8
		FROM public.t_penjualan_detail d
		INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
		LEFT JOIN public.t_produk pr ON pr.kode_produk = d.kode_produk
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
	`, start, end, kp).Scan(&summary.TotalCOGS)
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
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		GROUP BY 1
		ORDER BY 3 DESC
	`, start, end, kp)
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
			TO_CHAR(COALESCE(tanggal, waktu::date), 'YYYY-MM-DD') AS d,
			COUNT(*),
			COALESCE(SUM(COALESCE(total, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(diskon, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(grand_total, 0)), 0)::float8
		FROM public.t_penjualan_master
		WHERE COALESCE(tanggal, waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
		GROUP BY 1
		ORDER BY 1 ASC
	`, start, end, kp); dErr == nil {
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
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		GROUP BY d.kode_produk
		ORDER BY 5 DESC, 4 DESC
		LIMIT 5
	`, start, end, kp); tErr == nil {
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

// ListProducts returns products (active & optionally inactive) for Backoffice Master Produk.
func (r *BackofficeRepository) ListProducts(ctx context.Context, q, statusFilter, kodeCabang string, limit, offset int) ([]domain.Product, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}
	trimmedQ := strings.TrimSpace(q)
	like := "%" + trimmedQ + "%"
	st := strings.ToUpper(strings.TrimSpace(statusFilter))
	branch := strings.TrimSpace(kodeCabang)

	query := `SELECT ` + productSelectWithStock + `
		FROM public.t_produk p
		LEFT JOIN public.t_stok_lokasi sl
			ON sl.kode_produk = p.kode_produk
			AND ($3 <> '' AND LOWER(sl.kode_cabang) = LOWER($3))` + stockPameranJoin + `
		WHERE ($4 = '' OR BTRIM(COALESCE(p.status_aktif, 'N')) = $4)
		  AND (
		    $1 = ''
		    OR p.kode_produk ILIKE $2
		    OR COALESCE(p.nama_produk, '') ILIKE $2
		    OR COALESCE(p.kode_barcode, '') ILIKE $2
		    OR COALESCE(p.kode_isbn, '') ILIKE $2
		    OR COALESCE(p.category, '') ILIKE $2
		  )
		ORDER BY p.nama_produk ASC, p.kode_produk ASC
		LIMIT $5 OFFSET $6`

	rows, err := r.pool.Query(ctx, query, trimmedQ, like, branch, st, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("backoffice list products: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Product, 0)
	for rows.Next() {
		p, err := scanProduct(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, p)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) UpsertProduct(ctx context.Context, in domain.ProductUpsertInput) (*domain.Product, error) {
	code := strings.TrimSpace(in.KodeProduk)
	if code == "" {
		return nil, fmt.Errorf("%w: kode_produk is required", domain.ErrInvalidInput)
	}
	statusAktif := strings.ToUpper(strings.TrimSpace(in.StatusAktif))
	if statusAktif != "N" {
		statusAktif = "Y"
	}
	satuan := strings.TrimSpace(in.Satuan)
	if satuan == "" {
		satuan = "PCS"
	}
	kodeSatuan := strings.TrimSpace(in.KodeSatuan)
	if kodeSatuan == "" {
		kodeSatuan = truncateString(satuan, 5)
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			INSERT INTO public.t_produk (
				kode_produk, kode_barcode, kode_isbn, nama_produk,
				kode_satuan, satuan, harga, diskon, hpp,
				category, kode_suplier, nama_suplier, status_aktif, image_url
			)
			VALUES (
				$1, NULLIF($2, ''), NULLIF($3, ''), $4,
				$5, $6, $7, $8, $9,
				NULLIF($10, ''), NULLIF($11, ''), NULLIF($12, ''), $13, NULLIF($14, '')
			)
			ON CONFLICT (kode_produk) DO UPDATE SET
				kode_barcode = EXCLUDED.kode_barcode,
				kode_isbn    = EXCLUDED.kode_isbn,
				nama_produk  = EXCLUDED.nama_produk,
				kode_satuan  = EXCLUDED.kode_satuan,
				satuan       = EXCLUDED.satuan,
				harga        = EXCLUDED.harga,
				diskon       = EXCLUDED.diskon,
				hpp          = EXCLUDED.hpp,
				category     = EXCLUDED.category,
				kode_suplier = EXCLUDED.kode_suplier,
				nama_suplier = EXCLUDED.nama_suplier,
				status_aktif = EXCLUDED.status_aktif,
				image_url    = EXCLUDED.image_url
		`,
			code,
			strings.TrimSpace(in.KodeBarcode),
			strings.TrimSpace(in.KodeISBN),
			strings.TrimSpace(in.NamaProduk),
			kodeSatuan,
			satuan,
			in.Harga,
			clampPercent(in.Diskon),
			in.HPP,
			strings.TrimSpace(in.Category),
			strings.TrimSpace(in.KodeSuplier),
			strings.TrimSpace(in.NamaSuplier),
			statusAktif,
			strings.TrimSpace(in.ImageURL),
		)
		if err != nil {
			return fmt.Errorf("upsert t_produk: %w", err)
		}

		if in.InitialQty != nil && strings.TrimSpace(in.KodeCabang) != "" {
			_, err = tx.Exec(ctx, `
				INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked)
				VALUES ($1, $2, $3, 0)
				ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
					qty_fisik = EXCLUDED.qty_fisik
			`, strings.TrimSpace(in.KodeCabang), code, *in.InitialQty)
			if err != nil {
				return fmt.Errorf("upsert t_stok_lokasi: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	row := r.pool.QueryRow(ctx, `SELECT `+productSelectWithStock+`
		FROM public.t_produk p
		LEFT JOIN public.t_stok_lokasi sl ON sl.kode_produk = p.kode_produk AND ($2 <> '' AND LOWER(sl.kode_cabang) = LOWER($2))`+stockPameranJoin+`
		WHERE p.kode_produk = $1 LIMIT 1`, code, strings.TrimSpace(in.KodeCabang))
	prod, err := scanProduct(row)
	if err != nil {
		return nil, err
	}
	return &prod, nil
}

func (r *BackofficeRepository) UpdateProductImage(ctx context.Context, kodeProduk, imageURL string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE public.t_produk
		SET image_url = NULLIF($2, '')
		WHERE kode_produk = $1
	`, strings.TrimSpace(kodeProduk), strings.TrimSpace(imageURL))
	return err
}

func (r *BackofficeRepository) SetProductActive(ctx context.Context, kodeProduk string, active bool) error {
	flag := "N"
	if active {
		flag = "Y"
	}
	tag, err := r.pool.Exec(ctx, `UPDATE public.t_produk SET status_aktif = $2 WHERE kode_produk = $1`, strings.TrimSpace(kodeProduk), flag)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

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

func normalizeDiscountTier2Trigger(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "qty_exceeds":
		return "qty_exceeds"
	case "qty_history_quota":
		return "qty_history_quota"
	case "amount_lte":
		return "amount_lte"
	case "amount_gt":
		return "amount_gt"
	default:
		return "none"
	}
}

func normalizeDiscountTier2Mode(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), "override") {
		return "override"
	}
	return "slab"
}

func (r *BackofficeRepository) ListDiscountRules(ctx context.Context) ([]domain.DiscountRule, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			dr.discount_id::bigint,
			COALESCE(dr.discount_name, ''),
			COALESCE(dr.discount_type, 'percentage'),
			(
				SELECT pb.promotion_id::bigint
				FROM public.t_promotion_benefits pb
				WHERE pb.discount_id = dr.discount_id
				ORDER BY pb.benefit_id ASC
				LIMIT 1
			) AS promotion_id,
			COALESCE(dr.discount_value, 0)::float8,
			COALESCE(dr.secondary_discount_value, 0)::float8,
			COALESCE(dr.max_discount_amount, 0)::float8,
			COALESCE(dr.min_purchase_amount, 0)::float8,
			COALESCE(dr.min_quantity, 1),
			dr.max_quantity,
			COALESCE(dr.applies_to, 'all'),
			dr.target_id,
			`+sqlBoolExpr("dr.is_employee_only")+`,
			`+sqlBoolExpr("dr.is_first_purchase")+`,
			dr.discount_code,
			dr.usage_limit,
			COALESCE(dr.used_count, 0),
			COALESCE(dr.customer_group, 'all'),
			COALESCE(dr.discount_day, 'all'),
			COALESCE(dr.is_stackable, true),
			COALESCE(dr.priority, 1),
			`+sqlBoolExpr("dr.is_active")+`,
			dr.discount_start_date,
			dr.discount_end_date,
			dr.discount_start_time::text,
			dr.discount_end_time::text,
			COALESCE(dr.excluded_targets, '[]'::jsonb)::text,
			COALESCE(dr.tier2_trigger_type, 'none'),
			COALESCE(dr.tier2_trigger_value, 0)::float8,
			COALESCE(dr.tier2_apply_mode, 'slab')
		FROM public.t_discount_rules dr
		ORDER BY COALESCE(dr.priority, 1) ASC, dr.discount_id DESC
		LIMIT 150
	`)
	if err != nil {
		return nil, fmt.Errorf("query t_discount_rules: %w", err)
	}
	defer rows.Close()

	rules := make([]domain.DiscountRule, 0)
	for rows.Next() {
		var dr domain.DiscountRule
		var excludedText string
		if err := rows.Scan(
			&dr.DiscountID, &dr.DiscountName, &dr.DiscountType, &dr.PromotionID,
			&dr.DiscountValue, &dr.SecondaryDiscountValue, &dr.MaxDiscountAmount, &dr.MinPurchaseAmount,
			&dr.MinQuantity, &dr.MaxQuantity, &dr.AppliesTo, &dr.TargetID,
			&dr.IsEmployeeOnly, &dr.IsFirstPurchase, &dr.DiscountCode,
			&dr.UsageLimit, &dr.UsedCount, &dr.CustomerGroup,
			&dr.DiscountDay, &dr.IsStackable, &dr.Priority, &dr.IsActive,
			&dr.StartDate, &dr.EndDate, &dr.StartTime, &dr.EndTime, &excludedText,
			&dr.Tier2TriggerType, &dr.Tier2TriggerValue, &dr.Tier2ApplyMode,
		); err != nil {
			return nil, fmt.Errorf("scan t_discount_rules: %w", err)
		}
		if strings.TrimSpace(excludedText) != "" {
			_ = json.Unmarshal([]byte(excludedText), &dr.ExcludedTargets)
		}
		rules = append(rules, dr)
	}
	return rules, rows.Err()
}

func (r *BackofficeRepository) CreateDiscountRule(ctx context.Context, in domain.DiscountRuleUpsertInput, actor string) (*domain.DiscountRule, error) {
	appliesTo := strings.ToLower(strings.TrimSpace(in.AppliesTo))
	if appliesTo == "" {
		appliesTo = "all"
	}
	custGroup := strings.TrimSpace(in.CustomerGroup)
	if custGroup == "" {
		custGroup = "all"
	}
	discDay := strings.TrimSpace(in.DiscountDay)
	if discDay == "" {
		discDay = "all"
	}
	minQty := in.MinQuantity
	if minQty < 1 {
		minQty = 1
	}
	isStackable := true
	if in.IsStackable != nil {
		isStackable = *in.IsStackable
	}
	priority := in.Priority
	if priority <= 0 {
		if appliesTo == "invoice" {
			priority = 2
		} else {
			priority = 1
		}
	}

	excluded := in.ExcludedTargets
	if excluded == nil {
		excluded = []string{}
	}
	excludedJSON, _ := json.Marshal(excluded)

	tier2TriggerType := normalizeDiscountTier2Trigger(in.Tier2TriggerType)
	tier2ApplyMode := normalizeDiscountTier2Mode(in.Tier2ApplyMode)
	tier2TriggerValue := in.Tier2TriggerValue
	if strings.EqualFold(strings.TrimSpace(in.DiscountType), "buy_x_get_y") || in.SecondaryDiscountValue <= 0 {
		tier2TriggerType = "none"
		tier2TriggerValue = 0
		tier2ApplyMode = "slab"
	} else {
		if tier2TriggerType == "none" && (in.IsEmployeeOnly || strings.EqualFold(custGroup, "employee")) {
			tier2TriggerType = "qty_history_quota"
		}
		if (tier2TriggerType == "qty_exceeds" || tier2TriggerType == "qty_history_quota") &&
			tier2TriggerValue <= 0 && in.MaxQuantity != nil && *in.MaxQuantity > 0 {
			tier2TriggerValue = float64(*in.MaxQuantity)
		}
	}

	var id int64
	if in.DiscountID > 0 {
		tag, err := r.pool.Exec(ctx, `
			UPDATE public.t_discount_rules
			SET discount_name            = $2,
			    discount_type            = $3,
			    discount_value           = $4,
			    secondary_discount_value = $5,
			    max_discount_amount      = NULLIF($6::numeric, 0),
			    min_purchase_amount      = NULLIF($7::numeric, 0),
			    min_quantity             = $8,
			    max_quantity             = $9,
			    applies_to               = $10,
			    target_id                = NULLIF($11, ''),
			    is_employee_only         = $12,
			    is_first_purchase        = $13,
			    discount_code            = NULLIF($14, ''),
			    usage_limit              = $15,
			    customer_group           = $16,
			    discount_day             = $17,
			    is_stackable             = $18,
			    priority                 = $19,
			    discount_start_date      = NULLIF($20, '')::date,
			    discount_end_date        = NULLIF($21, '')::date,
			    discount_start_time      = NULLIF($22, '')::time,
			    discount_end_time        = NULLIF($23, '')::time,
			    excluded_targets         = $24::jsonb,
			    tier2_trigger_type       = $25,
			    tier2_trigger_value      = $26,
			    tier2_apply_mode         = $27,
			    is_active                = $28,
			    updated_by               = $29,
			    updated_at               = NOW()
			WHERE discount_id = $1
		`,
			in.DiscountID,
			strings.TrimSpace(in.DiscountName),
			strings.TrimSpace(in.DiscountType),
			in.DiscountValue,
			in.SecondaryDiscountValue,
			in.MaxDiscountAmount,
			in.MinPurchaseAmount,
			minQty,
			in.MaxQuantity,
			appliesTo,
			strings.TrimSpace(in.TargetID),
			in.IsEmployeeOnly,
			in.IsFirstPurchase,
			strings.TrimSpace(in.DiscountCode),
			in.UsageLimit,
			custGroup,
			discDay,
			isStackable,
			priority,
			strings.TrimSpace(in.StartDate),
			strings.TrimSpace(in.EndDate),
			strings.TrimSpace(in.StartTime),
			strings.TrimSpace(in.EndTime),
			string(excludedJSON),
			tier2TriggerType,
			tier2TriggerValue,
			tier2ApplyMode,
			in.IsActive,
			truncateString(actor, 50),
		)
		if err != nil {
			return nil, fmt.Errorf("update t_discount_rules: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil, domain.ErrNotFound
		}
		id = in.DiscountID
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_discount_rules (
				discount_name, discount_type, discount_value, secondary_discount_value,
				max_discount_amount, min_purchase_amount, min_quantity, max_quantity,
				applies_to, target_id, is_employee_only, is_first_purchase, discount_code,
				usage_limit, customer_group, discount_day, is_stackable, priority,
				discount_start_date, discount_end_date, discount_start_time, discount_end_time,
				excluded_targets, tier2_trigger_type, tier2_trigger_value, tier2_apply_mode,
				is_active, created_by
			)
			VALUES (
				$1, $2, $3, $4,
				NULLIF($5::numeric, 0), NULLIF($6::numeric, 0), $7, $8,
				$9, NULLIF($10, ''), $11, $12, NULLIF($13, ''),
				$14, $15, $16, $17, $18,
				NULLIF($19, '')::date, NULLIF($20, '')::date, NULLIF($21, '')::time, NULLIF($22, '')::time,
				$23::jsonb, $24, $25, $26,
				$27, $28
			)
			RETURNING discount_id
		`,
			strings.TrimSpace(in.DiscountName),
			strings.TrimSpace(in.DiscountType),
			in.DiscountValue,
			in.SecondaryDiscountValue,
			in.MaxDiscountAmount,
			in.MinPurchaseAmount,
			minQty,
			in.MaxQuantity,
			appliesTo,
			strings.TrimSpace(in.TargetID),
			in.IsEmployeeOnly,
			in.IsFirstPurchase,
			strings.TrimSpace(in.DiscountCode),
			in.UsageLimit,
			custGroup,
			discDay,
			isStackable,
			priority,
			strings.TrimSpace(in.StartDate),
			strings.TrimSpace(in.EndDate),
			strings.TrimSpace(in.StartTime),
			strings.TrimSpace(in.EndTime),
			string(excludedJSON),
			tier2TriggerType,
			tier2TriggerValue,
			tier2ApplyMode,
			in.IsActive,
			truncateString(actor, 50),
		).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_discount_rules: %w", err)
		}
	}

	return &domain.DiscountRule{
		DiscountID:             id,
		DiscountName:           strings.TrimSpace(in.DiscountName),
		DiscountType:           strings.TrimSpace(in.DiscountType),
		DiscountValue:          in.DiscountValue,
		SecondaryDiscountValue: in.SecondaryDiscountValue,
		MaxDiscountAmount:      in.MaxDiscountAmount,
		MinPurchaseAmount:      in.MinPurchaseAmount,
		MinQuantity:            minQty,
		MaxQuantity:            in.MaxQuantity,
		AppliesTo:              appliesTo,
		IsEmployeeOnly:         in.IsEmployeeOnly,
		IsFirstPurchase:        in.IsFirstPurchase,
		CustomerGroup:          custGroup,
		DiscountDay:            discDay,
		IsStackable:            isStackable,
		Priority:               priority,
		IsActive:               in.IsActive,
		ExcludedTargets:        excluded,
		Tier2TriggerType:       tier2TriggerType,
		Tier2TriggerValue:      tier2TriggerValue,
		Tier2ApplyMode:         tier2ApplyMode,
	}, nil
}

func (r *BackofficeRepository) ToggleDiscountRule(ctx context.Context, discountID int64, active bool) error {
	tag, err := r.pool.Exec(ctx, `UPDATE public.t_discount_rules SET is_active = $2, updated_at = NOW() WHERE discount_id = $1`, discountID, active)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// const sqlEventOngoingExpr = `(
// 	COALESCE(t_event.is_active, true) = true
// 	AND t_event.event_closed_at IS NULL
// 	AND COALESCE(t_event.event_end_date, t_event.event_start_date) >= (NOW() AT TIME ZONE 'Asia/Jakarta')::date
// 	AND LOWER(COALESCE(t_event.event_status, 'Aktif')) NOT IN ('closed', 'selesai', 'batal', 'cancelled', 'nonaktif')
// )`

// const sqlEventLiveNowExpr = `(
// 	` + sqlEventOngoingExpr + `
// 	AND (t_event.event_start_date IS NULL OR t_event.event_start_date <= (NOW() AT TIME ZONE 'Asia/Jakarta')::date)
// 	AND (
// 		COALESCE(t_event.is_all_day, true) = true
// 		OR (
// 			(t_event.event_start_time IS NULL OR (NOW() AT TIME ZONE 'Asia/Jakarta')::time >= t_event.event_start_time)
// 			AND (t_event.event_end_time IS NULL OR (NOW() AT TIME ZONE 'Asia/Jakarta')::time <= t_event.event_end_time)
// 		)
// 	)
// )`

func (r *BackofficeRepository) ListEvents(ctx context.Context, ongoingOnly bool) ([]domain.EventItem, error) {
	whereClause := ""
	if ongoingOnly {
		whereClause = "WHERE " + sqlEventOngoingExpr
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			t_event.event_id,
			COALESCE(BTRIM(t_event.kode_event), ''),
			COALESCE(t_event.nama_event, ''),
			t_event.event_desc,
			t_event.event_start_date,
			t_event.event_end_date,
			COALESCE(t_event.is_all_day, true),
			TO_CHAR(t_event.event_start_time, 'HH24:MI'),
			TO_CHAR(t_event.event_end_time, 'HH24:MI'),
			t_event.event_closed_at,
			COALESCE(t_event.is_active, true),
			`+sqlBoolExpr("t_event.is_current_event")+`,
			`+sqlEventOngoingExpr+` AS is_ongoing,
			`+sqlEventLiveNowExpr+` AS is_live_now,
			COALESCE(t_event.event_status, 'Aktif'),
			t_event.cancel_reason,
			t_event.event_sls_id,
			c.nama_customer,
			s.pic_type,
			COALESCE(t_event.event_sls_comm_prctg, 0)::float8,
			COALESCE((
				SELECT ARRAY_AGG(DISTINCT ep.promotion_id ORDER BY ep.promotion_id)
				FROM public.t_event_promotion ep
				WHERE ep.event_id = t_event.event_id
			), ARRAY[]::bigint[])
		FROM public.t_event
		LEFT JOIN public.t_sales s ON s.sales_id = t_event.event_sls_id
		LEFT JOIN public.t_customer c ON c.customer_id = s.customer_id
		`+whereClause+`
		ORDER BY `+sqlEventLiveNowExpr+` DESC, `+sqlEventOngoingExpr+` DESC,
		         t_event.event_start_date DESC NULLS LAST, t_event.event_start_time ASC NULLS FIRST, t_event.event_id DESC
		LIMIT 200
	`)
	if err != nil {
		return nil, fmt.Errorf("list t_event: %w", err)
	}
	defer rows.Close()

	items := make([]domain.EventItem, 0)
	for rows.Next() {
		var ev domain.EventItem
		if err := rows.Scan(
			&ev.EventID, &ev.KodeEvent, &ev.NamaEvent, &ev.EventDesc,
			&ev.EventStartDate, &ev.EventEndDate,
			&ev.IsAllDay, &ev.EventStartTime, &ev.EventEndTime,
			&ev.EventClosedAt, &ev.IsActive, &ev.IsCurrentEvent,
			&ev.IsOngoing, &ev.IsLiveNow,
			&ev.EventStatus, &ev.CancelReason,
			&ev.EventSalesID, &ev.PICName, &ev.PICType,
			&ev.CommPercentage, &ev.PromotionIDs,
		); err != nil {
			return nil, fmt.Errorf("scan t_event: %w", err)
		}
		if ev.PromotionIDs == nil {
			ev.PromotionIDs = []int64{}
		}
		items = append(items, ev)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) CreateEvent(ctx context.Context, in domain.EventUpsertInput, actor string) (*domain.EventItem, error) {
	kode := strings.TrimSpace(in.KodeEvent)
	nama := strings.TrimSpace(in.NamaEvent)
	if kode == "" || nama == "" {
		return nil, fmt.Errorf("%w: kode_event dan nama_event wajib diisi", domain.ErrInvalidInput)
	}

	isAllDay := true
	if in.IsAllDay != nil {
		isAllDay = *in.IsAllDay
	}
	startTime := strings.TrimSpace(in.EventStartTime)
	endTime := strings.TrimSpace(in.EventEndTime)
	if isAllDay {
		startTime = ""
		endTime = ""
	} else {
		if startTime == "" || endTime == "" {
			return nil, fmt.Errorf("%w: jam mulai dan jam selesai wajib diisi untuk event dengan sesi waktu tertentu", domain.ErrInvalidInput)
		}
		if endTime <= startTime {
			return nil, fmt.Errorf("%w: jam selesai (%s) harus lebih besar dari jam mulai (%s)", domain.ErrInvalidInput, endTime, startTime)
		}
	}

	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	status := strings.TrimSpace(in.EventStatus)
	if !isActive {
		if status == "" || strings.EqualFold(status, "aktif") {
			status = "Batal"
		}
	} else if status == "" || strings.EqualFold(status, "batal") || strings.EqualFold(status, "nonaktif") || strings.EqualFold(status, "closed") {
		status = "Aktif"
	}

	var picSalesID *int64
	if in.EventSalesID != nil && *in.EventSalesID > 0 {
		v := *in.EventSalesID
		picSalesID = &v
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.EventID > 0 {
			savedID = in.EventID
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_event
				SET kode_event           = $2,
				    nama_event           = $3,
				    event_desc           = NULLIF($4, ''),
				    event_start_date     = NULLIF($5, '')::date,
				    event_end_date       = NULLIF($6, '')::date,
				    is_all_day           = $7,
				    event_start_time     = NULLIF($8, '')::time,
				    event_end_time       = NULLIF($9, '')::time,
				    event_sls_id         = $10,
				    is_active            = $11,
				    is_current_event     = $12,
				    event_status         = $13,
				    event_closed_at      = CASE WHEN $11 THEN NULL ELSE COALESCE(event_closed_at, NOW()) END,
				    cancel_reason        = CASE WHEN $11 THEN NULL ELSE NULLIF($14, '') END,
				    event_sls_comm_prctg = $15,
				    updated_by           = $16,
				    updated_at           = NOW()
				WHERE event_id = $1
			`,
				in.EventID, kode, nama, strings.TrimSpace(in.EventDesc),
				strings.TrimSpace(in.EventStartDate), strings.TrimSpace(in.EventEndDate),
				isAllDay, startTime, endTime, picSalesID,
				isActive, in.IsCurrentEvent, status, strings.TrimSpace(in.CancelReason),
				in.CommPercentage, truncateString(actor, 50),
			)
			if err != nil {
				return fmt.Errorf("update t_event: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
		} else {
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_event (
					kode_event, nama_event, event_desc,
					event_start_date, event_end_date,
					is_all_day, event_start_time, event_end_time,
					event_sls_id, is_active, is_current_event,
					event_status, event_closed_at, cancel_reason,
					event_sls_comm_prctg, created_by, created_at
				)
				VALUES (
					$1, $2, NULLIF($3, ''),
					NULLIF($4, '')::date, NULLIF($5, '')::date,
					$6, NULLIF($7, '')::time, NULLIF($8, '')::time,
					$9, $10, $11,
					$12, CASE WHEN $10 THEN NULL ELSE NOW() END, CASE WHEN $10 THEN NULL ELSE NULLIF($13, '') END,
					$14, $15, NOW()
				)
				RETURNING event_id
			`,
				kode, nama, strings.TrimSpace(in.EventDesc),
				strings.TrimSpace(in.EventStartDate), strings.TrimSpace(in.EventEndDate),
				isAllDay, startTime, endTime,
				picSalesID, isActive, in.IsCurrentEvent,
				status, strings.TrimSpace(in.CancelReason),
				in.CommPercentage, truncateString(actor, 50),
			).Scan(&savedID); err != nil {
				return fmt.Errorf("insert t_event: %w", err)
			}
		}

		// Sinkronisasi Many-to-Many promo terikat di t_event_promotion
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_event_promotion WHERE event_id = $1`, savedID); err != nil {
			return fmt.Errorf("clear t_event_promotion: %w", err)
		}
		for _, pid := range in.PromotionIDs {
			if pid <= 0 {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_event_promotion (event_id, event_code, promotion_id, created_by, created_at)
				VALUES ($1, $2, $3, $4, NOW())
				ON CONFLICT (event_id, promotion_id) DO NOTHING
			`, savedID, kode, pid, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_event_promotion (%d): %w", pid, err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListEvents(ctx, false)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].EventID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) SetEventActive(ctx context.Context, eventID int64, active bool, cancelReason, actor string) error {
	status := "Aktif"
	if !active {
		status = "Batal"
	}
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_event
		SET is_active       = $2,
		    event_status    = $3,
		    event_closed_at = CASE WHEN $2 THEN NULL ELSE NOW() END,
		    cancel_reason   = CASE WHEN $2 THEN NULL ELSE NULLIF($4, '') END,
		    updated_by      = $5,
		    updated_at      = NOW()
		WHERE event_id = $1
	`, eventID, active, status, strings.TrimSpace(cancelReason), truncateString(actor, 50))
	if err != nil {
		return fmt.Errorf("set event active: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *BackofficeRepository) GetOrgHierarchy(ctx context.Context) (*domain.OrgHierarchyResult, error) {
	res := &domain.OrgHierarchyResult{
		Tenants:  []domain.OrgTenantOption{},
		Entities: []domain.OrgEntityOption{},
		Branches: []domain.OrgBranchOption{},
		Outlets:  []domain.OrgOutletOption{},
	}

	if rows, err := r.pool.Query(ctx, `
		SELECT tenant_id, COALESCE(tenant_code, ''), COALESCE(tenant_name, '')
		FROM public.t_org_tenant
		WHERE `+sqlBoolExpr("is_active")+`
		ORDER BY tenant_name ASC
	`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var t domain.OrgTenantOption
			if rows.Scan(&t.TenantID, &t.TenantCode, &t.TenantName) == nil {
				res.Tenants = append(res.Tenants, t)
			}
		}
	}

	if rows, err := r.pool.Query(ctx, `
		SELECT entity_id, tenant_id, COALESCE(entity_code, ''), COALESCE(entity_name, '')
		FROM public.t_org_entity
		WHERE `+sqlBoolExpr("is_active")+`
		ORDER BY entity_name ASC
	`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var e domain.OrgEntityOption
			if rows.Scan(&e.EntityID, &e.TenantID, &e.EntityCode, &e.EntityName) == nil {
				res.Entities = append(res.Entities, e)
			}
		}
	}

	if rows, err := r.pool.Query(ctx, `
		SELECT branch_id, entity_id, COALESCE(branch_code, ''), COALESCE(branch_name, '')
		FROM public.t_org_branch
		WHERE `+sqlBoolExpr("is_active")+`
		ORDER BY branch_name ASC
	`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var b domain.OrgBranchOption
			if rows.Scan(&b.BranchID, &b.EntityID, &b.BranchCode, &b.BranchName) == nil {
				res.Branches = append(res.Branches, b)
			}
		}
	}

	if rows, err := r.pool.Query(ctx, `
		SELECT outlet_id, branch_id, COALESCE(outlet_code, ''), COALESCE(outlet_name, '')
		FROM public.t_org_outlet
		WHERE `+sqlBoolExpr("is_active")+`
		ORDER BY outlet_name ASC
	`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var o domain.OrgOutletOption
			if rows.Scan(&o.OutletID, &o.BranchID, &o.OutletCode, &o.OutletName) == nil {
				res.Outlets = append(res.Outlets, o)
			}
		}
	}

	return res, nil
}

func (r *BackofficeRepository) ListUserScopes(ctx context.Context, userID int64) ([]domain.UserScopeDetail, error) {
	query := fmt.Sprintf(`
		SELECT
			s.scope_id,
			%s,
			s.tenant_id,
			COALESCE(t.tenant_name, '-'),
			s.entity_id,
			COALESCE(e.entity_name, '- SEMUA ENTITY -'),
			s.branch_id,
			COALESCE(b.branch_name, '- SEMUA BRANCH -'),
			s.outlet_id,
			COALESCE(o.outlet_name, '- SEMUA OUTLET -'),
			s.role_id,
			COALESCE(rl.role_name, '-')
		FROM public.t_user_scope s
		LEFT JOIN public.t_org_tenant t ON s.tenant_id = t.tenant_id
		LEFT JOIN public.t_org_entity e ON s.entity_id = e.entity_id
		LEFT JOIN public.t_org_branch b ON s.branch_id = b.branch_id
		LEFT JOIN public.t_org_outlet o ON s.outlet_id = o.outlet_id
		LEFT JOIN public.t_user_role rl ON s.role_id = rl.role_id
		WHERE BTRIM(s.user_id::text) = $1
		ORDER BY t.tenant_name ASC NULLS FIRST, e.entity_name ASC NULLS FIRST, b.branch_name ASC NULLS FIRST, s.scope_id ASC
	`, sqlInt64Expr("s.user_id"))

	rows, err := r.pool.Query(ctx, query, strconv.FormatInt(userID, 10))
	if err != nil {
		return nil, fmt.Errorf("list user scopes: %w", err)
	}
	defer rows.Close()

	items := make([]domain.UserScopeDetail, 0)
	for rows.Next() {
		var item domain.UserScopeDetail
		if err := rows.Scan(
			&item.ScopeID, &item.UserID,
			&item.TenantID, &item.TenantName,
			&item.EntityID, &item.EntityName,
			&item.BranchID, &item.BranchName,
			&item.OutletID, &item.OutletName,
			&item.RoleID, &item.RoleName,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func isSixDigitPin(pin string) bool {
	if len(pin) != 6 {
		return false
	}
	for i := 0; i < len(pin); i++ {
		if pin[i] < '0' || pin[i] > '9' {
			return false
		}
	}
	return true
}

func (r *BackofficeRepository) ListUsers(ctx context.Context) ([]domain.BackofficeUserRow, error) {
	query := fmt.Sprintf(`
		WITH scope_agg AS (
			SELECT
				BTRIM(s.user_id::text) AS uid_key,
				COUNT(*)::int AS scope_count,
				STRING_AGG(
					DISTINCT COALESCE(o.outlet_name, b.branch_name, e.entity_name, t.tenant_name, 'Global'),
					', '
				) AS scope_summary
			FROM public.t_user_scope s
			LEFT JOIN public.t_org_tenant t ON s.tenant_id = t.tenant_id
			LEFT JOIN public.t_org_entity e ON s.entity_id = e.entity_id
			LEFT JOIN public.t_org_branch b ON s.branch_id = b.branch_id
			LEFT JOIN public.t_org_outlet o ON s.outlet_id = o.outlet_id
			GROUP BY BTRIM(s.user_id::text)
		)
		SELECT
			%s,
			u.user_name,
			COALESCE(NULLIF(u.full_name, ''), u.name),
			u.email,
			u.phone,
			%s,
			u.role_id,
			COALESCE(r.role_name, '-'),
			u.user_scope_level,
			(u.pin_code IS NOT NULL AND BTRIM(u.pin_code) <> ''),
			COALESCE(sa.scope_count, 0),
			COALESCE(sa.scope_summary, ''),
			u.branch_id,
			u.outlet_id,
			COALESCE(u.is_login, false),
			CASE WHEN u.last_login IS NOT NULL THEN TO_CHAR(u.last_login AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') ELSE NULL END,
			u.last_login_terminal
		FROM public.t_user u
		LEFT JOIN public.t_user_role r ON r.role_id = u.role_id
		LEFT JOIN scope_agg sa ON sa.uid_key = BTRIM(u.user_id::text)
		ORDER BY u.user_name ASC
	`, sqlInt64Expr("u.user_id"), sqlBoolExpr("u.active"))

	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.BackofficeUserRow, 0)
	for rows.Next() {
		var u domain.BackofficeUserRow
		if err := rows.Scan(
			&u.UserID, &u.UserName, &u.FullName, &u.Email, &u.Phone,
			&u.Active, &u.RoleID, &u.RoleName, &u.UserScopeLevel,
			&u.HasPin, &u.ScopeCount, &u.ScopeSummary,
			&u.BranchID, &u.OutletID, &u.IsLogin, &u.LastLogin, &u.LastLoginTerminal,
		); err != nil {
			return nil, err
		}
		items = append(items, u)
	}
	return items, rows.Err()
}

// UpsertUser ports frmMasterUser.vb bt_Save_Data atomically (t_user + t_user_scope + derived user_scope_level).
func (r *BackofficeRepository) UpsertUser(ctx context.Context, in domain.BackofficeUserUpsertInput, actor string) (*domain.BackofficeUserRow, error) {
	uname := clampUTF8(strings.TrimSpace(in.UserName), 30)
	fullName := clampUTF8(strings.TrimSpace(in.FullName), 50)
	shortName := clampUTF8(fullName, 45)
	email := clampUTF8(strings.TrimSpace(in.Email), 50)
	phone := clampUTF8(strings.TrimSpace(in.Phone), 15)
	if uname == "" || fullName == "" {
		return nil, fmt.Errorf("%w: username dan nama lengkap wajib diisi", domain.ErrInvalidInput)
	}
	if in.UserID == 0 && strings.ContainsAny(uname, " \t\r\n") {
		return nil, fmt.Errorf("%w: username tidak boleh mengandung spasi", domain.ErrInvalidInput)
	}

	pin := strings.TrimSpace(in.PinCode)
	if !in.ClearPin && pin != "" && !isSixDigitPin(pin) {
		return nil, fmt.Errorf("%w: PIN harus tepat 6 digit angka (0-9)", domain.ErrInvalidInput)
	}

	var hashStr string
	if pw := strings.TrimSpace(in.Password); pw != "" {
		if len(pw) < 4 {
			return nil, fmt.Errorf("%w: password minimal 4 karakter", domain.ErrInvalidInput)
		}
		b, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
		if err != nil {
			return nil, err
		}
		hashStr = string(b)
	}

	activeFlag := "0"
	if in.Active {
		activeFlag = "1"
	}

	// Derive primary hierarchy & user_scope_level from scopes[0] (frmMasterUser.vb:481-520)
	primaryRole := in.RoleID
	var primaryTenant *int64
	var primaryEntity *int64
	primaryBranch := in.BranchID
	primaryOutlet := in.OutletID
	scopeLevel := "OUTLET"

	if len(in.Scopes) > 0 {
		s0 := in.Scopes[0]
		if s0.RoleID > 0 {
			rID := s0.RoleID
			primaryRole = &rID
		}
		if s0.TenantID > 0 {
			tID := s0.TenantID
			primaryTenant = &tID
		}
		hasEntity := s0.EntityID != nil && *s0.EntityID > 0
		hasBranch := s0.BranchID != nil && *s0.BranchID > 0
		hasOutlet := s0.OutletID != nil && *s0.OutletID > 0
		if hasEntity {
			primaryEntity = s0.EntityID
		} else {
			primaryEntity = nil
		}
		if hasBranch {
			primaryBranch = s0.BranchID
		} else {
			primaryBranch = nil
		}
		if hasOutlet {
			primaryOutlet = s0.OutletID
		} else {
			primaryOutlet = nil
		}

		switch {
		case !hasEntity:
			scopeLevel = "TENANT"
		case !hasBranch:
			scopeLevel = "ENTITY"
		case !hasOutlet:
			scopeLevel = "BRANCH"
		default:
			scopeLevel = "OUTLET"
		}
	}

	var savedUserID int64
	var hasPinAfter bool
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.UserID > 0 {
			savedUserID = in.UserID
			uidStr := strconv.FormatInt(in.UserID, 10)
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_user
				SET name = $2,
				    full_name = $3,
				    email = NULLIF($4, ''),
				    phone = NULLIF($5, ''),
				    password_hash = CASE WHEN $6::text <> '' THEN $6::text ELSE password_hash END,
				    password = CASE WHEN $6::text <> '' THEN LEFT($6::text, 60) ELSE password END,
				    pin_code = CASE
				        WHEN $8::boolean THEN NULL
				        WHEN $7::text <> '' THEN LEFT($7::text, 6)
				        ELSE pin_code
				    END,
				    role_id = $9,
				    tenant_id = COALESCE($10, tenant_id),
				    entity_id = $11,
				    branch_id = $12,
				    outlet_id = $13,
				    user_scope_level = $14,
				    active = $15,
				    updated_by = $16,
				    updated_at = NOW()
				WHERE BTRIM(user_id::text) = $1
			`, uidStr, shortName, fullName, email, phone,
				hashStr, pin, in.ClearPin, primaryRole, primaryTenant, primaryEntity, primaryBranch, primaryOutlet,
				scopeLevel, activeFlag, truncateString(actor, 50))
			if err != nil {
				return fmt.Errorf("update t_user: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
			_ = tx.QueryRow(ctx, `SELECT (pin_code IS NOT NULL AND BTRIM(pin_code) <> '') FROM public.t_user WHERE BTRIM(user_id::text) = $1`, uidStr).Scan(&hasPinAfter)
		} else {
			if hashStr == "" {
				return fmt.Errorf("%w: password wajib diisi untuk user baru", domain.ErrInvalidInput)
			}

			// Prevent duplicate username
			var dup bool
			_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_user WHERE LOWER(user_name) = LOWER($1))`, uname).Scan(&dup)
			if dup {
				return fmt.Errorf("%w: username %q sudah digunakan", domain.ErrInvalidInput, uname)
			}

			var nextID int64
			_ = tx.QueryRow(ctx, `SELECT COALESCE(MAX(`+sqlInt64Expr("user_id")+`), 0) + 1 FROM public.t_user`).Scan(&nextID)
			savedUserID = nextID
			nextIDStr := strconv.FormatInt(nextID, 10)
			if in.ClearPin {
				pin = ""
			}
			hasPinAfter = pin != ""

			_, err := tx.Exec(ctx, `
				INSERT INTO public.t_user (
					user_id, user_name, name, full_name, email, phone,
					password, password_hash, pin_code,
					role_id, tenant_id, entity_id, branch_id, outlet_id,
					user_scope_level, pameran_id, active, is_login, created_by, created_at
				)
				VALUES (
					$1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''),
					LEFT($7::text, 60), $7::text, NULLIF($8, ''),
					$9, $10, $11, $12, $13,
					$14, (SELECT pameran_id FROM public.t_pameran WHERE `+sqlBoolExpr("is_current_event")+` LIMIT 1),
					$15, false, $16, NOW()
				)
			`, nextIDStr, uname, shortName, fullName, email, phone,
				hashStr, pin, primaryRole, primaryTenant, primaryEntity, primaryBranch, primaryOutlet,
				scopeLevel, activeFlag, truncateString(actor, 50))
			if err != nil {
				return fmt.Errorf("insert t_user: %w", err)
			}
		}

		// Replace t_user_scope rows atomically when requested (or when scopes are provided)
		if in.ReplaceScopes || len(in.Scopes) > 0 {
			if _, err := tx.Exec(ctx, `DELETE FROM public.t_user_scope WHERE BTRIM(user_id::text) = $1`, strconv.FormatInt(savedUserID, 10)); err != nil {
				return fmt.Errorf("clear t_user_scope: %w", err)
			}
			for _, sc := range in.Scopes {
				var entPtr, brPtr, outPtr *int64
				if sc.EntityID != nil && *sc.EntityID > 0 {
					entPtr = sc.EntityID
				}
				if sc.BranchID != nil && *sc.BranchID > 0 {
					brPtr = sc.BranchID
				}
				if sc.OutletID != nil && *sc.OutletID > 0 {
					outPtr = sc.OutletID
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.t_user_scope (user_id, tenant_id, entity_id, branch_id, outlet_id, role_id, created_by, created_at)
					VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
				`, savedUserID, sc.TenantID, entPtr, brPtr, outPtr, sc.RoleID, truncateString(actor, 50)); err != nil {
					return fmt.Errorf("insert t_user_scope: %w", err)
				}
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &domain.BackofficeUserRow{
		UserID:         savedUserID,
		UserName:       uname,
		FullName:       &fullName,
		Active:         in.Active,
		RoleID:         primaryRole,
		UserScopeLevel: &scopeLevel,
		HasPin:         hasPinAfter,
		ScopeCount:     len(in.Scopes),
	}, nil
}

// SetUserStatus quickly activates or deactivates a user without touching scopes or credentials.
func (r *BackofficeRepository) SetUserStatus(ctx context.Context, userID int64, active bool, actor string) error {
	uidStr := strconv.FormatInt(userID, 10)
	var uname string
	if err := r.pool.QueryRow(ctx, `SELECT user_name FROM public.t_user WHERE BTRIM(user_id::text) = $1 LIMIT 1`, uidStr).Scan(&uname); err != nil {
		if err == pgx.ErrNoRows {
			return domain.ErrNotFound
		}
		return err
	}
	if !active && strings.EqualFold(strings.TrimSpace(uname), "admin") {
		return fmt.Errorf("%w: user ADMIN tidak boleh dinonaktifkan", domain.ErrForbidden)
	}
	flag := "0"
	if active {
		flag = "1"
	}
	_, err := r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET active = $2, updated_by = $3, updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, uidStr, flag, truncateString(actor, 50))
	if err != nil {
		return fmt.Errorf("set user status: %w", err)
	}
	return nil
}

// ResetUserCredentials resets a user's password and/or 6-digit PIN without modifying scopes or profile.
func (r *BackofficeRepository) ResetUserCredentials(ctx context.Context, userID int64, in domain.BackofficeUserResetCredentialsInput, actor string) (bool, error) {
	pw := strings.TrimSpace(in.Password)
	pin := strings.TrimSpace(in.PinCode)
	if pw == "" && pin == "" && !in.ClearPin {
		return false, fmt.Errorf("%w: isi password baru, PIN 6 digit baru, atau pilih hapus PIN", domain.ErrInvalidInput)
	}
	if pw != "" && len(pw) < 4 {
		return false, fmt.Errorf("%w: password baru minimal 4 karakter", domain.ErrInvalidInput)
	}
	if !in.ClearPin && pin != "" && !isSixDigitPin(pin) {
		return false, fmt.Errorf("%w: PIN harus tepat 6 digit angka (0-9)", domain.ErrInvalidInput)
	}

	var hashStr string
	if pw != "" {
		b, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
		if err != nil {
			return false, err
		}
		hashStr = string(b)
	}

	uidStr := strconv.FormatInt(userID, 10)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_user
		SET password_hash = CASE WHEN $2::text <> '' THEN $2::text ELSE password_hash END,
		    password = CASE WHEN $2::text <> '' THEN LEFT($2::text, 60) ELSE password END,
		    pin_code = CASE
		        WHEN $4::boolean THEN NULL
		        WHEN $3::text <> '' THEN LEFT($3::text, 6)
		        ELSE pin_code
		    END,
		    updated_by = $5,
		    updated_at = NOW()
		WHERE BTRIM(user_id::text) = $1
	`, uidStr, hashStr, pin, in.ClearPin, truncateString(actor, 50))
	if err != nil {
		return false, fmt.Errorf("reset user credentials: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return false, domain.ErrNotFound
	}
	var hasPin bool
	_ = r.pool.QueryRow(ctx, `SELECT (pin_code IS NOT NULL AND BTRIM(pin_code) <> '') FROM public.t_user WHERE BTRIM(user_id::text) = $1`, uidStr).Scan(&hasPin)
	return hasPin, nil
}

// GetUserRoleID returns numeric role_id for a user (used by strict Role Isolation checks, README §3).
func (r *BackofficeRepository) GetUserRoleID(ctx context.Context, userID int64) (int64, error) {
	var roleID int64
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(role_id, 0)
		FROM public.t_user
		WHERE BTRIM(user_id::text) = $1
		LIMIT 1
	`, strconv.FormatInt(userID, 10)).Scan(&roleID)
	if err != nil {
		if err == pgx.ErrNoRows {
			return 0, domain.ErrNotFound
		}
		return 0, err
	}
	return roleID, nil
}

// DeleteUser ports frmMasterUser.vb bt_Delete_Data (protects 'admin' and deletes t_user_scope + t_user atomically).
func (r *BackofficeRepository) DeleteUser(ctx context.Context, userID int64) error {
	uidStr := strconv.FormatInt(userID, 10)
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var uname string
		if err := tx.QueryRow(ctx, `SELECT user_name FROM public.t_user WHERE BTRIM(user_id::text) = $1 FOR UPDATE`, uidStr).Scan(&uname); err != nil {
			if err == pgx.ErrNoRows {
				return domain.ErrNotFound
			}
			return err
		}
		if strings.EqualFold(strings.TrimSpace(uname), "admin") {
			return fmt.Errorf("%w: user ADMIN tidak boleh dihapus", domain.ErrForbidden)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_user_scope WHERE BTRIM(user_id::text) = $1`, uidStr); err != nil {
			return fmt.Errorf("delete t_user_scope: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_user WHERE BTRIM(user_id::text) = $1`, uidStr); err != nil {
			return fmt.Errorf("delete t_user: %w", err)
		}
		return nil
	})
}

func (r *BackofficeRepository) ListRoles(ctx context.Context) ([]domain.UserRole, error) {
	query := fmt.Sprintf(`
		SELECT
			role_id, COALESCE(role_name, ''), COALESCE(description, ''),
			COALESCE(access_mode, 'BOTH'), COALESCE(default_landing, 'POS'),
			%s, %s, %s, %s, %s, %s, %s, %s, %s
		FROM public.t_user_role
		ORDER BY role_id ASC
	`,
		sqlBoolExpr("can_cancel_transaction"),
		sqlBoolExpr("can_edit_transaction"),
		sqlBoolExpr("can_give_discount"),
		sqlBoolExpr("can_issue_refund"),
		sqlBoolExpr("can_manage_inventory"),
		sqlBoolExpr("can_manage_users"),
		sqlBoolExpr("can_view_reports"),
		sqlBoolExpr("can_override_price"),
		sqlBoolExpr("can_process_membership"),
	)
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	roles := make([]domain.UserRole, 0)
	for rows.Next() {
		var rl domain.UserRole
		if err := rows.Scan(
			&rl.RoleID, &rl.RoleName, &rl.Description,
			&rl.AccessMode, &rl.DefaultLanding,
			&rl.CanCancelTransaction, &rl.CanEditTransaction, &rl.CanGiveDiscount,
			&rl.CanIssueRefund, &rl.CanManageInventory, &rl.CanManageUsers,
			&rl.CanViewReports, &rl.CanOverridePrice, &rl.CanProcessMembership,
		); err != nil {
			return nil, err
		}
		rl.AccessMode, rl.DefaultLanding = domain.NormalizeRolePortalMode(rl.RoleID, rl.AccessMode, rl.DefaultLanding)
		roles = append(roles, rl)
	}
	return roles, rows.Err()
}

func presetFormsForRole(preset string) []string {
	switch strings.ToLower(strings.TrimSpace(preset)) {
	case "gudang":
		return []string{
			"frmproduk", "frmprinttagprice", "frmmasterkategori", "frmmastersuplier",
			"frmpembelian", "frmstokopname", "frmmasterpaket", "frmmasterpaketbundling",
			"frmreportstok", "frmhistorystok", "frmchangepassword",
		}
	case "kasir":
		return []string{
			"frmpenjualanpameran", "frmsettinghardware", "frmchangepassword",
		}
	case "finance":
		return []string{
			"frmdashboard", "frmreportpenjualan", "frmreportprofit", "frmreportstok", "frmhistorystok",
			"frmpenjualanpameran", "frmpembelian", "frmreturpameran",
			"frmmasterbank", "frmsettingpayment", "frmchangepassword",
		}
	case "supervisor":
		return []string{
			"frmdashboard", "frmproduk", "frmprinttagprice", "frmmasterkategori", "frmmastermember",
			"frmmastersuplier", "frmmasterwiraniaga", "frmmasterbank", "frmsettingpayment",
			"frmmasterpromosinew", "frmmasterevent",
			"frmpenjualanpameran", "frmpembelian", "frmreturpameran", "frmstokopname", "frmmasterpaket", "frmmasterpaketbundling",
			"frmreportpenjualan", "frmreportprofit", "frmreportstok", "frmhistorystok",
			"frmsettinghardware", "frmsettingcfd", "frmchangepassword",
		}
	default:
		return nil
	}
}

// UpsertRole creates a new custom role (e.g. Gudang, Supervisor, Finance) or updates an existing role in public.t_user_role.
// Enforces README §3 Role Isolation: role_id = 99 is strictly reserved for Developer.
func (r *BackofficeRepository) UpsertRole(ctx context.Context, in domain.RoleUpsertInput, callerIsDev bool, actor string) (*domain.UserRole, error) {
	roleName := clampUTF8(strings.TrimSpace(in.RoleName), 30)
	if roleName == "" {
		return nil, fmt.Errorf("%w: nama role wajib diisi", domain.ErrInvalidInput)
	}
	if in.RoleID == domain.RoleIDDeveloper && !callerIsDev {
		return nil, domain.ErrForbidden
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Prevent duplicate role_name across roles
		var dupID int64
		dupErr := tx.QueryRow(ctx, `
			SELECT role_id FROM public.t_user_role
			WHERE LOWER(BTRIM(role_name)) = LOWER($1) AND role_id <> $2
			LIMIT 1
		`, roleName, in.RoleID).Scan(&dupID)
		if dupErr == nil && dupID > 0 {
			return fmt.Errorf("%w: nama role '%s' sudah digunakan (role_id: %d)", domain.ErrInvalidInput, roleName, dupID)
		}

		if in.RoleID > 0 {
			savedID = in.RoleID
			accessMode, defaultLanding := domain.NormalizeRolePortalMode(
				in.RoleID,
				strings.ToUpper(strings.TrimSpace(in.AccessMode)),
				strings.ToUpper(strings.TrimSpace(in.DefaultLanding)),
			)
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_user_role
				SET role_name = $2,
				    description = NULLIF($3, ''),
				    access_mode = $4,
				    default_landing = $5,
				    can_cancel_transaction = $6,
				    can_edit_transaction = $7,
				    can_give_discount = $8,
				    can_issue_refund = $9,
				    can_manage_inventory = $10,
				    can_manage_users = $11,
				    can_view_reports = $12,
				    can_override_price = $13,
				    can_process_membership = $14
				WHERE role_id = $1
			`,
				in.RoleID, roleName, strings.TrimSpace(in.Description),
				accessMode, defaultLanding,
				in.CanCancelTransaction, in.CanEditTransaction, in.CanGiveDiscount,
				in.CanIssueRefund, in.CanManageInventory, in.CanManageUsers,
				in.CanViewReports, in.CanOverridePrice, in.CanProcessMembership,
			)
			if err != nil {
				return fmt.Errorf("update t_user_role: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
			return nil
		}

		// Create new role with clean auto-incremented role_id (skipping reserved Developer role_id = 99)
		var nextID int64
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(MAX(role_id), 2) + 1
			FROM public.t_user_role
			WHERE role_id <> $1
		`, domain.RoleIDDeveloper).Scan(&nextID); err != nil {
			return fmt.Errorf("compute next role_id: %w", err)
		}
		if nextID == domain.RoleIDDeveloper {
			nextID = 100
		}
		for {
			var exists bool
			_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_user_role WHERE role_id = $1)`, nextID).Scan(&exists)
			if !exists && nextID != domain.RoleIDDeveloper {
				break
			}
			nextID++
		}
		savedID = nextID
		accessMode, defaultLanding := domain.NormalizeRolePortalMode(
			savedID,
			strings.ToUpper(strings.TrimSpace(in.AccessMode)),
			strings.ToUpper(strings.TrimSpace(in.DefaultLanding)),
		)

		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_user_role (
				role_id, role_name, description, access_mode, default_landing,
				can_cancel_transaction, can_edit_transaction, can_give_discount,
				can_issue_refund, can_manage_inventory, can_manage_users,
				can_view_reports, can_override_price, can_process_membership,
				created_at, created_by
			)
			VALUES ($1, $2, NULLIF($3, ''), $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW(), $15)
		`,
			savedID, roleName, strings.TrimSpace(in.Description), accessMode, defaultLanding,
			in.CanCancelTransaction, in.CanEditTransaction, in.CanGiveDiscount,
			in.CanIssueRefund, in.CanManageInventory, in.CanManageUsers,
			in.CanViewReports, in.CanOverridePrice, in.CanProcessMembership,
			clampUTF8(actor, 50),
		); err != nil {
			return fmt.Errorf("insert t_user_role: %w", err)
		}

		// Seed initial t_role_menu_access rows either by cloning another role or applying a built-in role preset
		if in.CloneMenuFromRoleID > 0 && (callerIsDev || in.CloneMenuFromRoleID != domain.RoleIDDeveloper) {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete)
				SELECT $1, menu_id, can_view, can_add, can_edit, can_delete
				FROM public.t_role_menu_access
				WHERE role_id = $2
			`, savedID, in.CloneMenuFromRoleID); err != nil {
				return fmt.Errorf("clone t_role_menu_access: %w", err)
			}
		} else if forms := presetFormsForRole(in.MenuPreset); len(forms) > 0 {
			// Grant view/add/edit on matching leaf menus + view on their parent folder groups
			if _, err := tx.Exec(ctx, `
				WITH matched AS (
					SELECT menu_id, parent_id
					FROM public.t_menu
					WHERE LOWER(COALESCE(NULLIF(BTRIM(form_name), ''), SUBSTRING(BTRIM(COALESCE(menu_url, '')) FROM '[^.]+$'), '')) = ANY($2)
				),
				parents AS (
					SELECT DISTINCT parent_id AS menu_id FROM matched WHERE parent_id IS NOT NULL
				)
				INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete)
				SELECT $1, m.menu_id, TRUE, TRUE, TRUE, FALSE FROM matched m
				UNION
				SELECT $1, p.menu_id, TRUE, FALSE, FALSE, FALSE FROM parents p
				WHERE NOT EXISTS (SELECT 1 FROM matched m2 WHERE m2.menu_id = p.menu_id)
			`, savedID, forms); err != nil {
				return fmt.Errorf("seed preset t_role_menu_access: %w", err)
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	roles, err := r.ListRoles(ctx)
	if err != nil {
		return nil, err
	}
	for i := range roles {
		if roles[i].RoleID == savedID {
			return &roles[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

// DeleteRole safely deletes a custom role (protecting system roles 1, 2, 99 and roles still assigned to users).
func (r *BackofficeRepository) DeleteRole(ctx context.Context, roleID int64, callerIsDev bool) error {
	if roleID == domain.RoleIDAdmin || roleID == domain.RoleIDCashier || roleID == domain.RoleIDDeveloper {
		return fmt.Errorf("%w: role sistem bawaan (Administrator / Kasir / Super Admin) tidak boleh dihapus", domain.ErrInvalidInput)
	}
	if roleID == domain.RoleIDDeveloper && !callerIsDev {
		return domain.ErrForbidden
	}

	var assignedUsers int64
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_user WHERE role_id = $1`, roleID).Scan(&assignedUsers); err != nil {
		return fmt.Errorf("check role users: %w", err)
	}
	if assignedUsers > 0 {
		return fmt.Errorf("%w: role ini masih digunakan oleh %d user. Pindahkan role user tersebut terlebih dahulu", domain.ErrInvalidInput, assignedUsers)
	}

	tag, err := r.pool.Exec(ctx, `DELETE FROM public.t_user_role WHERE role_id = $1`, roleID)
	if err != nil {
		return fmt.Errorf("delete t_user_role: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *BackofficeRepository) GetSalesReport(ctx context.Context, startDate, endDate, kodePameran string) (*domain.SalesReportResult, error) {
	start, end := normalizeDateRange(startDate, endDate)
	kp := strings.TrimSpace(kodePameran)

	rep := &domain.SalesReportResult{
		StartDate:        start,
		EndDate:          end,
		KodePameran:      kp,
		DailyTrend:       []domain.DailySalesPoint{},
		PaymentBreakdown: []domain.PaymentBreakdown{},
		TopProducts:      []domain.TopProductRow{},
	}

	err := r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*),
			COALESCE(SUM(COALESCE(total, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(diskon, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(grand_total, 0)), 0)::float8
		FROM public.t_penjualan_master
		WHERE COALESCE(tanggal, waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
	`, start, end, kp).Scan(&rep.TransactionCount, &rep.TotalGross, &rep.TotalDiscount, &rep.GrandTotal)
	if err != nil {
		return nil, fmt.Errorf("sales report summary: %w", err)
	}
	if rep.TransactionCount > 0 {
		rep.AvgBasketSize = roundCurrency(rep.GrandTotal / float64(rep.TransactionCount))
	}

	// COGS & Gross Profit
	_ = r.pool.QueryRow(ctx, `
		SELECT COALESCE(SUM(COALESCE(pr.hpp, 0) * COALESCE(d.jumlah, 0)), 0)::float8
		FROM public.t_penjualan_detail d
		INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
		LEFT JOIN public.t_produk pr ON pr.kode_produk = d.kode_produk
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
	`, start, end, kp).Scan(&rep.TotalCOGS)
	rep.GrossProfit = roundCurrency(rep.GrandTotal - rep.TotalCOGS)
	if rep.GrandTotal > 0 {
		rep.ProfitMarginPct = roundCurrency((rep.GrossProfit / rep.GrandTotal) * 100)
	}

	// Daily trend
	dRows, err := r.pool.Query(ctx, `
		SELECT
			TO_CHAR(COALESCE(tanggal, waktu::date), 'YYYY-MM-DD') AS d,
			COUNT(*),
			COALESCE(SUM(COALESCE(total, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(diskon, 0)), 0)::float8,
			COALESCE(SUM(COALESCE(grand_total, 0)), 0)::float8
		FROM public.t_penjualan_master
		WHERE COALESCE(tanggal, waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
		GROUP BY 1
		ORDER BY 1 ASC
	`, start, end, kp)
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
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		GROUP BY 1
		ORDER BY 3 DESC
	`, start, end, kp)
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
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		GROUP BY d.kode_produk
		ORDER BY 5 DESC, 4 DESC
		LIMIT 20
	`, start, end, kp)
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

func normalizeDateRange(startDate, endDate string) (string, string) {
	today := time.Now().Format("2006-01-02")
	s := strings.TrimSpace(startDate)
	e := strings.TrimSpace(endDate)
	if s == "" {
		s = today
	}
	if e == "" {
		e = today
	}
	return s, e
}

func (r *BackofficeRepository) GetSupplierSalesReport(
	ctx context.Context,
	startDate string,
	endDate string,
	kodePameran string,
	queryStr string,
) ([]domain.SupplierSalesReportRow, error) {
	const sqlQuery = `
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
			COALESCE(SUM(pd.jumlah), 0)::float8 AS total_qty,
			COALESCE(SUM(pd.jumlah * pd.harga), 0)::float8 AS omzet_kotor,
			COALESCE(SUM(pd.diskon_angka), 0)::float8 AS total_diskon_item,
			COALESCE(SUM(pd.total), 0)::float8 AS omzet_bersih,
			COALESCE(SUM(pd.jumlah * COALESCE(p.hpp, 0)), 0)::float8 AS total_hpp
		FROM public.t_penjualan_detail pd
		INNER JOIN public.t_penjualan_master pm
			ON pm.kode_penjualan = pd.kode_penjualan
		LEFT JOIN public.t_produk p
			ON p.kode_produk = pd.kode_produk
		LEFT JOIN public.t_suplier s
			ON LOWER(BTRIM(s.kode_suplier)) = LOWER(BTRIM(p.kode_suplier))
		WHERE COALESCE(pm.status, 'N') = 'N'
		  AND ($1 = '' OR pm.tanggal >= $1::date)
		  AND ($2 = '' OR pm.tanggal <= $2::date)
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
			COALESCE(p.nama_produk, pd.kode_produk) AS nama_produk,
			COALESCE(pd.jumlah, 0)::float8 AS qty,
			COALESCE(pd.harga, 0)::float8 AS harga,
			COALESCE(pd.diskon_angka, 0)::float8 AS diskon_angka,
			COALESCE(pd.harga_net, 0)::float8 AS harga_net,
			COALESCE(pd.total, 0)::float8 AS total,
			COALESCE(pd.jumlah * COALESCE(p.hpp, 0), 0)::float8 AS hpp
		FROM public.t_penjualan_detail pd
		INNER JOIN public.t_penjualan_master pm
			ON pm.kode_penjualan = pd.kode_penjualan
		LEFT JOIN public.t_produk p
			ON p.kode_produk = pd.kode_produk
		WHERE COALESCE(pm.status, 'N') = 'N'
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
