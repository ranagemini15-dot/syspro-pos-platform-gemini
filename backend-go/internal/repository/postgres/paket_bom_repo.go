package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func normalizeBundleMode(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "VIRTUAL", "PHANTOM":
		return "VIRTUAL"
	default:
		return "PRE_ASSEMBLED"
	}
}

func roundMoney2(v float64) float64 {
	return math.Round(v*100) / 100
}

func computePaketEAN8CheckDigit(base7 string) (string, error) {
	if len(base7) != 7 {
		return "", fmt.Errorf("base EAN-8 harus 7 digit")
	}
	sum := 0
	for i := 0; i < 7; i++ {
		if base7[i] < '0' || base7[i] > '9' {
			return "", fmt.Errorf("base EAN-8 tidak valid")
		}
		d := int(base7[i] - '0')
		if i%2 == 0 {
			sum += d * 3
		} else {
			sum += d
		}
	}
	return fmt.Sprintf("%d", (10-(sum%10))%10), nil
}

func generatePaketEAN8Tx(ctx context.Context, tx pgx.Tx) (string, error) {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(8008008)`); err != nil {
		return "", err
	}
	var maxBase int
	if err := tx.QueryRow(ctx, `
SELECT COALESCE(MAX(CAST(LEFT(BTRIM(kode_barcode), 7) AS INTEGER)), 2000000)
FROM public.t_produk
WHERE BTRIM(COALESCE(kode_barcode, '')) ~ '^2[0-9]{7}$'
`).Scan(&maxBase); err != nil {
		return "", err
	}
	nextBase := maxBase + 1
	if nextBase < 2000001 {
		nextBase = 2000001
	}
	for attempt := 0; attempt < 200; attempt++ {
		base7 := fmt.Sprintf("%07d", nextBase+attempt)
		chk, err := computePaketEAN8CheckDigit(base7)
		if err != nil {
			return "", err
		}
		candidate := base7 + chk
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_produk WHERE BTRIM(COALESCE(kode_barcode, '')) = $1)`, candidate).Scan(&exists); err != nil {
			return "", err
		}
		if !exists {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("gagal generate EAN-8 untuk paket bundling")
}

func (r *BackofficeRepository) ListPaketBundling(ctx context.Context) ([]domain.PaketBundlingRow, error) {
	return r.ListPaketBundlingWithBranch(ctx, "")
}

