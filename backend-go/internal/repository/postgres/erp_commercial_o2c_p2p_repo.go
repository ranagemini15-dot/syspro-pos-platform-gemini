package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPCommercialRepository struct {
	db *pgxpool.Pool
}

func NewERPCommercialRepository(db *pgxpool.Pool) *ERPCommercialRepository {
	return &ERPCommercialRepository{db: db}
}

func (r *ERPCommercialRepository) defaultEntity(ctx context.Context, tenantID int64, req int64) int64 {
	if req > 0 {
		return req
	}
	var eID int64
	_ = r.db.QueryRow(ctx, `SELECT entity_id FROM public.t_org_entity WHERE tenant_id = $1 ORDER BY entity_id ASC LIMIT 1`, tenantID).Scan(&eID)
	if eID > 0 {
		return eID
	}
	return 1
}

// --- SO & PO Schedules ---

func (r *ERPCommercialRepository) ListSOSchedules(ctx context.Context, soID *int64) ([]domain.SalesOrderSchedule, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("sc.tenant_id = $%d", len(args)))
	}
	if soID != nil && *soID > 0 {
		args = append(args, *soID)
		where = append(where, fmt.Sprintf("sc.so_id = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT sc.schedule_id, sc.so_id, COALESCE(so.so_no, ''), sc.term_seq, sc.term_type,
		       TO_CHAR(sc.due_date, 'YYYY-MM-DD'), sc.amount::float8, sc.paid_amount::float8, sc.status,
		       COALESCE(sc.notes, ''), sc.created_at
		FROM public.t_sls_order_schedule sc
		LEFT JOIN public.t_sls_order so ON so.so_id = sc.so_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY sc.due_date ASC, sc.term_seq ASC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.SalesOrderSchedule, 0)
	for rows.Next() {
		var d domain.SalesOrderSchedule
		if err := rows.Scan(&d.ScheduleID, &d.SOID, &d.SONo, &d.TermSeq, &d.TermType, &d.DueDate, &d.Amount, &d.PaidAmount, &d.Status, &d.Notes, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialRepository) CreateSOSchedule(ctx context.Context, in domain.SalesOrderScheduleInput, _ string) (*domain.SalesOrderSchedule, error) {
	tID := dnaTenantWriteID(ctx)
	seq := in.TermSeq
	if seq <= 0 {
		seq = 1
	}
	var d domain.SalesOrderSchedule
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_sls_order_schedule (tenant_id, so_id, term_seq, term_type, due_date, amount, status, notes)
		VALUES ($1,$2,$3,$4,$5::date,$6,'OPEN',NULLIF($7,''))
		RETURNING schedule_id, so_id, term_seq, term_type, TO_CHAR(due_date, 'YYYY-MM-DD'), amount::float8, paid_amount::float8, status, COALESCE(notes,''), created_at`,
		tID, in.SOID, seq, in.TermType, in.DueDate, in.Amount, in.Notes,
	).Scan(&d.ScheduleID, &d.SOID, &d.TermSeq, &d.TermType, &d.DueDate, &d.Amount, &d.PaidAmount, &d.Status, &d.Notes, &d.CreatedAt)
	return &d, err
}

func (r *ERPCommercialRepository) ListPOSchedules(ctx context.Context, poID *int64) ([]domain.PurchaseOrderSchedule, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("sc.tenant_id = $%d", len(args)))
	}
	if poID != nil && *poID > 0 {
		args = append(args, *poID)
		where = append(where, fmt.Sprintf("sc.po_id = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT sc.schedule_id, sc.po_id, COALESCE(po.po_no, ''), sc.schedule_kind, sc.term_seq,
		       TO_CHAR(sc.due_date, 'YYYY-MM-DD'), sc.amount::float8, sc.qty_expected::float8, sc.status,
		       COALESCE(sc.notes, ''), sc.created_at
		FROM public.t_pur_order_schedule sc
		LEFT JOIN public.t_scm_purchase_order po ON po.po_id = sc.po_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY sc.due_date ASC, sc.term_seq ASC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.PurchaseOrderSchedule, 0)
	for rows.Next() {
		var d domain.PurchaseOrderSchedule
		if err := rows.Scan(&d.ScheduleID, &d.POID, &d.PONo, &d.ScheduleKind, &d.TermSeq, &d.DueDate, &d.Amount, &d.QtyExpected, &d.Status, &d.Notes, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialRepository) CreatePOSchedule(ctx context.Context, in domain.PurchaseOrderScheduleInput, _ string) (*domain.PurchaseOrderSchedule, error) {
	tID := dnaTenantWriteID(ctx)
	seq := in.TermSeq
	if seq <= 0 {
		seq = 1
	}
	var d domain.PurchaseOrderSchedule
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_pur_order_schedule (tenant_id, po_id, schedule_kind, term_seq, due_date, amount, qty_expected, status, notes)
		VALUES ($1,$2,$3,$4,$5::date,$6,$7,'OPEN',NULLIF($8,''))
		RETURNING schedule_id, po_id, schedule_kind, term_seq, TO_CHAR(due_date, 'YYYY-MM-DD'), amount::float8, qty_expected::float8, status, COALESCE(notes,''), created_at`,
		tID, in.POID, in.ScheduleKind, seq, in.DueDate, in.Amount, in.QtyExpected, in.Notes,
	).Scan(&d.ScheduleID, &d.POID, &d.ScheduleKind, &d.TermSeq, &d.DueDate, &d.Amount, &d.QtyExpected, &d.Status, &d.Notes, &d.CreatedAt)
	return &d, err
}

// --- Multi-DO -> 1 AR Invoice Consolidation ---

func (r *ERPCommercialRepository) ListUnbilledDOs(ctx context.Context) ([]domain.UnbilledDOCandidate, error) {
	where := []string{"d.status IN ('SHIPPED','DELIVERED')", "d.ar_invoice_id IS NULL"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("d.tenant_id = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT d.do_id, d.do_no, d.so_id, COALESCE(d.so_no, ''), TO_CHAR(d.do_date, 'YYYY-MM-DD'),
		       d.kode_customer, d.customer_name, d.total_qty::float8,
		       COALESCE((
		           SELECT SUM(di.qty_delivered * COALESCE(NULLIF(si.unit_price, 0), p.harga, 0) * (1 - COALESCE(si.discount_pct, 0)/100.0))
		           FROM public.t_wms_delivery_order_item di
		           LEFT JOIN public.t_sls_order_item si ON si.so_id = d.so_id AND UPPER(BTRIM(si.kode_produk)) = UPPER(BTRIM(di.kode_produk))
		           LEFT JOIN public.t_produk p ON UPPER(BTRIM(p.kode_produk)) = UPPER(BTRIM(di.kode_produk))
		           WHERE di.do_id = d.do_id
		       ), 0)::float8 AS est_amount,
		       d.status
		FROM public.t_wms_delivery_order d
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY d.do_date DESC, d.do_id DESC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.UnbilledDOCandidate, 0)
	for rows.Next() {
		var c domain.UnbilledDOCandidate
		if err := rows.Scan(&c.DOID, &c.DONo, &c.SOID, &c.SONo, &c.DODate, &c.KodeCustomer, &c.CustomerName, &c.TotalQty, &c.EstAmount, &c.Status); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *ERPCommercialRepository) ConsolidateDOsToARInvoice(ctx context.Context, in domain.ConsolidateDOsToARInput, actor string) (*domain.ConsolidatedARResult, error) {
	tID := dnaTenantWriteID(ctx)
	var res domain.ConsolidatedARResult
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		type doRow struct {
			id, entID          int64
			no, custCode, name string
			estAmount          float64
		}
		rows, err := tx.Query(ctx, `
			SELECT d.do_id, d.entity_id, d.do_no, d.kode_customer, d.customer_name,
			       COALESCE((
			           SELECT SUM(di.qty_delivered * COALESCE(NULLIF(si.unit_price, 0), p.harga, 0) * (1 - COALESCE(si.discount_pct, 0)/100.0))
			           FROM public.t_wms_delivery_order_item di
			           LEFT JOIN public.t_sls_order_item si ON si.so_id = d.so_id AND UPPER(BTRIM(si.kode_produk)) = UPPER(BTRIM(di.kode_produk))
			           LEFT JOIN public.t_produk p ON UPPER(BTRIM(p.kode_produk)) = UPPER(BTRIM(di.kode_produk))
			           WHERE di.do_id = d.do_id
			       ), 0)::float8
			FROM public.t_wms_delivery_order d
			WHERE d.do_id = ANY($1) AND d.tenant_id = $2 AND d.ar_invoice_id IS NULL
			FOR UPDATE OF d`, in.DOIDs, tID)
		if err != nil {
			return err
		}
		dos := make([]doRow, 0)
		for rows.Next() {
			var dr doRow
			if err := rows.Scan(&dr.id, &dr.entID, &dr.no, &dr.custCode, &dr.name, &dr.estAmount); err != nil {
				rows.Close()
				return err
			}
			dos = append(dos, dr)
		}
		rows.Close()
		if len(dos) == 0 {
			return fmt.Errorf("%w: tidak ada DO belum tertagih yang ditemukan", domain.ErrNotFound)
		}
		custCode, custName, entID := dos[0].custCode, dos[0].name, dos[0].entID
		subtotal := 0.0
		doNos := make([]string, 0, len(dos))
		for _, d := range dos {
			if !strings.EqualFold(d.custCode, custCode) {
				return fmt.Errorf("%w: semua DO harus milik pelanggan yang sama", domain.ErrInvalidInput)
			}
			subtotal += d.estAmount
			doNos = append(doNos, d.no)
		}
		subtotal = math.Round(subtotal*100) / 100
		taxRate := in.TaxRate
		taxAmt := math.Round(subtotal*taxRate/100*100) / 100
		total := math.Round((subtotal+taxAmt)*100) / 100

		invNo, err := nextERPDocNo(ctx, tx, tID, "AR_INV", "INV")
		if err != nil {
			return err
		}
		invDate := strings.TrimSpace(in.InvoiceDate)
		if invDate == "" {
			invDate = time.Now().Format("2006-01-02")
		}
		desc := strings.TrimSpace(in.Description)
		if desc == "" {
			desc = fmt.Sprintf("Konsolidasi DO: %s", strings.Join(doNos, ", "))
		}
		var invID int64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_ar_invoice (
				invoice_no, tenant_id, entity_id, customer_code, customer_name,
				invoice_date, due_date, payment_term_days, currency_code, exchange_rate,
				subtotal_foreign, tax_foreign, total_foreign, subtotal_base, tax_base, total_base,
				net_ar_foreign, net_ar_base, tax_rate, reference_no, description, status, created_by
			) VALUES (
				$1,$2,$3,$4,$5,
				$6::date, ($6::date + $7::int), $7, 'IDR', 1,
				$8,$9,$10,$8,$9,$10,
				$10,$10,$11,$12,$13,'DRAFT',$14
			) RETURNING invoice_id`,
			invNo, tID, entID, custCode, custName, invDate, in.PaymentTermDays,
			subtotal, taxAmt, total, taxRate, strings.Join(doNos, ","), desc, actor,
		).Scan(&invID); err != nil {
			return err
		}

		var salesAccID int64
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id = $1 AND entity_id = $2 AND posting_key = 'SL_SLACC' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&salesAccID)
		if salesAccID == 0 {
			_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_coa WHERE tenant_id = $1 AND entity_id = $2 AND is_header = FALSE ORDER BY account_code ASC LIMIT 1`, tID, entID).Scan(&salesAccID)
		}

		for idx, d := range dos {
			amt := math.Round(d.estAmount*100) / 100
			if salesAccID > 0 {
				_, _ = tx.Exec(ctx, `
					INSERT INTO public.t_fin_ar_invoice_line (invoice_id, line_no, account_id, item_desc, qty, unit_price, foreign_amount, base_amount)
					VALUES ($1,$2,$3,$4,1,$5,$5,$5)`, invID, idx+1, salesAccID, fmt.Sprintf("Pengiriman %s", d.no), amt)
			}
			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_fin_ar_invoice_do_link (tenant_id, invoice_id, do_id, do_no, billed_amount)
				VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, tID, invID, d.id, d.no, amt)
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_wms_delivery_order
				SET ar_invoice_id = $2, ar_invoice_no = $3, status = 'INVOICED', updated_at = NOW()
				WHERE do_id = $1`, d.id, invID, invNo)
		}

		res = domain.ConsolidatedARResult{
			InvoiceID: invID, InvoiceNo: invNo, CustomerCode: custCode, CustomerName: custName,
			LinkedDONos: doNos, Subtotal: subtotal, TaxAmount: taxAmt, TotalAmount: total, Status: "DRAFT",
		}
		return nil
	})
	return &res, err
}

// --- Multi-GRN -> 1 AP Bill 3-Way Match with PPV ---

func (r *ERPCommercialRepository) ListUnbilledGRNs(ctx context.Context) ([]domain.UnbilledGRNCandidate, error) {
	where := []string{
		"COALESCE(g.status, '') <> 'CANCELLED'",
		"NOT EXISTS (SELECT 1 FROM public.t_fin_ap_bill_grn_link l WHERE l.grn_id = g.grn_id)",
	}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("g.tenant_id = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT g.grn_id, g.grn_no, g.po_id, TO_CHAR(g.grn_date, 'YYYY-MM-DD'),
		       COALESCE(g.kode_suplier, ''), COALESCE(s.nama_suplier, g.kode_suplier, ''),
		       COALESCE(g.total_qty, 0)::float8, COALESCE(g.total_cost, 0)::float8, COALESCE(g.status, 'POSTED')
		FROM public.t_scm_goods_receipt g
		LEFT JOIN public.t_suplier s ON UPPER(BTRIM(s.kode_suplier)) = UPPER(BTRIM(COALESCE(g.kode_suplier, '')))
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY g.grn_date DESC, g.grn_id DESC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.UnbilledGRNCandidate, 0)
	for rows.Next() {
		var c domain.UnbilledGRNCandidate
		if err := rows.Scan(&c.GRNID, &c.GRNNo, &c.POID, &c.GRNDate, &c.KodeSuplier, &c.SupplierName, &c.TotalQty, &c.TotalCost, &c.Status); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *ERPCommercialRepository) ConsolidateGRNsToAPBill(ctx context.Context, in domain.ConsolidateGRNsToAPInput, actor string) (*domain.ConsolidatedAPResult, error) {
	tID := dnaTenantWriteID(ctx)
	var res domain.ConsolidatedAPResult
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		type grnRow struct {
			id, entID          int64
			no, supCode, name  string
			totalCost          float64
		}
		rows, err := tx.Query(ctx, `
			SELECT g.grn_id, g.entity_id, g.grn_no, COALESCE(g.kode_suplier, ''), COALESCE(s.nama_suplier, g.kode_suplier, ''), COALESCE(g.total_cost, 0)::float8
			FROM public.t_scm_goods_receipt g
			LEFT JOIN public.t_suplier s ON UPPER(BTRIM(s.kode_suplier)) = UPPER(BTRIM(COALESCE(g.kode_suplier, '')))
			WHERE g.grn_id = ANY($1) AND g.tenant_id = $2
			FOR UPDATE OF g`, in.GRNIDs, tID)
		if err != nil {
			return err
		}
		grns := make([]grnRow, 0)
		for rows.Next() {
			var g grnRow
			if err := rows.Scan(&g.id, &g.entID, &g.no, &g.supCode, &g.name, &g.totalCost); err != nil {
				rows.Close()
				return err
			}
			grns = append(grns, g)
		}
		rows.Close()
		if len(grns) == 0 {
			return fmt.Errorf("%w: GRN tidak ditemukan", domain.ErrNotFound)
		}
		supCode, supName, entID := grns[0].supCode, grns[0].name, grns[0].entID
		grnTotal := 0.0
		grnNos := make([]string, 0, len(grns))
		for _, g := range grns {
			if !strings.EqualFold(g.supCode, supCode) {
				return fmt.Errorf("%w: semua GRN harus dari supplier yang sama", domain.ErrInvalidInput)
			}
			grnTotal += g.totalCost
			grnNos = append(grnNos, g.no)
		}
		grnTotal = math.Round(grnTotal*100) / 100
		billed := grnTotal
		if in.BilledTotal != nil && *in.BilledTotal > 0 {
			billed = math.Round(*in.BilledTotal*100) / 100
		}
		ppv := service.ComputeThreeWayMatchPPV(grnTotal, billed, in.TolerancePct)
		taxAmt := math.Round(billed*in.TaxRate/100*100) / 100
		totalAmt := math.Round((billed+taxAmt)*100) / 100

		billNo, err := nextERPDocNo(ctx, tx, tID, "AP_BIL", "BIL")
		if err != nil {
			return err
		}
		billDate := strings.TrimSpace(in.BillDate)
		if billDate == "" {
			billDate = time.Now().Format("2006-01-02")
		}
		desc := strings.TrimSpace(in.Description)
		if desc == "" {
			desc = fmt.Sprintf("Konsolidasi GRN: %s", strings.Join(grnNos, ", "))
		}
		var billID int64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_ap_bill (
				bill_no, tenant_id, entity_id, bill_category, vendor_code, vendor_name, vendor_invoice_no,
				grn_no, match_status, po_total_amount, grn_total_amount, match_variance_amount,
				bill_date, due_date, payment_term_days, currency_code, exchange_rate,
				subtotal_foreign, tax_foreign, total_foreign, subtotal_base, tax_base, total_base,
				tax_rate, description, status, created_by
			) VALUES (
				$1,$2,$3,'GOODS',$4,$5,NULLIF($6,''),
				$7,$8,$9,$9,$10,
				$11::date,($11::date + $12::int),$12,'IDR',1,
				$13,$14,$15,$13,$14,$15,
				$16,$17,'DRAFT',$18
			) RETURNING bill_id`,
			billNo, tID, entID, supCode, supName, in.VendorInvoiceNo,
			strings.Join(grnNos, ","), ppv.MatchStatus, grnTotal, ppv.PPVAmount,
			billDate, in.PaymentTermDays, billed, taxAmt, totalAmt, in.TaxRate, desc, actor,
		).Scan(&billID); err != nil {
			return err
		}

		var grniAccID, ppvAccID int64
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id = $1 AND entity_id = $2 AND posting_key = 'PRC_PORACC' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&grniAccID)
		if grniAccID == 0 {
			_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_coa WHERE tenant_id = $1 AND entity_id = $2 AND is_header = FALSE ORDER BY account_code ASC LIMIT 1`, tID, entID).Scan(&grniAccID)
		}
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id = $1 AND entity_id = $2 AND posting_key = 'PRC_PPVACC' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&ppvAccID)
		if ppvAccID == 0 {
			ppvAccID = grniAccID
		}
		if grniAccID > 0 {
			_, _ = tx.Exec(ctx, `INSERT INTO public.t_fin_ap_bill_line (bill_id, line_no, account_id, item_desc, qty, unit_price, foreign_amount, base_amount) VALUES ($1,1,$2,$3,1,$4,$4,$4)`,
				billID, grniAccID, fmt.Sprintf("Penerimaan %s", strings.Join(grnNos, ", ")), grnTotal)
			if math.Abs(ppv.PPVAmount) >= 0.01 && ppvAccID > 0 {
				_, _ = tx.Exec(ctx, `INSERT INTO public.t_fin_ap_bill_line (bill_id, line_no, account_id, item_desc, qty, unit_price, foreign_amount, base_amount) VALUES ($1,2,$2,'Purchase Price Variance (PPV)',1,$3,$3,$3)`,
					billID, ppvAccID, ppv.PPVAmount)
			}
		}

		for _, g := range grns {
			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_fin_ap_bill_grn_link (tenant_id, bill_id, grn_id, grn_no, grn_amount, billed_amount, ppv_amount)
				VALUES ($1,$2,$3,$4,$5,$5,0) ON CONFLICT DO NOTHING`, tID, billID, g.id, g.no, g.totalCost)
		}

		res = domain.ConsolidatedAPResult{
			BillID: billID, BillNo: billNo, VendorCode: supCode, VendorName: supName,
			LinkedGRNs: grnNos, GRNTotal: grnTotal, BilledTotal: billed, PPVAmount: ppv.PPVAmount,
			TaxAmount: taxAmt, TotalAmount: totalAmt, MatchStatus: ppv.MatchStatus, Status: "DRAFT",
		}
		return nil
	})
	return &res, err
}

