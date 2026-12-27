package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type ERPCommercialGrowthRepository struct {
	db *pgxpool.Pool
}

func NewERPCommercialGrowthRepository(db *pgxpool.Pool) *ERPCommercialGrowthRepository {
	return &ERPCommercialGrowthRepository{db: db}
}

func (r *ERPCommercialGrowthRepository) defaultEntityCg(ctx context.Context, tID, entID int64) int64 {
	if entID > 0 { return entID }
	var id int64
	_ = r.db.QueryRow(ctx, `SELECT entity_id FROM public.t_org_entity WHERE tenant_id=$1 ORDER BY entity_id ASC LIMIT 1`, tID).Scan(&id)
	if id <= 0 { id = 1 }
	return id
}

// ============================================================================
// PROJECT, BOQ -> 1-KLIK PR & MARKETING ORDER
// ============================================================================

func (r *ERPCommercialGrowthRepository) ListProjects(ctx context.Context) ([]domain.PrjProject, error) {
	rows, err := r.db.Query(ctx, `
		SELECT project_id, project_no, entity_id, project_name, project_type, customer_name, salesperson_name,
		       TO_CHAR(start_date,'YYYY-MM-DD'), TO_CHAR(end_date,'YYYY-MM-DD'), contract_value::float8, status, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_prj_project WHERE tenant_id=$1 ORDER BY project_id DESC LIMIT 120`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrjProject, 0)
	for rows.Next() {
		var p domain.PrjProject
		if err := rows.Scan(&p.ProjectID, &p.ProjectNo, &p.EntityID, &p.ProjectName, &p.ProjectType, &p.CustomerName, &p.SalespersonName, &p.StartDate, &p.EndDate, &p.ContractValue, &p.Status, &p.Notes, &p.CreatedBy, &p.CreatedAt); err != nil { return nil, err }
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) CreateProject(ctx context.Context, in domain.PrjProject, actor string) (*domain.PrjProject, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityCg(ctx, tID, in.EntityID)
	sDate, eDate := strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate)
	if sDate == "" { sDate = time.Now().Format("2006-01-02") }
	if eDate == "" { eDate = sDate }
	if in.ProjectType == "" { in.ProjectType = "PUBLISHING" }
	var out domain.PrjProject
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "PRJ", "PRJ")
		if err != nil { return err }
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_prj_project (project_no, tenant_id, entity_id, project_name, project_type, customer_name, salesperson_name, start_date, end_date, contract_value, status, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,'ACTIVE',NULLIF($11,''),$12)
			RETURNING project_id, project_no, entity_id, project_name, project_type, customer_name, salesperson_name, TO_CHAR(start_date,'YYYY-MM-DD'), TO_CHAR(end_date,'YYYY-MM-DD'), contract_value::float8, status, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
			no, tID, entID, in.ProjectName, in.ProjectType, in.CustomerName, in.SalespersonName, sDate, eDate, in.ContractValue, in.Notes, actor,
		).Scan(&out.ProjectID, &out.ProjectNo, &out.EntityID, &out.ProjectName, &out.ProjectType, &out.CustomerName, &out.SalespersonName, &out.StartDate, &out.EndDate, &out.ContractValue, &out.Status, &out.Notes, &out.CreatedBy, &out.CreatedAt)
	})
	return &out, err
}

