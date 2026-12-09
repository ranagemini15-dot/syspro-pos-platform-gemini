package postgres

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

// GetStockIntelligence menganalisis kecepatan jual (velocity), Days of Inventory (DOI),
// saran jumlah restock, dan deteksi Dead-Stock / Slow-Moving berbasis t_stok_lokasi + t_penjualan_detail.
func (r *BackofficeRepository) GetStockIntelligence(
	ctx context.Context,
	kodeCabang string,
	lookbackDays int,
	targetCoverDays int,
) (*domain.StockIntelligenceResult, error) {
	if lookbackDays <= 0 || lookbackDays > 365 {
		lookbackDays = 30
	}
	if targetCoverDays <= 0 || targetCoverDays > 180 {
		targetCoverDays = 21
	}
	branch := strings.TrimSpace(kodeCabang)

	var lokasiCount int64
	_ = r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_stok_lokasi`).Scan(&lokasiCount)

	// Filter sales berdasarkan cabang hanya jika kode_cabang memang ada di t_penjualan_master.kode_pameran
	salesBranchFilter := ""
	if branch != "" {
		var matchedSales int64
		_ = r.pool.QueryRow(ctx, `
			SELECT COUNT(*)
			FROM public.t_penjualan_master
			WHERE LOWER(COALESCE(kode_pameran, '')) = LOWER($1)
			LIMIT 1
		`, branch).Scan(&matchedSales)
		if matchedSales > 0 {
			salesBranchFilter = branch
		}
	}

	var stockCTE string
	if lokasiCount > 0 {
		stockCTE = `
			stock_base AS (
				SELECT
					CASE WHEN $1 <> '' THEN MAX(sl.kode_cabang) ELSE 'ALL' END AS kode_cabang,
					sl.kode_produk,
					SUM(COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0))::float8 AS qty_available
				FROM public.t_stok_lokasi sl
				WHERE ($1 = '' OR LOWER(sl.kode_cabang) = LOWER($1))
				GROUP BY sl.kode_produk
			)`
	} else {
		stockCTE = `
			stock_base AS (
				SELECT
					CASE WHEN $1 <> '' THEN MAX(COALESCE(sp.kode_pameran, 'PAMERAN')) ELSE 'ALL' END AS kode_cabang,
					sp.kode_barang AS kode_produk,
					SUM(COALESCE(sp.jumlah, 0))::float8 AS qty_available
				FROM public.t_stok_pameran sp
				WHERE ($1 = '' OR LOWER(COALESCE(sp.kode_pameran, '')) = LOWER($1))
				GROUP BY sp.kode_barang
			)`
	}

	query := `
		WITH ` + stockCTE + `,
		sales_period AS (
			SELECT
				d.kode_produk,
				COALESCE(SUM(COALESCE(d.jumlah, 0)), 0)::float8 AS sold_qty
FROM public.t_penjualan_detail d
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
  AND COALESCE(d.is_complimentary, FALSE) = FALSE
  AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
  AND COALESCE(m.tanggal, m.waktu::date) >= (CURRENT_DATE - ($2::int * INTERVAL '1 day'))::date
			  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
			GROUP BY d.kode_produk
		),
