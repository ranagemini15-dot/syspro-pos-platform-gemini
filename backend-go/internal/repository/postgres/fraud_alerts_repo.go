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

// GetFraudAlerts mengagregasi 4 sinyal kebocoran kasir (Void, Selisih Shift, Diskon Ekstrem,
// serta log Buka Laci No-Sale / Override Harga / Diskon Manual) tanpa tabel baru.
func (r *BackofficeRepository) GetFraudAlerts(
	ctx context.Context,
	startDate, endDate, kodePameran string,
) (*domain.FraudAlertsResult, error) {
	start, end := normalizeDateRange(startDate, endDate)
	kp := strings.TrimSpace(kodePameran)

	res := &domain.FraudAlertsResult{
		StartDate:   start,
		EndDate:     end,
		KodePameran: kp,
		Cashiers:    make([]domain.CashierRiskSummary, 0),
		Items:       make([]domain.FraudAlertItem, 0),
	}

	cashierMap := make(map[string]*domain.CashierRiskSummary)
	getCashier := func(name string) *domain.CashierRiskSummary {
		key := strings.TrimSpace(name)
		if key == "" {
			key = "Unknown"
		}
		lowerKey := strings.ToLower(key)
		if existing, ok := cashierMap[lowerKey]; ok {
			return existing
		}
		entry := &domain.CashierRiskSummary{
			Cashier:   key,
			RiskLevel: "LOW",
		}
		cashierMap[lowerKey] = entry
		return entry
	}

	// 1. Transaksi VOID (status = 'C')
	if rows, err := r.pool.Query(ctx, `
		SELECT
			m.kode_penjualan,
			COALESCE(m.waktu, m.tanggal::timestamptz, NOW()),
			COALESCE(NULLIF(BTRIM(m.user_entry), ''), 'Unknown'),
			COALESCE(NULLIF(BTRIM(m.kode_pameran), ''), 'STORE'),
			COALESCE(NULLIF(BTRIM(m.cust_name), ''), 'Umum'),
			COALESCE(m.grand_total, m.total, 0)::float8
		FROM public.t_penjualan_master m
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'C'
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		ORDER BY COALESCE(m.waktu, m.tanggal::timestamptz) DESC
		LIMIT 150
	`, start, end, kp); err == nil {
		for rows.Next() {
			var kode, kasir, lokasi, cust string
			var waktu time.Time
			var amt float64
			if rows.Scan(&kode, &waktu, &kasir, &lokasi, &cust, &amt) == nil {
				sev := "MEDIUM"
				if amt >= 200000 {
					sev = "HIGH"
				}
				res.Items = append(res.Items, domain.FraudAlertItem{
					ID:            "VOID-" + kode,
					Category:      "VOID",
					Severity:      sev,
					Timestamp:     waktu.In(time.Local).Format("2006-01-02 15:04"),
					Cashier:       kasir,
					Location:      lokasi,
					ReferenceNo:   kode,
					KodePenjualan: kode,
					Amount:        roundCurrency(amt),
					Title:         fmt.Sprintf("Pembatalan Faktur %s", kode),
					Description:   fmt.Sprintf("Transaksi atas nama %s dibatalkan (VOID) di lokasi %s.", cust, lokasi),
				})
				res.Summary.VoidCount++
				res.Summary.VoidTotalAmount = roundCurrency(res.Summary.VoidTotalAmount + amt)

				c := getCashier(kasir)
				c.VoidCount++
				c.VoidTotal = roundCurrency(c.VoidTotal + amt)
			}
		}
		rows.Close()
	}

	// 2. Selisih Kas Shift Tutup (t_sesi_kasir, |selisih| >= Rp 1.000)
	if rows, err := r.pool.Query(ctx, `
		SELECT
			s.id_sesi,
			COALESCE(s.waktu_tutup, s.waktu_buka, NOW()),
			COALESCE(NULLIF(BTRIM(u.user_name), ''), NULLIF(BTRIM(s.user_id), ''), 'Unknown'),
			COALESCE(NULLIF(BTRIM(s.kode_cabang), ''), 'STORE'),
			COALESCE(s.total_penjualan_sistem, 0)::float8,
			COALESCE(s.total_uang_fisik, 0)::float8,
			COALESCE(s.selisih, 0)::float8
		FROM public.t_sesi_kasir s
		LEFT JOIN public.t_user u
		  ON BTRIM(u.user_id::text) = BTRIM(COALESCE(s.user_id, ''))
		  OR LOWER(u.user_name) = LOWER(BTRIM(COALESCE(s.user_id, '')))
		WHERE UPPER(COALESCE(s.status_sesi, '')) = 'CLOSED'
		  AND COALESCE(s.waktu_tutup, s.waktu_buka)::date BETWEEN $1::date AND $2::date
		  AND ABS(COALESCE(s.selisih, 0)) >= 1000
		  AND ($3 = '' OR LOWER(COALESCE(s.kode_cabang, '')) = LOWER($3))
		ORDER BY COALESCE(s.waktu_tutup, s.waktu_buka) DESC
		LIMIT 100
	`, start, end, kp); err == nil {
		for rows.Next() {
			var idSesi int64
			var waktu time.Time
			var kasir, lokasi string
			var sistem, fisik, selisih float64
			if rows.Scan(&idSesi, &waktu, &kasir, &lokasi, &sistem, &fisik, &selisih) == nil {
				absDiff := math.Abs(selisih)
				sev := "LOW"
				label := "LEBIH (OVER)"
				if selisih < 0 {
					label = "KURANG (SHORT)"
					if absDiff >= 10000 {
						sev = "HIGH"
					} else {
						sev = "MEDIUM"
					}
					res.Summary.ShiftShortageTotal = roundCurrency(res.Summary.ShiftShortageTotal + absDiff)
				} else if absDiff >= 25000 {
					sev = "MEDIUM"
				}

				ref := fmt.Sprintf("SHIFT-#%d", idSesi)
				res.Items = append(res.Items, domain.FraudAlertItem{
					ID:          ref,
					Category:    "SHIFT_VARIANCE",
					Severity:    sev,
					Timestamp:   waktu.In(time.Local).Format("2006-01-02 15:04"),
					Cashier:     kasir,
					Location:    lokasi,
					ReferenceNo: ref,
					Amount:      roundCurrency(selisih),
					Title:       fmt.Sprintf("Selisih Kas %s (%s)", label, ref),
					Description: fmt.Sprintf("Uang fisik Rp %.0f vs penjualan sistem Rp %.0f di cabang %s.", fisik, sistem, lokasi),
				})
				res.Summary.ShiftVarianceCount++

				c := getCashier(kasir)
				c.ShiftVarianceCount++
				c.ShiftVarianceTotal = roundCurrency(c.ShiftVarianceTotal + selisih)
			}
		}
		rows.Close()
	}

	// 3. Diskon Ekstrem pada Faktur Selesai (rasio diskon >= 30% atau nominal diskon >= Rp 250.000)
	if rows, err := r.pool.Query(ctx, `
		SELECT
			m.kode_penjualan,
			COALESCE(m.waktu, m.tanggal::timestamptz, NOW()),
			COALESCE(NULLIF(BTRIM(m.user_entry), ''), 'Unknown'),
			COALESCE(NULLIF(BTRIM(m.kode_pameran), ''), 'STORE'),
			COALESCE(NULLIF(BTRIM(m.cust_name), ''), 'Umum'),
			COALESCE(m.total, 0)::float8,
			COALESCE(m.diskon, 0)::float8,
			COALESCE(m.grand_total, 0)::float8
		FROM public.t_penjualan_master m
		WHERE COALESCE(m.tanggal, m.waktu::date) BETWEEN $1::date AND $2::date
		  AND UPPER(COALESCE(m.status, 'N')) = 'N'
		  AND COALESCE(m.total, 0) > 0
		  AND COALESCE(m.diskon, 0) > 0
		  AND (
		    (COALESCE(m.diskon, 0) / NULLIF(COALESCE(m.total, 0), 0)) >= 0.30
		    OR COALESCE(m.diskon, 0) >= 250000
		  )
		  AND ($3 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($3))
		ORDER BY COALESCE(m.diskon, 0) DESC, COALESCE(m.waktu, m.tanggal::timestamptz) DESC
		LIMIT 100
	`, start, end, kp); err == nil {
		for rows.Next() {
			var kode, kasir, lokasi, cust string
			var waktu time.Time
			var total, diskon, grandTotal float64
			if rows.Scan(&kode, &waktu, &kasir, &lokasi, &cust, &total, &diskon, &grandTotal) == nil {
				pct := 0.0
				if total > 0 {
					pct = (diskon / total) * 100
				}
				sev := "MEDIUM"
				if pct >= 40 || diskon >= 250000 {
					sev = "HIGH"
				}
				res.Items = append(res.Items, domain.FraudAlertItem{
					ID:            "DISC-" + kode,
					Category:      "EXTREME_DISCOUNT",
					Severity:      sev,
					Timestamp:     waktu.In(time.Local).Format("2006-01-02 15:04"),
					Cashier:       kasir,
					Location:      lokasi,
					ReferenceNo:   kode,
					KodePenjualan: kode,
					Amount:        roundCurrency(diskon),
					Title:         fmt.Sprintf("Diskon Tinggi %.0f%% pada %s", pct, kode),
					Description:   fmt.Sprintf("Pelanggan %s — Gross Rp %.0f, Diskon Rp %.0f, Net Rp %.0f.", cust, total, diskon, grandTotal),
				})
				res.Summary.ExtremeDiscountCount++

				c := getCashier(kasir)
				c.ExtremeDiscountCount++
			}
		}
		rows.Close()
	}

	// 4. Aktivitas Sensitif POS dari t_system_log (Buka Laci No-Sale, Override Harga, Diskon Manual)
	if rows, err := r.pool.Query(ctx, `
		SELECT
			log_id,
			COALESCE(log_time, NOW()),
			COALESCE(NULLIF(BTRIM(username), ''), 'Unknown'),
			COALESCE(NULLIF(BTRIM(machine_name), ''), 'POS'),
			UPPER(BTRIM(COALESCE(event_category, ''))),
			COALESCE(description, '')
		FROM public.t_system_log
		WHERE log_time::date BETWEEN $1::date AND $2::date
		  AND UPPER(BTRIM(COALESCE(event_category, ''))) IN (
		    'CASH_DRAWER_NO_SALE',
		    'PRICE_OVERRIDE',
		    'MANUAL_DISCOUNT'
		  )
		ORDER BY log_time DESC
		LIMIT 200
	`, start, end); err == nil {
		for rows.Next() {
			var logID int64
			var logTime time.Time
			var kasir, machine, cat, desc string
			if rows.Scan(&logID, &logTime, &kasir, &machine, &cat, &desc) == nil {
				if kp != "" && !strings.Contains(strings.ToLower(desc), strings.ToLower(kp)) &&
					!strings.Contains(strings.ToLower(machine), strings.ToLower(kp)) {
					continue
				}

				title := "Aktivitas Sensitif Kasir"
				sev := "MEDIUM"
				c := getCashier(kasir)
				switch cat {
				case "CASH_DRAWER_NO_SALE":
					title = "Buka Laci Kasir Tanpa Transaksi (No-Sale)"
					res.Summary.DrawerNoSaleCount++
					c.DrawerNoSaleCount++
				case "PRICE_OVERRIDE":
					title = "Override Harga Manual di Layar Kasir"
					sev = "HIGH"
					res.Summary.OverrideActionCount++
					c.OverrideActionCount++
				case "MANUAL_DISCOUNT":
					title = "Input Diskon Manual / Nota Global"
					res.Summary.OverrideActionCount++
					c.OverrideActionCount++
				}

				res.Items = append(res.Items, domain.FraudAlertItem{
					ID:          fmt.Sprintf("LOG-%d", logID),
					Category:    cat,
					Severity:    sev,
					Timestamp:   logTime.In(time.Local).Format("2006-01-02 15:04"),
					Cashier:     kasir,
					Location:    machine,
					ReferenceNo: fmt.Sprintf("LOG-#%d", logID),
					Amount:      0,
					Title:       title,
					Description: desc,
				})
			}
		}
		rows.Close()
	}

	// Elevasi severity jika kasir melakukan pola berulang (repeat offender)
	for i := range res.Items {
		c := cashierMap[strings.ToLower(res.Items[i].Cashier)]
		if c == nil {
			continue
		}
		if res.Items[i].Category == "CASH_DRAWER_NO_SALE" && c.DrawerNoSaleCount >= 3 {
			res.Items[i].Severity = "HIGH"
		}
		if res.Items[i].Category == "VOID" && c.VoidCount >= 2 {
			res.Items[i].Severity = "HIGH"
		}
	}

	// Hitung ringkasan severity & skor risiko per kasir
	for _, it := range res.Items {
		switch it.Severity {
		case "HIGH":
			res.Summary.HighRiskCount++
		case "MEDIUM":
			res.Summary.MediumRiskCount++
		}
	}
	res.Summary.TotalAlerts = len(res.Items)

	for _, c := range cashierMap {
		score := (c.VoidCount * 20) +
			(c.ShiftVarianceCount * 25) +
			(c.DrawerNoSaleCount * 15) +
			(c.ExtremeDiscountCount * 15) +
			(c.OverrideActionCount * 10)
		if c.ShiftVarianceTotal <= -10000 {
			score += 20
		}
		if c.VoidTotal >= 500000 {
			score += 15
		}
		c.RiskScore = score
		switch {
		case score >= 50:
			c.RiskLevel = "HIGH"
		case score >= 25:
			c.RiskLevel = "MEDIUM"
		default:
			c.RiskLevel = "LOW"
		}
		res.Cashiers = append(res.Cashiers, *c)
	}

	// Urutkan kasir dari skor risiko tertinggi
	sort.Slice(res.Cashiers, func(i, j int) bool {
		if res.Cashiers[i].RiskScore != res.Cashiers[j].RiskScore {
			return res.Cashiers[i].RiskScore > res.Cashiers[j].RiskScore
		}
		return res.Cashiers[i].Cashier < res.Cashiers[j].Cashier
	})

	// Urutkan kejadian: HIGH paling atas, lalu terbaru
	sevRank := map[string]int{"HIGH": 0, "MEDIUM": 1, "LOW": 2}
	sort.Slice(res.Items, func(i, j int) bool {
		if sevRank[res.Items[i].Severity] != sevRank[res.Items[j].Severity] {
			return sevRank[res.Items[i].Severity] < sevRank[res.Items[j].Severity]
		}
		return res.Items[i].Timestamp > res.Items[j].Timestamp
	})

	return res, nil
}
