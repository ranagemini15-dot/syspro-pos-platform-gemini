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
