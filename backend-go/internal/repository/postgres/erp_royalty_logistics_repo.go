package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// ============================================================================
// ROYALTI & INSENTIF PENJUALAN
// ============================================================================

func (r *ERPCommercialGrowthRepository) ListRoyaltyRules(ctx context.Context) ([]domain.SlsRoyaltyRule, error) {
	rows, err := r.db.Query(ctx, `SELECT rule_id, author_name, kode_produk, calc_basis, rate_value::float8, is_active FROM public.t_sls_royalty_rule WHERE tenant_id=$1 ORDER BY author_name, kode_produk`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.SlsRoyaltyRule, 0)
	for rows.Next() {
		var d domain.SlsRoyaltyRule
		if err := rows.Scan(&d.RuleID, &d.AuthorName, &d.KodeProduk, &d.CalcBasis, &d.RateValue, &d.IsActive); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) UpsertRoyaltyRule(ctx context.Context, in domain.SlsRoyaltyRule) (*domain.SlsRoyaltyRule, error) {
	var d domain.SlsRoyaltyRule
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_sls_royalty_rule (tenant_id, author_name, kode_produk, calc_basis, rate_value, is_active, updated_at)
		VALUES ($1,$2,$3,$4,$5,TRUE,NOW())
		ON CONFLICT (tenant_id, author_name, kode_produk) DO UPDATE SET calc_basis=EXCLUDED.calc_basis, rate_value=EXCLUDED.rate_value, updated_at=NOW()
		RETURNING rule_id, author_name, kode_produk, calc_basis, rate_value::float8, is_active`,
		dnaTenantWriteID(ctx), in.AuthorName, in.KodeProduk, in.CalcBasis, in.RateValue,
	).Scan(&d.RuleID, &d.AuthorName, &d.KodeProduk, &d.CalcBasis, &d.RateValue, &d.IsActive)
	return &d, err
}

func (r *ERPCommercialGrowthRepository) ListRoyaltyRuns(ctx context.Context) ([]domain.SlsRoyaltyRun, error) {
	rows, err := r.db.Query(ctx, `SELECT run_id, run_no, entity_id, period_ym, total_sales_basis::float8, total_royalty::float8, status, COALESCE(approved_by,''), COALESCE(created_by,''), created_at FROM public.t_sls_royalty_run WHERE tenant_id=$1 ORDER BY run_id DESC LIMIT 60`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.SlsRoyaltyRun, 0)
	for rows.Next() {
		var d domain.SlsRoyaltyRun
		if err := rows.Scan(&d.RunID, &d.RunNo, &d.EntityID, &d.PeriodYM, &d.TotalSalesBasis, &d.TotalRoyalty, &d.Status, &d.ApprovedBy, &d.CreatedBy, &d.CreatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) GetRoyaltyRun(ctx context.Context, runID int64) (*domain.SlsRoyaltyRun, error) {
	var d domain.SlsRoyaltyRun
	if err := r.db.QueryRow(ctx, `SELECT run_id, run_no, entity_id, period_ym, total_sales_basis::float8, total_royalty::float8, status, COALESCE(approved_by,''), COALESCE(created_by,''), created_at FROM public.t_sls_royalty_run WHERE run_id=$1 AND tenant_id=$2`, runID, dnaTenantWriteID(ctx)).Scan(
		&d.RunID, &d.RunNo, &d.EntityID, &d.PeriodYM, &d.TotalSalesBasis, &d.TotalRoyalty, &d.Status, &d.ApprovedBy, &d.CreatedBy, &d.CreatedAt); err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `SELECT line_id, run_id, author_name, kode_produk, qty_sold::float8, sales_amount::float8, calc_basis, rate_value::float8, royalty_amount::float8 FROM public.t_sls_royalty_line WHERE run_id=$1 ORDER BY line_id`, runID)
	if err != nil { return nil, err }
	defer rows.Close()
	d.Lines = make([]domain.SlsRoyaltyLine, 0)
	for rows.Next() {
		var l domain.SlsRoyaltyLine
		if err := rows.Scan(&l.LineID, &l.RunID, &l.AuthorName, &l.KodeProduk, &l.QtySold, &l.SalesAmount, &l.CalcBasis, &l.RateValue, &l.RoyaltyAmount); err != nil { return nil, err }
		d.Lines = append(d.Lines, l)
	}
	return &d, rows.Err()
}

func (r *ERPCommercialGrowthRepository) GenerateRoyaltyRun(ctx context.Context, entityID int64, periodYM, actor string) (*domain.SlsRoyaltyRun, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityCg(ctx, tID, entityID)
	var runID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "RYL", "RYL")
		if err != nil { return err }
		rules, err := r.ListRoyaltyRules(ctx)
		if err != nil { return err }
		lines := make([]domain.SlsRoyaltyLine, 0, len(rules))
		totSales, totRoy := 0.0, 0.0
		for _, rl := range rules {
			if !rl.IsActive { continue }
			var qty, sales float64
			_ = tx.QueryRow(ctx, `
				SELECT COALESCE(SUM(oi.qty_ordered),0)::float8, COALESCE(SUM(oi.line_total),0)::float8
				FROM public.t_sls_order_item oi
				JOIN public.t_sls_order o ON o.so_id = oi.so_id
				WHERE o.tenant_id=$1 AND UPPER(oi.kode_produk)=$2 AND TO_CHAR(o.so_date,'YYYY-MM')=$3 AND o.status <> 'CANCELLED'`,
				tID, rl.KodeProduk, periodYM).Scan(&qty, &sales)
			roy := service.ComputeRoyaltyAmount(rl.CalcBasis, rl.RateValue, qty, sales)
			totSales += sales
			totRoy += roy
			lines = append(lines, domain.SlsRoyaltyLine{AuthorName: rl.AuthorName, KodeProduk: rl.KodeProduk, QtySold: qty, SalesAmount: sales, CalcBasis: rl.CalcBasis, RateValue: rl.RateValue, RoyaltyAmount: roy})
		}
		if err := tx.QueryRow(ctx, `INSERT INTO public.t_sls_royalty_run (run_no, tenant_id, entity_id, period_ym, total_sales_basis, total_royalty, status, created_by) VALUES ($1,$2,$3,$4,$5,$6,'DRAFT',$7) RETURNING run_id`,
			no, tID, entID, periodYM, totSales, totRoy, actor).Scan(&runID); err != nil {
			return err
		}
		for _, l := range lines {
			if _, err := tx.Exec(ctx, `INSERT INTO public.t_sls_royalty_line (run_id, author_name, kode_produk, qty_sold, sales_amount, calc_basis, rate_value, royalty_amount) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
				runID, l.AuthorName, l.KodeProduk, l.QtySold, l.SalesAmount, l.CalcBasis, l.RateValue, l.RoyaltyAmount); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil { return nil, err }
	return r.GetRoyaltyRun(ctx, runID)
}

