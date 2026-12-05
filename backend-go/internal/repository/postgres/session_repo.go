package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type SessionRepository struct {
	pool *pgxpool.Pool
}

func NewSessionRepository(pool *pgxpool.Pool) *SessionRepository {
	return &SessionRepository{pool: pool}
}

const sessionSelectColumns = `
id_sesi,
kode_cabang,
user_id,
waktu_buka,
waktu_tutup,
COALESCE(modal_awal, 0)::float8,
COALESCE(total_penjualan_sistem, 0)::float8,
COALESCE(total_uang_fisik, 0)::float8,
COALESCE(selisih, 0)::float8,
COALESCE(status_sesi, '')
`

type shiftControlPolicy struct {
	BlindClosing        bool
	VarianceTolerance   float64
	BlockCloseIfHeld    bool
	CashDrawerLimit     float64
	CashOutPINThreshold float64
}

func (r *SessionRepository) loadShiftPolicyTx(ctx context.Context, tx pgx.Tx) shiftControlPolicy {
	pol := shiftControlPolicy{
		BlindClosing:        false,
		VarianceTolerance:   5000,
		BlockCloseIfHeld:    true,
		CashDrawerLimit:     5000000,
		CashOutPINThreshold: 500000,
	}
	rows, err := tx.Query(ctx, `
SELECT config_key, COALESCE(config_value, '')
FROM public.t_app_config
WHERE COALESCE(is_active, true) = true
  AND config_key IN ('pos.blind_closing', 'pos.shift_variance_tolerance', 'pos.block_close_if_held', 'pos.cash_drawer_limit', 'pos.cash_out_pin_threshold')
`)
	if err != nil {
		return pol
	}
	defer rows.Close()

	for rows.Next() {
		var k, v string
		if rows.Scan(&k, &v) != nil {
			continue
		}
		switch k {
		case "pos.blind_closing":
			pol.BlindClosing = parseConfigBool(v, false)
		case "pos.shift_variance_tolerance":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 {
				pol.VarianceTolerance = f
			}
		case "pos.block_close_if_held":
			pol.BlockCloseIfHeld = parseConfigBool(v, true)
		case "pos.cash_drawer_limit":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 {
				pol.CashDrawerLimit = f
			}
		case "pos.cash_out_pin_threshold":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 {
				pol.CashOutPINThreshold = f
			}
		}
	}
	return pol
}

func (r *SessionRepository) countHeldTransactionsTx(ctx context.Context, tx pgx.Tx, s domain.CashierSession) int64 {
	var cnt int64
	_ = tx.QueryRow(ctx, `
SELECT COUNT(*)
FROM public.t_penjualan_master m
LEFT JOIN public.t_user u ON u.user_id::text = $3
WHERE UPPER(COALESCE(BTRIM(m.status), '')) = 'H'
  AND ($1 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($1))
  AND m.waktu IS NOT NULL
  AND m.waktu >= $2
  AND (
      EXISTS (
          SELECT 1
          FROM public.t_penjualan_detail d
          WHERE d.kode_penjualan = m.kode_penjualan
            AND BTRIM(COALESCE(d.cashier_id, '')) = $3
      )
      OR (
          u.user_id IS NOT NULL
          AND (
              LOWER(COALESCE(BTRIM(m.user_entry), '')) = LOWER(COALESCE(BTRIM(u.user_name), ''))
              OR (
                  COALESCE(BTRIM(u.full_name), '') <> ''
                  AND LOWER(COALESCE(BTRIM(m.user_entry), '')) = LOWER(BTRIM(u.full_name))
              )
          )
      )
  )
`, strings.TrimSpace(s.KodeCabang), s.WaktuBuka, strings.TrimSpace(s.UserID)).Scan(&cnt)
	return cnt
}

