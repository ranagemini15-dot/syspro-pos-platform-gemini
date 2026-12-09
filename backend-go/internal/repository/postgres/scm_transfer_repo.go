package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// ListStockTransfers returns multi-warehouse & inter-company transfers strictly isolated by tenant_id.
func (r *BackofficeRepository) ListStockTransfers(ctx context.Context, status, mode string, entityID, warehouseID *int64, search string) ([]domain.StockTransfer, error) {
	where := []string{"1=1"}
	args := make([]any, 0, 8)
	idx := 1

	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("t.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" && st != "ALL" {
		where = append(where, fmt.Sprintf("t.status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if md := strings.ToUpper(strings.TrimSpace(mode)); md != "" && md != "ALL" {
		where = append(where, fmt.Sprintf("t.transfer_mode = $%d", idx))
		args = append(args, md)
		idx++
	}
	if entityID != nil && *entityID > 0 {
		where = append(where, fmt.Sprintf("(t.from_entity_id = $%d OR t.to_entity_id = $%d)", idx, idx))
		args = append(args, *entityID)
		idx++
	}
	if warehouseID != nil && *warehouseID > 0 {
		where = append(where, fmt.Sprintf("(t.from_warehouse_id = $%d OR t.to_warehouse_id = $%d)", idx, idx))
		args = append(args, *warehouseID)
		idx++
	}
	if q := strings.TrimSpace(search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf("(t.transfer_no ILIKE $%d OR COALESCE(wf.warehouse_name,'') ILIKE $%d OR COALESCE(wt.warehouse_name,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, like)
		idx++
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			t.transfer_id, t.tenant_id, t.transfer_no, TO_CHAR(t.transfer_date, 'YYYY-MM-DD'),
			t.transfer_mode,
			t.from_entity_id, COALESCE(ef.entity_name,''),
			t.from_warehouse_id, COALESCE(wf.warehouse_code,''), COALESCE(wf.warehouse_name,''),
			t.to_entity_id, COALESCE(et.entity_name,''),
			t.to_warehouse_id, COALESCE(wt.warehouse_code,''), COALESCE(wt.warehouse_name,''),
			t.status, t.shipped_at, t.shipped_by, t.received_at, t.received_by,
			t.total_qty_shipped::float8, t.total_qty_received::float8, t.total_value::float8,
			t.notes, t.created_by, t.created_at,
			ic.seller_invoice_no
		FROM public.t_scm_stock_transfer t
		LEFT JOIN public.t_org_entity ef ON ef.entity_id = t.from_entity_id
		LEFT JOIN public.t_org_entity et ON et.entity_id = t.to_entity_id
		LEFT JOIN public.t_inv_warehouse wf ON wf.warehouse_id = t.from_warehouse_id
		LEFT JOIN public.t_inv_warehouse wt ON wt.warehouse_id = t.to_warehouse_id
		LEFT JOIN public.t_erp_intercompany_tx ic ON ic.transfer_id = t.transfer_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY t.created_at DESC, t.transfer_id DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.StockTransfer, 0)
	for rows.Next() {
		var tr domain.StockTransfer
		if err := rows.Scan(
			&tr.TransferID, &tr.TenantID, &tr.TransferNo, &tr.TransferDate,
			&tr.TransferMode,
			&tr.FromEntityID, &tr.FromEntityName,
			&tr.FromWarehouseID, &tr.FromWarehouseCode, &tr.FromWarehouseName,
			&tr.ToEntityID, &tr.ToEntityName,
			&tr.ToWarehouseID, &tr.ToWarehouseCode, &tr.ToWarehouseName,
			&tr.Status, &tr.ShippedAt, &tr.ShippedBy, &tr.ReceivedAt, &tr.ReceivedBy,
			&tr.TotalQtyShipped, &tr.TotalQtyReceived, &tr.TotalValue,
			&tr.Notes, &tr.CreatedBy, &tr.CreatedAt,
			&tr.IntercoInvoiceNo,
		); err != nil {
			return nil, err
		}
		out = append(out, tr)
	}
	return out, rows.Err()
}

// GetStockTransfer fetches a single transfer header and its line items.
func (r *BackofficeRepository) GetStockTransfer(ctx context.Context, transferID int64) (*domain.StockTransfer, error) {
	list, err := r.ListStockTransfers(ctx, "ALL", "ALL", nil, nil, "")
	if err != nil {
		return nil, err
	}
	var found *domain.StockTransfer
	for i := range list {
		if list[i].TransferID == transferID {
			found = &list[i]
			break
		}
	}
	if found == nil {
		return nil, domain.ErrNotFound
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			i.transfer_item_id, i.transfer_id, i.kode_produk, COALESCE(p.nama_produk, i.kode_produk),
			i.from_location_id, i.to_location_id, i.batch_no,
			CASE WHEN i.expiry_date IS NOT NULL THEN TO_CHAR(i.expiry_date, 'YYYY-MM-DD') ELSE NULL END,
			i.qty_requested::float8, i.qty_shipped::float8, i.qty_received::float8,
			i.unit_cost::float8, i.transfer_price::float8, i.notes
		FROM public.t_scm_stock_transfer_item i
		LEFT JOIN public.t_produk p ON p.kode_produk = i.kode_produk
		WHERE i.transfer_id = $1
		ORDER BY i.transfer_item_id ASC`, transferID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.StockTransferItem, 0)
	for rows.Next() {
		var it domain.StockTransferItem
		if err := rows.Scan(
			&it.TransferItemID, &it.TransferID, &it.KodeProduk, &it.NamaProduk,
			&it.FromLocationID, &it.ToLocationID, &it.BatchNo, &it.ExpiryDate,
			&it.QtyRequested, &it.QtyShipped, &it.QtyReceived,
			&it.UnitCost, &it.TransferPrice, &it.Notes,
		); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	found.Items = items
	return found, rows.Err()
}

// CreateStockTransfer creates a new transfer order and auto-detects INTERNAL vs INTER_COMPANY mode.
func (r *BackofficeRepository) CreateStockTransfer(ctx context.Context, in domain.StockTransferCreateInput, actor string) (*domain.StockTransfer, error) {
	if in.FromWarehouseID <= 0 || in.ToWarehouseID <= 0 {
		return nil, fmt.Errorf("%w: gudang asal dan gudang tujuan wajib dipilih", domain.ErrInvalidInput)
	}
	if in.FromWarehouseID == in.ToWarehouseID {
		return nil, fmt.Errorf("%w: gudang asal dan gudang tujuan harus berbeda", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 item barang harus dimasukkan", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}
	trDate := strings.TrimSpace(in.TransferDate)
	if trDate == "" {
		trDate = time.Now().Format("2006-01-02")
	}

	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		fromWC, err := loadWarehouseOrgContext(ctx, tx, in.FromWarehouseID)
		if err != nil {
			return err
		}
		toWC, err := loadWarehouseOrgContext(ctx, tx, in.ToWarehouseID)
		if err != nil {
			return err
		}
		if fromWC.TenantID != toWC.TenantID {
			return fmt.Errorf("%w: transfer stok hanya diizinkan di dalam Holding/Tenant yang sama", domain.ErrForbidden)
		}

		mode := strings.ToUpper(strings.TrimSpace(in.TransferMode))
		if fromWC.EntityID != toWC.EntityID {
			mode = "INTER_COMPANY"
		} else if mode != "CONSIGNMENT_EVENT" {
			mode = "INTERNAL"
		}

		trNo, err := nextERPDocNo(ctx, tx, fromWC.TenantID, "TRF", "TRF")
		if err != nil {
			return err
		}

		var totalVal float64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_scm_stock_transfer (
				tenant_id, transfer_no, transfer_date, transfer_mode,
				from_entity_id, from_branch_id, from_outlet_id, from_warehouse_id,
				to_entity_id, to_branch_id, to_outlet_id, to_warehouse_id,
				status, notes, created_by
			)
			VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10,$11,$12,'DRAFT',NULLIF($13,''),$14)
			RETURNING transfer_id`,
			fromWC.TenantID, trNo, trDate, mode,
			fromWC.EntityID, fromWC.BranchID, fromWC.OutletID, fromWC.WarehouseID,
			toWC.EntityID, toWC.BranchID, toWC.OutletID, toWC.WarehouseID,
			strings.TrimSpace(in.Notes), actor,
		).Scan(&newID); err != nil {
			return err
		}

		for _, it := range in.Items {
			code := strings.TrimSpace(it.KodeProduk)
			if code == "" || it.QtyRequested <= 0 {
				return fmt.Errorf("%w: kode produk dan qty (>0) wajib diisi", domain.ErrInvalidInput)
			}
			var prodHPP float64
			if err := tx.QueryRow(ctx, `SELECT COALESCE(hpp, 0)::float8 FROM public.t_produk WHERE kode_produk = $1`, code).Scan(&prodHPP); err != nil {
				return fmt.Errorf("%w: produk %s tidak ditemukan", domain.ErrInvalidInput, code)
			}
			unitCost := it.UnitCost
			if unitCost <= 0 {
				unitCost = prodHPP
			}
			trPrice := it.TransferPrice
			if trPrice <= 0 {
				trPrice = unitCost
			}
			totalVal += it.QtyRequested * trPrice

			fromLoc, _ := resolveDefaultLocationID(ctx, tx, fromWC.WarehouseID, it.FromLocationID)
			toLoc, _ := resolveDefaultLocationID(ctx, tx, toWC.WarehouseID, it.ToLocationID)
			var expArg any
			if s := strings.TrimSpace(it.ExpiryDate); s != "" {
				expArg = s
			}

			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_scm_stock_transfer_item (
					tenant_id, transfer_id, kode_produk, from_location_id, to_location_id,
					batch_no, expiry_date, qty_requested, qty_shipped, qty_received,
					unit_cost, transfer_price, notes
				)
				VALUES ($1,$2,$3,$4,$5,NULLIF($6,''),$7::date,$8,0,0,$9,$10,NULLIF($11,''))`,
				fromWC.TenantID, newID, code, fromLoc, toLoc,
				strings.TrimSpace(it.BatchNo), expArg, it.QtyRequested, unitCost, trPrice, strings.TrimSpace(it.Notes),
			); err != nil {
				return err
			}
		}

		_, err = tx.Exec(ctx, `UPDATE public.t_scm_stock_transfer SET total_value = $2 WHERE transfer_id = $1`, newID, totalVal)
		return err
	})
	if err != nil {
		return nil, err
	}

	if in.AutoShip {
		return r.ShipStockTransfer(ctx, newID, actor)
	}
	return r.GetStockTransfer(ctx, newID)
}

// ShipStockTransfer deducts stock from source warehouse and transitions transfer to IN_TRANSIT.
func (r *BackofficeRepository) ShipStockTransfer(ctx context.Context, transferID int64, actor string) (*domain.StockTransfer, error) {
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var trNo, status, mode string
		var fromWhID, toWhID, toEntityID int64
		if err := tx.QueryRow(ctx, `
			SELECT transfer_no, status, transfer_mode, from_warehouse_id, to_warehouse_id, to_entity_id
			FROM public.t_scm_stock_transfer
			WHERE transfer_id = $1 FOR UPDATE`, transferID).Scan(&trNo, &status, &mode, &fromWhID, &toWhID, &toEntityID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != "DRAFT" && status != "APPROVED" {
			return fmt.Errorf("%w: transfer berstatus %s tidak dapat dikirim", domain.ErrInvalidInput, status)
		}

		fromWC, err := loadWarehouseOrgContext(ctx, tx, fromWhID)
		if err != nil {
			return err
		}

		rows, err := tx.Query(ctx, `
			SELECT transfer_item_id, kode_produk, from_location_id, COALESCE(batch_no,''),
			       CASE WHEN expiry_date IS NOT NULL THEN TO_CHAR(expiry_date,'YYYY-MM-DD') ELSE NULL END,
			       qty_requested::float8, unit_cost::float8, transfer_price::float8
			FROM public.t_scm_stock_transfer_item
			WHERE transfer_id = $1`, transferID)
		if err != nil {
			return err
		}
		type itemRow struct {
			id                        int64
			code, batch               string
			fromLoc                   *int64
			exp                       *string
			qtyReq, unitCost, trPrice float64
		}
		items := make([]itemRow, 0)
		for rows.Next() {
			var it itemRow
			if err := rows.Scan(&it.id, &it.code, &it.fromLoc, &it.batch, &it.exp, &it.qtyReq, &it.unitCost, &it.trPrice); err != nil {
				rows.Close()
				return err
			}
			items = append(items, it)
		}
		rows.Close()

		var totShip, totVal float64
		for _, it := range items {
			if err := applyWarehouseStockDelta(
				ctx, tx, fromWC, it.fromLoc, it.code, it.batch, it.exp,
				-it.qtyReq, it.unitCost, trNo,
				fmt.Sprintf("Transfer Keluar %s (%s)", trNo, mode),
			); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE public.t_scm_stock_transfer_item SET qty_shipped = $2 WHERE transfer_item_id = $1`, it.id, it.qtyReq); err != nil {
				return err
			}
			totShip += it.qtyReq
			totVal += it.qtyReq * it.trPrice
		}

		if _, err := tx.Exec(ctx, `
			UPDATE public.t_scm_stock_transfer
			SET status = 'IN_TRANSIT', shipped_at = NOW(), shipped_by = $2,
			    total_qty_shipped = $3, total_value = $4, updated_at = NOW()
			WHERE transfer_id = $1`, transferID, actor, totShip, totVal); err != nil {
			return err
		}

		isInterco := mode == "INTER_COMPANY"
		var counterparty any
		if isInterco {
			counterparty = toEntityID
		}
		_, _ = tx.Exec(ctx, `
			INSERT INTO public.t_inv_movement (
				tenant_id, entity_id, branch_id, outlet_id, movement_no, movement_date,
				movement_type, ref_doc_no, ref_doc_source, from_warehouse_id, to_warehouse_id,
				status, is_intercompany, counterparty_entity_id, remark, created_by
			)
			VALUES ($1,$2,$3,$4,$5,NOW(),'TRANSFER_OUT',$6,'SCM_TRANSFER',$7,$8,'POSTED',$9,$10,$11,$12)`,
			fromWC.TenantID, fromWC.EntityID, fromWC.BranchID, fromWC.OutletID,
			"MOV-OUT-"+trNo, trNo, fromWhID, toWhID, isInterco, counterparty,
			truncateString("Pengiriman Transfer "+trNo, 200), actor,
		)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetStockTransfer(ctx, transferID)
}

// ReceiveStockTransfer adds stock to destination warehouse and automatically generates
// Inter-Company Settlement (t_erp_intercompany_tx) & GL Outbox when crossing Entity boundaries.
func (r *BackofficeRepository) ReceiveStockTransfer(ctx context.Context, transferID int64, in domain.StockTransferReceiveInput, actor string) (*domain.StockTransfer, error) {
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var trNo, status, mode string
		var fromWhID, toWhID, fromEntityID, toEntityID int64
		if err := tx.QueryRow(ctx, `
			SELECT transfer_no, status, transfer_mode, from_warehouse_id, to_warehouse_id, from_entity_id, to_entity_id
			FROM public.t_scm_stock_transfer
			WHERE transfer_id = $1 FOR UPDATE`, transferID).Scan(&trNo, &status, &mode, &fromWhID, &toWhID, &fromEntityID, &toEntityID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != "IN_TRANSIT" && status != "PARTIAL_RECEIVED" {
			return fmt.Errorf("%w: hanya transfer berstatus IN_TRANSIT yang dapat diterima (status saat ini: %s)", domain.ErrInvalidInput, status)
		}

		toWC, err := loadWarehouseOrgContext(ctx, tx, toWhID)
		if err != nil {
			return err
		}

		overrideMap := make(map[int64]domain.StockTransferReceiveItemInput, len(in.Items))
		for _, o := range in.Items {
			overrideMap[o.TransferItemID] = o
		}

		rows, err := tx.Query(ctx, `
			SELECT transfer_item_id, kode_produk, to_location_id, COALESCE(batch_no,''),
			       CASE WHEN expiry_date IS NOT NULL THEN TO_CHAR(expiry_date,'YYYY-MM-DD') ELSE NULL END,
			       qty_shipped::float8, qty_received::float8, unit_cost::float8, transfer_price::float8
			FROM public.t_scm_stock_transfer_item
			WHERE transfer_id = $1`, transferID)
		if err != nil {
			return err
		}
		type itemRow struct {
			id                                 int64
			code, batch                        string
			toLoc                              *int64
			exp                                *string
			qtyShip, qtyRcvPrev, cost, trPrice float64
		}
		items := make([]itemRow, 0)
		for rows.Next() {
			var it itemRow
			if err := rows.Scan(&it.id, &it.code, &it.toLoc, &it.batch, &it.exp, &it.qtyShip, &it.qtyRcvPrev, &it.cost, &it.trPrice); err != nil {
				rows.Close()
				return err
			}
			items = append(items, it)
		}
		rows.Close()

		var totRcvNow, totValRcv float64
		allFull := true
		for _, it := range items {
			remain := it.qtyShip - it.qtyRcvPrev
			rcvQty := remain
			locID := it.toLoc
			if ov, ok := overrideMap[it.id]; ok {
				rcvQty = ov.QtyReceived
				if ov.ToLocationID != nil && *ov.ToLocationID > 0 {
					locID = ov.ToLocationID
				}
			}
			if rcvQty < 0 {
				return fmt.Errorf("%w: qty terima tidak boleh negatif", domain.ErrInvalidInput)
			}
			if rcvQty > 0 {
				if err := applyWarehouseStockDelta(
					ctx, tx, toWC, locID, it.code, it.batch, it.exp,
					rcvQty, it.trPrice, trNo,
					fmt.Sprintf("Transfer Masuk %s (%s)", trNo, mode),
				); err != nil {
					return err
				}
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_scm_stock_transfer_item
					SET qty_received = qty_received + $2, to_location_id = COALESCE($3, to_location_id)
					WHERE transfer_item_id = $1`, it.id, rcvQty, locID); err != nil {
					return err
				}
				totRcvNow += rcvQty
				totValRcv += rcvQty * it.trPrice
			}
			if it.qtyRcvPrev+rcvQty < it.qtyShip {
				allFull = false
			}
		}

		nextStatus := "RECEIVED"
		if !allFull {
			nextStatus = "PARTIAL_RECEIVED"
		}
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_scm_stock_transfer
			SET status = $2, received_at = NOW(), received_by = $3,
			    total_qty_received = total_qty_received + $4,
			    notes = CASE WHEN NULLIF($5,'') IS NOT NULL THEN COALESCE(notes || ' | ', '') || $5 ELSE notes END,
			    updated_at = NOW()
			WHERE transfer_id = $1`, transferID, nextStatus, actor, totRcvNow, strings.TrimSpace(in.Notes)); err != nil {
			return err
		}

		isInterco := mode == "INTER_COMPANY" && fromEntityID != toEntityID
		var counterparty any
		if isInterco {
			counterparty = fromEntityID
		}
		_, _ = tx.Exec(ctx, `
			INSERT INTO public.t_inv_movement (
				tenant_id, entity_id, branch_id, outlet_id, movement_no, movement_date,
				movement_type, ref_doc_no, ref_doc_source, from_warehouse_id, to_warehouse_id,
				status, is_intercompany, counterparty_entity_id, remark, created_by
			)
			VALUES ($1,$2,$3,$4,$5,NOW(),'TRANSFER_IN',$6,'SCM_TRANSFER',$7,$8,'POSTED',$9,$10,$11,$12)`,
			toWC.TenantID, toWC.EntityID, toWC.BranchID, toWC.OutletID,
			"MOV-IN-"+trNo, trNo, fromWhID, toWhID, isInterco, counterparty,
			truncateString("Penerimaan Transfer "+trNo, 200), actor,
		)

		// Auto-create Inter-Company Settlement & GL Outbox when crossing legal entities
		if isInterco && totValRcv > 0 {
			icNo, err := nextERPDocNo(ctx, tx, toWC.TenantID, "IC_INV", "IC")
			if err != nil {
				return err
			}
			_, err = tx.Exec(ctx, `
				INSERT INTO public.t_erp_intercompany_tx (
					tenant_id, seller_entity_id, buyer_entity_id, transfer_id,
					seller_invoice_no, buyer_bill_no, tx_date,
					subtotal_amount, tax_amount, total_amount, settlement_status,
					notes, created_by
				)
				VALUES ($1,$2,$3,$4,$5,$6,CURRENT_DATE,$7,0,$7,'OPEN',$8,$9)
				ON CONFLICT (tenant_id, seller_invoice_no) DO NOTHING`,
				toWC.TenantID, fromEntityID, toEntityID, transferID,
				icNo, "BILL-"+trNo, totValRcv,
				fmt.Sprintf("Auto-settlement transfer antar PT (%s)", trNo), actor,
			)
			if err != nil {
				return err
			}

			payload, _ := json.Marshal(map[string]any{
				"transfer_no":      trNo,
				"interco_inv_no":   icNo,
				"seller_entity_id": fromEntityID,
				"buyer_entity_id":  toEntityID,
				"amount":           totValRcv,
			})
			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_erp_journal_outbox (
					tenant_id, entity_id, branch_id, outlet_id,
					source_module, source_doc_no, posting_date,
					total_debit, total_credit, payload_json, status
				)
				VALUES ($1,$2,$3,$4,'INTERCO',$5,CURRENT_DATE,$6,$6,$7::jsonb,'PENDING')
				ON CONFLICT (tenant_id, source_module, source_doc_no) DO NOTHING`,
				toWC.TenantID, toWC.EntityID, toWC.BranchID, toWC.OutletID,
				icNo, totValRcv, string(payload),
			)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetStockTransfer(ctx, transferID)
}

// ListSupplierStockSalesReport returns consolidated Supplier Procurement (GRN), POS Sales, and Current Stock.
func (r *BackofficeRepository) ListSupplierStockSalesReport(ctx context.Context, f domain.SupplierStockSalesFilter) ([]domain.SupplierStockSalesRow, error) {
	startDate := strings.TrimSpace(f.StartDate)
	endDate := strings.TrimSpace(f.EndDate)
	if startDate == "" {
		startDate = time.Now().AddDate(0, -1, 0).Format("2006-01-02")
	}
	if endDate == "" {
		endDate = time.Now().Format("2006-01-02")
	}

	var tenantArg any
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		tenantArg = *tf
	}
	var entityArg any
	if f.EntityID != nil && *f.EntityID > 0 {
		entityArg = *f.EntityID
	}
	var whArg any
	if f.WarehouseID != nil && *f.WarehouseID > 0 {
		whArg = *f.WarehouseID
	}
	searchArg := strings.TrimSpace(f.Search)

	query := `
		WITH prod_scope AS (
			SELECT p.kode_produk,
			       COALESCE(NULLIF(BTRIM(p.kode_suplier), ''), 'UNASSIGNED') AS kode_suplier,
			       COALESCE(p.hpp, 0)::float8 AS hpp
			FROM public.t_produk p
			WHERE ($1::bigint IS NULL OR p.tenant_id = $1::bigint)
			  AND ($2::bigint IS NULL OR p.entity_id IS NULL OR p.entity_id = $2::bigint)
		),
		grn_agg AS (
			SELECT COALESCE(NULLIF(BTRIM(g.kode_suplier), ''), ps.kode_suplier, 'UNASSIGNED') AS kode_suplier,
			       COALESCE(SUM(gi.qty_received), 0)::float8 AS qty_grn,
			       COALESCE(SUM(gi.qty_received * gi.landed_unit_cost), 0)::float8 AS val_grn
			FROM public.t_scm_goods_receipt_item gi
			JOIN public.t_scm_goods_receipt g ON g.grn_id = gi.grn_id
			LEFT JOIN prod_scope ps ON ps.kode_produk = gi.kode_produk
			WHERE g.status = 'POSTED'
			  AND g.grn_date BETWEEN $4::date AND $5::date
			  AND ($1::bigint IS NULL OR g.tenant_id = $1::bigint)
			  AND ($2::bigint IS NULL OR g.entity_id = $2::bigint)
			  AND ($3::bigint IS NULL OR g.warehouse_id = $3::bigint)
			GROUP BY 1
		),
sales_agg AS (
SELECT ps.kode_suplier,
       COALESCE(SUM(d.jumlah) FILTER (WHERE ($7::boolean = FALSE OR d.supplier_settlement_id IS NULL) AND (COALESCE(d.is_complimentary, FALSE) = FALSE OR UPPER(COALESCE(d.cost_bearer, 'INTERNAL')) = 'INTERNAL')), 0)::float8 AS qty_sold,
       COALESCE(SUM(d.jumlah) FILTER (WHERE d.supplier_settlement_id IS NOT NULL), 0)::float8 AS qty_already_settled,
       COALESCE(SUM(CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE d.jumlah * COALESCE(d.harga, 0) END) FILTER (WHERE ($7::boolean = FALSE OR d.supplier_settlement_id IS NULL) AND COALESCE(d.is_complimentary, FALSE) = FALSE), 0)::float8 AS omzet_kotor,
       COALESCE(SUM(CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN 0 ELSE GREATEST((d.jumlah * COALESCE(d.harga, 0)) - COALESCE(d.total, d.jumlah * COALESCE(d.harga, 0)), 0) END) FILTER (WHERE ($7::boolean = FALSE OR d.supplier_settlement_id IS NULL) AND COALESCE(d.is_complimentary, FALSE) = FALSE), 0)::float8 AS diskon_item,
       COALESCE(SUM(CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE COALESCE(d.total, d.jumlah * COALESCE(d.harga, 0)) END) FILTER (WHERE ($7::boolean = FALSE OR d.supplier_settlement_id IS NULL) AND COALESCE(d.is_complimentary, FALSE) = FALSE), 0)::float8 AS omzet_bersih,
       COALESCE(SUM(d.jumlah * COALESCE(NULLIF(d.hpp_snapshot, 0), ps.hpp, 0)) FILTER (WHERE ($7::boolean = FALSE OR d.supplier_settlement_id IS NULL) AND (COALESCE(d.is_complimentary, FALSE) = FALSE OR UPPER(COALESCE(d.cost_bearer, 'INTERNAL')) = 'INTERNAL')), 0)::float8 AS total_hpp
			FROM public.t_penjualan_detail d
			JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
			JOIN prod_scope ps ON ps.kode_produk = d.kode_produk
			WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $4::date AND $5::date
			  AND UPPER(COALESCE(m.status, 'N')) = 'N'
			  AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
			  AND ($1::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $1::bigint)
			  AND ($2::bigint IS NULL OR m.entity_id = $2::bigint)
			  AND ($3::bigint IS NULL OR m.warehouse_id = $3::bigint)
			GROUP BY 1
		),
		stock_agg AS (
			SELECT ps.kode_suplier,
			       COALESCE(SUM(COALESCE(sl.qty_fisik, 0)), 0)::float8 AS qty_stock,
			       COALESCE(SUM(COALESCE(sl.qty_fisik, 0) * ps.hpp), 0)::float8 AS val_stock
			FROM public.t_stok_lokasi sl
			JOIN prod_scope ps ON ps.kode_produk = sl.kode_produk
			WHERE ($1::bigint IS NULL OR sl.tenant_id = $1::bigint)
			  AND ($2::bigint IS NULL OR sl.entity_id = $2::bigint)
			  AND ($3::bigint IS NULL OR sl.warehouse_id = $3::bigint)
			GROUP BY 1
		),
		sku_cnt AS (
			SELECT kode_suplier, COUNT(*)::int AS total_sku
			FROM prod_scope
			GROUP BY 1
		),
		all_sup AS (
			SELECT kode_suplier FROM sku_cnt
			UNION SELECT kode_suplier FROM grn_agg
			UNION SELECT kode_suplier FROM sales_agg
			UNION SELECT kode_suplier FROM stock_agg
		)
		SELECT
			a.kode_suplier,
			COALESCE(s.nama_suplier, CASE WHEN a.kode_suplier = 'UNASSIGNED' THEN 'Tanpa Supplier' ELSE a.kode_suplier END),
			COALESCE(s.kota, ''),
			COALESCE(s.telepon, ''),
			COALESCE(sc.total_sku, 0),
			COALESCE(ga.qty_grn, 0)::float8,
			COALESCE(ga.val_grn, 0)::float8,
			COALESCE(sa.qty_sold, 0)::float8,
			COALESCE(sa.qty_already_settled, 0)::float8,
			COALESCE(sa.omzet_kotor, 0)::float8,
			COALESCE(sa.diskon_item, 0)::float8,
			COALESCE(sa.omzet_bersih, 0)::float8,
			COALESCE(sa.total_hpp, 0)::float8,
			COALESCE(st.qty_stock, 0)::float8,
			COALESCE(st.val_stock, 0)::float8
		FROM all_sup a
		LEFT JOIN public.t_suplier s ON s.kode_suplier = a.kode_suplier
		LEFT JOIN sku_cnt sc ON sc.kode_suplier = a.kode_suplier
		LEFT JOIN grn_agg ga ON ga.kode_suplier = a.kode_suplier
		LEFT JOIN sales_agg sa ON sa.kode_suplier = a.kode_suplier
		LEFT JOIN stock_agg st ON st.kode_suplier = a.kode_suplier
		WHERE ($6 = '' OR a.kode_suplier ILIKE '%' || $6 || '%' OR COALESCE(s.nama_suplier, '') ILIKE '%' || $6 || '%')
		ORDER BY COALESCE(sa.omzet_bersih, 0) DESC, COALESCE(st.val_stock, 0) DESC, a.kode_suplier ASC`

	rows, err := r.pool.Query(ctx, query, tenantArg, entityArg, whArg, startDate, endDate, searchArg, f.OnlyUnsettled)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.SupplierStockSalesRow, 0)
	for rows.Next() {
		var rRow domain.SupplierStockSalesRow
		if err := rows.Scan(
			&rRow.KodeSuplier, &rRow.NamaSuplier, &rRow.KotaSuplier, &rRow.TeleponSuplier,
			&rRow.TotalSKU, &rRow.QtyDiterimaGRN, &rRow.NilaiDiterimaGRN,
			&rRow.QtyTerjual, &rRow.QtyAlreadySettled, &rRow.OmzetKotor, &rRow.DiskonItem, &rRow.OmzetBersih, &rRow.TotalHPP,
			&rRow.StokSaatIni, &rRow.NilaiStokSaatIni,
		); err != nil {
			return nil, err
		}
		rRow.EstimasiMargin = rRow.OmzetBersih - rRow.TotalHPP
		denom := rRow.QtyTerjual + rRow.StokSaatIni
		if denom > 0 {
			rRow.SellThroughPct = (rRow.QtyTerjual / denom) * 100
		}
		out = append(out, rRow)
	}
	return out, rows.Err()
}

// GetSupplierStockSalesDetails returns per-SKU breakdown of GRN, POS Sales, status_pajak, disc_avg, and Current Stock.
// Pass kodeSuplier = "" or "ALL" to export across all suppliers for the active filter.
func (r *BackofficeRepository) GetSupplierStockSalesDetails(ctx context.Context, kodeSuplier string, f domain.SupplierStockSalesFilter) ([]domain.SupplierStockSalesProductRow, error) {
	sup := strings.TrimSpace(kodeSuplier)
	if strings.EqualFold(sup, "ALL") {
		sup = ""
	}
	startDate := strings.TrimSpace(f.StartDate)
	endDate := strings.TrimSpace(f.EndDate)
	if startDate == "" {
		startDate = time.Now().AddDate(0, -1, 0).Format("2006-01-02")
	}
	if endDate == "" {
		endDate = time.Now().Format("2006-01-02")
	}

	var tenantArg, entityArg, whArg any
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		tenantArg = *tf
	}
	if f.EntityID != nil && *f.EntityID > 0 {
		entityArg = *f.EntityID
	}
	if f.WarehouseID != nil && *f.WarehouseID > 0 {
		whArg = *f.WarehouseID
	}
	pameranArg := strings.TrimSpace(f.KodePameran)
	multiSups := make([]string, 0, len(f.KodeSupliers))
	for _, s := range f.KodeSupliers {
		if v := strings.ToLower(strings.TrimSpace(s)); v != "" {
			multiSups = append(multiSups, v)
		}
	}
	if len(multiSups) == 0 && sup != "" {
		multiSups = append(multiSups, strings.ToLower(sup))
	}

	query := `
		WITH prod AS (
			SELECT
			       COALESCE(NULLIF(BTRIM(p.kode_suplier), ''), 'UNASSIGNED') AS kode_suplier,
			       COALESCE(s.nama_suplier, p.nama_suplier, 'Tanpa Supplier') AS nama_suplier,
			       COALESCE(NULLIF(BTRIM(p.status_pajak), ''), 'E') AS status_pajak,
			       p.kode_produk,
			       COALESCE(p.nama_produk, p.kode_produk) AS nama_produk,
			       COALESCE(p.kode_barcode, '') AS kode_barcode,
			       COALESCE(p.harga, 0)::float8 AS harga_jual,
			       COALESCE(p.hpp, 0)::float8 AS hpp
			FROM public.t_produk p
			LEFT JOIN public.t_suplier s ON s.kode_suplier = p.kode_suplier
			WHERE (cardinality($1::text[]) = 0
			       OR LOWER(COALESCE(NULLIF(BTRIM(p.kode_suplier), ''), 'unassigned')) = ANY($1::text[])
			       OR ('non-supplier' = ANY($1::text[]) AND NULLIF(BTRIM(COALESCE(p.kode_suplier, '')), '') IS NULL))
			  AND ($2::bigint IS NULL OR p.tenant_id = $2::bigint)
			  AND ($3::bigint IS NULL OR p.entity_id IS NULL OR p.entity_id = $3::bigint)
		),
		grn_p AS (
			SELECT gi.kode_produk,
			       COALESCE(SUM(gi.qty_received), 0)::float8 AS qty_grn,
			       COALESCE(SUM(gi.qty_received * gi.landed_unit_cost), 0)::float8 AS val_grn
			FROM public.t_scm_goods_receipt_item gi
			JOIN public.t_scm_goods_receipt g ON g.grn_id = gi.grn_id
			WHERE g.status = 'POSTED'
			  AND g.grn_date BETWEEN $5::date AND $6::date
			  AND ($2::bigint IS NULL OR g.tenant_id = $2::bigint)
			  AND ($3::bigint IS NULL OR g.entity_id = $3::bigint)
			  AND ($4::bigint IS NULL OR g.warehouse_id = $4::bigint)
			GROUP BY 1
		),
		sales_p AS (
			SELECT d.kode_produk,
			       COALESCE(SUM(d.jumlah) FILTER (WHERE $9::boolean = FALSE OR d.supplier_settlement_id IS NULL), 0)::float8 AS qty_sold,
			       COALESCE(SUM(d.jumlah) FILTER (WHERE d.supplier_settlement_id IS NOT NULL), 0)::float8 AS qty_already_settled,
			       COALESCE(SUM(CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE d.jumlah * COALESCE(d.harga, 0) END) FILTER (WHERE $9::boolean = FALSE OR d.supplier_settlement_id IS NULL), 0)::float8 AS omzet_kotor,
			       COALESCE(SUM(CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN 0 ELSE GREATEST((d.jumlah * COALESCE(d.harga, 0)) - COALESCE(d.total, d.jumlah * COALESCE(d.harga, 0)), 0) END) FILTER (WHERE $9::boolean = FALSE OR d.supplier_settlement_id IS NULL), 0)::float8 AS diskon_item,
			       COALESCE(SUM(CASE WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0) ELSE COALESCE(d.total, d.jumlah * COALESCE(d.harga, 0)) END) FILTER (WHERE $9::boolean = FALSE OR d.supplier_settlement_id IS NULL), 0)::float8 AS omzet_bersih
			FROM public.t_penjualan_detail d
			JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
			WHERE COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $5::date AND $6::date
			  AND UPPER(COALESCE(m.status, 'N')) = 'N'
			  AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
			  AND ($2::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
			  AND ($3::bigint IS NULL OR m.entity_id = $3::bigint)
			  AND ($4::bigint IS NULL OR m.warehouse_id = $4::bigint)
			  AND ($7 = '' OR LOWER(COALESCE(m.kode_pameran, '')) = LOWER($7))
			GROUP BY 1
		),
		stock_p AS (
			SELECT sl.kode_produk, COALESCE(SUM(COALESCE(sl.qty_fisik, 0)), 0)::float8 AS qty_stock
			FROM public.t_stok_lokasi sl
			WHERE ($2::bigint IS NULL OR sl.tenant_id = $2::bigint)
			  AND ($3::bigint IS NULL OR sl.entity_id = $3::bigint)
			  AND ($4::bigint IS NULL OR sl.warehouse_id = $4::bigint)
			  AND ($7 = '' OR LOWER(COALESCE(sl.kode_cabang, '')) = LOWER($7))
			GROUP BY 1
		)
		SELECT
			p.kode_suplier, p.nama_suplier, p.status_pajak,
			p.kode_produk, p.nama_produk, p.kode_barcode, p.harga_jual, p.hpp,
			COALESCE(g.qty_grn, 0)::float8, COALESCE(g.val_grn, 0)::float8,
			COALESCE(s.qty_sold, 0)::float8,
			COALESCE(s.qty_already_settled, 0)::float8,
			COALESCE(s.omzet_kotor, 0)::float8,
			COALESCE(s.diskon_item, 0)::float8,
			COALESCE(s.omzet_bersih, 0)::float8,
			(COALESCE(s.qty_sold, 0) * p.hpp)::float8,
			COALESCE(st.qty_stock, 0)::float8,
			(COALESCE(st.qty_stock, 0) * p.hpp)::float8
		FROM prod p
		LEFT JOIN grn_p g ON g.kode_produk = p.kode_produk
		LEFT JOIN sales_p s ON s.kode_produk = p.kode_produk
		LEFT JOIN stock_p st ON st.kode_produk = p.kode_produk
		WHERE ($8 = FALSE OR COALESCE(s.qty_sold, 0) > 0)
		ORDER BY p.status_pajak ASC, COALESCE(s.omzet_bersih, 0) DESC, p.kode_produk ASC`

	rows, err := r.pool.Query(ctx, query, multiSups, tenantArg, entityArg, whArg, startDate, endDate, pameranArg, f.OnlySold, f.OnlyUnsettled)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.SupplierStockSalesProductRow, 0)
	for rows.Next() {
		var rRow domain.SupplierStockSalesProductRow
		if err := rows.Scan(
			&rRow.KodeSuplier, &rRow.NamaSuplier, &rRow.StatusPajak,
			&rRow.KodeProduk, &rRow.NamaProduk, &rRow.KodeBarcode, &rRow.HargaJual, &rRow.HPP,
			&rRow.QtyDiterimaGRN, &rRow.NilaiDiterimaGRN,
			&rRow.QtyTerjual, &rRow.QtyAlreadySettled, &rRow.OmzetKotor, &rRow.DiskonItem, &rRow.OmzetBersih, &rRow.TotalHPP,
			&rRow.StokSaatIni, &rRow.NilaiStokSaatIni,
		); err != nil {
			return nil, err
		}
		// Compute exact average discount percentage (0..100) so ERP import (disc_avg / 100) matches omzet_bersih
		if rRow.OmzetKotor > 0 {
			discTotal := rRow.OmzetKotor - rRow.OmzetBersih
			if discTotal < 0 {
				discTotal = 0
			}
			rRow.DiscAvg = (discTotal / rRow.OmzetKotor) * 100
		}
		out = append(out, rRow)
	}
	return out, rows.Err()
}
