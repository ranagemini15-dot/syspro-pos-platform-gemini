package postgres

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func (r *AccountingRepository) ListReconciliations(ctx context.Context, tenantID *int64, entityID int64) ([]domain.AccReconciliation, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
rc.reconciliation_id, rc.reconcile_no, rc.entity_id, rc.outlet_id,
rc.reconcile_type, rc.clearing_account_id, ca.account_code, ca.account_name,
rc.bank_account_id, ba.account_code, ba.account_name,
TO_CHAR(rc.reconcile_date, 'YYYY-MM-DD'), rc.bank_ref_no,
rc.expected_amount::float8, rc.actual_bank_amount::float8,
rc.mdr_fee_amount::float8, rc.variance_amount::float8, rc.variance_reason,
rc.journal_id, rc.status, rc.created_by, rc.created_at
FROM public.t_acc_reconciliation rc
INNER JOIN public.t_acc_coa ca ON ca.account_id = rc.clearing_account_id
INNER JOIN public.t_acc_coa ba ON ba.account_id = rc.bank_account_id
WHERE rc.entity_id = $1 AND ($2::bigint IS NULL OR rc.tenant_id = $2::bigint)
ORDER BY rc.reconcile_date DESC, rc.reconciliation_id DESC
LIMIT 200
`, entID, tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.AccReconciliation, 0)
	for rows.Next() {
		var item domain.AccReconciliation
		if err := rows.Scan(
			&item.ReconciliationID, &item.ReconcileNo, &item.EntityID, &item.OutletID,
			&item.ReconcileType, &item.ClearingAccountID, &item.ClearingAccCode, &item.ClearingAccName,
			&item.BankAccountID, &item.BankAccCode, &item.BankAccName,
			&item.ReconcileDate, &item.BankRefNo,
			&item.ExpectedAmount, &item.ActualBankAmount,
			&item.MDRFeeAmount, &item.VarianceAmount, &item.VarianceReason,
			&item.JournalID, &item.Status, &item.CreatedBy, &item.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) CreateReconciliation(ctx context.Context, tenantID *int64, in domain.AccReconcileCreateInput, actor string) (*domain.AccReconciliation, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	recType := strings.ToUpper(strings.TrimSpace(in.ReconcileType))
	if recType != "SAFE_DROP_DEPOSIT" && recType != "EDC_QRIS_SETTLEMENT" && recType != "BANK_STATEMENT" {
		return nil, fmt.Errorf("%w: reconcile_type tidak valid", domain.ErrInvalidInput)
	}

	var savedID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		t, pErr := time.Parse("2006-01-02", strings.TrimSpace(in.ReconcileDate))
		if pErr != nil {
			return fmt.Errorf("%w: format reconcile_date harus YYYY-MM-DD", domain.ErrInvalidInput)
		}
		prefix := fmt.Sprintf("REC-%s-", t.Format("0601"))
		var maxNo *string
		_ = tx.QueryRow(ctx, `SELECT MAX(reconcile_no) FROM public.t_acc_reconciliation WHERE entity_id = $1 AND reconcile_no LIKE $2`, entID, prefix+"%").Scan(&maxNo)
		seq := int64(1)
		if maxNo != nil && strings.HasPrefix(*maxNo, prefix) {
			if v, err := strconv.ParseInt(strings.TrimPrefix(*maxNo, prefix), 10, 64); err == nil {
				seq = v + 1
			}
		}
		recNo := fmt.Sprintf("%s%05d", prefix, seq)

		var journalID *int64
		status := "DRAFT"
		if in.PostImmediate {
			expected := accRound2(in.ExpectedAmount)
			actual := accRound2(in.ActualBankAmount)
			mdr := accRound2(in.MDRFeeAmount)
			variance := accRound2(actual + mdr - expected)

			lines := make([]domain.AccJournalLineInput, 0, 4)
			if actual > 0 {
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: in.BankAccountID, Debit: actual, CashflowCategory: "OPERATING",
					Memo: fmt.Sprintf("Dana masuk bank (%s)", recNo),
				})
			}
			if mdr > 0 {
				mdrAccID, err := accResolveMappedAccountTx(ctx, tx, entID, in.OutletID, "MDR_EXPENSE", "")
				if err != nil {
					return err
				}
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: mdrAccID, Debit: mdr, CashflowCategory: "OPERATING",
					Memo: fmt.Sprintf("Biaya MDR (%s)", recNo),
				})
			}
			if variance < -0.005 {
				varAccID, err := accResolveMappedAccountTx(ctx, tx, entID, in.OutletID, "CASH_OVER_SHORT", "")
				if err != nil {
					return err
				}
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: varAccID, Debit: accRound2(-variance),
					Memo: fmt.Sprintf("Selisih kurang rekonsiliasi (%s)", recNo),
				})
			} else if variance > 0.005 {
				varAccID, err := accResolveMappedAccountTx(ctx, tx, entID, in.OutletID, "CASH_OVER_SHORT", "")
				if err != nil {
					return err
				}
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: varAccID, Credit: accRound2(variance),
					Memo: fmt.Sprintf("Selisih lebih rekonsiliasi (%s)", recNo),
				})
			}
			lines = append(lines, domain.AccJournalLineInput{
				AccountID: in.ClearingAccountID, Credit: expected, CashflowCategory: "OPERATING",
				Memo: fmt.Sprintf("Pelunasan clearing (%s)", recNo),
			})

			jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID:       tID,
				EntityID:       entID,
				OutletID:       in.OutletID,
				JournalDate:    in.ReconcileDate,
				JournalType:    "AUTO_RECONCILE",
				SourceModule:   "RECONCILIATION",
				SourceDocNo:    recNo,
				Description:    fmt.Sprintf("Rekonsiliasi %s %s (Ref: %s)", recType, recNo, strings.TrimSpace(in.BankRefNo)),
				IdempotencyKey: "RECONCILE:" + recNo,
				Actor:          actor,
				PostImmediate:  true,
				Lines:          lines,
			})
			if err != nil {
				return err
			}
			journalID = &jID
			status = "POSTED"
		}

		return tx.QueryRow(ctx, `
INSERT INTO public.t_acc_reconciliation (
reconcile_no, tenant_id, entity_id, outlet_id, reconcile_type,
clearing_account_id, bank_account_id, reconcile_date, bank_ref_no,
expected_amount, actual_bank_amount, mdr_fee_amount, variance_reason,
journal_id, status, created_by
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, NULLIF($9, ''), $10, $11, $12, NULLIF($13, ''), $14, $15, $16)
RETURNING reconciliation_id
`, recNo, tID, entID, in.OutletID, recType,
			in.ClearingAccountID, in.BankAccountID, in.ReconcileDate, strings.TrimSpace(in.BankRefNo),
			accRound2(in.ExpectedAmount), accRound2(in.ActualBankAmount), accRound2(in.MDRFeeAmount),
			strings.TrimSpace(in.VarianceReason), journalID, status, truncateString(actor, 50)).Scan(&savedID)
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListReconciliations(ctx, tenantID, entID)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].ReconciliationID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}
