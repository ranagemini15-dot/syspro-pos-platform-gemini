package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func optPositiveID(p *int64) *int64 {
	if p == nil || *p <= 0 {
		return nil
	}
	v := *p
	return &v
}

func (r *AccountingRepository) ListProductLines(ctx context.Context, tenantID *int64, entityID int64, includeInactive bool) ([]domain.AccProductLine, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
pl.product_line_id, pl.tenant_id, $2::bigint AS entity_id,
pl.product_line_code, pl.product_line_name, pl.inventory_ownership,
pl.recognize_ap_on_grn, pl.cogs_recognition, pl.is_default, pl.is_active, pl.description,
COALESCE((SELECT COUNT(*)::bigint FROM public.t_produk p WHERE UPPER(BTRIM(COALESCE(p.product_line_code, ''))) = UPPER(pl.product_line_code)), 0) AS prod_cnt,
pa.inventory_account_id, c_inv.account_code,
pa.sales_account_id, c_sls.account_code,
pa.discount_account_id, c_dsc.account_code,
pa.return_account_id, c_ret.account_code,
pa.cogs_account_id, c_cgs.account_code,
pa.ap_account_id, c_ap.account_code,
pa.opname_variance_account_id, c_opn.account_code,
pa.promo_expense_account_id, c_prm.account_code,
COALESCE(pa.updated_at, pl.updated_at)
FROM public.t_acc_product_line pl
LEFT JOIN public.t_acc_product_line_account pa
ON pa.product_line_id = pl.product_line_id AND pa.entity_id = $2
LEFT JOIN public.t_acc_coa c_inv ON c_inv.account_id = pa.inventory_account_id
LEFT JOIN public.t_acc_coa c_sls ON c_sls.account_id = pa.sales_account_id
LEFT JOIN public.t_acc_coa c_dsc ON c_dsc.account_id = pa.discount_account_id
LEFT JOIN public.t_acc_coa c_ret ON c_ret.account_id = pa.return_account_id
LEFT JOIN public.t_acc_coa c_cgs ON c_cgs.account_id = pa.cogs_account_id
LEFT JOIN public.t_acc_coa c_ap  ON c_ap.account_id  = pa.ap_account_id
LEFT JOIN public.t_acc_coa c_opn ON c_opn.account_id = pa.opname_variance_account_id
LEFT JOIN public.t_acc_coa c_prm ON c_prm.account_id = pa.promo_expense_account_id
WHERE pl.tenant_id = $1
  AND ($3 = TRUE OR pl.is_active = TRUE)
ORDER BY pl.is_default DESC, pl.product_line_code ASC
`, tID, entID, includeInactive)
	if err != nil {
		return nil, fmt.Errorf("list product lines: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccProductLine, 0)
	for rows.Next() {
		var d domain.AccProductLine
		if err := rows.Scan(
			&d.ProductLineID, &d.TenantID, &d.EntityID,
			&d.ProductLineCode, &d.ProductLineName, &d.InventoryOwnership,
			&d.RecognizeAPOnGRN, &d.COGSRecognition, &d.IsDefault, &d.IsActive, &d.Description,
			&d.ProductCount,
			&d.InventoryAccountID, &d.InventoryAccountCode,
			&d.SalesAccountID, &d.SalesAccountCode,
			&d.DiscountAccountID, &d.DiscountAccountCode,
			&d.ReturnAccountID, &d.ReturnAccountCode,
			&d.COGSAccountID, &d.COGSAccountCode,
			&d.APAccountID, &d.APAccountCode,
			&d.OpnameVarianceAccountID, &d.OpnameVarianceCode,
			&d.PromoExpenseAccountID, &d.PromoExpenseCode,
			&d.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) UpsertProductLine(ctx context.Context, tenantID *int64, in domain.AccProductLineUpsertInput, actor string) (*domain.AccProductLine, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	code := strings.ToUpper(strings.TrimSpace(in.ProductLineCode))
	name := strings.TrimSpace(in.ProductLineName)
	own := strings.ToUpper(strings.TrimSpace(in.InventoryOwnership))
	cogs := strings.ToUpper(strings.TrimSpace(in.COGSRecognition))
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: product_line_code dan product_line_name wajib diisi", domain.ErrInvalidInput)
	}
	if own != "CONSIGNMENT" && own != "OWNED" && own != "NON_INVENTORY" {
		return nil, fmt.Errorf("%w: inventory_ownership harus CONSIGNMENT, OWNED, atau NON_INVENTORY", domain.ErrInvalidInput)
	}
	if cogs != "ON_SALE" && cogs != "ON_SETTLEMENT" && cogs != "NONE" {
		return nil, fmt.Errorf("%w: cogs_recognition harus ON_SALE, ON_SETTLEMENT, atau NONE", domain.ErrInvalidInput)
	}

	// Guardrail akuntansi: barang titipan & non-stok tidak boleh mengakui AP saat GRN
	recAPOnGRN := in.RecognizeAPOnGRN
	if own != "OWNED" {
		recAPOnGRN = false
	}

	var savedID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.IsDefault {
			_, _ = tx.Exec(ctx, `UPDATE public.t_acc_product_line SET is_default = FALSE WHERE tenant_id = $1`, tID)
		}

		if in.ProductLineID > 0 {
			savedID = in.ProductLineID
			if _, err := tx.Exec(ctx, `
UPDATE public.t_acc_product_line
SET product_line_name = $2,
    inventory_ownership = $3,
    recognize_ap_on_grn = $4,
    cogs_recognition = $5,
    is_default = $6,
    is_active = $7,
    description = NULLIF($8, ''),
    updated_by = $9,
    updated_at = NOW()
WHERE product_line_id = $1 AND tenant_id = $10
`, savedID, name, own, recAPOnGRN, cogs, in.IsDefault, in.IsActive, strings.TrimSpace(in.Description), actor, tID); err != nil {
				return fmt.Errorf("update product line: %w", err)
			}
		} else {
			if err := tx.QueryRow(ctx, `
INSERT INTO public.t_acc_product_line (
tenant_id, product_line_code, product_line_name, inventory_ownership,
recognize_ap_on_grn, cogs_recognition, is_default, is_active, description,
created_by, updated_by
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), $10, $10)
ON CONFLICT (tenant_id, product_line_code) DO UPDATE SET
product_line_name = EXCLUDED.product_line_name,
inventory_ownership = EXCLUDED.inventory_ownership,
recognize_ap_on_grn = EXCLUDED.recognize_ap_on_grn,
cogs_recognition = EXCLUDED.cogs_recognition,
is_default = EXCLUDED.is_default,
is_active = EXCLUDED.is_active,
description = EXCLUDED.description,
updated_by = EXCLUDED.updated_by,
updated_at = NOW()
RETURNING product_line_id
`, tID, code, name, own, recAPOnGRN, cogs, in.IsDefault, in.IsActive, strings.TrimSpace(in.Description), actor).Scan(&savedID); err != nil {
				return fmt.Errorf("upsert product line: %w", err)
			}
		}

		// Upsert matriks akun COA khusus untuk entity_id aktif
		if _, err := tx.Exec(ctx, `