func (r *BackofficeRepository) ListPaketBundlingWithBranch(ctx context.Context, kodeCabang string) ([]domain.PaketBundlingRow, error) {
	branch := strings.TrimSpace(kodeCabang)

	rows, err := r.pool.Query(ctx, `
SELECT
COALESCE(pk.kode_paket, ''),
COALESCE(pk.nama_paket, ''),
COALESCE(pk.satuan_paket, 'PKT'),
COALESCE(pk.harga_paket, 0)::float8,
COALESCE(pk.diskon_paket, 0)::float8,
COALESCE(pk.pajak_paket, 0)::float8,
COALESCE(pk.kode_event, ''),
COALESCE(pk.remark, ''),
COALESCE(NULLIF(BTRIM(pk.sku_produk), ''), pk.kode_paket),
COALESCE(NULLIF(BTRIM(pr.kode_barcode), ''), ''),
COALESCE(NULLIF(BTRIM(pk.bundle_mode), ''), 'PRE_ASSEMBLED'),
COALESCE(pk.hpp_paket, COALESCE(pr.hpp, 0))::float8,
COALESCE(pk.allow_additional_discount, false),
COALESCE(pk.allow_substitute, true),
COALESCE(pk.is_active, true),
COALESCE((
SELECT SUM(COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0))::float8
FROM public.t_stok_lokasi sl
WHERE LOWER(BTRIM(sl.kode_produk)) = LOWER(BTRIM(COALESCE(NULLIF(BTRIM(pk.sku_produk), ''), pk.kode_paket)))
  AND ($1 = '' OR LOWER(BTRIM(sl.kode_cabang)) = LOWER(BTRIM($1)))
), 0)::float8 AS stock_paket
FROM public.t_paket pk
LEFT JOIN public.t_produk pr
ON LOWER(BTRIM(pr.kode_produk)) = LOWER(BTRIM(COALESCE(NULLIF(BTRIM(pk.sku_produk), ''), pk.kode_paket)))
ORDER BY pk.kode_paket ASC
`, branch)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.PaketBundlingRow, 0)
	byCode := make(map[string]int)
	for rows.Next() {
		var p domain.PaketBundlingRow
		if err := rows.Scan(
			&p.KodePaket, &p.NamaPaket, &p.SatuanPaket,
			&p.HargaPaket, &p.DiskonPaket, &p.PajakPaket,
			&p.KodeEvent, &p.Remark,
			&p.SkuProduk, &p.KodeBarcode, &p.BundleMode,
			&p.HPPPaket, &p.AllowAdditionalDiscount, &p.AllowSubstitute,
			&p.IsActive, &p.StockPaket,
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

	subsByKey := make(map[string][]domain.PaketSubstituteItem)
	sRows, sErr := r.pool.Query(ctx, `
SELECT
s.substitute_id,
COALESCE(s.kode_paket, ''),
COALESCE(s.primary_kode_produk, ''),
COALESCE(s.substitute_kode_produk, ''),
COALESCE(pr.nama_produk, s.substitute_kode_produk, ''),
COALESCE(s.priority, 1),
COALESCE(s.qty_ratio, 1)::float8,
s.max_hpp_diff::float8,
COALESCE(pr.hpp, 0)::float8,
COALESCE(s.is_active, true)
FROM public.t_paket_substitute s
LEFT JOIN public.t_produk pr ON pr.kode_produk = s.substitute_kode_produk
WHERE COALESCE(s.is_active, true) = true
ORDER BY s.kode_paket ASC, s.primary_kode_produk ASC, s.priority ASC, s.substitute_id ASC
`)
	if sErr == nil {
		defer sRows.Close()
		for sRows.Next() {
			var sub domain.PaketSubstituteItem
			if sRows.Scan(
				&sub.SubstituteID, &sub.KodePaket, &sub.PrimaryKodeProduk,
				&sub.SubstituteKodeProduk, &sub.SubstituteNamaProduk,
				&sub.Priority, &sub.QtyRatio, &sub.MaxHPPDiff, &sub.HPPUnit, &sub.IsActive,
			) == nil {
				k := strings.ToUpper(strings.TrimSpace(sub.KodePaket)) + "|" + strings.ToUpper(strings.TrimSpace(sub.PrimaryKodeProduk))
				subsByKey[k] = append(subsByKey[k], sub)
			}
		}
	}

	dRows, dErr := r.pool.Query(ctx, `
SELECT
COALESCE(d.kode_paket, ''),
COALESCE(d.kode_produk, ''),
COALESCE(pr.nama_produk, d.kode_produk, ''),
COALESCE(d.jumlah, 1)::float8,
COALESCE(d.harga, COALESCE(pr.harga, 0))::float8,
COALESCE(d.seq, 1),
COALESCE(pr.hpp, 0)::float8,
COALESCE(d.allow_substitute, true),
COALESCE(d.is_optional, false),
COALESCE(d.allocated_pct, 0)::float8
FROM public.t_paket_detail d
LEFT JOIN public.t_produk pr ON pr.kode_produk = d.kode_produk
ORDER BY d.kode_paket ASC, d.seq ASC
`)
	if dErr == nil {
		defer dRows.Close()
		for dRows.Next() {
			var kp string
			var it domain.PaketDetailItem
			if dRows.Scan(
				&kp, &it.KodeProduk, &it.NamaProduk,
				&it.Jumlah, &it.Harga, &it.Seq,
				&it.HPPUnit, &it.AllowSubstitute, &it.IsOptional, &it.AllocatedPct,
			) == nil {
				k := strings.ToUpper(strings.TrimSpace(kp)) + "|" + strings.ToUpper(strings.TrimSpace(it.KodeProduk))
				if list, ok := subsByKey[k]; ok {
					it.Substitutes = list
				} else {
					it.Substitutes = []domain.PaketSubstituteItem{}
				}
				if idx, ok := byCode[kp]; ok {
					out[idx].Items = append(out[idx].Items, it)
				}
			}
		}
	}

	return out, nil
}

func (r *BackofficeRepository) UpsertPaketBundling(ctx context.Context, in domain.PaketBundlingUpsertInput, actor string) (*domain.PaketBundlingRow, error) {
	code := strings.ToUpper(strings.TrimSpace(in.KodePaket))
	name := strings.TrimSpace(in.NamaPaket)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: kode_paket dan nama_paket wajib diisi", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: paket bundling wajib memiliki minimal 1 produk komponen BOM", domain.ErrInvalidInput)
	}
	satuan := strings.TrimSpace(in.SatuanPaket)
	if satuan == "" {
		satuan = "PKT"
	}
	bundleMode := normalizeBundleMode(in.BundleMode)
	allowAddDisc := false
	if in.AllowAdditionalDiscount != nil {
		allowAddDisc = *in.AllowAdditionalDiscount
	}
	allowSub := true
	if in.AllowSubstitute != nil {
		allowSub = *in.AllowSubstitute
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	statusAktif := "Y"
	if !isActive {
		statusAktif = "N"
	}

	cleanItems := make([]domain.PaketDetailItem, 0, len(in.Items))
	for idx, it := range in.Items {
		pcode := strings.TrimSpace(it.KodeProduk)
		if pcode == "" || it.Jumlah <= 0 {
			continue
		}
		if strings.EqualFold(pcode, code) {
			return nil, fmt.Errorf("%w: produk komponen BOM tidak boleh sama dengan kode paket (%s)", domain.ErrInvalidInput, code)
		}
		it.KodeProduk = pcode
		if it.Seq <= 0 {
			it.Seq = idx + 1
		}
		cleanItems = append(cleanItems, it)
	}
	if len(cleanItems) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 komponen BOM valid dengan qty > 0", domain.ErrInvalidInput)
	}

	allSubs := make([]domain.PaketSubstituteItem, 0)
	for _, it := range cleanItems {
		for idx, sub := range it.Substitutes {
			sc := strings.TrimSpace(sub.SubstituteKodeProduk)
			if sc == "" || strings.EqualFold(sc, it.KodeProduk) || strings.EqualFold(sc, code) {
				continue
			}
			sub.PrimaryKodeProduk = it.KodeProduk
			sub.SubstituteKodeProduk = sc
			if sub.Priority <= 0 {
				sub.Priority = idx + 1
			}
			if sub.QtyRatio <= 0 {
				sub.QtyRatio = 1
			}
			allSubs = append(allSubs, sub)
		}
	}
	for idx, sub := range in.Substitutes {
		pc := strings.TrimSpace(sub.PrimaryKodeProduk)
		sc := strings.TrimSpace(sub.SubstituteKodeProduk)
		if pc == "" || sc == "" || strings.EqualFold(pc, sc) || strings.EqualFold(sc, code) {
			continue
		}
		sub.PrimaryKodeProduk = pc
		sub.SubstituteKodeProduk = sc
		if sub.Priority <= 0 {
			sub.Priority = idx + 1
		}
		if sub.QtyRatio <= 0 {
			sub.QtyRatio = 1
		}
		allSubs = append(allSubs, sub)
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		totalHPP := 0.0
		totalRetail := 0.0
		itemRetails := make([]float64, len(cleanItems))
		for i, it := range cleanItems {
			var compHPP, compHarga float64
			err := tx.QueryRow(ctx, `
SELECT COALESCE(hpp, 0)::float8, COALESCE(harga, 0)::float8
FROM public.t_produk
WHERE kode_produk = $1
LIMIT 1
`, it.KodeProduk).Scan(&compHPP, &compHarga)
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: produk komponen BOM %q tidak ditemukan di t_produk", domain.ErrInvalidInput, it.KodeProduk)
				}
				return err
			}
			if it.Harga <= 0 {
				cleanItems[i].Harga = compHarga
			}
			totalHPP += it.Jumlah * compHPP
			lineRetail := it.Jumlah * cleanItems[i].Harga
			itemRetails[i] = lineRetail
			totalRetail += lineRetail
		}
		totalHPP = roundMoney2(totalHPP)

		var exists bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_paket WHERE kode_paket = $1)`, code).Scan(&exists)
		if exists {
			if _, err := tx.Exec(ctx, `
UPDATE public.t_paket
SET nama_paket = $2,
    satuan_paket = $3,
    harga_paket = $4,
    diskon_paket = $5,
    kode_event = NULLIF($6, ''),
    remark = NULLIF($7, ''),
    sku_produk = $1,
    bundle_mode = $8,
    hpp_paket = $9,
    allow_additional_discount = $10,
    allow_substitute = $11,
    is_active = $12,
    update_by = $13,
    update_date = NOW()
