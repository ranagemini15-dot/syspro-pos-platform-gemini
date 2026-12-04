package postgres

import (
	"context"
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

// FindActiveSession finds the latest OPEN cashier session for (userID, kodeCabang).
// Because t_sesi_kasir.user_id is VARCHAR(50), userID is converted via strconv.FormatInt.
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
	userIDStr := strconv.FormatInt(userID, 10)
	branchCode := strings.TrimSpace(kodeCabang)

	var created domain.CashierSession
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Lock any existing OPEN session rows for this user & branch to prevent race duplicates.
		var existingID int64
		err := tx.QueryRow(ctx, `
			SELECT id_sesi
			FROM public.t_sesi_kasir
			WHERE user_id = $1
			  AND kode_cabang = $2
			  AND UPPER(status_sesi) = $3
			FOR UPDATE
			LIMIT 1
		`, userIDStr, branchCode, domain.SessionStatusOpen).Scan(&existingID)
		if err == nil {
			return domain.ErrSessionAlreadyOpen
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
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &created, nil
}

// CloseSession atomically locks the session row with FOR UPDATE, validates ownership & OPEN state,
// calculates cash variance (selisih = total_uang_fisik - (modal_awal + total_penjualan_sistem)),
// updates the session to CLOSED, and produces a closing receipt summary payload (Blueprint §4.2).
func (r *SessionRepository) CloseSession(
	ctx context.Context,
	sessionID int64,
	actorUserID int64,
	actorUserName string,
	canOverrideOwner bool,
	totalUangFisik float64,
) (*domain.CloseSessionResult, error) {
	var result *domain.CloseSessionResult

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

		// Compute live shift payment breakdown (Tunai vs Non-Tunai) + Cash In/Out (public.t_arus_kas)
		// so expected_cash accurately reflects physical cash in drawer!
		cashSales, nonCashSales, cashIn, cashOut, breakdown, _ := r.computeShiftFinancialsTx(ctx, tx, locked)
		// If no t_payment rows recorded yet (e.g. legacy transactions without pameran_id), fallback to total_penjualan_sistem
		if cashSales == 0 && nonCashSales == 0 && locked.TotalPenjualanSistem > 0 {
			cashSales = locked.TotalPenjualanSistem
		}

		expectedCash := roundCurrency(locked.ModalAwal + cashSales + cashIn - cashOut)
		physicalCash := roundCurrency(totalUangFisik)
		selisih := roundCurrency(physicalCash - expectedCash)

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
				IDSesi:               updated.IDSesi,
				KodeCabang:           updated.KodeCabang,
				CashierUserID:        updated.UserID,
				CashierUserName:      actorUserName,
				WaktuBuka:            updated.WaktuBuka,
				WaktuTutup:           closedAt,
				ModalAwal:            updated.ModalAwal,
				TotalPenjualanSistem: updated.TotalPenjualanSistem,
				CashSalesTotal:       cashSales,
				NonCashTotal:         nonCashSales,
				CashInTotal:          cashIn,
				CashOutTotal:         cashOut,
				ExpectedCash:         expectedCash,
				TotalUangFisik:       updated.TotalUangFisik,
				Selisih:              updated.Selisih,
				VarianceStatus:       varianceStatus,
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

// GetShiftSummary computes live X-Report financials (per-method sales + t_arus_kas cash in/out) for an active session.
func (r *SessionRepository) GetShiftSummary(ctx context.Context, session *domain.CashierSession) (*domain.ShiftSummaryResult, error) {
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

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var calcErr error
		cashSales, nonCashSales, cashIn, cashOut, breakdown, flows = r.computeShiftFinancialsWithFlowsTx(ctx, tx, *session)
		return calcErr
	})
	if err != nil {
		return nil, err
	}
	if cashSales == 0 && nonCashSales == 0 && session.TotalPenjualanSistem > 0 {
		cashSales = session.TotalPenjualanSistem
	}
	res.CashSalesTotal = roundCurrency(cashSales)
	res.NonCashTotal = roundCurrency(nonCashSales)
	res.CashInTotal = roundCurrency(cashIn)
	res.CashOutTotal = roundCurrency(cashOut)
	res.ExpectedCash = roundCurrency(session.ModalAwal + cashSales + cashIn - cashOut)
	res.PaymentBreakdown = breakdown
	res.CashFlows = flows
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

	// 1. Sales breakdown by payment method during this shift (from t_payment joined with non-cancelled t_penjualan_master)
	pRows, err := tx.Query(ctx, `
		SELECT
			LOWER(COALESCE(NULLIF(BTRIM(p.payment_method), ''), 'cash')) AS method,
			COUNT(DISTINCT p.kode_penjualan),
			COALESCE(SUM(p.amount), 0)::float8
		FROM public.t_payment p
		INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = p.kode_penjualan
		WHERE p.cashier_id::text = $1
		  AND p.transaction_time >= $2
		  AND COALESCE(BTRIM(m.status), 'N') = 'N'
		  AND LOWER(COALESCE(p.payment_status, 'completed')) <> 'cancelled'
		GROUP BY 1
		ORDER BY 3 DESC
	`, s.UserID, s.WaktuBuka)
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

	// 2. Shift Cash In / Out from public.t_arus_kas (referenced by SESI-<id> or same branch since waktu_buka)
	ref := fmt.Sprintf("SESI-%d", s.IDSesi)
	cfRows, cfErr := tx.Query(ctx, `
		SELECT id_arus, tanggal, COALESCE(kode_cabang, ''), COALESCE(jenis_transaksi, ''),
		       COALESCE(kategori, ''), COALESCE(jumlah, 0)::float8, COALESCE(keterangan, ''), COALESCE(no_referensi, '')
		FROM public.t_arus_kas
		WHERE no_referensi = $1
		   OR (LOWER(COALESCE(kode_cabang, '')) = LOWER($2) AND tanggal >= $3)
		ORDER BY tanggal DESC, id_arus DESC
		LIMIT 50
	`, ref, s.KodeCabang, s.WaktuBuka)
	if cfErr == nil {
		for cfRows.Next() {
			var cf domain.ShiftCashFlowRow
			if cfRows.Scan(&cf.IDArus, &cf.Tanggal, &cf.KodeCabang, &cf.JenisTransaksi, &cf.Kategori, &cf.Jumlah, &cf.Keterangan, &cf.NoReferensi) == nil {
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
