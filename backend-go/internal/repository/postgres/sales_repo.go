package postgres

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
)

type SalesRepository struct {
	pool *pgxpool.Pool
}

func NewSalesRepository(pool *pgxpool.Pool) *SalesRepository {
	return &SalesRepository{pool: pool}
}

type queryExecutor interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func generateInvoiceNumberTx(ctx context.Context, tx pgx.Tx, now time.Time) (string, error) {
	prefix := fmt.Sprintf("PJL-%s", now.Format("0601"))
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, "syspro_"+prefix); err != nil {
		return "", fmt.Errorf("acquire invoice lock: %w", err)
	}

	var maxCode *string
	err := tx.QueryRow(ctx, `
		SELECT MAX(kode_penjualan)
		FROM public.t_penjualan_master
		WHERE kode_penjualan LIKE $1
	`, prefix+"%").Scan(&maxCode)
	if err != nil {
		return "", fmt.Errorf("query max kode_penjualan: %w", err)
	}

	nextSeq := int64(1)
	if maxCode != nil && strings.HasPrefix(*maxCode, prefix) {
		suffix := strings.TrimPrefix(*maxCode, prefix)
		if parsed, parseErr := strconv.ParseInt(suffix, 10, 64); parseErr == nil && parsed >= 0 {
			nextSeq = parsed + 1
		}
	}

	return fmt.Sprintf("%s%05d", prefix, nextSeq), nil
}

func resolvePameranIDTx(ctx context.Context, tx pgx.Tx, kodePameran string, fallback *int64) (*int64, error) {
	if fallback != nil && *fallback > 0 {
		return fallback, nil
	}
	kp := strings.TrimSpace(kodePameran)
	if kp == "" {
		return nil, nil
	}

	var pid *int64
	err := tx.QueryRow(ctx, `SELECT pameran_id FROM public.t_pameran WHERE LOWER(kode_pameran) = LOWER($1) LIMIT 1`, kp).Scan(&pid)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("resolve pameran_id: %w", err)
	}
	return pid, nil
}

