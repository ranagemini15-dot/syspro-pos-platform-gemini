package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
)

type ProductRepository struct {
	pool *pgxpool.Pool
}

func NewProductRepository(pool *pgxpool.Pool) *ProductRepository {
	ensureCustomerAcquisitionSchema(context.Background(), pool)
	return &ProductRepository{pool: pool}
}

// Ekspresi waktu lokal WIB (tanpa parameter $n tambahan agar aman dipakai di seluruh query productSelectWithStock).
// const (
// 	sqlLocalDateWIB    = `(NOW() AT TIME ZONE 'Asia/Jakarta')::date`
// 	sqlLocalTimeWIB    = `(NOW() AT TIME ZONE 'Asia/Jakarta')::time`
// 	sqlLocalDayCodeWIB = `(ARRAY['SUN','MON','TUE','WED','THU','FRI','SAT'])[EXTRACT(DOW FROM (NOW() AT TIME ZONE 'Asia/Jakarta'))::int + 1]`
// )

// sqlActivePromoProductFilter menyelaraskan filter aktif Level 2 (Promo) + Level 3 (Event Date & Time-Slot Inheritance)
// + Level 1 (Reusable Discount Rule via pb.discount_id) antara promo_badge dan ListPromoProducts.
const sqlActivePromoProductFilter = `
	pr.is_active IS TRUE
	AND pr.is_deleted IS NOT TRUE
	AND (pr.start_date IS NULL OR ` + sqlLocalDateWIB + ` >= pr.start_date::date)
	AND (pr.end_date IS NULL OR ` + sqlLocalDateWIB + ` <= pr.end_date::date)
	AND (
		pr.active_days IS NULL
		OR jsonb_typeof(pr.active_days) <> 'array'
		OR jsonb_array_length(pr.active_days) = 0
		OR pr.active_days ? ` + sqlLocalDayCodeWIB + `
	)
	AND (pr.start_time IS NULL OR ` + sqlLocalTimeWIB + ` >= pr.start_time)
	AND (pr.end_time IS NULL OR ` + sqlLocalTimeWIB + ` <= pr.end_time)
	AND (
		pb.discount_id IS NULL
		OR (
			dr.is_active IS TRUE
			AND COALESCE(dr.is_employee_only, false) = false
			AND LOWER(COALESCE(dr.customer_group, 'all')) NOT IN ('employee', 'karyawan')
			AND NOT (COALESCE(dr.excluded_targets, '[]'::jsonb) ? BTRIM(p.kode_produk))
			AND NOT (
				p.category IS NOT NULL
				AND BTRIM(p.category) <> ''
				AND COALESCE(dr.excluded_targets, '[]'::jsonb) ? BTRIM(p.category)
			)
		)
	)
	AND (
		NOT EXISTS (
			SELECT 1
			FROM public.t_event_promotion ep0
			WHERE ep0.promotion_id = pr.promotion_id
		)
		OR EXISTS (
			SELECT 1
			FROM public.t_event_promotion ep
			INNER JOIN public.t_event ev ON ev.event_id = ep.event_id
			WHERE ep.promotion_id = pr.promotion_id
			  AND COALESCE(ev.is_active, true) = true
			  AND ev.event_closed_at IS NULL
			  AND LOWER(COALESCE(ev.event_status, 'Aktif')) NOT IN ('closed', 'selesai', 'batal', 'cancelled', 'nonaktif')
			  AND (ev.event_start_date IS NULL OR ` + sqlLocalDateWIB + ` >= ev.event_start_date)
			  AND (
				COALESCE(ev.event_end_date, ev.event_start_date) IS NULL
				OR ` + sqlLocalDateWIB + ` <= COALESCE(ev.event_end_date, ev.event_start_date)
			  )
			  AND (
				COALESCE(ev.is_all_day, true) = true
				OR (
					(ev.event_start_time IS NULL OR ` + sqlLocalTimeWIB + ` >= ev.event_start_time)
					AND (ev.event_end_time IS NULL OR ` + sqlLocalTimeWIB + ` <= ev.event_end_time)
				)
			  )
		)
	)
`

// sqlPromoProductMatchCond mencocokkan produk terhadap Produk A (t_promotion_products),
// Produk B hadiah/cross-sell (t_promotion_benefits.bogo_product_id), maupun target rule Level 1.
const sqlPromoProductMatchCond = `
	(
		EXISTS (
			SELECT 1
			FROM public.t_promotion_products pp
			WHERE pp.promotion_id = pr.promotion_id
			  AND LOWER(BTRIM(pp.product_id)) = LOWER(BTRIM(p.kode_produk))
		)
		OR (
			NULLIF(BTRIM(COALESCE(pb.bogo_product_id, '')), '') IS NOT NULL
			AND LOWER(BTRIM(pb.bogo_product_id)) = LOWER(BTRIM(p.kode_produk))
		)
		OR (
			pb.discount_id IS NOT NULL
			AND (
				(LOWER(COALESCE(dr.applies_to, '')) = 'product' AND LOWER(BTRIM(COALESCE(dr.target_id, ''))) = LOWER(BTRIM(p.kode_produk)))
				OR (
					LOWER(COALESCE(dr.applies_to, '')) = 'category'
					AND p.category IS NOT NULL
					AND BTRIM(p.category) <> ''
					AND LOWER(BTRIM(COALESCE(dr.target_id, ''))) = LOWER(BTRIM(p.category))
				)
			)
		)
	)
`