WHERE kode_paket = $1
`, code, name, satuan, in.HargaPaket, in.DiskonPaket,
				strings.TrimSpace(in.KodeEvent), strings.TrimSpace(in.Remark),
				bundleMode, totalHPP, allowAddDisc, allowSub, isActive,
				truncateString(actor, 50)); err != nil {
				return err
			}
		} else {
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_paket (
kode_paket, nama_paket, satuan_paket, harga_paket, diskon_paket, pajak_paket,
kode_event, remark, sku_produk, bundle_mode, hpp_paket,
allow_additional_discount, allow_substitute, is_active,
insert_by, insert_date
) VALUES (
$1, $2, $3, $4, $5, 0,
NULLIF($6, ''), NULLIF($7, ''), $1, $8, $9,
$10, $11, $12,
$13, NOW()
)
`, code, name, satuan, in.HargaPaket, in.DiskonPaket,
				strings.TrimSpace(in.KodeEvent), strings.TrimSpace(in.Remark),
				bundleMode, totalHPP, allowAddDisc, allowSub, isActive,
				truncateString(actor, 50)); err != nil {
				return err
			}
		}

		if _, err := tx.Exec(ctx, `DELETE FROM public.t_paket_detail WHERE kode_paket = $1`, code); err != nil {
			return err
		}
		for idx, it := range cleanItems {
			allocPct := it.AllocatedPct
			if allocPct <= 0 && totalRetail > 0 {
				allocPct = math.Round((itemRetails[idx]/totalRetail)*10000) / 100
			}
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_paket_detail (
kode_paket, kode_produk, jumlah, harga, seq,
allow_substitute, is_optional, allocated_pct
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
`, code, it.KodeProduk, it.Jumlah, it.Harga, idx+1, it.AllowSubstitute, it.IsOptional, allocPct); err != nil {
				return err
			}
		}

		if _, err := tx.Exec(ctx, `DELETE FROM public.t_paket_substitute WHERE kode_paket = $1`, code); err != nil {
			return err
		}
		seenSub := make(map[string]struct{})
		for _, sub := range allSubs {
			key := strings.ToUpper(sub.PrimaryKodeProduk) + "|" + strings.ToUpper(sub.SubstituteKodeProduk)
			if _, dup := seenSub[key]; dup {
				continue
			}
			seenSub[key] = struct{}{}
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_paket_substitute (
kode_paket, primary_kode_produk, substitute_kode_produk,
priority, qty_ratio, max_hpp_diff, is_active, created_by, created_at
) VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, NOW())
`, code, sub.PrimaryKodeProduk, sub.SubstituteKodeProduk,
				sub.Priority, sub.QtyRatio, sub.MaxHPPDiff, truncateString(actor, 64)); err != nil {
				return err
			}
		}

		var prodExists bool
		var existingBarcode string
		err := tx.QueryRow(ctx, `
SELECT true, COALESCE(BTRIM(kode_barcode), '')
FROM public.t_produk
WHERE kode_produk = $1
LIMIT 1
`, code).Scan(&prodExists, &existingBarcode)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}

		barcodeVal := existingBarcode
		if barcodeVal == "" {
			if genCode, genErr := generatePaketEAN8Tx(ctx, tx); genErr == nil {
				barcodeVal = genCode
			}
		}

		if prodExists {
			if _, err := tx.Exec(ctx, `
UPDATE public.t_produk
SET nama_produk  = $2,
    satuan       = $3,
    harga        = $4,
    diskon       = $5,
    hpp          = $6,
    paket_produk = 'Y',
    status_aktif = $7,
    kode_barcode = CASE WHEN COALESCE(BTRIM(kode_barcode), '') = '' THEN NULLIF($8, '') ELSE kode_barcode END
WHERE kode_produk = $1
`, code, name, satuan, in.HargaPaket, in.DiskonPaket, totalHPP, statusAktif, barcodeVal); err != nil {
				return fmt.Errorf("sync update t_produk paket: %w", err)
			}
		} else {
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_produk (
kode_produk, nama_produk, satuan, harga, diskon, hpp,
paket_produk, status_aktif, kode_barcode, category
) VALUES ($1, $2, $3, $4, $5, $6, 'Y', $7, NULLIF($8, ''), 'PAKET BUNDLING')
`, code, name, satuan, in.HargaPaket, in.DiskonPaket, totalHPP, statusAktif, barcodeVal); err != nil {
				return fmt.Errorf("sync insert t_produk paket: %w", err)
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	r.RecordAuditLog(ctx, actor, "UPSERT", "t_paket", code, nil, in, "", fmt.Sprintf("Simpan Paket Bundling BOM %s (%d komponen, %d substitusi)", code, len(cleanItems), len(allSubs)))

	all, err := r.ListPaketBundlingWithBranch(ctx, "")
	if err != nil {
		return nil, err
	}
	for i := range all {
		if strings.EqualFold(all[i].KodePaket, code) {
			return &all[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

// DeletePaketBundling mendukung pemanggilan 2 argumen (ctx, kodePaket) maupun 3 argumen (ctx, kodePaket, actor).
func (r *BackofficeRepository) DeletePaketBundling(ctx context.Context, kodePaket string, actor ...string) error {
	code := strings.ToUpper(strings.TrimSpace(kodePaket))
	actorName := "system"
	if len(actor) > 0 && strings.TrimSpace(actor[0]) != "" {
		actorName = strings.TrimSpace(actor[0])
	}
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var asmCount int
		_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_paket_assembly WHERE UPPER(BTRIM(kode_paket)) = $1`, code).Scan(&asmCount)
		if asmCount > 0 {
			return fmt.Errorf("%w: paket %s sudah memiliki %d riwayat Generate/Bongkar stok — nonaktifkan paket alih-alih menghapusnya", domain.ErrInvalidInput, code, asmCount)
		}

		_, _ = tx.Exec(ctx, `DELETE FROM public.t_paket_substitute WHERE UPPER(BTRIM(kode_paket)) = $1`, code)
		_, _ = tx.Exec(ctx, `DELETE FROM public.t_paket_detail WHERE UPPER(BTRIM(kode_paket)) = $1`, code)
		tag, err := tx.Exec(ctx, `DELETE FROM public.t_paket WHERE UPPER(BTRIM(kode_paket)) = $1`, code)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_produk SET status_aktif = 'N' WHERE UPPER(BTRIM(kode_produk)) = $1 AND UPPER(COALESCE(BTRIM(paket_produk), '')) = 'Y'`, code)
		return nil
	})
	if err != nil {
		return err
	}
	r.RecordAuditLog(ctx, actorName, "DELETE", "t_paket", code, nil, nil, "", fmt.Sprintf("Hapus Paket Bundling BOM %s", code))
	return nil
}

type bomPlanInput struct {
	Items             []domain.PaketDetailItem
	QtyPaket          float64
	AllowSubstitute   bool
	StockBySKU        map[string]float64
	NameBySKU         map[string]string
	HPPBySKU          map[string]float64
	ManualAllocations []domain.PaketAssemblyAllocationInput
}

type bomPlanOutput struct {
	Allocations     []domain.PaketAssemblyAllocationPreview
	CanExecute      bool
	HasSubstitution bool
	TotalHPP        float64
	HPPPerPaket     float64
	Warnings        []string
}

func planGenerateAllocations(in bomPlanInput) bomPlanOutput {
	out := bomPlanOutput{
		Allocations: make([]domain.PaketAssemblyAllocationPreview, 0),
		CanExecute:  true,
		Warnings:    make([]string, 0),
	}
	if in.QtyPaket <= 0 || len(in.Items) == 0 {
		out.CanExecute = false
		out.Warnings = append(out.Warnings, "Qty paket atau komposisi BOM kosong.")
		return out
	}

	remStock := make(map[string]float64, len(in.StockBySKU))
	for k, v := range in.StockBySKU {
		remStock[strings.ToUpper(strings.TrimSpace(k))] = v
	}

	manualByPrimary := make(map[string][]domain.PaketAssemblyAllocationInput)
	for _, ma := range in.ManualAllocations {
		pk := strings.ToUpper(strings.TrimSpace(ma.PrimaryKodeProduk))
		ak := strings.TrimSpace(ma.ActualKodeProduk)
		if pk != "" && ak != "" && ma.TotalQty > 0 {
			manualByPrimary[pk] = append(manualByPrimary[pk], ma)
		}
	}

	seq := 1
	for _, item := range in.Items {
		primaryCode := strings.TrimSpace(item.KodeProduk)
		primaryKey := strings.ToUpper(primaryCode)
		primaryName := item.NamaProduk
		if primaryName == "" {
			primaryName = in.NameBySKU[primaryKey]
		}
		if primaryName == "" {
			primaryName = primaryCode
		}
		reqTotal := roundMoney2(item.Jumlah * in.QtyPaket)

		if manualList, hasManual := manualByPrimary[primaryKey]; hasManual {
			allocatedSum := 0.0
			for _, ma := range manualList {
				actCode := strings.TrimSpace(ma.ActualKodeProduk)
				actKey := strings.ToUpper(actCode)
				avail := remStock[actKey]
				take := ma.TotalQty
				shortage := 0.0
				if avail < take {
					shortage = roundMoney2(take - math.Max(0, avail))
					out.CanExecute = false
					out.Warnings = append(out.Warnings, fmt.Sprintf("Stok %s tidak cukup (butuh %.0f, tersedia %.0f).", actCode, take, avail))
				}
				remStock[actKey] = avail - take
				isSub := !strings.EqualFold(actCode, primaryCode)
				if isSub {
					out.HasSubstitution = true
				}
				hppU := in.HPPBySKU[actKey]
				hppTot := roundMoney2(take * hppU)
				out.TotalHPP += hppTot
				actName := in.NameBySKU[actKey]
				if actName == "" {
					actName = actCode
				}
				out.Allocations = append(out.Allocations, domain.PaketAssemblyAllocationPreview{
					Seq:               seq,
					PrimaryKodeProduk: primaryCode,
					PrimaryNamaProduk: primaryName,
					ActualKodeProduk:  actCode,
					ActualNamaProduk:  actName,
					IsSubstituted:     isSub,
					QtyPerPaket:       roundMoney2(take / in.QtyPaket),
					RequiredTotalQty:  take,
					AvailableStock:    avail,
					AllocatedQty:      take,
					ShortageQty:       shortage,
					HPPUnit:           hppU,
					HPPTotal:          hppTot,
				})
				allocatedSum += take
				seq++
			}
			if allocatedSum+1e-6 < reqTotal {
				out.CanExecute = false
				out.Warnings = append(out.Warnings, fmt.Sprintf("Total alokasi untuk %s (%.0f) masih kurang dari kebutuhan BOM (%.0f).", primaryName, allocatedSum, reqTotal))
			}
			continue
		}

		availPrimary := remStock[primaryKey]
		primaryHPP := in.HPPBySKU[primaryKey]
		if primaryHPP == 0 {
			primaryHPP = item.HPPUnit
		}

		takePrimary := math.Min(math.Max(0, availPrimary), reqTotal)
		remainingNeed := roundMoney2(reqTotal - takePrimary)

		if takePrimary > 0 || remainingNeed <= 0 || !(in.AllowSubstitute && item.AllowSubstitute && len(item.Substitutes) > 0) {
			shortage := 0.0
			if remainingNeed > 0 && !(in.AllowSubstitute && item.AllowSubstitute && len(item.Substitutes) > 0) {
				shortage = remainingNeed
				out.CanExecute = false
				out.Warnings = append(out.Warnings, fmt.Sprintf("Stok %s (%s) kurang %.0f pcs (tersedia %.0f, butuh %.0f).", primaryName, primaryCode, shortage, availPrimary, reqTotal))
			}
			if takePrimary > 0 || shortage > 0 {
				remStock[primaryKey] = availPrimary - takePrimary
				hppTot := roundMoney2(takePrimary * primaryHPP)
				out.TotalHPP += hppTot
				out.Allocations = append(out.Allocations, domain.PaketAssemblyAllocationPreview{
					Seq:               seq,
					PrimaryKodeProduk: primaryCode,
					PrimaryNamaProduk: primaryName,
					ActualKodeProduk:  primaryCode,
					ActualNamaProduk:  primaryName,
					IsSubstituted:     false,
					QtyPerPaket:       roundMoney2(takePrimary / in.QtyPaket),
					RequiredTotalQty:  reqTotal,
					AvailableStock:    availPrimary,
					AllocatedQty:      takePrimary,
					ShortageQty:       shortage,
					HPPUnit:           primaryHPP,
					HPPTotal:          hppTot,
				})
				seq++
			}
		}

		if remainingNeed > 0 && in.AllowSubstitute && item.AllowSubstitute && len(item.Substitutes) > 0 {
			subs := append([]domain.PaketSubstituteItem(nil), item.Substitutes...)
			sort.SliceStable(subs, func(i, j int) bool {
				if subs[i].Priority != subs[j].Priority {
					return subs[i].Priority < subs[j].Priority
				}
				return subs[i].SubstituteKodeProduk < subs[j].SubstituteKodeProduk
			})

			for _, sub := range subs {
				if remainingNeed <= 1e-6 {
					break
				}
				subCode := strings.TrimSpace(sub.SubstituteKodeProduk)
				subKey := strings.ToUpper(subCode)
				ratio := sub.QtyRatio
				if ratio <= 0 {
					ratio = 1
				}
				availSub := remStock[subKey]
				if availSub <= 0 {
					continue
				}
				needSubUnits := roundMoney2(remainingNeed * ratio)
				takeSub := math.Min(availSub, needSubUnits)
				if takeSub <= 0 {
					continue
				}
				coveredPrimary := roundMoney2(takeSub / ratio)
				remStock[subKey] = availSub - takeSub
				remainingNeed = roundMoney2(math.Max(0, remainingNeed-coveredPrimary))
				out.HasSubstitution = true

				subHPP := in.HPPBySKU[subKey]
				if subHPP == 0 {
					subHPP = sub.HPPUnit
				}
				hppTot := roundMoney2(takeSub * subHPP)
				out.TotalHPP += hppTot
				subName := sub.SubstituteNamaProduk
				if subName == "" {
					subName = in.NameBySKU[subKey]
				}
				if subName == "" {
					subName = subCode
				}
				out.Allocations = append(out.Allocations, domain.PaketAssemblyAllocationPreview{
					Seq:               seq,
					PrimaryKodeProduk: primaryCode,
					PrimaryNamaProduk: primaryName,
					ActualKodeProduk:  subCode,
					ActualNamaProduk:  subName,
					IsSubstituted:     true,
					QtyPerPaket:       roundMoney2(takeSub / in.QtyPaket),
					RequiredTotalQty:  needSubUnits,
					AvailableStock:    availSub,
					AllocatedQty:      takeSub,
					ShortageQty:       0,
					HPPUnit:           subHPP,
					HPPTotal:          hppTot,
				})
				out.Warnings = append(out.Warnings, fmt.Sprintf("Auto-Substitusi: %.0f pcs %s digantikan oleh %s (%s).", takeSub, primaryName, subName, subCode))
				seq++
			}

			if remainingNeed > 1e-6 {
				out.CanExecute = false
				out.Warnings = append(out.Warnings, fmt.Sprintf("Stok %s + seluruh substitusi masih kurang %.0f pcs.", primaryName, remainingNeed))
				out.Allocations = append(out.Allocations, domain.PaketAssemblyAllocationPreview{
					Seq:               seq,
					PrimaryKodeProduk: primaryCode,
					PrimaryNamaProduk: primaryName,
					ActualKodeProduk:  primaryCode,
					ActualNamaProduk:  primaryName,
					IsSubstituted:     false,
					QtyPerPaket:       0,
					RequiredTotalQty:  remainingNeed,
					AvailableStock:    math.Max(0, availPrimary-takePrimary),
					AllocatedQty:      0,
					ShortageQty:       remainingNeed,
					HPPUnit:           primaryHPP,
					HPPTotal:          0,
				})
				seq++
			}
		}
	}

	out.TotalHPP = roundMoney2(out.TotalHPP)
	if in.QtyPaket > 0 {
		out.HPPPerPaket = roundMoney2(out.TotalHPP / in.QtyPaket)
	}
	return out
}

func (r *BackofficeRepository) loadPaketByCode(ctx context.Context, kodePaket, kodeCabang string) (*domain.PaketBundlingRow, error) {
	all, err := r.ListPaketBundlingWithBranch(ctx, kodeCabang)
	if err != nil {
		return nil, err
	}
	for i := range all {
		if strings.EqualFold(all[i].KodePaket, strings.TrimSpace(kodePaket)) {
			return &all[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) loadBranchProductSnapshots(ctx context.Context, kodeCabang string, skus []string) (stockMap map[string]float64, nameMap map[string]string, hppMap map[string]float64, err error) {
	stockMap = make(map[string]float64)
	nameMap = make(map[string]string)
	hppMap = make(map[string]float64)
	if len(skus) == 0 {
		return stockMap, nameMap, hppMap, nil
	}

	uniq := make([]string, 0, len(skus))
	seen := make(map[string]struct{})
	for _, s := range skus {
		clean := strings.TrimSpace(s)
		if clean == "" {
			continue
		}
		k := strings.ToUpper(clean)
		if _, ok := seen[k]; !ok {
			seen[k] = struct{}{}
			uniq = append(uniq, clean)
		}
	}
	if len(uniq) == 0 {
		return stockMap, nameMap, hppMap, nil
	}

	rows, qErr := r.pool.Query(ctx, `
