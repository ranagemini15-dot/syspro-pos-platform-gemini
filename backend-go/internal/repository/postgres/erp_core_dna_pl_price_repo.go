package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type ERPCoreDNARepository struct {
	db *pgxpool.Pool
}

func NewERPCoreDNARepository(db *pgxpool.Pool) *ERPCoreDNARepository {
	return &ERPCoreDNARepository{db: db}
}

func dnaTenantWriteID(ctx context.Context) int64 {
	if p := domain.EffectiveTenantWriteID(ctx); p != nil && *p > 0 {
		return *p
	}
	return 1
}

func (r *ERPCoreDNARepository) resolveDefaultEntityID(ctx context.Context, tenantID int64, requested *int64) int64 {
	if requested != nil && *requested > 0 {
		return *requested
	}
	var entID int64
	if err := r.db.QueryRow(ctx, `SELECT entity_id FROM public.t_org_entity WHERE tenant_id = $1 ORDER BY entity_id ASC LIMIT 1`, tenantID).Scan(&entID); err == nil && entID > 0 {
		return entID
	}
	return 1
}

// --- Sub-Accounts (3-Segment GL) ---

func (r *ERPCoreDNARepository) ListSubAccounts(ctx context.Context, entityID *int64, includeInactive bool) ([]domain.AccSubAccount, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("tenant_id = $%d", len(args)))
	}
	if entityID != nil && *entityID > 0 {
		args = append(args, *entityID)
		where = append(where, fmt.Sprintf("(entity_id IS NULL OR entity_id = $%d)", len(args)))
	}
	if !includeInactive {
		where = append(where, "is_active = TRUE")
	}

	rows, err := r.db.Query(ctx, `
		SELECT sub_account_id, tenant_id, entity_id, sub_code, sub_name, category, is_active,
		       COALESCE(notes, ''), COALESCE(created_by, ''), COALESCE(updated_by, ''), created_at, updated_at
		FROM public.t_acc_sub_account
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY category ASC, sub_code ASC`, args...)
	if err != nil {
		return nil, fmt.Errorf("list sub accounts: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccSubAccount, 0)
	for rows.Next() {
		var d domain.AccSubAccount
		if err := rows.Scan(
			&d.SubAccountID, &d.TenantID, &d.EntityID, &d.SubCode, &d.SubName, &d.Category, &d.IsActive,
			&d.Notes, &d.CreatedBy, &d.UpdatedBy, &d.CreatedAt, &d.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCoreDNARepository) UpsertSubAccount(ctx context.Context, in domain.AccSubAccountUpsertInput, actor string) (*domain.AccSubAccount, error) {
	tID := dnaTenantWriteID(ctx)
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}
	var entArg any
	if in.EntityID != nil && *in.EntityID > 0 {
		entArg = *in.EntityID
	}

	var d domain.AccSubAccount
	if in.SubAccountID > 0 {
		err := r.db.QueryRow(ctx, `
			UPDATE public.t_acc_sub_account
			SET entity_id = $2, sub_code = $3, sub_name = $4, category = $5, is_active = $6,
			    notes = NULLIF($7, ''), updated_by = $8, updated_at = NOW()
			WHERE sub_account_id = $1 AND tenant_id = $9
			RETURNING sub_account_id, tenant_id, entity_id, sub_code, sub_name, category, is_active,
			          COALESCE(notes, ''), COALESCE(created_by, ''), COALESCE(updated_by, ''), created_at, updated_at`,
			in.SubAccountID, entArg, in.SubCode, in.SubName, in.Category, active, in.Notes, actor, tID,
		).Scan(&d.SubAccountID, &d.TenantID, &d.EntityID, &d.SubCode, &d.SubName, &d.Category, &d.IsActive,
			&d.Notes, &d.CreatedBy, &d.UpdatedBy, &d.CreatedAt, &d.UpdatedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return &d, err
	}

	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_acc_sub_account (tenant_id, entity_id, sub_code, sub_name, category, is_active, notes, created_by, updated_by)
		VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, ''), $8, $8)
		ON CONFLICT (tenant_id, COALESCE(entity_id, 0), UPPER(sub_code)) DO UPDATE
		SET sub_name = EXCLUDED.sub_name, category = EXCLUDED.category, is_active = EXCLUDED.is_active,
		    notes = EXCLUDED.notes, updated_by = EXCLUDED.updated_by, updated_at = NOW()
		RETURNING sub_account_id, tenant_id, entity_id, sub_code, sub_name, category, is_active,
		          COALESCE(notes, ''), COALESCE(created_by, ''), COALESCE(updated_by, ''), created_at, updated_at`,
		tID, entArg, in.SubCode, in.SubName, in.Category, active, in.Notes, actor,
	).Scan(&d.SubAccountID, &d.TenantID, &d.EntityID, &d.SubCode, &d.SubName, &d.Category, &d.IsActive,
		&d.Notes, &d.CreatedBy, &d.UpdatedBy, &d.CreatedAt, &d.UpdatedAt)
	return &d, err
}

// --- 44-Key Product Line Posting Matrix ---

func (r *ERPCoreDNARepository) ListPostingKeyCatalog(ctx context.Context) ([]domain.AccPostingKeyCatalog, error) {
	rows, err := r.db.Query(ctx, `
		SELECT posting_key, posting_group, posting_label, COALESCE(description, ''), sort_order
		FROM public.t_acc_posting_key_catalog
		ORDER BY sort_order ASC, posting_key ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.AccPostingKeyCatalog, 0, 44)
	for rows.Next() {
		var c domain.AccPostingKeyCatalog
		if err := rows.Scan(&c.PostingKey, &c.PostingGroup, &c.PostingLabel, &c.Description, &c.SortOrder); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *ERPCoreDNARepository) ListProductLinePostings(ctx context.Context, entityID, productLineID int64) ([]domain.AccProductLinePosting, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.resolveDefaultEntityID(ctx, tID, &entityID)

	rows, err := r.db.Query(ctx, `
		SELECT
			k.posting_key, k.posting_group, k.posting_label, COALESCE(k.description, ''), k.sort_order,
			p.posting_id, p.account_id, c.account_code, c.account_name,
			p.sub_account_id, sa.sub_code, COALESCE(p.cost_center, ''), COALESCE(p.notes, ''),
			p.updated_by, p.updated_at
		FROM public.t_acc_posting_key_catalog k
		LEFT JOIN public.t_acc_product_line_posting p
		       ON p.posting_key = k.posting_key
		      AND p.tenant_id = $1
		      AND p.entity_id = $2
		      AND p.product_line_id = $3
		LEFT JOIN public.t_acc_coa c ON c.account_id = p.account_id
		LEFT JOIN public.t_acc_sub_account sa ON sa.sub_account_id = p.sub_account_id
		ORDER BY k.sort_order ASC, k.posting_key ASC`, tID, entID, productLineID)
	if err != nil {
		return nil, fmt.Errorf("list product line postings: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccProductLinePosting, 0, 44)
	for rows.Next() {
		var d domain.AccProductLinePosting
		if err := rows.Scan(
			&d.PostingKey, &d.PostingGroup, &d.PostingLabel, &d.Description, &d.SortOrder,
			&d.PostingID, &d.AccountID, &d.AccountCode, &d.AccountName,
			&d.SubAccountID, &d.SubAccountCode, &d.CostCenter, &d.Notes,
			&d.UpdatedBy, &d.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCoreDNARepository) BatchUpsertProductLinePostings(ctx context.Context, in domain.AccProductLinePostingBatchInput, actor string) ([]domain.AccProductLinePosting, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.resolveDefaultEntityID(ctx, tID, &in.EntityID)

	coreMap := map[string]string{
		"INV_ACCT":  "inventory_account_id",
		"SL_SLACC":  "sales_account_id",
		"SL_SLDACC": "discount_account_id",
		"SV_SR":     "return_account_id",
		"SL_CMACC":  "cogs_account_id",
		"PRC_PACC":  "ap_account_id",
		"INV_DSCRP": "opname_variance_account_id",
		"SL_COACC":  "promo_expense_account_id",
	}

	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		for _, it := range in.Items {
			if it.PostingKey == "" {
				continue
			}
			var accID any
			if it.AccountID != nil && *it.AccountID > 0 {
				accID = *it.AccountID
			}
			var subID any
			if it.SubAccountID != nil && *it.SubAccountID > 0 {
				subID = *it.SubAccountID
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_acc_product_line_posting
					(tenant_id, entity_id, product_line_id, posting_key, account_id, sub_account_id, cost_center, notes, updated_by, updated_at)
				VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, ''), $9, NOW())
				ON CONFLICT (tenant_id, entity_id, product_line_id, posting_key) DO UPDATE
				SET account_id = EXCLUDED.account_id,
				    sub_account_id = EXCLUDED.sub_account_id,
				    cost_center = EXCLUDED.cost_center,
				    notes = EXCLUDED.notes,
				    updated_by = EXCLUDED.updated_by,
				    updated_at = NOW()`,
				tID, entID, in.ProductLineID, it.PostingKey, accID, subID, it.CostCenter, it.Notes, actor,
			); err != nil {
				return fmt.Errorf("upsert posting key %s: %w", it.PostingKey, err)
			}

			// Keep legacy 8-column t_acc_product_line_account synchronized for POS auto-posting
			if col, ok := coreMap[it.PostingKey]; ok {
				_, _ = tx.Exec(ctx,
					fmt.Sprintf(`UPDATE public.t_acc_product_line_account SET %s = $1, updated_by = $2, updated_at = NOW() WHERE tenant_id = $3 AND entity_id = $4 AND product_line_id = $5`, col),
					accID, actor, tID, entID, in.ProductLineID,
				)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.ListProductLinePostings(ctx, entID, in.ProductLineID)
}

// --- Multi-Tier Pricelist Engine ---

func (r *ERPCoreDNARepository) ListPriceLists(ctx context.Context, includeInactive bool) ([]domain.ERPPriceList, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("pl.tenant_id = $%d", len(args)))
	}
	if !includeInactive {
		where = append(where, "COALESCE(pl.is_active, TRUE) = TRUE")
	}

	rows, err := r.db.Query(ctx, `
		SELECT
			pl.price_list_id, COALESCE(pl.tenant_id, 1), pl.entity_id, pl.price_list_code, pl.price_list_name,
			pl.currency_code, pl.priority, pl.so_type, pl.sales_channel, pl.sales_program,
			pl.customer_group, pl.area_code,
			COALESCE(TO_CHAR(pl.valid_from, 'YYYY-MM-DD'), ''), COALESCE(TO_CHAR(pl.valid_to, 'YYYY-MM-DD'), ''),
			pl.is_project, pl.is_internal, COALESCE(pl.is_active, TRUE), COALESCE(pl.description, ''),
			COALESCE((SELECT COUNT(*)::int FROM public.t_price_list_item i WHERE i.price_list_id = pl.price_list_id), 0),
			pl.updated_at
		FROM public.t_price_list pl
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY pl.priority DESC, pl.price_list_code ASC`, args...)
	if err != nil {
		return nil, fmt.Errorf("list pricelists: %w", err)
	}
	defer rows.Close()

	out := make([]domain.ERPPriceList, 0)
	for rows.Next() {
		var d domain.ERPPriceList
		if err := rows.Scan(
			&d.PriceListID, &d.TenantID, &d.EntityID, &d.PriceListCode, &d.PriceListName,
			&d.CurrencyCode, &d.Priority, &d.SOType, &d.SalesChannel, &d.SalesProgram,
			&d.CustomerGroup, &d.AreaCode, &d.ValidFrom, &d.ValidTo,
			&d.IsProject, &d.IsInternal, &d.IsActive, &d.Description, &d.ItemCount, &d.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCoreDNARepository) GetPriceList(ctx context.Context, priceListID int64) (*domain.ERPPriceList, error) {
	where := "pl.price_list_id = $1"
	args := []any{priceListID}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where += " AND pl.tenant_id = $2"
	}

	var d domain.ERPPriceList
	err := r.db.QueryRow(ctx, `
		SELECT
			pl.price_list_id, COALESCE(pl.tenant_id, 1), pl.entity_id, pl.price_list_code, pl.price_list_name,
			pl.currency_code, pl.priority, pl.so_type, pl.sales_channel, pl.sales_program,
			pl.customer_group, pl.area_code,
			COALESCE(TO_CHAR(pl.valid_from, 'YYYY-MM-DD'), ''), COALESCE(TO_CHAR(pl.valid_to, 'YYYY-MM-DD'), ''),
			pl.is_project, pl.is_internal, COALESCE(pl.is_active, TRUE), COALESCE(pl.description, ''),
			pl.updated_at
		FROM public.t_price_list pl
		WHERE `+where, args...).Scan(
		&d.PriceListID, &d.TenantID, &d.EntityID, &d.PriceListCode, &d.PriceListName,
		&d.CurrencyCode, &d.Priority, &d.SOType, &d.SalesChannel, &d.SalesProgram,
		&d.CustomerGroup, &d.AreaCode, &d.ValidFrom, &d.ValidTo,
		&d.IsProject, &d.IsInternal, &d.IsActive, &d.Description, &d.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.db.Query(ctx, `
		SELECT
			i.price_list_item_id, i.price_list_id, COALESCE(i.kode_produk, ''), COALESCE(p.nama_produk, i.kode_produk, ''),
			i.uom_code, i.payment_type, i.min_qty::float8, i.price::float8,
			i.discount_pct::float8, i.next_discount_pct::float8, i.dp_pct::float8,
			i.installment_interval, i.installment_amount::float8, i.commission_pct::float8,
			i.area_code, i.customer_group, i.is_active
		FROM public.t_price_list_item i
		LEFT JOIN public.t_produk p ON p.kode_produk = i.kode_produk
		WHERE i.price_list_id = $1
		ORDER BY i.kode_produk ASC, i.min_qty ASC, i.price_list_item_id ASC`, priceListID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	d.Items = make([]domain.ERPPriceListItem, 0)
	for rows.Next() {
		var it domain.ERPPriceListItem
		if err := rows.Scan(
			&it.PriceListItemID, &it.PriceListID, &it.KodeProduk, &it.NamaProduk,
			&it.UOMCode, &it.PaymentType, &it.MinQty, &it.Price,
			&it.DiscountPct, &it.NextDiscountPct, &it.DPPct,
			&it.InstallmentInterval, &it.InstallmentAmount, &it.CommissionPct,
			&it.AreaCode, &it.CustomerGroup, &it.IsActive,
		); err != nil {
			return nil, err
		}
		d.Items = append(d.Items, it)
	}
	d.ItemCount = len(d.Items)
	return &d, rows.Err()
}

func (r *ERPCoreDNARepository) UpsertPriceList(ctx context.Context, in domain.ERPPriceListUpsertInput, actor string) (*domain.ERPPriceList, error) {
	tID := dnaTenantWriteID(ctx)
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}
	priority := in.Priority
	if priority == 0 {
		priority = 10
	}
	var entArg any
	if in.EntityID != nil && *in.EntityID > 0 {
		entArg = *in.EntityID
	}

	var id int64
	if in.PriceListID > 0 {
		err := r.db.QueryRow(ctx, `
			UPDATE public.t_price_list
			SET entity_id = $2, price_list_code = $3, price_list_name = $4, currency_code = $5, priority = $6,
			    so_type = $7, sales_channel = $8, sales_program = $9, customer_group = $10, area_code = $11,
			    valid_from = NULLIF($12, '')::date, valid_to = NULLIF($13, '')::date,
			    is_project = $14, is_internal = $15, is_active = $16, description = NULLIF($17, ''),
			    updated_by = $18, updated_at = NOW()
			WHERE price_list_id = $1 AND tenant_id = $19
			RETURNING price_list_id`,
			in.PriceListID, entArg, in.PriceListCode, in.PriceListName, in.CurrencyCode, priority,
			in.SOType, strings.ToUpper(strings.TrimSpace(in.SalesChannel)), strings.TrimSpace(in.SalesProgram),
			strings.ToUpper(strings.TrimSpace(in.CustomerGroup)), strings.ToUpper(strings.TrimSpace(in.AreaCode)),
			strings.TrimSpace(in.ValidFrom), strings.TrimSpace(in.ValidTo),
			in.IsProject, in.IsInternal, active, in.Description, actor, tID,
		).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		if err != nil {
			return nil, err
		}
		return r.GetPriceList(ctx, id)
	}

	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_price_list (
			tenant_id, entity_id, price_list_code, price_list_name, currency_code, priority,
			so_type, sales_channel, sales_program, customer_group, area_code,
			valid_from, valid_to, is_project, is_internal, is_active, description, created_by, updated_by
		) VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, $8, $9, $10, $11,
			NULLIF($12, '')::date, NULLIF($13, '')::date, $14, $15, $16, NULLIF($17, ''), $18, $18
		) RETURNING price_list_id`,
		tID, entArg, in.PriceListCode, in.PriceListName, in.CurrencyCode, priority,
		in.SOType, strings.ToUpper(strings.TrimSpace(in.SalesChannel)), strings.TrimSpace(in.SalesProgram),
		strings.ToUpper(strings.TrimSpace(in.CustomerGroup)), strings.ToUpper(strings.TrimSpace(in.AreaCode)),
		strings.TrimSpace(in.ValidFrom), strings.TrimSpace(in.ValidTo),
		in.IsProject, in.IsInternal, active, in.Description, actor,
	).Scan(&id)
	if err != nil {
		return nil, err
	}
	return r.GetPriceList(ctx, id)
}

func (r *ERPCoreDNARepository) UpsertPriceListItem(ctx context.Context, priceListID int64, in domain.ERPPriceListItemUpsertInput, _ string) (*domain.ERPPriceListItem, error) {
	tID := dnaTenantWriteID(ctx)
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}
	var exists bool
	if err := r.db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_price_list WHERE price_list_id = $1 AND tenant_id = $2)`, priceListID, tID).Scan(&exists); err != nil || !exists {
		return nil, domain.ErrNotFound
	}

	var it domain.ERPPriceListItem
	if in.PriceListItemID > 0 {
		err := r.db.QueryRow(ctx, `
			UPDATE public.t_price_list_item
			SET kode_produk = $3, uom_code = $4, payment_type = $5, min_qty = $6, price = $7,
			    discount_pct = $8, next_discount_pct = $9, dp_pct = $10, installment_interval = $11,
			    installment_amount = $12, commission_pct = $13, area_code = $14, customer_group = $15,
			    is_active = $16, updated_at = NOW()
			WHERE price_list_item_id = $1 AND price_list_id = $2
			RETURNING price_list_item_id, price_list_id, COALESCE(kode_produk,''), uom_code, payment_type,
			          min_qty::float8, price::float8, discount_pct::float8, next_discount_pct::float8, dp_pct::float8,
			          installment_interval, installment_amount::float8, commission_pct::float8, area_code, customer_group, is_active`,
			in.PriceListItemID, priceListID, in.KodeProduk, in.UOMCode, in.PaymentType, in.MinQty, in.Price,
			in.DiscountPct, in.NextDiscountPct, in.DPPct, in.InstallmentInterval,
			in.InstallmentAmount, in.CommissionPct, strings.ToUpper(strings.TrimSpace(in.AreaCode)),
			strings.ToUpper(strings.TrimSpace(in.CustomerGroup)), active,
		).Scan(&it.PriceListItemID, &it.PriceListID, &it.KodeProduk, &it.UOMCode, &it.PaymentType,
			&it.MinQty, &it.Price, &it.DiscountPct, &it.NextDiscountPct, &it.DPPct,
			&it.InstallmentInterval, &it.InstallmentAmount, &it.CommissionPct, &it.AreaCode, &it.CustomerGroup, &it.IsActive)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return &it, err
	}

	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_price_list_item (
			tenant_id, price_list_id, kode_produk, uom_code, payment_type, min_qty, price,
			discount_pct, next_discount_pct, dp_pct, installment_interval, installment_amount,
			commission_pct, area_code, customer_group, is_active
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
		RETURNING price_list_item_id, price_list_id, COALESCE(kode_produk,''), uom_code, payment_type,
		          min_qty::float8, price::float8, discount_pct::float8, next_discount_pct::float8, dp_pct::float8,
		          installment_interval, installment_amount::float8, commission_pct::float8, area_code, customer_group, is_active`,
		tID, priceListID, in.KodeProduk, in.UOMCode, in.PaymentType, in.MinQty, in.Price,
		in.DiscountPct, in.NextDiscountPct, in.DPPct, in.InstallmentInterval, in.InstallmentAmount,
		in.CommissionPct, strings.ToUpper(strings.TrimSpace(in.AreaCode)),
		strings.ToUpper(strings.TrimSpace(in.CustomerGroup)), active,
	).Scan(&it.PriceListItemID, &it.PriceListID, &it.KodeProduk, &it.UOMCode, &it.PaymentType,
		&it.MinQty, &it.Price, &it.DiscountPct, &it.NextDiscountPct, &it.DPPct,
		&it.InstallmentInterval, &it.InstallmentAmount, &it.CommissionPct, &it.AreaCode, &it.CustomerGroup, &it.IsActive)
	return &it, err
}

func (r *ERPCoreDNARepository) DeletePriceListItem(ctx context.Context, priceListID, itemID int64) error {
	tID := dnaTenantWriteID(ctx)
	ct, err := r.db.Exec(ctx, `
		DELETE FROM public.t_price_list_item i
		USING public.t_price_list pl
		WHERE i.price_list_id = pl.price_list_id
		  AND i.price_list_id = $1 AND i.price_list_item_id = $2 AND pl.tenant_id = $3`,
		priceListID, itemID, tID)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *ERPCoreDNARepository) LoadPricelistEvalData(ctx context.Context, kodeProduk string) ([]domain.PricelistEvalCandidate, float64, string, error) {
	tID := dnaTenantWriteID(ctx)
	var basePrice float64
	var namaProduk string
	_ = r.db.QueryRow(ctx, `
		SELECT COALESCE(harga, 0)::float8, COALESCE(nama_produk, kode_produk)
		FROM public.t_produk
		WHERE UPPER(BTRIM(kode_produk)) = UPPER($1)
		LIMIT 1`, kodeProduk).Scan(&basePrice, &namaProduk)

	rows, err := r.db.Query(ctx, `
		SELECT
			pl.price_list_id, pl.price_list_code, pl.price_list_name, pl.currency_code, pl.priority,
			pl.so_type, pl.sales_channel, pl.sales_program, pl.customer_group, pl.area_code,
			COALESCE(TO_CHAR(pl.valid_from, 'YYYY-MM-DD'), ''), COALESCE(TO_CHAR(pl.valid_to, 'YYYY-MM-DD'), ''),
			COALESCE(pl.is_active, TRUE),
			i.price_list_item_id, COALESCE(i.kode_produk, ''), i.uom_code, i.payment_type,
			i.min_qty::float8, i.price::float8, i.discount_pct::float8, i.next_discount_pct::float8,
			i.dp_pct::float8, i.installment_interval, i.installment_amount::float8, i.commission_pct::float8,
			i.area_code, i.customer_group, i.is_active
		FROM public.t_price_list pl
		JOIN public.t_price_list_item i ON i.price_list_id = pl.price_list_id
		WHERE pl.tenant_id = $1
		  AND UPPER(BTRIM(COALESCE(i.kode_produk, ''))) = UPPER($2)
		ORDER BY pl.priority DESC, i.min_qty DESC`, tID, kodeProduk)
	if err != nil {
		return nil, basePrice, namaProduk, err
	}
	defer rows.Close()

	out := make([]domain.PricelistEvalCandidate, 0)
	for rows.Next() {
		var c domain.PricelistEvalCandidate
		if err := rows.Scan(
			&c.PriceListID, &c.PriceListCode, &c.PriceListName, &c.CurrencyCode, &c.Priority,
			&c.SOType, &c.SalesChannel, &c.SalesProgram, &c.HeaderCustomerGroup, &c.HeaderAreaCode,
			&c.ValidFrom, &c.ValidTo, &c.HeaderActive,
			&c.PriceListItemID, &c.KodeProduk, &c.UOMCode, &c.PaymentType,
			&c.MinQty, &c.Price, &c.DiscountPct, &c.NextDiscountPct,
			&c.DPPct, &c.InstallmentInterval, &c.InstallmentAmount, &c.CommissionPct,
			&c.ItemAreaCode, &c.ItemCustomerGroup, &c.ItemActive,
		); err != nil {
			return nil, basePrice, namaProduk, err
		}
		out = append(out, c)
	}
	return out, basePrice, namaProduk, rows.Err()
}
