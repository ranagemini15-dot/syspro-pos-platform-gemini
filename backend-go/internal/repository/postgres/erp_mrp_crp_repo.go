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
	"syspro-pos/backend/internal/service"
)

type ERPPlanningDMSRepository struct {
	db *pgxpool.Pool
}

func NewERPPlanningDMSRepository(db *pgxpool.Pool) *ERPPlanningDMSRepository {
	return &ERPPlanningDMSRepository{db: db}
}

func (r *ERPPlanningDMSRepository) defaultEntityPln(ctx context.Context, tenantID, req int64) int64 {
	if req > 0 {
		return req
	}
	var eID int64
	_ = r.db.QueryRow(ctx, `SELECT entity_id FROM public.t_org_entity WHERE tenant_id=$1 ORDER BY entity_id ASC LIMIT 1`, tenantID).Scan(&eID)
	if eID > 0 {
		return eID
	}
	return 1
}

// --- MRP Policies & Netting ---

func (r *ERPPlanningDMSRepository) ListMRPPolicies(ctx context.Context) ([]domain.MRPItemPolicy, error) {
	rows, err := r.db.Query(ctx, `
		SELECT mp.policy_id, mp.kode_produk, COALESCE(p.nama_produk, mp.kode_produk), mp.plan_method, mp.lot_rule,
		       mp.moq_qty::float8, mp.foq_qty::float8, mp.safety_stock::float8, mp.lead_time_days,
		       mp.make_or_buy, mp.preferred_supplier_code, mp.default_warehouse_id, mp.updated_at
		FROM public.t_mrp_item_policy mp
		LEFT JOIN public.t_produk p ON UPPER(BTRIM(p.kode_produk))=UPPER(BTRIM(mp.kode_produk))
		WHERE mp.tenant_id=$1 ORDER BY mp.kode_produk ASC`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.MRPItemPolicy, 0)
	for rows.Next() {
		var d domain.MRPItemPolicy
		if err := rows.Scan(&d.PolicyID, &d.KodeProduk, &d.NamaProduk, &d.PlanMethod, &d.LotRule,
			&d.MOQQty, &d.FOQQty, &d.SafetyStock, &d.LeadTimeDays, &d.MakeOrBuy,
			&d.PreferredSupplierCode, &d.DefaultWarehouseID, &d.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPPlanningDMSRepository) UpsertMRPPolicy(ctx context.Context, in domain.MRPItemPolicyInput, actor string) (*domain.MRPItemPolicy, error) {
	tID := dnaTenantWriteID(ctx)
	var d domain.MRPItemPolicy
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_mrp_item_policy (
			tenant_id, kode_produk, plan_method, lot_rule, moq_qty, foq_qty, safety_stock,
			lead_time_days, make_or_buy, preferred_supplier_code, default_warehouse_id, updated_by, updated_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
		ON CONFLICT (tenant_id, kode_produk) DO UPDATE
		SET plan_method=EXCLUDED.plan_method, lot_rule=EXCLUDED.lot_rule, moq_qty=EXCLUDED.moq_qty,
		    foq_qty=EXCLUDED.foq_qty, safety_stock=EXCLUDED.safety_stock, lead_time_days=EXCLUDED.lead_time_days,
		    make_or_buy=EXCLUDED.make_or_buy, preferred_supplier_code=EXCLUDED.preferred_supplier_code,
		    default_warehouse_id=EXCLUDED.default_warehouse_id, updated_by=EXCLUDED.updated_by, updated_at=NOW()
		RETURNING policy_id, kode_produk, plan_method, lot_rule, moq_qty::float8, foq_qty::float8,
		          safety_stock::float8, lead_time_days, make_or_buy, preferred_supplier_code, default_warehouse_id, updated_at`,
		tID, in.KodeProduk, strings.ToUpper(in.PlanMethod), strings.ToUpper(in.LotRule), in.MOQQty, in.FOQQty, in.SafetyStock,
		in.LeadTimeDays, strings.ToUpper(in.MakeOrBuy), strings.ToUpper(strings.TrimSpace(in.PreferredSupplierCode)), in.DefaultWarehouseID, actor,
	).Scan(&d.PolicyID, &d.KodeProduk, &d.PlanMethod, &d.LotRule, &d.MOQQty, &d.FOQQty,
		&d.SafetyStock, &d.LeadTimeDays, &d.MakeOrBuy, &d.PreferredSupplierCode, &d.DefaultWarehouseID, &d.UpdatedAt)
	return &d, err
}

func (r *ERPPlanningDMSRepository) ListMRPRuns(ctx context.Context) ([]domain.MRPRun, error) {
	rows, err := r.db.Query(ctx, `
		SELECT run_id, run_no, entity_id, horizon_days, TO_CHAR(run_date,'YYYY-MM-DD'),
		       total_skus_analyzed, planned_buy_count, planned_make_count, status, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_mrp_run WHERE tenant_id=$1 ORDER BY run_id DESC LIMIT 50`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.MRPRun, 0)
	for rows.Next() {
		var d domain.MRPRun
		if err := rows.Scan(&d.RunID, &d.RunNo, &d.EntityID, &d.HorizonDays, &d.RunDate,
			&d.TotalSKUsAnalyzed, &d.PlannedBuyCount, &d.PlannedMakeCount, &d.Status, &d.Notes, &d.CreatedBy, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPPlanningDMSRepository) GetMRPRun(ctx context.Context, runID int64) (*domain.MRPRun, error) {
	var d domain.MRPRun
	if err := r.db.QueryRow(ctx, `
		SELECT run_id, run_no, entity_id, horizon_days, TO_CHAR(run_date,'YYYY-MM-DD'),
		       total_skus_analyzed, planned_buy_count, planned_make_count, status, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_mrp_run WHERE run_id=$1 AND tenant_id=$2`, runID, dnaTenantWriteID(ctx)).Scan(
		&d.RunID, &d.RunNo, &d.EntityID, &d.HorizonDays, &d.RunDate,
		&d.TotalSKUsAnalyzed, &d.PlannedBuyCount, &d.PlannedMakeCount, &d.Status, &d.Notes, &d.CreatedBy, &d.CreatedAt); err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `
		SELECT planned_id, run_id, kode_produk, nama_produk, bom_level, order_type,
		       gross_req::float8, on_hand_nettable::float8, open_supply::float8, safety_stock::float8,
		       net_req::float8, planned_qty::float8, TO_CHAR(due_date,'YYYY-MM-DD'), TO_CHAR(release_date,'YYYY-MM-DD'),
		       status, released_doc_type, released_doc_id, released_doc_no
		FROM public.t_mrp_planned_order WHERE run_id=$1 ORDER BY bom_level ASC, release_date ASC, kode_produk ASC`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	d.PlannedOrders = make([]domain.MRPPlannedOrder, 0)
	for rows.Next() {
		var p domain.MRPPlannedOrder
		if err := rows.Scan(&p.PlannedID, &p.RunID, &p.KodeProduk, &p.NamaProduk, &p.BOMLevel, &p.OrderType,
			&p.GrossReq, &p.OnHandNettable, &p.OpenSupply, &p.SafetyStock,
			&p.NetReq, &p.PlannedQty, &p.DueDate, &p.ReleaseDate, &p.Status, &p.ReleasedDocType, &p.ReleasedDocID, &p.ReleasedDocNo); err != nil {
			return nil, err
		}
		d.PlannedOrders = append(d.PlannedOrders, p)
	}
	return &d, rows.Err()
}

func (r *ERPPlanningDMSRepository) ExecuteMRPRun(ctx context.Context, horizonDays int, notes, actor string) (*domain.MRPRun, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityPln(ctx, tID, 0)
	inputs := make(map[string]service.MRPNettingInput)
	defaultDue := time.Now().AddDate(0, 0, horizonDays)

	// 1. Load policies
	pRows, _ := r.db.Query(ctx, `
		SELECT mp.kode_produk, COALESCE(p.nama_produk, mp.kode_produk), mp.lot_rule, mp.moq_qty::float8, mp.foq_qty::float8, mp.safety_stock::float8, mp.lead_time_days, mp.make_or_buy
		FROM public.t_mrp_item_policy mp LEFT JOIN public.t_produk p ON UPPER(BTRIM(p.kode_produk))=UPPER(BTRIM(mp.kode_produk))
		WHERE mp.tenant_id=$1 AND mp.plan_method <> 'MANUAL'`, tID)
	if pRows != nil {
		for pRows.Next() {
			var inp service.MRPNettingInput
			if err := pRows.Scan(&inp.SKU, &inp.Name, &inp.LotRule, &inp.MOQ, &inp.FOQ, &inp.SafetyStock, &inp.LeadTimeDays, &inp.MakeOrBuy); err == nil {
				inp.DueDate = defaultDue
				inputs[inp.SKU] = inp
			}
		}
		pRows.Close()
	}

	// 2. Open SO demand
	dRows, _ := r.db.Query(ctx, `
		SELECT UPPER(BTRIM(si.kode_produk)), COALESCE(si.nama_produk, si.kode_produk), SUM(GREATEST(si.qty_ordered - si.qty_delivered, 0))::float8
		FROM public.t_sls_order_item si JOIN public.t_sls_order so ON so.so_id=si.so_id
		WHERE so.tenant_id=$1 AND so.status IN ('CONFIRMED','PARTIAL_DELIVERED')
		GROUP BY 1,2`, tID)
	if dRows != nil {
		for dRows.Next() {
			var sku, nm string
			var qty float64
			if err := dRows.Scan(&sku, &nm, &qty); err == nil {
				inp, ok := inputs[sku]
				if !ok {
					inp = service.MRPNettingInput{SKU: sku, Name: nm, LotRule: "LFL", LeadTimeDays: 7, MakeOrBuy: "BUY", DueDate: defaultDue}
				}
				inp.GrossReq += qty
				inputs[sku] = inp
			}
		}
		dRows.Close()
	}

	// 3. Nettable warehouse stock only (is_mrp_nettable = TRUE)
	sRows, _ := r.db.Query(ctx, `
		SELECT UPPER(BTRIM(s.kode_produk)), SUM(GREATEST(COALESCE(s.qty_on_hand,0) - COALESCE(s.qty_reserved,0), 0))::float8
		FROM public.t_inv_stock_on_hand s JOIN public.t_inv_warehouse w ON w.warehouse_id=s.warehouse_id
		WHERE COALESCE(w.tenant_id,1)=$1 AND w.is_mrp_nettable = TRUE
		GROUP BY 1`, tID)
	if sRows != nil {
		for sRows.Next() {
			var sku string
			var qty float64
			if err := sRows.Scan(&sku, &qty); err == nil {
				if inp, ok := inputs[sku]; ok {
					inp.OnHandNettable = qty
					inputs[sku] = inp
				}
			}
		}
		sRows.Close()
	}

	// 4. Open PO & WO supply
	woRows, _ := r.db.Query(ctx, `SELECT UPPER(BTRIM(kode_produk)), SUM(GREATEST(qty_planned - qty_completed, 0))::float8 FROM public.t_mfg_work_order WHERE tenant_id=$1 AND status IN ('DRAFT','RELEASED','IN_PROGRESS') GROUP BY 1`, tID)
	if woRows != nil {
		for woRows.Next() {
			var sku string
			var qty float64
			if err := woRows.Scan(&sku, &qty); err == nil {
				if inp, ok := inputs[sku]; ok {
					inp.OpenSupply += qty
					inputs[sku] = inp
				}
			}
		}
		woRows.Close()
	}

	// 5. Active BOM edges
	boms := make(map[string][]service.MRPBOMEdge)
	bRows, _ := r.db.Query(ctx, `
		SELECT UPPER(BTRIM(b.parent_kode_produk)), UPPER(BTRIM(i.component_kode_produk)), i.component_nama_produk,
		       (i.qty_per_base / GREATEST(b.base_qty, 1))::float8, ((i.insheet_pct + i.scrap_pct)/100.0)::float8, i.lead_time_offset_days
		FROM public.t_mfg_bom b JOIN public.t_mfg_bom_item i ON i.bom_id=b.bom_id
		WHERE b.tenant_id=$1 AND b.is_active=TRUE`, tID)
	if bRows != nil {
		for bRows.Next() {
			var pSKU string
			var e service.MRPBOMEdge
			if err := bRows.Scan(&pSKU, &e.ChildSKU, &e.ChildName, &e.QtyPerParent, &e.ScrapFactor, &e.LeadTimeOffsetDays); err == nil {
				boms[pSKU] = append(boms[pSKU], e)
			}
		}
		bRows.Close()
	}

	planned := service.ExplodeMRPNetting(inputs, boms)
	buyCnt, makeCnt := 0, 0
	for _, po := range planned {
		if po.OrderType == "MAKE" {
			makeCnt++
		} else {
			buyCnt++
		}
	}

	var runID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		runNo, err := nextERPDocNo(ctx, tx, tID, "MRP", "MRP")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_mrp_run (run_no, tenant_id, entity_id, horizon_days, total_skus_analyzed, planned_buy_count, planned_make_count, status, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,'COMPLETED',NULLIF($8,''),$9) RETURNING run_id`,
			runNo, tID, entID, horizonDays, len(inputs), buyCnt, makeCnt, notes, actor).Scan(&runID); err != nil {
			return err
		}
		for _, po := range planned {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_mrp_planned_order (
					run_id, kode_produk, nama_produk, bom_level, order_type, gross_req, on_hand_nettable,
					open_supply, safety_stock, net_req, planned_qty, due_date, release_date, status
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::date,$13::date,'PLANNED')`,
				runID, po.KodeProduk, po.NamaProduk, po.BOMLevel, po.OrderType, po.GrossReq, po.OnHandNettable,
				po.OpenSupply, po.SafetyStock, po.NetReq, po.PlannedQty, po.DueDate, po.ReleaseDate); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetMRPRun(ctx, runID)
}

func (r *ERPPlanningDMSRepository) ReleaseMRPPlannedOrder(ctx context.Context, plannedID int64, actor string) (*domain.MRPPlannedOrder, error) {
	tID := dnaTenantWriteID(ctx)
	var out domain.MRPPlannedOrder
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var runID int64
		var sku, nm, oType, dueDate, status string
		var qty float64
		if err := tx.QueryRow(ctx, `
			SELECT p.run_id, p.kode_produk, p.nama_produk, p.order_type, p.planned_qty::float8, TO_CHAR(p.due_date,'YYYY-MM-DD'), p.status
			FROM public.t_mrp_planned_order p JOIN public.t_mrp_run r ON r.run_id=p.run_id
			WHERE p.planned_id=$1 AND r.tenant_id=$2 FOR UPDATE`, plannedID, tID).Scan(&runID, &sku, &nm, &oType, &qty, &dueDate, &status); err != nil {
			return domain.ErrNotFound
		}
		if status != "PLANNED" {
			return fmt.Errorf("%w: planned order sudah %s", domain.ErrInvalidInput, status)
		}
		entID := r.defaultEntityPln(ctx, tID, 0)
		var whID int64
		_ = tx.QueryRow(ctx, `SELECT warehouse_id FROM public.t_inv_warehouse WHERE COALESCE(tenant_id,1)=$1 ORDER BY warehouse_id ASC LIMIT 1`, tID).Scan(&whID)
		var docType, docNo string
		var docID int64
		if oType == "BUY" {
			docType = "PR"
			var err error
			docNo, err = nextERPDocNo(ctx, tx, tID, "PR", "PR")
			if err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_pur_requisition (pr_no, tenant_id, entity_id, warehouse_id, pr_type, pr_date, needed_date, requester_name, department, status, notes, created_by)
				VALUES ($1,$2,$3,$4,'STOCK',CURRENT_DATE,$5::date,$6,'PPIC/MRP','DRAFT','Rilis otomatis dari MRP', $6) RETURNING pr_id`,
				docNo, tID, entID, whID, dueDate, actor).Scan(&docID); err != nil {
				return err
			}
			_, _ = tx.Exec(ctx, `INSERT INTO public.t_pur_requisition_item (pr_id, seq, kode_produk, item_desc, qty_requested) VALUES ($1,1,$2,$3,$4)`, docID, sku, nm, qty)
		} else {
			docType = "WO"
			var err error
			docNo, err = nextERPDocNo(ctx, tx, tID, "WO", "WO")
			if err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_mfg_work_order (wo_no, tenant_id, entity_id, warehouse_id, kode_produk, nama_produk, qty_planned, due_date, status, notes, created_by)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,'DRAFT','Rilis otomatis dari MRP',$9) RETURNING wo_id`,
				docNo, tID, entID, whID, sku, nm, qty, dueDate, actor).Scan(&docID); err != nil {
				return err
			}
		}
		return tx.QueryRow(ctx, `
			UPDATE public.t_mrp_planned_order
			SET status='RELEASED', released_doc_type=$2, released_doc_id=$3, released_doc_no=$4
			WHERE planned_id=$1
			RETURNING planned_id, run_id, kode_produk, nama_produk, bom_level, order_type, gross_req::float8,
			          on_hand_nettable::float8, open_supply::float8, safety_stock::float8, net_req::float8,
			          planned_qty::float8, TO_CHAR(due_date,'YYYY-MM-DD'), TO_CHAR(release_date,'YYYY-MM-DD'),
			          status, released_doc_type, released_doc_id, released_doc_no`,
			plannedID, docType, docID, docNo,
		).Scan(&out.PlannedID, &out.RunID, &out.KodeProduk, &out.NamaProduk, &out.BOMLevel, &out.OrderType,
			&out.GrossReq, &out.OnHandNettable, &out.OpenSupply, &out.SafetyStock, &out.NetReq,
			&out.PlannedQty, &out.DueDate, &out.ReleaseDate, &out.Status, &out.ReleasedDocType, &out.ReleasedDocID, &out.ReleasedDocNo)
	})
	return &out, err
}

func (r *ERPPlanningDMSRepository) GetCRPCapacityHeatmap(ctx context.Context, horizonDays int) ([]domain.CRPCapacityRow, error) {
	rows, err := r.db.Query(ctx, `
		SELECT wc.work_center_id, wc.wc_code, wc.wc_name, wc.department,
		       wc.daily_capacity_hours::float8, wc.efficiency_pct::float8,
		       COALESCE(SUM(op.planned_minutes), 0)::float8 AS load_min,
		       COUNT(op.wo_op_id)::int AS open_ops
		FROM public.t_mfg_work_center wc
		LEFT JOIN public.t_mfg_wo_operation op ON op.work_center_id=wc.work_center_id AND op.status IN ('PENDING','RUNNING')
		WHERE wc.tenant_id=$1 AND wc.is_active=TRUE
		GROUP BY wc.work_center_id ORDER BY wc.wc_code ASC`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.CRPCapacityRow, 0)
	for rows.Next() {
		var row domain.CRPCapacityRow
		var capHr, eff, loadMin float64
		if err := rows.Scan(&row.WorkCenterID, &row.WCCode, &row.WCName, &row.Department, &capHr, &eff, &loadMin, &row.OpenOpsCount); err != nil {
			return nil, err
		}
		row.AvailableHours, row.LoadHours, row.LoadPct, row.Status = service.ComputeCRPLoadPct(loadMin, capHr, eff, horizonDays)
		out = append(out, row)
	}
	return out, rows.Err()
}