func (r *ERPCommercialGrowthRepository) ApproveRoyaltyRun(ctx context.Context, runID int64, actor string) (*domain.SlsRoyaltyRun, error) {
	_, err := r.db.Exec(ctx, `UPDATE public.t_sls_royalty_run SET status='APPROVED', approved_by=$3 WHERE run_id=$1 AND tenant_id=$2 AND status='DRAFT'`, runID, dnaTenantWriteID(ctx), actor)
	if err != nil { return nil, err }
	return r.GetRoyaltyRun(ctx, runID)
}

func (r *ERPCommercialGrowthRepository) ListIncentiveRules(ctx context.Context) ([]domain.SlsIncentiveRule, error) {
	rows, err := r.db.Query(ctx, `SELECT inc_rule_id, rule_name, min_achievement_pct::float8, max_achievement_pct::float8, bonus_pct::float8, flat_bonus::float8, is_active FROM public.t_sls_incentive_rule WHERE tenant_id=$1 ORDER BY min_achievement_pct`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.SlsIncentiveRule, 0)
	for rows.Next() {
		var d domain.SlsIncentiveRule
		if err := rows.Scan(&d.IncRuleID, &d.RuleName, &d.MinAchievementPct, &d.MaxAchievementPct, &d.BonusPct, &d.FlatBonus, &d.IsActive); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) UpsertIncentiveRule(ctx context.Context, in domain.SlsIncentiveRule) (*domain.SlsIncentiveRule, error) {
	var d domain.SlsIncentiveRule
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_sls_incentive_rule (tenant_id, rule_name, min_achievement_pct, max_achievement_pct, bonus_pct, flat_bonus, is_active)
		VALUES ($1,$2,$3,$4,$5,$6,TRUE)
		RETURNING inc_rule_id, rule_name, min_achievement_pct::float8, max_achievement_pct::float8, bonus_pct::float8, flat_bonus::float8, is_active`,
		dnaTenantWriteID(ctx), in.RuleName, in.MinAchievementPct, in.MaxAchievementPct, in.BonusPct, in.FlatBonus,
	).Scan(&d.IncRuleID, &d.RuleName, &d.MinAchievementPct, &d.MaxAchievementPct, &d.BonusPct, &d.FlatBonus, &d.IsActive)
	return &d, err
}

func (r *ERPCommercialGrowthRepository) ListIncentiveRuns(ctx context.Context) ([]domain.SlsIncentiveRun, error) {
	rows, err := r.db.Query(ctx, `SELECT inc_run_id, run_no, entity_id, period_ym, salesperson_name, target_amount::float8, actual_amount::float8, achievement_pct::float8, bonus_amount::float8, status, created_at FROM public.t_sls_incentive_run WHERE tenant_id=$1 ORDER BY inc_run_id DESC LIMIT 100`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.SlsIncentiveRun, 0)
	for rows.Next() {
		var d domain.SlsIncentiveRun
		if err := rows.Scan(&d.IncRunID, &d.RunNo, &d.EntityID, &d.PeriodYM, &d.SalespersonName, &d.TargetAmount, &d.ActualAmount, &d.AchievementPct, &d.BonusAmount, &d.Status, &d.CreatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) GenerateIncentiveRun(ctx context.Context, in domain.SlsIncentiveGenInput, actor string) (*domain.SlsIncentiveRun, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityCg(ctx, tID, in.EntityID)
	rules, err := r.ListIncentiveRules(ctx)
	if err != nil { return nil, err }
	ach, bonus := service.ComputeTieredIncentive(in.TargetAmount, in.ActualAmount, rules)
	var out domain.SlsIncentiveRun
	err = database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "INC", "INC")
		if err != nil { return err }
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_sls_incentive_run (run_no, tenant_id, entity_id, period_ym, salesperson_name, target_amount, actual_amount, achievement_pct, bonus_amount, status, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'DRAFT',$10)
			RETURNING inc_run_id, run_no, entity_id, period_ym, salesperson_name, target_amount::float8, actual_amount::float8, achievement_pct::float8, bonus_amount::float8, status, created_at`,
			no, tID, entID, in.PeriodYM, in.SalespersonName, in.TargetAmount, in.ActualAmount, ach, bonus, actor,
		).Scan(&out.IncRunID, &out.RunNo, &out.EntityID, &out.PeriodYM, &out.SalespersonName, &out.TargetAmount, &out.ActualAmount, &out.AchievementPct, &out.BonusAmount, &out.Status, &out.CreatedAt)
	})
	return &out, err
}

