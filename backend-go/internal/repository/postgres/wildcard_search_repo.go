package postgres

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

// wildcardTokenToSQLPattern converts a user wildcard token (* and ?) into a PostgreSQL ILIKE pattern.
// Escapes literal SQL LIKE characters (% and _ and \) before expanding * -> % and ? -> _.
// If the token contains no explicit * or ?, wraps it with %...% for substring matching.
func wildcardTokenToSQLPattern(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "%"
	}
	hasExplicit := strings.ContainsAny(s, "*?")
	var b strings.Builder
	b.Grow(len(s) + 4)
	if !hasExplicit {
		b.WriteByte('%')
	}
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '\\', '%', '_':
			b.WriteByte('\\')
			b.WriteByte(s[i])
		case '*':
			b.WriteByte('%')
		case '?':
			b.WriteByte('_')
		default:
			b.WriteByte(s[i])
		}
	}
	if !hasExplicit {
		b.WriteByte('%')
	}
	return b.String()
}

// parseWildcardPatterns splits a search string by whitespace into up to 4 SQL ILIKE patterns.
// All tokens must match (AND semantics), enabling queries like "mushaf* navy" or "PJL-2612* madina".
func parseWildcardPatterns(query string) []string {
	fields := strings.Fields(strings.TrimSpace(query))
	if len(fields) == 0 {
		return nil
	}
	if len(fields) > 4 {
		fields = fields[:4]
	}
	out := make([]string, 0, len(fields))
	for _, tok := range fields {
		out = append(out, wildcardTokenToSQLPattern(tok))
	}
	return out
}