INSERT INTO public.t_acc_product_line_account (
tenant_id, entity_id, product_line_id,
inventory_account_id, sales_account_id, discount_account_id, return_account_id,
cogs_account_id, ap_account_id, opname_variance_account_id, promo_expense_account_id,
updated_by, updated_at
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
ON CONFLICT (entity_id, product_line_id) DO UPDATE SET
inventory_account_id       = EXCLUDED.inventory_account_id,
sales_account_id           = EXCLUDED.sales_account_id,
discount_account_id        = EXCLUDED.discount_account_id,
return_account_id          = EXCLUDED.return_account_id,
cogs_account_id            = EXCLUDED.cogs_account_id,
ap_account_id              = EXCLUDED.ap_account_id,
opname_variance_account_id = EXCLUDED.opname_variance_account_id,
promo_expense_account_id   = EXCLUDED.promo_expense_account_id,
updated_by                 = EXCLUDED.updated_by,
updated_at                 = NOW()
`, tID, entID, savedID,
			optPositiveID(in.InventoryAccountID),
			optPositiveID(in.SalesAccountID),
			optPositiveID(in.DiscountAccountID),
			optPositiveID(in.ReturnAccountID),
			optPositiveID(in.COGSAccountID),
			optPositiveID(in.APAccountID),
			optPositiveID(in.OpnameVarianceAccountID),
			optPositiveID(in.PromoExpenseAccountID),
			actor); err != nil {
			return fmt.Errorf("upsert product line accounts: %w", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListProductLines(ctx, tenantID, entID, true)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].ProductLineID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *AccountingRepository) BulkAssignProductLine(ctx context.Context, tenantID *int64, in domain.AccProductLineBulkAssignInput, actor string) (*domain.AccProductLineBulkAssignResult, error) {
	tID, _, err := r.ResolveEntityContext(ctx, tenantID, 0)
	if err != nil {
		return nil, err
	}
	code := strings.ToUpper(strings.TrimSpace(in.ProductLineCode))
	if code == "" {
		return nil, fmt.Errorf("%w: product_line_code wajib diisi", domain.ErrInvalidInput)
	}
	var exists bool
	if err := r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1 FROM public.t_acc_product_line
WHERE tenant_id = $1 AND UPPER(product_line_code) = $2 AND is_active = TRUE
)
`, tID, code).Scan(&exists); err != nil || !exists {
		return nil, fmt.Errorf("%w: product line %s tidak ditemukan atau nonaktif", domain.ErrInvalidInput, code)
	}

	sup := strings.TrimSpace(in.KodeSuplier)
	cat := strings.TrimSpace(in.Category)
	if len(in.ProductCodes) == 0 && sup == "" && cat == "" {
		return nil, fmt.Errorf("%w: pilih minimal 1 filter (daftar produk, supplier, atau kategori)", domain.ErrInvalidInput)
	}

	var updated int64
	if len(in.ProductCodes) > 0 {
		tag, err := r.pool.Exec(ctx, `
UPDATE public.t_produk
SET product_line_code = $1
WHERE kode_produk = ANY($2::text[])
`, code, in.ProductCodes)
		if err != nil {
			return nil, fmt.Errorf("bulk assign product line by codes: %w", err)
		}
		updated = tag.RowsAffected()
	} else {
		tag, err := r.pool.Exec(ctx, `
UPDATE public.t_produk
SET product_line_code = $1
WHERE ($2 = '' OR UPPER(BTRIM(COALESCE(kode_suplier, ''))) = UPPER($2))
  AND ($3 = '' OR UPPER(BTRIM(COALESCE(category, ''))) = UPPER($3))
`, code, sup, cat)
		if err != nil {
			return nil, fmt.Errorf("bulk assign product line by filter: %w", err)
		}
		updated = tag.RowsAffected()
	}
	return &domain.AccProductLineBulkAssignResult{
		ProductLineCode: code,
		UpdatedCount:    updated,
	}, nil
}

