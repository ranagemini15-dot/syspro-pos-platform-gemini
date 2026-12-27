package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// --- Giro / Cek Mundur & Clearing ---

func (r *ERPCommercialRepository) ListGiros(ctx context.Context, status, direction string) ([]domain.FinGiroCheque, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("tenant_id = $%d", len(args)))
	}
	if s := strings.ToUpper(strings.TrimSpace(status)); s != "" {
		args = append(args, s)
		where = append(where, fmt.Sprintf("status = $%d", len(args)))
	}
	if d := strings.ToUpper(strings.TrimSpace(direction)); d != "" {
		args = append(args, d)
		where = append(where, fmt.Sprintf("direction = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT giro_id, giro_no, instrument_no, tenant_id, entity_id, direction, instrument_type,
		       partner_code, partner_name, bank_name, bank_account_id,
		       TO_CHAR(issue_date,'YYYY-MM-DD'), TO_CHAR(maturity_date,'YYYY-MM-DD'),
		       amount::float8, discount_amount::float8, bank_admin_fee::float8, net_clearing_amount::float8,
		       ref_doc_type, ref_doc_id, ref_doc_no, statement_line_id, status,
		       COALESCE(TO_CHAR(clearing_date,'YYYY-MM-DD'), ''), COALESCE(bounce_reason,''), journal_id,
		       COALESCE(notes,''), COALESCE(cleared_by,''), COALESCE(created_by,''), created_at
		FROM public.t_fin_giro_cheque
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY maturity_date ASC, giro_id DESC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FinGiroCheque, 0)
	for rows.Next() {
		var g domain.FinGiroCheque
		if err := rows.Scan(&g.GiroID, &g.GiroNo, &g.InstrumentNo, &g.TenantID, &g.EntityID, &g.Direction, &g.InstrumentType,
			&g.PartnerCode, &g.PartnerName, &g.BankName, &g.BankAccountID, &g.IssueDate, &g.MaturityDate,
			&g.Amount, &g.DiscountAmount, &g.BankAdminFee, &g.NetClearingAmount,
			&g.RefDocType, &g.RefDocID, &g.RefDocNo, &g.StatementLineID, &g.Status,
			&g.ClearingDate, &g.BounceReason, &g.JournalID, &g.Notes, &g.ClearedBy, &g.CreatedBy, &g.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	return out, rows.Err()
}

func (r *ERPCommercialRepository) GetGiro(ctx context.Context, giroID int64) (*domain.FinGiroCheque, error) {
	where := "giro_id = $1"
	args := []any{giroID}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where += " AND tenant_id = $2"
	}
	var g domain.FinGiroCheque
	err := r.db.QueryRow(ctx, `
		SELECT giro_id, giro_no, instrument_no, tenant_id, entity_id, direction, instrument_type,
		       partner_code, partner_name, bank_name, bank_account_id,
		       TO_CHAR(issue_date,'YYYY-MM-DD'), TO_CHAR(maturity_date,'YYYY-MM-DD'),
		       amount::float8, discount_amount::float8, bank_admin_fee::float8, net_clearing_amount::float8,
		       ref_doc_type, ref_doc_id, ref_doc_no, statement_line_id, status,
		       COALESCE(TO_CHAR(clearing_date,'YYYY-MM-DD'), ''), COALESCE(bounce_reason,''), journal_id,
		       COALESCE(notes,''), COALESCE(cleared_by,''), COALESCE(created_by,''), created_at
		FROM public.t_fin_giro_cheque WHERE `+where, args...).Scan(
		&g.GiroID, &g.GiroNo, &g.InstrumentNo, &g.TenantID, &g.EntityID, &g.Direction, &g.InstrumentType,
		&g.PartnerCode, &g.PartnerName, &g.BankName, &g.BankAccountID, &g.IssueDate, &g.MaturityDate,
		&g.Amount, &g.DiscountAmount, &g.BankAdminFee, &g.NetClearingAmount,
		&g.RefDocType, &g.RefDocID, &g.RefDocNo, &g.StatementLineID, &g.Status,
		&g.ClearingDate, &g.BounceReason, &g.JournalID, &g.Notes, &g.ClearedBy, &g.CreatedBy, &g.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	return &g, err
}

func (r *ERPCommercialRepository) CreateGiro(ctx context.Context, in domain.FinGiroCreateInput, actor string) (*domain.FinGiroCheque, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntity(ctx, tID, in.EntityID)
	issueDate := strings.TrimSpace(in.IssueDate)
	if issueDate == "" {
		issueDate = time.Now().Format("2006-01-02")
	}
	refType := strings.ToUpper(strings.TrimSpace(in.RefDocType))
	if refType == "" {
		refType = "AR_INVOICE"
	}
	var giroID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		gNo, err := nextERPDocNo(ctx, tx, tID, "GIR", "GIR")
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_giro_cheque (
				giro_no, instrument_no, tenant_id, entity_id, direction, instrument_type,
				partner_code, partner_name, bank_name, bank_account_id, issue_date, maturity_date,
				amount, net_clearing_amount, ref_doc_type, ref_doc_id, ref_doc_no, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date,$12::date,$13,$13,$14,$15,$16,'RECEIVED',NULLIF($17,''),$18)
			RETURNING giro_id`,
			gNo, in.InstrumentNo, tID, entID, in.Direction, in.InstrumentType,
			in.PartnerCode, in.PartnerName, in.BankName, in.BankAccountID, issueDate, in.MaturityDate,
			in.Amount, refType, in.RefDocID, in.RefDocNo, in.Notes, actor,
		).Scan(&giroID)
	})
	if err != nil {
		return nil, err
	}
	return r.GetGiro(ctx, giroID)
}

func (r *ERPCommercialRepository) DepositGiro(ctx context.Context, giroID int64, _ string) (*domain.FinGiroCheque, error) {
	tID := dnaTenantWriteID(ctx)
	ct, err := r.db.Exec(ctx, `UPDATE public.t_fin_giro_cheque SET status='DEPOSITED', updated_at=NOW() WHERE giro_id=$1 AND tenant_id=$2 AND status='RECEIVED'`, giroID, tID)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: hanya giro berstatus RECEIVED yang dapat disetor", domain.ErrInvalidInput)
	}
	return r.GetGiro(ctx, giroID)
}

func (r *ERPCommercialRepository) ClearGiro(ctx context.Context, giroID int64, in domain.FinGiroClearInput, actor string) (*domain.FinGiroCheque, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		var gNo, direction, status string
		var amount float64
		if err := tx.QueryRow(ctx, `SELECT entity_id, giro_no, direction, status, amount::float8 FROM public.t_fin_giro_cheque WHERE giro_id=$1 AND tenant_id=$2 FOR UPDATE`,
			giroID, tID).Scan(&entID, &gNo, &direction, &status, &amount); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != "RECEIVED" && status != "DEPOSITED" {
			return fmt.Errorf("%w: giro berstatus %s tidak dapat dicairkan", domain.ErrInvalidInput, status)
		}
		net, err := service.ComputeGiroNetClearing(amount, in.DiscountAmount, in.BankAdminFee)
		if err != nil {
			return err
		}
		clearDate := strings.TrimSpace(in.ClearingDate)
		if clearDate == "" {
			clearDate = time.Now().Format("2006-01-02")
		}
		var journalID *int64
		var periodID, cashAccID, counterAccID int64
		_ = tx.QueryRow(ctx, `SELECT period_id FROM public.t_acc_period WHERE tenant_id=$1 AND entity_id=$2 AND status='OPEN' ORDER BY fiscal_year DESC, period_month DESC LIMIT 1`, tID, entID).Scan(&periodID)
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_coa WHERE tenant_id=$1 AND entity_id=$2 AND is_cash_bank=TRUE AND is_header=FALSE ORDER BY account_code ASC LIMIT 1`, tID, entID).Scan(&cashAccID)
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_coa WHERE tenant_id=$1 AND entity_id=$2 AND is_cash_bank=FALSE AND is_header=FALSE ORDER BY account_code ASC LIMIT 1`, tID, entID).Scan(&counterAccID)
		if periodID > 0 && cashAccID > 0 && counterAccID > 0 && net > 0 {
			var jID int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_acc_journal_entry (
					journal_no, tenant_id, entity_id, period_id, journal_date, posting_date,
					journal_type, source_module, source_doc_id, source_doc_no, status,
					total_debit, total_credit, description, idempotency_key, created_by, posted_by, posted_at
				) VALUES ($1,$2,$3,$4,$5::date,NOW(),'ADJUSTMENT','GIRO_CLEAR',$6,$7,'POSTED',$8,$8,$9,$10,$11,$11,NOW())
				RETURNING journal_id`,
				"JRN-GIR-"+gNo, tID, entID, periodID, clearDate, fmt.Sprintf("%d", giroID), gNo,
				net, fmt.Sprintf("Kliring Giro %s (%s)", gNo, direction), fmt.Sprintf("GIR-%d", giroID), actor,
			).Scan(&jID); err == nil && jID > 0 {
				if direction == "INCOMING_AR" {
					_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id,line_no,account_id,debit,credit,memo) VALUES ($1,1,$2,$4,0,'Cair Giro Masuk'),($1,2,$3,0,$4,'Kliring Piutang Giro')`, jID, cashAccID, counterAccID, net)
				} else {
					_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id,line_no,account_id,debit,credit,memo) VALUES ($1,1,$2,$4,0,'Kliring Utang Giro'),($1,2,$3,0,$4,'Cair Giro Keluar')`, jID, counterAccID, cashAccID, net)
				}
				journalID = &jID
			}
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_fin_giro_cheque
			SET status='CLEARED', clearing_date=$2::date, discount_amount=$3, bank_admin_fee=$4,
			    net_clearing_amount=$5, statement_line_id=$6, journal_id=$7, cleared_by=$8, updated_at=NOW()
			WHERE giro_id=$1`,
			giroID, clearDate, in.DiscountAmount, in.BankAdminFee, net, in.StatementLineID, journalID, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetGiro(ctx, giroID)
}

func (r *ERPCommercialRepository) BounceGiro(ctx context.Context, giroID int64, reason, actor string) (*domain.FinGiroCheque, error) {
	tID := dnaTenantWriteID(ctx)
	ct, err := r.db.Exec(ctx, `
		UPDATE public.t_fin_giro_cheque
		SET status='BOUNCED', bounce_reason=$3, cleared_by=$4, updated_at=NOW()
		WHERE giro_id=$1 AND tenant_id=$2 AND status IN ('RECEIVED','DEPOSITED')`, giroID, tID, reason, actor)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: giro tidak dapat ditandai tolak pada status saat ini", domain.ErrInvalidInput)
	}
	return r.GetGiro(ctx, giroID)
}

// --- Seri Faktur Pajak (NSFP) & CoreTax Indonesia ---

func (r *ERPCommercialRepository) ListTaxSeries(ctx context.Context) ([]domain.FinTaxInvoiceSeries, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("tenant_id = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT series_id, tenant_id, entity_id, fiscal_year, prefix_code, start_no, end_no, current_no,
		       (end_no - current_no) AS remaining, is_active, COALESCE(notes,''), created_at
		FROM public.t_fin_tax_invoice_series
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY fiscal_year DESC, series_id DESC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FinTaxInvoiceSeries, 0)
	for rows.Next() {
		var s domain.FinTaxInvoiceSeries
		if err := rows.Scan(&s.SeriesID, &s.TenantID, &s.EntityID, &s.FiscalYear, &s.PrefixCode, &s.StartNo, &s.EndNo, &s.CurrentNo, &s.Remaining, &s.IsActive, &s.Notes, &s.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *ERPCommercialRepository) CreateTaxSeries(ctx context.Context, in domain.FinTaxSeriesCreateInput, actor string) (*domain.FinTaxInvoiceSeries, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntity(ctx, tID, in.EntityID)
	var s domain.FinTaxInvoiceSeries
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_fin_tax_invoice_series (tenant_id, entity_id, fiscal_year, prefix_code, start_no, end_no, current_no, notes, created_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,NULLIF($8,''),$9)
		RETURNING series_id, tenant_id, entity_id, fiscal_year, prefix_code, start_no, end_no, current_no, (end_no - current_no), is_active, COALESCE(notes,''), created_at`,
		tID, entID, in.FiscalYear, in.PrefixCode, in.StartNo, in.EndNo, in.StartNo-1, in.Notes, actor,
	).Scan(&s.SeriesID, &s.TenantID, &s.EntityID, &s.FiscalYear, &s.PrefixCode, &s.StartNo, &s.EndNo, &s.CurrentNo, &s.Remaining, &s.IsActive, &s.Notes, &s.CreatedAt)
	return &s, err
}

