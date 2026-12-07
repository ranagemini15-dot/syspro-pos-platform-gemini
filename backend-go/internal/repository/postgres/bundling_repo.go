package postgres

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// --- PAKET BUNDLING (t_paket + t_paket_detail + sync t_produk) ---

func (r *BackofficeRepository) ListPaketBundling(ctx context.Context) ([]domain.PaketBundlingRow, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	rows, err := r.pool.Query(ctx, `
		SELECT
			COALESCE(BTRIM(p.kode_paket), ''),
			COALESCE(p.nama_paket, ''),
			COALESCE(NULLIF(BTRIM(p.satuan_paket), ''), 'PKT'),
			COALESCE(p.harga_paket, 0)::float8,
			COALESCE(p.diskon_paket, 0)::float8,
			COALESCE(p.pajak_paket, 0)::float8,
			COALESCE(p.kode_event, ''),
			COALESCE(p.remark, ''),
			COALESCE(pr.kode_barcode, ''),
			(pr.kode_produk IS NOT NULL AND UPPER(COALESCE(pr.status_aktif, 'N')) = 'Y') AS synced_to_produk
		FROM public.t_paket p
		LEFT JOIN public.t_produk pr ON pr.kode_produk = BTRIM(p.kode_paket)
		WHERE p.deleted_at IS NULL
		  AND ($1::bigint IS NULL OR p.tenant_id IS NULL OR p.tenant_id = $1)
		ORDER BY p.kode_paket ASC
	`, tenantFilter)
	if err != nil {
		return nil, fmt.Errorf("list paket bundling: %w", err)
	}
	defer rows.Close()

	out := make([]domain.PaketBundlingRow, 0)
	byCode := make(map[string]int)
	for rows.Next() {
		var p domain.PaketBundlingRow
		if err := rows.Scan(
			&p.KodePaket, &p.NamaPaket, &p.SatuanPaket,
			&p.HargaPaket, &p.DiskonPaket, &p.PajakPaket,
			&p.KodeEvent, &p.Remark, &p.KodeBarcode, &p.SyncedToProduk,
		); err != nil {
			return nil, err
		}
		p.Items = []domain.PaketDetailItem{}
		byCode[p.KodePaket] = len(out)
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return out, nil
	}

	dRows, dErr := r.pool.Query(ctx, `
		WITH stk AS (
			SELECT
				kode_produk,
				SUM(COALESCE(qty_fisik, 0))::int AS qty_fisik,
				SUM(COALESCE(qty_booked, 0))::int AS qty_booked,
				GREATEST(0, SUM(COALESCE(qty_fisik, 0) - COALESCE(qty_booked, 0)))::int AS qty_available
			FROM public.t_stok_lokasi
			WHERE ($1::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $1)
			GROUP BY kode_produk
		)
		SELECT
			BTRIM(d.kode_paket),
			BTRIM(d.kode_produk),
			COALESCE(pr.nama_produk, BTRIM(d.kode_produk)),
			COALESCE(d.jumlah, 1)::float8,
			COALESCE(NULLIF(d.harga, 0), pr.harga, 0)::float8,
			COALESCE(pr.hpp, 0)::float8,
			COALESCE(stk.qty_fisik, 0),
			COALESCE(stk.qty_booked, 0),
			COALESCE(stk.qty_available, 0),
			COALESCE(d.seq, 1)
		FROM public.t_paket_detail d
		JOIN public.t_paket pk ON BTRIM(pk.kode_paket) = BTRIM(d.kode_paket) AND pk.deleted_at IS NULL
		LEFT JOIN public.t_produk pr ON pr.kode_produk = BTRIM(d.kode_produk)
		LEFT JOIN stk ON stk.kode_produk = BTRIM(d.kode_produk)
		WHERE d.kode_produk IS NOT NULL
		  AND BTRIM(d.kode_produk) <> ''
		  AND COALESCE(d.jumlah, 0) > 0
		  AND ($1::bigint IS NULL OR pk.tenant_id IS NULL OR pk.tenant_id = $1)
		ORDER BY BTRIM(d.kode_paket) ASC, COALESCE(d.seq, 0) ASC, d.detail_id ASC
	`, tenantFilter)
	if dErr == nil {
		defer dRows.Close()
		for dRows.Next() {
			var kp string
			var it domain.PaketDetailItem
			if dRows.Scan(
				&kp, &it.KodeProduk, &it.NamaProduk,
				&it.Jumlah, &it.Harga, &it.HPP,
				&it.QtyFisik, &it.QtyBooked, &it.QtyAvailable, &it.Seq,
			) == nil {
				if idx, ok := byCode[kp]; ok {
					out[idx].Items = append(out[idx].Items, it)
				}
			}
		}
	}

	// Compute normal total, estimated HPP, and available pack stock capacity per bundle
	for i := range out {
		var normalSum, hppSum float64
		minPacks := -1
		for _, it := range out[i].Items {
			normalSum += it.Jumlah * it.Harga
			hppSum += it.Jumlah * it.HPP
			if it.Jumlah > 0 {
				packs := int(math.Floor(float64(it.QtyAvailable) / it.Jumlah))
				if minPacks < 0 || packs < minPacks {
					minPacks = packs
				}
			}
		}
		out[i].TotalHargaNormal = roundCurrency(normalSum)
		out[i].TotalHPP = roundCurrency(hppSum)
		if minPacks >= 0 {
			v := minPacks
			out[i].AvailablePackStock = &v
		}
	}
	return out, nil
}