func (r *SessionRepository) verifySupervisorPINTx(ctx context.Context, tx pgx.Tx, pin string) (string, error) {
	cleanPIN := strings.TrimSpace(pin)
	if len(cleanPIN) < 4 {
		return "", fmt.Errorf("%w: PIN Supervisor wajib diisi", domain.ErrInvalidInput)
	}
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var userName string
	err := tx.QueryRow(ctx, `
SELECT COALESCE(NULLIF(BTRIM(u.full_name), ''), u.user_name)
FROM public.t_user u
LEFT JOIN public.t_user_role r ON r.role_id = u.role_id
WHERE UPPER(BTRIM(COALESCE(u.active, '0'))) IN ('1', 'Y')
  AND BTRIM(COALESCE(u.pin_code, '')) = $1
  AND ($2::bigint IS NULL OR u.role_id = 99 OR u.tenant_id IS NULL OR u.tenant_id = $2)
  AND (
      u.role_id IN (1, 99)
      OR COALESCE(r.can_manage_users, false) = true
      OR COALESCE(r.can_edit_transaction, false) = true
      OR COALESCE(r.can_cancel_transaction, false) = true
  )
ORDER BY CASE WHEN u.role_id = 99 THEN 0 WHEN u.role_id = 1 THEN 1 ELSE 2 END, u.user_id ASC
LIMIT 1
`, cleanPIN, tenantFilter).Scan(&userName)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", fmt.Errorf("%w: PIN Supervisor tidak valid atau tidak memiliki wewenang otorisasi", domain.ErrForbidden)
		}
		return "", fmt.Errorf("verify supervisor pin: %w", err)
	}
	return strings.TrimSpace(userName), nil
}

// GetOpeningHandoverContext returns the previous closed shift's retained_float (drawer handover)
// and whether today's WIB business day is already EOD-locked for the given branch.
func (r *SessionRepository) GetOpeningHandoverContext(ctx context.Context, kodeCabang string) (float64, *domain.LastClosedShiftInfo, bool) {
	branchCode := strings.TrimSpace(kodeCabang)
	if branchCode == "" {
		return 0, nil, false
	}
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	var lastInfo domain.LastClosedShiftInfo
	err := r.pool.QueryRow(ctx, `
SELECT
    s.id_sesi,
    COALESCE(NULLIF(BTRIM(u.full_name), ''), NULLIF(BTRIM(u.user_name), ''), s.user_id, '-'),
    s.waktu_tutup,
    COALESCE(s.retained_float, 0)::float8
FROM public.t_sesi_kasir s
LEFT JOIN public.t_user u ON u.user_id::text = BTRIM(s.user_id::text)
WHERE LOWER(COALESCE(s.kode_cabang, '')) = LOWER($1)
  AND UPPER(COALESCE(s.status_sesi, '')) = 'CLOSED'
  AND ($2::bigint IS NULL OR s.tenant_id IS NULL OR s.tenant_id = $2)
ORDER BY s.waktu_tutup DESC NULLS LAST, s.id_sesi DESC
LIMIT 1
`, branchCode, tenantFilter).Scan(&lastInfo.IDSesi, &lastInfo.CashierName, &lastInfo.WaktuTutup, &lastInfo.RetainedFloat)

	var lastPtr *domain.LastClosedShiftInfo
	var suggested float64
	if err == nil && lastInfo.IDSesi > 0 {
		lastInfo.RetainedFloat = roundCurrency(math.Max(0, lastInfo.RetainedFloat))
		suggested = lastInfo.RetainedFloat
		lastPtr = &lastInfo
	}

	var eodLocked bool
	_ = r.pool.QueryRow(ctx, `
SELECT EXISTS (
    SELECT 1
    FROM public.t_store_eod_closings
    WHERE LOWER(kode_cabang) = LOWER($1)
      AND business_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date
      AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
)
`, branchCode, tenantFilter).Scan(&eodLocked)

	return suggested, lastPtr, eodLocked
}

func sanitizeDenominations(in []domain.ShiftDenomination) ([]domain.ShiftDenomination, []byte) {
	if len(in) == 0 {
		return nil, nil
	}
	clean := make([]domain.ShiftDenomination, 0, len(in))
	for _, d := range in {
		if d.Denom <= 0 || d.Qty <= 0 {
			continue
		}
		clean = append(clean, domain.ShiftDenomination{
			Denom:    d.Denom,
			Qty:      d.Qty,
			Subtotal: roundCurrency(float64(d.Denom) * float64(d.Qty)),
		})
	}
	if len(clean) == 0 {
		return nil, nil
	}
	b, _ := json.Marshal(clean)
	return clean, b
}