func (r *ERPCommercialGrowthRepository) ListBOQs(ctx context.Context) ([]domain.PrjBOQ, error) {
	rows, err := r.db.Query(ctx, `
		SELECT b.boq_id, b.boq_no, b.entity_id, b.project_id, COALESCE(p.project_no,''), b.warehouse_id, TO_CHAR(b.boq_date,'YYYY-MM-DD'),
		       b.total_est_cost::float8, b.status, b.generated_pr_id, b.generated_pr_no, COALESCE(b.approved_by,''), COALESCE(b.notes,''), COALESCE(b.created_by,''), b.created_at
		FROM public.t_prj_boq b LEFT JOIN public.t_prj_project p ON p.project_id=b.project_id
		WHERE b.tenant_id=$1 ORDER BY b.boq_id DESC LIMIT 120`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrjBOQ, 0)
	for rows.Next() {
		var b domain.PrjBOQ
		if err := rows.Scan(&b.BOQID, &b.BOQNo, &b.EntityID, &b.ProjectID, &b.ProjectNo, &b.WarehouseID, &b.BOQDate, &b.TotalEstCost, &b.Status, &b.GeneratedPRID, &b.GeneratedPRNo, &b.ApprovedBy, &b.Notes, &b.CreatedBy, &b.CreatedAt); err != nil { return nil, err }
		out = append(out, b)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) GetBOQ(ctx context.Context, boqID int64) (*domain.PrjBOQ, error) {
	var b domain.PrjBOQ
	if err := r.db.QueryRow(ctx, `
		SELECT b.boq_id, b.boq_no, b.entity_id, b.project_id, COALESCE(p.project_no,''), b.warehouse_id, TO_CHAR(b.boq_date,'YYYY-MM-DD'),
		       b.total_est_cost::float8, b.status, b.generated_pr_id, b.generated_pr_no, COALESCE(b.approved_by,''), COALESCE(b.notes,''), COALESCE(b.created_by,''), b.created_at
		FROM public.t_prj_boq b LEFT JOIN public.t_prj_project p ON p.project_id=b.project_id
		WHERE b.boq_id=$1 AND b.tenant_id=$2`, boqID, dnaTenantWriteID(ctx)).Scan(
		&b.BOQID, &b.BOQNo, &b.EntityID, &b.ProjectID, &b.ProjectNo, &b.WarehouseID, &b.BOQDate, &b.TotalEstCost, &b.Status, &b.GeneratedPRID, &b.GeneratedPRNo, &b.ApprovedBy, &b.Notes, &b.CreatedBy, &b.CreatedAt); err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `SELECT boq_item_id, boq_id, seq, kode_produk, item_desc, uom, qty_plan::float8, qty_pr_generated::float8, est_unit_cost::float8, est_line_total::float8 FROM public.t_prj_boq_item WHERE boq_id=$1 ORDER BY seq`, boqID)
	if err != nil { return nil, err }
	defer rows.Close()
	b.Items = make([]domain.PrjBOQItem, 0)
	for rows.Next() {
		var it domain.PrjBOQItem
		if err := rows.Scan(&it.BOQItemID, &it.BOQID, &it.Seq, &it.KodeProduk, &it.ItemDesc, &it.UOM, &it.QtyPlan, &it.QtyPRGenerated, &it.EstUnitCost, &it.EstLineTotal); err != nil { return nil, err }
		b.Items = append(b.Items, it)
	}
	return &b, rows.Err()
}

func (r *ERPCommercialGrowthRepository) CreateBOQ(ctx context.Context, in domain.PrjBOQ, actor string) (*domain.PrjBOQ, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityCg(ctx, tID, in.EntityID)
	if in.WarehouseID <= 0 {
		_ = r.db.QueryRow(ctx, `SELECT warehouse_id FROM public.t_inv_warehouse WHERE tenant_id=$1 ORDER BY warehouse_id ASC LIMIT 1`, tID).Scan(&in.WarehouseID)
		if in.WarehouseID <= 0 { in.WarehouseID = 1 }
	}
	var boqID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "BOQ", "BOQ")
		if err != nil { return err }
		total := 0.0
		for _, it := range in.Items { total += it.QtyPlan * it.EstUnitCost }
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_prj_boq (boq_no, tenant_id, entity_id, project_id, warehouse_id, total_est_cost, status, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,'DRAFT',NULLIF($7,''),$8) RETURNING boq_id`,
			no, tID, entID, in.ProjectID, in.WarehouseID, total, in.Notes, actor).Scan(&boqID); err != nil {
			return err
		}
		for i, it := range in.Items {
			uom := it.UOM
			if uom == "" { uom = "PCS" }
			desc := it.ItemDesc
			if desc == "" { desc = it.KodeProduk }
			lineTot := it.QtyPlan * it.EstUnitCost
			if _, err := tx.Exec(ctx, `INSERT INTO public.t_prj_boq_item (boq_id, seq, kode_produk, item_desc, uom, qty_plan, est_unit_cost, est_line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
				boqID, i+1, strings.ToUpper(strings.TrimSpace(it.KodeProduk)), desc, uom, it.QtyPlan, it.EstUnitCost, lineTot); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil { return nil, err }
	return r.GetBOQ(ctx, boqID)
}

func (r *ERPCommercialGrowthRepository) ApproveBOQ(ctx context.Context, boqID int64, actor string) (*domain.PrjBOQ, error) {
	if _, err := r.db.Exec(ctx, `UPDATE public.t_prj_boq SET status='APPROVED', approved_by=$3 WHERE boq_id=$1 AND tenant_id=$2 AND status='DRAFT'`, boqID, dnaTenantWriteID(ctx), actor); err != nil {
		return nil, err
	}
	return r.GetBOQ(ctx, boqID)
}