SELECT
p.kode_produk,
COALESCE(p.nama_produk, p.kode_produk),
COALESCE(p.hpp, 0)::float8,
COALESCE((
SELECT SUM(COALESCE(sl.qty_fisik, 0) - COALESCE(sl.qty_booked, 0))::float8
FROM public.t_stok_lokasi sl
WHERE LOWER(BTRIM(sl.kode_produk)) = LOWER(BTRIM(p.kode_produk))
  AND LOWER(BTRIM(sl.kode_cabang)) = LOWER(BTRIM($1))
), 0)::float8
FROM public.t_produk p
WHERE UPPER(BTRIM(p.kode_produk)) = ANY($2::text[])
`, strings.TrimSpace(kodeCabang), upperSlice(uniq))
	if qErr != nil {
		return nil, nil, nil, qErr
	}
	defer rows.Close()

	for rows.Next() {
		var code, name string
		var hpp, avail float64
		if err := rows.Scan(&code, &name, &hpp, &avail); err != nil {
			return nil, nil, nil, err
		}
		k := strings.ToUpper(strings.TrimSpace(code))
		stockMap[k] = avail
		nameMap[k] = name
		hppMap[k] = hpp
	}
	return stockMap, nameMap, hppMap, rows.Err()
}

func upperSlice(in []string) []string {
	out := make([]string, len(in))
	for i, v := range in {
		out[i] = strings.ToUpper(strings.TrimSpace(v))
	}
	return out
}

func (r *BackofficeRepository) PreviewPaketAssembly(ctx context.Context, kodePaket string, req domain.PaketAssemblyRequest) (*domain.PaketAssemblyPreviewResult, error) {
	branch := strings.TrimSpace(req.KodeCabang)
	if branch == "" {
		return nil, fmt.Errorf("%w: kode_cabang wajib dipilih", domain.ErrInvalidInput)
	}
	if req.QtyPaket <= 0 {
		return nil, fmt.Errorf("%w: qty_paket harus lebih besar dari 0", domain.ErrInvalidInput)
	}
	asmType := strings.ToUpper(strings.TrimSpace(req.AssemblyType))
	if asmType != "DISASSEMBLE" {
		asmType = "GENERATE"
	}

	pkt, err := r.loadPaketByCode(ctx, kodePaket, branch)
	if err != nil {
		return nil, err
	}
	skuPaket := pkt.SkuProduk
	if strings.TrimSpace(skuPaket) == "" {
		skuPaket = pkt.KodePaket
	}

	allSKUs := []string{skuPaket}
	for _, it := range pkt.Items {
		allSKUs = append(allSKUs, it.KodeProduk)
		for _, sub := range it.Substitutes {
			allSKUs = append(allSKUs, sub.SubstituteKodeProduk)
		}
	}
	for _, ma := range req.Allocations {
		allSKUs = append(allSKUs, ma.ActualKodeProduk)
	}

	stockMap, nameMap, hppMap, err := r.loadBranchProductSnapshots(ctx, branch, allSKUs)
	if err != nil {
		return nil, err
	}

	curPaketStock := stockMap[strings.ToUpper(strings.TrimSpace(skuPaket))]

	subOpts := make([]domain.PaketAssemblySubstituteOption, 0)
	for _, it := range pkt.Items {
		for _, sub := range it.Substitutes {
			sk := strings.ToUpper(strings.TrimSpace(sub.SubstituteKodeProduk))
			nm := sub.SubstituteNamaProduk
			if nm == "" {
				nm = nameMap[sk]
			}
			hppU := hppMap[sk]
			if hppU == 0 {
				hppU = sub.HPPUnit
			}
			subOpts = append(subOpts, domain.PaketAssemblySubstituteOption{
				PrimaryKodeProduk:    it.KodeProduk,
				SubstituteKodeProduk: sub.SubstituteKodeProduk,
				SubstituteNamaProduk: nm,
				Priority:             sub.Priority,
				QtyRatio:             sub.QtyRatio,
				AvailableStock:       stockMap[sk],
				HPPUnit:              hppU,
			})
		}
	}

	if asmType == "DISASSEMBLE" {
		canExec := curPaketStock >= req.QtyPaket-1e-9
		warnings := make([]string, 0)
		if !canExec {
			warnings = append(warnings, fmt.Sprintf("Stok paket %s di %s hanya %.0f pcs (tidak cukup untuk dibongkar %.0f pcs).", skuPaket, branch, curPaketStock, req.QtyPaket))
		}
		allocs := make([]domain.PaketAssemblyAllocationPreview, 0, len(pkt.Items))
		totalHPP := 0.0
		for idx, it := range pkt.Items {
			k := strings.ToUpper(strings.TrimSpace(it.KodeProduk))
			retQty := roundMoney2(it.Jumlah * req.QtyPaket)
			hppU := hppMap[k]
			if hppU == 0 {
				hppU = it.HPPUnit
			}
			hppTot := roundMoney2(retQty * hppU)
			totalHPP += hppTot
			allocs = append(allocs, domain.PaketAssemblyAllocationPreview{
				Seq:               idx + 1,
				PrimaryKodeProduk: it.KodeProduk,
				PrimaryNamaProduk: it.NamaProduk,
				ActualKodeProduk:  it.KodeProduk,
				ActualNamaProduk:  it.NamaProduk,
				IsSubstituted:     false,
				QtyPerPaket:       it.Jumlah,
				RequiredTotalQty:  retQty,
				AvailableStock:    stockMap[k],
				AllocatedQty:      retQty,
				ShortageQty:       0,
				HPPUnit:           hppU,
				HPPTotal:          hppTot,
			})
		}
		totalHPP = roundMoney2(totalHPP)
		return &domain.PaketAssemblyPreviewResult{
			AssemblyType:       asmType,
			KodeCabang:         branch,
			KodePaket:          pkt.KodePaket,
			NamaPaket:          pkt.NamaPaket,
			SkuPaket:           skuPaket,
			QtyPaket:           req.QtyPaket,
			CurrentPaketStock:  curPaketStock,
			ProjectedPaketQty:  roundMoney2(curPaketStock - req.QtyPaket),
			CanExecute:         canExec,
			HasSubstitution:    false,
			EstimatedHPPPerPkt: roundMoney2(totalHPP / req.QtyPaket),
			EstimatedTotalHPP:  totalHPP,
			Warnings:           warnings,
			Allocations:        allocs,
			SubstituteOptions:  subOpts,
		}, nil
	}

	allowSub := pkt.AllowSubstitute
	if req.AllowAutoSubstitute != nil {
		allowSub = *req.AllowAutoSubstitute
	}

	plan := planGenerateAllocations(bomPlanInput{
		Items:             pkt.Items,
		QtyPaket:          req.QtyPaket,
		AllowSubstitute:   allowSub,
		StockBySKU:        stockMap,
		NameBySKU:         nameMap,
		HPPBySKU:          hppMap,
		ManualAllocations: req.Allocations,
	})

	return &domain.PaketAssemblyPreviewResult{
		AssemblyType:       "GENERATE",
		KodeCabang:         branch,
		KodePaket:          pkt.KodePaket,
		NamaPaket:          pkt.NamaPaket,
		SkuPaket:           skuPaket,
		QtyPaket:           req.QtyPaket,
		CurrentPaketStock:  curPaketStock,
		ProjectedPaketQty:  roundMoney2(curPaketStock + req.QtyPaket),
		CanExecute:         plan.CanExecute,
		HasSubstitution:    plan.HasSubstitution,
		EstimatedHPPPerPkt: plan.HPPPerPaket,
		EstimatedTotalHPP:  plan.TotalHPP,
		Warnings:           plan.Warnings,
		Allocations:        plan.Allocations,
		SubstituteOptions:  subOpts,
	}, nil
}

func adjustBranchStockAtomicallyTx(ctx context.Context, tx pgx.Tx, kodeCabang, kodeProduk string, delta float64, disallowNegative bool) error {
	var curFisik, curBooked float64
	var exists bool
	err := tx.QueryRow(ctx, `
