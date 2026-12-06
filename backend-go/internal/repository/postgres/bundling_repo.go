package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// --- PAKET BUNDLING (t_paket + t_paket_detail) ---

func (r *BackofficeRepository) ListPaketBundling(ctx context.Context) ([]domain.PaketBundlingRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(kode_paket, ''), COALESCE(nama_paket, ''), COALESCE(satuan_paket, 'PKT'),
		       COALESCE(harga_paket, 0)::float8, COALESCE(diskon_paket, 0)::float8,
		       COALESCE(pajak_paket, 0)::float8, COALESCE(kode_event, ''), COALESCE(remark, '')
		FROM public.t_paket
		WHERE deleted_at IS NULL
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
				    kode_event = NULLIF($6, ''), remark = NULLIF($7, ''), update_by = $8, update_date = NOW(),
				    deleted_at = NULL, deleted_by = NULL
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

// DeletePaketBundling performs an audit-safe soft-delete on t_paket while preserving
// t_paket_detail recipe history for past bundling sales invoices.
func (r *BackofficeRepository) DeletePaketBundling(ctx context.Context, kodePaket string) error {
	code := strings.TrimSpace(kodePaket)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_paket
		SET deleted_at = NOW(),
		    update_date = NOW()
		WHERE kode_paket = $1
		  AND deleted_at IS NULL
	`, code)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}
