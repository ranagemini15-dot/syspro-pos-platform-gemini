package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

func (r *FinanceControllingRepository) ListInterCompanyTxs(ctx context.Context, status string) ([]domain.InterCompanyTx, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "ic.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, "ic.settlement_status = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT ic.interco_id, ic.tenant_id, ic.seller_entity_id, COALESCE(se.entity_name,''),
		       ic.buyer_entity_id, COALESCE(be.entity_name,''), ic.transfer_id,
		       ic.seller_invoice_no, COALESCE(ic.buyer_bill_no,''), TO_CHAR(ic.tx_date,'YYYY-MM-DD'),
		       ic.currency_code, ic.subtotal_amount::float8, ic.tax_amount::float8,
		       ic.total_amount::float8, ic.paid_amount::float8, ic.settlement_status,
		       ic.settled_at, COALESCE(ic.eliminated_in_consolidation, TRUE),
		       COALESCE(ic.notes,''), COALESCE(ic.created_by,''), ic.created_at
		FROM public.t_erp_intercompany_tx ic
		LEFT JOIN public.t_org_entity se ON se.entity_id = ic.seller_entity_id
		LEFT JOIN public.t_org_entity be ON be.entity_id = ic.buyer_entity_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY ic.tx_date DESC, ic.interco_id DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.InterCompanyTx{}
	for rows.Next() {
		var x domain.InterCompanyTx
		if err := rows.Scan(
			&x.IntercoID, &x.TenantID, &x.SellerEntityID, &x.SellerEntityName,
			&x.BuyerEntityID, &x.BuyerEntityName, &x.TransferID,
			&x.SellerInvoiceNo, &x.BuyerBillNo, &x.TxDate,
			&x.CurrencyCode, &x.SubtotalAmount, &x.TaxAmount,
			&x.TotalAmount, &x.PaidAmount, &x.SettlementStatus,
			&x.SettledAt, &x.Eliminated, &x.Notes, &x.CreatedBy, &x.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *FinanceControllingRepository) CreateInterCompanyTx(ctx context.Context, in domain.InterCompanyCreateInput, actor string) (*domain.InterCompanyTx, error) {
	var tenantID int64 = 1
	if t := domain.EffectiveTenantWriteID(ctx); t != nil && *t > 0 {
		tenantID = *t
	}
	var out domain.InterCompanyTx
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		sellerInvNo, err := nextERPDocNo(ctx, tx, tenantID, "IC_INV", "IC")
		if err != nil {
			return err
		}
		buyerBillNo := "ICB-" + strings.TrimPrefix(sellerInvNo, "IC-")
		total := round2O2C(in.SubtotalAmount + in.TaxAmount)
		err = tx.QueryRow(ctx, `
			INSERT INTO public.t_erp_intercompany_tx (
				tenant_id, seller_entity_id, buyer_entity_id, seller_invoice_no, buyer_bill_no,
				tx_date, currency_code, subtotal_amount, tax_amount, total_amount, paid_amount,
				settlement_status, eliminated_in_consolidation, notes, created_by
			)
			VALUES ($1,$2,$3,$4,$5,$6::date,'IDR',$7,$8,$9,0,'OPEN',TRUE,NULLIF($10,''),$11)
			RETURNING interco_id, tenant_id, seller_entity_id, buyer_entity_id, seller_invoice_no,
			          COALESCE(buyer_bill_no,''), TO_CHAR(tx_date,'YYYY-MM-DD'), currency_code,
			          subtotal_amount::float8, tax_amount::float8, total_amount::float8, paid_amount::float8,
			          settlement_status, eliminated_in_consolidation, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
			tenantID, in.SellerEntityID, in.BuyerEntityID, sellerInvNo, buyerBillNo,
			in.TxDate, in.SubtotalAmount, in.TaxAmount, total, strings.TrimSpace(in.Notes), actor,
		).Scan(
			&out.IntercoID, &out.TenantID, &out.SellerEntityID, &out.BuyerEntityID, &out.SellerInvoiceNo,
			&out.BuyerBillNo, &out.TxDate, &out.CurrencyCode,
			&out.SubtotalAmount, &out.TaxAmount, &out.TotalAmount, &out.PaidAmount,
			&out.SettlementStatus, &out.Eliminated, &out.Notes, &out.CreatedBy, &out.CreatedAt,
		)
		if err != nil {
			return err
		}

		// Mirror document link & GL outbox entry
		sEnt := in.SellerEntityID
		upsertDocLinkTx(ctx, tx, tenantID, &sEnt, "IC_INV", strconv.FormatInt(out.IntercoID, 10), sellerInvNo, "IC_BILL", strconv.FormatInt(out.IntercoID, 10), buyerBillNo, "MIRRORS", total, actor)
		payload, _ := json.Marshal(map[string]any{
			"seller_entity_id":  in.SellerEntityID,
			"buyer_entity_id":   in.BuyerEntityID,
			"seller_invoice_no": sellerInvNo,
			"buyer_bill_no":     buyerBillNo,
			"subtotal":          in.SubtotalAmount,
			"tax":               in.TaxAmount,
			"total":             total,
		})
		_, _ = tx.Exec(ctx, `
			INSERT INTO public.t_erp_journal_outbox (
				tenant_id, entity_id, source_module, source_doc_no, posting_date,
				currency_code, total_debit, total_credit, payload_json, status
			)
			VALUES ($1,$2,'INTERCO',$3,$4::date,'IDR',$5,$5,$6::jsonb,'PENDING')
			ON CONFLICT (tenant_id, source_module, source_doc_no) DO NOTHING`,
			tenantID, in.SellerEntityID, sellerInvNo, in.TxDate, total, string(payload),
		)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *FinanceControllingRepository) SettleInterCompanyTx(ctx context.Context, intercoID int64, paidAmount float64, actor string) (*domain.InterCompanyTx, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	var out domain.InterCompanyTx
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		where := "interco_id = $1"
		args := []any{intercoID}
		if tenantID != nil {
			args = append(args, *tenantID)
			where += " AND tenant_id = $2"
		}
		var total, curPaid float64
		var curStatus string
		if err := tx.QueryRow(ctx, `SELECT total_amount::float8, paid_amount::float8, settlement_status FROM public.t_erp_intercompany_tx WHERE `+where+` FOR UPDATE`, args...).Scan(&total, &curPaid, &curStatus); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if curStatus == "CANCELLED" || curStatus == "SETTLED" {
			return fmt.Errorf("%w: transaksi inter-company sudah berstatus %s", domain.ErrInvalidInput, curStatus)
		}
		newPaid := round2O2C(curPaid + paidAmount)
		newStatus := "PARTIAL"
		if newPaid >= total-0.01 {
			newPaid = total
			newStatus = "SETTLED"
		}
		return tx.QueryRow(ctx, `
			UPDATE public.t_erp_intercompany_tx
			SET paid_amount = $2,
			    settlement_status = $3,
			    settled_at = CASE WHEN $3 = 'SETTLED' THEN NOW() ELSE settled_at END,
			    updated_at = NOW()
			WHERE interco_id = $1
			RETURNING interco_id, tenant_id, seller_entity_id, buyer_entity_id, seller_invoice_no,
			          COALESCE(buyer_bill_no,''), TO_CHAR(tx_date,'YYYY-MM-DD'), currency_code,
			          subtotal_amount::float8, tax_amount::float8, total_amount::float8, paid_amount::float8,
			          settlement_status, settled_at, eliminated_in_consolidation, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
			intercoID, newPaid, newStatus,
		).Scan(
			&out.IntercoID, &out.TenantID, &out.SellerEntityID, &out.BuyerEntityID, &out.SellerInvoiceNo,
			&out.BuyerBillNo, &out.TxDate, &out.CurrencyCode,
			&out.SubtotalAmount, &out.TaxAmount, &out.TotalAmount, &out.PaidAmount,
			&out.SettlementStatus, &out.SettledAt, &out.Eliminated, &out.Notes, &out.CreatedBy, &out.CreatedAt,
		)
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *FinanceControllingRepository) GetConsolidationReport(ctx context.Context, year, month int) (*domain.ConsolidationReport, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	entWhere := "1=1"
	entArgs := []any{}
	if tenantID != nil {
		entArgs = append(entArgs, *tenantID)
		entWhere = "tenant_id = $1"
	}
	eRows, err := r.db.Query(ctx, `SELECT entity_id, entity_name FROM public.t_org_entity WHERE `+entWhere+` ORDER BY entity_id ASC`, entArgs...)
	if err != nil {
		return nil, err
	}
	type entRef struct {
		id   int64
		name string
	}
	var entities []entRef
	for eRows.Next() {
		var er entRef
		if err := eRows.Scan(&er.id, &er.name); err != nil {
			eRows.Close()
			return nil, err
		}
		entities = append(entities, er)
	}
	eRows.Close()

	rep := &domain.ConsolidationReport{
		FiscalYear:  year,
		PeriodMonth: month,
		Entities:    []domain.ConsolidationEntitySummary{},
	}

	for _, er := range entities {
		sum := domain.ConsolidationEntitySummary{EntityID: er.id, EntityName: er.name}
		rows, err := r.db.Query(ctx, `
			SELECT c.account_type,
			       COALESCE(SUM(jl.debit), 0)::float8,
			       COALESCE(SUM(jl.credit), 0)::float8
			FROM public.t_acc_journal_line jl
			JOIN public.t_acc_journal_entry je ON je.journal_id = jl.journal_id
			JOIN public.t_acc_coa c ON c.account_id = jl.account_id
			WHERE je.entity_id = $1 AND je.status = 'POSTED'
			  AND EXTRACT(YEAR FROM je.journal_date)::int = $2
			  AND ($3 = 0 OR EXTRACT(MONTH FROM je.journal_date)::int <= $3)
			GROUP BY c.account_type`, er.id, year, month)
		if err == nil {
			for rows.Next() {
				var aType string
				var d, c float64
				if err := rows.Scan(&aType, &d, &c); err == nil {
					switch aType {
					case "REVENUE", "OTHER_INCOME":
						sum.Revenue += round2O2C(c - d)
					case "COGS":
						sum.COGS += round2O2C(d - c)
					case "EXPENSE", "OTHER_EXPENSE":
						sum.Expense += round2O2C(d - c)
					case "ASSET":
						sum.Assets += round2O2C(d - c)
					case "LIABILITY":
						sum.Liabilities += round2O2C(c - d)
					case "EQUITY":
						sum.Equity += round2O2C(c - d)
					}
				}
			}
			rows.Close()
		}
		sum.NetProfit = round2O2C(sum.Revenue - sum.COGS - sum.Expense)
		rep.GrossRevenue += sum.Revenue
		rep.GrossCOGS += sum.COGS
		rep.GrossExpense += sum.Expense
		rep.GrossAssets += sum.Assets
		rep.GrossLiabilities += sum.Liabilities
		rep.GrossEquity += sum.Equity
		rep.Entities = append(rep.Entities, sum)
	}
	rep.GrossRevenue = round2O2C(rep.GrossRevenue)
	rep.GrossCOGS = round2O2C(rep.GrossCOGS)
	rep.GrossExpense = round2O2C(rep.GrossExpense)
	rep.GrossNetProfit = round2O2C(rep.GrossRevenue - rep.GrossCOGS - rep.GrossExpense)
	rep.GrossAssets = round2O2C(rep.GrossAssets)
	rep.GrossLiabilities = round2O2C(rep.GrossLiabilities)
	rep.GrossEquity = round2O2C(rep.GrossEquity)

	icWhere := "settlement_status <> 'CANCELLED' AND COALESCE(eliminated_in_consolidation, TRUE) = TRUE AND EXTRACT(YEAR FROM tx_date)::int = $1 AND ($2 = 0 OR EXTRACT(MONTH FROM tx_date)::int <= $2)"
	icArgs := []any{year, month}
	if tenantID != nil {
		icArgs = append(icArgs, *tenantID)
		icWhere += " AND tenant_id = $3"
	}
	_ = r.db.QueryRow(ctx, `
		SELECT COALESCE(SUM(subtotal_amount), 0)::float8,
		       COALESCE(SUM(GREATEST(0, total_amount - paid_amount)), 0)::float8
		FROM public.t_erp_intercompany_tx
		WHERE `+icWhere, icArgs...).Scan(&rep.ICRevenueElimination, &rep.ICOpenElimination)

	rep.NetRevenue = round2O2C(rep.GrossRevenue - rep.ICRevenueElimination)
	rep.NetCOGS = round2O2C(rep.GrossCOGS - rep.ICRevenueElimination)
	rep.NetExpense = rep.GrossExpense
	rep.NetProfit = round2O2C(rep.NetRevenue - rep.NetCOGS - rep.NetExpense)
	rep.NetAssets = round2O2C(rep.GrossAssets - rep.ICOpenElimination)
	rep.NetLiabilities = round2O2C(rep.GrossLiabilities - rep.ICOpenElimination)
	rep.NetEquity = rep.GrossEquity
	return rep, nil
}

func (r *FinanceControllingRepository) GetTaxCenterSummary(ctx context.Context, filter domain.TaxCenterFilter) (*domain.TaxCenterSummary, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	year := filter.Year
	if year < 2000 || year > 2100 {
		year = time.Now().Year()
	}
	out := &domain.TaxCenterSummary{
		Year:     year,
		Month:    filter.Month,
		EntityID: filter.EntityID,
		Lines:    []domain.TaxCenterLine{},
	}

	// 1. PPN Keluaran dari AR Invoice (posted/partial/paid)
	arWhere := []string{"i.status IN ('POSTED','PARTIAL','PAID')", "i.tax_base > 0", "EXTRACT(YEAR FROM i.invoice_date)::int = $1"}
	arArgs := []any{year}
	if filter.Month > 0 {
		arArgs = append(arArgs, filter.Month)
		arWhere = append(arWhere, "EXTRACT(MONTH FROM i.invoice_date)::int = $"+strconv.Itoa(len(arArgs)))
	}
	if tenantID != nil {
		arArgs = append(arArgs, *tenantID)
		arWhere = append(arWhere, "i.tenant_id = $"+strconv.Itoa(len(arArgs)))
	}
	if filter.EntityID != nil && *filter.EntityID > 0 {
		arArgs = append(arArgs, *filter.EntityID)
		arWhere = append(arWhere, "i.entity_id = $"+strconv.Itoa(len(arArgs)))
	}
	arRows, err := r.db.Query(ctx, `
		SELECT i.invoice_no, TO_CHAR(i.invoice_date,'YYYY-MM-DD'), i.customer_name,
		       i.tax_code, i.tax_rate::float8, i.subtotal_base::float8, i.tax_base::float8,
		       i.entity_id, COALESCE(e.entity_name,'')
		FROM public.t_fin_ar_invoice i
		LEFT JOIN public.t_org_entity e ON e.entity_id = i.entity_id
		WHERE `+strings.Join(arWhere, " AND ")+`
		ORDER BY i.invoice_date ASC, i.invoice_no ASC`, arArgs...)
	if err == nil {
		for arRows.Next() {
			var ln domain.TaxCenterLine
			ln.TaxType = "PPN_OUT"
			ln.DocModule = "AR_INVOICE"
			if err := arRows.Scan(&ln.DocNo, &ln.DocDate, &ln.Partner, &ln.TaxCode, &ln.TaxRate, &ln.DPPBase, &ln.TaxAmount, &ln.EntityID, &ln.EntityName); err == nil {
				out.PPNOutTotal += ln.TaxAmount
				out.Lines = append(out.Lines, ln)
			}
		}
		arRows.Close()
	}

	// 2. PPN Masukan & PPh 21/23/4(2) dari AP Bill
	apWhere := []string{"b.status IN ('POSTED','PARTIAL','PAID')", "(b.tax_base > 0 OR b.wht_base > 0)", "EXTRACT(YEAR FROM b.bill_date)::int = $1"}
	apArgs := []any{year}
	if filter.Month > 0 {
		apArgs = append(apArgs, filter.Month)
		apWhere = append(apWhere, "EXTRACT(MONTH FROM b.bill_date)::int = $"+strconv.Itoa(len(apArgs)))
	}
	if tenantID != nil {
		apArgs = append(apArgs, *tenantID)
		apWhere = append(apWhere, "b.tenant_id = $"+strconv.Itoa(len(apArgs)))
	}
	if filter.EntityID != nil && *filter.EntityID > 0 {
		apArgs = append(apArgs, *filter.EntityID)
		apWhere = append(apWhere, "b.entity_id = $"+strconv.Itoa(len(apArgs)))
	}
	apRows, err := r.db.Query(ctx, `
		SELECT b.bill_no, TO_CHAR(b.bill_date,'YYYY-MM-DD'), b.vendor_name,
		       b.tax_code, b.tax_rate::float8, b.subtotal_base::float8, b.tax_base::float8,
		       b.wht_code, b.wht_rate::float8, b.wht_base::float8,
		       b.entity_id, COALESCE(e.entity_name,'')
		FROM public.t_fin_ap_bill b
		LEFT JOIN public.t_org_entity e ON e.entity_id = b.entity_id
		WHERE `+strings.Join(apWhere, " AND ")+`
		ORDER BY b.bill_date ASC, b.bill_no ASC`, apArgs...)
	if err == nil {
		for apRows.Next() {
			var docNo, docDate, partner, taxCode, whtCode, entName string
			var taxRate, dpp, taxAmt, whtRate, whtAmt float64
			var entID int64
			if err := apRows.Scan(&docNo, &docDate, &partner, &taxCode, &taxRate, &dpp, &taxAmt, &whtCode, &whtRate, &whtAmt, &entID, &entName); err == nil {
				if taxAmt > 0 {
					out.PPNInTotal += taxAmt
					out.Lines = append(out.Lines, domain.TaxCenterLine{
						TaxType: "PPN_IN", DocModule: "AP_BILL", DocNo: docNo, DocDate: docDate,
						Partner: partner, TaxCode: taxCode, TaxRate: taxRate, DPPBase: dpp, TaxAmount: taxAmt,
						EntityID: entID, EntityName: entName,
					})
				}
				if whtAmt > 0 {
					switch whtCode {
					case "PPH21":
						out.PPh21Total += whtAmt
					case "PPH23":
						out.PPh23Total += whtAmt
					case "PPH4_2":
						out.PPh42Total += whtAmt
					}
					out.Lines = append(out.Lines, domain.TaxCenterLine{
						TaxType: whtCode, DocModule: "AP_BILL", DocNo: docNo, DocDate: docDate,
						Partner: partner, TaxCode: whtCode, TaxRate: whtRate, DPPBase: dpp, TaxAmount: whtAmt,
						EntityID: entID, EntityName: entName,
					})
				}
			}
		}
		apRows.Close()
	}

	// 3. Ringkasan Omzet POS Ritel (sebagai referensi e-Faktur digunggung)
	posWhere := []string{"UPPER(COALESCE(status, 'N')) = 'N'", "EXTRACT(YEAR FROM COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date))::int = $1"}
	posArgs := []any{year}
	if filter.Month > 0 {
		posArgs = append(posArgs, filter.Month)
		posWhere = append(posWhere, "EXTRACT(MONTH FROM COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date))::int = $"+strconv.Itoa(len(posArgs)))
	}
	if tenantID != nil {
		posArgs = append(posArgs, *tenantID)
		posWhere = append(posWhere, "(tenant_id IS NULL OR tenant_id = $"+strconv.Itoa(len(posArgs))+")")
	}
	if filter.EntityID != nil && *filter.EntityID > 0 {
		posArgs = append(posArgs, *filter.EntityID)
		posWhere = append(posWhere, "entity_id = $"+strconv.Itoa(len(posArgs)))
	}
	_ = r.db.QueryRow(ctx, `SELECT COUNT(*)::int, COALESCE(SUM(grand_total),0)::float8 FROM public.t_penjualan_master WHERE `+strings.Join(posWhere, " AND "), posArgs...).Scan(&out.POSSalesDPPCount, &out.POSSalesGross)

	out.PPNOutTotal = round2O2C(out.PPNOutTotal)
	out.PPNInTotal = round2O2C(out.PPNInTotal)
	out.PPNNetPayable = service.ComputeTaxNetPPN(out.PPNOutTotal, out.PPNInTotal)
	out.PPh21Total = round2O2C(out.PPh21Total)
	out.PPh23Total = round2O2C(out.PPh23Total)
	out.PPh42Total = round2O2C(out.PPh42Total)
	out.TotalPPh = round2O2C(out.PPh21Total + out.PPh23Total + out.PPh42Total)
	return out, nil
}
