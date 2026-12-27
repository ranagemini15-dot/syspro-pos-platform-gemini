package postgres

import (
	"context"
	"fmt"
	"math"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPMfgQualityRepository struct {
	db *pgxpool.Pool
}

func NewERPMfgQualityRepository(db *pgxpool.Pool) *ERPMfgQualityRepository {
	return &ERPMfgQualityRepository{db: db}
}

func (r *ERPMfgQualityRepository) defaultEntityMq(ctx context.Context, tID, entID int64) int64 {
	if entID > 0 {
		return entID
	}
	var id int64
	_ = r.db.QueryRow(ctx, `SELECT entity_id FROM public.t_org_entity WHERE tenant_id=$1 ORDER BY entity_id ASC LIMIT 1`, tID).Scan(&id)
	if id <= 0 {
		id = 1
	}
	return id
}

// ============================================================================
// PRINTING RATE MASTERS
// ============================================================================

func (r *ERPMfgQualityRepository) ListPrnPapers(ctx context.Context) ([]domain.PrnRatePaper, error) {
	rows, err := r.db.Query(ctx, `SELECT paper_id, paper_code, paper_name, gramasi, plano_size, price_per_kg::float8, price_per_rim::float8, price_per_sheet::float8, is_active, updated_at FROM public.t_prn_rate_paper WHERE tenant_id=$1 ORDER BY paper_code`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrnRatePaper, 0)
	for rows.Next() {
		var d domain.PrnRatePaper
		if err := rows.Scan(&d.PaperID, &d.PaperCode, &d.PaperName, &d.Gramasi, &d.PlanoSize, &d.PricePerKg, &d.PricePerRim, &d.PricePerSheet, &d.IsActive, &d.UpdatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertPrnPaper(ctx context.Context, in domain.PrnRatePaper) (*domain.PrnRatePaper, error) {
	var d domain.PrnRatePaper
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_prn_rate_paper (tenant_id, paper_code, paper_name, gramasi, plano_size, price_per_kg, price_per_rim, price_per_sheet, is_active, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,NOW())
		ON CONFLICT (tenant_id, paper_code) DO UPDATE SET paper_name=EXCLUDED.paper_name, gramasi=EXCLUDED.gramasi, plano_size=EXCLUDED.plano_size, price_per_kg=EXCLUDED.price_per_kg, price_per_rim=EXCLUDED.price_per_rim, price_per_sheet=EXCLUDED.price_per_sheet, updated_at=NOW()
		RETURNING paper_id, paper_code, paper_name, gramasi, plano_size, price_per_kg::float8, price_per_rim::float8, price_per_sheet::float8, is_active, updated_at`,
		dnaTenantWriteID(ctx), in.PaperCode, in.PaperName, in.Gramasi, in.PlanoSize, in.PricePerKg, in.PricePerRim, in.PricePerSheet,
	).Scan(&d.PaperID, &d.PaperCode, &d.PaperName, &d.Gramasi, &d.PlanoSize, &d.PricePerKg, &d.PricePerRim, &d.PricePerSheet, &d.IsActive, &d.UpdatedAt)
	return &d, err
}

func (r *ERPMfgQualityRepository) ListPrnPlates(ctx context.Context) ([]domain.PrnRatePlate, error) {
	rows, err := r.db.Query(ctx, `SELECT plate_id, plate_code, plate_name, plate_cost::float8, print_run_cost::float8, is_active, updated_at FROM public.t_prn_rate_plate WHERE tenant_id=$1 ORDER BY plate_code`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrnRatePlate, 0)
	for rows.Next() {
		var d domain.PrnRatePlate
		if err := rows.Scan(&d.PlateID, &d.PlateCode, &d.PlateName, &d.PlateCost, &d.PrintRunCost, &d.IsActive, &d.UpdatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertPrnPlate(ctx context.Context, in domain.PrnRatePlate) (*domain.PrnRatePlate, error) {
	var d domain.PrnRatePlate
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_prn_rate_plate (tenant_id, plate_code, plate_name, plate_cost, print_run_cost, is_active, updated_at)
		VALUES ($1,$2,$3,$4,$5,TRUE,NOW())
		ON CONFLICT (tenant_id, plate_code) DO UPDATE SET plate_name=EXCLUDED.plate_name, plate_cost=EXCLUDED.plate_cost, print_run_cost=EXCLUDED.print_run_cost, updated_at=NOW()
		RETURNING plate_id, plate_code, plate_name, plate_cost::float8, print_run_cost::float8, is_active, updated_at`,
		dnaTenantWriteID(ctx), in.PlateCode, in.PlateName, in.PlateCost, in.PrintRunCost,
	).Scan(&d.PlateID, &d.PlateCode, &d.PlateName, &d.PlateCost, &d.PrintRunCost, &d.IsActive, &d.UpdatedAt)
	return &d, err
}

func (r *ERPMfgQualityRepository) ListPrnImpositions(ctx context.Context) ([]domain.PrnRateImposition, error) {
	rows, err := r.db.Query(ctx, `SELECT imp_id, imp_code, imp_name, up_count, foil_matras_cost::float8, emboss_matras_cost::float8, is_active FROM public.t_prn_rate_imposition WHERE tenant_id=$1 ORDER BY imp_code`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrnRateImposition, 0)
	for rows.Next() {
		var d domain.PrnRateImposition
		if err := rows.Scan(&d.ImpID, &d.ImpCode, &d.ImpName, &d.UpCount, &d.FoilMatrasCost, &d.EmbossMatrasCost, &d.IsActive); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertPrnImposition(ctx context.Context, in domain.PrnRateImposition) (*domain.PrnRateImposition, error) {
	var d domain.PrnRateImposition
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_prn_rate_imposition (tenant_id, imp_code, imp_name, up_count, foil_matras_cost, emboss_matras_cost, is_active)
		VALUES ($1,$2,$3,$4,$5,$6,TRUE)
		ON CONFLICT (tenant_id, imp_code) DO UPDATE SET imp_name=EXCLUDED.imp_name, up_count=EXCLUDED.up_count, foil_matras_cost=EXCLUDED.foil_matras_cost, emboss_matras_cost=EXCLUDED.emboss_matras_cost
		RETURNING imp_id, imp_code, imp_name, up_count, foil_matras_cost::float8, emboss_matras_cost::float8, is_active`,
		dnaTenantWriteID(ctx), in.ImpCode, in.ImpName, in.UpCount, in.FoilMatrasCost, in.EmbossMatrasCost,
	).Scan(&d.ImpID, &d.ImpCode, &d.ImpName, &d.UpCount, &d.FoilMatrasCost, &d.EmbossMatrasCost, &d.IsActive)
	return &d, err
}

func (r *ERPMfgQualityRepository) ListPrnFinishings(ctx context.Context) ([]domain.PrnRateFinishing, error) {
	rows, err := r.db.Query(ctx, `SELECT fin_id, fin_code, fin_name, fin_type, unit_cost::float8, min_charge::float8, is_active FROM public.t_prn_rate_finishing WHERE tenant_id=$1 ORDER BY fin_code`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrnRateFinishing, 0)
	for rows.Next() {
		var d domain.PrnRateFinishing
		if err := rows.Scan(&d.FinID, &d.FinCode, &d.FinName, &d.FinType, &d.UnitCost, &d.MinCharge, &d.IsActive); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertPrnFinishing(ctx context.Context, in domain.PrnRateFinishing) (*domain.PrnRateFinishing, error) {
	var d domain.PrnRateFinishing
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_prn_rate_finishing (tenant_id, fin_code, fin_name, fin_type, unit_cost, min_charge, is_active)
		VALUES ($1,$2,$3,$4,$5,$6,TRUE)
		ON CONFLICT (tenant_id, fin_code) DO UPDATE SET fin_name=EXCLUDED.fin_name, fin_type=EXCLUDED.fin_type, unit_cost=EXCLUDED.unit_cost, min_charge=EXCLUDED.min_charge
		RETURNING fin_id, fin_code, fin_name, fin_type, unit_cost::float8, min_charge::float8, is_active`,
		dnaTenantWriteID(ctx), in.FinCode, in.FinName, in.FinType, in.UnitCost, in.MinCharge,
	).Scan(&d.FinID, &d.FinCode, &d.FinName, &d.FinType, &d.UnitCost, &d.MinCharge, &d.IsActive)
	return &d, err
}

func (r *ERPMfgQualityRepository) ListPrnBOPBTKL(ctx context.Context) ([]domain.PrnRateBOPBTKL, error) {
	rows, err := r.db.Query(ctx, `SELECT bop_id, rate_code, work_stage, bop_per_unit::float8, btkl_per_unit::float8, insheet_pct::float8, is_active FROM public.t_prn_rate_bop_btkl WHERE tenant_id=$1 ORDER BY rate_code`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrnRateBOPBTKL, 0)
	for rows.Next() {
		var d domain.PrnRateBOPBTKL
		if err := rows.Scan(&d.BOPID, &d.RateCode, &d.WorkStage, &d.BOPPerUnit, &d.BTKLPerUnit, &d.InsheetPct, &d.IsActive); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertPrnBOPBTKL(ctx context.Context, in domain.PrnRateBOPBTKL) (*domain.PrnRateBOPBTKL, error) {
	var d domain.PrnRateBOPBTKL
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_prn_rate_bop_btkl (tenant_id, rate_code, work_stage, bop_per_unit, btkl_per_unit, insheet_pct, is_active)
		VALUES ($1,$2,$3,$4,$5,$6,TRUE)
		ON CONFLICT (tenant_id, rate_code) DO UPDATE SET work_stage=EXCLUDED.work_stage, bop_per_unit=EXCLUDED.bop_per_unit, btkl_per_unit=EXCLUDED.btkl_per_unit, insheet_pct=EXCLUDED.insheet_pct
		RETURNING bop_id, rate_code, work_stage, bop_per_unit::float8, btkl_per_unit::float8, insheet_pct::float8, is_active`,
		dnaTenantWriteID(ctx), in.RateCode, in.WorkStage, in.BOPPerUnit, in.BTKLPerUnit, in.InsheetPct,
	).Scan(&d.BOPID, &d.RateCode, &d.WorkStage, &d.BOPPerUnit, &d.BTKLPerUnit, &d.InsheetPct, &d.IsActive)
	return &d, err
}

func (r *ERPMfgQualityRepository) ListPrnMOQTiers(ctx context.Context) ([]domain.PrnMOQTier, error) {
	rows, err := r.db.Query(ctx, `SELECT tier_id, tier_name, min_qty, max_qty, margin_adj_pct::float8, is_active FROM public.t_prn_moq_tier WHERE tenant_id=$1 ORDER BY min_qty`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.PrnMOQTier, 0)
	for rows.Next() {
		var d domain.PrnMOQTier
		if err := rows.Scan(&d.TierID, &d.TierName, &d.MinQty, &d.MaxQty, &d.MarginAdjPct, &d.IsActive); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertPrnMOQTier(ctx context.Context, in domain.PrnMOQTier) (*domain.PrnMOQTier, error) {
	var d domain.PrnMOQTier
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_prn_moq_tier (tenant_id, tier_name, min_qty, max_qty, margin_adj_pct, is_active)
		VALUES ($1,$2,$3,$4,$5,TRUE)
		RETURNING tier_id, tier_name, min_qty, max_qty, margin_adj_pct::float8, is_active`,
		dnaTenantWriteID(ctx), in.TierName, in.MinQty, in.MaxQty, in.MarginAdjPct,
	).Scan(&d.TierID, &d.TierName, &d.MinQty, &d.MaxQty, &d.MarginAdjPct, &d.IsActive)
	return &d, err
}

// ============================================================================
// BOM ADVANCED, TOOL MASTER, REASON CODES & DOWNTIME PARETO
// ============================================================================

func (r *ERPMfgQualityRepository) ListBOMSubstitutes(ctx context.Context, primary string) ([]domain.MfgBOMSubstitute, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if p := strings.ToUpper(strings.TrimSpace(primary)); p != "" {
		args = append(args, p)
		where = append(where, fmt.Sprintf("primary_kode_produk=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT sub_id, primary_kode_produk, substitute_kode_produk, substitute_nama_produk, conversion_ratio::float8, priority, is_active, created_at
		FROM public.t_mfg_bom_substitute WHERE `+strings.Join(where, " AND ")+` ORDER BY primary_kode_produk, priority`, args...)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.MfgBOMSubstitute, 0)
	for rows.Next() {
		var d domain.MfgBOMSubstitute
		if err := rows.Scan(&d.SubID, &d.PrimaryKodeProduk, &d.SubstituteKodeProduk, &d.SubstituteNamaProduk, &d.ConversionRatio, &d.Priority, &d.IsActive, &d.CreatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertBOMSubstitute(ctx context.Context, in domain.MfgBOMSubstitute, actor string) (*domain.MfgBOMSubstitute, error) {
	var d domain.MfgBOMSubstitute
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_mfg_bom_substitute (tenant_id, primary_kode_produk, substitute_kode_produk, substitute_nama_produk, conversion_ratio, priority, is_active, created_by)
		VALUES ($1,$2,$3,$4,$5,$6,TRUE,$7)
		ON CONFLICT (tenant_id, primary_kode_produk, substitute_kode_produk) DO UPDATE SET
			substitute_nama_produk=EXCLUDED.substitute_nama_produk, conversion_ratio=EXCLUDED.conversion_ratio, priority=EXCLUDED.priority
		RETURNING sub_id, primary_kode_produk, substitute_kode_produk, substitute_nama_produk, conversion_ratio::float8, priority, is_active, created_at`,
		dnaTenantWriteID(ctx), in.PrimaryKodeProduk, in.SubstituteKodeProduk, in.SubstituteNamaProduk, in.ConversionRatio, in.Priority, actor,
	).Scan(&d.SubID, &d.PrimaryKodeProduk, &d.SubstituteKodeProduk, &d.SubstituteNamaProduk, &d.ConversionRatio, &d.Priority, &d.IsActive, &d.CreatedAt)
	return &d, err
}

func (r *ERPMfgQualityRepository) GetBOMWhereUsed(ctx context.Context, kodeProduk string) ([]domain.BOMWhereUsedRow, error) {
	rows, err := r.db.Query(ctx, `
		SELECT b.bom_id, b.bom_code, b.parent_kode_produk, b.parent_nama_produk,
		       bi.qty_per_base::float8, b.base_qty::float8, bi.insheet_pct::float8, bi.scrap_pct::float8
		FROM public.t_mfg_bom_item bi
		JOIN public.t_mfg_bom b ON b.bom_id=bi.bom_id
		WHERE b.tenant_id=$1 AND UPPER(bi.component_kode_produk)=$2
		ORDER BY b.bom_code`, dnaTenantWriteID(ctx), kodeProduk)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.BOMWhereUsedRow, 0)
	for rows.Next() {
		var d domain.BOMWhereUsedRow
		if err := rows.Scan(&d.BOMID, &d.BOMCode, &d.ParentKodeProduk, &d.ParentNamaProduk, &d.QtyPerBase, &d.BaseQty, &d.InsheetPct, &d.ScrapPct); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) SimulateBOMPickList(ctx context.Context, in domain.BOMSimulatePickInput) ([]domain.BOMSimulatedPickRow, error) {
	tID := dnaTenantWriteID(ctx)
	var baseQty float64
	if err := r.db.QueryRow(ctx, `SELECT base_qty::float8 FROM public.t_mfg_bom WHERE bom_id=$1 AND tenant_id=$2`, in.BOMID, tID).Scan(&baseQty); err != nil {
		return nil, domain.ErrNotFound
	}
	if baseQty <= 0 { baseQty = 1 }
	rows, err := r.db.Query(ctx, `
		SELECT bi.component_kode_produk, bi.component_nama_produk, bi.qty_per_base::float8, bi.insheet_pct::float8, bi.scrap_pct::float8,
		       COALESCE((SELECT SUM(qty_on_hand) FROM public.t_inv_stock_on_hand s WHERE s.kode_produk=bi.component_kode_produk AND ($2=0 OR s.warehouse_id=$2)),0)::float8,
		       COALESCE((SELECT string_agg(substitute_kode_produk, ', ' ORDER BY priority) FROM public.t_mfg_bom_substitute sb WHERE sb.tenant_id=$3 AND sb.primary_kode_produk=bi.component_kode_produk AND sb.is_active=TRUE),'')
		FROM public.t_mfg_bom_item bi WHERE bi.bom_id=$1 ORDER BY bi.seq`, in.BOMID, in.WarehouseID, tID)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.BOMSimulatedPickRow, 0)
	for rows.Next() {
		var d domain.BOMSimulatedPickRow
		var qpb, insh, scrap float64
		if err := rows.Scan(&d.ComponentKodeProduk, &d.ComponentNamaProduk, &qpb, &insh, &scrap, &d.QtyOnHand, &d.SubstituteOptions); err != nil { return nil, err }
		req := (in.QtyPlan / baseQty) * qpb * (1 + (insh+scrap)/100.0)
		d.QtyRequired = math.Round(req*1000) / 1000
		if d.QtyOnHand < d.QtyRequired {
			d.QtyShort = math.Round((d.QtyRequired-d.QtyOnHand)*1000) / 1000
			d.Status = "SHORT"
		} else {
			d.Status = "OK"
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) ListMfgTools(ctx context.Context) ([]domain.MfgTool, error) {
	rows, err := r.db.Query(ctx, `
		SELECT t.tool_id, t.tool_code, t.tool_name, t.tool_type, t.work_center_id, COALESCE(wc.wc_code,''), t.usage_count, t.max_usage_limit, t.status, t.updated_at
		FROM public.t_mfg_tool t LEFT JOIN public.t_mfg_work_center wc ON wc.work_center_id=t.work_center_id
		WHERE t.tenant_id=$1 ORDER BY t.tool_code`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.MfgTool, 0)
	for rows.Next() {
		var d domain.MfgTool
		if err := rows.Scan(&d.ToolID, &d.ToolCode, &d.ToolName, &d.ToolType, &d.WorkCenterID, &d.WCCode, &d.UsageCount, &d.MaxUsageLimit, &d.Status, &d.UpdatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertMfgTool(ctx context.Context, in domain.MfgTool) (*domain.MfgTool, error) {
	var d domain.MfgTool
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_mfg_tool (tenant_id, tool_code, tool_name, tool_type, work_center_id, usage_count, max_usage_limit, status, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())
		ON CONFLICT (tenant_id, tool_code) DO UPDATE SET tool_name=EXCLUDED.tool_name, tool_type=EXCLUDED.tool_type, work_center_id=EXCLUDED.work_center_id, usage_count=EXCLUDED.usage_count, max_usage_limit=EXCLUDED.max_usage_limit, status=EXCLUDED.status, updated_at=NOW()
		RETURNING tool_id, tool_code, tool_name, tool_type, work_center_id, usage_count, max_usage_limit, status, updated_at`,
		dnaTenantWriteID(ctx), in.ToolCode, in.ToolName, in.ToolType, in.WorkCenterID, in.UsageCount, in.MaxUsageLimit, in.Status,
	).Scan(&d.ToolID, &d.ToolCode, &d.ToolName, &d.ToolType, &d.WorkCenterID, &d.UsageCount, &d.MaxUsageLimit, &d.Status, &d.UpdatedAt)
	return &d, err
}

func (r *ERPMfgQualityRepository) ListMfgReasonCodes(ctx context.Context, rtype string) ([]domain.MfgReasonCode, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if rt := strings.ToUpper(strings.TrimSpace(rtype)); rt != "" {
		args = append(args, rt)
		where = append(where, fmt.Sprintf("reason_type=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `SELECT reason_id, reason_type, reason_code, category, reason_name, is_active FROM public.t_mfg_reason_code WHERE `+strings.Join(where, " AND ")+` ORDER BY reason_type, reason_code`, args...)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.MfgReasonCode, 0)
	for rows.Next() {
		var d domain.MfgReasonCode
		if err := rows.Scan(&d.ReasonID, &d.ReasonType, &d.ReasonCode, &d.Category, &d.ReasonName, &d.IsActive); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPMfgQualityRepository) UpsertMfgReasonCode(ctx context.Context, in domain.MfgReasonCode) (*domain.MfgReasonCode, error) {
	var d domain.MfgReasonCode
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_mfg_reason_code (tenant_id, reason_type, reason_code, category, reason_name, is_active)
		VALUES ($1,$2,$3,$4,$5,TRUE)
		ON CONFLICT (tenant_id, reason_type, reason_code) DO UPDATE SET category=EXCLUDED.category, reason_name=EXCLUDED.reason_name
		RETURNING reason_id, reason_type, reason_code, category, reason_name, is_active`,
		dnaTenantWriteID(ctx), in.ReasonType, in.ReasonCode, in.Category, in.ReasonName,
	).Scan(&d.ReasonID, &d.ReasonType, &d.ReasonCode, &d.Category, &d.ReasonName, &d.IsActive)
	return &d, err
}

func (r *ERPMfgQualityRepository) GetDowntimePareto(ctx context.Context) ([]domain.DowntimeParetoRow, error) {
	rows, err := r.db.Query(ctx, `
		SELECT COALESCE(NULLIF(BTRIM(downtime_reason),''), 'Lain-lain') AS reason,
		       COUNT(*)::int, COALESCE(SUM(downtime_minutes),0)::float8
		FROM public.t_mfg_shopfloor_log
		WHERE tenant_id=$1 AND downtime_minutes > 0
		GROUP BY 1`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	raw := make([]domain.DowntimeParetoRow, 0)
	for rows.Next() {
		var d domain.DowntimeParetoRow
		if err := rows.Scan(&d.Reason, &d.EventsCount, &d.TotalMinutes); err != nil { return nil, err }
		raw = append(raw, d)
	}
	if err := rows.Err(); err != nil { return nil, err }
	return service.BuildDowntimePareto(raw), nil
}