func (r *ERPCommercialGrowthRepository) GeneratePRFromBOQ(ctx context.Context, boqID int64, actor string) (*domain.PrjBOQ, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID, whID int64
		var boqNo, status string
		var estTot float64
		if err := tx.QueryRow(ctx, `SELECT entity_id, warehouse_id, boq_no, status, total_est_cost::float8 FROM public.t_prj_boq WHERE boq_id=$1 AND tenant_id=$2 FOR UPDATE`, boqID, tID).Scan(&entID, &whID, &boqNo, &status, &estTot); err != nil {
			return domain.ErrNotFound
		}
		if status != "APPROVED" {
			return fmt.Errorf("%w: hanya BOQ APPROVED yang dapat dikonversi ke PR", domain.ErrInvalidInput)
		}
		prNo, err := nextERPDocNo(ctx, tx, tID, "PR", "PR")
		if err != nil { return err }
		var prID int64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_pur_requisition (pr_no, tenant_id, entity_id, warehouse_id, pr_type, pr_date, requester_name, estimated_total, status, notes, created_by)
			VALUES ($1,$2,$3,$4,'STOCK',CURRENT_DATE,$5,$6,'DRAFT',$7,$5) RETURNING pr_id`,
			prNo, tID, entID, whID, actor, estTot, fmt.Sprintf("Auto-PR dari BOQ %s", boqNo),
		).Scan(&prID); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT boq_item_id, seq, kode_produk, item_desc, uom, qty_plan::float8, est_unit_cost::float8, est_line_total::float8 FROM public.t_prj_boq_item WHERE boq_id=$1 ORDER BY seq`, boqID)
		if err != nil { return err }
		type biRow struct {
			id int64; seq int; sku, desc, uom string; qty, unit, tot float64
		}
		items := make([]biRow, 0)
		for rows.Next() {
			var x biRow
			if err := rows.Scan(&x.id, &x.seq, &x.sku, &x.desc, &x.uom, &x.qty, &x.unit, &x.tot); err != nil { rows.Close(); return err }
			items = append(items, x)
		}
		rows.Close()
		for _, x := range items {
			if _, err := tx.Exec(ctx, `INSERT INTO public.t_pur_requisition_item (pr_id, seq, kode_produk, item_desc, uom, qty_requested, est_unit_cost, est_line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
				prID, x.seq, x.sku, x.desc, x.uom, x.qty, x.unit, x.tot); err != nil {
				return err
			}
			_, _ = tx.Exec(ctx, `UPDATE public.t_prj_boq_item SET qty_pr_generated=qty_plan WHERE boq_item_id=$1`, x.id)
		}
		_, err = tx.Exec(ctx, `UPDATE public.t_prj_boq SET status='PR_GENERATED', generated_pr_id=$2, generated_pr_no=$3 WHERE boq_id=$1`, boqID, prID, prNo)
		return err
	})
	if err != nil { return nil, err }
	return r.GetBOQ(ctx, boqID)
}

func (r *ERPCommercialGrowthRepository) ListMarketingOrders(ctx context.Context) ([]domain.PrjMarketingOrder, error) {
	rows, err := r.db.Query(ctx, `
		SELECT mko_id, mko_no, entity_id, project_id, customer_name, kode_produk, nama_produk, qty_order::float8, TO_CHAR(target_delivery_date,'YYYY-MM-DD'), status, COALESCE(notes,''), created_at
		FROM public.t_prj_marketing_order WHERE tenant_id=$1 ORDER BY mko_id DESC LIMIT 120`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrjMarketingOrder, 0)
	for rows.Next() {
		var m domain.PrjMarketingOrder
		if err := rows.Scan(&m.MKOID, &m.MKONo, &m.EntityID, &m.ProjectID, &m.CustomerName, &m.KodeProduk, &m.NamaProduk, &m.QtyOrder, &m.TargetDeliveryDate, &m.Status, &m.Notes, &m.CreatedAt); err != nil { return nil, err }
		out = append(out, m)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) CreateMarketingOrder(ctx context.Context, in domain.PrjMarketingOrder, actor string) (*domain.PrjMarketingOrder, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityCg(ctx, tID, in.EntityID)
	tDate := strings.TrimSpace(in.TargetDeliveryDate)
	if tDate == "" { tDate = time.Now().Format("2006-01-02") }
	var out domain.PrjMarketingOrder
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "MKO", "MKO")
		if err != nil { return err }
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_prj_marketing_order (mko_no, tenant_id, entity_id, project_id, customer_name, kode_produk, nama_produk, qty_order, target_delivery_date, status, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,'OPEN',NULLIF($10,''),$11)
			RETURNING mko_id, mko_no, entity_id, project_id, customer_name, kode_produk, nama_produk, qty_order::float8, TO_CHAR(target_delivery_date,'YYYY-MM-DD'), status, COALESCE(notes,''), created_at`,
			no, tID, entID, in.ProjectID, in.CustomerName, strings.ToUpper(in.KodeProduk), in.NamaProduk, in.QtyOrder, tDate, in.Notes, actor,
		).Scan(&out.MKOID, &out.MKONo, &out.EntityID, &out.ProjectID, &out.CustomerName, &out.KodeProduk, &out.NamaProduk, &out.QtyOrder, &out.TargetDeliveryDate, &out.Status, &out.Notes, &out.CreatedAt)
	})
	return &out, err
}

