package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type releaseResourceSpec struct {
	table      string
	pkCol      string
	codeExpr   string
	nameExpr   string
	activeExpr string
	isTextPK   bool
}

var releaseResourceSpecs = map[string]releaseResourceSpec{
	"DISCOUNT_RULE": {
		table:      "t_discount_rules",
		pkCol:      "discount_id",
		codeExpr:   "COALESCE(discount_code, discount_id::text)",
		nameExpr:   "COALESCE(discount_name, discount_id::text)",
		activeExpr: "COALESCE(is_active, TRUE)",
	},
	"PROMOTION": {
		table:      "t_promotion",
		pkCol:      "promotion_id",
		codeExpr:   "COALESCE(promo_code, promotion_id::text)",
		nameExpr:   "COALESCE(promo_name, promotion_id::text)",
		activeExpr: "COALESCE(is_active, TRUE)",
	},
	"EVENT": {
		table:      "t_event",
		pkCol:      "event_id",
		codeExpr:   "COALESCE(kode_event, event_id::text)",
		nameExpr:   "COALESCE(nama_event, event_id::text)",
		activeExpr: "COALESCE(is_active, TRUE)",
	},
	"PAKET": {
		table:      "t_paket",
		pkCol:      "kode_paket",
		codeExpr:   "kode_paket",
		nameExpr:   "COALESCE(nama_paket, kode_paket)",
		activeExpr: "TRUE",
		isTextPK:   true,
	},
	"BANK": {
		table:      "t_bank",
		pkCol:      "bank_id",
		codeExpr:   "bank_code",
		nameExpr:   "bank_name",
		activeExpr: "COALESCE(is_active, TRUE)",
	},
	"PAYMENT_METHOD": {
		table:      "t_pay_methode",
		pkCol:      "id_payment",
		codeExpr:   "COALESCE(kode_payment, id_payment::text)",
		nameExpr:   "COALESCE(nama_payment, id_payment::text)",
		activeExpr: "UPPER(COALESCE(payment_active::text, 'Y')) IN ('Y','1','T','TRUE')",
	},
}

func resolveReleaseTenantID(ctx context.Context, tx pgx.Tx) int64 {
	if tid := domain.EffectiveTenantWriteID(ctx); tid != nil && *tid > 0 {
		return *tid
	}
	var fallback int64
	_ = tx.QueryRow(ctx, `SELECT COALESCE(MIN(tenant_id), 1) FROM public.t_org_tenant WHERE COALESCE(is_active, TRUE) = TRUE`).Scan(&fallback)
	if fallback <= 0 {
		fallback = 1
	}
	return fallback
}

