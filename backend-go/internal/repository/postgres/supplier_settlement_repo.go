package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func resolveSettlementTenantID(ctx context.Context) int64 {
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf > 0 {
		return *tf
	}
	return 1
}

func normalizeCalcBasis(raw string, fallback string) string {
	v := strings.ToUpper(strings.TrimSpace(raw))
	if v == "HPP" || v == "OMZET_MARGIN" {
		return v
	}
	fb := strings.ToUpper(strings.TrimSpace(fallback))
	if fb == "OMZET_MARGIN" {
		return "OMZET_MARGIN"
	}
	return "HPP"
}

func clampMarginPct(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return math.Round(v*100) / 100
}

// PreviewSupplierSettlement calculates unsettled (open) sales vs already-settled sales for a supplier in a period.
func (r *BackofficeRepository) PreviewSupplierSettlement(ctx context.Context, kodeSuplier, startDate, endDate, calcBasisOverride string, marginPctOverride *float64) (*domain.SupplierSettlementPreview, error) {
	sup := strings.TrimSpace(kodeSuplier)
	sd := strings.TrimSpace(startDate)
	ed := strings.TrimSpace(endDate)
	if sup == "" || sd == "" || ed == "" {
		return nil, fmt.Errorf("%w: kode_suplier, period_start, dan period_end wajib diisi", domain.ErrInvalidInput)
	}
	if _, err := time.Parse("2006-01-02", sd); err != nil {
		return nil, fmt.Errorf("%w: format period_start harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	if _, err := time.Parse("2006-01-02", ed); err != nil {
		return nil, fmt.Errorf("%w: format period_end harus YYYY-MM-DD", domain.ErrInvalidInput)
	}

	tenantID := resolveSettlementTenantID(ctx)
	var supCode, supName, bizModel, defBasis string
	var defMargin float64
	err := r.pool.QueryRow(ctx, `
		SELECT
			kode_suplier,
			COALESCE(nama_suplier, kode_suplier),
			COALESCE(NULLIF(BTRIM(business_model),''), 'OUTRIGHT'),
			COALESCE(NULLIF(BTRIM(settlement_calc_basis),''), 'HPP'),
			COALESCE(consignment_margin_pct, 0)::float8
		FROM public.t_suplier
		WHERE UPPER(BTRIM(kode_suplier)) = UPPER($1)
		LIMIT 1
	`, sup).Scan(&supCode, &supName, &bizModel, &defBasis, &defMargin)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("%w: supplier '%s' tidak ditemukan", domain.ErrNotFound, sup)
	}
	if err != nil {
		return nil, err
	}

	activeBasis := normalizeCalcBasis(calcBasisOverride, defBasis)
	activeMargin := clampMarginPct(defMargin)
	if marginPctOverride != nil {
		activeMargin = clampMarginPct(*marginPctOverride)
	}

	prev := &domain.SupplierSettlementPreview{
		KodeSuplier:      supCode,
		SupplierName:     supName,
		BusinessModel:    bizModel,
		DefaultCalcBasis: normalizeCalcBasis(defBasis, "HPP"),
		DefaultMarginPct: clampMarginPct(defMargin),
		CalcBasis:        activeBasis,
		MarginPct:        activeMargin,
		PeriodStart:      sd,
		PeriodEnd:        ed,
		SKUs:             make([]domain.SupplierSettlementSKU, 0),
	}

	// Fetch latest active (non-VOIDED) settlement for this supplier so Admin can continue cleanly after ad-hoc payouts
	var lastNo, lastEnd, lastStatus, nextStart string
	if err := r.pool.QueryRow(ctx, `
		SELECT
			settlement_no,
			TO_CHAR(period_end, 'YYYY-MM-DD'),
			status,
			TO_CHAR(period_end + INTERVAL '1 day', 'YYYY-MM-DD')
		FROM public.t_scm_supplier_settlement
		WHERE UPPER(BTRIM(kode_suplier)) = UPPER($1)
		  AND ($2::bigint <= 0 OR tenant_id = $2::bigint)
		  AND status <> 'VOIDED'
		ORDER BY period_end DESC, settlement_id DESC
		LIMIT 1
	`, supCode, tenantID).Scan(&lastNo, &lastEnd, &lastStatus, &nextStart); err == nil {
		prev.LastSettlementNo = lastNo
		prev.LastSettlementPeriodEnd = lastEnd
		prev.LastSettlementStatus = lastStatus
		prev.NextSuggestedStartDate = nextStart
	}

	// Count already settled (locked) qty & HPP in the same period so Admin sees anti-double protection in action
	_ = r.pool.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(d.jumlah), 0)::float8,
			COALESCE(SUM(d.jumlah * COALESCE(p.hpp, 0)), 0)::float8
		FROM public.t_penjualan_detail d
		JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
		JOIN public.t_produk p ON p.kode_produk = d.kode_produk
		WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
		  AND ($2::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
		  AND m.tanggal BETWEEN $3::date AND $4::date
		  AND COALESCE(m.status, 'N') = 'N'
		  AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
		  AND d.supplier_settlement_id IS NOT NULL
	`, supCode, tenantID, sd, ed).Scan(&prev.AlreadySettledQty, &prev.AlreadySettledHPP)

	// Count distinct unsettled invoices (exclude hadiah beban SUPPLIER + hitung dokumen Goods Issue beban INTERNAL)
	_ = r.pool.QueryRow(ctx, `
SELECT (
(
SELECT COUNT(DISTINCT m.kode_penjualan)::int
FROM public.t_penjualan_detail d
JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
JOIN public.t_produk p ON p.kode_produk = d.kode_produk
WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
  AND ($2::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
  AND m.tanggal BETWEEN $3::date AND $4::date
  AND COALESCE(m.status, 'N') = 'N'
  AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
  AND d.supplier_settlement_id IS NULL
  AND (COALESCE(d.is_complimentary, FALSE) = FALSE OR UPPER(COALESCE(d.cost_bearer, 'INTERNAL')) = 'INTERNAL')
)
+
(
SELECT COUNT(DISTINCT gm.issue_id)::int
FROM public.t_goods_issue_detail gd
JOIN public.t_goods_issue_master gm ON gm.issue_id = gd.issue_id
LEFT JOIN public.t_produk p ON LOWER(BTRIM(p.kode_produk)) = LOWER(BTRIM(gd.kode_produk))
WHERE UPPER(BTRIM(COALESCE(gd.kode_suplier, p.kode_suplier, ''))) = UPPER($1)
  AND ($2::bigint <= 0 OR gm.tenant_id = $2::bigint)
  AND (gm.tanggal AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $3::date AND $4::date
  AND gm.status = 'APPROVED'
  AND UPPER(gm.cost_bearer) = 'INTERNAL'
  AND gd.supplier_settlement_id IS NULL
)
)::int
`, supCode, tenantID, sd, ed).Scan(&prev.UnsettledTxCount)

	rows, err := r.pool.Query(ctx, `
WITH unsettled_src AS (
-- Sumber 1: Penjualan POS reguler + Hadiah Kasir beban INTERNAL (hadiah beban SUPPLIER dikecualikan)
SELECT
p.kode_produk,
COALESCE(p.nama_produk, p.kode_produk) AS nama_produk,
COALESCE(d.jumlah, 0)::float8 AS qty,
COALESCE(NULLIF(d.hpp_snapshot, 0), p.hpp, 0)::float8 AS unit_hpp,
(COALESCE(d.jumlah, 0) * COALESCE(NULLIF(d.hpp_snapshot, 0), p.hpp, 0))::float8 AS line_hpp,
CASE
WHEN COALESCE(d.is_complimentary, FALSE) = TRUE THEN 0::float8
WHEN COALESCE(d.is_bundle_child, FALSE) = TRUE THEN COALESCE(d.allocated_revenue, 0)::float8
ELSE COALESCE(d.total, d.jumlah * (COALESCE(d.harga, 0) - COALESCE(d.diskon_angka, 0)))::float8
END AS retail_net
FROM public.t_penjualan_detail d
JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
JOIN public.t_produk p ON p.kode_produk = d.kode_produk
WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($1)
  AND ($2::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $2::bigint)
  AND m.tanggal BETWEEN $3::date AND $4::date
  AND COALESCE(m.status, 'N') = 'N'
  AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
  AND d.supplier_settlement_id IS NULL
  AND (COALESCE(d.is_complimentary, FALSE) = FALSE OR UPPER(COALESCE(d.cost_bearer, 'INTERNAL')) = 'INTERNAL')

UNION ALL

-- Sumber 2: Pengeluaran Non-Penjualan / Goods Issue (APPROVED) dengan Cost Bearer = INTERNAL
SELECT
gd.kode_produk,
COALESCE(NULLIF(BTRIM(gd.nama_produk), ''), p.nama_produk, gd.kode_produk) AS nama_produk,
COALESCE(gd.qty, 0)::float8 AS qty,
COALESCE(NULLIF(gd.hpp_unit, 0), p.hpp, 0)::float8 AS unit_hpp,
COALESCE(NULLIF(gd.total_hpp, 0), gd.qty * COALESCE(p.hpp, 0))::float8 AS line_hpp,
0::float8 AS retail_net
FROM public.t_goods_issue_detail gd
JOIN public.t_goods_issue_master gm ON gm.issue_id = gd.issue_id
LEFT JOIN public.t_produk p ON LOWER(BTRIM(p.kode_produk)) = LOWER(BTRIM(gd.kode_produk))
WHERE UPPER(BTRIM(COALESCE(gd.kode_suplier, p.kode_suplier, ''))) = UPPER($1)
  AND ($2::bigint <= 0 OR gm.tenant_id = $2::bigint)
  AND (gm.tanggal AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $3::date AND $4::date
  AND gm.status = 'APPROVED'
  AND UPPER(gm.cost_bearer) = 'INTERNAL'
  AND gd.supplier_settlement_id IS NULL
)
SELECT
kode_produk,
MAX(nama_produk) AS nama_produk,
COALESCE(SUM(qty), 0)::float8 AS qty_sold,
CASE WHEN COALESCE(SUM(qty), 0) > 0 THEN COALESCE(SUM(line_hpp) / SUM(qty), 0)::float8 ELSE MAX(unit_hpp)::float8 END AS unit_hpp,
COALESCE(SUM(line_hpp), 0)::float8 AS total_hpp,
COALESCE(SUM(retail_net), 0)::float8 AS retail_net
FROM unsettled_src
GROUP BY kode_produk
ORDER BY SUM(line_hpp) DESC, kode_produk ASC
`, supCode, tenantID, sd, ed)
	if err != nil {
		return nil, fmt.Errorf("preview supplier settlement: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var sku domain.SupplierSettlementSKU
		if err := rows.Scan(&sku.KodeProduk, &sku.NamaProduk, &sku.QtySold, &sku.UnitHPP, &sku.TotalHPP, &sku.RetailNet); err != nil {
			return nil, err
		}
		if activeBasis == "OMZET_MARGIN" {
			sku.LinePayable = math.Round(sku.RetailNet * (1 - activeMargin/100))
		} else {
			sku.LinePayable = sku.TotalHPP
		}
		prev.UnsettledQty += sku.QtySold
		prev.UnsettledHPP += sku.TotalHPP
		prev.UnsettledRetailNet += sku.RetailNet
		prev.SKUs = append(prev.SKUs, sku)
	}
	prev.UnsettledSKUCount = len(prev.SKUs)
	if activeBasis == "OMZET_MARGIN" {
		prev.StoreMarginAmount = math.Round(prev.UnsettledRetailNet * (activeMargin / 100))
		prev.GrossPayableAmount = prev.UnsettledRetailNet - prev.StoreMarginAmount
	} else {
		prev.StoreMarginAmount = 0
		prev.GrossPayableAmount = prev.UnsettledHPP
	}
	return prev, rows.Err()
}

// CreateSupplierSettlement atomically locks all unsettled t_penjualan_detail rows for the supplier+period
// under a new STL-YYMM-00001 closing document, guaranteeing 0% double reporting.
func (r *BackofficeRepository) CreateSupplierSettlement(ctx context.Context, in domain.SupplierSettlementCreateInput, actor string) (*domain.SupplierSettlement, error) {
	sup := strings.TrimSpace(in.KodeSuplier)
	sd := strings.TrimSpace(in.PeriodStart)
	ed := strings.TrimSpace(in.PeriodEnd)
	if sup == "" || sd == "" || ed == "" {
		return nil, fmt.Errorf("%w: supplier dan periode closing wajib diisi", domain.ErrInvalidInput)
	}
	if _, err := time.Parse("2006-01-02", sd); err != nil {
		return nil, fmt.Errorf("%w: format period_start harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	if _, err := time.Parse("2006-01-02", ed); err != nil {
		return nil, fmt.Errorf("%w: format period_end harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	if in.DeductionAmount < 0 {
		return nil, fmt.Errorf("%w: potongan tidak boleh negatif", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	tenantID := resolveSettlementTenantID(ctx)
	var newID int64

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var supCode, supName, bizModel, defBasis string
		var defMargin float64
		err := tx.QueryRow(ctx, `
			SELECT
				kode_suplier,
				COALESCE(nama_suplier, kode_suplier),
				COALESCE(NULLIF(BTRIM(business_model),''), 'OUTRIGHT'),
				COALESCE(NULLIF(BTRIM(settlement_calc_basis),''), 'HPP'),
				COALESCE(consignment_margin_pct, 0)::float8
			FROM public.t_suplier
			WHERE UPPER(BTRIM(kode_suplier)) = UPPER($1)
			LIMIT 1
		`, sup).Scan(&supCode, &supName, &bizModel, &defBasis, &defMargin)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("%w: supplier '%s' tidak ditemukan", domain.ErrNotFound, sup)
		}
		if err != nil {
			return err
		}

		activeBasis := normalizeCalcBasis(in.CalcBasis, defBasis)
		activeMargin := clampMarginPct(defMargin)
		if in.MarginPct != nil {
			activeMargin = clampMarginPct(*in.MarginPct)
		}

		stlNo, err := nextERPDocNo(ctx, tx, tenantID, "STL", "STL")
		if err != nil {
			return err
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_scm_supplier_settlement (
				tenant_id, settlement_no, kode_suplier, supplier_name, business_model,
				period_start, period_end, calc_basis, margin_pct,
				deduction_amount, deduction_note, status, notes, closed_by
			)
			VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9,$10,NULLIF($11,''),'CLOSED',NULLIF($12,''),$13)
			RETURNING settlement_id
		`,
			tenantID, stlNo, supCode, supName, bizModel,
			sd, ed, activeBasis, activeMargin,
			in.DeductionAmount, strings.TrimSpace(in.DeductionNote),
			strings.TrimSpace(in.Notes), truncateString(actor, 100),
		).Scan(&newID); err != nil {
			return fmt.Errorf("insert t_scm_supplier_settlement: %w", err)
		}

		// ATOMIC LOCK & SNAPSHOT: only rows with supplier_settlement_id IS NULL can be claimed!
		rows, err := tx.Query(ctx, `
			UPDATE public.t_penjualan_detail d
			SET supplier_settlement_id = $1
			FROM public.t_penjualan_master m
			LEFT JOIN public.t_org_outlet o ON o.outlet_id = m.outlet_id,
			     public.t_produk p
			WHERE d.kode_penjualan = m.kode_penjualan
			  AND p.kode_produk = d.kode_produk
			  AND d.supplier_settlement_id IS NULL
			  AND UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER($2)
			  AND ($3::bigint <= 0 OR m.tenant_id IS NULL OR m.tenant_id = $3::bigint)
			  AND m.tanggal BETWEEN $4::date AND $5::date
			  AND COALESCE(m.status, 'N') = 'N'
			  AND COALESCE(d.is_bundle_parent, FALSE) = FALSE
			RETURNING
				m.kode_penjualan,
				TO_CHAR(m.tanggal, 'YYYY-MM-DD'),
				COALESCE(NULLIF(BTRIM(o.outlet_name), ''), COALESCE(m.kode_pameran, 'Outlet')),
				p.kode_produk,
				COALESCE(p.nama_produk, p.kode_produk),
				COALESCE(d.jumlah, 0)::float8,
				COALESCE(p.hpp, 0)::float8,
				(COALESCE(d.jumlah, 0) * COALESCE(p.hpp, 0))::float8,
				COALESCE(d.total, COALESCE(d.jumlah, 0) * (COALESCE(d.harga, 0) - COALESCE(d.diskon_angka, 0)))::float8
		`, newID, supCode, tenantID, sd, ed)
		if err != nil {
			return fmt.Errorf("lock unsettled sales rows: %w", err)
		}

		type lockedLine struct {
			kodePenjualan string
			saleDate      string
			outletName    string
			kodeProduk    string
			namaProduk    string
			qtySold       float64
			unitHPP       float64
			totalHPP      float64
			retailNet     float64
		}
		claimed := make([]lockedLine, 0)
		txSet := map[string]struct{}{}
		skuSet := map[string]struct{}{}
		var totQty, totHPP, totRetail float64

		for rows.Next() {
			var ln lockedLine
			if err := rows.Scan(
				&ln.kodePenjualan, &ln.saleDate, &ln.outletName,
				&ln.kodeProduk, &ln.namaProduk,
				&ln.qtySold, &ln.unitHPP, &ln.totalHPP, &ln.retailNet,
			); err != nil {
				rows.Close()
				return err
			}
			claimed = append(claimed, ln)
			txSet[ln.kodePenjualan] = struct{}{}
			skuSet[ln.kodeProduk] = struct{}{}
			totQty += ln.qtySold
			totHPP += ln.totalHPP
			totRetail += ln.retailNet
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		if len(claimed) == 0 {
			return fmt.Errorf("%w: tidak ada transaksi penjualan baru (belum di-closing) untuk supplier %s pada periode %s s/d %s", domain.ErrInvalidInput, supName, sd, ed)
		}

		for _, ln := range claimed {
			linePayable := ln.totalHPP
			if activeBasis == "OMZET_MARGIN" {
				linePayable = math.Round(ln.retailNet * (1 - activeMargin/100))
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_scm_supplier_settlement_line (
					tenant_id, settlement_id, kode_penjualan, sale_date, outlet_name,
					kode_produk, nama_produk, qty_sold, unit_hpp, total_hpp, retail_net, line_payable
				)
				VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,$11,$12)
			`,
				tenantID, newID, ln.kodePenjualan, ln.saleDate, truncateString(ln.outletName, 120),
				ln.kodeProduk, truncateString(ln.namaProduk, 255),
				ln.qtySold, ln.unitHPP, ln.totalHPP, ln.retailNet, linePayable,
			); err != nil {
				return fmt.Errorf("insert settlement snapshot line: %w", err)
			}
		}

		var storeMargin, grossPayable float64
		if activeBasis == "OMZET_MARGIN" {
			storeMargin = math.Round(totRetail * (activeMargin / 100))
			grossPayable = totRetail - storeMargin
		} else {
			storeMargin = 0
			grossPayable = totHPP
		}
		netPayable := grossPayable - in.DeductionAmount
		if netPayable < 0 {
			netPayable = 0
		}
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_scm_supplier_settlement
			SET total_transactions   = $2,
			    total_sku            = $3,
			    total_qty_sold       = $4,
			    total_hpp_payable    = $5,
			    total_retail_net     = $6,
			    store_margin_amount  = $7,
			    gross_payable_amount = $8,
			    net_payable_amount   = $9,
			    updated_at           = NOW()
			WHERE settlement_id = $1
		`, newID, len(txSet), len(skuSet), totQty, totHPP, totRetail, storeMargin, grossPayable, netPayable); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetSupplierSettlement(ctx, 0, "", newID, false)
}

func (r *BackofficeRepository) ListSupplierSettlements(ctx context.Context, tenantID int64, kodeSuplier, status, search string, forSupplierPortal bool) ([]domain.SupplierSettlement, error) {
	where := []string{"1=1"}
	args := make([]any, 0, 5)
	idx := 1

	if tenantID > 0 {
		where = append(where, fmt.Sprintf("st.tenant_id = $%d", idx))
		args = append(args, tenantID)
		idx++
	} else if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("st.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if sup := strings.TrimSpace(kodeSuplier); sup != "" {
		where = append(where, fmt.Sprintf("UPPER(BTRIM(st.kode_suplier)) = UPPER($%d)", idx))
		args = append(args, sup)
		idx++
	}
	if s := strings.ToUpper(strings.TrimSpace(status)); s != "" && s != "ALL" {
		where = append(where, fmt.Sprintf("st.status = $%d", idx))
		args = append(args, s)
		idx++
	}
	if q := strings.TrimSpace(search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf("(st.settlement_no ILIKE $%d OR COALESCE(st.supplier_name,'') ILIKE $%d OR st.kode_suplier ILIKE $%d OR COALESCE(st.payment_ref,'') ILIKE $%d)", idx, idx, idx, idx))
		args = append(args, like)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			st.settlement_id, st.tenant_id, st.settlement_no,
			st.kode_suplier, COALESCE(st.supplier_name, s.nama_suplier, st.kode_suplier),
			COALESCE(st.business_model, 'OUTRIGHT'),
			TO_CHAR(st.period_start, 'YYYY-MM-DD'), TO_CHAR(st.period_end, 'YYYY-MM-DD'),
			st.total_transactions, st.total_sku,
			st.total_qty_sold::float8, st.total_hpp_payable::float8, st.total_retail_net::float8,
			COALESCE(NULLIF(BTRIM(st.calc_basis), ''), 'HPP'),
			COALESCE(st.margin_pct, 0)::float8,
			COALESCE(st.store_margin_amount, 0)::float8,
			COALESCE(NULLIF(st.gross_payable_amount, 0), st.total_hpp_payable)::float8,
			st.deduction_amount::float8, COALESCE(st.deduction_note, ''),
			st.net_payable_amount::float8, st.status, COALESCE(st.notes, ''),
			COALESCE(st.closed_by, ''), st.closed_at,
			COALESCE(st.supplier_confirmed_by, ''), st.supplier_confirmed_at, COALESCE(st.supplier_note, ''),
			st.paid_at, COALESCE(st.paid_by, ''), COALESCE(st.payment_method, ''),
			COALESCE(st.payment_ref, ''), COALESCE(st.payment_proof_url, ''),
			st.voided_at, COALESCE(st.voided_by, ''), COALESCE(st.void_reason, ''),
			COALESCE(s.portal_show_retail_price, FALSE)
		FROM public.t_scm_supplier_settlement st
		LEFT JOIN public.t_suplier s ON UPPER(BTRIM(s.kode_suplier)) = UPPER(BTRIM(st.kode_suplier))
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY st.closed_at DESC, st.settlement_id DESC
		LIMIT 200
	`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.SupplierSettlement, 0)
	for rows.Next() {
		var st domain.SupplierSettlement
		var retailNet float64
		var showRetail bool
		if err := rows.Scan(
			&st.SettlementID, &st.TenantID, &st.SettlementNo,
			&st.KodeSuplier, &st.SupplierName, &st.BusinessModel,
			&st.PeriodStart, &st.PeriodEnd,
			&st.TotalTransactions, &st.TotalSKU,
			&st.TotalQtySold, &st.TotalHPPPayable, &retailNet,
			&st.CalcBasis, &st.MarginPct, &st.StoreMarginAmount, &st.GrossPayableAmount,
			&st.DeductionAmount, &st.DeductionNote,
			&st.NetPayableAmount, &st.Status, &st.Notes,
			&st.ClosedBy, &st.ClosedAt,
			&st.SupplierConfirmedBy, &st.SupplierConfirmedAt, &st.SupplierNote,
			&st.PaidAt, &st.PaidBy, &st.PaymentMethod,
			&st.PaymentRef, &st.PaymentProofURL,
			&st.VoidedAt, &st.VoidedBy, &st.VoidReason,
			&showRetail,
		); err != nil {
			return nil, err
		}
		st.ShowRetailPrice = !forSupplierPortal || showRetail || st.CalcBasis == "OMZET_MARGIN"
		if st.ShowRetailPrice {
			st.TotalRetailNet = retailNet
		}
		out = append(out, st)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) GetSupplierSettlement(ctx context.Context, tenantID int64, restrictSupplierCode string, settlementID int64, forSupplierPortal bool) (*domain.SupplierSettlement, error) {
	if settlementID <= 0 {
		return nil, domain.ErrNotFound
	}
	where := []string{"st.settlement_id = $1"}
	args := []any{settlementID}
	idx := 2
	if tenantID > 0 {
		where = append(where, fmt.Sprintf("st.tenant_id = $%d", idx))
		args = append(args, tenantID)
		idx++
	} else if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("st.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if sup := strings.TrimSpace(restrictSupplierCode); sup != "" {
		where = append(where, fmt.Sprintf("UPPER(BTRIM(st.kode_suplier)) = UPPER($%d)", idx))
		args = append(args, sup)
	}

	var st domain.SupplierSettlement
	var retailNet float64
	var showRetail bool
	err := r.pool.QueryRow(ctx, `
		SELECT
			st.settlement_id, st.tenant_id, st.settlement_no,
			st.kode_suplier, COALESCE(st.supplier_name, s.nama_suplier, st.kode_suplier),
			COALESCE(st.business_model, 'OUTRIGHT'),
			TO_CHAR(st.period_start, 'YYYY-MM-DD'), TO_CHAR(st.period_end, 'YYYY-MM-DD'),
			st.total_transactions, st.total_sku,
			st.total_qty_sold::float8, st.total_hpp_payable::float8, st.total_retail_net::float8,
			COALESCE(NULLIF(BTRIM(st.calc_basis), ''), 'HPP'),
			COALESCE(st.margin_pct, 0)::float8,
			COALESCE(st.store_margin_amount, 0)::float8,
			COALESCE(NULLIF(st.gross_payable_amount, 0), st.total_hpp_payable)::float8,
			st.deduction_amount::float8, COALESCE(st.deduction_note, ''),
			st.net_payable_amount::float8, st.status, COALESCE(st.notes, ''),
			COALESCE(st.closed_by, ''), st.closed_at,
			COALESCE(st.supplier_confirmed_by, ''), st.supplier_confirmed_at, COALESCE(st.supplier_note, ''),
			st.paid_at, COALESCE(st.paid_by, ''), COALESCE(st.payment_method, ''),
			COALESCE(st.payment_ref, ''), COALESCE(st.payment_proof_url, ''),
			st.voided_at, COALESCE(st.voided_by, ''), COALESCE(st.void_reason, ''),
			COALESCE(s.portal_show_retail_price, FALSE)
		FROM public.t_scm_supplier_settlement st
		LEFT JOIN public.t_suplier s ON UPPER(BTRIM(s.kode_suplier)) = UPPER(BTRIM(st.kode_suplier))
		WHERE `+strings.Join(where, " AND "), args...).Scan(
		&st.SettlementID, &st.TenantID, &st.SettlementNo,
		&st.KodeSuplier, &st.SupplierName, &st.BusinessModel,
		&st.PeriodStart, &st.PeriodEnd,
		&st.TotalTransactions, &st.TotalSKU,
		&st.TotalQtySold, &st.TotalHPPPayable, &retailNet,
		&st.CalcBasis, &st.MarginPct, &st.StoreMarginAmount, &st.GrossPayableAmount,
		&st.DeductionAmount, &st.DeductionNote,
		&st.NetPayableAmount, &st.Status, &st.Notes,
		&st.ClosedBy, &st.ClosedAt,
		&st.SupplierConfirmedBy, &st.SupplierConfirmedAt, &st.SupplierNote,
		&st.PaidAt, &st.PaidBy, &st.PaymentMethod,
		&st.PaymentRef, &st.PaymentProofURL,
		&st.VoidedAt, &st.VoidedBy, &st.VoidReason,
		&showRetail,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	st.ShowRetailPrice = !forSupplierPortal || showRetail || st.CalcBasis == "OMZET_MARGIN"
	if st.ShowRetailPrice {
		st.TotalRetailNet = retailNet
	}

	// Load SKU summary
	skuRows, err := r.pool.Query(ctx, `
		SELECT
			kode_produk, MAX(COALESCE(nama_produk, kode_produk)),
			COALESCE(SUM(qty_sold), 0)::float8,
			CASE WHEN SUM(qty_sold) > 0 THEN (SUM(total_hpp) / SUM(qty_sold))::float8 ELSE 0 END,
			COALESCE(SUM(total_hpp), 0)::float8,
			COALESCE(SUM(retail_net), 0)::float8,
			COALESCE(SUM(CASE WHEN line_payable > 0 THEN line_payable ELSE total_hpp END), 0)::float8
		FROM public.t_scm_supplier_settlement_line
		WHERE settlement_id = $1
		GROUP BY kode_produk
		ORDER BY SUM(CASE WHEN line_payable > 0 THEN line_payable ELSE total_hpp END) DESC, kode_produk ASC
	`, settlementID)
	if err == nil {
		st.SKUSummary = make([]domain.SupplierSettlementSKU, 0)
		for skuRows.Next() {
			var sku domain.SupplierSettlementSKU
			var rNet float64
			if skuRows.Scan(&sku.KodeProduk, &sku.NamaProduk, &sku.QtySold, &sku.UnitHPP, &sku.TotalHPP, &rNet, &sku.LinePayable) == nil {
				if st.ShowRetailPrice {
					sku.RetailNet = rNet
				}
				st.SKUSummary = append(st.SKUSummary, sku)
			}
		}
		skuRows.Close()
	}

	// Load itemized lines (capped at 1000 for snappy UI)
	lineRows, err := r.pool.Query(ctx, `
		SELECT
			line_id, settlement_id, kode_penjualan, TO_CHAR(sale_date, 'YYYY-MM-DD'),
			COALESCE(outlet_name, ''), kode_produk, COALESCE(nama_produk, kode_produk),
			qty_sold::float8, unit_hpp::float8, total_hpp::float8, retail_net::float8,
			(CASE WHEN line_payable > 0 THEN line_payable ELSE total_hpp END)::float8
		FROM public.t_scm_supplier_settlement_line
		WHERE settlement_id = $1
		ORDER BY sale_date DESC, kode_penjualan DESC, line_id ASC
		LIMIT 1000
	`, settlementID)
	if err == nil {
		st.Lines = make([]domain.SupplierSettlementLine, 0)
		for lineRows.Next() {
			var ln domain.SupplierSettlementLine
			var rNet float64
			if lineRows.Scan(
				&ln.LineID, &ln.SettlementID, &ln.KodePenjualan, &ln.SaleDate,
				&ln.OutletName, &ln.KodeProduk, &ln.NamaProduk,
				&ln.QtySold, &ln.UnitHPP, &ln.TotalHPP, &rNet, &ln.LinePayable,
			) == nil {
				if st.ShowRetailPrice {
					ln.RetailNet = rNet
				}
				st.Lines = append(st.Lines, ln)
			}
		}
		lineRows.Close()
	}

	return &st, nil
}

// MarkSupplierSettlementPaid marks a closed settlement as PAID with transfer reference & proof URL.
func (r *BackofficeRepository) MarkSupplierSettlementPaid(ctx context.Context, settlementID int64, in domain.SupplierSettlementPayInput, actor string) (*domain.SupplierSettlement, error) {
	if settlementID <= 0 || strings.TrimSpace(in.PaymentRef) == "" {
		return nil, fmt.Errorf("%w: metode dan nomor referensi pembayaran wajib diisi", domain.ErrInvalidInput)
	}
	var curStatus string
	var tenantID int64
	err := r.pool.QueryRow(ctx, `SELECT status, tenant_id FROM public.t_scm_supplier_settlement WHERE settlement_id = $1`, settlementID).Scan(&curStatus, &tenantID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf != tenantID {
		return nil, domain.ErrForbidden
	}
	if curStatus == "VOIDED" {
		return nil, fmt.Errorf("%w: berita acara yang sudah di-VOID tidak dapat dibayar", domain.ErrInvalidInput)
	}
	if curStatus == "PAID" {
		return nil, fmt.Errorf("%w: berita acara ini sudah berstatus PAID", domain.ErrInvalidInput)
	}

	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_scm_supplier_settlement
		SET status            = 'PAID',
		    paid_at           = NOW(),
		    paid_by           = $2,
		    payment_method    = $3,
		    payment_ref       = $4,
		    payment_proof_url = COALESCE(NULLIF($5, ''), payment_proof_url),
		    notes             = CASE WHEN $6 <> '' THEN COALESCE(notes || ' | ', '') || $6 ELSE notes END,
		    updated_at        = NOW()
		WHERE settlement_id = $1
	`, settlementID, truncateString(actor, 100), truncateString(strings.TrimSpace(in.PaymentMethod), 50),
		truncateString(strings.TrimSpace(in.PaymentRef), 120), strings.TrimSpace(in.PaymentProofURL), strings.TrimSpace(in.Notes))
	if err != nil {
		return nil, err
	}
	return r.GetSupplierSettlement(ctx, 0, "", settlementID, false)
}

// VoidSupplierSettlement cancels an unpaid closing and atomically unlocks its t_penjualan_detail rows.
func (r *BackofficeRepository) VoidSupplierSettlement(ctx context.Context, settlementID int64, reason, actor string) (*domain.SupplierSettlement, error) {
	cleanReason := strings.TrimSpace(reason)
	if settlementID <= 0 || cleanReason == "" {
		return nil, fmt.Errorf("%w: alasan pembatalan (void_reason) wajib diisi", domain.ErrInvalidInput)
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var curStatus string
		var tenantID int64
		err := tx.QueryRow(ctx, `SELECT status, tenant_id FROM public.t_scm_supplier_settlement WHERE settlement_id = $1 FOR UPDATE`, settlementID).Scan(&curStatus, &tenantID)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf != tenantID {
			return domain.ErrForbidden
		}
		if curStatus == "PAID" {
			return fmt.Errorf("%w: berita acara yang sudah DIBAYAR (PAID) tidak dapat di-void", domain.ErrInvalidInput)
		}
		if curStatus == "VOIDED" {
			return fmt.Errorf("%w: berita acara ini sudah berstatus VOIDED", domain.ErrInvalidInput)
		}

		// Release lock on t_penjualan_detail so transactions can be re-closed cleanly
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_penjualan_detail
			SET supplier_settlement_id = NULL
			WHERE supplier_settlement_id = $1
		`, settlementID); err != nil {
			return fmt.Errorf("unlock t_penjualan_detail: %w", err)
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_scm_supplier_settlement
			SET status      = 'VOIDED',
			    voided_at   = NOW(),
			    voided_by   = $2,
			    void_reason = $3,
			    updated_at  = NOW()
			WHERE settlement_id = $1
		`, settlementID, truncateString(actor, 100), cleanReason)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetSupplierSettlement(ctx, 0, "", settlementID, false)
}

// ConfirmSupplierSettlement allows a B2B Supplier to digitally approve a CLOSED sales settlement.
func (r *BackofficeRepository) ConfirmSupplierSettlement(ctx context.Context, tenantID int64, supplierCode string, settlementID int64, note, actor string) (*domain.SupplierSettlement, error) {
	var curStatus string
	err := r.pool.QueryRow(ctx, `
		SELECT status FROM public.t_scm_supplier_settlement
		WHERE settlement_id = $1
		  AND UPPER(BTRIM(kode_suplier)) = UPPER($2)
		  AND ($3::bigint <= 0 OR tenant_id = $3::bigint)
	`, settlementID, strings.TrimSpace(supplierCode), tenantID).Scan(&curStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if curStatus != "CLOSED" {
		return nil, fmt.Errorf("%w: berita acara berstatus %s tidak memerlukan konfirmasi lagi", domain.ErrInvalidInput, curStatus)
	}
	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_scm_supplier_settlement
		SET status                = 'SUPPLIER_CONFIRMED',
		    supplier_confirmed_by = $2,
		    supplier_confirmed_at = NOW(),
		    supplier_note         = NULLIF($3, ''),
		    updated_at            = NOW()
		WHERE settlement_id = $1
	`, settlementID, truncateString(actor, 100), strings.TrimSpace(note))
	if err != nil {
		return nil, err
	}
	return r.GetSupplierSettlement(ctx, tenantID, supplierCode, settlementID, true)
}