// AccProductLineRuleTx memuat perilaku dan akun GL ter-resolve untuk 1 Product Line dalam transaksi.
type AccProductLineRuleTx struct {
	Code               string
	InventoryOwnership string // CONSIGNMENT, OWNED, NON_INVENTORY
	RecognizeAPOnGRN   bool
	COGSRecognition    string // ON_SALE, ON_SETTLEMENT, NONE
	InventoryAccID     int64
	SalesAccID         int64
	DiscountAccID      int64
	ReturnAccID        int64
	COGSAccID          int64
	APAccID            int64
	OpnameVarAccID     int64
	PromoExpAccID      int64
}

// ResolveProductLineRuleTx membaca aturan Product Line + akun COA entitas dengan fallback aman ke t_acc_mapping.
func ResolveProductLineRuleTx(ctx context.Context, tx pgx.Tx, tenantID, entityID int64, plCode string) (*AccProductLineRuleTx, error) {
	code := strings.ToUpper(strings.TrimSpace(plCode))
	if code == "" {
		code = "PL_CONSIGNMENT"
	}
	rule := &AccProductLineRuleTx{
		Code:               code,
		InventoryOwnership: "CONSIGNMENT",
		RecognizeAPOnGRN:   false,
		COGSRecognition:    "ON_SALE",
	}

	var invID, slsID, dscID, retID, cgsID, apID, opnID, prmID *int64
	err := tx.QueryRow(ctx, `
SELECT
pl.product_line_code, pl.inventory_ownership, pl.recognize_ap_on_grn, pl.cogs_recognition,
pa.inventory_account_id, pa.sales_account_id, pa.discount_account_id, pa.return_account_id,
pa.cogs_account_id, pa.ap_account_id, pa.opname_variance_account_id, pa.promo_expense_account_id
FROM public.t_acc_product_line pl
LEFT JOIN public.t_acc_product_line_account pa
ON pa.product_line_id = pl.product_line_id AND pa.entity_id = $2
WHERE pl.tenant_id = $1
  AND (UPPER(pl.product_line_code) = $3 OR pl.is_default = TRUE)
ORDER BY CASE WHEN UPPER(pl.product_line_code) = $3 THEN 0 ELSE 1 END, pl.product_line_id ASC
LIMIT 1
`, tenantID, entityID, code).Scan(
		&rule.Code, &rule.InventoryOwnership, &rule.RecognizeAPOnGRN, &rule.COGSRecognition,
		&invID, &slsID, &dscID, &retID, &cgsID, &apID, &opnID, &prmID,
	)
	if err == nil {
		if invID != nil {
			rule.InventoryAccID = *invID
		}
		if slsID != nil {
			rule.SalesAccID = *slsID
		}
		if dscID != nil {
			rule.DiscountAccID = *dscID
		}
		if retID != nil {
			rule.ReturnAccID = *retID
		}
		if cgsID != nil {
			rule.COGSAccID = *cgsID
		}
		if apID != nil {
			rule.APAccID = *apID
		}
		if opnID != nil {
			rule.OpnameVarAccID = *opnID
		}
		if prmID != nil {
			rule.PromoExpAccID = *prmID
		}
	}

	// Fallback aman ke t_acc_mapping jika ada kolom akun yang kosong
	if rule.SalesAccID <= 0 {
		rule.SalesAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "SALES_REVENUE", "")
	}
	if rule.DiscountAccID <= 0 {
		rule.DiscountAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "SALES_DISCOUNT", "")
	}
	if rule.ReturnAccID <= 0 {
		rule.ReturnAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "SALES_RETURN", "")
	}
	if rule.PromoExpAccID <= 0 {
		rule.PromoExpAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "PROMO_GIFT_EXPENSE", "")
	}
	if rule.InventoryOwnership == "OWNED" {
		if rule.InventoryAccID <= 0 {
			rule.InventoryAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "INVENTORY_OWNED", "")
		}
		if rule.COGSAccID <= 0 {
			rule.COGSAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "COGS_REGULAR", "")
		}
		if rule.APAccID <= 0 {
			rule.APAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "AP_SUPPLIER_OUTRIGHT", "")
		}
	} else if rule.InventoryOwnership == "CONSIGNMENT" {
		if rule.COGSAccID <= 0 {
			rule.COGSAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "COGS_CONSIGNMENT", "")
		}
		if rule.APAccID <= 0 {
			rule.APAccID, _ = accResolveMappedAccountTx(ctx, tx, entityID, nil, "AP_SUPPLIER_CONSIGNMENT", "")
		}
	}
	return rule, nil
}