// GlobalWildcardSearch executes fast, tenant-isolated wildcard searches (* and ?) across
// Products, Customers, and (for non-cashier Backoffice roles) Transactions, Suppliers, and Events.
// When productsOnly is true (POS Cashier Spotlight), ONLY active products + branch available stock are queried.
func (r *BackofficeRepository) GlobalWildcardSearch(
	ctx context.Context,
	rawQuery string,
	limitPerGroup int,
	allowBackofficeEntities bool,
	productsOnly bool,
	kodeCabang string,
) (*domain.WildcardSearchResult, error) {
	t0 := time.Now()
	q := strings.TrimSpace(rawQuery)
	if limitPerGroup <= 0 || limitPerGroup > 25 {
		if productsOnly {
			limitPerGroup = 15
		} else {
			limitPerGroup = 8
		}
	}
	cabang := strings.TrimSpace(kodeCabang)

	res := &domain.WildcardSearchResult{
		Query:        q,
		Products:     []domain.WildcardSearchHit{},
		Transactions: []domain.WildcardSearchHit{},
		Customers:    []domain.WildcardSearchHit{},
		Suppliers:    []domain.WildcardSearchHit{},
		Events:       []domain.WildcardSearchHit{},
	}

	patterns := parseWildcardPatterns(q)
	if len(patterns) == 0 {
		return res, nil
	}
	res.Normalized = strings.Join(patterns, " AND ")
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	// 1. Products (t_produk + optional branch stock) — accessible to both POS Cashier & Backoffice
	{
		args := []any{tenantFilter, limitPerGroup, cabang, productsOnly}
		conds := make([]string, 0, len(patterns))
		for _, pat := range patterns {
			args = append(args, pat)
			idx := len(args)
			conds = append(conds, fmt.Sprintf(`(
				COALESCE(p.kode_produk, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(p.kode_barcode, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(p.kode_isbn, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(p.nama_produk, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(p.category, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(p.nama_suplier, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(p.kode_suplier, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(p.stock_classification, '') ILIKE $%d ESCAPE '\'
			)`, idx, idx, idx, idx, idx, idx, idx, idx))
		}
		sqlStr := fmt.Sprintf(`
			SELECT
				COALESCE(p.kode_produk, ''),
				COALESCE(p.nama_produk, p.kode_produk, ''),
				COALESCE(p.kode_barcode, ''),
				COALESCE(p.category, ''),
				COALESCE(NULLIF(BTRIM(p.nama_suplier), ''), COALESCE(p.kode_suplier, '')),
				COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR'),
				COALESCE(p.harga, 0)::float8,
				COALESCE(p.status_aktif, 'Y'),
				CASE
					WHEN $3 <> '' THEN (
						SELECT COALESCE(SUM(COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0)), 0)::float8
						FROM public.t_stok_lokasi sl
						WHERE sl.kode_produk = p.kode_produk
						  AND LOWER(BTRIM(COALESCE(sl.kode_cabang, ''))) = LOWER($3)
					)
					ELSE NULL
				END AS qty_avail
			FROM public.t_produk p
			WHERE ($1::bigint IS NULL OR p.tenant_id IS NULL OR p.tenant_id = $1::bigint)
			  AND ($4::boolean = FALSE OR UPPER(BTRIM(COALESCE(p.status_aktif, 'Y'))) = 'Y')
			  AND %s
			ORDER BY (CASE WHEN COALESCE(p.status_aktif, 'Y') = 'Y' THEN 0 ELSE 1 END), p.nama_produk ASC
			LIMIT $2
		`, strings.Join(conds, " AND "))

		if rows, err := r.pool.Query(ctx, sqlStr, args...); err == nil {
			for rows.Next() {
				var kode, nama, bc, cat, sup, fsn, aktif string
				var harga float64
				var qtyAvail *float64
				if rows.Scan(&kode, &nama, &bc, &cat, &sup, &fsn, &harga, &aktif, &qtyAvail) == nil {
					subParts := []string{kode}
					if bc != "" {
						subParts = append(subParts, "BC: "+bc)
					}
					if cat != "" {
						subParts = append(subParts, cat)
					}
					if sup != "" {
						subParts = append(subParts, sup)
					}
					badge := fsn
					if strings.ToUpper(strings.TrimSpace(aktif)) != "Y" {
						badge = "NON-AKTIF"
					}
					res.Products = append(res.Products, domain.WildcardSearchHit{
						Type:         "product",
						Code:         kode,
						Title:        nama,
						Subtitle:     strings.Join(subParts, " · "),
						Badge:        badge,
						Amount:       harga,
						QtyAvailable: qtyAvail,
						Route:        "/backoffice/produk?q=" + url.QueryEscape(kode),
					})
				}
			}
			rows.Close()
		}
	}

	if productsOnly {
		res.TotalCount = len(res.Products)
		res.ElapsedMs = time.Since(t0).Milliseconds()
		return res, nil
	}

	// 2. Customers / Members / Employees (t_customer)
	{
		args := []any{tenantFilter, limitPerGroup}
		conds := make([]string, 0, len(patterns))
		for _, pat := range patterns {
			args = append(args, pat)
			idx := len(args)
			conds = append(conds, fmt.Sprintf(`(
				COALESCE(c.kode_customer, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(c.nama_customer, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(c.telepon_customer, '') ILIKE $%d ESCAPE '\'
				OR COALESCE(c.alamat_customer, '') ILIKE $%d ESCAPE '\'
			)`, idx, idx, idx, idx))
		}
		sqlStr := fmt.Sprintf(`
			SELECT
				COALESCE(c.kode_customer, ''),
				COALESCE(c.nama_customer, ''),
				COALESCE(c.telepon_customer, ''),
				CASE
					WHEN UPPER(BTRIM(COALESCE(c.is_employee::text, 'N'))) IN ('Y', '1', 'TRUE', 'T') THEN 'Pegawai'
					WHEN UPPER(BTRIM(COALESCE(c.is_institution::text, 'N'))) IN ('Y', '1', 'TRUE', 'T') THEN 'Institusi'
					WHEN UPPER(BTRIM(COALESCE(c.is_member::text, 'N'))) IN ('Y', '1', 'TRUE', 'T') THEN 'Member'
					ELSE 'Umum'
				END AS kat
			FROM public.t_customer c
			WHERE ($1::bigint IS NULL OR c.tenant_id IS NULL OR c.tenant_id = $1::bigint)
			  AND %s
			ORDER BY c.nama_customer ASC
			LIMIT $2
		`, strings.Join(conds, " AND "))

		if rows, err := r.pool.Query(ctx, sqlStr, args...); err == nil {
			for rows.Next() {
				var kode, nama, telp, kat string
				if rows.Scan(&kode, &nama, &telp, &kat) == nil {
					sub := kode
					if telp != "" {
						sub = sub + " · " + telp
					}
					res.Customers = append(res.Customers, domain.WildcardSearchHit{
						Type:     "customer",
						Code:     kode,
						Title:    nama,
						Subtitle: sub,
						Badge:    kat,
						Route:    "/backoffice/master/pelanggan?q=" + url.QueryEscape(kode),
					})
				}
			}
			rows.Close()
		}
	}

	if allowBackofficeEntities {
		// 3. Sales Transactions (t_penjualan_master)
		{
			args := []any{tenantFilter, limitPerGroup}
			conds := make([]string, 0, len(patterns))
			for _, pat := range patterns {
				args = append(args, pat)
				idx := len(args)
				conds = append(conds, fmt.Sprintf(`(
					COALESCE(m.kode_penjualan, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(m.cust_name, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(m.cust_kode, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(m.event_code, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(m.user_entry, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(m.kode_pameran, '') ILIKE $%d ESCAPE '\'
				)`, idx, idx, idx, idx, idx, idx))
			}
			sqlStr := fmt.Sprintf(`
				SELECT
					COALESCE(m.kode_penjualan, ''),
					COALESCE(TO_CHAR(COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date), 'DD/MM/YYYY'), ''),
					COALESCE(NULLIF(BTRIM(m.cust_name), ''), 'Umum'),
					COALESCE(m.kode_pameran, ''),
					COALESCE(m.event_code, ''),
					COALESCE(m.grand_total, 0)::float8,
					UPPER(COALESCE(m.status, 'N'))
				FROM public.t_penjualan_master m
				WHERE ($1::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $1::bigint)
				  AND %s
				ORDER BY m.waktu DESC NULLS LAST, m.kode_penjualan DESC
				LIMIT $2
			`, strings.Join(conds, " AND "))

			if rows, err := r.pool.Query(ctx, sqlStr, args...); err == nil {
				for rows.Next() {
					var kode, tgl, cust, pameran, ev, st string
					var gt float64
					if rows.Scan(&kode, &tgl, &cust, &pameran, &ev, &gt, &st) == nil {
						parts := []string{tgl, cust}
						if pameran != "" {
							parts = append(parts, pameran)
						}
						if ev != "" {
							parts = append(parts, "Event: "+ev)
						}
						badge := "LUNAS"
						if st == "C" {
							badge = "VOID"
						} else if st == "H" {
							badge = "HOLD"
						}
						res.Transactions = append(res.Transactions, domain.WildcardSearchHit{
							Type:     "transaction",
							Code:     kode,
							Title:    kode,
							Subtitle: strings.Join(parts, " · "),
							Badge:    badge,
							Amount:   gt,
							Route:    "/backoffice/penjualan-pameran?q=" + url.QueryEscape(kode),
						})
					}
				}
				rows.Close()
			}
		}

		// 4. Suppliers (t_suplier)
		{
			args := []any{limitPerGroup}
			conds := make([]string, 0, len(patterns))
			for _, pat := range patterns {
				args = append(args, pat)
				idx := len(args)
				conds = append(conds, fmt.Sprintf(`(
					COALESCE(s.kode_suplier, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(s.nama_suplier, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(s.kota_suplier, '') ILIKE $%d ESCAPE '\'
				)`, idx, idx, idx))
			}
			sqlStr := fmt.Sprintf(`
				SELECT
					COALESCE(s.kode_suplier, ''),
					COALESCE(s.nama_suplier, s.kode_suplier, ''),
					COALESCE(s.kota_suplier, ''),
					COALESCE(s.telepon_suplier, '')
				FROM public.t_suplier s
				WHERE %s
				ORDER BY s.nama_suplier ASC
				LIMIT $1
			`, strings.Join(conds, " AND "))

			if rows, err := r.pool.Query(ctx, sqlStr, args...); err == nil {
				for rows.Next() {
					var kode, nama, kota, telp string
					if rows.Scan(&kode, &nama, &kota, &telp) == nil {
						parts := []string{kode}
						if kota != "" {
							parts = append(parts, kota)
						}
						if telp != "" {
							parts = append(parts, telp)
						}
						res.Suppliers = append(res.Suppliers, domain.WildcardSearchHit{
							Type:     "supplier",
							Code:     kode,
							Title:    nama,
							Subtitle: strings.Join(parts, " · "),
							Badge:    "SUPPLIER",
							Route:    "/backoffice/master/supplier?q=" + url.QueryEscape(kode),
						})
					}
				}
				rows.Close()
			}
		}

		// 5. Events & Pameran (t_event)
		{
			args := []any{tenantFilter, limitPerGroup}
			conds := make([]string, 0, len(patterns))
			for _, pat := range patterns {
				args = append(args, pat)
				idx := len(args)
				conds = append(conds, fmt.Sprintf(`(
					COALESCE(e.kode_event, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(e.nama_event, '') ILIKE $%d ESCAPE '\'
					OR COALESCE(e.event_status, '') ILIKE $%d ESCAPE '\'
				)`, idx, idx, idx))
			}
			sqlStr := fmt.Sprintf(`
				SELECT
					COALESCE(e.kode_event, ''),
					COALESCE(e.nama_event, e.kode_event, ''),
					COALESCE(TO_CHAR(e.event_start_date, 'DD/MM/YYYY'), ''),
					COALESCE(e.event_status, 'Aktif')
				FROM public.t_event e
				WHERE ($1::bigint IS NULL OR e.tenant_id IS NULL OR e.tenant_id = $1::bigint)
				  AND %s
				ORDER BY e.event_start_date DESC NULLS LAST, e.event_id DESC
				LIMIT $2
			`, strings.Join(conds, " AND "))

			if rows, err := r.pool.Query(ctx, sqlStr, args...); err == nil {
				for rows.Next() {
					var kode, nama, tgl, st string
					if rows.Scan(&kode, &nama, &tgl, &st) == nil {
						sub := kode
						if tgl != "" {
							sub = sub + " · " + tgl
						}
						res.Events = append(res.Events, domain.WildcardSearchHit{
							Type:     "event",
							Code:     kode,
							Title:    nama,
							Subtitle: sub,
							Badge:    st,
							Route:    "/backoffice/promos?tab=events",
						})
					}
				}
				rows.Close()
			}
		}
	}

	res.TotalCount = len(res.Products) + len(res.Transactions) + len(res.Customers) + len(res.Suppliers) + len(res.Events)
	res.ElapsedMs = time.Since(t0).Milliseconds()
	return res, nil
}