func adjustStockTx(ctx context.Context, tx pgx.Tx, kodeCabang, kodePameran, noTransaksi, kodeProduk string, delta float64, keterangan string) error {
	deltaInt := int(delta)

	snap := resolveOrgSnapshotByCode(ctx, tx, kodeCabang)

	var currentQty int
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(qty_fisik, 0)
		FROM public.t_stok_lokasi
		WHERE kode_cabang = $1 AND kode_produk = $2
		FOR UPDATE
	`, kodeCabang, kodeProduk).Scan(&currentQty)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if _, insErr := tx.Exec(ctx, `
				INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked, tenant_id, entity_id, branch_id, outlet_id)
				VALUES ($1, $2, $3, 0, $4, $5, $6, $7)
			`, kodeCabang, kodeProduk, deltaInt, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID); insErr != nil {
				return fmt.Errorf("insert t_stok_lokasi (%s/%s): %w", kodeCabang, kodeProduk, insErr)
			}
		} else {
			return fmt.Errorf("lock t_stok_lokasi (%s/%s): %w", kodeCabang, kodeProduk, err)
		}
	} else {
		if _, updErr := tx.Exec(ctx, `
			UPDATE public.t_stok_lokasi
			SET qty_fisik = COALESCE(qty_fisik, 0) + $3,
			    tenant_id = COALESCE(tenant_id, $4),
			    entity_id = COALESCE(entity_id, $5),
			    branch_id = COALESCE(branch_id, $6),
			    outlet_id = COALESCE(outlet_id, $7)
			WHERE kode_cabang = $1 AND kode_produk = $2
		`, kodeCabang, kodeProduk, deltaInt, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID); updErr != nil {
			return fmt.Errorf("update t_stok_lokasi (%s/%s): %w", kodeCabang, kodeProduk, updErr)
		}
	}

	historiOID := newUUIDv4()
	if _, err := tx.Exec(ctx, `
		INSERT INTO public.t_stok_histori (
			histori_oid,
			tanggal,
			no_transaksi,
			kode_pameran,
			tenant_id,
			entity_id,
			branch_id,
			outlet_id,
			kode_produk,
			jumlah,
			keterangan
		)
		VALUES ($1::uuid, NOW(), $2, NULLIF($3, ''), $4, $5, $6, $7, $8, $9, $10)
	`, historiOID, noTransaksi, strings.TrimSpace(kodePameran), snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID, kodeProduk, delta, truncateString(keterangan, 100)); err != nil {
		return fmt.Errorf("insert t_stok_histori (%s): %w", kodeProduk, err)
	}

	return nil
}

func normalizePaymentMethod(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	switch s {
	case "cash", "tunai", "01":
		return domain.PaymentMethodCash
	case "credit_card", "credit", "kartu_kredit", "kredit", "cc", "02":
		return domain.PaymentMethodCreditCard
	case "debit_card", "debit", "kartu_debit", "03":
		return domain.PaymentMethodDebitCard
	case "qris", "06":
		return domain.PaymentMethodQRIS
	case "ewallet", "e-wallet", "gopay", "ovo", "dana", "shopeepay":
		return domain.PaymentMethodEWallet
	case "transfer", "bank_transfer", "va", "05":
		return domain.PaymentMethodTransfer
	case "deduksi", "potong_gaji", "potong gaji", "payroll", "salary_deduction", "kasbon", "04":
		return domain.PaymentMethodDeduksi
	default:
		if strings.Contains(s, "deduksi") || strings.Contains(s, "potong") || strings.Contains(s, "gaji") {
			return domain.PaymentMethodDeduksi
		}
		if strings.Contains(s, "qris") {
			return domain.PaymentMethodQRIS
		}
		if strings.Contains(s, "debit") {
			return domain.PaymentMethodDebitCard
		}
		if strings.Contains(s, "credit") || strings.Contains(s, "kredit") {
			return domain.PaymentMethodCreditCard
		}
		if strings.Contains(s, "transfer") {
			return domain.PaymentMethodTransfer
		}
		if strings.Contains(s, "wallet") {
			return domain.PaymentMethodEWallet
		}
		return domain.PaymentMethodCash
	}
}

func paymentMethodDisplayValue(canonical string) string {
	switch canonical {
	case domain.PaymentMethodCash:
		return "Cash Payment"
	case domain.PaymentMethodCreditCard:
		return "Credit Card"
	case domain.PaymentMethodDebitCard:
		return "Debit Card"
	case domain.PaymentMethodQRIS:
		return "QRIS"
	case domain.PaymentMethodEWallet:
		return "E-Wallet"
	case domain.PaymentMethodTransfer:
		return "Bank Transfer"
	case domain.PaymentMethodDeduksi:
		return "Deduksi Gaji"
	default:
		return strings.ToUpper(strings.TrimSpace(canonical))
	}
}

func queryLookupPaymentTx(ctx context.Context, tx pgx.Tx, canonical string) (*int, string, bool) {
	var id int
	var code string
	err := tx.QueryRow(ctx, `
		SELECT lookup_id, BTRIM(lookup_code)
		FROM public.t_lookup
		WHERE LOWER(BTRIM(COALESCE(lookup_code, ''))) = LOWER($1::varchar)
		ORDER BY
			CASE WHEN category = 'payment_method' THEN 0 ELSE 1 END,
			CASE WHEN BTRIM(lookup_code) = $1::varchar THEN 0 ELSE 1 END,
			CASE WHEN COALESCE(is_active, true) THEN 0 ELSE 1 END,
			lookup_id ASC
		LIMIT 1
	`, canonical).Scan(&id, &code)
	if err == nil && id > 0 && code != "" {
		return &id, code, true
	}
	return nil, "", false
}

// resolveLookupPaymentTx normalizes rawMethod into a canonical POS payment code,
// matches it against public.t_lookup (preferring exact lowercase category='payment_method'),
// and safely auto-syncs missing canonical lookup codes via SAVEPOINT so FK fk_payment_method
// never fails during CreateFinalSale.
func resolveLookupPaymentTx(ctx context.Context, tx pgx.Tx, rawMethod string) (*int, string) {
	canonical := normalizePaymentMethod(rawMethod)
	if id, code, ok := queryLookupPaymentTx(ctx, tx, canonical); ok {
		return id, code
	}

	if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_sync_payment_lookup`); spErr == nil {
		_, insErr := tx.Exec(ctx, `
			INSERT INTO public.t_lookup (
				category, lookup_code, lookup_value, is_active, created_at, updated_at
			)
			SELECT 'payment_method', $1::varchar, $2::varchar, true, NOW(), NOW()
			WHERE NOT EXISTS (
				SELECT 1
				FROM public.t_lookup
				WHERE LOWER(BTRIM(COALESCE(lookup_code, ''))) = LOWER($1::varchar)
			)
		`, canonical, paymentMethodDisplayValue(canonical))
		if insErr != nil {
			_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_sync_payment_lookup`)
		}
		_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_sync_payment_lookup`)
	}

	if id, code, ok := queryLookupPaymentTx(ctx, tx, canonical); ok {
		return id, code
	}
	return nil, canonical
}

func resolveLookupPaymentIDTx(ctx context.Context, tx pgx.Tx, normalizedMethod string) *int {
	id, _ := resolveLookupPaymentTx(ctx, tx, normalizedMethod)
	return id
}

func parseDigitsInt64(raw string, maxDigits int) *int64 {
	var b strings.Builder
	for _, r := range raw {
		if unicode.IsDigit(r) {
			b.WriteRune(r)
			if b.Len() >= maxDigits {
				break
			}
		}
	}
	if b.Len() == 0 {
		return nil
	}
	v, err := strconv.ParseInt(b.String(), 10, 64)
	if err != nil {
		return nil
	}
	return &v
}

func truncateString(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen]
}

func clampPercent(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

func nonNegative(v float64) float64 {
	if v < 0 {
		return 0
	}
	return v
}

func newUUIDv4() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func (r *SalesRepository) RecordReprint(ctx context.Context, kodePenjualan string, actorName string) (int, time.Time, error) {
	code := strings.TrimSpace(kodePenjualan)
	if code == "" {
		return 0, time.Time{}, fmt.Errorf("%w: kode_penjualan is required", domain.ErrInvalidInput)
	}
	actor := strings.TrimSpace(actorName)
	if actor == "" {
		actor = "system"
	}

	var count int
	var reprintedAt time.Time
	err := r.pool.QueryRow(ctx, `
UPDATE public.t_penjualan_master
SET reprint_count = COALESCE(reprint_count, 0) + 1,
    last_reprint_at = NOW(),
    last_reprint_by = $2
WHERE LOWER(BTRIM(kode_penjualan)) = LOWER(BTRIM($1))
RETURNING COALESCE(reprint_count, 1), COALESCE(last_reprint_at, NOW())
`, code, truncateString(actor, 64)).Scan(&count, &reprintedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, time.Time{}, domain.ErrNotFound
		}
		return 0, time.Time{}, fmt.Errorf("record reprint (%s): %w", code, err)
	}
	return count, reprintedAt, nil
}