// FindActiveSession finds the latest OPEN cashier session for (userID, kodeCabang).
func (r *SessionRepository) FindActiveSession(ctx context.Context, userID int64, kodeCabang string) (*domain.CashierSession, error) {
	userIDStr := strconv.FormatInt(userID, 10)
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	query := `SELECT ` + sessionSelectColumns + `
FROM public.t_sesi_kasir
WHERE user_id = $1
  AND kode_cabang = $2
  AND UPPER(status_sesi) = $3
  AND ($4::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $4)
ORDER BY waktu_buka DESC, id_sesi DESC
LIMIT 1`

	s, err := scanSession(r.pool.QueryRow(ctx, query, userIDStr, strings.TrimSpace(kodeCabang), domain.SessionStatusOpen, tenantFilter))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find active session: %w", err)
	}
	return &s, nil
}

// OpenSession atomically verifies no OPEN session exists for (userID, kodeCabang) and inserts a new OPEN session.
func (r *SessionRepository) OpenSession(ctx context.Context, userID int64, kodeCabang string, modalAwal float64) (*domain.CashierSession, error) {
	return r.OpenSessionWithDenominations(ctx, userID, kodeCabang, modalAwal, nil)
}

// OpenSessionWithDenominations opens a shift and persists optional Rupiah denomination breakdown.
func (r *SessionRepository) OpenSessionWithDenominations(
	ctx context.Context,
	userID int64,
	kodeCabang string,
	modalAwal float64,
	denoms []domain.ShiftDenomination,
) (*domain.CashierSession, error) {
	userIDStr := strconv.FormatInt(userID, 10)
	branchCode := strings.TrimSpace(kodeCabang)
	cleanDenoms, denomJSON := sanitizeDenominations(denoms)

	var created domain.CashierSession
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// 1. Cegah buka shift baru jika tanggal bisnis hari ini (WIB) sudah dikunci EOD
		var eodLocked bool
		if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_eod_open_chk`); spErr == nil {
			_ = tx.QueryRow(ctx, `
SELECT EXISTS (
    SELECT 1
    FROM public.t_store_eod_closings
    WHERE LOWER(kode_cabang) = LOWER($1)
      AND business_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date
      AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
)
`, branchCode, tenantFilter).Scan(&eodLocked)
			_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_eod_open_chk`)
		}
		if eodLocked {
			return &domain.ShiftCloseGuardError{
				Code:    "EOD_ALREADY_LOCKED",
				Message: fmt.Sprintf("EOD harian outlet %s untuk hari ini sudah dikunci. Tidak dapat membuka shift baru di tanggal bisnis yang telah ditutup.", branchCode),
			}
		}

		// 2. Pastikan kasir belum memiliki shift OPEN di cabang ini maupun cabang lain (cegah ghost shift)
		var existingID int64
		var existingBranch string
		err := tx.QueryRow(ctx, `
SELECT id_sesi, COALESCE(kode_cabang, '')
FROM public.t_sesi_kasir
WHERE BTRIM(user_id::text) = $1
  AND UPPER(status_sesi) = $2
  AND ($3::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $3)
ORDER BY CASE WHEN LOWER(COALESCE(kode_cabang, '')) = LOWER($4) THEN 0 ELSE 1 END, waktu_buka DESC
FOR UPDATE
LIMIT 1
`, userIDStr, domain.SessionStatusOpen, tenantFilter, branchCode).Scan(&existingID, &existingBranch)
		if err == nil {
			if strings.EqualFold(strings.TrimSpace(existingBranch), branchCode) {
				return domain.ErrSessionAlreadyOpen
			}
			return &domain.ShiftCloseGuardError{
				Code:    "SHIFT_OPEN_OTHER_BRANCH",
				Message: fmt.Sprintf("Akun Anda masih memiliki Shift #%d berstatus OPEN di outlet %s. Tutup shift tersebut terlebih dahulu sebelum membuka shift di %s.", existingID, existingBranch, branchCode),
			}
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("check existing open session: %w", err)
		}

		insertQuery := `
INSERT INTO public.t_sesi_kasir (
kode_cabang,
user_id,
waktu_buka,
modal_awal,
total_penjualan_sistem,
total_uang_fisik,
selisih,
status_sesi
)
VALUES ($1, $2, NOW(), $3, 0, 0, 0, $4)
RETURNING ` + sessionSelectColumns

		created, err = scanSession(tx.QueryRow(ctx, insertQuery, branchCode, userIDStr, roundCurrency(modalAwal), domain.SessionStatusOpen))
		if err != nil {
			return fmt.Errorf("insert cashier session: %w", err)
		}

		snap := resolveOrgSnapshotByCode(ctx, tx, branchCode)
		if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_sesi_org`); spErr == nil {
			if _, uErr := tx.Exec(ctx, `