SELECT COALESCE(qty_fisik, 0)::float8, COALESCE(qty_booked, 0)::float8
FROM public.t_stok_lokasi
WHERE LOWER(BTRIM(kode_cabang)) = LOWER(BTRIM($1))
  AND LOWER(BTRIM(kode_produk)) = LOWER(BTRIM($2))
FOR UPDATE
`, kodeCabang, kodeProduk).Scan(&curFisik, &curBooked)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			exists = false
		} else {
			return err
		}
	} else {
		exists = true
	}

	avail := curFisik - curBooked
	if disallowNegative && delta < 0 && avail+delta < -1e-9 {
		return fmt.Errorf("%w: stok %s di %s tidak mencukupi (tersedia %.0f, butuh %.0f)", domain.ErrInvalidInput, kodeProduk, kodeCabang, avail, -delta)
	}

	if exists {
		_, err = tx.Exec(ctx, `
UPDATE public.t_stok_lokasi
SET qty_fisik = COALESCE(qty_fisik, 0) + $3
WHERE LOWER(BTRIM(kode_cabang)) = LOWER(BTRIM($1))
  AND LOWER(BTRIM(kode_produk)) = LOWER(BTRIM($2))
`, kodeCabang, kodeProduk, delta)
		return err
	}

	_, err = tx.Exec(ctx, `
INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked)
VALUES ($1, $2, $3, 0)
`, kodeCabang, kodeProduk, delta)
	return err
}

func nextAssemblyNumberTx(ctx context.Context, tx pgx.Tx, asmType string) (string, error) {
	prefix := "ASM"
	if asmType == "DISASSEMBLE" {
		prefix = "DSM"
	}
	ym := time.Now().Format("0601")
	likePat := fmt.Sprintf("%s-%s-%%", prefix, ym)

	var maxSeq int
	if err := tx.QueryRow(ctx, `
SELECT COALESCE(MAX(CAST(RIGHT(assembly_no, 5) AS INTEGER)), 0)
FROM public.t_paket_assembly
WHERE assembly_no LIKE $1
  AND RIGHT(assembly_no, 5) ~ '^[0-9]{5}$'
`, likePat).Scan(&maxSeq); err != nil {
		return "", err
	}
	return fmt.Sprintf("%s-%s-%05d", prefix, ym, maxSeq+1), nil
}

func (r *BackofficeRepository) ExecutePaketAssembly(ctx context.Context, kodePaket string, req domain.PaketAssemblyRequest, actor string) (*domain.PaketAssemblyRow, error) {
	preview, err := r.PreviewPaketAssembly(ctx, kodePaket, req)
	if err != nil {
		return nil, err
	}
	if !preview.CanExecute {
		msg := "Stok tidak mencukupi untuk memproses paket"
		if len(preview.Warnings) > 0 {
			msg = strings.Join(preview.Warnings, " ")
		}
		return nil, fmt.Errorf("%w: %s", domain.ErrInvalidInput, msg)
	}

	var createdID int64
	var assemblyNo string
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var genErr error
		assemblyNo, genErr = nextAssemblyNumberTx(ctx, tx, preview.AssemblyType)
		if genErr != nil {
			return genErr
		}

		if preview.AssemblyType == "GENERATE" {
			for _, al := range preview.Allocations {
				if al.AllocatedQty <= 0 {
					continue
				}
				if err := adjustBranchStockAtomicallyTx(ctx, tx, preview.KodeCabang, al.ActualKodeProduk, -al.AllocatedQty, true); err != nil {
					return err
				}
				subTag := ""
				if al.IsSubstituted {
					subTag = fmt.Sprintf(" [SUBSTITUSI dari %s]", al.PrimaryKodeProduk)
				}
				ket := fmt.Sprintf("Generate Paket %s (%.0f pkt)%s", preview.KodePaket, preview.QtyPaket, subTag)
				if _, err := tx.Exec(ctx, `
