package postgres

import (
	"context"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ExecutiveBIRepository struct {
	db *pgxpool.Pool
}

func NewExecutiveBIRepository(db *pgxpool.Pool) *ExecutiveBIRepository {
	return &ExecutiveBIRepository{db: db}
}

func (r *ExecutiveBIRepository) CheckPOSATPBatch(ctx context.Context, in domain.POSATPBatchCheckInput) ([]domain.POSATPCheckResult, error) {
	var whID *int64 = in.WarehouseID
	kc := strings.TrimSpace(in.KodeCabang)
	if (whID == nil || *whID <= 0) && kc != "" {
		var resolved int64
		if err := r.db.QueryRow(ctx, `
			SELECT default_warehouse_id
			FROM public.t_org_outlet
			WHERE LOWER(COALESCE(outlet_code, '')) = LOWER($1) AND default_warehouse_id IS NOT NULL
			LIMIT 1`, kc).Scan(&resolved); err == nil && resolved > 0 {
			whID = &resolved
		}
	}

	out := make([]domain.POSATPCheckResult, 0, len(in.Items))
	for _, it := range in.Items {
		sku := strings.TrimSpace(it.KodeProduk)
		if sku == "" {
			continue
		}
		res := domain.POSATPCheckResult{
			KodeProduk:   sku,
			WarehouseID:  whID,
			RequestedQty: it.RequestedQty,
		}
		if kc != "" {
			_ = r.db.QueryRow(ctx, `
				SELECT GREATEST(0, COALESCE(qty_fisik,0) - COALESCE(qty_booked,0))::float8
				FROM public.t_stok_lokasi
				WHERE LOWER(kode_cabang) = LOWER($1) AND kode_produk = $2
				LIMIT 1`, kc, sku).Scan(&res.POSQtyAvailable)
		}
		if whID != nil && *whID > 0 {
			var lotCnt int
			_ = r.db.QueryRow(ctx, `
				SELECT COUNT(*)::int,
				       COALESCE(SUM(qty_on_hand) FILTER (WHERE qc_status = 'AVAILABLE'), 0)::float8,
				       COALESCE(SUM(qty_reserved), 0)::float8,
				       COALESCE(SUM(qty_on_hand) FILTER (WHERE qc_status IN ('QUARANTINE','BLOCKED','EXPIRED')), 0)::float8,
				       COALESCE(BOOL_OR(qc_status = 'AVAILABLE' AND expiry_date IS NOT NULL AND expiry_date <= CURRENT_DATE + 30), FALSE)
				FROM public.t_wms_stock_lot
				WHERE warehouse_id = $1 AND kode_produk = $2`, *whID, sku).Scan(
				&lotCnt, &res.WMSQtyOnHand, &res.WMSQtyReserved, &res.WMSQtyQuar, &res.ExpiringSoon,
			)
			res.HasWMSLot = lotCnt > 0
		}
		res.EffectiveATP, res.CanFulfill = service.EvaluatePOSATP(res.RequestedQty, res.POSQtyAvailable, res.WMSQtyOnHand, res.WMSQtyReserved, res.HasWMSLot)
		out = append(out, res)
	}
	return out, nil
}

func (r *ExecutiveBIRepository) ListPOSATPDrift(ctx context.Context, warehouseID *int64, search string) ([]domain.POSATPDriftItem, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"o.default_warehouse_id IS NOT NULL"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "w.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if warehouseID != nil && *warehouseID > 0 {
		args = append(args, *warehouseID)
		where = append(where, "w.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	if q := strings.TrimSpace(search); q != "" {
		args = append(args, "%"+q+"%")
		idx := "$" + strconv.Itoa(len(args))
		where = append(where, "(lot.kode_produk ILIKE "+idx+" OR COALESCE(p.nama_produk,'') ILIKE "+idx+")")
	}
	rows, err := r.db.Query(ctx, `
		SELECT
			w.warehouse_id, w.warehouse_name, COALESCE(o.outlet_code,''),
			lot.kode_produk, COALESCE(p.nama_produk, lot.kode_produk),
			COALESCE(sl.qty_fisik, 0)::float8, COALESCE(sl.qty_booked, 0)::float8,
			lot.on_hand::float8, lot.reserved::float8
		FROM (
			SELECT warehouse_id, kode_produk,
			       COALESCE(SUM(qty_on_hand) FILTER (WHERE qc_status = 'AVAILABLE'), 0) AS on_hand,
			       COALESCE(SUM(qty_reserved), 0) AS reserved
			FROM public.t_wms_stock_lot
			GROUP BY warehouse_id, kode_produk
		) lot
		JOIN public.t_inv_warehouse w ON w.warehouse_id = lot.warehouse_id
		LEFT JOIN LATERAL (
			SELECT outlet_code FROM public.t_org_outlet
			WHERE default_warehouse_id = w.warehouse_id
			ORDER BY outlet_id ASC LIMIT 1
		) o ON TRUE
		LEFT JOIN public.t_stok_lokasi sl
			ON LOWER(sl.kode_cabang) = LOWER(COALESCE(o.outlet_code,'')) AND sl.kode_produk = lot.kode_produk
		LEFT JOIN public.t_produk p ON p.kode_produk = lot.kode_produk
		WHERE `+strings.Join(where, " AND ")+`
		  AND ABS(GREATEST(0, COALESCE(sl.qty_fisik,0) - COALESCE(sl.qty_booked,0)) - GREATEST(0, lot.on_hand - lot.reserved)) > 0.001
		ORDER BY ABS(GREATEST(0, COALESCE(sl.qty_fisik,0) - COALESCE(sl.qty_booked,0)) - GREATEST(0, lot.on_hand - lot.reserved)) DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.POSATPDriftItem{}
	for rows.Next() {
		var x domain.POSATPDriftItem
		if err := rows.Scan(
			&x.WarehouseID, &x.WarehouseName, &x.KodeCabang, &x.KodeProduk, &x.NamaProduk,
			&x.POSQtyFisik, &x.POSQtyBooked, &x.WMSQtyOnHand, &x.WMSQtyResv,
		); err != nil {
			return nil, err
		}
		x.POSQtyAvail = service.ComputeATP(x.POSQtyFisik, x.POSQtyBooked)
		x.WMSQtyATP = service.ComputeATP(x.WMSQtyOnHand, x.WMSQtyResv)
		x.DriftQty = math.Round((x.WMSQtyATP-x.POSQtyAvail)*1000) / 1000
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *ExecutiveBIRepository) RunPOSATPSync(ctx context.Context, in domain.POSATPSyncRunInput, actor string) (*domain.POSATPSyncLog, error) {
	var out domain.POSATPSyncLog
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `
			SELECT kode_produk,
			       COALESCE(SUM(qty_on_hand) FILTER (WHERE qc_status = 'AVAILABLE'), 0)::float8,
			       COALESCE(SUM(qty_reserved), 0)::float8
			FROM public.t_wms_stock_lot
			WHERE tenant_id = $1 AND warehouse_id = $2
			GROUP BY kode_produk`, wc.TenantID, wc.WarehouseID)
		if err != nil {
			return err
		}
		type aggRow struct {
			sku      string
			onHand   float64
			reserved float64
		}
		var aggs []aggRow
		for rows.Next() {
			var a aggRow
			if err := rows.Scan(&a.sku, &a.onHand, &a.reserved); err != nil {
				rows.Close()
				return err
			}
			aggs = append(aggs, a)
		}
		rows.Close()

		updated := 0
		totalVar := 0.0
		for _, a := range aggs {
			var curFisik, curBooked float64
			_ = tx.QueryRow(ctx, `
				SELECT COALESCE(qty_fisik,0)::float8, COALESCE(qty_booked,0)::float8
				FROM public.t_stok_lokasi
				WHERE LOWER(kode_cabang) = LOWER($1) AND kode_produk = $2`, wc.OutletCode, a.sku).Scan(&curFisik, &curBooked)
			posATP := service.ComputeATP(curFisik, curBooked)
			wmsATP := service.ComputeATP(a.onHand, a.reserved)
			diff := math.Abs(wmsATP - posATP)
			if diff > 0.001 {
				newFisik := int(math.Round(a.onHand))
				newBooked := int(math.Round(a.reserved))
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.t_stok_lokasi (
						kode_cabang, kode_produk, qty_fisik, qty_booked,
						tenant_id, entity_id, branch_id, outlet_id, warehouse_id
					)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
					ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
						qty_fisik    = EXCLUDED.qty_fisik,
						qty_booked   = EXCLUDED.qty_booked,
						warehouse_id = COALESCE(t_stok_lokasi.warehouse_id, EXCLUDED.warehouse_id)`,
					wc.OutletCode, a.sku, newFisik, newBooked,
					wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
				); err != nil {
					return err
				}
				updated++
				totalVar += diff
			}
		}
		totalVar = math.Round(totalVar*1000) / 1000
		err = tx.QueryRow(ctx, `
			INSERT INTO public.t_erp_pos_atp_sync_log (
				tenant_id, entity_id, warehouse_id, kode_cabang, sync_mode,
				skus_checked, skus_updated, total_variance, status, notes, triggered_by
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'SUCCESS',NULLIF($9,''),$10)
			RETURNING sync_id, tenant_id, entity_id, warehouse_id, kode_cabang, sync_mode,
			          skus_checked, skus_updated, total_variance::float8, status, COALESCE(notes,''), COALESCE(triggered_by,''), synced_at`,
			wc.TenantID, wc.EntityID, wc.WarehouseID, wc.OutletCode, in.SyncMode,
			len(aggs), updated, totalVar, strings.TrimSpace(in.Notes), actor,
		).Scan(
			&out.SyncID, &out.TenantID, &out.EntityID, &out.WarehouseID, &out.KodeCabang, &out.SyncMode,
			&out.SKUsChecked, &out.SKUsUpdated, &out.TotalVariance, &out.Status, &out.Notes, &out.TriggeredBy, &out.SyncedAt,
		)
		return err
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *ExecutiveBIRepository) ListPOSATPSyncLogs(ctx context.Context, warehouseID *int64) ([]domain.POSATPSyncLog, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "l.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if warehouseID != nil && *warehouseID > 0 {
		args = append(args, *warehouseID)
		where = append(where, "l.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT l.sync_id, l.tenant_id, l.entity_id, l.warehouse_id, COALESCE(w.warehouse_name,''),
		       l.kode_cabang, l.sync_mode, l.skus_checked, l.skus_updated, l.total_variance::float8,
		       l.status, COALESCE(l.notes,''), COALESCE(l.triggered_by,''), l.synced_at
		FROM public.t_erp_pos_atp_sync_log l
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = l.warehouse_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY l.synced_at DESC
		LIMIT 50`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.POSATPSyncLog{}
	for rows.Next() {
		var x domain.POSATPSyncLog
		if err := rows.Scan(
			&x.SyncID, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
			&x.KodeCabang, &x.SyncMode, &x.SKUsChecked, &x.SKUsUpdated, &x.TotalVariance,
			&x.Status, &x.Notes, &x.TriggeredBy, &x.SyncedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *ExecutiveBIRepository) GetExecutiveOverview(ctx context.Context, filter domain.ExecutiveBIFilter) (*domain.ExecutiveBIOverview, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	ov := &domain.ExecutiveBIOverview{
		StartDate:   filter.StartDate,
		EndDate:     filter.EndDate,
		EntityID:    filter.EntityID,
		Entities:    []domain.ExecutiveBIEntityRow{},
		DailyTrends: []domain.ExecutiveBIDailyTrend{},
	}

	// 1. POS Revenue
	posW := []string{"UPPER(COALESCE(status,'N')) = 'N'", "COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date"}
	posA := []any{filter.StartDate, filter.EndDate}
	if tenantID != nil {
		posA = append(posA, *tenantID)
		posW = append(posW, "(tenant_id IS NULL OR tenant_id = $"+strconv.Itoa(len(posA))+")")
	}
	if filter.EntityID != nil && *filter.EntityID > 0 {
		posA = append(posA, *filter.EntityID)
		posW = append(posW, "entity_id = $"+strconv.Itoa(len(posA)))
	}
	_ = r.db.QueryRow(ctx, `SELECT COUNT(*)::int, COALESCE(SUM(grand_total),0)::float8 FROM public.t_penjualan_master WHERE `+strings.Join(posW, " AND "), posA...).Scan(&ov.POSTxCount, &ov.POSRevenue)

	// 2. B2B AR Revenue & Open AR
	arW := []string{"status IN ('POSTED','PARTIAL','PAID')", "invoice_date BETWEEN $1::date AND $2::date"}
	arA := []any{filter.StartDate, filter.EndDate}
	if tenantID != nil {
		arA = append(arA, *tenantID)
		arW = append(arW, "tenant_id = $"+strconv.Itoa(len(arA)))
	}
	if filter.EntityID != nil && *filter.EntityID > 0 {
		arA = append(arA, *filter.EntityID)
		arW = append(arW, "entity_id = $"+strconv.Itoa(len(arA)))
	}
	_ = r.db.QueryRow(ctx, `SELECT COUNT(*)::int, COALESCE(SUM(total_base),0)::float8 FROM public.t_fin_ar_invoice WHERE `+strings.Join(arW, " AND "), arA...).Scan(&ov.B2BInvoiceCount, &ov.B2BRevenue)

	openArgs := []any{}
	tClause := "1=1"
	if tenantID != nil {
		openArgs = append(openArgs, *tenantID)
		tClause = "tenant_id = $1"
	}
	entClause := ""
	if filter.EntityID != nil && *filter.EntityID > 0 {
		openArgs = append(openArgs, *filter.EntityID)
		entClause = " AND entity_id = $" + strconv.Itoa(len(openArgs))
	}
	_ = r.db.QueryRow(ctx, `
		SELECT COALESCE(SUM(GREATEST(0, total_base - paid_base_amount)),0)::float8,
		       COALESCE(SUM(CASE WHEN due_date < CURRENT_DATE THEN GREATEST(0, total_base - paid_base_amount) ELSE 0 END),0)::float8
		FROM public.t_fin_ar_invoice
		WHERE status IN ('POSTED','PARTIAL') AND `+tClause+entClause, openArgs...).Scan(&ov.TotalAROpen, &ov.OverdueARAmount)

	_ = r.db.QueryRow(ctx, `
		SELECT COALESCE(SUM(GREATEST(0, total_base - paid_base_amount)),0)::float8,
		       COALESCE(SUM(CASE WHEN due_date < CURRENT_DATE THEN GREATEST(0, total_base - paid_base_amount) ELSE 0 END),0)::float8
		FROM public.t_fin_ap_bill
		WHERE status IN ('POSTED','PARTIAL') AND `+tClause+entClause, openArgs...).Scan(&ov.TotalAPOpen, &ov.OverdueAPAmount)

	// 3. Inter-Company Open
	icArgs := []any{}
	icW := "settlement_status IN ('OPEN','PARTIAL')"
	if tenantID != nil {
		icArgs = append(icArgs, *tenantID)
		icW += " AND tenant_id = $1"
	}
	_ = r.db.QueryRow(ctx, `SELECT COALESCE(SUM(GREATEST(0, total_amount - paid_amount)),0)::float8 FROM public.t_erp_intercompany_tx WHERE `+icW, icArgs...).Scan(&ov.ICOpenAmount)

	// 4. Inventory Value & WMS Operational Counters
	_ = r.db.QueryRow(ctx, `
		SELECT COALESCE(SUM(GREATEST(0, qty_on_hand) * unit_cost),0)::float8,
		       COUNT(*)::int,
		       COUNT(*) FILTER (WHERE qc_status = 'AVAILABLE' AND expiry_date IS NOT NULL AND expiry_date <= CURRENT_DATE + 30)::int
		FROM public.t_wms_stock_lot
		WHERE `+tClause+entClause, openArgs...).Scan(&ov.InventoryValue, &ov.TotalLotCount, &ov.ExpiringLots30d)

	_ = r.db.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM public.t_wms_replenishment_rule r
		LEFT JOIN (
			SELECT tenant_id, warehouse_id, kode_produk,
			       COALESCE(SUM(qty_on_hand) FILTER (WHERE qc_status = 'AVAILABLE'),0) - COALESCE(SUM(qty_reserved),0) AS atp
			FROM public.t_wms_stock_lot GROUP BY tenant_id, warehouse_id, kode_produk
		) l ON l.tenant_id = r.tenant_id AND l.warehouse_id = r.warehouse_id AND l.kode_produk = r.kode_produk
		WHERE r.is_active = TRUE AND COALESCE(l.atp, 0) < r.min_qty AND `+strings.ReplaceAll(tClause, "tenant_id", "r.tenant_id")+strings.ReplaceAll(entClause, "entity_id", "r.entity_id"), openArgs...).Scan(&ov.ShortageSKUs)

	_ = r.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_wms_putaway_task WHERE status IN ('OPEN','IN_PROGRESS') AND `+tClause+entClause, openArgs...).Scan(&ov.OpenPutawayTasks)
	_ = r.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_wms_pick_wave WHERE status IN ('DRAFT','RELEASED','PICKING','PACKED') AND `+tClause+entClause, openArgs...).Scan(&ov.OpenPickWaves)
	_ = r.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_pur_requisition WHERE status IN ('DRAFT','SUBMITTED','APPROVED') AND `+tClause+entClause, openArgs...).Scan(&ov.OpenPRCount)
	_ = r.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_pur_rfq WHERE status IN ('DRAFT','OPEN','EVALUATING') AND `+tClause+entClause, openArgs...).Scan(&ov.OpenRFQCount)
	_ = r.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_erp_approval_request WHERE status = 'PENDING' AND `+tClause, openArgs[:boolToInt(tenantID != nil)]...).Scan(&ov.PendingApprovals)
	_ = r.db.QueryRow(ctx, `
		SELECT COUNT(*)::int FROM public.t_fin_bank_statement_line sl
		JOIN public.t_fin_bank_statement s ON s.statement_id = sl.statement_id
		WHERE sl.match_status = 'UNMATCHED' AND `+strings.ReplaceAll(tClause, "tenant_id", "s.tenant_id"), openArgs[:boolToInt(tenantID != nil)]...).Scan(&ov.UnreconciledBankLine)

	// 5. Drift count
	if drifts, err := r.ListPOSATPDrift(ctx, nil, ""); err == nil {
		ov.POSWMSDriftCount = len(drifts)
	}

	// 6. Per-entity breakdown
	entSQL := `SELECT entity_id, entity_name FROM public.t_org_entity WHERE 1=1`
	var eArgs []any
	if tenantID != nil {
		eArgs = append(eArgs, *tenantID)
		entSQL += ` AND tenant_id = $1`
	}
	if filter.EntityID != nil && *filter.EntityID > 0 {
		eArgs = append(eArgs, *filter.EntityID)
		entSQL += ` AND entity_id = $` + strconv.Itoa(len(eArgs))
	}
	entSQL += ` ORDER BY entity_id ASC`
	eRows, err := r.db.Query(ctx, entSQL, eArgs...)
	if err == nil {
		for eRows.Next() {
			var er domain.ExecutiveBIEntityRow
			if err := eRows.Scan(&er.EntityID, &er.EntityName); err == nil {
				_ = r.db.QueryRow(ctx, `SELECT COALESCE(SUM(grand_total),0)::float8 FROM public.t_penjualan_master WHERE entity_id = $1 AND UPPER(COALESCE(status,'N')) = 'N' AND COALESCE(tanggal,(waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $2::date AND $3::date`, er.EntityID, filter.StartDate, filter.EndDate).Scan(&er.POSRevenue)
				_ = r.db.QueryRow(ctx, `SELECT COALESCE(SUM(total_base),0)::float8 FROM public.t_fin_ar_invoice WHERE entity_id = $1 AND status IN ('POSTED','PARTIAL','PAID') AND invoice_date BETWEEN $2::date AND $3::date`, er.EntityID, filter.StartDate, filter.EndDate).Scan(&er.B2BRevenue)
				_ = r.db.QueryRow(ctx, `SELECT COALESCE(SUM(GREATEST(0,total_base-paid_base_amount)),0)::float8 FROM public.t_fin_ar_invoice WHERE entity_id = $1 AND status IN ('POSTED','PARTIAL')`, er.EntityID).Scan(&er.AROpen)
				_ = r.db.QueryRow(ctx, `SELECT COALESCE(SUM(GREATEST(0,total_base-paid_base_amount)),0)::float8 FROM public.t_fin_ap_bill WHERE entity_id = $1 AND status IN ('POSTED','PARTIAL')`, er.EntityID).Scan(&er.APOpen)
				_ = r.db.QueryRow(ctx, `SELECT COALESCE(SUM(GREATEST(0,qty_on_hand)*unit_cost),0)::float8 FROM public.t_wms_stock_lot WHERE entity_id = $1`, er.EntityID).Scan(&er.InvValue)
				er.TotalRev = round2O2C(er.POSRevenue + er.B2BRevenue)
				ov.Entities = append(ov.Entities, er)
			}
		}
		eRows.Close()
	}

	// 7. Daily Revenue Trend (POS vs B2B)
	trendMap := map[string]*domain.ExecutiveBIDailyTrend{}
	tRows, err := r.db.Query(ctx, `
		SELECT TO_CHAR(COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date),'YYYY-MM-DD') AS d,
		       COALESCE(SUM(grand_total),0)::float8
		FROM public.t_penjualan_master
		WHERE `+strings.Join(posW, " AND ")+`
		GROUP BY d ORDER BY d ASC`, posA...)
	if err == nil {
		for tRows.Next() {
			var d string
			var v float64
			if err := tRows.Scan(&d, &v); err == nil {
				trendMap[d] = &domain.ExecutiveBIDailyTrend{Date: d, POSRevenue: v}
			}
		}
		tRows.Close()
	}
	bRows, err := r.db.Query(ctx, `
		SELECT TO_CHAR(invoice_date,'YYYY-MM-DD') AS d,
		       COALESCE(SUM(total_base),0)::float8
		FROM public.t_fin_ar_invoice
		WHERE `+strings.Join(arW, " AND ")+`
		GROUP BY d ORDER BY d ASC`, arA...)
	if err == nil {
		for bRows.Next() {
			var d string
			var v float64
			if err := bRows.Scan(&d, &v); err == nil {
				if _, ok := trendMap[d]; !ok {
					trendMap[d] = &domain.ExecutiveBIDailyTrend{Date: d}
				}
				trendMap[d].B2BRevenue = v
			}
		}
		bRows.Close()
	}
	// Sort dates chronologically
	dates := make([]string, 0, len(trendMap))
	for d := range trendMap {
		dates = append(dates, d)
	}
	for i := 0; i < len(dates); i++ {
		for j := i + 1; j < len(dates); j++ {
			if dates[j] < dates[i] {
				dates[i], dates[j] = dates[j], dates[i]
			}
		}
	}
	for _, d := range dates {
		tr := trendMap[d]
		tr.TotalRev = round2O2C(tr.POSRevenue + tr.B2BRevenue)
		ov.DailyTrends = append(ov.DailyTrends, *tr)
	}

	ov.TotalRevenue = round2O2C(ov.POSRevenue + ov.B2BRevenue)
	ov.B2BSharePct = service.ComputeB2BSharePct(ov.POSRevenue, ov.B2BRevenue)
	ov.Alerts = service.BuildExecutiveAlerts(*ov)
	return ov, nil
}

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func (r *ExecutiveBIRepository) CaptureKPISnapshot(ctx context.Context, entityID *int64, actor string) (*domain.ExecutiveBIKPISnapshot, error) {
	now := time.Now()
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Format("2006-01-02")
	today := now.Format("2006-01-02")
	ov, err := r.GetExecutiveOverview(ctx, domain.ExecutiveBIFilter{EntityID: entityID, StartDate: monthStart, EndDate: today})
	if err != nil {
		return nil, err
	}
	var tenantID int64 = 1
	if t := domain.EffectiveTenantWriteID(ctx); t != nil && *t > 0 {
		tenantID = *t
	}
	var out domain.ExecutiveBIKPISnapshot
	err = r.db.QueryRow(ctx, `
		INSERT INTO public.t_erp_bi_kpi_snapshot (
			tenant_id, entity_id, snapshot_date, pos_revenue, b2b_revenue,
			total_ar_open, total_ap_open, inventory_value, atp_shortage_skus,
			expiring_lots_30d, pending_approvals, created_by
		)
		VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10,$11,$12)
		ON CONFLICT (tenant_id, COALESCE(entity_id, 0), snapshot_date) DO UPDATE SET
			pos_revenue       = EXCLUDED.pos_revenue,
			b2b_revenue       = EXCLUDED.b2b_revenue,
			total_ar_open     = EXCLUDED.total_ar_open,
			total_ap_open     = EXCLUDED.total_ap_open,
			inventory_value   = EXCLUDED.inventory_value,
			atp_shortage_skus = EXCLUDED.atp_shortage_skus,
			expiring_lots_30d = EXCLUDED.expiring_lots_30d,
			pending_approvals = EXCLUDED.pending_approvals,
			created_by        = EXCLUDED.created_by,
			created_at        = NOW()
		RETURNING snapshot_id, tenant_id, entity_id, TO_CHAR(snapshot_date,'YYYY-MM-DD'),
		          pos_revenue::float8, b2b_revenue::float8, total_ar_open::float8, total_ap_open::float8,
		          inventory_value::float8, atp_shortage_skus, expiring_lots_30d, pending_approvals,
		          COALESCE(created_by,''), created_at`,
		tenantID, entityID, today, ov.POSRevenue, ov.B2BRevenue,
		ov.TotalAROpen, ov.TotalAPOpen, ov.InventoryValue, ov.ShortageSKUs,
		ov.ExpiringLots30d, ov.PendingApprovals, actor,
	).Scan(
		&out.SnapshotID, &out.TenantID, &out.EntityID, &out.SnapshotDate,
		&out.POSRevenue, &out.B2BRevenue, &out.TotalAROpen, &out.TotalAPOpen,
		&out.InventoryValue, &out.ATPShortageSKUs, &out.ExpiringLots30d, &out.PendingApprove,
		&out.CreatedBy, &out.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *ExecutiveBIRepository) ListKPISnapshots(ctx context.Context, entityID *int64, limit int) ([]domain.ExecutiveBIKPISnapshot, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "s.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if entityID != nil && *entityID > 0 {
		args = append(args, *entityID)
		where = append(where, "s.entity_id = $"+strconv.Itoa(len(args)))
	}
	args = append(args, limit)
	rows, err := r.db.Query(ctx, `
		SELECT s.snapshot_id, s.tenant_id, s.entity_id, COALESCE(e.entity_name,'Semua PT'),
		       TO_CHAR(s.snapshot_date,'YYYY-MM-DD'),
		       s.pos_revenue::float8, s.b2b_revenue::float8, s.total_ar_open::float8, s.total_ap_open::float8,
		       s.inventory_value::float8, s.atp_shortage_skus, s.expiring_lots_30d, s.pending_approvals,
		       COALESCE(s.created_by,''), s.created_at
		FROM public.t_erp_bi_kpi_snapshot s
		LEFT JOIN public.t_org_entity e ON e.entity_id = s.entity_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY s.snapshot_date DESC
		LIMIT $`+strconv.Itoa(len(args)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.ExecutiveBIKPISnapshot{}
	for rows.Next() {
		var x domain.ExecutiveBIKPISnapshot
		if err := rows.Scan(
			&x.SnapshotID, &x.TenantID, &x.EntityID, &x.EntityName, &x.SnapshotDate,
			&x.POSRevenue, &x.B2BRevenue, &x.TotalAROpen, &x.TotalAPOpen,
			&x.InventoryValue, &x.ATPShortageSKUs, &x.ExpiringLots30d, &x.PendingApprove,
			&x.CreatedBy, &x.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}