UPDATE public.t_sesi_kasir
SET tenant_id = COALESCE($2, tenant_id),
    entity_id = COALESCE($3, entity_id),
    branch_id = COALESCE($4, branch_id),
    outlet_id = COALESCE($5, outlet_id)
WHERE id_sesi = $1
`, created.IDSesi, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID); uErr != nil {
				_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_sesi_org`)
			}
			_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_sesi_org`)
		}

		if len(denomJSON) > 0 {
			if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_sesi_open_denoms`); spErr == nil {
				if _, uErr := tx.Exec(ctx, `
UPDATE public.t_sesi_kasir
SET opening_denominations = $2::jsonb
WHERE id_sesi = $1
`, created.IDSesi, string(denomJSON)); uErr != nil {
					_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_sesi_open_denoms`)
				} else {
					created.OpeningDenominations = cleanDenoms
				}
				_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_sesi_open_denoms`)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &created, nil
}

// CloseSession maintains backward compatibility with domain.SessionRepository.
func (r *SessionRepository) CloseSession(
	ctx context.Context,
	sessionID int64,
	actorUserID int64,
	actorUserName string,
	canOverrideOwner bool,
	totalUangFisik float64,
) (*domain.CloseSessionResult, error) {
	return r.CloseSessionWithOptions(ctx, sessionID, actorUserID, actorUserName, canOverrideOwner, domain.ShiftCloseOptions{
		TotalUangFisik: totalUangFisik,
	})
}