// sqlIsCrossSellExpr mendeteksi promo Cross-Sell / Bundle (Produk A -> Produk B berbeda),
// baik saat produk p berperan sebagai Produk A maupun Produk B.
const sqlIsCrossSellExpr = `
	(
		NULLIF(BTRIM(COALESCE(pb.bogo_product_id, '')), '') IS NOT NULL
		AND (
			LOWER(BTRIM(pb.bogo_product_id)) <> LOWER(BTRIM(p.kode_produk))
			OR (
				LOWER(BTRIM(pb.bogo_product_id)) = LOWER(BTRIM(p.kode_produk))
				AND NOT EXISTS (
					SELECT 1
					FROM public.t_promotion_products pp_same
					WHERE pp_same.promotion_id = pr.promotion_id
					  AND LOWER(BTRIM(pp_same.product_id)) = LOWER(BTRIM(p.kode_produk))
				)
			)
		)
	)
`

// sqlIsMemberPromoExpr mendeteksi apakah promo khusus Member (t_promotion_type, t_promotion_customers, atau customer_group rule).
const sqlIsMemberPromoExpr = `
	(
		pr.promotion_type_id = 2
		OR LOWER(COALESCE(pt.promotion_type_name, '')) LIKE '%member%'
		OR LOWER(COALESCE(pt.promotion_type_name, '')) LIKE '%anggota%'
		OR EXISTS (
			SELECT 1
			FROM public.t_promotion_customers pc
			WHERE pc.promotion_id = pr.promotion_id
		)
		OR (
			pb.discount_id IS NOT NULL
			AND LOWER(COALESCE(dr.customer_group, 'all')) IN ('member', 'silver', 'gold', 'platinum')
		)
	)
`

// sqlIsEventPromoExpr mendeteksi apakah promo terikat pada Event aktif (t_event_promotion).
const sqlIsEventPromoExpr = `
	EXISTS (
		SELECT 1
		FROM public.t_event_promotion ep_tag
		WHERE ep_tag.promotion_id = pr.promotion_id
	)
`

// sqlActiveStandaloneRuleFilter menyaring aturan diskon mandiri Level 1 (tidak terikat wadah Promo,
// non-karyawan, tanpa kode voucher) untuk target produk atau kategori tertentu.
const sqlActiveStandaloneRuleFilter = `
	dr.is_active IS TRUE
	AND COALESCE(dr.is_employee_only, false) = false
	AND LOWER(COALESCE(dr.customer_group, 'all')) NOT IN ('employee', 'karyawan')
	AND NULLIF(BTRIM(COALESCE(dr.discount_code, '')), '') IS NULL
	AND NOT EXISTS (
		SELECT 1
		FROM public.t_promotion_benefits pb0
		WHERE pb0.discount_id = dr.discount_id
	)
	AND (
		(
			LOWER(COALESCE(dr.applies_to, '')) = 'product'
			AND (
				LOWER(BTRIM(COALESCE(dr.target_id, ''))) = LOWER(BTRIM(p.kode_produk))
				OR EXISTS (
					SELECT 1 FROM jsonb_array_elements_text(COALESCE(dr.target_product_codes, '[]'::jsonb)) tp(val)
					WHERE LOWER(BTRIM(tp.val)) = LOWER(BTRIM(p.kode_produk))
				)
			)
		)
		OR (
			LOWER(COALESCE(dr.applies_to, '')) = 'category'
			AND p.category IS NOT NULL
			AND BTRIM(p.category) <> ''
			AND (
				LOWER(BTRIM(COALESCE(dr.target_id, ''))) = LOWER(BTRIM(p.category))
				OR EXISTS (
					SELECT 1 FROM jsonb_array_elements_text(COALESCE(dr.target_categories, '[]'::jsonb)) tc(val)
					WHERE LOWER(BTRIM(tc.val)) = LOWER(BTRIM(p.category))
				)
			)
		)
		OR (
			LOWER(COALESCE(dr.applies_to, '')) = 'classification'
			AND (
				UPPER(BTRIM(COALESCE(dr.target_id, ''))) = UPPER(COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR'))
				OR EXISTS (
					SELECT 1 FROM jsonb_array_elements_text(COALESCE(dr.target_classifications, '[]'::jsonb)) tcl(val)
					WHERE UPPER(BTRIM(tcl.val)) = UPPER(COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR'))
				)
			)
		)
		OR (
			LOWER(COALESCE(dr.applies_to, '')) = 'classification_category'
			AND p.category IS NOT NULL
			AND BTRIM(p.category) <> ''
			AND EXISTS (
				SELECT 1 FROM jsonb_array_elements_text(COALESCE(dr.target_classifications, '[]'::jsonb)) tcl(val)
				WHERE UPPER(BTRIM(tcl.val)) = UPPER(COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR'))
			)
			AND EXISTS (
				SELECT 1 FROM jsonb_array_elements_text(COALESCE(dr.target_categories, '[]'::jsonb)) tc(val)
				WHERE LOWER(BTRIM(tc.val)) = LOWER(BTRIM(p.category))
			)
		)
	)
	AND NOT (COALESCE(dr.excluded_targets, '[]'::jsonb) ? BTRIM(p.kode_produk))
	AND NOT (
		p.category IS NOT NULL
		AND BTRIM(p.category) <> ''
		AND COALESCE(dr.excluded_targets, '[]'::jsonb) ? BTRIM(p.category)
	)
	AND (
		NULLIF(BTRIM(COALESCE(dr.discount_day, '')), '') IS NULL
		OR LOWER(BTRIM(dr.discount_day)) = 'all'
		OR UPPER(dr.discount_day) LIKE '%' || ` + sqlLocalDayCodeWIB + ` || '%'
	)
	AND (dr.discount_start_date IS NULL OR ` + sqlLocalDateWIB + ` >= dr.discount_start_date)
	AND (dr.discount_end_date IS NULL OR ` + sqlLocalDateWIB + ` <= dr.discount_end_date)
	AND (dr.discount_start_time IS NULL OR ` + sqlLocalTimeWIB + ` >= dr.discount_start_time)
	AND (dr.discount_end_time IS NULL OR ` + sqlLocalTimeWIB + ` <= dr.discount_end_time)
`