// ============================================================================
// SMART LOGISTICS: SUB-LOCATION, QR LABELS & SCAN AUDIT
// ============================================================================

func (r *ERPCommercialGrowthRepository) ListSubLocations(ctx context.Context, whID int64) ([]domain.WMSSubLocation, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if whID > 0 {
		args = append(args, whID)
		where = append(where, fmt.Sprintf("warehouse_id=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `SELECT sub_loc_id, warehouse_id, zone_code, aisle_code, rack_code, bin_code, full_code, capacity_qty::float8, is_active FROM public.t_wms_sub_location WHERE `+strings.Join(where, " AND ")+` ORDER BY full_code`, args...)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.WMSSubLocation, 0)
	for rows.Next() {
		var d domain.WMSSubLocation
		if err := rows.Scan(&d.SubLocID, &d.WarehouseID, &d.ZoneCode, &d.AisleCode, &d.RackCode, &d.BinCode, &d.FullCode, &d.CapacityQty, &d.IsActive); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) UpsertSubLocation(ctx context.Context, in domain.WMSSubLocation) (*domain.WMSSubLocation, error) {
	tID := dnaTenantWriteID(ctx)
	if in.WarehouseID <= 0 {
		_ = r.db.QueryRow(ctx, `SELECT warehouse_id FROM public.t_inv_warehouse WHERE tenant_id=$1 ORDER BY warehouse_id ASC LIMIT 1`, tID).Scan(&in.WarehouseID)
		if in.WarehouseID <= 0 { in.WarehouseID = 1 }
	}
	var d domain.WMSSubLocation
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_wms_sub_location (tenant_id, warehouse_id, zone_code, aisle_code, rack_code, bin_code, full_code, capacity_qty, is_active)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE)
		ON CONFLICT (tenant_id, warehouse_id, full_code) DO UPDATE SET capacity_qty=EXCLUDED.capacity_qty
		RETURNING sub_loc_id, warehouse_id, zone_code, aisle_code, rack_code, bin_code, full_code, capacity_qty::float8, is_active`,
		tID, in.WarehouseID, in.ZoneCode, in.AisleCode, in.RackCode, in.BinCode, in.FullCode, in.CapacityQty,
	).Scan(&d.SubLocID, &d.WarehouseID, &d.ZoneCode, &d.AisleCode, &d.RackCode, &d.BinCode, &d.FullCode, &d.CapacityQty, &d.IsActive)
	return &d, err
}

func (r *ERPCommercialGrowthRepository) ListQRLabels(ctx context.Context, labelType string) ([]domain.WMSQRLabel, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if lt := strings.ToUpper(strings.TrimSpace(labelType)); lt != "" {
		args = append(args, lt)
		where = append(where, fmt.Sprintf("label_type=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `SELECT qr_id, qr_code, label_type, ref_code, label_title, print_count, last_printed_at, created_at FROM public.t_wms_qr_label WHERE `+strings.Join(where, " AND ")+` ORDER BY qr_id DESC LIMIT 200`, args...)
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.WMSQRLabel, 0)
	for rows.Next() {
		var d domain.WMSQRLabel
		if err := rows.Scan(&d.QRID, &d.QRCode, &d.LabelType, &d.RefCode, &d.LabelTitle, &d.PrintCount, &d.LastPrintedAt, &d.CreatedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) GenerateQRLabelsBatch(ctx context.Context, in domain.WMSQRBatchInput, actor string) ([]domain.WMSQRLabel, error) {
	tID := dnaTenantWriteID(ctx)
	lt := strings.ToUpper(strings.TrimSpace(in.LabelType))
	if lt == "" { lt = "LOCATION" }
	out := make([]domain.WMSQRLabel, 0, len(in.RefCodes))
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		for _, rc := range in.RefCodes {
			rc = strings.ToUpper(strings.TrimSpace(rc))
			if rc == "" { continue }
			qrCode := fmt.Sprintf("QR-%s-%s", lt[:3], rc)
			var d domain.WMSQRLabel
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_wms_qr_label (qr_code, tenant_id, label_type, ref_code, label_title, created_by)
				VALUES ($1,$2,$3,$4,$5,$6)
				ON CONFLICT (tenant_id, qr_code) DO UPDATE SET label_title=EXCLUDED.label_title
				RETURNING qr_id, qr_code, label_type, ref_code, label_title, print_count, last_printed_at, created_at`,
				qrCode, tID, lt, rc, fmt.Sprintf("%s %s", lt, rc), actor,
			).Scan(&d.QRID, &d.QRCode, &d.LabelType, &d.RefCode, &d.LabelTitle, &d.PrintCount, &d.LastPrintedAt, &d.CreatedAt); err != nil {
				return err
			}
			out = append(out, d)
		}
		return nil
	})
	return out, err
}