INSERT INTO public.t_stok_histori (histori_oid, tanggal, no_transaksi, kode_pameran, kode_produk, jumlah, keterangan)
VALUES ($1::uuid, NOW(), $2, $3, $4, $5, $6)
`, newUUIDv4(), assemblyNo, preview.KodeCabang, al.ActualKodeProduk, -al.AllocatedQty, truncateString(ket, 100)); err != nil {
					return err
				}
			}

			if err := adjustBranchStockAtomicallyTx(ctx, tx, preview.KodeCabang, preview.SkuPaket, preview.QtyPaket, false); err != nil {
				return err
			}
			ketIn := fmt.Sprintf("Hasil Generate Paket %s (%s)", preview.KodePaket, preview.NamaPaket)
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_stok_histori (histori_oid, tanggal, no_transaksi, kode_pameran, kode_produk, jumlah, keterangan)
VALUES ($1::uuid, NOW(), $2, $3, $4, $5, $6)
`, newUUIDv4(), assemblyNo, preview.KodeCabang, preview.SkuPaket, preview.QtyPaket, truncateString(ketIn, 100)); err != nil {
				return err
			}

			if preview.EstimatedHPPPerPkt > 0 {
				_, _ = tx.Exec(ctx, `UPDATE public.t_paket SET hpp_paket = $2, update_by = $3, update_date = NOW() WHERE kode_paket = $1`, preview.KodePaket, preview.EstimatedHPPPerPkt, truncateString(actor, 50))
				_, _ = tx.Exec(ctx, `UPDATE public.t_produk SET hpp = $2 WHERE kode_produk = $1`, preview.SkuPaket, preview.EstimatedHPPPerPkt)
			}
		} else {
			if err := adjustBranchStockAtomicallyTx(ctx, tx, preview.KodeCabang, preview.SkuPaket, -preview.QtyPaket, true); err != nil {
				return err
			}
			ketOut := fmt.Sprintf("Bongkar Paket %s (%s)", preview.KodePaket, preview.NamaPaket)
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_stok_histori (histori_oid, tanggal, no_transaksi, kode_pameran, kode_produk, jumlah, keterangan)
VALUES ($1::uuid, NOW(), $2, $3, $4, $5, $6)
`, newUUIDv4(), assemblyNo, preview.KodeCabang, preview.SkuPaket, -preview.QtyPaket, truncateString(ketOut, 100)); err != nil {
				return err
			}

			for _, al := range preview.Allocations {
				if al.AllocatedQty <= 0 {
					continue
				}
				if err := adjustBranchStockAtomicallyTx(ctx, tx, preview.KodeCabang, al.ActualKodeProduk, al.AllocatedQty, false); err != nil {
					return err
				}
				ketRet := fmt.Sprintf("Pengembalian Komponen Bongkar Paket %s (%.0f pkt)", preview.KodePaket, preview.QtyPaket)
				if _, err := tx.Exec(ctx, `
INSERT INTO public.t_stok_histori (histori_oid, tanggal, no_transaksi, kode_pameran, kode_produk, jumlah, keterangan)
VALUES ($1::uuid, NOW(), $2, $3, $4, $5, $6)
`, newUUIDv4(), assemblyNo, preview.KodeCabang, al.ActualKodeProduk, al.AllocatedQty, truncateString(ketRet, 100)); err != nil {
					return err
				}
			}
		}

		if err := tx.QueryRow(ctx, `
INSERT INTO public.t_paket_assembly (
assembly_no, assembly_type, tenant_id, kode_cabang,
kode_paket, sku_paket, qty_paket, hpp_per_paket, total_hpp,
has_substitution, status, notes, created_by, created_at
) VALUES (
$1, $2, $3, $4,
$5, $6, $7, $8, $9,
$10, 'POSTED', NULLIF($11, ''), $12, NOW()
) RETURNING assembly_id
`, assemblyNo, preview.AssemblyType, tenantFilter, preview.KodeCabang,
			preview.KodePaket, preview.SkuPaket, preview.QtyPaket, preview.EstimatedHPPPerPkt, preview.EstimatedTotalHPP,
			preview.HasSubstitution, strings.TrimSpace(req.Notes), truncateString(actor, 64)).Scan(&createdID); err != nil {
			return err
		}

		for idx, al := range preview.Allocations {
			if al.AllocatedQty <= 0 {
				continue
			}
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_paket_assembly_item (
assembly_id, seq, primary_kode_produk, actual_kode_produk,
is_substituted, qty_per_paket, total_qty, hpp_unit, hpp_total
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
`, createdID, idx+1, al.PrimaryKodeProduk, al.ActualKodeProduk,
				al.IsSubstituted, al.QtyPerPaket, al.AllocatedQty, al.HPPUnit, al.HPPTotal); err != nil {
				return err
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	r.RecordAuditLog(ctx, actor, preview.AssemblyType, "t_paket_assembly", assemblyNo, nil, preview, "", fmt.Sprintf("%s %.0f paket %s di cabang %s", preview.AssemblyType, preview.QtyPaket, preview.KodePaket, preview.KodeCabang))

	list, err := r.ListPaketAssemblies(ctx, preview.KodePaket, preview.KodeCabang, 20)
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].AssemblyID == createdID {
			return &list[i], nil
		}
	}
	return &domain.PaketAssemblyRow{
		AssemblyID:      createdID,
		AssemblyNo:      assemblyNo,
		AssemblyType:    preview.AssemblyType,
		KodeCabang:      preview.KodeCabang,
		KodePaket:       preview.KodePaket,
		NamaPaket:       preview.NamaPaket,
		SkuPaket:        preview.SkuPaket,
		QtyPaket:        preview.QtyPaket,
		HPPPerPaket:     preview.EstimatedHPPPerPkt,
		TotalHPP:        preview.EstimatedTotalHPP,
		HasSubstitution: preview.HasSubstitution,
		Status:          "POSTED",
		CreatedBy:       actor,
	}, nil
}

