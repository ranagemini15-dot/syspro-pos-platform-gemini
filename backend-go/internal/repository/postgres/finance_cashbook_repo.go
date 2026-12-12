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

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func finVoucherPrefix(vType string) string {
	switch vType {
	case "CASH_IN":
		return "BKM"
	case "CASH_OUT":
		return "BKK"
	case "BANK_TRANSFER":
		return "TRF"
	case "CASH_ADVANCE":
		return "KSB"
	case "ADVANCE_SETTLEMENT":
		return "PJK"
	default:
		return "VCH"
	}
}

func finJournalTypeForVoucher(vType string) string {
	switch vType {
	case "CASH_IN":
		return "FIN_CASH_IN"
	case "CASH_OUT":
		return "FIN_CASH_OUT"
	case "BANK_TRANSFER":
		return "FIN_TRANSFER"
	case "CASH_ADVANCE":
		return "FIN_CASH_ADVANCE"
	case "ADVANCE_SETTLEMENT":
		return "FIN_ADVANCE_SETTLE"
	default:
		return "MANUAL"
	}
}

func finGenerateVoucherNoTx(ctx context.Context, tx pgx.Tx, entityID int64, vType, dateStr string) (string, error) {
	t, err := time.Parse("2006-01-02", dateStr)
	if err != nil {
		t = time.Now()
	}
	prefix := fmt.Sprintf("%s-%s-", finVoucherPrefix(vType), t.Format("0601"))
	var cnt int64
	if err := tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_fin_cash_voucher
WHERE entity_id = $1 AND voucher_no LIKE $2
`, entityID, prefix+"%").Scan(&cnt); err != nil {
		return "", err
	}
	for step := int64(1); step <= 25; step++ {
		cand := fmt.Sprintf("%s%05d", prefix, cnt+step)
		var exists bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_fin_cash_voucher WHERE entity_id = $1 AND voucher_no = $2)`, entityID, cand).Scan(&exists)
		if !exists {
			return cand, nil
		}
	}
	return fmt.Sprintf("%s%d", prefix, time.Now().Unix()%100000), nil
}

func finCheckCashBankAccountTx(ctx context.Context, tx pgx.Tx, entityID, accountID int64) error {
	var isCashBank, isHeader, isActive bool
	err := tx.QueryRow(ctx, `
SELECT is_cash_bank, is_header, is_active
FROM public.t_acc_coa
WHERE entity_id = $1 AND account_id = $2
`, entityID, accountID).Scan(&isCashBank, &isHeader, &isActive)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("%w: akun kas/bank tidak ditemukan di COA entitas", domain.ErrNotFound)
		}
		return err
	}
	if !isActive || isHeader || !isCashBank {
		return fmt.Errorf("%w: akun yang dipilih bukan akun Kas/Bank postable aktif", domain.ErrInvalidInput)
	}
	return nil
}

