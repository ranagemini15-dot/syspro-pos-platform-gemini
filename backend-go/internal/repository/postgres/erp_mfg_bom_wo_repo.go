package postgres

import (
	"context"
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

type ERPManufacturingRepository struct {
	db *pgxpool.Pool
}

func NewERPManufacturingRepository(db *pgxpool.Pool) *ERPManufacturingRepository {
	return &ERPManufacturingRepository{db: db}
}

func (r *ERPManufacturingRepository) defaultEntityMfg(ctx context.Context, tenantID, req int64) int64 {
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

// --- BOM ---

func (r *ERPManufacturingRepository) ListBOMs(ctx context.Context) ([]domain.MfgBOM, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("b.tenant_id = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT b.bom_id, b.bom_code, b.tenant_id, b.entity_id, b.parent_kode_produk, b.parent_nama_produk,
		       b.bom_version, b.base_qty::float8, b.yield_pct::float8, b.is_active, COALESCE(b.notes,''),
		       COALESCE((SELECT COUNT(*)::int FROM public.t_mfg_bom_item i WHERE i.bom_id=b.bom_id),0), b.created_at
		FROM public.t_mfg_bom b WHERE `+strings.Join(where, " AND ")+` ORDER BY b.bom_id DESC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.MfgBOM, 0)
	for rows.Next() {
		var d domain.MfgBOM
		if err := rows.Scan(&d.BOMID, &d.BOMCode, &d.TenantID, &d.EntityID, &d.ParentKodeProduk, &d.ParentNamaProduk,
			&d.BOMVersion, &d.BaseQty, &d.YieldPct, &d.IsActive, &d.Notes, &d.ItemCount, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPManufacturingRepository) GetBOM(ctx context.Context, bomID int64) (*domain.MfgBOM, error) {
	var d domain.MfgBOM
	if err := r.db.QueryRow(ctx, `
		SELECT bom_id, bom_code, tenant_id, entity_id, parent_kode_produk, parent_nama_produk,
		       bom_version, base_qty::float8, yield_pct::float8, is_active, COALESCE(notes,''), created_at
		FROM public.t_mfg_bom WHERE bom_id=$1 AND tenant_id=$2`, bomID, dnaTenantWriteID(ctx)).Scan(
		&d.BOMID, &d.BOMCode, &d.TenantID, &d.EntityID, &d.ParentKodeProduk, &d.ParentNamaProduk,
		&d.BOMVersion, &d.BaseQty, &d.YieldPct, &d.IsActive, &d.Notes, &d.CreatedAt); err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `
		SELECT bom_item_id, bom_id, seq, component_kode_produk, component_nama_produk, qty_per_base::float8,
		       insheet_pct::float8, scrap_pct::float8, lead_time_offset_days, is_phantom, op_seq, COALESCE(notes,'')
		FROM public.t_mfg_bom_item WHERE bom_id=$1 ORDER BY seq ASC`, bomID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	d.Items = make([]domain.MfgBOMItem, 0)
	for rows.Next() {
		var it domain.MfgBOMItem
		if err := rows.Scan(&it.BOMItemID, &it.BOMID, &it.Seq, &it.ComponentKodeProduk, &it.ComponentNamaProduk, &it.QtyPerBase,
			&it.InsheetPct, &it.ScrapPct, &it.LeadTimeOffsetDays, &it.IsPhantom, &it.OpSeq, &it.Notes); err != nil {
			return nil, err
		}
		d.Items = append(d.Items, it)
	}
	d.ItemCount = len(d.Items)
	return &d, rows.Err()
}

func (r *ERPManufacturingRepository) CreateBOM(ctx context.Context, in domain.MfgBOMCreateInput, actor string) (*domain.MfgBOM, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityMfg(ctx, tID, in.EntityID)
	var bomID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		code := strings.ToUpper(strings.TrimSpace(in.BOMCode))
		if code == "" {
			var err error
			code, err = nextERPDocNo(ctx, tx, tID, "BOM", "BOM")
			if err != nil {
				return err
			}
		}
		var parentName string
		_ = tx.QueryRow(ctx, `SELECT COALESCE(nama_produk, kode_produk) FROM public.t_produk WHERE UPPER(BTRIM(kode_produk))=$1 LIMIT 1`, in.ParentKodeProduk).Scan(&parentName)
		if parentName == "" {
			parentName = in.ParentKodeProduk
		}
		ver := strings.TrimSpace(in.BOMVersion)
		if ver == "" {
			ver = "1.0"
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_mfg_bom (bom_code, tenant_id, entity_id, parent_kode_produk, parent_nama_produk, bom_version, base_qty, yield_pct, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''),$10) RETURNING bom_id`,
			code, tID, entID, in.ParentKodeProduk, parentName, ver, in.BaseQty, in.YieldPct, in.Notes, actor).Scan(&bomID); err != nil {
			return err
		}
		for i, it := range in.Items {
			sku := strings.ToUpper(strings.TrimSpace(it.ComponentKodeProduk))
			if sku == "" || it.QtyPerBase <= 0 {
				continue
			}
			var nm string
			_ = tx.QueryRow(ctx, `SELECT COALESCE(nama_produk, kode_produk) FROM public.t_produk WHERE UPPER(BTRIM(kode_produk))=$1 LIMIT 1`, sku).Scan(&nm)
			if nm == "" {
				nm = sku
			}
			opSeq := it.OpSeq
			if opSeq <= 0 {
				opSeq = 10
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_mfg_bom_item (bom_id, seq, component_kode_produk, component_nama_produk, qty_per_base, insheet_pct, scrap_pct, lead_time_offset_days, is_phantom, op_seq, notes)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULLIF($11,''))`,
				bomID, i+1, sku, nm, it.QtyPerBase, it.InsheetPct, it.ScrapPct, it.LeadTimeOffsetDays, it.IsPhantom, opSeq, it.Notes); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetBOM(ctx, bomID)
}

// --- Work Center & Routing ---

func (r *ERPManufacturingRepository) ListWorkCenters(ctx context.Context) ([]domain.MfgWorkCenter, error) {
	rows, err := r.db.Query(ctx, `
		SELECT work_center_id, entity_id, wc_code, wc_name, department,
		       labor_rate_per_hour::float8, machine_bop_rate_per_hour::float8, daily_capacity_hours::float8, efficiency_pct::float8, is_active
		FROM public.t_mfg_work_center WHERE tenant_id=$1 ORDER BY wc_code ASC`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.MfgWorkCenter, 0)
	for rows.Next() {
		var w domain.MfgWorkCenter
		if err := rows.Scan(&w.WorkCenterID, &w.EntityID, &w.WCCode, &w.WCName, &w.Department,
			&w.LaborRatePerHour, &w.MachineBOPRatePerHr, &w.DailyCapacityHours, &w.EfficiencyPct, &w.IsActive); err != nil {
			return nil, err
		}
		out = append(out, w)
	}
	return out, rows.Err()
}

func (r *ERPManufacturingRepository) UpsertWorkCenter(ctx context.Context, in domain.MfgWorkCenterUpsertInput, _ string) (*domain.MfgWorkCenter, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityMfg(ctx, tID, in.EntityID)
	capHr := in.DailyCapacityHours
	if capHr <= 0 {
		capHr = 8
	}
	eff := in.EfficiencyPct
	if eff <= 0 {
		eff = 85
	}
	dept := strings.TrimSpace(in.Department)
	if dept == "" {
		dept = "Produksi"
	}
	var w domain.MfgWorkCenter
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_mfg_work_center (tenant_id, entity_id, wc_code, wc_name, department, labor_rate_per_hour, machine_bop_rate_per_hour, daily_capacity_hours, efficiency_pct)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
		ON CONFLICT (tenant_id, wc_code) DO UPDATE
		SET wc_name=EXCLUDED.wc_name, department=EXCLUDED.department, labor_rate_per_hour=EXCLUDED.labor_rate_per_hour,
		    machine_bop_rate_per_hour=EXCLUDED.machine_bop_rate_per_hour, daily_capacity_hours=EXCLUDED.daily_capacity_hours,
		    efficiency_pct=EXCLUDED.efficiency_pct, updated_at=NOW()
		RETURNING work_center_id, entity_id, wc_code, wc_name, department,
		          labor_rate_per_hour::float8, machine_bop_rate_per_hour::float8, daily_capacity_hours::float8, efficiency_pct::float8, is_active`,
		tID, entID, in.WCCode, in.WCName, dept, in.LaborRatePerHour, in.MachineBOPRatePerHr, capHr, eff,
	).Scan(&w.WorkCenterID, &w.EntityID, &w.WCCode, &w.WCName, &w.Department,
		&w.LaborRatePerHour, &w.MachineBOPRatePerHr, &w.DailyCapacityHours, &w.EfficiencyPct, &w.IsActive)
	return &w, err
}

func (r *ERPManufacturingRepository) ListRoutings(ctx context.Context) ([]domain.MfgRouting, error) {
	rows, err := r.db.Query(ctx, `SELECT routing_id, routing_code, routing_name, kode_produk, is_active FROM public.t_mfg_routing WHERE tenant_id=$1 ORDER BY routing_id DESC`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.MfgRouting, 0)
	for rows.Next() {
		var rt domain.MfgRouting
		if err := rows.Scan(&rt.RoutingID, &rt.RoutingCode, &rt.RoutingName, &rt.KodeProduk, &rt.IsActive); err != nil {
			return nil, err
		}
		out = append(out, rt)
	}
	return out, rows.Err()
}

func (r *ERPManufacturingRepository) CreateRouting(ctx context.Context, in domain.MfgRoutingCreateInput, _ string) (*domain.MfgRouting, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityMfg(ctx, tID, in.EntityID)
	var rt domain.MfgRouting
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_mfg_routing (tenant_id, entity_id, routing_code, routing_name, kode_produk)
			VALUES ($1,$2,$3,$4,$5) RETURNING routing_id, routing_code, routing_name, kode_produk, is_active`,
			tID, entID, in.RoutingCode, in.RoutingName, strings.ToUpper(strings.TrimSpace(in.KodeProduk)),
		).Scan(&rt.RoutingID, &rt.RoutingCode, &rt.RoutingName, &rt.KodeProduk, &rt.IsActive); err != nil {
			return err
		}
		for i, op := range in.Ops {
			opSeq := op.OpSeq
			if opSeq <= 0 {
				opSeq = (i + 1) * 10
			}
			ideal := op.IdealRatePerHour
			if ideal <= 0 {
				ideal = 100
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_mfg_routing_op (routing_id, op_seq, work_center_id, op_name, setup_minutes, run_minutes_per_unit, ideal_rate_per_hour)
				VALUES ($1,$2,$3,$4,$5,$6,$7)`, rt.RoutingID, opSeq, op.WorkCenterID, op.OpName, op.SetupMinutes, op.RunMinutesPerUnit, ideal); err != nil {
				return err
			}
		}
		return nil
	})
	return &rt, err
}

// --- Work Orders (WO -> WOCI -> WOR) ---

func (r *ERPManufacturingRepository) ListWorkOrders(ctx context.Context, status string) ([]domain.MfgWorkOrder, error) {
	where := []string{"wo.tenant_id = $1"}
	args := []any{dnaTenantWriteID(ctx)}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("wo.status = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT wo.wo_id, wo.wo_no, wo.entity_id, wo.warehouse_id, COALESCE(w.warehouse_name,''),
		       wo.bom_id, wo.routing_id, wo.kode_produk, wo.nama_produk,
		       wo.qty_planned::float8, wo.qty_completed::float8, wo.qty_scrapped::float8,
		       TO_CHAR(wo.start_date,'YYYY-MM-DD'), TO_CHAR(wo.due_date,'YYYY-MM-DD'),
		       wo.std_material_cost::float8, wo.actual_material_cost::float8, wo.actual_labor_bop_cost::float8, wo.wip_variance_cost::float8,
		       wo.status, wo.journal_id, COALESCE(wo.notes,''), COALESCE(wo.created_by,''), wo.created_at
		FROM public.t_mfg_work_order wo
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id=wo.warehouse_id
		WHERE `+strings.Join(where, " AND ")+` ORDER BY wo.wo_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.MfgWorkOrder, 0)
	for rows.Next() {
		var d domain.MfgWorkOrder
		if err := rows.Scan(&d.WOID, &d.WONo, &d.EntityID, &d.WarehouseID, &d.WarehouseName,
			&d.BOMID, &d.RoutingID, &d.KodeProduk, &d.NamaProduk,
			&d.QtyPlanned, &d.QtyCompleted, &d.QtyScrapped, &d.StartDate, &d.DueDate,
			&d.StdMaterialCost, &d.ActualMaterialCost, &d.ActualLaborBOPCost, &d.WIPVarianceCost,
			&d.Status, &d.JournalID, &d.Notes, &d.CreatedBy, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPManufacturingRepository) GetWorkOrder(ctx context.Context, woID int64) (*domain.MfgWorkOrder, error) {
	var d domain.MfgWorkOrder
	if err := r.db.QueryRow(ctx, `
		SELECT wo.wo_id, wo.wo_no, wo.entity_id, wo.warehouse_id, COALESCE(w.warehouse_name,''),
		       wo.bom_id, wo.routing_id, wo.kode_produk, wo.nama_produk,
		       wo.qty_planned::float8, wo.qty_completed::float8, wo.qty_scrapped::float8,
		       TO_CHAR(wo.start_date,'YYYY-MM-DD'), TO_CHAR(wo.due_date,'YYYY-MM-DD'),
		       wo.std_material_cost::float8, wo.actual_material_cost::float8, wo.actual_labor_bop_cost::float8, wo.wip_variance_cost::float8,
		       wo.status, wo.journal_id, COALESCE(wo.notes,''), COALESCE(wo.created_by,''), wo.created_at
		FROM public.t_mfg_work_order wo
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id=wo.warehouse_id
		WHERE wo.wo_id=$1 AND wo.tenant_id=$2`, woID, dnaTenantWriteID(ctx)).Scan(
		&d.WOID, &d.WONo, &d.EntityID, &d.WarehouseID, &d.WarehouseName,
		&d.BOMID, &d.RoutingID, &d.KodeProduk, &d.NamaProduk,
		&d.QtyPlanned, &d.QtyCompleted, &d.QtyScrapped, &d.StartDate, &d.DueDate,
		&d.StdMaterialCost, &d.ActualMaterialCost, &d.ActualLaborBOPCost, &d.WIPVarianceCost,
		&d.Status, &d.JournalID, &d.Notes, &d.CreatedBy, &d.CreatedAt); err != nil {
		return nil, domain.ErrNotFound
	}
	mRows, _ := r.db.Query(ctx, `SELECT wo_mat_id, seq, component_kode_produk, component_nama_produk, qty_required::float8, qty_issued::float8, unit_cost::float8, total_cost::float8, batch_no FROM public.t_mfg_wo_material WHERE wo_id=$1 ORDER BY seq ASC`, woID)
	if mRows != nil {
		defer mRows.Close()
		for mRows.Next() {
			var m domain.MfgWOMaterial
			if err := mRows.Scan(&m.WOMatID, &m.Seq, &m.ComponentKodeProduk, &m.ComponentNamaProduk, &m.QtyRequired, &m.QtyIssued, &m.UnitCost, &m.TotalCost, &m.BatchNo); err == nil {
				d.Materials = append(d.Materials, m)
			}
		}
	}
	oRows, _ := r.db.Query(ctx, `
		SELECT o.wo_op_id, o.op_seq, o.work_center_id, COALESCE(wc.wc_code,''), o.op_name,
		       o.planned_minutes::float8, o.actual_minutes::float8, o.downtime_minutes::float8, o.qty_good::float8, o.qty_defect::float8, o.status
		FROM public.t_mfg_wo_operation o LEFT JOIN public.t_mfg_work_center wc ON wc.work_center_id=o.work_center_id
		WHERE o.wo_id=$1 ORDER BY o.op_seq ASC`, woID)
	if oRows != nil {
		defer oRows.Close()
		for oRows.Next() {
			var o domain.MfgWOOperation
			if err := oRows.Scan(&o.WOOpID, &o.OpSeq, &o.WorkCenterID, &o.WCCode, &o.OpName, &o.PlannedMinutes, &o.ActualMinutes, &o.DowntimeMinutes, &o.QtyGood, &o.QtyDefect, &o.Status); err == nil {
				d.Operations = append(d.Operations, o)
			}
		}
	}
	return &d, nil
}

func (r *ERPManufacturingRepository) CreateWorkOrder(ctx context.Context, in domain.MfgWOCreateInput, actor string) (*domain.MfgWorkOrder, error) {
	tID := dnaTenantWriteID(ctx)
	var woID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		if err := tx.QueryRow(ctx, `SELECT COALESCE(entity_id,1) FROM public.t_inv_warehouse WHERE warehouse_id=$1`, in.WarehouseID).Scan(&entID); err != nil {
			return domain.ErrNotFound
		}
		var nm string
		_ = tx.QueryRow(ctx, `SELECT COALESCE(nama_produk, kode_produk) FROM public.t_produk WHERE UPPER(BTRIM(kode_produk))=$1 LIMIT 1`, in.KodeProduk).Scan(&nm)
		if nm == "" {
			nm = in.KodeProduk
		}
		sDate, dDate := strings.TrimSpace(in.StartDate), strings.TrimSpace(in.DueDate)
		if sDate == "" {
			sDate = time.Now().Format("2006-01-02")
		}
		if dDate == "" {
			dDate = sDate
		}
		woNo, err := nextERPDocNo(ctx, tx, tID, "WO", "WO")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_mfg_work_order (wo_no, tenant_id, entity_id, warehouse_id, bom_id, routing_id, kode_produk, nama_produk, qty_planned, start_date, due_date, status, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11::date,'DRAFT',NULLIF($12,''),$13) RETURNING wo_id`,
			woNo, tID, entID, in.WarehouseID, in.BOMID, in.RoutingID, in.KodeProduk, nm, in.QtyPlanned, sDate, dDate, in.Notes, actor).Scan(&woID); err != nil {
			return err
		}
		stdMat := 0.0
		if in.BOMID != nil && *in.BOMID > 0 {
			var baseQty, yieldPct float64
			if err := tx.QueryRow(ctx, `SELECT base_qty::float8, yield_pct::float8 FROM public.t_mfg_bom WHERE bom_id=$1`, *in.BOMID).Scan(&baseQty, &yieldPct); err == nil {
				rows, _ := tx.Query(ctx, `SELECT seq, component_kode_produk, component_nama_produk, qty_per_base::float8, insheet_pct::float8, scrap_pct::float8 FROM public.t_mfg_bom_item WHERE bom_id=$1 ORDER BY seq ASC`, *in.BOMID)
				type bi struct {
					seq                int
					sku, nm            string
					q, insh, scrp      float64
				}
				bis := make([]bi, 0)
				if rows != nil {
					for rows.Next() {
						var b bi
						if err := rows.Scan(&b.seq, &b.sku, &b.nm, &b.q, &b.insh, &b.scrp); err == nil {
							bis = append(bis, b)
						}
					}
					rows.Close()
				}
				for _, b := range bis {
					qtyReq := service.ComputeBOMMaterialQty(in.QtyPlanned, baseQty, yieldPct, b.q, b.insh, b.scrp)
					var cost float64
					_ = tx.QueryRow(ctx, `SELECT COALESCE(hpp,0)::float8 FROM public.t_produk WHERE UPPER(BTRIM(kode_produk))=$1 LIMIT 1`, b.sku).Scan(&cost)
					lineCost := math.Round(qtyReq*cost*100) / 100
					stdMat += lineCost
					_, _ = tx.Exec(ctx, `INSERT INTO public.t_mfg_wo_material (wo_id, seq, component_kode_produk, component_nama_produk, qty_required, unit_cost, total_cost) VALUES ($1,$2,$3,$4,$5,$6,$7)`, woID, b.seq, b.sku, b.nm, qtyReq, cost, lineCost)
				}
			}
		}
		if in.RoutingID != nil && *in.RoutingID > 0 {
			oRows, _ := tx.Query(ctx, `SELECT op_seq, work_center_id, op_name, setup_minutes::float8, run_minutes_per_unit::float8 FROM public.t_mfg_routing_op WHERE routing_id=$1 ORDER BY op_seq ASC`, *in.RoutingID)
			if oRows != nil {
				type ro struct {
					seq        int
					wcID       int64
					nm         string
					setup, run float64
				}
				ros := make([]ro, 0)
				for oRows.Next() {
					var o ro
					if err := oRows.Scan(&o.seq, &o.wcID, &o.nm, &o.setup, &o.run); err == nil {
						ros = append(ros, o)
					}
				}
				oRows.Close()
				for _, o := range ros {
					planMin := math.Round((o.setup+(o.run*in.QtyPlanned))*100) / 100
					_, _ = tx.Exec(ctx, `INSERT INTO public.t_mfg_wo_operation (wo_id, op_seq, work_center_id, op_name, planned_minutes) VALUES ($1,$2,$3,$4,$5)`, woID, o.seq, o.wcID, o.nm, planMin)
				}
			}
		}
		_, err = tx.Exec(ctx, `UPDATE public.t_mfg_work_order SET std_material_cost=$2 WHERE wo_id=$1`, woID, math.Round(stdMat*100)/100)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetWorkOrder(ctx, woID)
}

func (r *ERPManufacturingRepository) ReleaseWorkOrder(ctx context.Context, woID int64, _ string) (*domain.MfgWorkOrder, error) {
	ct, err := r.db.Exec(ctx, `UPDATE public.t_mfg_work_order SET status='RELEASED', updated_at=NOW() WHERE wo_id=$1 AND tenant_id=$2 AND status='DRAFT'`, woID, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: hanya WO DRAFT yang dapat dirilis", domain.ErrInvalidInput)
	}
	return r.GetWorkOrder(ctx, woID)
}

func (r *ERPManufacturingRepository) IssueWOMaterials(ctx context.Context, woID int64, _ string) (*domain.MfgWorkOrder, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID, whID int64
		var status string
		if err := tx.QueryRow(ctx, `SELECT entity_id, warehouse_id, status FROM public.t_mfg_work_order WHERE wo_id=$1 AND tenant_id=$2 FOR UPDATE`, woID, tID).Scan(&entID, &whID, &status); err != nil {
			return domain.ErrNotFound
		}
		if status != "RELEASED" && status != "IN_PROGRESS" {
			return fmt.Errorf("%w: WO harus RELEASED sebelum issue bahan", domain.ErrInvalidInput)
		}
		rows, _ := tx.Query(ctx, `SELECT wo_mat_id, component_kode_produk, qty_required::float8, qty_issued::float8, unit_cost::float8, batch_no FROM public.t_mfg_wo_material WHERE wo_id=$1`, woID)
		type mr struct {
			id              int64
			sku, batch      string
			req, iss, cost  float64
		}
		mrs := make([]mr, 0)
		if rows != nil {
			for rows.Next() {
				var m mr
				if err := rows.Scan(&m.id, &m.sku, &m.req, &m.iss, &m.cost, &m.batch); err == nil {
					mrs = append(mrs, m)
				}
			}
			rows.Close()
		}
		actMat := 0.0
		for _, m := range mrs {
			rem := m.req - m.iss
			if rem > 0 {
				if err := adjustStockAndLotTx(ctx, tx, tID, entID, whID, nil, m.sku, m.batch, -rem, m.cost); err != nil {
					return err
				}
				_, _ = tx.Exec(ctx, `UPDATE public.t_mfg_wo_material SET qty_issued=qty_required WHERE wo_mat_id=$1`, m.id)
			}
			actMat += m.req * m.cost
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_mfg_work_order SET status='IN_PROGRESS', actual_material_cost=$2, updated_at=NOW() WHERE wo_id=$1`, woID, math.Round(actMat*100)/100)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetWorkOrder(ctx, woID)
}

func (r *ERPManufacturingRepository) ReceiveWOOutput(ctx context.Context, woID int64, in domain.MfgWOReceiveInput, actor string) (*domain.MfgWorkOrder, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID, whID int64
		var woNo, sku, status string
		var qtyPlan, qtyComp, qtyScrap, actMat, stdMat, actLabor float64
		if err := tx.QueryRow(ctx, `
			SELECT entity_id, warehouse_id, wo_no, kode_produk, status, qty_planned::float8, qty_completed::float8, qty_scrapped::float8,
			       actual_material_cost::float8, std_material_cost::float8, actual_labor_bop_cost::float8
			FROM public.t_mfg_work_order WHERE wo_id=$1 AND tenant_id=$2 FOR UPDATE`, woID, tID).Scan(
			&entID, &whID, &woNo, &sku, &status, &qtyPlan, &qtyComp, &qtyScrap, &actMat, &stdMat, &actLabor); err != nil {
			return domain.ErrNotFound
		}
		if status == "COMPLETED" || status == "CLOSED" || status == "CANCELLED" {
			return fmt.Errorf("%w: WO berstatus %s tidak dapat menerima hasil lagi", domain.ErrInvalidInput, status)
		}
		totalCost := actMat + actLabor
		if totalCost <= 0 {
			totalCost = stdMat
		}
		unitFG := 0.0
		if qtyPlan > 0 {
			unitFG = math.Round((totalCost/qtyPlan)*100) / 100
		}
		if in.QtyGood > 0 {
			if err := adjustStockAndLotTx(ctx, tx, tID, entID, whID, nil, sku, strings.TrimSpace(in.BatchNo), in.QtyGood, unitFG); err != nil {
				return err
			}
		}
		newComp := qtyComp + in.QtyGood
		newScrap := qtyScrap + in.QtyScrapped
		newStatus := "IN_PROGRESS"
		if newComp >= qtyPlan {
			newStatus = "COMPLETED"
		}
		variance := math.Round((actMat-stdMat)*100) / 100

		var journalID *int64
		fgVal := math.Round(in.QtyGood*unitFG*100) / 100
		if fgVal >= 0.01 {
			var periodID, invAccID, wipAccID int64
			_ = tx.QueryRow(ctx, `SELECT period_id FROM public.t_acc_period WHERE tenant_id=$1 AND entity_id=$2 AND status='OPEN' ORDER BY fiscal_year DESC, period_month DESC LIMIT 1`, tID, entID).Scan(&periodID)
			_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id=$1 AND entity_id=$2 AND posting_key='INV_ACCT' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&invAccID)
			_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id=$1 AND entity_id=$2 AND posting_key='WO_WIPACC' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&wipAccID)
			if periodID > 0 && invAccID > 0 && wipAccID > 0 && invAccID != wipAccID {
				var jID int64
				if err := tx.QueryRow(ctx, `
					INSERT INTO public.t_acc_journal_entry (
						journal_no, tenant_id, entity_id, period_id, journal_date, posting_date,
						journal_type, source_module, source_doc_id, source_doc_no, status,
						total_debit, total_credit, description, idempotency_key, created_by, posted_by, posted_at
					) VALUES ($1,$2,$3,$4,CURRENT_DATE,NOW(),'ADJUSTMENT','WO_RECEIVE',$5,$6,'POSTED',$7,$7,$8,$9,$10,$10,NOW())
					RETURNING journal_id`,
					"JRN-WOR-"+woNo, tID, entID, periodID, fmt.Sprintf("%d", woID), woNo,
					fgVal, fmt.Sprintf("Penerimaan Barang Jadi WO %s", woNo), fmt.Sprintf("WOR-%d-%.0f", woID, newComp), actor,
				).Scan(&jID); err == nil && jID > 0 {
					_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id,line_no,account_id,debit,credit,memo) VALUES ($1,1,$2,$4,0,'Finished Goods WO'),($1,2,$3,0,$4,'WIP Release WO')`, jID, invAccID, wipAccID, fgVal)
					journalID = &jID
				}
			}
		}

		_, err := tx.Exec(ctx, `
			UPDATE public.t_mfg_work_order
			SET qty_completed=$2, qty_scrapped=$3, wip_variance_cost=$4, status=$5,
			    journal_id=COALESCE($6, journal_id), updated_at=NOW()
			WHERE wo_id=$1`, woID, newComp, newScrap, variance, newStatus, journalID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetWorkOrder(ctx, woID)
}
