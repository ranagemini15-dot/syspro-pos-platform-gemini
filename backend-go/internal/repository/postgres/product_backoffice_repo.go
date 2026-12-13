package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// ListProducts returns products (active & optionally inactive) for Backoffice Master Produk & Cetak Tag Price.
func (r *BackofficeRepository) ListProducts(ctx context.Context, q, statusFilter, kodeCabang string, limit, offset int) ([]domain.Product, error) {
	if limit <= 0 {
		limit = 1000
	} else if limit > 5000 {
		limit = 5000
	}
	if offset < 0 {
		offset = 0
	}
	trimmedQ := strings.TrimSpace(q)
	like := "%" + trimmedQ + "%"
	st := strings.ToUpper(strings.TrimSpace(statusFilter))
	branch := strings.TrimSpace(kodeCabang)
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	query := `SELECT ` + productSelectWithStock + `
		FROM public.t_produk p
		LEFT JOIN public.t_org_entity ent ON ent.entity_id = p.entity_id
		LEFT JOIN public.t_stok_lokasi sl
			ON sl.kode_produk = p.kode_produk
			AND ($3 <> '' AND LOWER(sl.kode_cabang) = LOWER($3))` + stockPameranJoin + `
		WHERE ($4 = '' OR BTRIM(COALESCE(p.status_aktif, 'N')) = $4)
		  AND ($7::bigint IS NULL OR p.tenant_id IS NULL OR p.tenant_id = $7)
		  AND (
		    $1 = ''
		    OR p.kode_produk ILIKE $2
		    OR COALESCE(p.nama_produk, '') ILIKE $2
		    OR COALESCE(p.kode_barcode, '') ILIKE $2
		    OR COALESCE(p.kode_isbn, '') ILIKE $2
		    OR COALESCE(p.category, '') ILIKE $2
		    OR COALESCE(p.stock_classification, '') ILIKE $2
		  )
		ORDER BY p.nama_produk ASC, p.kode_produk ASC
		LIMIT $5 OFFSET $6`

	rows, err := r.pool.Query(ctx, query, trimmedQ, like, branch, st, limit, offset, tenantFilter)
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

	tenantID := effectiveWriteTenantID(ctx)
	var entityID *int64
	if in.EntityID != nil && *in.EntityID > 0 {
		var entTenant int64
		if err := r.pool.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_entity WHERE entity_id = $1`, *in.EntityID).Scan(&entTenant); err != nil {
			return nil, fmt.Errorf("%w: entitas (entity_id) tidak ditemukan", domain.ErrInvalidInput)
		}
		if tf := domain.EffectiveTenantFilter(ctx); tf != nil && entTenant != *tf {
			return nil, domain.ErrForbidden
		}
		tenantID = entTenant
		v := *in.EntityID
		entityID = &v
	}

	productLineCode := strings.ToUpper(strings.TrimSpace(in.ProductLineCode))
	stockClass := domain.NormalizeStockClassification(in.StockClassification)
	var explicitLock *bool
	if in.ClassificationLocked != nil {
		v := *in.ClassificationLocked
		explicitLock = &v
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			INSERT INTO public.t_produk (
				tenant_id, entity_id,
				kode_produk, kode_barcode, kode_isbn, nama_produk,
				kode_satuan, satuan, harga, diskon, hpp,
				category, stock_classification, classification_locked, classification_source, classification_updated_at,
				kode_suplier, nama_suplier, status_aktif, image_url
			)
			VALUES (
				$1, $2,
				$3, NULLIF($4, ''), NULLIF($5, ''), $6,
				$7, $8, $9, $10, $11,
				NULLIF($12, ''), $13, COALESCE($18::boolean, FALSE), CASE WHEN COALESCE($18::boolean, FALSE) THEN 'MANUAL' ELSE 'AUTO_FSN' END, NOW(),
				NULLIF($14, ''), NULLIF($15, ''), $16, NULLIF($17, '')
			)
			ON CONFLICT (kode_produk) DO UPDATE SET
				tenant_id                 = COALESCE(t_produk.tenant_id, EXCLUDED.tenant_id),
				entity_id                 = EXCLUDED.entity_id,
				kode_barcode              = EXCLUDED.kode_barcode,
				kode_isbn                 = EXCLUDED.kode_isbn,
				nama_produk               = EXCLUDED.nama_produk,
				kode_satuan               = EXCLUDED.kode_satuan,
				satuan                    = EXCLUDED.satuan,
				harga                     = EXCLUDED.harga,
				diskon                    = EXCLUDED.diskon,
				hpp                       = EXCLUDED.hpp,
				category                  = EXCLUDED.category,
				stock_classification      = EXCLUDED.stock_classification,
				classification_locked     = COALESCE($18::boolean, CASE WHEN t_produk.stock_classification IS DISTINCT FROM EXCLUDED.stock_classification THEN TRUE ELSE t_produk.classification_locked END),
				classification_source     = CASE
					WHEN t_produk.stock_classification IS DISTINCT FROM EXCLUDED.stock_classification THEN 'MANUAL'
					WHEN $18::boolean IS TRUE THEN 'MANUAL'
					ELSE t_produk.classification_source
				END,
				classification_updated_at = CASE
					WHEN t_produk.stock_classification IS DISTINCT FROM EXCLUDED.stock_classification THEN NOW()
					ELSE t_produk.classification_updated_at
				END,
				kode_suplier              = EXCLUDED.kode_suplier,
				nama_suplier              = EXCLUDED.nama_suplier,
				status_aktif              = EXCLUDED.status_aktif,
				image_url                 = EXCLUDED.image_url
		`,
			tenantID,
			entityID,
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
			stockClass,
			strings.TrimSpace(in.KodeSuplier),
			strings.TrimSpace(in.NamaSuplier),
			statusAktif,
			strings.TrimSpace(in.ImageURL),
			explicitLock,
		)
		if err != nil {
			return fmt.Errorf("upsert t_produk: %w", err)
		}

		if productLineCode != "" {
			if _, err = tx.Exec(ctx, `
UPDATE public.t_produk
SET product_line_code = $2
WHERE kode_produk = $1
`, code, productLineCode); err != nil {
				return fmt.Errorf("update product_line_code: %w", err)
			}
		}

		if in.InitialQty != nil && strings.TrimSpace(in.KodeCabang) != "" {
			cab := strings.TrimSpace(in.KodeCabang)
			snap := resolveOrgSnapshotByCode(ctx, tx, cab)
			_, err = tx.Exec(ctx, `
				INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked, tenant_id, entity_id, branch_id, outlet_id)
				VALUES ($1, $2, $3, 0, $4, $5, $6, $7)
				ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
					qty_fisik = EXCLUDED.qty_fisik,
					tenant_id = COALESCE(t_stok_lokasi.tenant_id, EXCLUDED.tenant_id),
					entity_id = COALESCE(t_stok_lokasi.entity_id, EXCLUDED.entity_id),
					branch_id = COALESCE(t_stok_lokasi.branch_id, EXCLUDED.branch_id),
					outlet_id = COALESCE(t_stok_lokasi.outlet_id, EXCLUDED.outlet_id)
			`, cab, code, *in.InitialQty, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID)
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
		LEFT JOIN public.t_org_entity ent ON ent.entity_id = p.entity_id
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
