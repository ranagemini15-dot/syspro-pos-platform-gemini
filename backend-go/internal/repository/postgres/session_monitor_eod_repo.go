package postgres

import (
	"context"
	"encoding/json"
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

func computeSafeDropTotal(flows []domain.ShiftCashFlowRow) float64 {
	var total float64
	for _, cf := range flows {
		if !strings.EqualFold(cf.JenisTransaksi, "KELUAR") {
			continue
		}
		lowCat := strings.ToLower(cf.Kategori)
		if cf.IsSafeDrop || strings.Contains(lowCat, "safe drop") || strings.Contains(lowCat, "setor brankas") {
			total += cf.Jumlah
		}
	}
	return roundCurrency(total)
}

func reconcileNonCashItems(
	breakdown []domain.ShiftPaymentSummary,
	submitted []domain.NonCashReconciliationItem,
) ([]domain.NonCashReconciliationItem, float64, []byte) {
	sysMap := make(map[string]float64)
	for _, pb := range breakdown {
		m := strings.ToLower(strings.TrimSpace(pb.PaymentMethod))
		if m == "" || m == domain.PaymentMethodCash {
			continue
		}
		sysMap[m] += pb.TotalAmount
	}

	subMap := make(map[string]domain.NonCashReconciliationItem)
	for _, item := range submitted {
		m := strings.ToLower(strings.TrimSpace(item.PaymentMethod))
		if m == "" || m == domain.PaymentMethodCash {
			continue
		}
		subMap[m] = item
	}

	keysSet := make(map[string]struct{})
	for k := range sysMap {
		keysSet[k] = struct{}{}
	}
	for k := range subMap {
		keysSet[k] = struct{}{}
	}
	if len(keysSet) == 0 {
		return nil, 0, nil
	}

	keys := make([]string, 0, len(keysSet))
	for k := range keysSet {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	out := make([]domain.NonCashReconciliationItem, 0, len(keys))
	var totalVar float64
	for _, k := range keys {
		sysAmt := roundCurrency(sysMap[k])
		sub, hasSub := subMap[k]
		actualAmt := sysAmt
		refNote := ""
		if hasSub {
			actualAmt = roundCurrency(math.Max(0, sub.ActualAmount))
			refNote = strings.TrimSpace(sub.RefNote)
		}
		variance := roundCurrency(actualAmt - sysAmt)
		totalVar += variance
		out = append(out, domain.NonCashReconciliationItem{
			PaymentMethod: k,
			SystemAmount:  sysAmt,
			ActualAmount:  actualAmt,
			Variance:      variance,
			RefNote:       refNote,
		})
	}
	b, _ := json.Marshal(out)
	return out, roundCurrency(totalVar), b
}

func (r *SessionRepository) RecordCashFlowWithAuth(
	ctx context.Context,
	sessionID int64,
	kodeCabang, jenis, kategori string,
	jumlah float64,
	keterangan string,
	isSafeDrop bool,
	supervisorPIN string,
	actorUserName string,
	canOverrideOwner bool,
) (*domain.ShiftCashFlowRow, error) {
	j := strings.ToUpper(strings.TrimSpace(jenis))
	if isSafeDrop {
		j = "KELUAR"
	}
	if j != "MASUK" && j != "KELUAR" {
		return nil, fmt.Errorf("%w: jenis_transaksi harus MASUK atau KELUAR", domain.ErrInvalidInput)
	}
	if jumlah <= 0 {
		return nil, fmt.Errorf("%w: jumlah kas harus lebih dari 0", domain.ErrInvalidInput)
	}

	cat := strings.TrimSpace(kategori)
	if isSafeDrop {
		if cat == "" {
			cat = "Safe Drop (Setor Brankas)"
		}
	} else if cat == "" {
		if j == "MASUK" {
			cat = "Tambah Modal / Kas Masuk"
		} else {
			cat = "Petty Cash / Operasional"
		}
	}

	var row domain.ShiftCashFlowRow
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Kunci & validasi sesi kasir masih OPEN dan berada dalam tenant yang sah
		var sessStatus, sessBranch string
		if err := tx.QueryRow(ctx, `
SELECT COALESCE(status_sesi, ''), COALESCE(kode_cabang, '')
FROM public.t_sesi_kasir
WHERE id_sesi = $1
  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
FOR UPDATE
`, sessionID, tenantFilter).Scan(&sessStatus, &sessBranch); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return fmt.Errorf("lock session for cashflow: %w", err)
		}
		if !strings.EqualFold(sessStatus, domain.SessionStatusOpen) {
			return domain.ErrSessionNotOpen
		}
		if strings.TrimSpace(sessBranch) != "" {
			kodeCabang = strings.TrimSpace(sessBranch)
		}

		pol := r.loadShiftPolicyTx(ctx, tx)
		needsPin := isSafeDrop || (j == "KELUAR" && pol.CashOutPINThreshold > 0 && jumlah >= pol.CashOutPINThreshold)

		verifiedBy := ""
		var verifiedAt *time.Time

		if needsPin {
			if strings.TrimSpace(supervisorPIN) != "" {
				spvName, pinErr := r.verifySupervisorPINTx(ctx, tx, supervisorPIN)
				if pinErr != nil {
					return pinErr
				}
				verifiedBy = spvName
				now := time.Now()
				verifiedAt = &now
			} else if canOverrideOwner {
				verifiedBy = strings.TrimSpace(actorUserName)
				now := time.Now()
				verifiedAt = &now
			} else {
				msg := fmt.Sprintf("Kas keluar >= Rp %.0f wajib otorisasi PIN 6-digit Supervisor.", pol.CashOutPINThreshold)
				if isSafeDrop {
					msg = "Safe Drop (Setor Brankas) wajib otorisasi PIN 6-digit Supervisor."
				}
				return &domain.ShiftCloseGuardError{
					Code:               "SHIFT_CASHFLOW_PIN_REQUIRED",
					Message:            msg,
					NeedsSupervisorPIN: true,
				}
			}
		}

		ref := fmt.Sprintf("SESI-%d", sessionID)
		snap := resolveOrgSnapshotByCode(ctx, tx, kodeCabang)

		if err := tx.QueryRow(ctx, `
INSERT INTO public.t_arus_kas (
tanggal, kode_cabang, tenant_id, entity_id, branch_id, outlet_id,
jenis_transaksi, kategori, jumlah, keterangan, no_referensi,
is_safe_drop, verified_by, verified_at
)
VALUES (NOW(), $1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), $10, $11, NULLIF($12, ''), $13)
RETURNING id_arus, tanggal, COALESCE(kode_cabang, ''), COALESCE(jenis_transaksi, ''),
          COALESCE(kategori, ''), COALESCE(jumlah, 0)::float8, COALESCE(keterangan, ''),
          COALESCE(no_referensi, ''), COALESCE(is_safe_drop, false), COALESCE(verified_by, ''), verified_at
`,
			strings.TrimSpace(kodeCabang), snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID,
			j, truncateString(cat, 50), roundCurrency(jumlah), strings.TrimSpace(keterangan), ref,
			isSafeDrop, verifiedBy, verifiedAt,
		).Scan(
			&row.IDArus, &row.Tanggal, &row.KodeCabang, &row.JenisTransaksi,
			&row.Kategori, &row.Jumlah, &row.Keterangan, &row.NoReferensi,
			&row.IsSafeDrop, &row.VerifiedBy, &row.VerifiedAt,
		); err != nil {
			return fmt.Errorf("insert t_arus_kas auth: %w", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func (r *SessionRepository) ListShiftMonitor(
	ctx context.Context,
	startDate, endDate, kodeCabang, status string,
) (*domain.ShiftMonitorListResult, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	res := &domain.ShiftMonitorListResult{
		Items: make([]domain.ShiftMonitorRow, 0),
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
SELECT
s.id_sesi,
COALESCE(s.kode_cabang, ''),
COALESCE(s.user_id, ''),
COALESCE(NULLIF(BTRIM(u.full_name), ''), NULLIF(BTRIM(u.user_name), ''), s.user_id, '-'),
s.waktu_buka,
s.waktu_tutup,
COALESCE(s.status_sesi, ''),
COALESCE(s.modal_awal, 0)::float8,
COALESCE(s.total_penjualan_sistem, 0)::float8,
COALESCE(s.total_uang_fisik, 0)::float8,
COALESCE(s.selisih, 0)::float8,
COALESCE(s.non_cash_variance_total, 0)::float8,
COALESCE(s.retained_float, 0)::float8,
COALESCE(s.cash_to_deposit, 0)::float8,
COALESCE(s.blind_closing_used, false),
COALESCE(s.variance_reason, ''),
COALESCE(s.verified_by, ''),
COALESCE(s.is_force_closed, false),
COALESCE(s.force_closed_by, ''),
COALESCE(s.force_close_reason, ''),
COALESCE(s.opening_denominations::text, ''),
COALESCE(s.closing_denominations::text, ''),
COALESCE(s.non_cash_reconciliation::text, '')
FROM public.t_sesi_kasir s
LEFT JOIN public.t_user u ON u.user_id::text = BTRIM(s.user_id::text)
WHERE ($1::bigint IS NULL OR s.tenant_id IS NULL OR s.tenant_id = $1)
  AND ($2 = '' OR (s.waktu_buka AT TIME ZONE 'Asia/Jakarta')::date >= $2::date)
  AND ($3 = '' OR (s.waktu_buka AT TIME ZONE 'Asia/Jakarta')::date <= $3::date)
  AND ($4 = '' OR LOWER(COALESCE(s.kode_cabang, '')) = LOWER($4))
  AND ($5 = '' OR UPPER(COALESCE(s.status_sesi, '')) = UPPER($5))
ORDER BY CASE WHEN UPPER(COALESCE(s.status_sesi, '')) = 'OPEN' THEN 0 ELSE 1 END,
         s.waktu_buka DESC, s.id_sesi DESC
LIMIT 200
`, tenantFilter, strings.TrimSpace(startDate), strings.TrimSpace(endDate), strings.TrimSpace(kodeCabang), strings.TrimSpace(status))
		if err != nil {
			return fmt.Errorf("list shift monitor: %w", err)
		}
		defer rows.Close()

		type rawItem struct {
			row         domain.ShiftMonitorRow
			openDenomJS string
			denomJS     string
			ncJS        string
		}
		rawList := make([]rawItem, 0)
		for rows.Next() {
			var it rawItem
			if err := rows.Scan(
				&it.row.IDSesi, &it.row.KodeCabang, &it.row.UserID, &it.row.CashierName,
				&it.row.WaktuBuka, &it.row.WaktuTutup, &it.row.StatusSesi,
				&it.row.ModalAwal, &it.row.TotalPenjualanSistem, &it.row.TotalUangFisik,
				&it.row.Selisih, &it.row.NonCashVarianceTotal, &it.row.RetainedFloat,
				&it.row.CashToDeposit, &it.row.BlindClosingUsed, &it.row.VarianceReason,
				&it.row.VerifiedBy, &it.row.IsForceClosed, &it.row.ForceClosedBy,
				&it.row.ForceCloseReason, &it.openDenomJS, &it.denomJS, &it.ncJS,
			); err != nil {
				return fmt.Errorf("scan shift monitor: %w", err)
			}
			if it.openDenomJS != "" {
				_ = json.Unmarshal([]byte(it.openDenomJS), &it.row.OpeningDenominations)
			}
			if it.denomJS != "" {
				_ = json.Unmarshal([]byte(it.denomJS), &it.row.ClosingDenominations)
			}
			if it.ncJS != "" {
				_ = json.Unmarshal([]byte(it.ncJS), &it.row.NonCashReconciliation)
			}
			rawList = append(rawList, it)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		if len(rawList) == 0 {
			return nil
		}

		// Batched aggregation (2 queries total instead of 2*N queries)
		minOpen := rawList[0].row.WaktuBuka
		var maxClose time.Time
		hasOpenShift := false
		userSet := make(map[string]struct{})
		refList := make([]string, 0, len(rawList))
		for _, it := range rawList {
			if it.row.WaktuBuka.Before(minOpen) {
				minOpen = it.row.WaktuBuka
			}
			if it.row.WaktuTutup == nil {
				hasOpenShift = true
			} else if it.row.WaktuTutup.After(maxClose) {
				maxClose = *it.row.WaktuTutup
			}
			uid := strings.TrimSpace(it.row.UserID)
			if uid != "" {
				userSet[uid] = struct{}{}
			}
			refList = append(refList, fmt.Sprintf("SESI-%d", it.row.IDSesi))
		}
		var maxCloseArg *time.Time
		if !hasOpenShift && !maxClose.IsZero() {
			maxCloseArg = &maxClose
		}
		userIDs := make([]string, 0, len(userSet))
		for u := range userSet {
			userIDs = append(userIDs, u)
		}

		type payRec struct {
			cashierID string
			branch    string
			method    string
			txCode    string
			txTime    time.Time
			amount    float64
		}
		payByCashier := make(map[string][]payRec)
		if len(userIDs) > 0 {
			pRows, pErr := tx.Query(ctx, `
SELECT
    BTRIM(p.cashier_id::text),
    LOWER(COALESCE(m.kode_pameran, '')),
    LOWER(COALESCE(NULLIF(BTRIM(p.payment_method), ''), 'cash')),
    p.kode_penjualan,
    p.transaction_time,
    COALESCE(p.amount, 0)::float8
FROM public.t_payment p
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = p.kode_penjualan
WHERE BTRIM(p.cashier_id::text) = ANY($1::text[])
  AND p.transaction_time >= $2
  AND ($3::timestamptz IS NULL OR p.transaction_time <= $3)
  AND COALESCE(BTRIM(m.status), 'N') = 'N'
  AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
`, userIDs, minOpen, maxCloseArg)
			if pErr == nil {
				for pRows.Next() {
					var pr payRec
					if pRows.Scan(&pr.cashierID, &pr.branch, &pr.method, &pr.txCode, &pr.txTime, &pr.amount) == nil {
						payByCashier[pr.cashierID] = append(payByCashier[pr.cashierID], pr)
					}
				}
				pRows.Close()
			}
		}

		flowsByRef := make(map[string][]domain.ShiftCashFlowRow)
		legacyFlows := make([]domain.ShiftCashFlowRow, 0)
		cfRows, cfErr := tx.Query(ctx, `
SELECT id_arus, tanggal, COALESCE(kode_cabang, ''), COALESCE(jenis_transaksi, ''),
       COALESCE(kategori, ''), COALESCE(jumlah, 0)::float8, COALESCE(keterangan, ''), COALESCE(no_referensi, ''),
       COALESCE(is_safe_drop, false), COALESCE(verified_by, ''), verified_at
FROM public.t_arus_kas
WHERE no_referensi = ANY($1::text[])
   OR (
       COALESCE(BTRIM(no_referensi), '') = ''
       AND tanggal >= $2
       AND ($3::timestamptz IS NULL OR tanggal <= $3)
   )
ORDER BY tanggal DESC, id_arus DESC
`, refList, minOpen, maxCloseArg)
		if cfErr == nil {
			for cfRows.Next() {
				var cf domain.ShiftCashFlowRow
				if cfRows.Scan(&cf.IDArus, &cf.Tanggal, &cf.KodeCabang, &cf.JenisTransaksi, &cf.Kategori, &cf.Jumlah, &cf.Keterangan, &cf.NoReferensi, &cf.IsSafeDrop, &cf.VerifiedBy, &cf.VerifiedAt) == nil {
					if strings.TrimSpace(cf.NoReferensi) != "" {
						flowsByRef[cf.NoReferensi] = append(flowsByRef[cf.NoReferensi], cf)
					} else {
						legacyFlows = append(legacyFlows, cf)
					}
				}
			}
			cfRows.Close()
		}

		for _, it := range rawList {
			row := it.row
			uid := strings.TrimSpace(row.UserID)
			branchLow := strings.ToLower(strings.TrimSpace(row.KodeCabang))

			type methodAgg struct {
				txSet map[string]struct{}
				total float64
			}
			aggByMethod := make(map[string]*methodAgg)
			var cashSales, nonCashSales float64

			for _, pr := range payByCashier[uid] {
				if branchLow != "" && pr.branch != branchLow {
					continue
				}
				if pr.txTime.Before(row.WaktuBuka) {
					continue
				}
				if row.WaktuTutup != nil && pr.txTime.After(*row.WaktuTutup) {
					continue
				}
				ma, ok := aggByMethod[pr.method]
				if !ok {
					ma = &methodAgg{txSet: make(map[string]struct{})}
					aggByMethod[pr.method] = ma
				}
				ma.txSet[pr.txCode] = struct{}{}
				ma.total += pr.amount
				if pr.method == domain.PaymentMethodCash {
					cashSales += pr.amount
				} else {
					nonCashSales += pr.amount
				}
			}

			breakdown := make([]domain.ShiftPaymentSummary, 0, len(aggByMethod))
			for method, ma := range aggByMethod {
				breakdown = append(breakdown, domain.ShiftPaymentSummary{
					PaymentMethod: method,
					TxCount:       int64(len(ma.txSet)),
					TotalAmount:   roundCurrency(ma.total),
				})
			}
			sort.Slice(breakdown, func(i, j int) bool {
				return breakdown[i].TotalAmount > breakdown[j].TotalAmount
			})

			ref := fmt.Sprintf("SESI-%d", row.IDSesi)
			flows := append([]domain.ShiftCashFlowRow(nil), flowsByRef[ref]...)
			for _, lf := range legacyFlows {
				if branchLow != "" && strings.ToLower(strings.TrimSpace(lf.KodeCabang)) != branchLow {
					continue
				}
				if lf.Tanggal.Before(row.WaktuBuka) {
					continue
				}
				if row.WaktuTutup != nil && lf.Tanggal.After(*row.WaktuTutup) {
					continue
				}
				flows = append(flows, lf)
			}

			var cashIn, cashOut float64
			for _, cf := range flows {
				if strings.EqualFold(cf.JenisTransaksi, "MASUK") {
					cashIn += cf.Jumlah
				} else if strings.EqualFold(cf.JenisTransaksi, "KELUAR") {
					cashOut += cf.Jumlah
				}
			}

			if cashSales == 0 && nonCashSales == 0 && row.TotalPenjualanSistem > 0 {
				cashSales = row.TotalPenjualanSistem
			}
			row.CashSalesTotal = roundCurrency(cashSales)
			row.NonCashTotal = roundCurrency(nonCashSales)
			row.CashInTotal = roundCurrency(cashIn)
			row.CashOutTotal = roundCurrency(cashOut)
			row.SafeDropTotal = computeSafeDropTotal(flows)
			row.ExpectedCash = roundCurrency(row.ModalAwal + cashSales + cashIn - cashOut)
			row.PaymentBreakdown = breakdown

			if strings.EqualFold(row.StatusSesi, domain.SessionStatusOpen) {
				res.OpenCount++
			} else {
				res.ClosedCount++
				res.TotalCashToDeposit = roundCurrency(res.TotalCashToDeposit + row.CashToDeposit)
				res.TotalCashVariance = roundCurrency(res.TotalCashVariance + row.Selisih)
				res.TotalNonCashVar = roundCurrency(res.TotalNonCashVar + row.NonCashVarianceTotal)
			}
			res.TotalSafeDrop = roundCurrency(res.TotalSafeDrop + row.SafeDropTotal)
			res.Items = append(res.Items, row)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return res, nil
}

func (r *SessionRepository) ForceCloseShift(
	ctx context.Context,
	sessionID int64,
	actorUserName string,
	physicalCash float64,
	retainedFloat float64,
	reason string,
) (*domain.CloseSessionResult, error) {
	var result *domain.CloseSessionResult
	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		return nil, fmt.Errorf("%w: alasan Force Close wajib diisi", domain.ErrInvalidInput)
	}

	tenantFilter := domain.EffectiveTenantFilter(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		locked, err := scanSession(tx.QueryRow(ctx, `
SELECT `+sessionSelectColumns+`
FROM public.t_sesi_kasir
WHERE id_sesi = $1
  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
FOR UPDATE
`, sessionID, tenantFilter))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return fmt.Errorf("lock force close session: %w", err)
		}
		if !strings.EqualFold(locked.StatusSesi, domain.SessionStatusOpen) {
			return domain.ErrSessionNotOpen
		}

		cashSales, nonCashSales, cashIn, cashOut, breakdown, flows := r.computeShiftFinancialsWithFlowsTx(ctx, tx, locked)
		if cashSales == 0 && nonCashSales == 0 && locked.TotalPenjualanSistem > 0 {
			cashSales = locked.TotalPenjualanSistem
		}
		safeDropTotal := computeSafeDropTotal(flows)
		expectedCash := roundCurrency(locked.ModalAwal + cashSales + cashIn - cashOut)
		phys := roundCurrency(math.Max(0, physicalCash))
		selisih := roundCurrency(phys - expectedCash)

		ret := roundCurrency(math.Max(0, retainedFloat))
		if ret > phys {
			ret = phys
		}
		deposit := roundCurrency(phys - ret)
		now := time.Now()
		vReason := "Force Close: " + cleanReason

		updated, err := scanSession(tx.QueryRow(ctx, `
UPDATE public.t_sesi_kasir
SET waktu_tutup = NOW(),
    total_uang_fisik = $2,
    selisih = $3,
    status_sesi = $4,
    retained_float = $5,
    cash_to_deposit = $6,
    variance_reason = $7,
    verified_by = $8,
    verified_at = $9,
    is_force_closed = true,
    force_closed_by = $8,
    force_close_reason = $10
WHERE id_sesi = $1
RETURNING `+sessionSelectColumns,
			sessionID, phys, selisih, domain.SessionStatusClosed,
			ret, deposit, vReason, strings.TrimSpace(actorUserName), now, cleanReason,
		))
		if err != nil {
			return fmt.Errorf("update force close session: %w", err)
		}

		vStatus := "BALANCED"
		if selisih > 0 {
			vStatus = "OVER"
		} else if selisih < 0 {
			vStatus = "SHORT"
		}

		updated.RetainedFloat = ret
		updated.CashToDeposit = deposit
		updated.VarianceReason = vReason
		updated.VerifiedBy = actorUserName
		updated.VerifiedAt = &now
		updated.IsForceClosed = true
		updated.ForceClosedBy = actorUserName
		updated.ForceCloseReason = cleanReason

		result = &domain.CloseSessionResult{
			Session:      updated,
			ExpectedCash: expectedCash,
			ClosingReceipt: domain.ClosingReceipt{
				IDSesi:               updated.IDSesi,
				KodeCabang:           updated.KodeCabang,
				CashierUserID:        updated.UserID,
				CashierUserName:      actorUserName + " (Force Close)",
				WaktuBuka:            updated.WaktuBuka,
				WaktuTutup:           now,
				ModalAwal:            updated.ModalAwal,
				TotalPenjualanSistem: updated.TotalPenjualanSistem,
				CashSalesTotal:       cashSales,
				NonCashTotal:         nonCashSales,
				CashInTotal:          cashIn,
				CashOutTotal:         cashOut,
				SafeDropTotal:        safeDropTotal,
				ExpectedCash:         expectedCash,
				TotalUangFisik:       updated.TotalUangFisik,
				Selisih:              updated.Selisih,
				VarianceStatus:       vStatus,
				VarianceReason:       vReason,
				VerifiedBy:           actorUserName,
				RetainedFloat:        ret,
				CashToDeposit:        deposit,
				PaymentBreakdown:     breakdown,
			},
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return result, nil
}

func (r *SessionRepository) GetStoreEODPreview(
	ctx context.Context,
	kodeCabang, businessDate string,
) (*domain.StoreEODPreview, error) {
	branch := strings.TrimSpace(kodeCabang)
	dateStr := strings.TrimSpace(businessDate)
	if branch == "" || dateStr == "" {
		return nil, fmt.Errorf("%w: kode_cabang dan business_date wajib diisi", domain.ErrInvalidInput)
	}
	if _, err := time.Parse("2006-01-02", dateStr); err != nil {
		return nil, fmt.Errorf("%w: format business_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}

	mon, err := r.ListShiftMonitor(ctx, dateStr, dateStr, branch, "")
	if err != nil {
		return nil, err
	}

	preview := &domain.StoreEODPreview{
		KodeCabang:     branch,
		BusinessDate:   dateStr,
		Shifts:         mon.Items,
		PaymentSummary: make([]domain.ShiftPaymentSummary, 0),
	}

	payAgg := make(map[string]*domain.ShiftPaymentSummary)
	for _, s := range mon.Items {
		if strings.EqualFold(s.StatusSesi, domain.SessionStatusOpen) {
			preview.OpenShiftCount++
		} else {
			preview.ClosedShiftCount++
		}
		preview.TotalCashSales = roundCurrency(preview.TotalCashSales + s.CashSalesTotal)
		preview.TotalNonCashSales = roundCurrency(preview.TotalNonCashSales + s.NonCashTotal)
		preview.TotalGrossSales = roundCurrency(preview.TotalGrossSales + s.CashSalesTotal + s.NonCashTotal)
		preview.TotalSafeDrop = roundCurrency(preview.TotalSafeDrop + s.SafeDropTotal)
		preview.TotalCashToDeposit = roundCurrency(preview.TotalCashToDeposit + s.CashToDeposit)
		preview.TotalRetainedFloat = roundCurrency(preview.TotalRetainedFloat + s.RetainedFloat)
		preview.TotalCashVariance = roundCurrency(preview.TotalCashVariance + s.Selisih)
		preview.TotalNonCashVariance = roundCurrency(preview.TotalNonCashVariance + s.NonCashVarianceTotal)

		for _, pb := range s.PaymentBreakdown {
			m := strings.ToLower(strings.TrimSpace(pb.PaymentMethod))
			if m == "" {
				m = "cash"
			}
			agg, ok := payAgg[m]
			if !ok {
				agg = &domain.ShiftPaymentSummary{PaymentMethod: m}
				payAgg[m] = agg
			}
			agg.TxCount += pb.TxCount
			agg.TotalAmount = roundCurrency(agg.TotalAmount + pb.TotalAmount)
		}
	}

	for _, agg := range payAgg {
		preview.PaymentSummary = append(preview.PaymentSummary, *agg)
	}
	sort.Slice(preview.PaymentSummary, func(i, j int) bool {
		return preview.PaymentSummary[i].TotalAmount > preview.PaymentSummary[j].TotalAmount
	})

	var existing domain.StoreEODClosingRow
	var payJSON string
	err = r.pool.QueryRow(ctx, `
SELECT eod_id, kode_cabang, to_char(business_date, 'YYYY-MM-DD'),
       total_shifts, total_gross_sales::float8, total_cash_sales::float8,
       total_non_cash_sales::float8, total_safe_drop::float8, total_cash_to_deposit::float8,
       total_retained_float::float8, total_cash_variance::float8, total_non_cash_variance::float8,
       COALESCE(payment_summary::text, ''), COALESCE(notes, ''), closed_by, closed_at, status
FROM public.t_store_eod_closings
WHERE LOWER(kode_cabang) = LOWER($1) AND business_date = $2::date
LIMIT 1
`, branch, dateStr).Scan(
		&existing.EODID, &existing.KodeCabang, &existing.BusinessDate,
		&existing.TotalShifts, &existing.TotalGrossSales, &existing.TotalCashSales,
		&existing.TotalNonCashSales, &existing.TotalSafeDrop, &existing.TotalCashToDeposit,
		&existing.TotalRetainedFloat, &existing.TotalCashVariance, &existing.TotalNonCashVariance,
		&payJSON, &existing.Notes, &existing.ClosedBy, &existing.ClosedAt, &existing.Status,
	)
	if err == nil {
		if payJSON != "" {
			_ = json.Unmarshal([]byte(payJSON), &existing.PaymentSummary)
		}
		preview.IsLocked = true
		preview.ExistingEOD = &existing
	}

	return preview, nil
}

func (r *SessionRepository) FinalizeStoreEOD(
	ctx context.Context,
	kodeCabang, businessDate, notes, actorUserName string,
) (*domain.StoreEODClosingRow, error) {
	preview, err := r.GetStoreEODPreview(ctx, kodeCabang, businessDate)
	if err != nil {
		return nil, err
	}
	if preview.IsLocked {
		return nil, &domain.ShiftCloseGuardError{
			Code:    "EOD_ALREADY_LOCKED",
			Message: fmt.Sprintf("EOD outlet %s tanggal %s sudah terkunci sebelumnya.", preview.KodeCabang, preview.BusinessDate),
		}
	}
	if preview.OpenShiftCount > 0 {
		return nil, &domain.ShiftCloseGuardError{
			Code:    "EOD_OPEN_SHIFTS_EXIST",
			Message: fmt.Sprintf("Tidak dapat mengunci EOD: masih ada %d shift kasir berstatus OPEN di %s. Tutup atau Force Close seluruh shift terlebih dahulu.", preview.OpenShiftCount, preview.KodeCabang),
		}
	}
	if preview.ClosedShiftCount == 0 {
		return nil, &domain.ShiftCloseGuardError{
			Code:    "EOD_NO_SHIFTS_FOUND",
			Message: fmt.Sprintf("Belum ada shift kasir tertutup pada outlet %s tanggal %s untuk dikonsolidasi.", preview.KodeCabang, preview.BusinessDate),
		}
	}

	payBytes, _ := json.Marshal(preview.PaymentSummary)
	var created domain.StoreEODClosingRow

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		snap := resolveOrgSnapshotByCode(ctx, tx, preview.KodeCabang)
		return tx.QueryRow(ctx, `
INSERT INTO public.t_store_eod_closings (
tenant_id, kode_cabang, business_date, total_shifts,
total_gross_sales, total_cash_sales, total_non_cash_sales,
total_safe_drop, total_cash_to_deposit, total_retained_float,
total_cash_variance, total_non_cash_variance,
payment_summary, notes, closed_by, closed_at, status
)
VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, NULLIF($14, ''), $15, NOW(), 'LOCKED')
RETURNING eod_id, kode_cabang, to_char(business_date, 'YYYY-MM-DD'),
          total_shifts, total_gross_sales::float8, total_cash_sales::float8,
          total_non_cash_sales::float8, total_safe_drop::float8, total_cash_to_deposit::float8,
          total_retained_float::float8, total_cash_variance::float8, total_non_cash_variance::float8,
          COALESCE(notes, ''), closed_by, closed_at, status
`,
			snap.TenantID, preview.KodeCabang, preview.BusinessDate, preview.ClosedShiftCount,
			preview.TotalGrossSales, preview.TotalCashSales, preview.TotalNonCashSales,
			preview.TotalSafeDrop, preview.TotalCashToDeposit, preview.TotalRetainedFloat,
			preview.TotalCashVariance, preview.TotalNonCashVariance,
			string(payBytes), strings.TrimSpace(notes), strings.TrimSpace(actorUserName),
		).Scan(
			&created.EODID, &created.KodeCabang, &created.BusinessDate,
			&created.TotalShifts, &created.TotalGrossSales, &created.TotalCashSales,
			&created.TotalNonCashSales, &created.TotalSafeDrop, &created.TotalCashToDeposit,
			&created.TotalRetainedFloat, &created.TotalCashVariance, &created.TotalNonCashVariance,
			&created.Notes, &created.ClosedBy, &created.ClosedAt, &created.Status,
		)
	})
	if err != nil {
		return nil, fmt.Errorf("finalize store eod: %w", err)
	}
	created.PaymentSummary = preview.PaymentSummary
	return &created, nil
}

func (r *SessionRepository) ListStoreEODHistory(
	ctx context.Context,
	startDate, endDate, kodeCabang string,
) ([]domain.StoreEODClosingRow, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	rows, err := r.pool.Query(ctx, `
SELECT eod_id, kode_cabang, to_char(business_date, 'YYYY-MM-DD'),
       total_shifts, total_gross_sales::float8, total_cash_sales::float8,
       total_non_cash_sales::float8, total_safe_drop::float8, total_cash_to_deposit::float8,
       total_retained_float::float8, total_cash_variance::float8, total_non_cash_variance::float8,
       COALESCE(payment_summary::text, ''), COALESCE(notes, ''), closed_by, closed_at, status
FROM public.t_store_eod_closings
WHERE ($1::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $1)
  AND ($2 = '' OR business_date >= $2::date)
  AND ($3 = '' OR business_date <= $3::date)
  AND ($4 = '' OR LOWER(kode_cabang) = LOWER($4))
ORDER BY business_date DESC, eod_id DESC
LIMIT 100
`, tenantFilter, strings.TrimSpace(startDate), strings.TrimSpace(endDate), strings.TrimSpace(kodeCabang))
	if err != nil {
		return nil, fmt.Errorf("list eod history: %w", err)
	}
	defer rows.Close()

	items := make([]domain.StoreEODClosingRow, 0)
	for rows.Next() {
		var row domain.StoreEODClosingRow
		var payJSON string
		if err := rows.Scan(
			&row.EODID, &row.KodeCabang, &row.BusinessDate,
			&row.TotalShifts, &row.TotalGrossSales, &row.TotalCashSales,
			&row.TotalNonCashSales, &row.TotalSafeDrop, &row.TotalCashToDeposit,
			&row.TotalRetainedFloat, &row.TotalCashVariance, &row.TotalNonCashVariance,
			&payJSON, &row.Notes, &row.ClosedBy, &row.ClosedAt, &row.Status,
		); err != nil {
			return nil, fmt.Errorf("scan eod history: %w", err)
		}
		if payJSON != "" {
			_ = json.Unmarshal([]byte(payJSON), &row.PaymentSummary)
		}
		items = append(items, row)
	}
	return items, rows.Err()
}