// --- Omnichannel Marketplace Settlement ---

func (r *ERPCommercialRepository) ListMktBatches(ctx context.Context, platform string) ([]domain.MktSettlementBatch, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("tenant_id = $%d", len(args)))
	}
	if p := strings.ToUpper(strings.TrimSpace(platform)); p != "" {
		args = append(args, p)
		where = append(where, fmt.Sprintf("platform = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT batch_id, batch_no, tenant_id, entity_id, platform, store_name,
		       TO_CHAR(period_start, 'YYYY-MM-DD'), TO_CHAR(period_end, 'YYYY-MM-DD'),
		       total_orders, gross_sales::float8, total_platform_fees::float8, total_pph22::float8, net_payout::float8,
		       bank_account_id, status, journal_id, COALESCE(notes,''), COALESCE(posted_by,''), posted_at, COALESCE(created_by,''), created_at
		FROM public.t_mkt_settlement_batch
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY batch_id DESC LIMIT 100`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.MktSettlementBatch, 0)
	for rows.Next() {
		var b domain.MktSettlementBatch
		if err := rows.Scan(&b.BatchID, &b.BatchNo, &b.TenantID, &b.EntityID, &b.Platform, &b.StoreName,
			&b.PeriodStart, &b.PeriodEnd, &b.TotalOrders, &b.GrossSales, &b.TotalPlatformFees, &b.TotalPPh22, &b.NetPayout,
			&b.BankAccountID, &b.Status, &b.JournalID, &b.Notes, &b.PostedBy, &b.PostedAt, &b.CreatedBy, &b.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (r *ERPCommercialRepository) GetMktBatch(ctx context.Context, batchID int64) (*domain.MktSettlementBatch, error) {
	where := "batch_id = $1"
	args := []any{batchID}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where += " AND tenant_id = $2"
	}
	var b domain.MktSettlementBatch
	err := r.db.QueryRow(ctx, `
		SELECT batch_id, batch_no, tenant_id, entity_id, platform, store_name,
		       TO_CHAR(period_start, 'YYYY-MM-DD'), TO_CHAR(period_end, 'YYYY-MM-DD'),
		       total_orders, gross_sales::float8, total_platform_fees::float8, total_pph22::float8, net_payout::float8,
		       bank_account_id, status, journal_id, COALESCE(notes,''), COALESCE(posted_by,''), posted_at, COALESCE(created_by,''), created_at
		FROM public.t_mkt_settlement_batch WHERE `+where, args...).Scan(
		&b.BatchID, &b.BatchNo, &b.TenantID, &b.EntityID, &b.Platform, &b.StoreName,
		&b.PeriodStart, &b.PeriodEnd, &b.TotalOrders, &b.GrossSales, &b.TotalPlatformFees, &b.TotalPPh22, &b.NetPayout,
		&b.BankAccountID, &b.Status, &b.JournalID, &b.Notes, &b.PostedBy, &b.PostedAt, &b.CreatedBy, &b.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
		SELECT order_line_id, batch_id, marketplace_order_no, TO_CHAR(order_date, 'YYYY-MM-DD'), buyer_name,
		       gross_amount::float8, voucher_seller::float8, shipping_subsidy::float8, admin_fee::float8,
		       service_fee::float8, pph22_amount::float8, net_amount::float8, fee_breakdown, matched_so_id, status
		FROM public.t_mkt_settlement_order WHERE batch_id = $1 ORDER BY order_line_id ASC`, batchID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	b.Orders = make([]domain.MktSettlementOrder, 0)
	for rows.Next() {
		var o domain.MktSettlementOrder
		var rawJSON []byte
		if err := rows.Scan(&o.OrderLineID, &o.BatchID, &o.MarketplaceOrderNo, &o.OrderDate, &o.BuyerName,
			&o.GrossAmount, &o.VoucherSeller, &o.ShippingSubsidy, &o.AdminFee,
			&o.ServiceFee, &o.PPh22Amount, &o.NetAmount, &rawJSON, &o.MatchedSOID, &o.Status); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(rawJSON, &o.FeeBreakdown)
		b.Orders = append(b.Orders, o)
	}
	return &b, rows.Err()
}

func (r *ERPCommercialRepository) CreateMktBatch(ctx context.Context, in domain.MktSettlementCreateInput, actor string) (*domain.MktSettlementBatch, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntity(ctx, tID, in.EntityID)
	orders, gross, fees, pph22, net := service.ComputeMarketplaceSettlementTotals(in.Orders)
	if len(orders) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 pesanan valid diperlukan", domain.ErrInvalidInput)
	}
	pStart := strings.TrimSpace(in.PeriodStart)
	pEnd := strings.TrimSpace(in.PeriodEnd)
	if pStart == "" {
		pStart = time.Now().Format("2006-01-02")
	}
	if pEnd == "" {
		pEnd = pStart
	}

	var batchID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		bNo, err := nextERPDocNo(ctx, tx, tID, "MKS", "MKS")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_mkt_settlement_batch (
				batch_no, tenant_id, entity_id, platform, store_name, period_start, period_end,
				total_orders, gross_sales, total_platform_fees, total_pph22, net_payout, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9,$10,$11,$12,'DRAFT',NULLIF($13,''),$14)
			RETURNING batch_id`,
			bNo, tID, entID, in.Platform, in.StoreName, pStart, pEnd,
			len(orders), gross, fees, pph22, net, in.Notes, actor,
		).Scan(&batchID); err != nil {
			return err
		}
		for _, o := range orders {
			bd, _ := json.Marshal(o.FeeBreakdown)
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_mkt_settlement_order (
					batch_id, marketplace_order_no, order_date, buyer_name,
					gross_amount, voucher_seller, shipping_subsidy, admin_fee, service_fee, pph22_amount, net_amount, fee_breakdown, status
				) VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,'UNMATCHED')`,
				batchID, o.MarketplaceOrderNo, o.OrderDate, o.BuyerName,
				o.GrossAmount, o.VoucherSeller, o.ShippingSubsidy, o.AdminFee, o.ServiceFee, o.PPh22Amount, o.NetAmount, string(bd),
			); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetMktBatch(ctx, batchID)
}