// CloseSessionWithOptions performs atomic shift reconciliation with ERP guardrails:
// 1. Pre-closing held bills check, 2. Denomination breakdown, 3. Variance threshold + Supervisor PIN, 4. Float split.
func (r *SessionRepository) CloseSessionWithOptions(
	ctx context.Context,
	sessionID int64,
	actorUserID int64,
	actorUserName string,
	canOverrideOwner bool,
	opts domain.ShiftCloseOptions,
) (*domain.CloseSessionResult, error) {
	var result *domain.CloseSessionResult
	cleanDenoms, denomJSON := sanitizeDenominations(opts.ClosingDenominations)

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		lockQuery := `SELECT ` + sessionSelectColumns + `
FROM public.t_sesi_kasir
WHERE id_sesi = $1
FOR UPDATE`

		locked, err := scanSession(tx.QueryRow(ctx, lockQuery, sessionID))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return fmt.Errorf("lock cashier session: %w", err)
		}

		actorUserIDStr := strconv.FormatInt(actorUserID, 10)
		if !canOverrideOwner && locked.UserID != actorUserIDStr {
			return domain.ErrForbidden
		}

		if !strings.EqualFold(locked.StatusSesi, domain.SessionStatusOpen) {
			return domain.ErrSessionNotOpen
		}

		pol := r.loadShiftPolicyTx(ctx, tx)

		// 1. Guardrail transaksi Hold yang belum diselesaikan
		if pol.BlockCloseIfHeld && !opts.ForceIgnoreHeld {
			if heldCnt := r.countHeldTransactionsTx(ctx, tx, locked); heldCnt > 0 {
				return &domain.ShiftCloseGuardError{
					Code:        "SHIFT_HELD_TRANSACTIONS_EXIST",
					Message:     fmt.Sprintf("Masih terdapat %d transaksi Hold pada shift ini di cabang %s. Selesaikan atau batalkan terlebih dahulu sebelum menutup shift.", heldCnt, locked.KodeCabang),
					HeldTxCount: heldCnt,
				}
			}
		}

		// 2. Hitung ekspektasi kas & selisih aktual
		cashSales, nonCashSales, cashIn, cashOut, breakdown, shiftFlows := r.computeShiftFinancialsWithFlowsTx(ctx, tx, locked)
		safeDropTotal := computeSafeDropTotal(shiftFlows)
		nonCashRecon, nonCashVarTotal, nonCashReconJSON := reconcileNonCashItems(breakdown, opts.NonCashReconciliation)
		if cashSales == 0 && nonCashSales == 0 && locked.TotalPenjualanSistem > 0 {
			cashSales = locked.TotalPenjualanSistem
		}

		expectedCash := roundCurrency(locked.ModalAwal + cashSales + cashIn - cashOut)
		physicalCash := roundCurrency(opts.TotalUangFisik)
		selisih := roundCurrency(physicalCash - expectedCash)

		// 3. Kontrol selisih (Variance Threshold -> Wajib Alasan & Otorisasi PIN Supervisor)
		varianceReason := strings.TrimSpace(opts.VarianceReason)
		verifiedBy := ""
		var verifiedAt *time.Time

		if math.Abs(selisih) > pol.VarianceTolerance {
			needsReason := varianceReason == ""
			needsPin := !canOverrideOwner && strings.TrimSpace(opts.SupervisorPIN) == ""

			if needsReason || needsPin {
				return &domain.ShiftCloseGuardError{
					Code:               "SHIFT_VARIANCE_APPROVAL_REQUIRED",
					Message:            fmt.Sprintf("Selisih kas Rp %.0f melebihi batas toleransi Rp %.0f. Wajib mengisi alasan selisih dan otorisasi PIN Supervisor.", selisih, pol.VarianceTolerance),
					ExpectedCash:       expectedCash,
					PhysicalCash:       physicalCash,
					Selisih:            selisih,
					Tolerance:          pol.VarianceTolerance,
					NeedsReason:        needsReason,
					NeedsSupervisorPIN: needsPin,
				}
			}

			if strings.TrimSpace(opts.SupervisorPIN) != "" {
				spvName, pinErr := r.verifySupervisorPINTx(ctx, tx, opts.SupervisorPIN)
				if pinErr != nil {
					return pinErr
				}
				verifiedBy = spvName
				now := time.Now()
				verifiedAt = &now
			} else if canOverrideOwner {
				verifiedBy = actorUserName
				now := time.Now()
				verifiedAt = &now
			}
		}

		// 4. Pemisahan modal tinggalan laci (Retained Float) & setoran brankas (Cash to Deposit)
		retainedFloat := roundCurrency(opts.RetainedFloat)
		if retainedFloat < 0 {
			retainedFloat = 0
		} else if retainedFloat > physicalCash {
			retainedFloat = physicalCash
		}
		cashToDeposit := roundCurrency(physicalCash - retainedFloat)

		updateQuery := `
UPDATE public.t_sesi_kasir
SET waktu_tutup = NOW(),
    total_uang_fisik = $2,
    selisih = $3,
    status_sesi = $4
WHERE id_sesi = $1
RETURNING ` + sessionSelectColumns

		updated, err := scanSession(tx.QueryRow(ctx, updateQuery, sessionID, physicalCash, selisih, domain.SessionStatusClosed))
		if err != nil {
			return fmt.Errorf("update closed cashier session: %w", err)
		}

		// Simpan metadata ERP (Migrasi 000039) dalam SAVEPOINT agar tetap aman di semua lingkungan
		if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_sesi_close_erp`); spErr == nil {
			var denomArg any
			if len(denomJSON) > 0 {
				denomArg = string(denomJSON)
			}
			var ncArg any
			if len(nonCashReconJSON) > 0 {
				ncArg = string(nonCashReconJSON)
			}
			if _, uErr := tx.Exec(ctx, `
UPDATE public.t_sesi_kasir
SET closing_denominations   = $2::jsonb,
    variance_reason         = NULLIF($3, ''),
    verified_by             = NULLIF($4, ''),
    verified_at             = $5,
    retained_float          = $6,
    cash_to_deposit         = $7,
    blind_closing_used      = $8,
    non_cash_reconciliation = $9::jsonb,
    non_cash_variance_total = $10
