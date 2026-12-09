package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func shouldDeductSaleItemStock(item domain.PricedCartItem) bool {
	if !item.IsBundleParent && !item.IsBundleChild {
		return true
	}
	mode := normalizeBundleMode(item.BundleMode)
	if item.IsBundleChild {
		return mode == "VIRTUAL"
	}
	if item.IsBundleParent {
		return mode != "VIRTUAL"
	}
	return true
}

func shouldRestoreVoidItemStockTx(ctx context.Context, tx pgx.Tx, d domain.SaleDetail) bool {
	if !d.IsBundleParent && !d.IsBundleChild {
		return true
	}
	mode := "PRE_ASSEMBLED"
	if d.BundleCode != nil && strings.TrimSpace(*d.BundleCode) != "" {
		var rawMode string
		if err := tx.QueryRow(ctx, `
SELECT COALESCE(NULLIF(BTRIM(bundle_mode), ''), 'PRE_ASSEMBLED')
FROM public.t_paket
WHERE UPPER(BTRIM(kode_paket)) = UPPER(BTRIM($1))
LIMIT 1
`, *d.BundleCode).Scan(&rawMode); err == nil {
			mode = normalizeBundleMode(rawMode)
		}
	}
	if d.IsBundleChild {
		return mode == "VIRTUAL"
	}
	if d.IsBundleParent {
		return mode != "VIRTUAL"
	}
	return true
}

func persistSaleDetailBundleMetaTx(ctx context.Context, tx pgx.Tx, kodePenjualan string, seq int, item domain.PricedCartItem) error {
	if !item.IsBundleParent && !item.IsBundleChild && strings.TrimSpace(item.BundleCode) == "" {
		return nil
	}
	_, err := tx.Exec(ctx, `
UPDATE public.t_penjualan_detail
SET is_bundle_parent  = $3,
    is_bundle_child   = $4,
    bundle_code       = NULLIF($5, ''),
    bundle_parent_seq = $6,
    allocated_revenue = $7,
    hpp_snapshot      = CASE WHEN $8 > 0 THEN $8 ELSE COALESCE(hpp_snapshot, 0) END
WHERE kode_penjualan = $1
  AND seq = $2
`, kodePenjualan, seq, item.IsBundleParent, item.IsBundleChild, strings.TrimSpace(item.BundleCode), item.BundleParentSeq, roundMoney2(item.AllocatedRevenue), roundMoney2(item.HPPSnapshot))
	if err != nil {
		return fmt.Errorf("persist bundle meta t_penjualan_detail seq %d: %w", seq, err)
	}
	return nil
}

func enrichSaleDetailsBundleMeta(ctx context.Context, exec queryExecutor, kodePenjualan string, items []domain.SaleDetail) {
	if len(items) == 0 {
		return
	}
	rows, err := exec.Query(ctx, `
SELECT
COALESCE(seq, 0),
COALESCE(is_bundle_parent, false),
COALESCE(is_bundle_child, false),
bundle_code,
bundle_parent_seq,
COALESCE(allocated_revenue, 0)::float8,
COALESCE(hpp_snapshot, 0)::float8
FROM public.t_penjualan_detail
WHERE kode_penjualan = $1
`, kodePenjualan)
	if err != nil {
		return
	}
	defer rows.Close()

	type bundleMeta struct {
		isParent bool
		isChild  bool
		code     *string
		pSeq     *int
		allocRev float64
		hppSnap  float64
	}
	bySeq := make(map[int]bundleMeta, len(items))
	for rows.Next() {
		var seq int
		var m bundleMeta
		if rows.Scan(&seq, &m.isParent, &m.isChild, &m.code, &m.pSeq, &m.allocRev, &m.hppSnap) == nil {
			bySeq[seq] = m
		}
	}
	for i := range items {
		if m, ok := bySeq[items[i].Seq]; ok {
			items[i].IsBundleParent = m.isParent
			items[i].IsBundleChild = m.isChild
			items[i].BundleCode = m.code
			items[i].BundleParentSeq = m.pSeq
			items[i].AllocatedRevenue = m.allocRev
			if m.hppSnap > 0 {
				items[i].HPPSnapshot = m.hppSnap
			}
		}
	}
}