func (r *BackofficeRepository) UpsertPaketBundling(ctx context.Context, in domain.PaketBundlingUpsertInput, actor string) (*domain.PaketBundlingRow, error) {
	code := strings.ToUpper(strings.TrimSpace(in.KodePaket))
	name := strings.TrimSpace(in.NamaPaket)
	if name == "" {
		return nil, fmt.Errorf("%w: nama_paket wajib diisi", domain.ErrInvalidInput)
	}
	if in.HargaPaket < 0 {
		return nil, fmt.Errorf("%w: harga_paket tidak boleh negatif", domain.ErrInvalidInput)
	}
	if in.DiskonPaket < 0 || in.DiskonPaket > 100 {
		return nil, fmt.Errorf("%w: diskon_paket harus antara 0 sampai 100", domain.ErrInvalidInput)
	}
	satuan := strings.TrimSpace(in.SatuanPaket)
	if satuan == "" {
		satuan = "PKT"
	}

	// Deduplicate & sanitize detail items (merge qty if same SKU submitted twice)
	type cleanItem struct {
		kodeProduk string
		jumlah     float64
		harga      float64
	}
	mergedOrder := make([]string, 0, len(in.Items))
	mergedMap := make(map[string]*cleanItem)
	for _, it := range in.Items {
		pcode := strings.TrimSpace(it.KodeProduk)
		if pcode == "" || it.Jumlah <= 0 {
			continue
		}
		if existing, ok := mergedMap[pcode]; ok {
			existing.jumlah += it.Jumlah
			if it.Harga > 0 {
				existing.harga = it.Harga
			}
		} else {
			mergedOrder = append(mergedOrder, pcode)
			mergedMap[pcode] = &cleanItem{
				kodeProduk: pcode,
				jumlah:     it.Jumlah,
				harga:      it.Harga,
			}
		}
	}
	if len(mergedOrder) == 0 {
		return nil, fmt.Errorf("%w: paket bundling minimal harus memiliki 1 produk komponen", domain.ErrInvalidInput)
	}

	tenantID := int64(1)
	if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
		tenantID = *wTid
	}
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	syncProduk := true
	if in.SyncToProduk != nil {
		syncProduk = *in.SyncToProduk
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Auto-generate standardized kode_paket (PKT-YYMMxxxxx) if omitted on create
		if code == "" {
			prefix := fmt.Sprintf("PKT-%s", time.Now().In(jakartaLoc()).Format("0601"))
			var seq int
			_ = tx.QueryRow(ctx, `
				SELECT COUNT(*) + 1 FROM public.t_paket WHERE kode_paket LIKE $1
			`, prefix+"%").Scan(&seq)
			for i := seq; i < seq+500; i++ {
				cand := fmt.Sprintf("%s%05d", prefix, i)
				var taken bool
				_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_paket WHERE kode_paket = $1)`, cand).Scan(&taken)
				if !taken {
					code = cand
					break
				}
			}
			if code == "" {
				code = fmt.Sprintf("%s%05d", prefix, time.Now().Unix()%100000)
			}
		}

		// Prevent cross-tenant hijack if updating an existing code
		var existingTenant *int64
		var exists bool
		err := tx.QueryRow(ctx, `
			SELECT tenant_id FROM public.t_paket WHERE kode_paket = $1 FOR UPDATE
		`, code).Scan(&existingTenant)
		if err == nil {
			exists = true
			if tenantFilter != nil && existingTenant != nil && *existingTenant != *tenantFilter {
				return domain.ErrForbidden
			}
		} else if err != pgx.ErrNoRows {
			return err
		}

		if exists {
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_paket
				SET nama_paket   = $2,
				    satuan_paket = $3,
				    harga_paket  = $4,
				    diskon_paket = $5,
				    kode_event   = NULLIF($6, ''),
				    remark       = NULLIF($7, ''),
				    tenant_id    = COALESCE(tenant_id, $8),
				    entity_id    = COALESCE(entity_id, 1),
				    update_by    = $9,
				    update_date  = NOW(),
				    deleted_at   = NULL,
				    deleted_by   = NULL
				WHERE kode_paket = $1
			`, code, name, satuan, roundCurrency(in.HargaPaket), in.DiskonPaket,
				strings.TrimSpace(in.KodeEvent), strings.TrimSpace(in.Remark), tenantID, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("update t_paket: %w", err)
			}
		} else {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_paket (
					kode_paket, nama_paket, satuan_paket, harga_paket, diskon_paket, pajak_paket,
					kode_event, remark, tenant_id, entity_id, release_scope, insert_by, insert_date
				)
				VALUES ($1, $2, $3, $4, $5, 0, NULLIF($6, ''), NULLIF($7, ''), $8, 1, 'ALL_TENANT', $9, NOW())
			`, code, name, satuan, roundCurrency(in.HargaPaket), in.DiskonPaket,
				strings.TrimSpace(in.KodeEvent), strings.TrimSpace(in.Remark), tenantID, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_paket: %w", err)
			}
		}

		if _, err := tx.Exec(ctx, `DELETE FROM public.t_paket_detail WHERE kode_paket = $1`, code); err != nil {
			return fmt.Errorf("clear t_paket_detail: %w", err)
		}

		var totalHPP float64
		for idx, pcode := range mergedOrder {
			ci := mergedMap[pcode]
			var prodHarga, prodHPP float64
			var prodExists bool
			if qErr := tx.QueryRow(ctx, `
				SELECT TRUE, COALESCE(harga, 0)::float8, COALESCE(hpp, 0)::float8
				FROM public.t_produk WHERE kode_produk = $1
			`, pcode).Scan(&prodExists, &prodHarga, &prodHPP); qErr != nil || !prodExists {
				return fmt.Errorf("%w: produk komponen '%s' tidak ditemukan di Master Produk", domain.ErrInvalidInput, pcode)
			}
			unitPrice := ci.harga
			if unitPrice <= 0 {
				unitPrice = prodHarga
			}
			totalHPP += ci.jumlah * prodHPP
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_paket_detail (kode_paket, kode_produk, jumlah, harga, seq)
				VALUES ($1, $2, $3, $4, $5)
			`, code, pcode, ci.jumlah, roundCurrency(unitPrice), idx+1); err != nil {
				return fmt.Errorf("insert t_paket_detail (%s): %w", pcode, err)
			}
		}

		// Sync bundle SKU into public.t_produk so Kasir POS can scan the bundle barcode directly
		if syncProduk {
			barcode := strings.TrimSpace(in.KodeBarcode)
			if barcode == "" {
				var curBC string
				_ = tx.QueryRow(ctx, `SELECT COALESCE(kode_barcode, '') FROM public.t_produk WHERE kode_produk = $1`, code).Scan(&curBC)
				if curBC != "" {
					barcode = curBC
				} else {
					barcode = code
				}
			}
			var bcOwner string
			if err := tx.QueryRow(ctx, `
				SELECT kode_produk FROM public.t_produk
				WHERE kode_barcode = $1 AND kode_produk <> $2
				LIMIT 1
			`, barcode, code).Scan(&bcOwner); err == nil && bcOwner != "" {
				return fmt.Errorf("%w: barcode '%s' sudah digunakan oleh produk '%s'", domain.ErrInvalidInput, barcode, bcOwner)
			}

			var catID string
			_ = tx.QueryRow(ctx, `
				SELECT id_kategori::text FROM public.t_kategori
				WHERE LOWER(BTRIM(nama_kategori)) = 'paket bundling'
				LIMIT 1
			`).Scan(&catID)

			var prodRowExists bool
			_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_produk WHERE kode_produk = $1)`, code).Scan(&prodRowExists)
			if prodRowExists {
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_produk
					SET nama_produk   = $2,
					    kode_barcode  = $3,
					    harga         = $4,
					    hpp           = CASE WHEN $5 > 0 THEN $5 ELSE hpp END,
					    diskon        = $6,
					    paket_produk  = 'Y',
					    status_aktif  = 'Y',
					    category      = COALESCE(NULLIF(category, ''), 'Paket Bundling'),
					    kode_kategori = COALESCE(NULLIF(kode_kategori, ''), NULLIF($7, '')),
					    tenant_id     = COALESCE(tenant_id, $8),
					    entity_id     = COALESCE(entity_id, 1),
					    updated_at    = NOW()
					WHERE kode_produk = $1
				`, code, name, barcode, roundCurrency(in.HargaPaket), roundCurrency(totalHPP), in.DiskonPaket, catID, tenantID); err != nil {
					return fmt.Errorf("sync update t_produk paket: %w", err)
				}
			} else {
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.t_produk (
						kode_produk, kode_barcode, nama_produk, harga, hpp, diskon,
						paket_produk, status_aktif, category, kode_kategori,
						tenant_id, entity_id, created_at, updated_at
					)
					VALUES ($1, $2, $3, $4, $5, $6, 'Y', 'Y', 'Paket Bundling', NULLIF($7, ''), $8, 1, NOW(), NOW())
				`, code, barcode, name, roundCurrency(in.HargaPaket), roundCurrency(totalHPP), in.DiskonPaket, catID, tenantID); err != nil {
					return fmt.Errorf("sync insert t_produk paket: %w", err)
				}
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

// DeletePaketBundling performs an audit-safe soft-delete on t_paket (tenant-isolated) while
// preserving t_paket_detail recipe history and deactivating the synced bundle SKU in t_produk.
func (r *BackofficeRepository) DeletePaketBundling(ctx context.Context, kodePaket, actor string) error {
	code := strings.TrimSpace(kodePaket)
	if code == "" {
		return domain.ErrInvalidInput
	}
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE public.t_paket
			SET deleted_at  = NOW(),
			    deleted_by  = $2,
			    update_by   = $2,
			    update_date = NOW()
			WHERE kode_paket = $1
			  AND deleted_at IS NULL
			  AND ($3::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $3)
		`, code, truncateString(actor, 50), tenantFilter)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		// Deactivate synced bundle SKU in t_produk so deleted bundles cannot be scanned at POS
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_produk
			SET status_aktif = 'N', updated_at = NOW()
			WHERE kode_produk = $1 AND UPPER(COALESCE(paket_produk, 'N')) = 'Y'
		`, code)
		return nil
	})
}