WHERE id_sesi = $1
`, sessionID, denomArg, varianceReason, verifiedBy, verifiedAt, retainedFloat, cashToDeposit, pol.BlindClosing, ncArg, nonCashVarTotal); uErr != nil {
				_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_sesi_close_erp`)
			}
			_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT sp_sesi_close_erp`)
		}

		updated.ClosingDenominations = cleanDenoms
		updated.VarianceReason = varianceReason
		updated.VerifiedBy = verifiedBy
		updated.VerifiedAt = verifiedAt
		updated.RetainedFloat = retainedFloat
		updated.CashToDeposit = cashToDeposit
		updated.BlindClosingUsed = pol.BlindClosing
		updated.NonCashReconciliation = nonCashRecon
		updated.NonCashVarianceTotal = nonCashVarTotal

		closedAt := time.Now()
		if updated.WaktuTutup != nil {
			closedAt = *updated.WaktuTutup
		}

		varianceStatus := "BALANCED"
		switch {
		case selisih > 0:
			varianceStatus = "OVER"
		case selisih < 0:
			varianceStatus = "SHORT"
		}

		result = &domain.CloseSessionResult{
			Session:      updated,
			ExpectedCash: expectedCash,
			ClosingReceipt: domain.ClosingReceipt{
				IDSesi:                updated.IDSesi,
				KodeCabang:            updated.KodeCabang,
				CashierUserID:         updated.UserID,
				CashierUserName:       actorUserName,
				WaktuBuka:             updated.WaktuBuka,
				WaktuTutup:            closedAt,
				ModalAwal:             updated.ModalAwal,
				TotalPenjualanSistem:  updated.TotalPenjualanSistem,
				CashSalesTotal:        cashSales,
				NonCashTotal:          nonCashSales,
				CashInTotal:           cashIn,
				CashOutTotal:          cashOut,
				ExpectedCash:          expectedCash,
				TotalUangFisik:        updated.TotalUangFisik,
				Selisih:               updated.Selisih,
				VarianceStatus:        varianceStatus,
				VarianceReason:        varianceReason,
				VerifiedBy:            verifiedBy,
				RetainedFloat:         retainedFloat,
				CashToDeposit:         cashToDeposit,
				BlindClosingUsed:      pol.BlindClosing,
				SafeDropTotal:         safeDropTotal,
				ClosingDenominations:  cleanDenoms,
				NonCashReconciliation: nonCashRecon,
				NonCashVarianceTotal:  nonCashVarTotal,
				PaymentBreakdown:      breakdown,
			},
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return result, nil
}

func scanSession(scanner interface{ Scan(dest ...any) error }) (domain.CashierSession, error) {
	var s domain.CashierSession
	err := scanner.Scan(
		&s.IDSesi,
		&s.KodeCabang,
		&s.UserID,
		&s.WaktuBuka,
		&s.WaktuTutup,
		&s.ModalAwal,
		&s.TotalPenjualanSistem,
		&s.TotalUangFisik,
		&s.Selisih,
		&s.StatusSesi,
	)
	if err != nil {
		return domain.CashierSession{}, err
	}
	return s, nil
}

func roundCurrency(v float64) float64 {
	return math.Round(v*100) / 100
}

// RecordCashFlow inserts a shift cash movement (MASUK / KELUAR) into public.t_arus_kas.
func (r *SessionRepository) RecordCashFlow(
	ctx context.Context,
	sessionID int64,
	kodeCabang, jenis, kategori string,
	jumlah float64,
	keterangan string,
) (*domain.ShiftCashFlowRow, error) {
	j := strings.ToUpper(strings.TrimSpace(jenis))
	if j != "MASUK" && j != "KELUAR" {
		return nil, fmt.Errorf("%w: jenis_transaksi harus MASUK atau KELUAR", domain.ErrInvalidInput)
	}
	if jumlah <= 0 {
		return nil, fmt.Errorf("%w: jumlah kas harus lebih dari 0", domain.ErrInvalidInput)
	}
	cat := strings.TrimSpace(kategori)
	if cat == "" {
		if j == "MASUK" {
			cat = "Tambah Modal / Kas Masuk"
		} else {
			cat = "Petty Cash / Cash Drop"
		}
	}
	ref := fmt.Sprintf("SESI-%d", sessionID)
	snap := resolveOrgSnapshotByCode(ctx, r.pool, kodeCabang)
	var row domain.ShiftCashFlowRow
	err := r.pool.QueryRow(ctx, `