func (r *ERPCommercialRepository) ListTaxInvoices(ctx context.Context, status string) ([]domain.FinTaxInvoice, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("tenant_id = $%d", len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("status = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT tax_invoice_id, tenant_id, entity_id, series_id, tax_invoice_no, tx_code, replacement_seq,
		       original_tax_invoice_id, TO_CHAR(invoice_date,'YYYY-MM-DD'), ar_invoice_id, ar_invoice_no,
		       buyer_npwp, buyer_nik, buyer_name, buyer_address,
		       dpp_amount::float8, ppn_rate::float8, ppn_amount::float8, ppnbm_amount::float8,
		       status, coretax_exported_at, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_fin_tax_invoice
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY tax_invoice_id DESC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FinTaxInvoice, 0)
	for rows.Next() {
		var t domain.FinTaxInvoice
		if err := rows.Scan(&t.TaxInvoiceID, &t.TenantID, &t.EntityID, &t.SeriesID, &t.TaxInvoiceNo, &t.TxCode, &t.ReplacementSeq,
			&t.OriginalTaxInvoiceID, &t.InvoiceDate, &t.ARInvoiceID, &t.ARInvoiceNo,
			&t.BuyerNPWP, &t.BuyerNIK, &t.BuyerName, &t.BuyerAddress,
			&t.DPPAmount, &t.PPNRate, &t.PPNAmount, &t.PPNBMAmount,
			&t.Status, &t.CoreTaxExportedAt, &t.Notes, &t.CreatedBy, &t.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (r *ERPCommercialRepository) IssueTaxInvoice(ctx context.Context, in domain.FinTaxInvoiceIssueInput, actor string) (*domain.FinTaxInvoice, error) {
	tID := dnaTenantWriteID(ctx)
	var out domain.FinTaxInvoice
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		var prefix string
		var curNo, endNo int64
		if err := tx.QueryRow(ctx, `SELECT entity_id, prefix_code, current_no, end_no FROM public.t_fin_tax_invoice_series WHERE series_id=$1 AND tenant_id=$2 AND is_active=TRUE FOR UPDATE`,
			in.SeriesID, tID).Scan(&entID, &prefix, &curNo, &endNo); err != nil {
			return fmt.Errorf("%w: seri NSFP tidak ditemukan atau nonaktif", domain.ErrNotFound)
		}
		nextNo := curNo + 1
		if nextNo > endNo {
			return fmt.Errorf("%w: jatah nomor seri faktur pajak (NSFP) sudah habis", domain.ErrInvalidInput)
		}
		arNo := ""
		buyerName := strings.TrimSpace(in.BuyerName)
		dpp := in.DPPAmount
		ppnRate := in.PPNRate
		if in.ARInvoiceID != nil && *in.ARInvoiceID > 0 {
			var invNo, cName string
			var sub, rate float64
			if err := tx.QueryRow(ctx, `SELECT invoice_no, customer_name, subtotal_base::float8, tax_rate::float8 FROM public.t_fin_ar_invoice WHERE invoice_id=$1 AND tenant_id=$2`,
				*in.ARInvoiceID, tID).Scan(&invNo, &cName, &sub, &rate); err == nil {
				arNo = invNo
				if buyerName == "" {
					buyerName = cName
				}
				if dpp <= 0 {
					dpp = sub
				}
				if ppnRate <= 0 && rate > 0 {
					ppnRate = rate
				}
			}
		}
		if ppnRate <= 0 {
			ppnRate = 11
		}
		ppnAmt := math.Round(dpp*ppnRate/100*100) / 100
		txCode := strings.TrimSpace(in.TxCode)
		if txCode == "" {
			txCode = "01"
		}
		tiNo := service.FormatTaxInvoiceNumber(txCode, 0, prefix, nextNo)
		invDate := strings.TrimSpace(in.InvoiceDate)
		if invDate == "" {
			invDate = time.Now().Format("2006-01-02")
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_fin_tax_invoice_series SET current_no=$2 WHERE series_id=$1`, in.SeriesID, nextNo)

		return tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_tax_invoice (
				tenant_id, entity_id, series_id, tax_invoice_no, tx_code, replacement_seq,
				invoice_date, ar_invoice_id, ar_invoice_no, buyer_npwp, buyer_nik, buyer_name, buyer_address,
				dpp_amount, ppn_rate, ppn_amount, ppnbm_amount, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,0,$6::date,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'ISSUED',NULLIF($17,''),$18)
			RETURNING tax_invoice_id, tenant_id, entity_id, series_id, tax_invoice_no, tx_code, replacement_seq,
			          original_tax_invoice_id, TO_CHAR(invoice_date,'YYYY-MM-DD'), ar_invoice_id, ar_invoice_no,
			          buyer_npwp, buyer_nik, buyer_name, buyer_address,
			          dpp_amount::float8, ppn_rate::float8, ppn_amount::float8, ppnbm_amount::float8,
			          status, coretax_exported_at, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
			tID, entID, in.SeriesID, tiNo, txCode, invDate, in.ARInvoiceID, arNo,
			in.BuyerNPWP, in.BuyerNIK, buyerName, in.BuyerAddress,
			dpp, ppnRate, ppnAmt, in.PPNBMAmount, in.Notes, actor,
		).Scan(&out.TaxInvoiceID, &out.TenantID, &out.EntityID, &out.SeriesID, &out.TaxInvoiceNo, &out.TxCode, &out.ReplacementSeq,
			&out.OriginalTaxInvoiceID, &out.InvoiceDate, &out.ARInvoiceID, &out.ARInvoiceNo,
			&out.BuyerNPWP, &out.BuyerNIK, &out.BuyerName, &out.BuyerAddress,
			&out.DPPAmount, &out.PPNRate, &out.PPNAmount, &out.PPNBMAmount,
			&out.Status, &out.CoreTaxExportedAt, &out.Notes, &out.CreatedBy, &out.CreatedAt)
	})
	return &out, err
}

func (r *ERPCommercialRepository) ReplaceTaxInvoice(ctx context.Context, taxInvoiceID int64, in domain.FinTaxInvoiceReplaceInput, actor string) (*domain.FinTaxInvoice, error) {
	tID := dnaTenantWriteID(ctx)
	var out domain.FinTaxInvoice
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var orig domain.FinTaxInvoice
		if err := tx.QueryRow(ctx, `
			SELECT tax_invoice_id, entity_id, series_id, tax_invoice_no, tx_code, replacement_seq,
			       ar_invoice_id, ar_invoice_no, buyer_npwp, buyer_nik, buyer_name, buyer_address,
			       dpp_amount::float8, ppn_rate::float8, status
			FROM public.t_fin_tax_invoice WHERE tax_invoice_id=$1 AND tenant_id=$2 FOR UPDATE`,
			taxInvoiceID, tID).Scan(&orig.TaxInvoiceID, &orig.EntityID, &orig.SeriesID, &orig.TaxInvoiceNo, &orig.TxCode, &orig.ReplacementSeq,
			&orig.ARInvoiceID, &orig.ARInvoiceNo, &orig.BuyerNPWP, &orig.BuyerNIK, &orig.BuyerName, &orig.BuyerAddress,
			&orig.DPPAmount, &orig.PPNRate, &orig.Status); err != nil {
			return domain.ErrNotFound
		}
		if orig.Status != "ISSUED" {
			return fmt.Errorf("%w: hanya Faktur Pajak ISSUED yang dapat diganti", domain.ErrInvalidInput)
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_fin_tax_invoice SET status='REPLACED', updated_at=NOW() WHERE tax_invoice_id=$1`, taxInvoiceID)

		newSeq := orig.ReplacementSeq + 1
		// Replace 3rd digit (replacement code) in existing tax invoice number
		suffix := orig.TaxInvoiceNo
		if idx := strings.IndexByte(orig.TaxInvoiceNo, '.'); idx >= 0 {
			suffix = orig.TaxInvoiceNo[idx+1:]
		}
		newNo := fmt.Sprintf("%s%d.%s", orig.TxCode, newSeq, suffix)
		dpp := orig.DPPAmount
		if in.DPPAmount > 0 {
			dpp = in.DPPAmount
		}
		rate := orig.PPNRate
		if in.PPNRate > 0 {
			rate = in.PPNRate
		}
		ppn := math.Round(dpp*rate/100*100) / 100
		invDate := strings.TrimSpace(in.InvoiceDate)
		if invDate == "" {
			invDate = time.Now().Format("2006-01-02")
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_tax_invoice (
				tenant_id, entity_id, series_id, tax_invoice_no, tx_code, replacement_seq, original_tax_invoice_id,
				invoice_date, ar_invoice_id, ar_invoice_no, buyer_npwp, buyer_nik, buyer_name, buyer_address,
				dpp_amount, ppn_rate, ppn_amount, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,$11,$12,$13,$14,$15,$16,$17,'ISSUED',NULLIF($18,''),$19)
			RETURNING tax_invoice_id, tenant_id, entity_id, series_id, tax_invoice_no, tx_code, replacement_seq,
			          original_tax_invoice_id, TO_CHAR(invoice_date,'YYYY-MM-DD'), ar_invoice_id, ar_invoice_no,
			          buyer_npwp, buyer_nik, buyer_name, buyer_address,
			          dpp_amount::float8, ppn_rate::float8, ppn_amount::float8, ppnbm_amount::float8,
			          status, coretax_exported_at, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
			tID, orig.EntityID, orig.SeriesID, newNo, orig.TxCode, newSeq, orig.TaxInvoiceID,
			invDate, orig.ARInvoiceID, orig.ARInvoiceNo, orig.BuyerNPWP, orig.BuyerNIK, orig.BuyerName, orig.BuyerAddress,
			dpp, rate, ppn, in.Notes, actor,
		).Scan(&out.TaxInvoiceID, &out.TenantID, &out.EntityID, &out.SeriesID, &out.TaxInvoiceNo, &out.TxCode, &out.ReplacementSeq,
			&out.OriginalTaxInvoiceID, &out.InvoiceDate, &out.ARInvoiceID, &out.ARInvoiceNo,
			&out.BuyerNPWP, &out.BuyerNIK, &out.BuyerName, &out.BuyerAddress,
			&out.DPPAmount, &out.PPNRate, &out.PPNAmount, &out.PPNBMAmount,
			&out.Status, &out.CoreTaxExportedAt, &out.Notes, &out.CreatedBy, &out.CreatedAt)
	})
	return &out, err
}

func (r *ERPCommercialRepository) CancelTaxInvoice(ctx context.Context, taxInvoiceID int64, notes, _ string) (*domain.FinTaxInvoice, error) {
	tID := dnaTenantWriteID(ctx)
	var out domain.FinTaxInvoice
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_fin_tax_invoice
		SET status='CANCELLED', notes=COALESCE(NULLIF($3,''), notes), updated_at=NOW()
		WHERE tax_invoice_id=$1 AND tenant_id=$2 AND status='ISSUED'
		RETURNING tax_invoice_id, tenant_id, entity_id, series_id, tax_invoice_no, tx_code, replacement_seq,
		          original_tax_invoice_id, TO_CHAR(invoice_date,'YYYY-MM-DD'), ar_invoice_id, ar_invoice_no,
		          buyer_npwp, buyer_nik, buyer_name, buyer_address,
		          dpp_amount::float8, ppn_rate::float8, ppn_amount::float8, ppnbm_amount::float8,
		          status, coretax_exported_at, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
		taxInvoiceID, tID, notes,
	).Scan(&out.TaxInvoiceID, &out.TenantID, &out.EntityID, &out.SeriesID, &out.TaxInvoiceNo, &out.TxCode, &out.ReplacementSeq,
		&out.OriginalTaxInvoiceID, &out.InvoiceDate, &out.ARInvoiceID, &out.ARInvoiceNo,
		&out.BuyerNPWP, &out.BuyerNIK, &out.BuyerName, &out.BuyerAddress,
		&out.DPPAmount, &out.PPNRate, &out.PPNAmount, &out.PPNBMAmount,
		&out.Status, &out.CoreTaxExportedAt, &out.Notes, &out.CreatedBy, &out.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	return &out, err
}

func (r *ERPCommercialRepository) MarkCoreTaxExported(ctx context.Context, ids []int64) error {
	tID := dnaTenantWriteID(ctx)
	_, err := r.db.Exec(ctx, `UPDATE public.t_fin_tax_invoice SET coretax_exported_at=NOW() WHERE tax_invoice_id=ANY($1) AND tenant_id=$2`, ids, tID)
	return err
}