// ============================================================================
// SALES PLAN & FUNNEL PIPELINE
// ============================================================================

func (r *ERPCommercialGrowthRepository) ListSalesPlans(ctx context.Context) ([]domain.SlsPlan, error) {
	rows, err := r.db.Query(ctx, `SELECT plan_id, entity_id, plan_year, plan_month, plan_name, total_target::float8, status, COALESCE(created_by,''), created_at FROM public.t_sls_plan WHERE tenant_id=$1 ORDER BY plan_year DESC, plan_month DESC, plan_id DESC`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.SlsPlan, 0)
	for rows.Next() {
		var p domain.SlsPlan
		if err := rows.Scan(&p.PlanID, &p.EntityID, &p.PlanYear, &p.PlanMonth, &p.PlanName, &p.TotalTarget, &p.Status, &p.CreatedBy, &p.CreatedAt); err != nil { return nil, err }
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) GetSalesPlan(ctx context.Context, planID int64) (*domain.SlsPlan, error) {
	var p domain.SlsPlan
	if err := r.db.QueryRow(ctx, `SELECT plan_id, entity_id, plan_year, plan_month, plan_name, total_target::float8, status, COALESCE(created_by,''), created_at FROM public.t_sls_plan WHERE plan_id=$1 AND tenant_id=$2`, planID, dnaTenantWriteID(ctx)).Scan(
		&p.PlanID, &p.EntityID, &p.PlanYear, &p.PlanMonth, &p.PlanName, &p.TotalTarget, &p.Status, &p.CreatedBy, &p.CreatedAt); err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `SELECT target_id, plan_id, salesperson_name, channel, kode_produk, target_qty::float8, target_amount::float8, actual_amount::float8 FROM public.t_sls_plan_target WHERE plan_id=$1 ORDER BY target_id`, planID)
	if err != nil { return nil, err }
	defer rows.Close()
	p.Targets = make([]domain.SlsPlanTarget, 0)
	for rows.Next() {
		var t domain.SlsPlanTarget
		if err := rows.Scan(&t.TargetID, &t.PlanID, &t.SalespersonName, &t.Channel, &t.KodeProduk, &t.TargetQty, &t.TargetAmount, &t.ActualAmount); err != nil { return nil, err }
		p.Targets = append(p.Targets, t)
	}
	return &p, rows.Err()
}

func (r *ERPCommercialGrowthRepository) CreateSalesPlan(ctx context.Context, in domain.SlsPlan, actor string) (*domain.SlsPlan, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityCg(ctx, tID, in.EntityID)
	var p domain.SlsPlan
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_sls_plan (tenant_id, entity_id, plan_year, plan_month, plan_name, total_target, status, created_by)
		VALUES ($1,$2,$3,$4,$5,0,'ACTIVE',$6)
		RETURNING plan_id, entity_id, plan_year, plan_month, plan_name, total_target::float8, status, COALESCE(created_by,''), created_at`,
		tID, entID, in.PlanYear, in.PlanMonth, in.PlanName, actor,
	).Scan(&p.PlanID, &p.EntityID, &p.PlanYear, &p.PlanMonth, &p.PlanName, &p.TotalTarget, &p.Status, &p.CreatedBy, &p.CreatedAt)
	return &p, err
}

func (r *ERPCommercialGrowthRepository) ImportSalesPlanTargets(ctx context.Context, planID int64, rows []domain.SlsPlanTargetInput) (*domain.SlsPlan, error) {
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		tot := 0.0
		for _, rw := range rows {
			if _, err := tx.Exec(ctx, `INSERT INTO public.t_sls_plan_target (plan_id, salesperson_name, channel, kode_produk, target_qty, target_amount) VALUES ($1,$2,$3,$4,$5,$6)`,
				planID, rw.SalespersonName, rw.Channel, rw.KodeProduk, rw.TargetQty, rw.TargetAmount); err != nil {
				return err
			}
			tot += rw.TargetAmount
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_sls_plan SET total_target=total_target+$2 WHERE plan_id=$1`, planID, tot)
		return err
	})
	if err != nil { return nil, err }
	return r.GetSalesPlan(ctx, planID)
}