last_sales AS (
SELECT
d.kode_produk,
MAX(COALESCE(m.tanggal, m.waktu::date)) AS last_sold_date
FROM public.t_penjualan_detail d
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
  AND COALESCE(d.is_complimentary, FALSE) = FALSE
  AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
			GROUP BY d.kode_produk
		)
		SELECT
			COALESCE(sb.kode_cabang, CASE WHEN $1 <> '' THEN $1 ELSE 'ALL' END) AS kode_cabang,
			p.kode_produk,
			NULLIF(BTRIM(p.kode_barcode), ''),
			COALESCE(p.nama_produk, p.kode_produk),
			NULLIF(BTRIM(p.category), ''),
			NULLIF(BTRIM(p.image_url), ''),
			COALESCE(sb.qty_available, 0)::float8,
			COALESCE(p.harga, 0)::float8,
			COALESCE(p.hpp, 0)::float8,
			COALESCE(sp.sold_qty, 0)::float8,
			ls.last_sold_date
		FROM public.t_produk p
		LEFT JOIN stock_base sb ON sb.kode_produk = p.kode_produk
		LEFT JOIN sales_period sp ON sp.kode_produk = p.kode_produk
		LEFT JOIN last_sales ls ON ls.kode_produk = p.kode_produk
		WHERE BTRIM(COALESCE(p.status_aktif, 'N')) = 'Y'
		  AND UPPER(COALESCE(BTRIM(p.paket_produk), 'N')) <> 'Y'
		  AND (COALESCE(sb.qty_available, 0) > 0 OR COALESCE(sp.sold_qty, 0) > 0)
	`

	rows, err := r.pool.Query(ctx, query, branch, lookbackDays, salesBranchFilter)
	if err != nil {
		return nil, fmt.Errorf("stock intelligence query: %w", err)
	}
	defer rows.Close()

	res := &domain.StockIntelligenceResult{
		LookbackDays:    lookbackDays,
		TargetCoverDays: targetCoverDays,
		KodeCabang:      branch,
		Items:           make([]domain.StockIntelligenceItem, 0),
	}

	nowDate := time.Now().Truncate(24 * time.Hour)
	statusRank := map[string]int{
		"OUT_OF_STOCK": 0,
		"CRITICAL":     1,
		"RESTOCK":      2,
		"DEAD_STOCK":   3,
		"SLOW_MOVING":  4,
		"HEALTHY":      5,
	}

	for rows.Next() {
		var item domain.StockIntelligenceItem
		var lastSold *time.Time
		if err := rows.Scan(
			&item.KodeCabang,
			&item.KodeProduk,
			&item.KodeBarcode,
			&item.NamaProduk,
			&item.Category,
			&item.ImageURL,
			&item.QtyAvailable,
			&item.Harga,
			&item.HPP,
			&item.SoldQtyPeriod,
			&lastSold,
		); err != nil {
			return nil, fmt.Errorf("scan stock intelligence row: %w", err)
		}

		// Jika HPP belum diisi, pakai estimasi 60% harga jual hanya untuk valuasi modal
		effectiveHPP := item.HPP
		if effectiveHPP <= 0 && item.Harga > 0 {
			effectiveHPP = item.Harga * 0.6
		}
		if item.QtyAvailable > 0 {
			item.StockValueHPP = roundCurrency(item.QtyAvailable * effectiveHPP)
		}

		if lastSold != nil {
			s := lastSold.Format("2006-01-02")
			item.LastSoldDate = &s
			days := int(nowDate.Sub(lastSold.Truncate(24*time.Hour)).Hours() / 24)
			if days < 0 {
				days = 0
			}
			item.DaysSinceLastSale = &days
		}

		item.AvgDailySales = math.Round((item.SoldQtyPeriod/float64(lookbackDays))*100) / 100

		switch {
		case item.QtyAvailable <= 0 && item.SoldQtyPeriod > 0:
			item.Status = "OUT_OF_STOCK"
			item.DaysOfInventory = 0
			item.SuggestedRestock = int(math.Ceil(item.AvgDailySales * float64(targetCoverDays)))
			if item.SuggestedRestock < 1 {
				item.SuggestedRestock = 1
			}
			res.Summary.OutOfStockCount++

		case item.SoldQtyPeriod <= 0 && item.QtyAvailable > 0:
			item.Status = "DEAD_STOCK"
			item.DaysOfInventory = 9999
			item.SuggestedRestock = 0
			res.Summary.DeadStockCount++
			res.Summary.DeadStockValueHPP = roundCurrency(res.Summary.DeadStockValueHPP + item.StockValueHPP)

		default:
			doi := item.QtyAvailable / item.AvgDailySales
			item.DaysOfInventory = math.Round(doi*10) / 10
			targetQty := math.Ceil(item.AvgDailySales * float64(targetCoverDays))
			if needed := int(targetQty - item.QtyAvailable); needed > 0 {
				item.SuggestedRestock = needed
			}

			switch {
			case doi <= 7:
				item.Status = "CRITICAL"
				res.Summary.CriticalRestockCount++
			case doi <= 14:
				item.Status = "RESTOCK"
				res.Summary.RestockSoonCount++
			case doi >= 90:
				item.Status = "SLOW_MOVING"
				res.Summary.SlowMovingCount++
			default:
				item.Status = "HEALTHY"
			}
		}

		if item.SuggestedRestock > 0 {
			res.Summary.TotalRestockUnits += item.SuggestedRestock
			res.Summary.TotalRestockCostHPP = roundCurrency(
				res.Summary.TotalRestockCostHPP + (float64(item.SuggestedRestock) * effectiveHPP),
			)
		}

		res.Items = append(res.Items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	res.Summary.TotalSKUs = len(res.Items)

	// Urutkan: stok habis & kritis di paling atas, lalu dead-stock bernilai modal terbesar
	sort.Slice(res.Items, func(i, j int) bool {
		ri, rj := statusRank[res.Items[i].Status], statusRank[res.Items[j].Status]
		if ri != rj {
			return ri < rj
		}
		if res.Items[i].Status == "DEAD_STOCK" || res.Items[i].Status == "SLOW_MOVING" {
			return res.Items[i].StockValueHPP > res.Items[j].StockValueHPP
		}
		return res.Items[i].SoldQtyPeriod > res.Items[j].SoldQtyPeriod
	})

	return res, nil
}