INSERT INTO public.t_arus_kas (
tanggal, kode_cabang, tenant_id, entity_id, branch_id, outlet_id,
jenis_transaksi, kategori, jumlah, keterangan, no_referensi
)
VALUES (NOW(), $1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), $10)
RETURNING id_arus, tanggal, COALESCE(kode_cabang, ''), COALESCE(jenis_transaksi, ''),
          COALESCE(kategori, ''), COALESCE(jumlah, 0)::float8, COALESCE(keterangan, ''), COALESCE(no_referensi, '')
`, strings.TrimSpace(kodeCabang), snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID,
		j, truncateString(cat, 50), roundCurrency(jumlah), strings.TrimSpace(keterangan), ref).Scan(
		&row.IDArus, &row.Tanggal, &row.KodeCabang, &row.JenisTransaksi,
		&row.Kategori, &row.Jumlah, &row.Keterangan, &row.NoReferensi,
	)
	if err != nil {
		return nil, fmt.Errorf("insert t_arus_kas: %w", err)
	}
	return &row, nil
}

// GetShiftSummary computes live X-Report financials + ERP shift controls for an active session.
func (r *SessionRepository) GetShiftSummary(ctx context.Context, session *domain.CashierSession) (*domain.ShiftSummaryResult, error) {
	return r.GetShiftSummaryForActor(ctx, session, true)
}

// GetShiftSummaryForActor masks system expected cash when Blind Closing is active for non-admin cashiers.
func (r *SessionRepository) GetShiftSummaryForActor(
	ctx context.Context,
	session *domain.CashierSession,
	canViewSystemAmounts bool,
) (*domain.ShiftSummaryResult, error) {
	res := &domain.ShiftSummaryResult{
		Session:          session,
		PaymentBreakdown: []domain.ShiftPaymentSummary{},
		CashFlows:        []domain.ShiftCashFlowRow{},
	}
	if session == nil {
		return res, nil
	}

	var cashSales, nonCashSales, cashIn, cashOut float64
	var breakdown []domain.ShiftPaymentSummary
	var flows []domain.ShiftCashFlowRow
	var pol shiftControlPolicy
	var heldCnt int64

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		pol = r.loadShiftPolicyTx(ctx, tx)
		heldCnt = r.countHeldTransactionsTx(ctx, tx, *session)
		cashSales, nonCashSales, cashIn, cashOut, breakdown, flows = r.computeShiftFinancialsWithFlowsTx(ctx, tx, *session)
		return nil
	})
	if err != nil {
		return nil, err
	}
	if cashSales == 0 && nonCashSales == 0 && session.TotalPenjualanSistem > 0 {
		cashSales = session.TotalPenjualanSistem
	}

	res.HeldTxCount = heldCnt
	res.BlindClosingEnabled = pol.BlindClosing
	res.VarianceTolerance = pol.VarianceTolerance
	res.BlockCloseIfHeld = pol.BlockCloseIfHeld
	res.CashInTotal = roundCurrency(cashIn)
	res.CashOutTotal = roundCurrency(cashOut)
	res.CashFlows = flows
	res.SafeDropTotal = computeSafeDropTotal(flows)
	res.CashDrawerLimit = pol.CashDrawerLimit
	res.CashOutPINThreshold = pol.CashOutPINThreshold
	rawExpected := roundCurrency(session.ModalAwal + cashSales + cashIn - cashOut)
	res.DrawerLimitExceeded = pol.CashDrawerLimit > 0 && rawExpected >= pol.CashDrawerLimit

	// Blind Closing anti-fraud: sembunyikan angka penjualan & ekspektasi kas sistem dari kasir sebelum closing
	if pol.BlindClosing && !canViewSystemAmounts {
		res.ExpectedCashHidden = true
		res.CashSalesTotal = 0
		res.NonCashTotal = 0
		res.ExpectedCash = 0
		res.PaymentBreakdown = []domain.ShiftPaymentSummary{}
		return res, nil
	}

	res.CashSalesTotal = roundCurrency(cashSales)
	res.NonCashTotal = roundCurrency(nonCashSales)
	res.ExpectedCash = roundCurrency(session.ModalAwal + cashSales + cashIn - cashOut)
	res.PaymentBreakdown = breakdown
	return res, nil
}

func (r *SessionRepository) computeShiftFinancialsTx(ctx context.Context, tx pgx.Tx, s domain.CashierSession) (cashSales, nonCashSales, cashIn, cashOut float64, breakdown []domain.ShiftPaymentSummary, err error) {
	cashSales, nonCashSales, cashIn, cashOut, breakdown, _ = r.computeShiftFinancialsWithFlowsTx(ctx, tx, s)
	return cashSales, nonCashSales, cashIn, cashOut, breakdown, nil
}

func (r *SessionRepository) computeShiftFinancialsWithFlowsTx(
	ctx context.Context,
	tx pgx.Tx,
	s domain.CashierSession,
) (cashSales, nonCashSales, cashIn, cashOut float64, breakdown []domain.ShiftPaymentSummary, flows []domain.ShiftCashFlowRow) {
	breakdown = make([]domain.ShiftPaymentSummary, 0)
	flows = make([]domain.ShiftCashFlowRow, 0)

	pRows, err := tx.Query(ctx, `
