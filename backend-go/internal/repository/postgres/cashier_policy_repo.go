package postgres

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

// OutletRequiresShiftOpen checks whether public.t_org_outlet.use_sesi_kasir is enabled for kodeCabang.
func (r *BackofficeRepository) OutletRequiresShiftOpen(ctx context.Context, kodeCabang string) (bool, error) {
	code := strings.TrimSpace(kodeCabang)
	if code == "" {
		return false, nil
	}
	var useSesi bool
	err := r.pool.QueryRow(ctx, `
SELECT COALESCE(use_sesi_kasir, false)
FROM public.t_org_outlet
WHERE LOWER(BTRIM(outlet_code)) = LOWER(BTRIM($1))
LIMIT 1
`, code).Scan(&useSesi)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return false, nil
		}
		return false, err
	}
	return useSesi, nil
}

// HasOpenCashierSession checks if userID currently holds an OPEN session in public.t_sesi_kasir for kodeCabang.
func (r *BackofficeRepository) HasOpenCashierSession(ctx context.Context, userID int64, kodeCabang string) (bool, error) {
	code := strings.TrimSpace(kodeCabang)
	if userID <= 0 || code == "" {
		return false, nil
	}
	userIDStr := strconv.FormatInt(userID, 10)
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	var exists bool
	err := r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1
FROM public.t_sesi_kasir
WHERE BTRIM(user_id) = $1
  AND LOWER(BTRIM(kode_cabang)) = LOWER(BTRIM($2))
  AND UPPER(COALESCE(status_sesi, '')) = 'OPEN'
  AND ($3::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $3)
)
`, userIDStr, code, tenantFilter).Scan(&exists)
	return exists, err
}

// FindNegativeStockViolations compares requested quantities per SKU against public.t_stok_lokasi available stock.
func (r *BackofficeRepository) FindNegativeStockViolations(
	ctx context.Context,
	kodeCabang string,
	qtyByProduct map[string]float64,
) ([]string, error) {
	code := strings.TrimSpace(kodeCabang)
	if code == "" || len(qtyByProduct) == 0 {
		return nil, nil
	}

	skus := make([]string, 0, len(qtyByProduct))
	for sku, qty := range qtyByProduct {
		if strings.TrimSpace(sku) != "" && qty > 0 {
			skus = append(skus, sku)
		}
	}
	sort.Strings(skus)

	violations := make([]string, 0)
	for _, sku := range skus {
		reqQty := qtyByProduct[sku]
		var avail float64
		err := r.pool.QueryRow(ctx, `
SELECT COALESCE(qty_fisik, 0)::float8 - COALESCE(qty_booked, 0)::float8
FROM public.t_stok_lokasi
WHERE LOWER(BTRIM(kode_cabang)) = LOWER(BTRIM($1))
  AND LOWER(BTRIM(kode_produk)) = LOWER(BTRIM($2))
LIMIT 1
`, code, sku).Scan(&avail)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				avail = 0
			} else {
				return nil, fmt.Errorf("cek stok %s/%s: %w", code, sku, err)
			}
		}
		if reqQty > avail+1e-9 {
			violations = append(violations, fmt.Sprintf("%s (minta %.0f, tersedia %.0f)", sku, reqQty, avail))
		}
	}
	return violations, nil
}