const productSelectWithStock = `
	p.tenant_id,
	p.entity_id,
	COALESCE(ent.entity_name, ''),
	p.kode_suplier,
	p.kode_produk,
	COALESCE(p.nama_produk, ''),
	p.kode_isbn,
	p.kode_satuan,
	p.satuan,
	COALESCE(p.harga, 0)::float8,
	COALESCE(p.diskon, 0)::float8,
	p.status_pajak,
	NULLIF(BTRIM(p.paket_produk), ''),
	COALESCE(p.hpp, 0)::float8,
	p.category,
	COALESCE(NULLIF(BTRIM(p.product_line_code), ''), 'PL_CONSIGNMENT'),
	COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR'),
	COALESCE(p.classification_locked, false),
	COALESCE(NULLIF(BTRIM(p.classification_source), ''), 'AUTO_FSN'),
	p.classification_updated_at,
	COALESCE(BTRIM(p.status_aktif), 'N'),
	p.nama_suplier,
	NULLIF(BTRIM(p.kode_barcode), ''),
	NULLIF(BTRIM(p.image_url), ''),
	COALESCE(
		(
			SELECT
				CASE
					-- 1. Cross-Sell / Bundle (Produk A -> Produk B berbeda)
					WHEN ` + sqlIsCrossSellExpr + ` THEN
						CASE
							WHEN LOWER(COALESCE(pb.benefit_type, '')) = 'bogo' THEN 'BUNDLE BOGO'
							WHEN pb.discount_id IS NOT NULL
							  AND LOWER(COALESCE(dr.discount_type, '')) IN ('percentage', 'bulk_discount')
							  AND COALESCE(dr.discount_value, 0) > 0
								THEN 'BUNDLE ' || ROUND(dr.discount_value)::text || '%'
							WHEN COALESCE(pb.discount_percentage, 0) > 0
								THEN 'BUNDLE ' || ROUND(pb.discount_percentage)::text || '%'
							ELSE 'BUNDLE'
						END
					-- 2. BOGO langsung pada produk yang sama
					WHEN LOWER(COALESCE(pb.benefit_type, '')) = 'bogo'
					  OR (pb.discount_id IS NOT NULL AND LOWER(COALESCE(dr.discount_type, '')) = 'buy_x_get_y')
						THEN 'BOGO'
					-- 3. Diskon persentase (Rule Level 1 atau Benefit Level 2) dengan prefix konteks EVENT / MEMBER / PROMO
					WHEN (
						pb.discount_id IS NOT NULL
						AND LOWER(COALESCE(dr.discount_type, '')) IN ('percentage', 'bulk_discount')
						AND COALESCE(dr.discount_value, 0) > 0
					) OR COALESCE(pb.discount_percentage, 0) > 0 THEN
						(
							CASE
								WHEN ` + sqlIsEventPromoExpr + ` THEN 'EVENT '
								WHEN ` + sqlIsMemberPromoExpr + ` THEN 'MEMBER '
								ELSE 'PROMO '
							END
						) || ROUND(
							CASE
								WHEN pb.discount_id IS NOT NULL AND COALESCE(dr.discount_value, 0) > 0 THEN dr.discount_value
								ELSE pb.discount_percentage
							END
						)::text || '%'
					-- 4. Cashback
					WHEN COALESCE(pb.cashback_amount, 0) > 0
						THEN 'CASHBACK'
					-- 5. Fixed amount / Promo lainnya
					ELSE
						CASE
							WHEN ` + sqlIsEventPromoExpr + ` THEN 'EVENT'
							WHEN ` + sqlIsMemberPromoExpr + ` THEN 'MEMBER'
							ELSE 'PROMO'
						END
				END
			FROM public.t_promotion pr
			LEFT JOIN public.t_promotion_type pt ON pt.promotion_type_id = pr.promotion_type_id
			LEFT JOIN public.t_promotion_benefits pb ON pb.promotion_id = pr.promotion_id
			LEFT JOIN public.t_discount_rules dr ON dr.discount_id = pb.discount_id
			WHERE (` + sqlActivePromoProductFilter + `)
			  AND ` + sqlPromoProductMatchCond + `
			ORDER BY
				-- Prioritaskan promo langsung pada produk sendiri sebelum Cross-Sell / Bundle
				CASE
					WHEN ` + sqlIsCrossSellExpr + ` THEN 3
					WHEN ` + sqlIsEventPromoExpr + ` THEN 1
					WHEN ` + sqlIsMemberPromoExpr + ` THEN 2
					ELSE 0
				END ASC,
				CASE
					WHEN LOWER(COALESCE(pb.benefit_type, '')) = 'bogo' THEN 100
					WHEN pb.discount_id IS NOT NULL AND COALESCE(dr.discount_value, 0) > 0 THEN dr.discount_value
					ELSE COALESCE(pb.discount_percentage, 0)
				END DESC,
				pr.promotion_id DESC,
				COALESCE(pb.benefit_id, 0) ASC
			LIMIT 1
		),
		(
			SELECT
				CASE
					WHEN LOWER(COALESCE(dr.discount_type, '')) = 'buy_x_get_y' THEN 'BOGO'
					WHEN LOWER(COALESCE(dr.discount_type, '')) IN ('percentage', 'bulk_discount')
					  AND COALESCE(dr.discount_value, 0) > 0
						THEN (
							CASE
								WHEN LOWER(COALESCE(dr.customer_group, 'all')) IN ('member', 'silver', 'gold', 'platinum') THEN 'MEMBER '
								ELSE 'DISKON '
							END
						) || ROUND(dr.discount_value)::text || '%'
					ELSE 'DISKON'
				END
			FROM public.t_discount_rules dr
			WHERE (` + sqlActiveStandaloneRuleFilter + `)
			ORDER BY COALESCE(dr.priority, 1) ASC, dr.discount_value DESC, dr.discount_id DESC
			LIMIT 1
		)
	) AS promo_badge,
	COALESCE(sl.qty_fisik, sp.qty_pameran) AS qty_fisik,
	COALESCE(sl.qty_booked, 0) AS qty_booked,
	CASE
		WHEN sl.qty_fisik IS NOT NULL THEN COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0)
		WHEN sp.qty_pameran IS NOT NULL THEN sp.qty_pameran
		ELSE NULL
	END AS qty_available,
	sl.rak_display
`