// ListReleaseControlCatalog lists all release-controlled items for a resource_type with scope stats.
func (r *BackofficeRepository) ListReleaseControlCatalog(ctx context.Context, resourceType string) ([]domain.ReleaseCatalogRow, error) {
	rt := strings.ToUpper(strings.TrimSpace(resourceType))
	spec, ok := releaseResourceSpecs[rt]
	if !ok {
		return nil, fmt.Errorf("%w: resource_type tidak dikenal (%s)", domain.ErrInvalidInput, rt)
	}

	args := []any{rt}
	where := "1=1"
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = "(m.tenant_id IS NULL OR m.tenant_id = $2)"
		args = append(args, *tf)
	}

	query := fmt.Sprintf(`
		SELECT
			$1::text AS resource_type,
			m.%s::text AS resource_id,
			%s AS resource_code,
			%s AS resource_name,
			(%s) AS is_active,
			COALESCE(m.release_scope, 'ALL_TENANT'),
			COALESCE(m.target_outlet_types, ARRAY[]::text[]),
			COALESCE(agg.inc_cnt, 0),
			COALESCE(agg.exc_cnt, 0)
		FROM public.%s m
		LEFT JOIN LATERAL (
			SELECT
				COUNT(*) FILTER (WHERE t.rule_effect = 'INCLUDE' AND t.is_active)::int AS inc_cnt,
				COUNT(*) FILTER (WHERE t.rule_effect = 'EXCLUDE' AND t.is_active)::int AS exc_cnt
			FROM public.t_org_scope_target t
			WHERE t.resource_type = $1
			  AND t.resource_id = m.%s::text
			  AND (m.tenant_id IS NULL OR t.tenant_id = m.tenant_id)
		) agg ON TRUE
		WHERE %s
		ORDER BY (%s) DESC, m.%s DESC
		LIMIT 300`,
		spec.pkCol, spec.codeExpr, spec.nameExpr, spec.activeExpr,
		spec.table, spec.pkCol, where, spec.activeExpr, spec.pkCol,
	)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.ReleaseCatalogRow, 0)
	for rows.Next() {
		var row domain.ReleaseCatalogRow
		if err := rows.Scan(
			&row.ResourceType, &row.ResourceID, &row.ResourceCode, &row.ResourceName,
			&row.IsActive, &row.ReleaseScope, &row.TargetOutletTypes,
			&row.IncludeCount, &row.ExcludeCount,
		); err != nil {
			return nil, err
		}
		if row.TargetOutletTypes == nil {
			row.TargetOutletTypes = []string{}
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// GetReleaseScopeConfig returns the full release scope + INCLUDE/EXCLUDE targets for one item.
func (r *BackofficeRepository) GetReleaseScopeConfig(ctx context.Context, resourceType, resourceID string) (*domain.ReleaseScopeConfig, error) {
	rt := strings.ToUpper(strings.TrimSpace(resourceType))
	rid := strings.TrimSpace(resourceID)
	spec, ok := releaseResourceSpecs[rt]
	if !ok || rid == "" {
		return nil, fmt.Errorf("%w: resource_type dan resource_id wajib valid", domain.ErrInvalidInput)
	}

	args := []any{rid}
	where := fmt.Sprintf("m.%s::text = $1", spec.pkCol)
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where += " AND (m.tenant_id IS NULL OR m.tenant_id = $2)"
		args = append(args, *tf)
	}

	cfg := &domain.ReleaseScopeConfig{
		ResourceType:      rt,
		ResourceID:        rid,
		TargetOutletTypes: []string{},
		Targets:           []domain.ScopeTargetRule{},
	}
	var itemTenantID int64
	err := r.pool.QueryRow(ctx, fmt.Sprintf(`
		SELECT COALESCE(m.tenant_id, 1), %s, COALESCE(m.release_scope, 'ALL_TENANT'), COALESCE(m.target_outlet_types, ARRAY[]::text[])
		FROM public.%s m
		WHERE %s LIMIT 1`, spec.nameExpr, spec.table, where), args...).Scan(
		&itemTenantID, &cfg.ResourceLabel, &cfg.ReleaseScope, &cfg.TargetOutletTypes,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			t.target_id, t.tenant_id, t.resource_type, t.resource_id, t.rule_effect,
			t.entity_id, e.entity_name,
			t.branch_id, b.branch_name,
			t.outlet_id, o.outlet_code, o.outlet_name,
			t.outlet_type, t.is_active
		FROM public.t_org_scope_target t
		LEFT JOIN public.t_org_entity e ON e.entity_id = t.entity_id
		LEFT JOIN public.t_org_branch b ON b.branch_id = t.branch_id
		LEFT JOIN public.t_org_outlet o ON o.outlet_id = t.outlet_id
		WHERE t.tenant_id = $1 AND t.resource_type = $2 AND t.resource_id = $3 AND t.is_active = TRUE
		ORDER BY t.rule_effect ASC, t.target_id ASC`, itemTenantID, rt, rid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var tr domain.ScopeTargetRule
		if err := rows.Scan(
			&tr.TargetID, &tr.TenantID, &tr.ResourceType, &tr.ResourceID, &tr.RuleEffect,
			&tr.EntityID, &tr.EntityName,
			&tr.BranchID, &tr.BranchName,
			&tr.OutletID, &tr.OutletCode, &tr.OutletName,
			&tr.OutletType, &tr.IsActive,
		); err != nil {
			return nil, err
		}
		cfg.Targets = append(cfg.Targets, tr)
	}
	return cfg, rows.Err()
}

// SaveReleaseScopeConfig atomically updates release_scope, target_outlet_types, and t_org_scope_target.
func (r *BackofficeRepository) SaveReleaseScopeConfig(ctx context.Context, in domain.ReleaseScopeSaveInput, actor string) (*domain.ReleaseScopeConfig, error) {
	rt := strings.ToUpper(strings.TrimSpace(in.ResourceType))
	rid := strings.TrimSpace(in.ResourceID)
	scope := strings.ToUpper(strings.TrimSpace(in.ReleaseScope))
	spec, ok := releaseResourceSpecs[rt]
	if !ok || rid == "" {
		return nil, fmt.Errorf("%w: resource_type dan resource_id wajib valid", domain.ErrInvalidInput)
	}
	if scope != "ALL_TENANT" && scope != "BY_OUTLET_TYPE" && scope != "SPECIFIC_TARGETS" {
		return nil, fmt.Errorf("%w: release_scope tidak valid (%s)", domain.ErrInvalidInput, scope)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	cleanTypes := make([]string, 0, len(in.TargetOutletTypes))
	for _, t := range in.TargetOutletTypes {
		if v := strings.ToUpper(strings.TrimSpace(t)); v != "" {
			cleanTypes = append(cleanTypes, v)
		}
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		args := []any{rid}
		where := fmt.Sprintf("%s::text = $1", spec.pkCol)
		if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
			where += " AND (tenant_id IS NULL OR tenant_id = $2)"
			args = append(args, *tf)
		}

		var itemTenantID int64
		if err := tx.QueryRow(ctx, fmt.Sprintf(`SELECT COALESCE(tenant_id, 0) FROM public.%s WHERE %s LIMIT 1`, spec.table, where), args...).Scan(&itemTenantID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if itemTenantID <= 0 {
			itemTenantID = resolveReleaseTenantID(ctx, tx)
		}

		if _, err := tx.Exec(ctx, fmt.Sprintf(`
			UPDATE public.%s
			SET release_scope = $2, target_outlet_types = $3, tenant_id = COALESCE(tenant_id, $4)
			WHERE %s::text = $1`, spec.table, spec.pkCol),
			rid, scope, cleanTypes, itemTenantID,
		); err != nil {
			return err
		}

		if _, err := tx.Exec(ctx, `
			DELETE FROM public.t_org_scope_target
			WHERE tenant_id = $1 AND resource_type = $2 AND resource_id = $3`,
			itemTenantID, rt, rid,
		); err != nil {
			return err
		}

		for _, t := range in.Targets {
			eff := strings.ToUpper(strings.TrimSpace(t.RuleEffect))
			if eff != "INCLUDE" && eff != "EXCLUDE" {
				eff = "INCLUDE"
			}
			var otypePtr *string
			if t.OutletType != nil && strings.TrimSpace(*t.OutletType) != "" {
				v := strings.ToUpper(strings.TrimSpace(*t.OutletType))
				otypePtr = &v
			}
			if t.EntityID == nil && t.BranchID == nil && t.OutletID == nil && otypePtr == nil {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_org_scope_target (
					tenant_id, resource_type, resource_id, rule_effect,
					entity_id, branch_id, outlet_id, outlet_type, is_active, created_by
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9)`,
				itemTenantID, rt, rid, eff,
				t.EntityID, t.BranchID, t.OutletID, otypePtr, actor,
			); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetReleaseScopeConfig(ctx, rt, rid)
}

// --- Payment / Bank / QRIS Channel Control per Entity / Branch / Outlet ---

func (r *BackofficeRepository) ListPaymentChannelConfigs(ctx context.Context, entityID, branchID, outletID *int64) ([]domain.PaymentChannelConfig, error) {
	where := []string{"1=1"}
	args := make([]any, 0, 5)
	idx := 1

	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("c.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if entityID != nil && *entityID > 0 {
		where = append(where, fmt.Sprintf("c.entity_id = $%d", idx))
		args = append(args, *entityID)
		idx++
	}
	if branchID != nil && *branchID > 0 {
		where = append(where, fmt.Sprintf("c.branch_id = $%d", idx))
		args = append(args, *branchID)
		idx++
	}
	if outletID != nil && *outletID > 0 {
		where = append(where, fmt.Sprintf("c.outlet_id = $%d", idx))
		args = append(args, *outletID)
		idx++
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			c.config_id, c.tenant_id,
			c.entity_id, e.entity_name,
			c.branch_id, b.branch_name,
			c.outlet_id, o.outlet_code, o.outlet_name,
			c.id_payment, COALESCE(pm.kode_payment,''), COALESCE(pm.nama_payment,''), COALESCE(pm.kategory_payment,''),
			c.bank_id, bk.bank_code, bk.bank_name,
			c.is_enabled, c.is_default, c.mdr_percent::float8, c.fixed_fee::float8,
			c.qris_nmid_override, c.qris_mid_override, c.qris_raw_override, c.notes, c.updated_at
		FROM public.t_payment_channel_config c
		LEFT JOIN public.t_org_entity e ON e.entity_id = c.entity_id
		LEFT JOIN public.t_org_branch b ON b.branch_id = c.branch_id
		LEFT JOIN public.t_org_outlet o ON o.outlet_id = c.outlet_id
		LEFT JOIN public.t_pay_methode pm ON pm.id_payment = c.id_payment
		LEFT JOIN public.t_bank bk ON bk.bank_id = c.bank_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY c.outlet_id NULLS FIRST, c.branch_id NULLS FIRST, c.entity_id NULLS FIRST, c.id_payment ASC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.PaymentChannelConfig, 0)
	for rows.Next() {
		var row domain.PaymentChannelConfig
		if err := rows.Scan(
			&row.ConfigID, &row.TenantID,
			&row.EntityID, &row.EntityName,
			&row.BranchID, &row.BranchName,
			&row.OutletID, &row.OutletCode, &row.OutletName,
			&row.IDPayment, &row.KodePayment, &row.NamaPayment, &row.KategoryPayment,
			&row.BankID, &row.BankCode, &row.BankName,
			&row.IsEnabled, &row.IsDefault, &row.MDRPercent, &row.FixedFee,
			&row.QRISNMIDOverride, &row.QRISMIDOverride, &row.QRISRawOverride, &row.Notes, &row.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertPaymentChannelConfig(ctx context.Context, in domain.PaymentChannelConfigInput, actor string) (*domain.PaymentChannelConfig, error) {
	if in.IDPayment <= 0 {
		return nil, fmt.Errorf("%w: metode pembayaran wajib dipilih", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		tenantID := resolveReleaseTenantID(ctx, tx)
		entityID := in.EntityID
		branchID := in.BranchID
		outletID := in.OutletID

		if outletID != nil && *outletID > 0 {
			var oTenant, oEntity int64
			var oBranch *int64
			if err := tx.QueryRow(ctx, `SELECT tenant_id, entity_id, branch_id FROM public.t_org_outlet WHERE outlet_id = $1`, *outletID).Scan(&oTenant, &oEntity, &oBranch); err == nil {
				tenantID = oTenant
				entityID = &oEntity
				if branchID == nil {
					branchID = oBranch
				}
			}
		} else if branchID != nil && *branchID > 0 {
			var bTenant, bEntity int64
			if err := tx.QueryRow(ctx, `SELECT e.tenant_id, b.entity_id FROM public.t_org_branch b JOIN public.t_org_entity e ON e.entity_id = b.entity_id WHERE b.branch_id = $1`, *branchID).Scan(&bTenant, &bEntity); err == nil {
				tenantID = bTenant
				entityID = &bEntity
			}
		} else if entityID != nil && *entityID > 0 {
			var eTenant int64
			if err := tx.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_entity WHERE entity_id = $1`, *entityID).Scan(&eTenant); err == nil {
				tenantID = eTenant
			}
		}

		if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf != tenantID {
			return fmt.Errorf("%w: akses konfigurasi channel lintas tenant ditolak", domain.ErrForbidden)
		}

		if in.ConfigID > 0 {
			ct, err := tx.Exec(ctx, `
				UPDATE public.t_payment_channel_config
				SET entity_id = $2, branch_id = $3, outlet_id = $4,
				    id_payment = $5, bank_id = $6,
				    is_enabled = $7, is_default = $8, mdr_percent = $9, fixed_fee = $10,
				    qris_nmid_override = $11, qris_mid_override = $12, qris_raw_override = $13,
				    notes = $14, updated_by = $15, updated_at = NOW()
				WHERE config_id = $1 AND tenant_id = $16`,
				in.ConfigID, entityID, branchID, outletID,
				in.IDPayment, in.BankID,
				in.IsEnabled, in.IsDefault, in.MDRPercent, in.FixedFee,
				trimNilPtr(in.QRISNMIDOverride), trimNilPtr(in.QRISMIDOverride), trimNilPtr(in.QRISRawOverride),
				trimNilPtr(in.Notes), actor, tenantID,
			)
			if err != nil {
				return translateWarehousePgErr(err, "konfigurasi metode pembayaran & bank pada lokasi tersebut sudah ada")
			}
			if ct.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
			savedID = in.ConfigID
		} else {
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_payment_channel_config (
					tenant_id, entity_id, branch_id, outlet_id,
					id_payment, bank_id, is_enabled, is_default, mdr_percent, fixed_fee,
					qris_nmid_override, qris_mid_override, qris_raw_override,
					notes, created_by, updated_by
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15)
				RETURNING config_id`,
				tenantID, entityID, branchID, outletID,
				in.IDPayment, in.BankID, in.IsEnabled, in.IsDefault, in.MDRPercent, in.FixedFee,
				trimNilPtr(in.QRISNMIDOverride), trimNilPtr(in.QRISMIDOverride), trimNilPtr(in.QRISRawOverride),
				trimNilPtr(in.Notes), actor,
			).Scan(&savedID); err != nil {
				return translateWarehousePgErr(err, "konfigurasi metode pembayaran & bank pada lokasi tersebut sudah ada")
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListPaymentChannelConfigs(ctx, nil, nil, nil)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].ConfigID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) DeletePaymentChannelConfig(ctx context.Context, configID int64) error {
	if configID <= 0 {
		return fmt.Errorf("%w: config_id tidak valid", domain.ErrInvalidInput)
	}
	args := []any{configID}
	where := "config_id = $1"
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where += " AND tenant_id = $2"
		args = append(args, *tf)
	}
	ct, err := r.pool.Exec(ctx, `DELETE FROM public.t_payment_channel_config WHERE `+where, args...)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// GetPOSPaymentConfigForOutlet filters POS payment methods & banks/QRIS using t_payment_channel_config
// for the active cashier outlet (falling back gracefully when no outlet-specific overrides exist).
func (r *BackofficeRepository) GetPOSPaymentConfigForOutlet(ctx context.Context, kodeCabang string) (*domain.POSPaymentConfigResult, error) {
	base, err := r.GetPOSPaymentConfig(ctx)
	if err != nil || strings.TrimSpace(kodeCabang) == "" {
		return base, err
	}

	snap := resolveOrgSnapshotByCode(ctx, r.pool, kodeCabang)
	if snap.TenantID == nil || (snap.OutletID == nil && snap.EntityID == nil) {
		return base, nil
	}

	// Fetch applicable channel configs ordered from most general to most specific (outlet overrides branch overrides entity)
	rows, err := r.pool.Query(ctx, `
		SELECT id_payment, bank_id, is_enabled, qris_nmid_override, qris_mid_override, qris_raw_override
		FROM public.t_payment_channel_config
		WHERE tenant_id = $1
		  AND (entity_id IS NULL OR entity_id = $2)
		  AND (branch_id IS NULL OR branch_id = $3)
		  AND (outlet_id IS NULL OR outlet_id = $4)
		ORDER BY (CASE WHEN outlet_id IS NOT NULL THEN 3 WHEN branch_id IS NOT NULL THEN 2 WHEN entity_id IS NOT NULL THEN 1 ELSE 0 END) ASC`,
		*snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID,
	)
	if err != nil {
		return base, nil
	}
	defer rows.Close()

	disabledMethods := map[int64]bool{}
	disabledBanks := map[int64]bool{}
	type qrisOverride struct{ nmid, mid, raw *string }
	bankQRISOverride := map[int64]qrisOverride{}

	for rows.Next() {
		var idPay int64
		var bankID *int64
		var enabled bool
		var nmid, mid, raw *string
		if err := rows.Scan(&idPay, &bankID, &enabled, &nmid, &mid, &raw); err != nil {
			continue
		}
		if bankID == nil {
			if !enabled {
				disabledMethods[idPay] = true
			} else {
				delete(disabledMethods, idPay)
			}
		} else {
			if !enabled {
				disabledBanks[*bankID] = true
			} else {
				delete(disabledBanks, *bankID)
				if nmid != nil || mid != nil || raw != nil {
					bankQRISOverride[*bankID] = qrisOverride{nmid: nmid, mid: mid, raw: raw}
				}
			}
		}
	}

	filteredMethods := make([]domain.PaymentMethodRow, 0, len(base.PaymentMethods))
	for _, m := range base.PaymentMethods {
		if !disabledMethods[m.PayID] {
			filteredMethods = append(filteredMethods, m)
		}
	}

	filteredBanks := make([]domain.BankRow, 0, len(base.Banks))
	for _, b := range base.Banks {
		if disabledBanks[b.BankID] {
			continue
		}
		if ov, ok := bankQRISOverride[b.BankID]; ok {
			if ov.nmid != nil && *ov.nmid != "" {
				b.BankQrisNMID = ov.nmid
			}
			if ov.mid != nil && *ov.mid != "" {
				b.BankQrisMID = ov.mid
			}
			if ov.raw != nil && *ov.raw != "" {
				b.BankQrisRaw = ov.raw
			}
		}
		filteredBanks = append(filteredBanks, b)
	}

	base.PaymentMethods = filteredMethods
	base.Banks = filteredBanks
	return base, nil
}