func (r *BackofficeRepository) ListPaketAssemblies(ctx context.Context, kodePaket, kodeCabang string, limit int) ([]domain.PaketAssemblyRow, error) {
	if limit <= 0 || limit > 200 {
		limit = 60
	}
	rows, err := r.pool.Query(ctx, `
SELECT
a.assembly_id,
a.assembly_no,
a.assembly_type,
a.kode_cabang,
a.kode_paket,
COALESCE(pk.nama_paket, a.kode_paket),
a.sku_paket,
a.qty_paket::float8,
a.hpp_per_paket::float8,
a.total_hpp::float8,
a.has_substitution,
a.status,
COALESCE(a.notes, ''),
COALESCE(a.created_by, ''),
TO_CHAR(a.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI')
FROM public.t_paket_assembly a
LEFT JOIN public.t_paket pk ON pk.kode_paket = a.kode_paket
WHERE ($1 = '' OR LOWER(BTRIM(a.kode_paket)) = LOWER(BTRIM($1)))
  AND ($2 = '' OR LOWER(BTRIM(a.kode_cabang)) = LOWER(BTRIM($2)))
ORDER BY a.assembly_id DESC
LIMIT $3
`, strings.TrimSpace(kodePaket), strings.TrimSpace(kodeCabang), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.PaketAssemblyRow, 0)
	idxByID := make(map[int64]int)
	ids := make([]int64, 0)
	for rows.Next() {
		var row domain.PaketAssemblyRow
		if err := rows.Scan(
			&row.AssemblyID, &row.AssemblyNo, &row.AssemblyType,
			&row.KodeCabang, &row.KodePaket, &row.NamaPaket,
			&row.SkuPaket, &row.QtyPaket, &row.HPPPerPaket,
			&row.TotalHPP, &row.HasSubstitution, &row.Status,
			&row.Notes, &row.CreatedBy, &row.CreatedAt,
		); err != nil {
			return nil, err
		}
		row.Items = []domain.PaketAssemblyItemRow{}
		idxByID[row.AssemblyID] = len(out)
		ids = append(ids, row.AssemblyID)
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return out, nil
	}

	iRows, iErr := r.pool.Query(ctx, `
SELECT
ai.assembly_id,
ai.item_id,
ai.seq,
ai.primary_kode_produk,
COALESCE(p1.nama_produk, ai.primary_kode_produk),
ai.actual_kode_produk,
COALESCE(p2.nama_produk, ai.actual_kode_produk),
ai.is_substituted,
ai.qty_per_paket::float8,
ai.total_qty::float8,
ai.hpp_unit::float8,
ai.hpp_total::float8
FROM public.t_paket_assembly_item ai
LEFT JOIN public.t_produk p1 ON p1.kode_produk = ai.primary_kode_produk
LEFT JOIN public.t_produk p2 ON p2.kode_produk = ai.actual_kode_produk
WHERE ai.assembly_id = ANY($1::bigint[])
ORDER BY ai.assembly_id DESC, ai.seq ASC
`, ids)
	if iErr == nil {
		defer iRows.Close()
		for iRows.Next() {
			var asmID int64
			var it domain.PaketAssemblyItemRow
			if iRows.Scan(
				&asmID, &it.ItemID, &it.Seq,
				&it.PrimaryKodeProduk, &it.PrimaryNamaProduk,
				&it.ActualKodeProduk, &it.ActualNamaProduk,
				&it.IsSubstituted, &it.QtyPerPaket, &it.TotalQty,
				&it.HPPUnit, &it.HPPTotal,
			) == nil {
				if idx, ok := idxByID[asmID]; ok {
					out[idx].Items = append(out[idx].Items, it)
				}
			}
		}
	}

	return out, nil
}