// stockPameranJoin menggunakan LATERAL terindeks per produk dan otomatis dilewati
// saat stok lokasi (sl.qty_fisik) sudah tersedia untuk cabang terkait.
const stockPameranJoin = `
		LEFT JOIN LATERAL (
			SELECT ROUND(SUM(COALESCE(sp0.jumlah, 0)))::int AS qty_pameran
			FROM public.t_stok_pameran sp0
			WHERE sl.qty_fisik IS NULL
			  AND sp0.kode_barang = p.kode_produk
		) sp ON true
`

// FindByScanCode looks up an active product strictly via exact t_produk.kode_barcode match
// (status_aktif = 'Y') with NO fallback to kode_isbn or kode_produk (README §4).
func (r *ProductRepository) FindByScanCode(ctx context.Context, code string, kodeCabang string) (*domain.Product, error) {
	trimmed := strings.TrimSpace(code)
	if trimmed == "" {
		return nil, domain.ErrNotFound
	}
	branch := strings.TrimSpace(kodeCabang)
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var outletEntityID *int64
	if branch != "" {
		outletEntityID = resolveOrgSnapshotByCode(ctx, r.pool, branch).EntityID
	}

	query := `SELECT ` + productSelectWithStock + `
		FROM public.t_produk p
		LEFT JOIN public.t_org_entity ent ON ent.entity_id = p.entity_id
		LEFT JOIN public.t_stok_lokasi sl
			ON sl.kode_produk = p.kode_produk
			AND ($2 <> '' AND LOWER(sl.kode_cabang) = LOWER($2))` + stockPameranJoin + `
		WHERE BTRIM(COALESCE(p.status_aktif, 'N')) = 'Y'
		  AND p.kode_barcode IS NOT NULL
		  AND BTRIM(p.kode_barcode) <> ''
		  AND BTRIM(p.kode_barcode) = $1
		  AND ($3::bigint IS NULL OR p.tenant_id IS NULL OR p.tenant_id = $3)
		  AND ($4::bigint IS NULL OR p.entity_id IS NULL OR p.entity_id = $4)
		LIMIT 1`

	prod, err := scanProduct(r.pool.QueryRow(ctx, query, trimmed, branch, tenantFilter, outletEntityID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find product by scan code: %w", err)
	}
	return &prod, nil
}

// FindByKodeProdukBatch fetches multiple products in a single query for cart repricing and checkout.
func (r *ProductRepository) FindByKodeProdukBatch(ctx context.Context, codes []string, kodeCabang string) (map[string]domain.Product, error) {
	result := make(map[string]domain.Product, len(codes))
	if len(codes) == 0 {
		return result, nil
	}

	seen := make(map[string]struct{}, len(codes))
	uniqueCodes := make([]string, 0, len(codes))
	for _, c := range codes {
		tc := strings.TrimSpace(c)
		if tc == "" {
			continue
		}
		if _, ok := seen[tc]; !ok {
			seen[tc] = struct{}{}
			uniqueCodes = append(uniqueCodes, tc)
		}
	}
	if len(uniqueCodes) == 0 {
		return result, nil
	}

	branch := strings.TrimSpace(kodeCabang)
	query := `SELECT ` + productSelectWithStock + `
		FROM public.t_produk p
		LEFT JOIN public.t_org_entity ent ON ent.entity_id = p.entity_id
		LEFT JOIN public.t_stok_lokasi sl
			ON sl.kode_produk = p.kode_produk
			AND ($2 <> '' AND LOWER(sl.kode_cabang) = LOWER($2))` + stockPameranJoin + `
		WHERE p.kode_produk = ANY($1::text[])`

	rows, err := r.pool.Query(ctx, query, uniqueCodes, branch)
	if err != nil {
		return nil, fmt.Errorf("find products batch: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		prod, err := scanProduct(rows)
		if err != nil {
			return nil, fmt.Errorf("scan product batch: %w", err)
		}
		result[prod.KodeProduk] = prod
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate product batch: %w", err)
	}
	return result, nil
}

// SearchProducts searches active products by kode_barcode, kode_produk, kode_isbn, or nama_produk.
// Menggunakan CTE + LIMIT sebelum JOIN stok dan subquery promo_badge agar eksekusi tetap cepat.
func (r *ProductRepository) SearchProducts(ctx context.Context, queryStr string, category string, kodeCabang string, limit, offset int) ([]domain.Product, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	if offset < 0 {
		offset = 0
	}

	q := strings.TrimSpace(queryStr)
	cat := strings.TrimSpace(category)
	branch := strings.TrimSpace(kodeCabang)
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var outletEntityID *int64
	if branch != "" {
		outletEntityID = resolveOrgSnapshotByCode(ctx, r.pool, branch).EntityID
	}

	var (
		rows pgx.Rows
		err  error
	)

	if q == "" {
		sqlQuery := `WITH matched AS (
			SELECT p.*
			FROM public.t_produk p
			WHERE BTRIM(COALESCE(p.status_aktif, 'N')) = 'Y'
			  AND ($1 = '' OR LOWER(COALESCE(p.category, '')) = LOWER($1))
			  AND ($5::bigint IS NULL OR p.tenant_id IS NULL OR p.tenant_id = $5)
			  AND ($6::bigint IS NULL OR p.entity_id IS NULL OR p.entity_id = $6)
			ORDER BY p.nama_produk ASC, p.kode_produk ASC
			LIMIT $2 OFFSET $3
		)
		SELECT ` + productSelectWithStock + `
		FROM matched p
		LEFT JOIN public.t_org_entity ent ON ent.entity_id = p.entity_id
		LEFT JOIN public.t_stok_lokasi sl
			ON sl.kode_produk = p.kode_produk
			AND ($4 <> '' AND LOWER(sl.kode_cabang) = LOWER($4))` + stockPameranJoin + `
		ORDER BY p.nama_produk ASC, p.kode_produk ASC`

		rows, err = r.pool.Query(ctx, sqlQuery, cat, limit, offset, branch, tenantFilter, outletEntityID)
	} else {
		likePattern := "%" + q + "%"
		sqlQuery := `WITH matched AS (
			SELECT
				p.*,
				CASE WHEN BTRIM(COALESCE(p.kode_barcode, '')) = $1 THEN 0 ELSE 1 END AS _match_rank
			FROM public.t_produk p
			WHERE BTRIM(COALESCE(p.status_aktif, 'N')) = 'Y'
			  AND (
			    BTRIM(COALESCE(p.kode_barcode, '')) ILIKE $2
			    OR p.kode_produk ILIKE $2
			    OR COALESCE(p.kode_isbn, '') ILIKE $2
			    OR COALESCE(p.nama_produk, '') ILIKE $2
			  )
			  AND ($3 = '' OR LOWER(COALESCE(p.category, '')) = LOWER($3))
			  AND ($7::bigint IS NULL OR p.tenant_id IS NULL OR p.tenant_id = $7)
			  AND ($8::bigint IS NULL OR p.entity_id IS NULL OR p.entity_id = $8)
			ORDER BY _match_rank ASC, p.nama_produk ASC, p.kode_produk ASC
			LIMIT $4 OFFSET $5
		)
		SELECT ` + productSelectWithStock + `
		FROM matched p
		LEFT JOIN public.t_org_entity ent ON ent.entity_id = p.entity_id
		LEFT JOIN public.t_stok_lokasi sl
			ON sl.kode_produk = p.kode_produk
			AND ($6 <> '' AND LOWER(sl.kode_cabang) = LOWER($6))` + stockPameranJoin + `
		ORDER BY p._match_rank ASC, p.nama_produk ASC, p.kode_produk ASC`

		rows, err = r.pool.Query(ctx, sqlQuery, q, likePattern, cat, limit, offset, branch, tenantFilter, outletEntityID)
	}

	if err != nil {
		return nil, fmt.Errorf("search products: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Product, 0, limit)
	for rows.Next() {
		prod, err := scanProduct(rows)
		if err != nil {
			return nil, fmt.Errorf("scan search product: %w", err)
		}
		items = append(items, prod)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate search products: %w", err)
	}
	return items, nil
}

// ListPromoProducts mengambil daftar produk aktif yang memiliki promo/diskon aktif saat ini
// (termasuk Produk A & Produk B Cross-Sell, selaras 100% dengan promo_badge),
// atau memiliki diskon bawaan master produk (t_produk.diskon > 0).
func (r *ProductRepository) ListPromoProducts(ctx context.Context, kodeCabang string, limit int) ([]domain.Product, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	branch := strings.TrimSpace(kodeCabang)
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var outletEntityID *int64
	if branch != "" {
		outletEntityID = resolveOrgSnapshotByCode(ctx, r.pool, branch).EntityID
	}

	const hasActivePromoExpr = `EXISTS (
		SELECT 1
		FROM public.t_promotion pr
		LEFT JOIN public.t_promotion_benefits pb ON pb.promotion_id = pr.promotion_id
		LEFT JOIN public.t_discount_rules dr ON dr.discount_id = pb.discount_id
		WHERE (` + sqlActivePromoProductFilter + `)
		  AND ` + sqlPromoProductMatchCond + `
	)`

	const hasActiveStandaloneRuleExpr = `EXISTS (
		SELECT 1
		FROM public.t_discount_rules dr
		WHERE (` + sqlActiveStandaloneRuleFilter + `)
	)`

	sqlQuery := `WITH promo_items AS (
		SELECT
			p.*,
			CASE
				WHEN ` + hasActivePromoExpr + ` THEN 0
				WHEN ` + hasActiveStandaloneRuleExpr + ` THEN 1
				ELSE 2
			END AS _promo_priority
		FROM public.t_produk p
		WHERE BTRIM(COALESCE(p.status_aktif, 'N')) = 'Y'
		  AND ($3::bigint IS NULL OR p.tenant_id IS NULL OR p.tenant_id = $3)
		  AND ($4::bigint IS NULL OR p.entity_id IS NULL OR p.entity_id = $4)
		  AND (
			COALESCE(p.diskon, 0) > 0
			OR ` + hasActivePromoExpr + `
			OR ` + hasActiveStandaloneRuleExpr + `
		  )
		ORDER BY _promo_priority ASC, COALESCE(p.diskon, 0) DESC, p.nama_produk ASC
		LIMIT $1
	)
	SELECT ` + productSelectWithStock + `
	FROM promo_items p
	LEFT JOIN public.t_org_entity ent ON ent.entity_id = p.entity_id
	LEFT JOIN public.t_stok_lokasi sl
		ON sl.kode_produk = p.kode_produk
		AND ($2 <> '' AND LOWER(sl.kode_cabang) = LOWER($2))` + stockPameranJoin + `
	ORDER BY p._promo_priority ASC, COALESCE(p.diskon, 0) DESC, p.nama_produk ASC`

	rows, err := r.pool.Query(ctx, sqlQuery, limit, branch, tenantFilter, outletEntityID)
	if err != nil {
		return nil, fmt.Errorf("list promo products: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Product, 0, limit)
	for rows.Next() {
		prod, err := scanProduct(rows)
		if err != nil {
			return nil, fmt.Errorf("scan promo product: %w", err)
		}
		items = append(items, prod)
	}
	return items, rows.Err()
}

const customerSelectColumns = `
	c.customer_id,
	c.kode_customer,
	c.nama_customer,
	c.alamat_customer,
	c.area_cus_id,
	c.telepon_customer,
	(BTRIM(COALESCE(c.is_employee, 'N')) = 'Y'),
	(BTRIM(COALESCE(c.is_institution, 'N')) = 'Y'),
	(BTRIM(COALESCE(c.is_member, 'N')) = 'Y'),
	c.last_trans,
	c.remark,
	cm.membership_id,
	m.membership_name,
	COALESCE(m.discount_percentage, 0)::float8,
	COALESCE(cm.is_active, false),
	cm.expires_at,
	COALESCE(cm.total_spent, 0)::float8,
	COALESCE(cm.total_points, 0)::float8,
	COALESCE(cm.cashback_balance, 0)::float8,
	c.sync_source,
	c.external_employee_id,
	c.last_synced_at,
		COALESCE(
			NULLIF(BTRIM(c.acquisition_source), ''),
			CASE
				WHEN NULLIF(BTRIM(COALESCE(c.sync_source, '')), '') IS NOT NULL THEN 'HRIS_SYNC'
				WHEN UPPER(BTRIM(COALESCE(c.remark, ''))) = 'LP_WISATA_QURAN' OR UPPER(BTRIM(COALESCE(c.created_by, ''))) = 'WISATA_LP' OR UPPER(BTRIM(COALESCE(c.kode_customer, ''))) LIKE 'WQ-%' THEN 'LP_WISATA_QURAN'
				WHEN UPPER(BTRIM(COALESCE(c.remark, ''))) = 'LP_RATING_ERECEIPT' OR UPPER(BTRIM(COALESCE(c.created_by, ''))) = 'ERECEIPT_LP' OR UPPER(BTRIM(COALESCE(c.kode_customer, ''))) LIKE 'MBR-%' THEN 'LP_RATING_ERECEIPT'
				ELSE 'BACKOFFICE'
			END
		)
`

// normalizeIndonesianPhoneDigits converts Indonesian phone numbers (e.g. "0812-3456-789") to "628123456789".
func normalizeIndonesianPhoneDigits(raw string) (digitsOnly string, normalized62 string, normalized08 string) {
	var b strings.Builder
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	digitsOnly = b.String()
	normalized62 = digitsOnly
	normalized08 = digitsOnly
	if strings.HasPrefix(digitsOnly, "08") {
		normalized62 = "62" + digitsOnly[1:]
	} else if strings.HasPrefix(digitsOnly, "628") {
		normalized08 = "0" + digitsOnly[2:]
	}
	return digitsOnly, normalized62, normalized08
}

// SearchCustomers searches customers/members by kode_customer, nama_customer, or telepon_customer
// (matching both 08... and 628... Indonesian phone formats seamlessly for CRM lookup).
func (r *ProductRepository) SearchCustomers(ctx context.Context, queryStr string, limit int) ([]domain.Customer, error) {
	if limit <= 0 || limit > 100 {
		limit = 25
	}
	q := strings.TrimSpace(queryStr)

	var (
		rows pgx.Rows
		err  error
	)

	if q == "" {
		sqlQuery := `WITH matched AS (
			SELECT c.*
			FROM public.t_customer c
			ORDER BY c.nama_customer ASC, c.customer_id ASC
			LIMIT $1
		)
		SELECT ` + customerSelectColumns + `
		FROM matched c
		LEFT JOIN public.t_customer_membership cm ON cm.customer_id = c.customer_id
		LEFT JOIN public.t_membership m ON m.membership_id = cm.membership_id
		ORDER BY c.nama_customer ASC, c.customer_id ASC`

		rows, err = r.pool.Query(ctx, sqlQuery, limit)
	} else {
		likePattern := "%" + q + "%"
		digits, norm62, norm08 := normalizeIndonesianPhoneDigits(q)

		if len(digits) < 4 {
			sqlQuery := `WITH matched AS (
				SELECT c.*
				FROM public.t_customer c
				WHERE c.kode_customer ILIKE $1
				   OR c.nama_customer ILIKE $1
				   OR COALESCE(c.telepon_customer, '') ILIKE $1
				ORDER BY c.nama_customer ASC, c.customer_id ASC
				LIMIT $2
			)
			SELECT ` + customerSelectColumns + `
			FROM matched c
			LEFT JOIN public.t_customer_membership cm ON cm.customer_id = c.customer_id
			LEFT JOIN public.t_membership m ON m.membership_id = cm.membership_id
			ORDER BY c.nama_customer ASC, c.customer_id ASC`

			rows, err = r.pool.Query(ctx, sqlQuery, likePattern, limit)
		} else {
			like62 := "%" + norm62 + "%"
			like08 := "%" + norm08 + "%"
			sqlQuery := `WITH matched AS (
				SELECT
					c.*,
					CASE
						WHEN REGEXP_REPLACE(COALESCE(c.telepon_customer, ''), '[^0-9]', '', 'g') IN ($4, $5) THEN 0
						ELSE 1
					END AS _match_rank
				FROM public.t_customer c
				WHERE c.kode_customer ILIKE $1
				   OR c.nama_customer ILIKE $1
				   OR COALESCE(c.telepon_customer, '') ILIKE $1
				   OR REGEXP_REPLACE(COALESCE(c.telepon_customer, ''), '[^0-9]', '', 'g') ILIKE $2
				   OR REGEXP_REPLACE(COALESCE(c.telepon_customer, ''), '[^0-9]', '', 'g') ILIKE $3
				ORDER BY _match_rank ASC, c.nama_customer ASC, c.customer_id ASC
				LIMIT $6
			)
			SELECT ` + customerSelectColumns + `
			FROM matched c
			LEFT JOIN public.t_customer_membership cm ON cm.customer_id = c.customer_id
			LEFT JOIN public.t_membership m ON m.membership_id = cm.membership_id
			ORDER BY c._match_rank ASC, c.nama_customer ASC, c.customer_id ASC`

			rows, err = r.pool.Query(ctx, sqlQuery, likePattern, like62, like08, norm62, norm08, limit)
		}
	}

	if err != nil {
		return nil, fmt.Errorf("search customers: %w", err)
	}
	defer rows.Close()

	customers := make([]domain.Customer, 0, limit)
	for rows.Next() {
		cust, err := scanCustomer(rows)
		if err != nil {
			return nil, fmt.Errorf("scan customer: %w", err)
		}
		customers = append(customers, cust)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate customers: %w", err)
	}
	return customers, nil
}

// FindCustomerByCode loads a customer and its membership details by kode_customer.
func (r *ProductRepository) FindCustomerByCode(ctx context.Context, custKode string) (*domain.Customer, error) {
	code := strings.TrimSpace(custKode)
	if code == "" {
		return nil, domain.ErrNotFound
	}

	sqlQuery := `SELECT ` + customerSelectColumns + `
		FROM public.t_customer c
		LEFT JOIN public.t_customer_membership cm ON cm.customer_id = c.customer_id
		LEFT JOIN public.t_membership m ON m.membership_id = cm.membership_id
		WHERE LOWER(c.kode_customer) = LOWER($1)
		LIMIT 1`

	cust, err := scanCustomer(r.pool.QueryRow(ctx, sqlQuery, code))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find customer by code: %w", err)
	}
	return &cust, nil
}

func scanProduct(scanner interface{ Scan(dest ...any) error }) (domain.Product, error) {
	var p domain.Product
	err := scanner.Scan(
		&p.TenantID,
		&p.EntityID,
		&p.EntityName,
		&p.KodeSuplier,
		&p.KodeProduk,
		&p.NamaProduk,
		&p.KodeISBN,
		&p.KodeSatuan,
		&p.Satuan,
		&p.Harga,
		&p.Diskon,
		&p.StatusPajak,
		&p.PaketProduk,
		&p.HPP,
		&p.Category,
		&p.ProductLineCode,
		&p.StockClassification,
		&p.ClassificationLocked,
		&p.ClassificationSource,
		&p.ClassificationUpdatedAt,
		&p.StatusAktif,
		&p.NamaSuplier,
		&p.KodeBarcode,
		&p.ImageURL,
		&p.PromoBadge,
		&p.QtyFisik,
		&p.QtyBooked,
		&p.QtyAvailable,
		&p.RakDisplay,
	)
	if err != nil {
		return domain.Product{}, err
	}
	return p, nil
}

func scanCustomer(scanner interface{ Scan(dest ...any) error }) (domain.Customer, error) {
	var c domain.Customer
	err := scanner.Scan(
		&c.CustomerID,
		&c.KodeCustomer,
		&c.NamaCustomer,
		&c.AlamatCustomer,
		&c.AreaCusID,
		&c.TeleponCustomer,
		&c.IsEmployee,
		&c.IsInstitution,
		&c.IsMember,
		&c.LastTrans,
		&c.Remark,
		&c.MembershipID,
		&c.MembershipName,
		&c.MembershipDiscount,
		&c.MembershipActive,
		&c.MembershipExpiry,
		&c.TotalSpent,
		&c.TotalPoints,
		&c.CashbackBalance,
		&c.SyncSource,
		&c.ExternalEmployeeID,
		&c.LastSyncedAt,
		&c.AcquisitionSource,
	)
	if err != nil {
		return domain.Customer{}, err
	}
	return c, nil
}
