package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// ListInventoryRequests lists store replenishment / event support / internal requests within tenant boundary.
func (r *BackofficeRepository) ListInventoryRequests(ctx context.Context, status, reqType string, warehouseID *int64, search string) ([]domain.InventoryRequest, error) {
	where := []string{"1=1"}
	args := make([]any, 0, 6)
	idx := 1

	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("ir.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" && st != "ALL" {
		where = append(where, fmt.Sprintf("ir.status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if rt := strings.ToUpper(strings.TrimSpace(reqType)); rt != "" && rt != "ALL" {
		where = append(where, fmt.Sprintf("ir.request_type = $%d", idx))
		args = append(args, rt)
		idx++
	}
	if warehouseID != nil && *warehouseID > 0 {
		where = append(where, fmt.Sprintf("ir.request_warehouse_id = $%d", idx))
		args = append(args, *warehouseID)
		idx++
	}
	if q := strings.TrimSpace(search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf("(ir.request_no ILIKE $%d OR COALESCE(rw.warehouse_name,'') ILIKE $%d OR COALESCE(ev.nama_event,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, like)
		idx++
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			ir.request_id, ir.tenant_id, ir.request_no, TO_CHAR(ir.request_date, 'YYYY-MM-DD'),
			CASE WHEN ir.needed_date IS NOT NULL THEN TO_CHAR(ir.needed_date, 'YYYY-MM-DD') ELSE NULL END,
			ir.request_type,
			ir.request_entity_id, COALESCE(re.entity_name,''),
			ir.request_warehouse_id, COALESCE(rw.warehouse_code,''), COALESCE(rw.warehouse_name,''),
			ir.source_entity_id, se.entity_name,
			ir.source_warehouse_id, sw.warehouse_name,
			ir.event_id, ev.nama_event,
			ir.status, ir.notes, ir.approved_by, ir.created_by, ir.created_at,
			COALESCE(agg.item_cnt, 0), COALESCE(agg.tot_req, 0)::float8, COALESCE(agg.tot_ful, 0)::float8
		FROM public.t_scm_inventory_request ir
		LEFT JOIN public.t_org_entity re ON re.entity_id = ir.request_entity_id
		LEFT JOIN public.t_inv_warehouse rw ON rw.warehouse_id = ir.request_warehouse_id
		LEFT JOIN public.t_org_entity se ON se.entity_id = ir.source_entity_id
		LEFT JOIN public.t_inv_warehouse sw ON sw.warehouse_id = ir.source_warehouse_id
		LEFT JOIN public.t_event ev ON ev.event_id = ir.event_id
		LEFT JOIN LATERAL (
			SELECT COUNT(*)::int AS item_cnt,
			       COALESCE(SUM(qty_requested), 0) AS tot_req,
			       COALESCE(SUM(qty_fulfilled), 0) AS tot_ful
			FROM public.t_scm_inventory_request_item i
			WHERE i.request_id = ir.request_id
		) agg ON TRUE
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY ir.created_at DESC, ir.request_id DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.InventoryRequest, 0)
	for rows.Next() {
		var ir domain.InventoryRequest
		if err := rows.Scan(
			&ir.RequestID, &ir.TenantID, &ir.RequestNo, &ir.RequestDate, &ir.NeededDate,
			&ir.RequestType,
			&ir.RequestEntityID, &ir.RequestEntityName,
			&ir.RequestWarehouseID, &ir.RequestWarehouseCode, &ir.RequestWarehouseName,
			&ir.SourceEntityID, &ir.SourceEntityName,
			&ir.SourceWarehouseID, &ir.SourceWarehouseName,
			&ir.EventID, &ir.EventName,
			&ir.Status, &ir.Notes, &ir.ApprovedBy, &ir.CreatedBy, &ir.CreatedAt,
			&ir.ItemCount, &ir.TotalRequested, &ir.TotalFulfilled,
		); err != nil {
			return nil, err
		}
		out = append(out, ir)
	}
	return out, rows.Err()
}

// GetInventoryRequest returns one Inventory Request header with its line items.
func (r *BackofficeRepository) GetInventoryRequest(ctx context.Context, requestID int64) (*domain.InventoryRequest, error) {
	list, err := r.ListInventoryRequests(ctx, "ALL", "ALL", nil, "")
	if err != nil {
		return nil, err
	}
	var found *domain.InventoryRequest
	for i := range list {
		if list[i].RequestID == requestID {
			found = &list[i]
			break
		}
	}
	if found == nil {
		return nil, domain.ErrNotFound
	}

	rows, err := r.pool.Query(ctx, `
		SELECT request_item_id, request_id, seq, kode_produk, COALESCE(nama_produk, kode_produk),
		       uom, qty_requested::float8, qty_fulfilled::float8, est_unit_cost::float8, notes
		FROM public.t_scm_inventory_request_item
		WHERE request_id = $1
		ORDER BY seq ASC, request_item_id ASC`, requestID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.InventoryRequestItem, 0)
	for rows.Next() {
		var it domain.InventoryRequestItem
		if err := rows.Scan(
			&it.RequestItemID, &it.RequestID, &it.Seq, &it.KodeProduk, &it.NamaProduk,
			&it.UOM, &it.QtyRequested, &it.QtyFulfilled, &it.EstUnitCost, &it.Notes,
		); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	found.Items = items
	return found, rows.Err()
}

// CreateInventoryRequest creates a new Inventory Request / Event Support Request atomically.
func (r *BackofficeRepository) CreateInventoryRequest(ctx context.Context, in domain.InventoryRequestCreateInput, actor string) (*domain.InventoryRequest, error) {
	if in.RequestWarehouseID <= 0 {
		return nil, fmt.Errorf("%w: gudang/toko peminta wajib dipilih", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 produk harus dimasukkan ke permintaan", domain.ErrInvalidInput)
	}
	rtype := strings.ToUpper(strings.TrimSpace(in.RequestType))
	if rtype == "" {
		rtype = "STORE_REPLENISHMENT"
	}
	if rtype != "STORE_REPLENISHMENT" && rtype != "EVENT_SUPPORT" && rtype != "INTERNAL_PROCUREMENT" {
		return nil, fmt.Errorf("%w: tipe permintaan tidak valid (%s)", domain.ErrInvalidInput, rtype)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}
	reqDate := strings.TrimSpace(in.RequestDate)
	if reqDate == "" {
		reqDate = time.Now().Format("2006-01-02")
	}
	var neededDate any
	if s := strings.TrimSpace(in.NeededDate); s != "" {
		neededDate = s
	}

	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.RequestWarehouseID)
		if err != nil {
			return err
		}
		reqNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "IR", "IR")
		if err != nil {
			return err
		}

		sourceEntityID := in.SourceEntityID
		if in.SourceWarehouseID != nil && *in.SourceWarehouseID > 0 && sourceEntityID == nil {
			if srcWC, err := loadWarehouseOrgContext(ctx, tx, *in.SourceWarehouseID); err == nil {
				eid := srcWC.EntityID
				sourceEntityID = &eid
			}
		}

		status := "DRAFT"
		var appBy, appAt any
		if in.AutoApprove {
			status = "APPROVED"
			appBy = actor
			appAt = time.Now()
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_scm_inventory_request (
				tenant_id, request_no, request_date, needed_date, request_type,
				request_entity_id, request_branch_id, request_outlet_id, request_warehouse_id,
				source_entity_id, source_warehouse_id, event_id,
				status, notes, approved_by, approved_at, created_by, updated_by
			)
			VALUES ($1,$2,$3::date,$4::date,$5,$6,$7,$8,$9,$10,$11,$12,$13,NULLIF($14,''),$15,$16,$17,$17)
			RETURNING request_id`,
			wc.TenantID, reqNo, reqDate, neededDate, rtype,
			wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			sourceEntityID, in.SourceWarehouseID, in.EventID,
			status, strings.TrimSpace(in.Notes), appBy, appAt, actor,
		).Scan(&newID); err != nil {
			return err
		}

		for i, it := range in.Items {
			code := strings.TrimSpace(it.KodeProduk)
			if code == "" || it.QtyRequested <= 0 {
				return fmt.Errorf("%w: kode produk dan qty (>0) wajib diisi", domain.ErrInvalidInput)
			}
			var prodName string
			var prodHPP float64
			if err := tx.QueryRow(ctx, `SELECT COALESCE(nama_produk, kode_produk), COALESCE(hpp, 0)::float8 FROM public.t_produk WHERE kode_produk = $1`, code).Scan(&prodName, &prodHPP); err != nil {
				return fmt.Errorf("%w: produk %s tidak ditemukan", domain.ErrInvalidInput, code)
			}
			cost := it.EstUnitCost
			if cost <= 0 {
				cost = prodHPP
			}
			uom := strings.TrimSpace(it.UOM)
			if uom == "" {
				uom = "PCS"
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_scm_inventory_request_item (
					tenant_id, request_id, seq, kode_produk, nama_produk, uom,
					qty_requested, qty_fulfilled, est_unit_cost, notes
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,NULLIF($9,''))`,
				wc.TenantID, newID, i+1, code, prodName, uom, it.QtyRequested, cost, strings.TrimSpace(it.Notes),
			); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetInventoryRequest(ctx, newID)
}

// UpdateInventoryRequestStatus updates IR status (APPROVED / CANCELLED).
func (r *BackofficeRepository) UpdateInventoryRequestStatus(ctx context.Context, requestID int64, status, actor string) (*domain.InventoryRequest, error) {
	st := strings.ToUpper(strings.TrimSpace(status))
	if st != "APPROVED" && st != "SUBMITTED" && st != "CANCELLED" {
		return nil, fmt.Errorf("%w: status permintaan tidak valid (%s)", domain.ErrInvalidInput, st)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	args := []any{requestID, st, actor}
	where := "request_id = $1"
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where += " AND tenant_id = $4"
		args = append(args, *tf)
	}
	ct, err := r.pool.Exec(ctx, `
		UPDATE public.t_scm_inventory_request
		SET status      = $2,
		    approved_by = CASE WHEN $2 = 'APPROVED' THEN $3 ELSE approved_by END,
		    approved_at = CASE WHEN $2 = 'APPROVED' THEN NOW() ELSE approved_at END,
		    updated_by  = $3,
		    updated_at  = NOW()
		WHERE `+where, args...)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, domain.ErrNotFound
	}
	return r.GetInventoryRequest(ctx, requestID)
}
