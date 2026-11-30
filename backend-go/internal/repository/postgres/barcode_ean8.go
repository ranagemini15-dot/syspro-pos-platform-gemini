package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

type ean8Querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func computeEAN8CheckDigit(base7 string) (string, error) {
	if len(base7) != 7 {
		return "", fmt.Errorf("base EAN-8 harus tepat 7 digit, diterima %d", len(base7))
	}
	sum := 0
	for i := 0; i < 7; i++ {
		ch := base7[i]
		if ch < '0' || ch > '9' {
			return "", fmt.Errorf("base EAN-8 harus berupa angka")
		}
		d := int(ch - '0')
		if i%2 == 0 {
			sum += d * 3
		} else {
			sum += d
		}
	}
	return fmt.Sprintf("%d", (10-(sum%10))%10), nil
}

func buildEAN8(baseNum int) (string, error) {
	if baseNum < 2000000 || baseNum > 2999999 {
		return "", fmt.Errorf("nomor urut EAN-8 di luar rentang 2000000-2999999: %d", baseNum)
	}
	base7 := fmt.Sprintf("%07d", baseNum)
	chk, err := computeEAN8CheckDigit(base7)
	if err != nil {
		return "", err
	}
	return base7 + chk, nil
}

func generateNextEAN8WithQuerier(ctx context.Context, q ean8Querier) (string, error) {
	const qMax = `
		SELECT COALESCE(MAX(CAST(LEFT(BTRIM(kode_barcode), 7) AS INTEGER)), 2000000)
		FROM public.t_produk
		WHERE BTRIM(COALESCE(kode_barcode, '')) ~ '^2[0-9]{7}$'
	`

	var maxBase int
	if err := q.QueryRow(ctx, qMax).Scan(&maxBase); err != nil {
		return "", fmt.Errorf("query max ean8 barcode: %w", err)
	}

	nextBase := maxBase + 1
	if nextBase < 2000001 {
		nextBase = 2000001
	}

	for attempt := 0; attempt < 100; attempt++ {
		candidate, err := buildEAN8(nextBase + attempt)
		if err != nil {
			return "", err
		}

		var exists bool
		err = q.QueryRow(
			ctx,
			`SELECT EXISTS(SELECT 1 FROM public.t_produk WHERE BTRIM(COALESCE(kode_barcode, '')) = $1)`,
			candidate,
		).Scan(&exists)
		if err != nil {
			return "", fmt.Errorf("check ean8 collision: %w", err)
		}
		if !exists {
			return candidate, nil
		}
	}

	return "", fmt.Errorf("gagal menemukan kode EAN-8 kosong setelah 100 percobaan")
}

// GenerateNextEAN8 membaca 7 digit terbesar berawalan '2' dari public.t_produk.kode_barcode,
// lalu melanjutkan +1 dan menghitung 1 check digit GS1 EAN-8 (untuk tombol EAN-8 di Master Produk).
func (r *BackofficeRepository) GenerateNextEAN8(ctx context.Context) (string, error) {
	return generateNextEAN8WithQuerier(ctx, r.pool)
}

// generateNextEAN8Tx menghasilkan barcode EAN-8 unik secara aman di dalam transaksi aktif
// (dipakai saat auto-register produk baru dari import XML Transfer Issue / UpsertProduct).
func generateNextEAN8Tx(ctx context.Context, tx pgx.Tx) (string, error) {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(8008008)`); err != nil {
		return "", fmt.Errorf("lock ean8 sequence: %w", err)
	}
	return generateNextEAN8WithQuerier(ctx, tx)
}

// ensureProductExistsTx memastikan produk dari pembelian / import XML Transfer Issue sudah terdaftar di public.t_produk.
// Jika kode_produk belum ada, otomatis dibuat aktif ('Y') beserta barcode EAN-8 lanjutan.
func ensureProductExistsTx(ctx context.Context, tx pgx.Tx, item domain.PurchaseItemInput) error {
	code := strings.TrimSpace(item.KodeProduk)
	if code == "" {
		return fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput)
	}

	var exists bool
	if err := tx.QueryRow(
		ctx,
		`SELECT EXISTS(SELECT 1 FROM public.t_produk WHERE kode_produk = $1)`,
		code,
	).Scan(&exists); err != nil {
		return fmt.Errorf("cek produk %s: %w", code, err)
	}
	if exists {
		return nil
	}

	nama := strings.TrimSpace(item.NamaProduk)
	if nama == "" {
		nama = code
	}
	satuan := strings.TrimSpace(item.Satuan)
	if satuan == "" {
		satuan = "PCS"
	}
	kodeSatuan := truncateString(satuan, 5)

	barcode := strings.TrimSpace(item.KodeBarcode)
	if barcode == "" {
		var err error
		barcode, err = generateNextEAN8Tx(ctx, tx)
		if err != nil {
			return fmt.Errorf("auto-generate ean8 produk %s: %w", code, err)
		}
	}

	hargaJual := item.HargaJual
	if hargaJual <= 0 {
		hargaJual = item.HargaBeli
	}

	_, err := tx.Exec(ctx, `
		INSERT INTO public.t_produk (
			kode_produk, kode_barcode, kode_isbn, nama_produk,
			kode_satuan, satuan, harga, diskon, hpp, status_aktif
		)
		VALUES (
			$1, NULLIF($2, ''), NULLIF($3, ''), $4,
			$5, $6, $7, 0, $8, 'Y'
		)
		ON CONFLICT (kode_produk) DO NOTHING
	`,
		code,
		barcode,
		strings.TrimSpace(item.KodeISBN),
		nama,
		kodeSatuan,
		satuan,
		hargaJual,
		item.HargaBeli,
	)
	if err != nil {
		return fmt.Errorf("auto-register t_produk %s: %w", code, err)
	}
	return nil
}