func (r *ERPCommercialGrowthRepository) MarkQRLabelsPrinted(ctx context.Context, qrIDs []int64) (int64, error) {
	if len(qrIDs) == 0 { return 0, nil }
	ct, err := r.db.Exec(ctx, `UPDATE public.t_wms_qr_label SET print_count=print_count+1, last_printed_at=NOW() WHERE tenant_id=$1 AND qr_id = ANY($2)`, dnaTenantWriteID(ctx), qrIDs)
	if err != nil { return 0, err }
	return ct.RowsAffected(), nil
}

func (r *ERPCommercialGrowthRepository) ListScanAuditLogs(ctx context.Context) ([]domain.WMSScanAuditLog, error) {
	rows, err := r.db.Query(ctx, `SELECT scan_id, qr_code, scan_mode, location_code, scanned_qty::float8, COALESCE(scanned_by,''), scanned_at FROM public.t_wms_scan_audit_log WHERE tenant_id=$1 ORDER BY scan_id DESC LIMIT 120`, dnaTenantWriteID(ctx))
	if err != nil { return nil, err }
	defer rows.Close()
	out := make([]domain.WMSScanAuditLog, 0)
	for rows.Next() {
		var d domain.WMSScanAuditLog
		if err := rows.Scan(&d.ScanID, &d.QRCode, &d.ScanMode, &d.LocationCode, &d.ScannedQty, &d.ScannedBy, &d.ScannedAt); err != nil { return nil, err }
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCommercialGrowthRepository) RecordScanAuditLog(ctx context.Context, in domain.WMSScanAuditLog, actor string) (*domain.WMSScanAuditLog, error) {
	var d domain.WMSScanAuditLog
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_wms_scan_audit_log (tenant_id, qr_code, scan_mode, location_code, scanned_qty, scanned_by)
		VALUES ($1,$2,$3,$4,$5,$6)
		RETURNING scan_id, qr_code, scan_mode, location_code, scanned_qty::float8, COALESCE(scanned_by,''), scanned_at`,
		dnaTenantWriteID(ctx), in.QRCode, strings.ToUpper(in.ScanMode), in.LocationCode, in.ScannedQty, actor,
	).Scan(&d.ScanID, &d.QRCode, &d.ScanMode, &d.LocationCode, &d.ScannedQty, &d.ScannedBy, &d.ScannedAt)
	return &d, err
}