func (r *ERPCommercialRepository) PostMktBatch(ctx context.Context, batchID int64, actor string) (*domain.MktSettlementBatch, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		var bNo, platform, status string
		var gross, fees, pph22, net float64
		if err := tx.QueryRow(ctx, `
			SELECT entity_id, batch_no, platform, status, gross_sales::float8, total_platform_fees::float8, total_pph22::float8, net_payout::float8
			FROM public.t_mkt_settlement_batch WHERE batch_id = $1 AND tenant_id = $2 FOR UPDATE`,
			batchID, tID).Scan(&entID, &bNo, &platform, &status, &gross, &fees, &pph22, &net); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status == "POSTED" || status == "CANCELLED" {
			return fmt.Errorf("%w: batch berstatus %s tidak dapat diposting ulang", domain.ErrInvalidInput, status)
		}

		var periodID, cashAccID, salesAccID, feeAccID int64
		_ = tx.QueryRow(ctx, `SELECT period_id FROM public.t_acc_period WHERE tenant_id=$1 AND entity_id=$2 AND status='OPEN' ORDER BY fiscal_year DESC, period_month DESC LIMIT 1`, tID, entID).Scan(&periodID)
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_coa WHERE tenant_id=$1 AND entity_id=$2 AND is_cash_bank=TRUE AND is_header=FALSE ORDER BY account_code ASC LIMIT 1`, tID, entID).Scan(&cashAccID)
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id=$1 AND entity_id=$2 AND posting_key='SL_SLACC' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&salesAccID)
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id=$1 AND entity_id=$2 AND posting_key='SL_COACC' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&feeAccID)
		if feeAccID == 0 {
			feeAccID = cashAccID
		}
		var journalID *int64
		if periodID > 0 && cashAccID > 0 && salesAccID > 0 && gross > 0 {
			var jID int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_acc_journal_entry (
					journal_no, tenant_id, entity_id, period_id, journal_date, posting_date,
					journal_type, source_module, source_doc_id, source_doc_no, status,
					total_debit, total_credit, description, idempotency_key, created_by, posted_by, posted_at
				) VALUES ($1,$2,$3,$4,CURRENT_DATE,NOW(),'ADJUSTMENT','MARKETPLACE',$5,$6,'POSTED',$7,$7,$8,$9,$10,$10,NOW())
				RETURNING journal_id`,
				"JRN-MKS-"+bNo, tID, entID, periodID, fmt.Sprintf("%d", batchID), bNo,
				gross, fmt.Sprintf("Settlement Marketplace %s %s", platform, bNo), fmt.Sprintf("MKS-%d", batchID), actor,
			).Scan(&jID); err == nil && jID > 0 {
				_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id,line_no,account_id,debit,credit,memo) VALUES ($1,1,$2,$3,0,'Pencairan Net Marketplace')`, jID, cashAccID, net)
				lineNo := 2
				if fees+pph22 > 0 {
					_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id,line_no,account_id,debit,credit,memo) VALUES ($1,$2,$3,$4,0,'Biaya Platform & PPh 22')`, jID, lineNo, feeAccID, math.Round((fees+pph22)*100)/100)
					lineNo++
				}
				_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id,line_no,account_id,debit,credit,memo) VALUES ($1,$2,$3,0,$4,'Gross Settlement Marketplace')`, jID, lineNo, salesAccID, gross)
				journalID = &jID
			}
		}

		_, err := tx.Exec(ctx, `UPDATE public.t_mkt_settlement_batch SET status='POSTED', journal_id=$2, posted_by=$3, posted_at=NOW(), updated_at=NOW() WHERE batch_id=$1`, batchID, journalID, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetMktBatch(ctx, batchID)
}