SELECT
LOWER(COALESCE(NULLIF(BTRIM(p.payment_method), ''), 'cash')) AS method,
COUNT(DISTINCT p.kode_penjualan),
COALESCE(SUM(p.amount), 0)::float8
FROM public.t_payment p
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = p.kode_penjualan
WHERE BTRIM(p.cashier_id::text) = BTRIM($1::text)
  AND p.transaction_time >= $2
  AND ($3::timestamptz IS NULL OR p.transaction_time <= $3)
  AND ($4 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($4))
  AND COALESCE(BTRIM(m.status), 'N') = 'N'
  AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
GROUP BY 1
ORDER BY 3 DESC
`, s.UserID, s.WaktuBuka, s.WaktuTutup, strings.TrimSpace(s.KodeCabang))
	if err == nil {
		for pRows.Next() {
			var pb domain.ShiftPaymentSummary
			if pRows.Scan(&pb.PaymentMethod, &pb.TxCount, &pb.TotalAmount) == nil {
				breakdown = append(breakdown, pb)
				if pb.PaymentMethod == domain.PaymentMethodCash {
					cashSales += pb.TotalAmount
				} else {
					nonCashSales += pb.TotalAmount
				}
			}
		}
		pRows.Close()
	}

	ref := fmt.Sprintf("SESI-%d", s.IDSesi)
	cfRows, cfErr := tx.Query(ctx, `
SELECT id_arus, tanggal, COALESCE(kode_cabang, ''), COALESCE(jenis_transaksi, ''),
       COALESCE(kategori, ''), COALESCE(jumlah, 0)::float8, COALESCE(keterangan, ''), COALESCE(no_referensi, ''),
       COALESCE(is_safe_drop, false), COALESCE(verified_by, ''), verified_at
FROM public.t_arus_kas
WHERE no_referensi = $1
   OR (
       COALESCE(BTRIM(no_referensi), '') = ''
       AND LOWER(COALESCE(kode_cabang, '')) = LOWER($2)
       AND tanggal >= $3
       AND ($4::timestamptz IS NULL OR tanggal <= $4)
   )
ORDER BY tanggal DESC, id_arus DESC
LIMIT 100
`, ref, s.KodeCabang, s.WaktuBuka, s.WaktuTutup)
	if cfErr == nil {
		for cfRows.Next() {
			var cf domain.ShiftCashFlowRow
			if cfRows.Scan(&cf.IDArus, &cf.Tanggal, &cf.KodeCabang, &cf.JenisTransaksi, &cf.Kategori, &cf.Jumlah, &cf.Keterangan, &cf.NoReferensi, &cf.IsSafeDrop, &cf.VerifiedBy, &cf.VerifiedAt) == nil {
				flows = append(flows, cf)
				if strings.EqualFold(cf.JenisTransaksi, "MASUK") {
					cashIn += cf.Jumlah
				} else if strings.EqualFold(cf.JenisTransaksi, "KELUAR") {
					cashOut += cf.Jumlah
				}
			}
		}
		cfRows.Close()
	}
	return cashSales, nonCashSales, cashIn, cashOut, breakdown, flows
}
