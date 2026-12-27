package postgres

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type WMSEnterpriseRepository struct {
	db *pgxpool.Pool
}

func NewWMSEnterpriseRepository(db *pgxpool.Pool) *WMSEnterpriseRepository {
	return &WMSEnterpriseRepository{db: db}
}

func wmsNullableDateArg(s string) any {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return s
}

func wmsNullableStrPtr(s string) *string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return &s
}

func (r *WMSEnterpriseRepository) ListLots(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSStockLot, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	limit := filter.Limit
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "l.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if filter.WarehouseID != nil && *filter.WarehouseID > 0 {
		args = append(args, *filter.WarehouseID)
		where = append(where, "l.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(filter.QCStatus)); st != "" {
		args = append(args, st)
		where = append(where, "l.qc_status = $"+strconv.Itoa(len(args)))
	}
	if q := strings.TrimSpace(filter.Search); q != "" {
		args = append(args, "%"+q+"%")
		idx := "$" + strconv.Itoa(len(args))
		where = append(where, "(l.kode_produk ILIKE "+idx+" OR COALESCE(p.nama_produk,'') ILIKE "+idx+" OR l.batch_no ILIKE "+idx+")")
	}
	args = append(args, limit)
	sqlText := `
		SELECT
			l.lot_id, l.tenant_id, l.entity_id, l.warehouse_id, COALESCE(w.warehouse_name, ''),
			l.location_id, COALESCE(loc.location_code, ''), l.kode_produk, COALESCE(p.nama_produk, l.kode_produk),
			l.batch_no, COALESCE(TO_CHAR(l.mfg_date, 'YYYY-MM-DD'), ''), COALESCE(TO_CHAR(l.expiry_date, 'YYYY-MM-DD'), ''),
			l.qc_status, l.grn_id, l.qty_on_hand::float8, l.qty_reserved::float8, l.unit_cost::float8,
			l.received_at, COALESCE(l.notes, ''), l.updated_at
		FROM public.t_wms_stock_lot l
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = l.warehouse_id
		LEFT JOIN public.t_inv_location loc ON loc.location_id = l.location_id
		LEFT JOIN public.t_produk p ON p.kode_produk = l.kode_produk
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY l.expiry_date ASC NULLS LAST, l.received_at ASC, l.lot_id ASC
		LIMIT $` + strconv.Itoa(len(args))

	rows, err := r.db.Query(ctx, sqlText, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	today := time.Now().Truncate(24 * time.Hour)
	out := []domain.WMSStockLot{}
	for rows.Next() {
		var x domain.WMSStockLot
		if err := rows.Scan(
			&x.LotID, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
			&x.LocationID, &x.LocationCode, &x.KodeProduk, &x.NamaProduk,
			&x.BatchNo, &x.MfgDate, &x.ExpiryDate,
			&x.QCStatus, &x.GRNID, &x.QtyOnHand, &x.QtyReserved, &x.UnitCost,
			&x.ReceivedAt, &x.Notes, &x.UpdatedAt,
		); err != nil {
			return nil, err
		}
		x.QtyAvailable = service.ComputeATP(x.QtyOnHand, x.QtyReserved)
		if x.ExpiryDate != "" {
			if expT, err := time.Parse("2006-01-02", x.ExpiryDate); err == nil {
				d := int(expT.Sub(today).Hours() / 24)
				x.DaysToExpiry = &d
				x.IsExpiringSoon = d <= 30
			}
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *WMSEnterpriseRepository) UpsertLot(ctx context.Context, in domain.WMSLotUpsertInput, actor string) (*domain.WMSStockLot, error) {
	var lotID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		locID, err := resolveDefaultLocationID(ctx, tx, wc.WarehouseID, in.LocationID)
		if err != nil {
			return err
		}
		_, _, hpp := lookupProductMetaTx(ctx, tx, in.KodeProduk)
		unitCost := in.UnitCost
		if unitCost <= 0 {
			unitCost = hpp
		}
		var expPtr *string = wmsNullableStrPtr(in.ExpiryDate)

		// Lock existing lot if any
		var curID int64
		var curOnHand float64
		err = tx.QueryRow(ctx, `
			SELECT lot_id, qty_on_hand::float8
			FROM public.t_wms_stock_lot
			WHERE tenant_id = $1 AND warehouse_id = $2
			  AND COALESCE(location_id, 0) = COALESCE($3::bigint, 0)
			  AND kode_produk = $4 AND batch_no = $5
			FOR UPDATE`, wc.TenantID, wc.WarehouseID, locID, in.KodeProduk, in.BatchNo).Scan(&curID, &curOnHand)
		if errors.Is(err, pgx.ErrNoRows) {
			if in.QtyDelta < 0 && !wc.AllowNegStock {
				return fmt.Errorf("%w: stok lot %s (%s) tidak mencukupi (tersedia 0)", domain.ErrInvalidInput, in.KodeProduk, in.BatchNo)
			}
			err = tx.QueryRow(ctx, `
				INSERT INTO public.t_wms_stock_lot (
					tenant_id, entity_id, warehouse_id, location_id, kode_produk,
					batch_no, mfg_date, expiry_date, qc_status, qty_on_hand, qty_reserved, unit_cost, notes, updated_at
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10,0,$11,NULLIF($12,''),NOW())
				RETURNING lot_id`,
				wc.TenantID, wc.EntityID, wc.WarehouseID, locID, in.KodeProduk,
				in.BatchNo, wmsNullableDateArg(in.MfgDate), wmsNullableDateArg(in.ExpiryDate),
				in.QCStatus, in.QtyDelta, unitCost, strings.TrimSpace(in.Notes),
			).Scan(&lotID)
			if err != nil {
				return err
			}
		} else if err != nil {
			return err
		} else {
			newQty := curOnHand + in.QtyDelta
			if newQty < 0 && !wc.AllowNegStock {
				return fmt.Errorf("%w: stok lot %s (%s) tidak mencukupi (tersedia %.2f)", domain.ErrInvalidInput, in.KodeProduk, in.BatchNo, curOnHand)
			}
			lotID = curID
			if _, err = tx.Exec(ctx, `
				UPDATE public.t_wms_stock_lot
				SET qty_on_hand = $2,
				    mfg_date = COALESCE($3::date, mfg_date),
				    expiry_date = COALESCE($4::date, expiry_date),
				    qc_status = $5,
				    unit_cost = CASE WHEN $6 > 0 THEN $6 ELSE unit_cost END,
				    notes = COALESCE(NULLIF($7, ''), notes),
				    updated_at = NOW()
				WHERE lot_id = $1`,
				lotID, newQty, wmsNullableDateArg(in.MfgDate), wmsNullableDateArg(in.ExpiryDate),
				in.QCStatus, unitCost, strings.TrimSpace(in.Notes),
			); err != nil {
				return err
			}
		}

		if in.QtyDelta != 0 {
			if err := applyWarehouseStockDelta(ctx, tx, wc, locID, in.KodeProduk, in.BatchNo, expPtr, in.QtyDelta, unitCost, "LOT-ADJ", "Penyesuaian Lot "+in.BatchNo+" oleh "+actor); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.getLotByID(ctx, lotID)
}

func (r *WMSEnterpriseRepository) getLotByID(ctx context.Context, lotID int64) (*domain.WMSStockLot, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := "l.lot_id = $1"
	args := []any{lotID}
	if tenantID != nil {
		args = append(args, *tenantID)
		where += " AND l.tenant_id = $2"
	}
	var x domain.WMSStockLot
	err := r.db.QueryRow(ctx, `
		SELECT
			l.lot_id, l.tenant_id, l.entity_id, l.warehouse_id, COALESCE(w.warehouse_name, ''),
			l.location_id, COALESCE(loc.location_code, ''), l.kode_produk, COALESCE(p.nama_produk, l.kode_produk),
			l.batch_no, COALESCE(TO_CHAR(l.mfg_date, 'YYYY-MM-DD'), ''), COALESCE(TO_CHAR(l.expiry_date, 'YYYY-MM-DD'), ''),
			l.qc_status, l.grn_id, l.qty_on_hand::float8, l.qty_reserved::float8, l.unit_cost::float8,
			l.received_at, COALESCE(l.notes, ''), l.updated_at
		FROM public.t_wms_stock_lot l
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = l.warehouse_id
		LEFT JOIN public.t_inv_location loc ON loc.location_id = l.location_id
		LEFT JOIN public.t_produk p ON p.kode_produk = l.kode_produk
		WHERE `+where, args...).Scan(
		&x.LotID, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
		&x.LocationID, &x.LocationCode, &x.KodeProduk, &x.NamaProduk,
		&x.BatchNo, &x.MfgDate, &x.ExpiryDate,
		&x.QCStatus, &x.GRNID, &x.QtyOnHand, &x.QtyReserved, &x.UnitCost,
		&x.ReceivedAt, &x.Notes, &x.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	x.QtyAvailable = service.ComputeATP(x.QtyOnHand, x.QtyReserved)
	return &x, nil
}

func (r *WMSEnterpriseRepository) UpdateLotQC(ctx context.Context, lotID int64, qcStatus, notes, actor string) (*domain.WMSStockLot, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	args := []any{lotID, qcStatus, notes}
	where := "lot_id = $1"
	if tenantID != nil {
		args = append(args, *tenantID)
		where += " AND tenant_id = $4"
	}
	ct, err := r.db.Exec(ctx, `
		UPDATE public.t_wms_stock_lot
		SET qc_status = $2,
		    notes = CASE WHEN $3 <> '' THEN $3 ELSE notes END,
		    updated_at = NOW()
		WHERE `+where, args...)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, domain.ErrNotFound
	}
	return r.getLotByID(ctx, lotID)
}

func (r *WMSEnterpriseRepository) ListATPSummary(ctx context.Context, warehouseID *int64, search string) ([]domain.WMSATPSummary, error) {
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
	if q := strings.TrimSpace(search); q != "" {
		args = append(args, "%"+q+"%")
		idx := "$" + strconv.Itoa(len(args))
		where = append(where, "(l.kode_produk ILIKE "+idx+" OR COALESCE(p.nama_produk,'') ILIKE "+idx+")")
	}
	sqlText := `
		SELECT
			l.warehouse_id, COALESCE(w.warehouse_name, ''), l.kode_produk, COALESCE(p.nama_produk, l.kode_produk),
			COALESCE(SUM(l.qty_on_hand) FILTER (WHERE l.qc_status = 'AVAILABLE'), 0)::float8 AS avail_on_hand,
			COALESCE(SUM(l.qty_on_hand) FILTER (WHERE l.qc_status IN ('QUARANTINE','BLOCKED','EXPIRED')), 0)::float8 AS quar_qty,
			COALESCE(SUM(l.qty_reserved), 0)::float8 AS reserved_qty,
			COUNT(*)::int AS lot_cnt
		FROM public.t_wms_stock_lot l
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = l.warehouse_id
		LEFT JOIN public.t_produk p ON p.kode_produk = l.kode_produk
		WHERE ` + strings.Join(where, " AND ") + `
		GROUP BY l.warehouse_id, w.warehouse_name, l.kode_produk, p.nama_produk
		ORDER BY l.warehouse_id ASC, l.kode_produk ASC
		LIMIT 300`
	rows, err := r.db.Query(ctx, sqlText, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.WMSATPSummary{}
	for rows.Next() {
		var x domain.WMSATPSummary
		if err := rows.Scan(&x.WarehouseID, &x.WarehouseName, &x.KodeProduk, &x.NamaProduk, &x.QtyOnHand, &x.QtyQuarantine, &x.QtyReserved, &x.LotCount); err != nil {
			return nil, err
		}
		x.QtyATP = service.ComputeATP(x.QtyOnHand, x.QtyReserved)
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *WMSEnterpriseRepository) ListReservations(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSStockReservation, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "r.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if filter.WarehouseID != nil && *filter.WarehouseID > 0 {
		args = append(args, *filter.WarehouseID)
		where = append(where, "r.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(filter.Status)); st != "" {
		args = append(args, st)
		where = append(where, "r.status = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT
			r.reservation_id, r.tenant_id, r.entity_id, r.warehouse_id, COALESCE(w.warehouse_name, ''),
			r.location_id, COALESCE(loc.location_code, ''), r.lot_id, COALESCE(l.batch_no, ''),
			r.kode_produk, COALESCE(p.nama_produk, r.kode_produk), r.source_doc_type, r.source_doc_id, COALESCE(r.source_doc_no, ''),
			r.qty_reserved::float8, r.qty_fulfilled::float8, r.status, r.expires_at, COALESCE(r.notes, ''),
			COALESCE(r.created_by, ''), r.created_at, r.updated_at
		FROM public.t_wms_stock_reservation r
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = r.warehouse_id
		LEFT JOIN public.t_inv_location loc ON loc.location_id = r.location_id
		LEFT JOIN public.t_wms_stock_lot l ON l.lot_id = r.lot_id
		LEFT JOIN public.t_produk p ON p.kode_produk = r.kode_produk
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY r.created_at DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.WMSStockReservation{}
	for rows.Next() {
		var x domain.WMSStockReservation
		if err := rows.Scan(
			&x.ReservationID, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
			&x.LocationID, &x.LocationCode, &x.LotID, &x.BatchNo,
			&x.KodeProduk, &x.NamaProduk, &x.SourceDocType, &x.SourceDocID, &x.SourceDocNo,
			&x.QtyReserved, &x.QtyFulfilled, &x.Status, &x.ExpiresAt, &x.Notes,
			&x.CreatedBy, &x.CreatedAt, &x.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *WMSEnterpriseRepository) CreateReservation(ctx context.Context, in domain.WMSReservationCreateInput, actor string) (*domain.WMSStockReservation, error) {
	var res domain.WMSStockReservation
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		var targetLotID int64
		var locID *int64
		var onHand, reserved float64
		if in.LotID != nil && *in.LotID > 0 {
			err = tx.QueryRow(ctx, `
				SELECT lot_id, location_id, qty_on_hand::float8, qty_reserved::float8
				FROM public.t_wms_stock_lot
				WHERE lot_id = $1 AND tenant_id = $2 AND warehouse_id = $3 AND qc_status = 'AVAILABLE'
				FOR UPDATE`, *in.LotID, wc.TenantID, wc.WarehouseID).Scan(&targetLotID, &locID, &onHand, &reserved)
		} else {
			err = tx.QueryRow(ctx, `
				SELECT lot_id, location_id, qty_on_hand::float8, qty_reserved::float8
				FROM public.t_wms_stock_lot
				WHERE tenant_id = $1 AND warehouse_id = $2 AND kode_produk = $3
				  AND qc_status = 'AVAILABLE' AND (qty_on_hand - qty_reserved) >= $4
				ORDER BY expiry_date ASC NULLS LAST, received_at ASC, lot_id ASC
				LIMIT 1
				FOR UPDATE`, wc.TenantID, wc.WarehouseID, in.KodeProduk, in.QtyReserved).Scan(&targetLotID, &locID, &onHand, &reserved)
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("%w: stok ATP produk %s tidak mencukupi untuk reservasi %.2f", domain.ErrInvalidInput, in.KodeProduk, in.QtyReserved)
		}
		if err != nil {
			return err
		}
		avail := service.ComputeATP(onHand, reserved)
		if in.QtyReserved > avail {
			return fmt.Errorf("%w: ATP lot tidak mencukupi (tersedia %.2f, diminta %.2f)", domain.ErrInvalidInput, avail, in.QtyReserved)
		}
		if _, err := tx.Exec(ctx, `UPDATE public.t_wms_stock_lot SET qty_reserved = qty_reserved + $2, updated_at = NOW() WHERE lot_id = $1`, targetLotID, in.QtyReserved); err != nil {
			return err
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_inv_stock_on_hand SET qty_reserved = COALESCE(qty_reserved,0) + $4, updated_at = NOW() WHERE warehouse_id = $1 AND COALESCE(location_id,0) = COALESCE($2::bigint,0) AND kode_produk = $3`, wc.WarehouseID, locID, in.KodeProduk, in.QtyReserved)

		err = tx.QueryRow(ctx, `
			INSERT INTO public.t_wms_stock_reservation (
				tenant_id, entity_id, warehouse_id, location_id, lot_id, kode_produk,
				source_doc_type, source_doc_id, source_doc_no, qty_reserved, status, notes, created_by
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''),$10,'ACTIVE',NULLIF($11,''),$12)
			RETURNING reservation_id, tenant_id, entity_id, warehouse_id, location_id, lot_id, kode_produk,
			          source_doc_type, source_doc_id, COALESCE(source_doc_no,''), qty_reserved::float8, qty_fulfilled::float8,
			          status, COALESCE(notes,''), COALESCE(created_by,''), created_at, updated_at`,
			wc.TenantID, wc.EntityID, wc.WarehouseID, locID, targetLotID, in.KodeProduk,
			in.SourceDocType, in.SourceDocID, strings.TrimSpace(in.SourceDocNo), in.QtyReserved, strings.TrimSpace(in.Notes), actor,
		).Scan(
			&res.ReservationID, &res.TenantID, &res.EntityID, &res.WarehouseID, &res.LocationID, &res.LotID, &res.KodeProduk,
			&res.SourceDocType, &res.SourceDocID, &res.SourceDocNo, &res.QtyReserved, &res.QtyFulfilled,
			&res.Status, &res.Notes, &res.CreatedBy, &res.CreatedAt, &res.UpdatedAt,
		)
		return err
	})
	if err != nil {
		return nil, err
	}
	return &res, nil
}

func (r *WMSEnterpriseRepository) ReleaseReservation(ctx context.Context, reservationID int64, status, actor string) (*domain.WMSStockReservation, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	var res domain.WMSStockReservation
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		where := "reservation_id = $1"
		args := []any{reservationID}
		if tenantID != nil {
			args = append(args, *tenantID)
			where += " AND tenant_id = $2"
		}
		var curStatus string
		var lotID *int64
		var whID int64
		var locID *int64
		var sku string
		var qty float64
		err := tx.QueryRow(ctx, `SELECT status, lot_id, warehouse_id, location_id, kode_produk, qty_reserved::float8 FROM public.t_wms_stock_reservation WHERE `+where+` FOR UPDATE`, args...).Scan(&curStatus, &lotID, &whID, &locID, &sku, &qty)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		if curStatus != "ACTIVE" {
			return fmt.Errorf("%w: reservasi sudah berstatus %s", domain.ErrInvalidInput, curStatus)
		}
		if lotID != nil {
			if _, err := tx.Exec(ctx, `UPDATE public.t_wms_stock_lot SET qty_reserved = GREATEST(0, qty_reserved - $2), updated_at = NOW() WHERE lot_id = $1`, *lotID, qty); err != nil {
				return err
			}
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_inv_stock_on_hand SET qty_reserved = GREATEST(0, COALESCE(qty_reserved,0) - $4), updated_at = NOW() WHERE warehouse_id = $1 AND COALESCE(location_id,0) = COALESCE($2::bigint,0) AND kode_produk = $3`, whID, locID, sku, qty)

		return tx.QueryRow(ctx, `
			UPDATE public.t_wms_stock_reservation
			SET status = $2, qty_fulfilled = CASE WHEN $2 = 'FULFILLED' THEN qty_reserved ELSE qty_fulfilled END, updated_at = NOW()
			WHERE reservation_id = $1
			RETURNING reservation_id, tenant_id, entity_id, warehouse_id, location_id, lot_id, kode_produk,
			          source_doc_type, source_doc_id, COALESCE(source_doc_no,''), qty_reserved::float8, qty_fulfilled::float8,
			          status, COALESCE(notes,''), COALESCE(created_by,''), created_at, updated_at`,
			reservationID, status,
		).Scan(
			&res.ReservationID, &res.TenantID, &res.EntityID, &res.WarehouseID, &res.LocationID, &res.LotID, &res.KodeProduk,
			&res.SourceDocType, &res.SourceDocID, &res.SourceDocNo, &res.QtyReserved, &res.QtyFulfilled,
			&res.Status, &res.Notes, &res.CreatedBy, &res.CreatedAt, &res.UpdatedAt,
		)
	})
	if err != nil {
		return nil, err
	}
	return &res, nil
}

func (r *WMSEnterpriseRepository) ListPutawayTasks(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSPutawayTask, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "t.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if filter.WarehouseID != nil && *filter.WarehouseID > 0 {
		args = append(args, *filter.WarehouseID)
		where = append(where, "t.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(filter.Status)); st != "" {
		args = append(args, st)
		where = append(where, "t.status = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT
			t.putaway_id, t.putaway_no, t.tenant_id, t.entity_id, t.warehouse_id, COALESCE(w.warehouse_name,''),
			t.grn_id, COALESCE(t.grn_no,''), t.kode_produk, t.nama_produk, t.batch_no,
			COALESCE(TO_CHAR(t.expiry_date, 'YYYY-MM-DD'), ''),
			t.from_location_id, COALESCE(fl.location_code,''), t.to_location_id, COALESCE(tl.location_code,''),
			t.qty_expected::float8, t.qty_putaway::float8, t.unit_cost::float8, t.qc_status, t.status,
			COALESCE(t.assigned_to,''), COALESCE(t.qc_notes,''), COALESCE(t.completed_by,''), t.completed_at,
			COALESCE(t.created_by,''), t.created_at, t.updated_at
		FROM public.t_wms_putaway_task t
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = t.warehouse_id
		LEFT JOIN public.t_inv_location fl ON fl.location_id = t.from_location_id
		LEFT JOIN public.t_inv_location tl ON tl.location_id = t.to_location_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY t.created_at DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.WMSPutawayTask{}
	for rows.Next() {
		var x domain.WMSPutawayTask
		if err := rows.Scan(
			&x.PutawayID, &x.PutawayNo, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
			&x.GRNID, &x.GRNNo, &x.KodeProduk, &x.NamaProduk, &x.BatchNo,
			&x.ExpiryDate,
			&x.FromLocationID, &x.FromLocationCode, &x.ToLocationID, &x.ToLocationCode,
			&x.QtyExpected, &x.QtyPutaway, &x.UnitCost, &x.QCStatus, &x.Status,
			&x.AssignedTo, &x.QCNotes, &x.CompletedBy, &x.CompletedAt,
			&x.CreatedBy, &x.CreatedAt, &x.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *WMSEnterpriseRepository) CreatePutawayTask(ctx context.Context, in domain.WMSPutawayCreateInput, actor string) (*domain.WMSPutawayTask, error) {
	var out domain.WMSPutawayTask
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		docNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "PUT", "PUT")
		if err != nil {
			return err
		}
		name, _, hpp := lookupProductMetaTx(ctx, tx, in.KodeProduk)
		if strings.TrimSpace(in.NamaProduk) != "" {
			name = strings.TrimSpace(in.NamaProduk)
		}
		cost := in.UnitCost
		if cost <= 0 {
			cost = hpp
		}
		toLoc, err := resolveDefaultLocationID(ctx, tx, wc.WarehouseID, in.ToLocationID)
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_wms_putaway_task (
				putaway_no, tenant_id, entity_id, warehouse_id, grn_id, grn_no,
				kode_produk, nama_produk, batch_no, expiry_date, from_location_id, to_location_id,
				qty_expected, unit_cost, qc_status, status, assigned_to, qc_notes, created_by
			)
			VALUES ($1,$2,$3,$4,$5,NULLIF($6,''),$7,$8,$9,$10::date,$11,$12,$13,$14,'PENDING_QC','OPEN',NULLIF($15,''),NULLIF($16,''),$17)
			RETURNING putaway_id, putaway_no, tenant_id, entity_id, warehouse_id, grn_id, COALESCE(grn_no,''),
			          kode_produk, nama_produk, batch_no, COALESCE(TO_CHAR(expiry_date,'YYYY-MM-DD'),''),
			          from_location_id, to_location_id, qty_expected::float8, qty_putaway::float8, unit_cost::float8,
			          qc_status, status, COALESCE(assigned_to,''), COALESCE(qc_notes,''), COALESCE(created_by,''), created_at, updated_at`,
			docNo, wc.TenantID, wc.EntityID, wc.WarehouseID, in.GRNID, strings.TrimSpace(in.GRNNo),
			in.KodeProduk, name, strings.TrimSpace(in.BatchNo), wmsNullableDateArg(in.ExpiryDate),
			in.FromLocationID, toLoc, in.QtyExpected, cost, strings.TrimSpace(in.AssignedTo), strings.TrimSpace(in.QCNotes), actor,
		).Scan(
			&out.PutawayID, &out.PutawayNo, &out.TenantID, &out.EntityID, &out.WarehouseID, &out.GRNID, &out.GRNNo,
			&out.KodeProduk, &out.NamaProduk, &out.BatchNo, &out.ExpiryDate,
			&out.FromLocationID, &out.ToLocationID, &out.QtyExpected, &out.QtyPutaway, &out.UnitCost,
			&out.QCStatus, &out.Status, &out.AssignedTo, &out.QCNotes, &out.CreatedBy, &out.CreatedAt, &out.UpdatedAt,
		)
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *WMSEnterpriseRepository) CompletePutawayTask(ctx context.Context, putawayID int64, in domain.WMSPutawayCompleteInput, actor string) (*domain.WMSPutawayTask, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	var out domain.WMSPutawayTask
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		where := "putaway_id = $1"
		args := []any{putawayID}
		if tenantID != nil {
			args = append(args, *tenantID)
			where += " AND tenant_id = $2"
		}
		var whID int64
		var curStatus, putNo, sku, batch, expStr string
		var fromLoc, toLoc *int64
		var grnID *int64
		var cost float64
		err := tx.QueryRow(ctx, `
			SELECT warehouse_id, status, putaway_no, kode_produk, batch_no,
			       COALESCE(TO_CHAR(expiry_date,'YYYY-MM-DD'),''), from_location_id, to_location_id, grn_id, unit_cost::float8
			FROM public.t_wms_putaway_task
			WHERE `+where+` FOR UPDATE`, args...).Scan(&whID, &curStatus, &putNo, &sku, &batch, &expStr, &fromLoc, &toLoc, &grnID, &cost)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		if curStatus == "COMPLETED" || curStatus == "CANCELLED" {
			return fmt.Errorf("%w: task putaway sudah berstatus %s", domain.ErrInvalidInput, curStatus)
		}
		wc, err := loadWarehouseOrgContext(ctx, tx, whID)
		if err != nil {
			return err
		}
		destLoc, err := resolveDefaultLocationID(ctx, tx, wc.WarehouseID, in.ToLocationID)
		if err != nil {
			return err
		}
		if in.ToLocationID == nil && toLoc != nil {
			destLoc = toLoc
		}
		if in.QCStatus != "REJECTED" && in.QtyPutaway > 0 {
			lotQC := "AVAILABLE"
			if in.QCStatus == "QUARANTINE" {
				lotQC = "QUARANTINE"
			}
			// Upsert into t_wms_stock_lot at destination bin
			_, err = tx.Exec(ctx, `
				INSERT INTO public.t_wms_stock_lot (
					tenant_id, entity_id, warehouse_id, location_id, kode_produk, batch_no,
					expiry_date, qc_status, grn_id, qty_on_hand, qty_reserved, unit_cost, updated_at
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,0,$11,NOW())
				ON CONFLICT (tenant_id, warehouse_id, COALESCE(location_id, 0), kode_produk, batch_no)
				DO UPDATE SET
					qty_on_hand = t_wms_stock_lot.qty_on_hand + EXCLUDED.qty_on_hand,
					qc_status   = EXCLUDED.qc_status,
					expiry_date = COALESCE(EXCLUDED.expiry_date, t_wms_stock_lot.expiry_date),
					unit_cost   = CASE WHEN EXCLUDED.unit_cost > 0 THEN EXCLUDED.unit_cost ELSE t_wms_stock_lot.unit_cost END,
					updated_at  = NOW()`,
				wc.TenantID, wc.EntityID, wc.WarehouseID, destLoc, sku, batch,
				wmsNullableDateArg(expStr), lotQC, grnID, in.QtyPutaway, cost,
			)
			if err != nil {
				return err
			}
			if fromLoc == nil || (destLoc != nil && *fromLoc != *destLoc) {
				if err := applyWarehouseStockDelta(ctx, tx, wc, destLoc, sku, batch, wmsNullableStrPtr(expStr), in.QtyPutaway, cost, putNo, "Putaway "+putNo+" ("+in.QCStatus+")"); err != nil {
					return err
				}
			}
		}
		return tx.QueryRow(ctx, `
			UPDATE public.t_wms_putaway_task
			SET to_location_id = $2,
			    qty_putaway    = $3,
			    qc_status      = $4,
			    qc_notes       = COALESCE(NULLIF($5,''), qc_notes),
			    status         = 'COMPLETED',
			    completed_by   = $6,
			    completed_at   = NOW(),
			    updated_at     = NOW()
			WHERE putaway_id = $1
			RETURNING putaway_id, putaway_no, tenant_id, entity_id, warehouse_id, grn_id, COALESCE(grn_no,''),
			          kode_produk, nama_produk, batch_no, COALESCE(TO_CHAR(expiry_date,'YYYY-MM-DD'),''),
			          from_location_id, to_location_id, qty_expected::float8, qty_putaway::float8, unit_cost::float8,
			          qc_status, status, COALESCE(assigned_to,''), COALESCE(qc_notes,''), COALESCE(completed_by,''), completed_at,
			          COALESCE(created_by,''), created_at, updated_at`,
			putawayID, destLoc, in.QtyPutaway, in.QCStatus, strings.TrimSpace(in.QCNotes), actor,
		).Scan(
			&out.PutawayID, &out.PutawayNo, &out.TenantID, &out.EntityID, &out.WarehouseID, &out.GRNID, &out.GRNNo,
			&out.KodeProduk, &out.NamaProduk, &out.BatchNo, &out.ExpiryDate,
			&out.FromLocationID, &out.ToLocationID, &out.QtyExpected, &out.QtyPutaway, &out.UnitCost,
			&out.QCStatus, &out.Status, &out.AssignedTo, &out.QCNotes, &out.CompletedBy, &out.CompletedAt,
			&out.CreatedBy, &out.CreatedAt, &out.UpdatedAt,
		)
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *WMSEnterpriseRepository) ListBinMoves(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSBinMove, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "m.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if filter.WarehouseID != nil && *filter.WarehouseID > 0 {
		args = append(args, *filter.WarehouseID)
		where = append(where, "m.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT
			m.move_id, m.move_no, m.tenant_id, m.entity_id, m.warehouse_id, COALESCE(w.warehouse_name,''),
			m.kode_produk, m.nama_produk, m.batch_no,
			m.from_location_id, COALESCE(fl.location_code,''), m.to_location_id, COALESCE(tl.location_code,''),
			m.qty::float8, m.reason, m.status, COALESCE(m.moved_by,''), m.moved_at
		FROM public.t_wms_bin_move m
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = m.warehouse_id
		LEFT JOIN public.t_inv_location fl ON fl.location_id = m.from_location_id
		LEFT JOIN public.t_inv_location tl ON tl.location_id = m.to_location_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY m.moved_at DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.WMSBinMove{}
	for rows.Next() {
		var x domain.WMSBinMove
		if err := rows.Scan(
			&x.MoveID, &x.MoveNo, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
			&x.KodeProduk, &x.NamaProduk, &x.BatchNo,
			&x.FromLocationID, &x.FromLocationCode, &x.ToLocationID, &x.ToLocationCode,
			&x.Qty, &x.Reason, &x.Status, &x.MovedBy, &x.MovedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *WMSEnterpriseRepository) CreateBinMove(ctx context.Context, in domain.WMSBinMoveCreateInput, actor string) (*domain.WMSBinMove, error) {
	var out domain.WMSBinMove
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		var srcLotID int64
		var srcAvail, srcCost float64
		var srcExp, srcQC string
		err = tx.QueryRow(ctx, `
			SELECT lot_id, (qty_on_hand - qty_reserved)::float8, unit_cost::float8,
			       COALESCE(TO_CHAR(expiry_date,'YYYY-MM-DD'),''), qc_status
			FROM public.t_wms_stock_lot
			WHERE tenant_id = $1 AND warehouse_id = $2 AND COALESCE(location_id,0) = $3
			  AND kode_produk = $4 AND batch_no = $5
			FOR UPDATE`,
			wc.TenantID, wc.WarehouseID, in.FromLocationID, in.KodeProduk, strings.TrimSpace(in.BatchNo),
		).Scan(&srcLotID, &srcAvail, &srcCost, &srcExp, &srcQC)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("%w: stok lot %s tidak ditemukan di bin asal", domain.ErrInvalidInput, in.KodeProduk)
		}
		if err != nil {
			return err
		}
		if in.Qty > srcAvail && !wc.AllowNegStock {
			return fmt.Errorf("%w: stok tersedia di bin asal hanya %.2f (diminta %.2f)", domain.ErrInvalidInput, srcAvail, in.Qty)
		}
		docNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "MOVE", "MOV")
		if err != nil {
			return err
		}
		name, _, hpp := lookupProductMetaTx(ctx, tx, in.KodeProduk)
		if srcCost <= 0 {
			srcCost = hpp
		}

		// Deduct source lot & add destination lot
		if _, err = tx.Exec(ctx, `UPDATE public.t_wms_stock_lot SET qty_on_hand = qty_on_hand - $2, updated_at = NOW() WHERE lot_id = $1`, srcLotID, in.Qty); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `
			INSERT INTO public.t_wms_stock_lot (
				tenant_id, entity_id, warehouse_id, location_id, kode_produk, batch_no,
				expiry_date, qc_status, qty_on_hand, qty_reserved, unit_cost, updated_at
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,0,$10,NOW())
			ON CONFLICT (tenant_id, warehouse_id, COALESCE(location_id, 0), kode_produk, batch_no)
			DO UPDATE SET
				qty_on_hand = t_wms_stock_lot.qty_on_hand + EXCLUDED.qty_on_hand,
				updated_at  = NOW()`,
			wc.TenantID, wc.EntityID, wc.WarehouseID, in.ToLocationID, in.KodeProduk,
			strings.TrimSpace(in.BatchNo), wmsNullableDateArg(srcExp), srcQC, in.Qty, srcCost,
		); err != nil {
			return err
		}

		// Update t_inv_stock_on_hand bin balances (net POS t_stok_lokasi unchanged)
		_, err = tx.Exec(ctx, `UPDATE public.t_inv_stock_on_hand SET qty_on_hand = GREATEST(0, COALESCE(qty_on_hand,0) - $4), updated_at = NOW() WHERE warehouse_id = $1 AND COALESCE(location_id,0) = $2 AND kode_produk = $3 AND COALESCE(batch_no,'') = $5`, wc.WarehouseID, in.FromLocationID, in.KodeProduk, in.Qty, strings.TrimSpace(in.BatchNo))
		if err != nil {
			return err
		}
		var dstInvID int64
		invErr := tx.QueryRow(ctx, `SELECT stock_id FROM public.t_inv_stock_on_hand WHERE warehouse_id = $1 AND COALESCE(location_id,0) = $2 AND kode_produk = $3 AND COALESCE(batch_no,'') = $4 FOR UPDATE`, wc.WarehouseID, in.ToLocationID, in.KodeProduk, strings.TrimSpace(in.BatchNo)).Scan(&dstInvID)
		if errors.Is(invErr, pgx.ErrNoRows) {
			if _, err = tx.Exec(ctx, `
				INSERT INTO public.t_inv_stock_on_hand (tenant_id, entity_id, warehouse_id, location_id, kode_produk, batch_no, expiry_date, qty_on_hand, qty_reserved, avg_cost, updated_at)
				VALUES ($1,$2,$3,$4,$5,NULLIF($6,''),$7::date,$8,0,$9,NOW())`,
				wc.TenantID, wc.EntityID, wc.WarehouseID, in.ToLocationID, in.KodeProduk, strings.TrimSpace(in.BatchNo), wmsNullableDateArg(srcExp), in.Qty, srcCost,
			); err != nil {
				return err
			}
		} else if invErr == nil {
			if _, err = tx.Exec(ctx, `UPDATE public.t_inv_stock_on_hand SET qty_on_hand = COALESCE(qty_on_hand,0) + $2, updated_at = NOW() WHERE stock_id = $1`, dstInvID, in.Qty); err != nil {
				return err
			}
		} else {
			return invErr
		}

		return tx.QueryRow(ctx, `
			INSERT INTO public.t_wms_bin_move (
				move_no, tenant_id, entity_id, warehouse_id, kode_produk, nama_produk, batch_no,
				from_location_id, to_location_id, qty, reason, status, moved_by
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'POSTED',$12)
			RETURNING move_id, move_no, tenant_id, entity_id, warehouse_id, kode_produk, nama_produk, batch_no,
			          from_location_id, to_location_id, qty::float8, reason, status, COALESCE(moved_by,''), moved_at`,
			docNo, wc.TenantID, wc.EntityID, wc.WarehouseID, in.KodeProduk, name, strings.TrimSpace(in.BatchNo),
			in.FromLocationID, in.ToLocationID, in.Qty, strings.TrimSpace(in.Reason), actor,
		).Scan(
			&out.MoveID, &out.MoveNo, &out.TenantID, &out.EntityID, &out.WarehouseID, &out.KodeProduk, &out.NamaProduk, &out.BatchNo,
			&out.FromLocationID, &out.ToLocationID, &out.Qty, &out.Reason, &out.Status, &out.MovedBy, &out.MovedAt,
		)
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}