func (r *AccountingRepository) GetCashBankPositions(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	asOfDate string,
) ([]domain.FinCashPosition, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	asOf := strings.TrimSpace(asOfDate)
	if _, err := time.Parse("2006-01-02", asOf); err != nil {
		asOf = time.Now().Format("2006-01-02")
	}

	rows, err := r.pool.Query(ctx, `
SELECT
c.account_id, c.account_code, c.account_name, c.report_group,
COALESCE(SUM(CASE WHEN j.journal_id IS NOT NULL THEN l.debit ELSE 0 END), 0)::float8 AS tot_in,
COALESCE(SUM(CASE WHEN j.journal_id IS NOT NULL THEN l.credit ELSE 0 END), 0)::float8 AS tot_out
FROM public.t_acc_coa c
LEFT JOIN public.t_acc_journal_line l ON l.account_id = c.account_id
LEFT JOIN public.t_acc_journal_entry j
       ON j.journal_id = l.journal_id
      AND j.entity_id = $1
      AND j.status IN ('POSTED', 'REVERSED')
      AND j.journal_date <= $2::date
WHERE c.entity_id = $1
  AND c.is_cash_bank = TRUE
  AND c.is_header = FALSE
  AND c.is_active = TRUE
GROUP BY c.account_id, c.account_code, c.account_name, c.report_group
ORDER BY c.account_code ASC
`, entID, asOf)
	if err != nil {
		return nil, fmt.Errorf("cash bank positions: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinCashPosition, 0)
	for rows.Next() {
		var p domain.FinCashPosition
		if err := rows.Scan(&p.AccountID, &p.AccountCode, &p.AccountName, &p.ReportGroup, &p.TotalIn, &p.TotalOut); err != nil {
			return nil, err
		}
		p.TotalIn = accRound2(p.TotalIn)
		p.TotalOut = accRound2(p.TotalOut)
		p.Balance = accRound2(p.TotalIn - p.TotalOut)
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) ListCashVouchers(ctx context.Context, f domain.FinCashVoucherFilter) ([]domain.FinCashVoucher, error) {
	_, entID, err := r.ResolveEntityContext(ctx, f.TenantID, f.EntityID)
	if err != nil {
		return nil, err
	}
	limit := f.Limit
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	rows, err := r.pool.Query(ctx, `
SELECT
v.voucher_id, v.voucher_no, v.tenant_id, v.entity_id, v.outlet_id,
v.voucher_type, TO_CHAR(v.voucher_date, 'YYYY-MM-DD'),
v.cash_account_id, c1.account_code, c1.account_name,
v.target_cash_account_id, c2.account_code, c2.account_name,
v.advance_voucher_id, adv.voucher_no,
v.currency_code, v.exchange_rate::float8, v.foreign_total_amount::float8,
v.base_total_amount::float8, v.admin_fee_amount::float8,
v.partner_type, v.partner_id, v.partner_name,
v.reference_no, v.attachment_url, v.description, v.status,
v.journal_id, je.journal_no, v.reversal_journal_id, v.void_reason,
v.created_by, v.posted_by, v.posted_at, v.voided_by, v.voided_at, v.created_at
FROM public.t_fin_cash_voucher v
INNER JOIN public.t_acc_coa c1 ON c1.account_id = v.cash_account_id
LEFT JOIN public.t_acc_coa c2 ON c2.account_id = v.target_cash_account_id
LEFT JOIN public.t_fin_cash_voucher adv ON adv.voucher_id = v.advance_voucher_id
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = v.journal_id
WHERE v.entity_id = $1
  AND ($2 = '' OR v.voucher_type = $2)
  AND ($3 = '' OR v.status = $3)
  AND ($4 = '' OR v.voucher_date >= $4::date)
  AND ($5 = '' OR v.voucher_date <= $5::date)
  AND ($6 = '' OR v.voucher_no ILIKE '%' || $6 || '%'
       OR v.description ILIKE '%' || $6 || '%'
       OR COALESCE(v.partner_name, '') ILIKE '%' || $6 || '%'
       OR COALESCE(v.reference_no, '') ILIKE '%' || $6 || '%')
ORDER BY v.voucher_date DESC, v.voucher_id DESC
LIMIT $7
`, entID, strings.ToUpper(strings.TrimSpace(f.VoucherType)), strings.ToUpper(strings.TrimSpace(f.Status)),
		strings.TrimSpace(f.StartDate), strings.TrimSpace(f.EndDate), strings.TrimSpace(f.Search), limit)
	if err != nil {
		return nil, fmt.Errorf("list cash vouchers: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinCashVoucher, 0)
	for rows.Next() {
		var v domain.FinCashVoucher
		if err := rows.Scan(
			&v.VoucherID, &v.VoucherNo, &v.TenantID, &v.EntityID, &v.OutletID,
			&v.VoucherType, &v.VoucherDate,
			&v.CashAccountID, &v.CashAccountCode, &v.CashAccountName,
			&v.TargetCashAccountID, &v.TargetCashAccountCode, &v.TargetCashAccountName,
			&v.AdvanceVoucherID, &v.AdvanceVoucherNo,
			&v.CurrencyCode, &v.ExchangeRate, &v.ForeignTotalAmount,
			&v.BaseTotalAmount, &v.AdminFeeAmount,
			&v.PartnerType, &v.PartnerID, &v.PartnerName,
			&v.ReferenceNo, &v.AttachmentURL, &v.Description, &v.Status,
			&v.JournalID, &v.JournalNo, &v.ReversalJournalID, &v.VoidReason,
			&v.CreatedBy, &v.PostedBy, &v.PostedAt, &v.VoidedBy, &v.VoidedAt, &v.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetCashVoucherByID(ctx context.Context, tenantID *int64, voucherID int64) (*domain.FinCashVoucher, error) {
	var v domain.FinCashVoucher
	err := r.pool.QueryRow(ctx, `
SELECT
v.voucher_id, v.voucher_no, v.tenant_id, v.entity_id, v.outlet_id,
v.voucher_type, TO_CHAR(v.voucher_date, 'YYYY-MM-DD'),
v.cash_account_id, c1.account_code, c1.account_name,
v.target_cash_account_id, c2.account_code, c2.account_name,
v.advance_voucher_id, adv.voucher_no,
v.currency_code, v.exchange_rate::float8, v.foreign_total_amount::float8,
v.base_total_amount::float8, v.admin_fee_amount::float8,
v.partner_type, v.partner_id, v.partner_name,
v.reference_no, v.attachment_url, v.description, v.status,
v.journal_id, je.journal_no, v.reversal_journal_id, v.void_reason,
v.created_by, v.posted_by, v.posted_at, v.voided_by, v.voided_at, v.created_at
FROM public.t_fin_cash_voucher v
INNER JOIN public.t_acc_coa c1 ON c1.account_id = v.cash_account_id
LEFT JOIN public.t_acc_coa c2 ON c2.account_id = v.target_cash_account_id
LEFT JOIN public.t_fin_cash_voucher adv ON adv.voucher_id = v.advance_voucher_id
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = v.journal_id
WHERE v.voucher_id = $1
  AND ($2::bigint IS NULL OR v.tenant_id = $2::bigint)
`, voucherID, tenantID).Scan(
		&v.VoucherID, &v.VoucherNo, &v.TenantID, &v.EntityID, &v.OutletID,
		&v.VoucherType, &v.VoucherDate,
		&v.CashAccountID, &v.CashAccountCode, &v.CashAccountName,
		&v.TargetCashAccountID, &v.TargetCashAccountCode, &v.TargetCashAccountName,
		&v.AdvanceVoucherID, &v.AdvanceVoucherNo,
		&v.CurrencyCode, &v.ExchangeRate, &v.ForeignTotalAmount,
		&v.BaseTotalAmount, &v.AdminFeeAmount,
		&v.PartnerType, &v.PartnerID, &v.PartnerName,
		&v.ReferenceNo, &v.AttachmentURL, &v.Description, &v.Status,
		&v.JournalID, &v.JournalNo, &v.ReversalJournalID, &v.VoidReason,
		&v.CreatedBy, &v.PostedBy, &v.PostedAt, &v.VoidedBy, &v.VoidedAt, &v.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	lRows, err := r.pool.Query(ctx, `
SELECT
l.line_id, l.voucher_id, l.line_no, l.account_id, c.account_code, c.account_name,
l.foreign_amount::float8, l.base_amount::float8,
l.outlet_id, l.event_code, l.cost_center, l.partner_type, l.partner_id, l.memo
FROM public.t_fin_cash_voucher_line l
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE l.voucher_id = $1
ORDER BY l.line_no ASC
`, voucherID)
	if err != nil {
		return nil, err
	}
	defer lRows.Close()

	v.Lines = make([]domain.FinCashVoucherLine, 0)
	for lRows.Next() {
		var l domain.FinCashVoucherLine
		if err := lRows.Scan(
			&l.LineID, &l.VoucherID, &l.LineNo, &l.AccountID, &l.AccountCode, &l.AccountName,
			&l.ForeignAmount, &l.BaseAmount,
			&l.OutletID, &l.EventCode, &l.CostCenter, &l.PartnerType, &l.PartnerID, &l.Memo,
		); err != nil {
			return nil, err
		}
		v.Lines = append(v.Lines, l)
	}
	return &v, lRows.Err()
}

func (r *AccountingRepository) CreateCashVoucher(
	ctx context.Context,
	tenantID *int64,
	in domain.FinCashVoucherCreateInput,
	actor string,
) (*domain.FinCashVoucher, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	vType := strings.ToUpper(strings.TrimSpace(in.VoucherType))
	switch vType {
	case "CASH_IN", "CASH_OUT", "BANK_TRANSFER", "CASH_ADVANCE", "ADVANCE_SETTLEMENT":
	default:
		return nil, fmt.Errorf("%w: voucher_type tidak valid (%s)", domain.ErrInvalidInput, vType)
	}
	vDate := strings.TrimSpace(in.VoucherDate)
	if _, err := time.Parse("2006-01-02", vDate); err != nil {
		return nil, fmt.Errorf("%w: format voucher_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	desc := strings.TrimSpace(in.Description)
	if desc == "" {
		return nil, fmt.Errorf("%w: deskripsi voucher wajib diisi", domain.ErrInvalidInput)
	}

	var voucherID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if err := finCheckCashBankAccountTx(ctx, tx, entID, in.CashAccountID); err != nil {
			return err
		}

		cc, rate, err := finResolveRateTx(ctx, tx, entID, in.CurrencyCode, vDate, in.ExchangeRate)
		if err != nil {
			return err
		}

		var foreignTotal, baseTotal float64
		adminFee := accRound2(math.Max(0, in.AdminFeeAmount))
		partnerType := strings.ToUpper(strings.TrimSpace(in.PartnerType))
		partnerID := strings.TrimSpace(in.PartnerID)
		partnerName := strings.TrimSpace(in.PartnerName)

		switch vType {
		case "CASH_IN", "CASH_OUT":
			if len(in.Lines) == 0 {
				return fmt.Errorf("%w: minimal 1 baris akun rincian wajib diisi", domain.ErrInvalidInput)
			}
			for _, l := range in.Lines {
				if l.AccountID <= 0 || l.ForeignAmount <= 0 {
					return fmt.Errorf("%w: setiap baris wajib memiliki account_id dan nominal > 0", domain.ErrInvalidInput)
				}
				foreignTotal = accRound2(foreignTotal + l.ForeignAmount)
				baseTotal = accRound2(baseTotal + accRound2(l.ForeignAmount*rate))
			}

		case "BANK_TRANSFER":
			if in.TargetCashAccountID == nil || *in.TargetCashAccountID <= 0 {
				return fmt.Errorf("%w: target_cash_account_id wajib diisi untuk Transfer Antar Rekening", domain.ErrInvalidInput)
			}
			if *in.TargetCashAccountID == in.CashAccountID {
				return fmt.Errorf("%w: rekening sumber dan tujuan transfer tidak boleh sama", domain.ErrInvalidInput)
			}
			if err := finCheckCashBankAccountTx(ctx, tx, entID, *in.TargetCashAccountID); err != nil {
				return err
			}
			if in.ForeignTotalAmount <= 0 {
				return fmt.Errorf("%w: nominal transfer wajib > 0", domain.ErrInvalidInput)
			}
			foreignTotal = accRound2(in.ForeignTotalAmount)
			baseTotal = accRound2(foreignTotal * rate)

		case "CASH_ADVANCE":
			if in.ForeignTotalAmount <= 0 {
				return fmt.Errorf("%w: nominal kasbon wajib > 0", domain.ErrInvalidInput)
			}
			if partnerID == "" && partnerName == "" {
				return fmt.Errorf("%w: penerima kasbon (partner_id / partner_name) wajib diisi", domain.ErrInvalidInput)
			}
			if partnerType == "" {
				partnerType = "EMPLOYEE"
			}
			if partnerID == "" {
				partnerID = partnerName
			}
			foreignTotal = accRound2(in.ForeignTotalAmount)
			baseTotal = accRound2(foreignTotal * rate)

		case "ADVANCE_SETTLEMENT":
			if in.AdvanceVoucherID == nil || *in.AdvanceVoucherID <= 0 {
				return fmt.Errorf("%w: advance_voucher_id wajib menunjuk dokumen Kasbon (KSB) asal", domain.ErrInvalidInput)
			}
			var advType, advStatus, advPT, advPID, advPNm string
			if err := tx.QueryRow(ctx, `
SELECT voucher_type, status, COALESCE(partner_type, 'EMPLOYEE'), COALESCE(partner_id, ''), COALESCE(partner_name, '')
FROM public.t_fin_cash_voucher
WHERE voucher_id = $1 AND entity_id = $2
`, *in.AdvanceVoucherID, entID).Scan(&advType, &advStatus, &advPT, &advPID, &advPNm); err != nil {
				return fmt.Errorf("%w: dokumen kasbon asal tidak ditemukan", domain.ErrNotFound)
			}
			if advType != "CASH_ADVANCE" || advStatus != "POSTED" {
				return fmt.Errorf("%w: dokumen kasbon asal harus bertipe CASH_ADVANCE dan berstatus POSTED", domain.ErrInvalidInput)
			}
			if partnerType == "" {
				partnerType = advPT
			}
			if partnerID == "" {
				partnerID = advPID
			}
			if partnerName == "" {
				partnerName = advPNm
			}
			for _, l := range in.Lines {
				if l.AccountID <= 0 || l.ForeignAmount <= 0 {
					return fmt.Errorf("%w: setiap baris realisasi wajib memiliki account_id dan nominal > 0", domain.ErrInvalidInput)
				}
				foreignTotal = accRound2(foreignTotal + l.ForeignAmount)
				baseTotal = accRound2(baseTotal + accRound2(l.ForeignAmount*rate))
			}
		}

		vNo, err := finGenerateVoucherNoTx(ctx, tx, entID, vType, vDate)
		if err != nil {
			return err
		}

		if err := tx.QueryRow(ctx, `
INSERT INTO public.t_fin_cash_voucher (
voucher_no, tenant_id, entity_id, outlet_id, voucher_type, voucher_date,
cash_account_id, target_cash_account_id, advance_voucher_id,
currency_code, exchange_rate, foreign_total_amount, base_total_amount, admin_fee_amount,
partner_type, partner_id, partner_name, reference_no, attachment_url, description,
status, created_by
)
VALUES (
$1, $2, $3, $4, $5, $6::date,
$7, $8, $9,
$10, $11, $12, $13, $14,
NULLIF($15, ''), NULLIF($16, ''), NULLIF($17, ''), NULLIF($18, ''), NULLIF($19, ''), $20,
'DRAFT', $21
)
RETURNING voucher_id
`, vNo, tID, entID, in.OutletID, vType, vDate,
			in.CashAccountID, in.TargetCashAccountID, in.AdvanceVoucherID,
			cc, rate, foreignTotal, baseTotal, adminFee,
			partnerType, partnerID, partnerName, strings.TrimSpace(in.ReferenceNo), strings.TrimSpace(in.AttachmentURL), desc,
			actor,
		).Scan(&voucherID); err != nil {
			return fmt.Errorf("insert cash voucher: %w", err)
		}

		for idx, l := range in.Lines {
			lineBase := accRound2(l.ForeignAmount * rate)
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_fin_cash_voucher_line (
voucher_id, line_no, account_id, foreign_amount, base_amount,
outlet_id, event_code, cost_center, partner_type, partner_id, memo
)
VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, ''), NULLIF($8, ''), NULLIF($9, ''), NULLIF($10, ''), NULLIF($11, ''))
`, voucherID, idx+1, l.AccountID, accRound2(l.ForeignAmount), lineBase,
				l.OutletID, strings.TrimSpace(l.EventCode), strings.TrimSpace(l.CostCenter),
				strings.ToUpper(strings.TrimSpace(l.PartnerType)), strings.TrimSpace(l.PartnerID), strings.TrimSpace(l.Memo),
			); err != nil {
				return fmt.Errorf("insert cash voucher line: %w", err)
			}
		}

		if in.PostImmediate {
			if err := postCashVoucherTx(ctx, tx, voucherID, actor); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetCashVoucherByID(ctx, tenantID, voucherID)
}

func (r *AccountingRepository) PostCashVoucher(ctx context.Context, tenantID *int64, voucherID int64, actor string) (*domain.FinCashVoucher, error) {
	if err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		return postCashVoucherTx(ctx, tx, voucherID, actor)
	}); err != nil {
		return nil, err
	}
	return r.GetCashVoucherByID(ctx, tenantID, voucherID)
}

func postCashVoucherTx(ctx context.Context, tx pgx.Tx, voucherID int64, actor string) error {
	var tID, entID, cashAccID int64
	var targetCashAccID, advVoucherID *int64
	var outletID *int64
	var vNo, vType, vDate, cc, desc, status string
	var pType, pID, pName string
	var rate, baseTotal, adminFee float64

	if err := tx.QueryRow(ctx, `
SELECT tenant_id, entity_id, outlet_id, voucher_no, voucher_type, TO_CHAR(voucher_date, 'YYYY-MM-DD'),
       cash_account_id, target_cash_account_id, advance_voucher_id,
       currency_code, exchange_rate::float8, base_total_amount::float8, admin_fee_amount::float8,
       COALESCE(partner_type, ''), COALESCE(partner_id, ''), COALESCE(partner_name, ''),
       description, status
FROM public.t_fin_cash_voucher
WHERE voucher_id = $1
FOR UPDATE
`, voucherID).Scan(
		&tID, &entID, &outletID, &vNo, &vType, &vDate,
		&cashAccID, &targetCashAccID, &advVoucherID,
		&cc, &rate, &baseTotal, &adminFee,
		&pType, &pID, &pName,
		&desc, &status,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if status != "DRAFT" {
		return fmt.Errorf("%w: hanya voucher berstatus DRAFT yang dapat diposting (status saat ini: %s)", domain.ErrInvalidInput, status)
	}

	type vLine struct {
		accID       int64
		baseAmt     float64
		outletID    *int64
		eventCode   string
		costCenter  string
		partnerType string
		partnerID   string
		memo        string
	}
	var vLines []vLine
	lRows, err := tx.Query(ctx, `
SELECT account_id, base_amount::float8, outlet_id, COALESCE(event_code, ''), COALESCE(cost_center, ''),
       COALESCE(partner_type, ''), COALESCE(partner_id, ''), COALESCE(memo, '')
FROM public.t_fin_cash_voucher_line
WHERE voucher_id = $1
ORDER BY line_no ASC
`, voucherID)
	if err != nil {
		return err
	}
	for lRows.Next() {
		var vl vLine
		if err := lRows.Scan(&vl.accID, &vl.baseAmt, &vl.outletID, &vl.eventCode, &vl.costCenter, &vl.partnerType, &vl.partnerID, &vl.memo); err != nil {
			lRows.Close()
			return err
		}
		vLines = append(vLines, vl)
	}
	lRows.Close()

	jLines := make([]domain.AccJournalLineInput, 0, len(vLines)+4)
	var advAccID int64
	var advOrigDocNo string

	switch vType {
	case "CASH_IN":
		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: cashAccID, Debit: accRound2(baseTotal), OutletID: outletID,
			PartnerType: pType, PartnerID: pID, CashflowCategory: "OPERATING",
			Memo: fmt.Sprintf("Masuk Kas/Bank %s — %s", vNo, desc),
		})
		for _, vl := range vLines {
			m := vl.memo
			if m == "" {
				m = desc
			}
			pt, pid := vl.partnerType, vl.partnerID
			if pt == "" {
				pt, pid = pType, pID
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: vl.accID, Credit: accRound2(vl.baseAmt), OutletID: vl.outletID,
				EventCode: vl.eventCode, CostCenter: vl.costCenter, PartnerType: pt, PartnerID: pid,
				Memo: m,
			})
		}

	case "CASH_OUT":
		for _, vl := range vLines {
			m := vl.memo
			if m == "" {
				m = desc
			}
			pt, pid := vl.partnerType, vl.partnerID
			if pt == "" {
				pt, pid = pType, pID
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: vl.accID, Debit: accRound2(vl.baseAmt), OutletID: vl.outletID,
				EventCode: vl.eventCode, CostCenter: vl.costCenter, PartnerType: pt, PartnerID: pid,
				Memo: m,
			})
		}
		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: cashAccID, Credit: accRound2(baseTotal), OutletID: outletID,
			PartnerType: pType, PartnerID: pID, CashflowCategory: "OPERATING",
			Memo: fmt.Sprintf("Keluar Kas/Bank %s — %s", vNo, desc),
		})

	case "BANK_TRANSFER":
		if targetCashAccID == nil || *targetCashAccID <= 0 {
			return fmt.Errorf("%w: target_cash_account_id kosong", domain.ErrInvalidInput)
		}
		jLines = append(jLines,
			domain.AccJournalLineInput{
				AccountID: *targetCashAccID, Debit: accRound2(baseTotal), OutletID: outletID,
				CashflowCategory: "TRANSFER", Memo: fmt.Sprintf("Transfer Masuk %s — %s", vNo, desc),
			},
			domain.AccJournalLineInput{
				AccountID: cashAccID, Credit: accRound2(baseTotal), OutletID: outletID,
				CashflowCategory: "TRANSFER", Memo: fmt.Sprintf("Transfer Keluar %s — %s", vNo, desc),
			},
		)
		if adminFee > 0 {
			feeBase := accRound2(adminFee * rate)
			feeAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "BANK_ADMIN_FEE", "SHIFT_PETTY_EXPENSE", "")
			if err != nil {
				return err
			}
			jLines = append(jLines,
				domain.AccJournalLineInput{
					AccountID: feeAcc, Debit: feeBase, OutletID: outletID,
					Memo: "Biaya Admin Transfer " + vNo,
				},
				domain.AccJournalLineInput{
					AccountID: cashAccID, Credit: feeBase, OutletID: outletID,
					CashflowCategory: "OPERATING", Memo: "Potongan Biaya Admin Transfer " + vNo,
				},
			)
		}

	case "CASH_ADVANCE":
		accID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_ADVANCE_ASSET", "")
		if err != nil {
			return err
		}
		advAccID = accID
		jLines = append(jLines,
			domain.AccJournalLineInput{
				AccountID: advAccID, Debit: accRound2(baseTotal), OutletID: outletID,
				PartnerType: pType, PartnerID: pID, Memo: fmt.Sprintf("Kasbon %s (%s) — %s", vNo, pName, desc),
			},
			domain.AccJournalLineInput{
				AccountID: cashAccID, Credit: accRound2(baseTotal), OutletID: outletID,
				PartnerType: pType, PartnerID: pID, CashflowCategory: "OPERATING",
				Memo: fmt.Sprintf("Pencairan Kasbon %s (%s)", vNo, pName),
			},
		)

	case "ADVANCE_SETTLEMENT":
		if advVoucherID == nil || *advVoucherID <= 0 {
			return fmt.Errorf("%w: advance_voucher_id wajib diisi", domain.ErrInvalidInput)
		}
		var advBase float64
		if err := tx.QueryRow(ctx, `
SELECT voucher_no, base_total_amount::float8
FROM public.t_fin_cash_voucher
WHERE voucher_id = $1 AND entity_id = $2 AND status = 'POSTED'
`, *advVoucherID, entID).Scan(&advOrigDocNo, &advBase); err != nil {
			return fmt.Errorf("%w: kasbon asal tidak ditemukan / belum POSTED", domain.ErrInvalidInput)
		}
		accID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_ADVANCE_ASSET", "")
		if err != nil {
			return err
		}
		advAccID = accID
		var realizedBase float64
		for _, vl := range vLines {
			realizedBase = accRound2(realizedBase + vl.baseAmt)
			m := vl.memo
			if m == "" {
				m = fmt.Sprintf("Realisasi Kasbon %s — %s", advOrigDocNo, desc)
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: vl.accID, Debit: accRound2(vl.baseAmt), OutletID: vl.outletID,
				EventCode: vl.eventCode, CostCenter: vl.costCenter, PartnerType: pType, PartnerID: pID,
				Memo: m,
			})
		}
		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: advAccID, Credit: accRound2(advBase), OutletID: outletID,
			PartnerType: pType, PartnerID: pID, Memo: fmt.Sprintf("Penutupan Kasbon %s oleh %s", advOrigDocNo, vNo),
		})
		diff := accRound2(advBase - realizedBase)
		if diff > 0.005 {
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: cashAccID, Debit: diff, OutletID: outletID,
				PartnerType: pType, PartnerID: pID, CashflowCategory: "OPERATING",
				Memo: fmt.Sprintf("Pengembalian Sisa Kasbon %s (%s)", advOrigDocNo, vNo),
			})
		} else if diff < -0.005 {
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: cashAccID, Credit: accRound2(-diff), OutletID: outletID,
				PartnerType: pType, PartnerID: pID, CashflowCategory: "OPERATING",
				Memo: fmt.Sprintf("Reimbursement Kelebihan Kasbon %s (%s)", advOrigDocNo, vNo),
			})
		}
	}

	jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
		TenantID:       tID,
		EntityID:       entID,
		JournalDate:    vDate,
		JournalType:    finJournalTypeForVoucher(vType),
		SourceModule:   "FIN_CASHBOOK",
		SourceDocID:    strconv.FormatInt(voucherID, 10),
		SourceDocNo:    vNo,
		Description:    fmt.Sprintf("[%s] %s — %s", vNo, vType, desc),
		IdempotencyKey: "FIN_VOUCHER:" + vNo,
		Actor:          actor,
		PostImmediate:  true,
		Lines:          jLines,
	})
	if err != nil {
		return err
	}

	if rate <= 0 {
		rate = 1
	}
	_, _ = tx.Exec(ctx, `UPDATE public.t_acc_journal_entry SET currency_code = $2, exchange_rate = $3 WHERE journal_id = $1`, jID, cc, rate)
	_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_journal_line
SET currency_code = $2, exchange_rate = $3,
    foreign_debit = ROUND(debit / $3, 2),
    foreign_credit = ROUND(credit / $3, 2)
WHERE journal_id = $1
`, jID, cc, rate)

	if vType == "CASH_ADVANCE" && advAccID > 0 {
		dueStr := accDueDateFromDays(vDate, 14)
		if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, "CASH_ADVANCE", advAccID,
			pType, pID, pName, "FIN_CASHBOOK", vNo, jID, vDate, dueStr, accRound2(baseTotal)); err != nil {
			return err
		}
		_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET currency_code = $2, exchange_rate = $3, foreign_original_amount = ROUND(original_amount / $3, 2)
WHERE entity_id = $1 AND source_module = 'FIN_CASHBOOK' AND source_doc_no = $4
`, entID, cc, rate, vNo)
	}
	if vType == "ADVANCE_SETTLEMENT" && advOrigDocNo != "" {
		_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET settled_amount = original_amount,
    foreign_settled_amount = foreign_original_amount,
    status = 'SETTLED',
    last_settled_at = NOW()
WHERE entity_id = $1 AND item_category = 'CASH_ADVANCE' AND source_doc_no = $2
`, entID, advOrigDocNo)
	}

	_, err = tx.Exec(ctx, `
UPDATE public.t_fin_cash_voucher
SET status = 'POSTED', journal_id = $2, posted_by = $3, posted_at = NOW(), updated_at = NOW()
WHERE voucher_id = $1
`, voucherID, jID, actor)
	return err
}

func (r *AccountingRepository) VoidCashVoucher(
	ctx context.Context,
	tenantID *int64,
	voucherID int64,
	in domain.FinCashVoucherVoidInput,
	actor string,
) (*domain.FinCashVoucher, error) {
	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		return nil, fmt.Errorf("%w: alasan pembatalan (reason) wajib diisi", domain.ErrInvalidInput)
	}

	cur, err := r.GetCashVoucherByID(ctx, tenantID, voucherID)
	if err != nil {
		return nil, err
	}
	if cur.Status == "VOIDED" {
		return nil, fmt.Errorf("%w: voucher sudah dibatalkan sebelumnya", domain.ErrInvalidInput)
	}

	var revJournalID *int64
	if cur.Status == "POSTED" && cur.JournalID != nil && *cur.JournalID > 0 {
		rev, err := r.ReverseJournal(ctx, tenantID, *cur.JournalID, domain.AccJournalReverseInput{
			Reason: fmt.Sprintf("Void Voucher %s: %s", cur.VoucherNo, reason),
		}, actor)
		if err != nil {
			return nil, fmt.Errorf("reversal jurnal voucher %s gagal: %w", cur.VoucherNo, err)
		}
		if rev != nil && rev.ReversedByJournalID != nil {
			revJournalID = rev.ReversedByJournalID
		} else if rev != nil {
			id := rev.JournalID
			revJournalID = &id
		}
	}

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if cur.VoucherType == "CASH_ADVANCE" {
			_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET status = 'VOID'
WHERE entity_id = $1 AND item_category = 'CASH_ADVANCE' AND source_doc_no = $2
`, cur.EntityID, cur.VoucherNo)
		} else if cur.VoucherType == "ADVANCE_SETTLEMENT" && cur.AdvanceVoucherNo != nil && *cur.AdvanceVoucherNo != "" {
			_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET settled_amount = 0, foreign_settled_amount = 0, status = 'OPEN', last_settled_at = NULL
WHERE entity_id = $1 AND item_category = 'CASH_ADVANCE' AND source_doc_no = $2
`, cur.EntityID, *cur.AdvanceVoucherNo)
		}
		_, err := tx.Exec(ctx, `
UPDATE public.t_fin_cash_voucher
SET status = 'VOIDED',
    reversal_journal_id = COALESCE($2, reversal_journal_id),
    void_reason = $3,
    voided_by = $4,
    voided_at = NOW(),
    updated_at = NOW()
WHERE voucher_id = $1
`, voucherID, revJournalID, reason, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetCashVoucherByID(ctx, tenantID, voucherID)
}