func (r *ERPCommercialGrowthRepository) ListFunnelLeads(ctx context.Context) ([]domain.SlsFunnelLead, error) {
	rows, err := r.db.Query(ctx, `SELECT lead_id, entity_id, lead_title, customer_name, salesperson_name, stage, est_value::float8, probability_pct, TO_CHAR(expected_close_date,'YYYY-MM-DD'), linked_doc_no, COALESCE(notes,''), updated_at FROM public.t_sls_funnel_lead WHERE tenant_id=$1 ORDER BY lead_id DESC LIMIT 150`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.SlsFunnelLead, 0)
	for rows.Next() {
		var l domain.SlsFunnelLead
		if err := rows.Scan(&l.LeadID, &l.EntityID, &l.LeadTitle, &l.CustomerName, &l.SalespersonName, &l.Stage, &l.EstValue, &l.ProbabilityPct, &l.ExpectedCloseDate, &l.LinkedDocNo, &l.Notes, &l.UpdatedAt); err != nil { return nil, err }
		out = append(out, l)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) CreateFunnelLead(ctx context.Context, in domain.SlsFunnelLead, actor string) (*domain.SlsFunnelLead, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityCg(ctx, tID, in.EntityID)
	exp := strings.TrimSpace(in.ExpectedCloseDate)
	if exp == "" { exp = time.Now().AddDate(0, 0, 14).Format("2006-01-02") }
	var l domain.SlsFunnelLead
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_sls_funnel_lead (tenant_id, entity_id, lead_title, customer_name, salesperson_name, stage, est_value, probability_pct, expected_close_date, linked_doc_no, notes, created_by)
		VALUES ($1,$2,$3,$4,$5,'LEAD',$6,$7,$8::date,$9,NULLIF($10,''),$11)
		RETURNING lead_id, entity_id, lead_title, customer_name, salesperson_name, stage, est_value::float8, probability_pct, TO_CHAR(expected_close_date,'YYYY-MM-DD'), linked_doc_no, COALESCE(notes,''), updated_at`,
		tID, entID, in.LeadTitle, in.CustomerName, in.SalespersonName, in.EstValue, in.ProbabilityPct, exp, in.LinkedDocNo, in.Notes, actor,
	).Scan(&l.LeadID, &l.EntityID, &l.LeadTitle, &l.CustomerName, &l.SalespersonName, &l.Stage, &l.EstValue, &l.ProbabilityPct, &l.ExpectedCloseDate, &l.LinkedDocNo, &l.Notes, &l.UpdatedAt)
	return &l, err
}

func (r *ERPCommercialGrowthRepository) UpdateFunnelStage(ctx context.Context, leadID int64, stage string, prob int) (*domain.SlsFunnelLead, error) {
	var l domain.SlsFunnelLead
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_sls_funnel_lead SET stage=$3, probability_pct=$4, updated_at=NOW()
		WHERE lead_id=$1 AND tenant_id=$2
		RETURNING lead_id, entity_id, lead_title, customer_name, salesperson_name, stage, est_value::float8, probability_pct, TO_CHAR(expected_close_date,'YYYY-MM-DD'), linked_doc_no, COALESCE(notes,''), updated_at`,
		leadID, dnaTenantWriteID(ctx), stage, prob,
	).Scan(&l.LeadID, &l.EntityID, &l.LeadTitle, &l.CustomerName, &l.SalespersonName, &l.Stage, &l.EstValue, &l.ProbabilityPct, &l.ExpectedCloseDate, &l.LinkedDocNo, &l.Notes, &l.UpdatedAt)
	if err != nil { return nil, domain.ErrNotFound }
	return &l, nil
}
