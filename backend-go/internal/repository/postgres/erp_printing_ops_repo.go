package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type ERPPrintingOpsRepository struct {
	db *pgxpool.Pool
}

func NewERPPrintingOpsRepository(db *pgxpool.Pool) *ERPPrintingOpsRepository {
	return &ERPPrintingOpsRepository{db: db}
}

func (r *ERPPrintingOpsRepository) defaultEntityPrn(ctx context.Context, tenantID int64, req int64) int64 {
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

// --- Printing Cost Estimator ---

func (r *ERPPrintingOpsRepository) ListPrintEstimates(ctx context.Context, status string) ([]domain.PrintEstimate, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("tenant_id = $%d", len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("status = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT estimate_id, estimate_no, tenant_id, entity_id, TO_CHAR(estimate_date,'YYYY-MM-DD'),
		       customer_code, customer_name, book_title, kode_produk, oplah,
		       trim_width_cm::float8, trim_height_cm::float8, binding_type, margin_pct::float8,
		       total_material_cost::float8, total_plate_cost::float8, total_print_labor_bop::float8,
		       total_finishing_outsource::float8, total_hpp::float8, hpp_per_copy::float8, suggested_price_per_copy::float8,
		       converted_sq_id, converted_sq_no, status, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_mfg_print_estimate
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY estimate_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.PrintEstimate, 0)
	for rows.Next() {
		var d domain.PrintEstimate
		if err := rows.Scan(&d.EstimateID, &d.EstimateNo, &d.TenantID, &d.EntityID, &d.EstimateDate,
			&d.CustomerCode, &d.CustomerName, &d.BookTitle, &d.KodeProduk, &d.Oplah,
			&d.TrimWidthCm, &d.TrimHeightCm, &d.BindingType, &d.MarginPct,
			&d.TotalMaterialCost, &d.TotalPlateCost, &d.TotalPrintLaborBOP,
			&d.TotalFinishingOutsource, &d.TotalHPP, &d.HPPPerCopy, &d.SuggestedPricePerCopy,
			&d.ConvertedSQID, &d.ConvertedSQNo, &d.Status, &d.Notes, &d.CreatedBy, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPPrintingOpsRepository) GetPrintEstimate(ctx context.Context, estimateID int64) (*domain.PrintEstimate, error) {
	where := "estimate_id = $1"
	args := []any{estimateID}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where += " AND tenant_id = $2"
	}
	var d domain.PrintEstimate
	err := r.db.QueryRow(ctx, `
		SELECT estimate_id, estimate_no, tenant_id, entity_id, TO_CHAR(estimate_date,'YYYY-MM-DD'),
		       customer_code, customer_name, book_title, kode_produk, oplah,
		       trim_width_cm::float8, trim_height_cm::float8, binding_type, margin_pct::float8,
		       total_material_cost::float8, total_plate_cost::float8, total_print_labor_bop::float8,
		       total_finishing_outsource::float8, total_hpp::float8, hpp_per_copy::float8, suggested_price_per_copy::float8,
		       converted_sq_id, converted_sq_no, status, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_mfg_print_estimate WHERE `+where, args...).Scan(
		&d.EstimateID, &d.EstimateNo, &d.TenantID, &d.EntityID, &d.EstimateDate,
		&d.CustomerCode, &d.CustomerName, &d.BookTitle, &d.KodeProduk, &d.Oplah,
		&d.TrimWidthCm, &d.TrimHeightCm, &d.BindingType, &d.MarginPct,
		&d.TotalMaterialCost, &d.TotalPlateCost, &d.TotalPrintLaborBOP,
		&d.TotalFinishingOutsource, &d.TotalHPP, &d.HPPPerCopy, &d.SuggestedPricePerCopy,
		&d.ConvertedSQID, &d.ConvertedSQNo, &d.Status, &d.Notes, &d.CreatedBy, &d.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
		SELECT comp_id, estimate_id, seq, comp_type, comp_name, paper_sku, pages, imposition_up,
		       colors_front, colors_back, insheet_pct::float8, plano_sheets::float8, paper_unit_price::float8,
		       material_cost::float8, plate_qty, plate_unit_cost::float8, plate_cost::float8,
		       machine_bop_btkl::float8, finishing_cost::float8, subtotal_cost::float8, COALESCE(notes,'')
		FROM public.t_mfg_print_estimate_comp WHERE estimate_id = $1 ORDER BY seq ASC`, estimateID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	d.Components = make([]domain.PrintEstimateComp, 0)
	for rows.Next() {
		var c domain.PrintEstimateComp
		if err := rows.Scan(&c.CompID, &c.EstimateID, &c.Seq, &c.CompType, &c.CompName, &c.PaperSKU, &c.Pages, &c.ImpositionUp,
			&c.ColorsFront, &c.ColorsBack, &c.InsheetPct, &c.PlanoSheets, &c.PaperUnitPrice,
			&c.MaterialCost, &c.PlateQty, &c.PlateUnitCost, &c.PlateCost,
			&c.MachineBOPBTKL, &c.FinishingCost, &c.SubtotalCost, &c.Notes); err != nil {
			return nil, err
		}
		d.Components = append(d.Components, c)
	}
	return &d, rows.Err()
}

func (r *ERPPrintingOpsRepository) CreatePrintEstimate(ctx context.Context, in domain.PrintEstimateCreateInput, calc domain.PrintEstimatePreviewResult, actor string) (*domain.PrintEstimate, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityPrn(ctx, tID, in.EntityID)
	estDate := strings.TrimSpace(in.EstimateDate)
	if estDate == "" {
		estDate = time.Now().Format("2006-01-02")
	}
	tw, th := in.TrimWidthCm, in.TrimHeightCm
	if tw <= 0 {
		tw = 14.8
	}
	if th <= 0 {
		th = 21.0
	}
	var estID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		estNo, err := nextERPDocNo(ctx, tx, tID, "EST", "EST")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_mfg_print_estimate (
				estimate_no, tenant_id, entity_id, estimate_date, customer_code, customer_name,
				book_title, kode_produk, oplah, trim_width_cm, trim_height_cm, binding_type, margin_pct,
				total_material_cost, total_plate_cost, total_print_labor_bop, total_finishing_outsource,
				total_hpp, hpp_per_copy, suggested_price_per_copy, status, notes, created_by
			) VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'DRAFT',NULLIF($21,''),$22)
			RETURNING estimate_id`,
			estNo, tID, entID, estDate, strings.TrimSpace(in.CustomerCode), strings.TrimSpace(in.CustomerName),
			in.BookTitle, strings.ToUpper(strings.TrimSpace(in.KodeProduk)), in.Oplah, tw, th, in.BindingType, calc.MarginPct,
			calc.TotalMaterialCost, calc.TotalPlateCost, calc.TotalPrintLaborBOP, calc.TotalFinishingOutsource,
			calc.TotalHPP, calc.HPPPerCopy, calc.SuggestedPricePerCopy, in.Notes, actor,
		).Scan(&estID); err != nil {
			return err
		}
		for _, c := range calc.Components {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_mfg_print_estimate_comp (
					estimate_id, seq, comp_type, comp_name, paper_sku, pages, imposition_up,
					colors_front, colors_back, insheet_pct, plano_sheets, paper_unit_price, material_cost,
					plate_qty, plate_unit_cost, plate_cost, machine_bop_btkl, finishing_cost, subtotal_cost, notes
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,NULLIF($20,''))`,
				estID, c.Seq, c.CompType, c.CompName, c.PaperSKU, c.Pages, c.ImpositionUp,
				c.ColorsFront, c.ColorsBack, c.InsheetPct, c.PlanoSheets, c.PaperUnitPrice, c.MaterialCost,
				c.PlateQty, c.PlateUnitCost, c.PlateCost, c.MachineBOPBTKL, c.FinishingCost, c.SubtotalCost, c.Notes,
			); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetPrintEstimate(ctx, estID)
}

func (r *ERPPrintingOpsRepository) ApprovePrintEstimate(ctx context.Context, estimateID int64, _ string) (*domain.PrintEstimate, error) {
	tID := dnaTenantWriteID(ctx)
	ct, err := r.db.Exec(ctx, `UPDATE public.t_mfg_print_estimate SET status='APPROVED', updated_at=NOW() WHERE estimate_id=$1 AND tenant_id=$2 AND status='DRAFT'`, estimateID, tID)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: hanya estimasi DRAFT yang dapat disetujui", domain.ErrInvalidInput)
	}
	return r.GetPrintEstimate(ctx, estimateID)
}

func (r *ERPPrintingOpsRepository) ConvertPrintEstimateToSQ(ctx context.Context, estimateID int64, actor string) (*domain.PrintEstimate, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		var estNo, custCode, custName, title, sku, status string
		var oplah int
		var price float64
		if err := tx.QueryRow(ctx, `
			SELECT entity_id, estimate_no, customer_code, customer_name, book_title, kode_produk, oplah, suggested_price_per_copy::float8, status
			FROM public.t_mfg_print_estimate WHERE estimate_id=$1 AND tenant_id=$2 FOR UPDATE`,
			estimateID, tID).Scan(&entID, &estNo, &custCode, &custName, &title, &sku, &oplah, &price, &status); err != nil {
			return domain.ErrNotFound
		}
		if status == "CONVERTED_SQ" || status == "CANCELLED" {
			return fmt.Errorf("%w: estimasi berstatus %s tidak dapat dikonversi", domain.ErrInvalidInput, status)
		}
		if custCode == "" {
			custCode = "PROSPECT"
		}
		if custName == "" {
			custName = "Pelanggan Proyek Cetak"
		}
		if sku == "" {
			sku = "PRINT-" + estNo
		}
		subtotal := math.Round(float64(oplah)*price*100) / 100
		sqNo, err := nextERPDocNo(ctx, tx, tID, "SQ", "SQ")
		if err != nil {
			return err
		}
		var sqID int64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_sls_quotation (
				quotation_no, tenant_id, entity_id, quotation_date, kode_customer, customer_name,
				subtotal, tax_pct, tax_amount, grand_total, status, notes, created_by
			) VALUES ($1,$2,$3,CURRENT_DATE,$4,$5,$6,0,0,$6,'DRAFT',$7,$8)
			RETURNING quotation_id`,
			sqNo, tID, entID, custCode, custName, subtotal,
			fmt.Sprintf("Konversi dari Estimasi Cetak %s (%s)", estNo, title), actor,
		).Scan(&sqID); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO public.t_sls_quotation_item (quotation_id, seq, kode_produk, nama_produk, uom, qty, unit_price, discount_pct, line_total)
			VALUES ($1,1,$2,$3,'EX', $4, $5, 0, $6)`, sqID, sku, title, oplah, price, subtotal)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE public.t_mfg_print_estimate
			SET status='CONVERTED_SQ', converted_sq_id=$2, converted_sq_no=$3, updated_at=NOW()
			WHERE estimate_id=$1`, estimateID, sqID, sqNo)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetPrintEstimate(ctx, estimateID)
}

// --- Internal Material Request & Packing (PB) ---

func (r *ERPPrintingOpsRepository) ListPBs(ctx context.Context, status string) ([]domain.InternalRequestPB, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("pb.tenant_id = $%d", len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("pb.status = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT pb.pb_id, pb.pb_no, pb.tenant_id, pb.entity_id, TO_CHAR(pb.pb_date,'YYYY-MM-DD'),
		       pb.from_warehouse_id, COALESCE(w1.warehouse_name,''), pb.to_warehouse_id, COALESCE(w2.warehouse_name,''),
		       pb.department, pb.requester_name, pb.purpose_type, pb.packed_colli, COALESCE(pb.packing_note,''),
		       pb.status, COALESCE(pb.approved_by,''), COALESCE(pb.issued_by,''), pb.issued_at,
		       COALESCE(pb.notes,''), COALESCE(pb.created_by,''), pb.created_at
		FROM public.t_inv_internal_request pb
		LEFT JOIN public.t_inv_warehouse w1 ON w1.warehouse_id = pb.from_warehouse_id
		LEFT JOIN public.t_inv_warehouse w2 ON w2.warehouse_id = pb.to_warehouse_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY pb.pb_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.InternalRequestPB, 0)
	for rows.Next() {
		var d domain.InternalRequestPB
		if err := rows.Scan(&d.PBID, &d.PBNo, &d.TenantID, &d.EntityID, &d.PBDate,
			&d.FromWarehouseID, &d.FromWarehouseName, &d.ToWarehouseID, &d.ToWarehouseName,
			&d.Department, &d.RequesterName, &d.PurposeType, &d.PackedColli, &d.PackingNote,
			&d.Status, &d.ApprovedBy, &d.IssuedBy, &d.IssuedAt, &d.Notes, &d.CreatedBy, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPPrintingOpsRepository) GetPB(ctx context.Context, pbID int64) (*domain.InternalRequestPB, error) {
	where := "pb.pb_id = $1"
	args := []any{pbID}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where += " AND pb.tenant_id = $2"
	}
	var d domain.InternalRequestPB
	err := r.db.QueryRow(ctx, `
		SELECT pb.pb_id, pb.pb_no, pb.tenant_id, pb.entity_id, TO_CHAR(pb.pb_date,'YYYY-MM-DD'),
		       pb.from_warehouse_id, COALESCE(w1.warehouse_name,''), pb.to_warehouse_id, COALESCE(w2.warehouse_name,''),
		       pb.department, pb.requester_name, pb.purpose_type, pb.packed_colli, COALESCE(pb.packing_note,''),
		       pb.status, COALESCE(pb.approved_by,''), COALESCE(pb.issued_by,''), pb.issued_at,
		       COALESCE(pb.notes,''), COALESCE(pb.created_by,''), pb.created_at
		FROM public.t_inv_internal_request pb
		LEFT JOIN public.t_inv_warehouse w1 ON w1.warehouse_id = pb.from_warehouse_id
		LEFT JOIN public.t_inv_warehouse w2 ON w2.warehouse_id = pb.to_warehouse_id
		WHERE `+where, args...).Scan(
		&d.PBID, &d.PBNo, &d.TenantID, &d.EntityID, &d.PBDate,
		&d.FromWarehouseID, &d.FromWarehouseName, &d.ToWarehouseID, &d.ToWarehouseName,
		&d.Department, &d.RequesterName, &d.PurposeType, &d.PackedColli, &d.PackingNote,
		&d.Status, &d.ApprovedBy, &d.IssuedBy, &d.IssuedAt, &d.Notes, &d.CreatedBy, &d.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
		SELECT pb_item_id, pb_id, seq, kode_produk, nama_produk, qty_requested::float8, qty_issued::float8, unit_cost::float8, batch_no, COALESCE(notes,'')
		FROM public.t_inv_internal_request_item WHERE pb_id=$1 ORDER BY seq ASC`, pbID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	d.Items = make([]domain.InternalRequestPBItem, 0)
	for rows.Next() {
		var it domain.InternalRequestPBItem
		if err := rows.Scan(&it.PBItemID, &it.PBID, &it.Seq, &it.KodeProduk, &it.NamaProduk, &it.QtyRequested, &it.QtyIssued, &it.UnitCost, &it.BatchNo, &it.Notes); err != nil {
			return nil, err
		}
		d.Items = append(d.Items, it)
	}
	return &d, rows.Err()
}

func (r *ERPPrintingOpsRepository) CreatePB(ctx context.Context, in domain.InternalRequestPBCreateInput, actor string) (*domain.InternalRequestPB, error) {
	tID := dnaTenantWriteID(ctx)
	var pbID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		if err := tx.QueryRow(ctx, `SELECT COALESCE(entity_id,1) FROM public.t_inv_warehouse WHERE warehouse_id=$1`, in.FromWarehouseID).Scan(&entID); err != nil {
			return domain.ErrNotFound
		}
		pbNo, err := nextERPDocNo(ctx, tx, tID, "PB", "PB")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_inv_internal_request (
				pb_no, tenant_id, entity_id, from_warehouse_id, to_warehouse_id,
				department, requester_name, purpose_type, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'DRAFT',NULLIF($9,''),$10)
			RETURNING pb_id`,
			pbNo, tID, entID, in.FromWarehouseID, in.ToWarehouseID,
			strings.TrimSpace(in.Department), strings.TrimSpace(in.RequesterName), in.PurposeType, in.Notes, actor,
		).Scan(&pbID); err != nil {
			return err
		}
		for i, it := range in.Items {
			sku := strings.ToUpper(strings.TrimSpace(it.KodeProduk))
			if sku == "" || it.QtyRequested <= 0 {
				continue
			}
			var nm string
			var cost float64
			_ = tx.QueryRow(ctx, `SELECT COALESCE(nama_produk, kode_produk), COALESCE(hpp,0)::float8 FROM public.t_produk WHERE UPPER(BTRIM(kode_produk))=$1 LIMIT 1`, sku).Scan(&nm, &cost)
			if nm == "" {
				nm = sku
			}
			_, err := tx.Exec(ctx, `
				INSERT INTO public.t_inv_internal_request_item (pb_id, seq, kode_produk, nama_produk, qty_requested, unit_cost, batch_no, notes)
				VALUES ($1,$2,$3,$4,$5,$6,$7,NULLIF($8,''))`, pbID, i+1, sku, nm, it.QtyRequested, cost, strings.TrimSpace(it.BatchNo), it.Notes)
			if err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetPB(ctx, pbID)
}

func (r *ERPPrintingOpsRepository) ApprovePB(ctx context.Context, pbID int64, actor string) (*domain.InternalRequestPB, error) {
	tID := dnaTenantWriteID(ctx)
	ct, err := r.db.Exec(ctx, `UPDATE public.t_inv_internal_request SET status='APPROVED', approved_by=$3, updated_at=NOW() WHERE pb_id=$1 AND tenant_id=$2 AND status='DRAFT'`, pbID, tID, actor)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: hanya PB DRAFT yang dapat disetujui", domain.ErrInvalidInput)
	}
	return r.GetPB(ctx, pbID)
}

func (r *ERPPrintingOpsRepository) PackPB(ctx context.Context, pbID int64, in domain.PBPackInput, _ string) (*domain.InternalRequestPB, error) {
	tID := dnaTenantWriteID(ctx)
	ct, err := r.db.Exec(ctx, `
		UPDATE public.t_inv_internal_request
		SET status='PACKED', packed_colli=$3, packing_note=NULLIF($4,''), updated_at=NOW()
		WHERE pb_id=$1 AND tenant_id=$2 AND status IN ('APPROVED','PACKED')`, pbID, tID, in.PackedColli, in.PackingNote)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: PB harus berstatus APPROVED sebelum packing", domain.ErrInvalidInput)
	}
	return r.GetPB(ctx, pbID)
}

func (r *ERPPrintingOpsRepository) IssuePB(ctx context.Context, pbID int64, actor string) (*domain.InternalRequestPB, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID, fromWH int64
		var toWH *int64
		var status string
		if err := tx.QueryRow(ctx, `SELECT entity_id, from_warehouse_id, to_warehouse_id, status FROM public.t_inv_internal_request WHERE pb_id=$1 AND tenant_id=$2 FOR UPDATE`,
			pbID, tID).Scan(&entID, &fromWH, &toWH, &status); err != nil {
			return domain.ErrNotFound
		}
		if status != "APPROVED" && status != "PACKED" {
			return fmt.Errorf("%w: PB berstatus %s tidak dapat dikeluarkan", domain.ErrInvalidInput, status)
		}
		rows, err := tx.Query(ctx, `SELECT pb_item_id, kode_produk, qty_requested::float8, unit_cost::float8, batch_no FROM public.t_inv_internal_request_item WHERE pb_id=$1`, pbID)
		if err != nil {
			return err
		}
		type item struct {
			id      int64
			sku     string
			qty     float64
			cost    float64
			batchNo string
		}
		items := make([]item, 0)
		for rows.Next() {
			var it item
			if err := rows.Scan(&it.id, &it.sku, &it.qty, &it.cost, &it.batchNo); err != nil {
				rows.Close()
				return err
			}
			items = append(items, it)
		}
		rows.Close()
		for _, it := range items {
			if err := adjustStockAndLotTx(ctx, tx, tID, entID, fromWH, nil, it.sku, it.batchNo, -it.qty, it.cost); err != nil {
				return err
			}
			if toWH != nil && *toWH > 0 {
				if err := adjustStockAndLotTx(ctx, tx, tID, entID, *toWH, nil, it.sku, it.batchNo, it.qty, it.cost); err != nil {
					return err
				}
			}
			_, _ = tx.Exec(ctx, `UPDATE public.t_inv_internal_request_item SET qty_issued=$2 WHERE pb_item_id=$1`, it.id, it.qty)
		}
		_, err = tx.Exec(ctx, `UPDATE public.t_inv_internal_request SET status='ISSUED', issued_by=$2, issued_at=NOW(), updated_at=NOW() WHERE pb_id=$1`, pbID, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetPB(ctx, pbID)
}

// --- Unplanned Receipt / Issue & Sample (RIU) ---

func (r *ERPPrintingOpsRepository) ListRIUs(ctx context.Context, direction, status string) ([]domain.UnplannedRIU, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("u.tenant_id = $%d", len(args)))
	}
	if d := strings.ToUpper(strings.TrimSpace(direction)); d != "" {
		args = append(args, d)
		where = append(where, fmt.Sprintf("u.tx_direction = $%d", len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("u.status = $%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT u.riu_id, u.riu_no, u.tenant_id, u.entity_id, u.warehouse_id, COALESCE(w.warehouse_name,''),
		       TO_CHAR(u.tx_date,'YYYY-MM-DD'), u.tx_direction, u.reason_code, u.cost_center, u.recipient_name,
		       u.total_qty::float8, u.total_value::float8, u.status, u.journal_id,
		       COALESCE(u.notes,''), COALESCE(u.posted_by,''), u.posted_at, COALESCE(u.created_by,''), u.created_at
		FROM public.t_inv_unplanned_tx u
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = u.warehouse_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY u.riu_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.UnplannedRIU, 0)
	for rows.Next() {
		var d domain.UnplannedRIU
		if err := rows.Scan(&d.RIUID, &d.RIUNo, &d.TenantID, &d.EntityID, &d.WarehouseID, &d.WarehouseName,
			&d.TxDate, &d.TxDirection, &d.ReasonCode, &d.CostCenter, &d.RecipientName,
			&d.TotalQty, &d.TotalValue, &d.Status, &d.JournalID, &d.Notes, &d.PostedBy, &d.PostedAt, &d.CreatedBy, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPPrintingOpsRepository) GetRIU(ctx context.Context, riuID int64) (*domain.UnplannedRIU, error) {
	where := "u.riu_id = $1"
	args := []any{riuID}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where += " AND u.tenant_id = $2"
	}
	var d domain.UnplannedRIU
	err := r.db.QueryRow(ctx, `
		SELECT u.riu_id, u.riu_no, u.tenant_id, u.entity_id, u.warehouse_id, COALESCE(w.warehouse_name,''),
		       TO_CHAR(u.tx_date,'YYYY-MM-DD'), u.tx_direction, u.reason_code, u.cost_center, u.recipient_name,
		       u.total_qty::float8, u.total_value::float8, u.status, u.journal_id,
		       COALESCE(u.notes,''), COALESCE(u.posted_by,''), u.posted_at, COALESCE(u.created_by,''), u.created_at
		FROM public.t_inv_unplanned_tx u
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = u.warehouse_id
		WHERE `+where, args...).Scan(
		&d.RIUID, &d.RIUNo, &d.TenantID, &d.EntityID, &d.WarehouseID, &d.WarehouseName,
		&d.TxDate, &d.TxDirection, &d.ReasonCode, &d.CostCenter, &d.RecipientName,
		&d.TotalQty, &d.TotalValue, &d.Status, &d.JournalID, &d.Notes, &d.PostedBy, &d.PostedAt, &d.CreatedBy, &d.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
		SELECT riu_item_id, riu_id, seq, kode_produk, nama_produk, qty::float8, unit_cost::float8, line_value::float8, batch_no, COALESCE(notes,'')
		FROM public.t_inv_unplanned_tx_item WHERE riu_id=$1 ORDER BY seq ASC`, riuID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	d.Items = make([]domain.UnplannedRIUItem, 0)
	for rows.Next() {
		var it domain.UnplannedRIUItem
		if err := rows.Scan(&it.RIUItemID, &it.RIUID, &it.Seq, &it.KodeProduk, &it.NamaProduk, &it.Qty, &it.UnitCost, &it.LineValue, &it.BatchNo, &it.Notes); err != nil {
			return nil, err
		}
		d.Items = append(d.Items, it)
	}
	return &d, rows.Err()
}

func (r *ERPPrintingOpsRepository) CreateRIU(ctx context.Context, in domain.UnplannedRIUCreateInput, actor string) (*domain.UnplannedRIU, error) {
	tID := dnaTenantWriteID(ctx)
	txDate := strings.TrimSpace(in.TxDate)
	if txDate == "" {
		txDate = time.Now().Format("2006-01-02")
	}
	var riuID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		if err := tx.QueryRow(ctx, `SELECT COALESCE(entity_id,1) FROM public.t_inv_warehouse WHERE warehouse_id=$1`, in.WarehouseID).Scan(&entID); err != nil {
			return domain.ErrNotFound
		}
		riuNo, err := nextERPDocNo(ctx, tx, tID, "RIU", "RIU")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_inv_unplanned_tx (
				riu_no, tenant_id, entity_id, warehouse_id, tx_date, tx_direction, reason_code,
				cost_center, recipient_name, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,'DRAFT',NULLIF($10,''),$11)
			RETURNING riu_id`,
			riuNo, tID, entID, in.WarehouseID, txDate, in.TxDirection, in.ReasonCode,
			strings.TrimSpace(in.CostCenter), strings.TrimSpace(in.RecipientName), in.Notes, actor,
		).Scan(&riuID); err != nil {
			return err
		}
		totQty, totVal := 0.0, 0.0
		for i, it := range in.Items {
			sku := strings.ToUpper(strings.TrimSpace(it.KodeProduk))
			if sku == "" || it.Qty <= 0 {
				continue
			}
			var nm string
			var hpp float64
			_ = tx.QueryRow(ctx, `SELECT COALESCE(nama_produk, kode_produk), COALESCE(hpp,0)::float8 FROM public.t_produk WHERE UPPER(BTRIM(kode_produk))=$1 LIMIT 1`, sku).Scan(&nm, &hpp)
			if nm == "" {
				nm = sku
			}
			cost := it.UnitCost
			if cost <= 0 {
				_ = tx.QueryRow(ctx, `SELECT COALESCE(AVG(NULLIF(avg_cost,0)),0)::float8 FROM public.t_inv_stock_on_hand WHERE warehouse_id=$1 AND UPPER(BTRIM(kode_produk))=$2`, in.WarehouseID, sku).Scan(&cost)
			}
			if cost <= 0 {
				cost = hpp
			}
			val := math.Round(it.Qty*cost*100) / 100
			totQty += it.Qty
			totVal += val
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_inv_unplanned_tx_item (riu_id, seq, kode_produk, nama_produk, qty, unit_cost, line_value, batch_no, notes)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''))`,
				riuID, i+1, sku, nm, it.Qty, cost, val, strings.TrimSpace(it.BatchNo), it.Notes); err != nil {
				return err
			}
		}
		_, err = tx.Exec(ctx, `UPDATE public.t_inv_unplanned_tx SET total_qty=$2, total_value=$3 WHERE riu_id=$1`, riuID, totQty, math.Round(totVal*100)/100)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetRIU(ctx, riuID)
}

func (r *ERPPrintingOpsRepository) PostRIU(ctx context.Context, riuID int64, actor string) (*domain.UnplannedRIU, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID, whID int64
		var riuNo, dir, reason, status string
		var totVal float64
		if err := tx.QueryRow(ctx, `
			SELECT entity_id, warehouse_id, riu_no, tx_direction, reason_code, status, total_value::float8
			FROM public.t_inv_unplanned_tx WHERE riu_id=$1 AND tenant_id=$2 FOR UPDATE`,
			riuID, tID).Scan(&entID, &whID, &riuNo, &dir, &reason, &status, &totVal); err != nil {
			return domain.ErrNotFound
		}
		if status != "DRAFT" {
			return fmt.Errorf("%w: RIU berstatus %s tidak dapat diposting ulang", domain.ErrInvalidInput, status)
		}
		rows, err := tx.Query(ctx, `SELECT kode_produk, qty::float8, unit_cost::float8, batch_no FROM public.t_inv_unplanned_tx_item WHERE riu_id=$1`, riuID)
		if err != nil {
			return err
		}
		type rRow struct {
			sku     string
			qty     float64
			cost    float64
			batchNo string
		}
		items := make([]rRow, 0)
		for rows.Next() {
			var it rRow
			if err := rows.Scan(&it.sku, &it.qty, &it.cost, &it.batchNo); err != nil {
				rows.Close()
				return err
			}
			items = append(items, it)
		}
		rows.Close()
		sign := 1.0
		if dir == "ISSUE" {
			sign = -1.0
		}
		for _, it := range items {
			if err := adjustStockAndLotTx(ctx, tx, tID, entID, whID, nil, it.sku, it.batchNo, sign*it.qty, it.cost); err != nil {
				return err
			}
		}

		var journalID *int64
		if totVal >= 0.01 {
			var periodID, invAccID, expAccID int64
			_ = tx.QueryRow(ctx, `SELECT period_id FROM public.t_acc_period WHERE tenant_id=$1 AND entity_id=$2 AND status='OPEN' ORDER BY fiscal_year DESC, period_month DESC LIMIT 1`, tID, entID).Scan(&periodID)
			_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id=$1 AND entity_id=$2 AND posting_key='INV_ACCT' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&invAccID)
			key := "INV_DSCRP"
			if reason == "SCRAP" {
				key = "INV_SCRP"
			}
			_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id=$1 AND entity_id=$2 AND posting_key=$3 AND account_id IS NOT NULL LIMIT 1`, tID, entID, key).Scan(&expAccID)
			if expAccID == 0 {
				_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id=$1 AND entity_id=$2 AND posting_key='INV_DSCRP' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&expAccID)
			}
			if periodID > 0 && invAccID > 0 && expAccID > 0 && invAccID != expAccID {
				var jID int64
				if err := tx.QueryRow(ctx, `
					INSERT INTO public.t_acc_journal_entry (
						journal_no, tenant_id, entity_id, period_id, journal_date, posting_date,
						journal_type, source_module, source_doc_id, source_doc_no, status,
						total_debit, total_credit, description, idempotency_key, created_by, posted_by, posted_at
					) VALUES ($1,$2,$3,$4,CURRENT_DATE,NOW(),'ADJUSTMENT','RIU',$5,$6,'POSTED',$7,$7,$8,$9,$10,$10,NOW())
					RETURNING journal_id`,
					"JRN-RIU-"+riuNo, tID, entID, periodID, fmt.Sprintf("%d", riuID), riuNo,
					totVal, fmt.Sprintf("RIU %s (%s) %s", dir, reason, riuNo), fmt.Sprintf("RIU-%d", riuID), actor,
				).Scan(&jID); err == nil && jID > 0 {
					dr, cr := invAccID, expAccID
					if dir == "ISSUE" {
						dr, cr = expAccID, invAccID
					}
					_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id,line_no,account_id,debit,credit,memo) VALUES ($1,1,$2,$4,0,$5),($1,2,$3,0,$4,$5)`, jID, dr, cr, totVal, "RIU "+reason)
					journalID = &jID
				}
			}
		}
		_, err = tx.Exec(ctx, `UPDATE public.t_inv_unplanned_tx SET status='POSTED', journal_id=$2, posted_by=$3, posted_at=NOW(), updated_at=NOW() WHERE riu_id=$1`, riuID, journalID, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetRIU(ctx, riuID)
}
