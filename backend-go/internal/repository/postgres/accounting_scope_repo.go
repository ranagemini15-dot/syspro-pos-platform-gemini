package postgres

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

const sqlActiveOrgExpr = "LOWER(COALESCE(is_active::text, 'true')) IN ('true','t','1','y','yes')"

func containsInt64(list []int64, target int64) bool {
	for _, v := range list {
		if v == target {
			return true
		}
	}
	return false
}

// ResolveUserOrgScope menghitung batas akses area 4-level (Holding -> Entity -> Branch -> Outlet)
// secara ketat dari t_user_scope (NullMeansAll) di sisi server.
func (r *AccountingRepository) ResolveUserOrgScope(
	ctx context.Context,
	claims *domain.AuthClaims,
) (*domain.EffectiveOrgScope, error) {
	if claims == nil {
		return nil, domain.ErrForbidden
	}

	eff := &domain.EffectiveOrgScope{
		CeilingLevel:     "OUTLET",
		AllowedEntityIDs: []int64{},
		AllowedBranchIDs: []int64{},
		AllowedOutletIDs: []int64{},
		Grants:           []domain.OrgScopeGrant{},
	}

	var tenantScope *int64
	if !claims.IsDeveloper() && claims.TenantID != nil && *claims.TenantID > 0 {
		t := *claims.TenantID
		tenantScope = &t
		eff.TenantID = &t
	}

	type entInfo struct {
		id, tenantID int64
	}
	type brInfo struct {
		id, entityID int64
	}
	type outInfo struct {
		id, branchID, entityID int64
	}

	allEntities := make([]entInfo, 0)
	eRows, err := r.pool.Query(ctx, `
SELECT entity_id, COALESCE(tenant_id, 1)
FROM public.t_org_entity
WHERE `+sqlActiveOrgExpr+`
  AND ($1::bigint IS NULL OR COALESCE(tenant_id, 1) = $1::bigint)
ORDER BY entity_id ASC
`, tenantScope)
	if err != nil {
		return nil, fmt.Errorf("scope load entities: %w", err)
	}
	for eRows.Next() {
		var e entInfo
		if eRows.Scan(&e.id, &e.tenantID) == nil {
			allEntities = append(allEntities, e)
		}
	}
	eRows.Close()

	branchToEntity := map[int64]int64{}
	allBranches := make([]brInfo, 0)
	bRows, err := r.pool.Query(ctx, `
SELECT b.branch_id, b.entity_id
FROM public.t_org_branch b
INNER JOIN public.t_org_entity e ON e.entity_id = b.entity_id
WHERE LOWER(COALESCE(b.is_active::text, 'true')) IN ('true','t','1','y','yes')
  AND ($1::bigint IS NULL OR COALESCE(e.tenant_id, 1) = $1::bigint)
ORDER BY b.branch_id ASC
`, tenantScope)
	if err == nil {
		for bRows.Next() {
			var b brInfo
			if bRows.Scan(&b.id, &b.entityID) == nil {
				branchToEntity[b.id] = b.entityID
				allBranches = append(allBranches, b)
			}
		}
		bRows.Close()
	}

	outletToBranch := map[int64]int64{}
	allOutlets := make([]outInfo, 0)
	oRows, err := r.pool.Query(ctx, `
SELECT o.outlet_id, o.branch_id, b.entity_id
FROM public.t_org_outlet o
INNER JOIN public.t_org_branch b ON b.branch_id = o.branch_id
INNER JOIN public.t_org_entity e ON e.entity_id = b.entity_id
WHERE LOWER(COALESCE(o.is_active::text, 'true')) IN ('true','t','1','y','yes')
  AND ($1::bigint IS NULL OR COALESCE(e.tenant_id, 1) = $1::bigint)
ORDER BY o.outlet_id ASC
`, tenantScope)
	if err == nil {
		for oRows.Next() {
			var o outInfo
			if oRows.Scan(&o.id, &o.branchID, &o.entityID) == nil {
				outletToBranch[o.id] = o.branchID
				allOutlets = append(allOutlets, o)
			}
		}
		oRows.Close()
	}

	if claims.IsDeveloper() || claims.IsSuperAdmin {
		eff.CeilingLevel = "HOLDING"
		eff.CanConsolidate = true
		for _, e := range allEntities {
			eff.AllowedEntityIDs = append(eff.AllowedEntityIDs, e.id)
		}
		for _, b := range allBranches {
			eff.AllowedBranchIDs = append(eff.AllowedBranchIDs, b.id)
		}
		for _, o := range allOutlets {
			eff.AllowedOutletIDs = append(eff.AllowedOutletIDs, o.id)
		}
		return eff, nil
	}

	sRows, err := r.pool.Query(ctx, `
SELECT tenant_id, entity_id, branch_id, outlet_id
FROM public.t_user_scope
WHERE BTRIM(user_id::text) = $1
ORDER BY scope_id ASC
`, strconv.FormatInt(claims.UserID, 10))
	if err == nil {
		for sRows.Next() {
			var g domain.OrgScopeGrant
			if sRows.Scan(&g.TenantID, &g.EntityID, &g.BranchID, &g.OutletID) == nil {
				eff.Grants = append(eff.Grants, g)
			}
		}
		sRows.Close()
	}

	if len(eff.Grants) == 0 {
		if claims.IsAdministrator() && claims.BranchID == nil && claims.OutletID == nil {
			eff.Grants = append(eff.Grants, domain.OrgScopeGrant{TenantID: tenantScope})
		} else {
			g := domain.OrgScopeGrant{TenantID: tenantScope, BranchID: claims.BranchID, OutletID: claims.OutletID}
			if g.OutletID != nil && *g.OutletID > 0 {
				if brID, ok := outletToBranch[*g.OutletID]; ok {
					bCopy := brID
					g.BranchID = &bCopy
					if eID, ok2 := branchToEntity[brID]; ok2 {
						eCopy := eID
						g.EntityID = &eCopy
					}
				}
			} else if g.BranchID != nil && *g.BranchID > 0 {
				if eID, ok := branchToEntity[*g.BranchID]; ok {
					eCopy := eID
					g.EntityID = &eCopy
				}
			}
			eff.Grants = append(eff.Grants, g)
		}
	}

	hasHolding := false
	hasEntityLevel := false
	hasBranchLevel := false

	entSet := map[int64]bool{}
	brSet := map[int64]bool{}
	outSet := map[int64]bool{}

	for _, g := range eff.Grants {
		eID := g.EntityID
		bID := g.BranchID
		oID := g.OutletID

		if oID != nil && *oID > 0 {
			if resolvedBr, ok := outletToBranch[*oID]; ok && (bID == nil || *bID <= 0) {
				bCopy := resolvedBr
				bID = &bCopy
			}
		}
		if bID != nil && *bID > 0 {
			if resolvedEnt, ok := branchToEntity[*bID]; ok && (eID == nil || *eID <= 0) {
				eCopy := resolvedEnt
				eID = &eCopy
			}
		}

		if eID == nil || *eID <= 0 {
			hasHolding = true
			for _, e := range allEntities {
				entSet[e.id] = true
			}
			for _, b := range allBranches {
				brSet[b.id] = true
			}
			for _, o := range allOutlets {
				outSet[o.id] = true
			}
			continue
		}

		entSet[*eID] = true
		if bID == nil || *bID <= 0 {
			hasEntityLevel = true
			for _, b := range allBranches {
				if b.entityID == *eID {
					brSet[b.id] = true
				}
			}
			for _, o := range allOutlets {
				if o.entityID == *eID {
					outSet[o.id] = true
				}
			}
			continue
		}

		brSet[*bID] = true
		if oID == nil || *oID <= 0 {
			hasBranchLevel = true
			for _, o := range allOutlets {
				if o.branchID == *bID {
					outSet[o.id] = true
				}
			}
			continue
		}

		outSet[*oID] = true
	}

	for _, e := range allEntities {
		if entSet[e.id] {
			eff.AllowedEntityIDs = append(eff.AllowedEntityIDs, e.id)
		}
	}
	for _, b := range allBranches {
		if brSet[b.id] {
			eff.AllowedBranchIDs = append(eff.AllowedBranchIDs, b.id)
		}
	}
	for _, o := range allOutlets {
		if outSet[o.id] {
			eff.AllowedOutletIDs = append(eff.AllowedOutletIDs, o.id)
		}
	}

	switch {
	case hasHolding:
		eff.CeilingLevel = "HOLDING"
		eff.CanConsolidate = true
	case hasEntityLevel:
		eff.CeilingLevel = "ENTITY"
		eff.CanConsolidate = len(eff.AllowedEntityIDs) > 1
		if len(eff.AllowedEntityIDs) == 1 {
			v := eff.AllowedEntityIDs[0]
			eff.LockedEntityID = &v
		}
	case hasBranchLevel:
		eff.CeilingLevel = "BRANCH"
		if len(eff.AllowedEntityIDs) == 1 {
			v := eff.AllowedEntityIDs[0]
			eff.LockedEntityID = &v
		}
		if len(eff.AllowedBranchIDs) == 1 {
			v := eff.AllowedBranchIDs[0]
			eff.LockedBranchID = &v
		}
	default:
		eff.CeilingLevel = "OUTLET"
		if len(eff.AllowedEntityIDs) == 1 {
			v := eff.AllowedEntityIDs[0]
			eff.LockedEntityID = &v
		}
		if len(eff.AllowedBranchIDs) == 1 {
			v := eff.AllowedBranchIDs[0]
			eff.LockedBranchID = &v
		}
		if len(eff.AllowedOutletIDs) == 1 {
			v := eff.AllowedOutletIDs[0]
			eff.LockedOutletID = &v
		}
	}

	return eff, nil
}

// GetScopedOrgHierarchy mengembalikan daftar Tenant, Entity, Branch, dan Outlet
// yang telah disaring ketat berdasarkan EffectiveOrgScope user login.
func (r *AccountingRepository) GetScopedOrgHierarchy(
	ctx context.Context,
	claims *domain.AuthClaims,
) (*domain.ScopedOrgHierarchyResponse, error) {
	eff, err := r.ResolveUserOrgScope(ctx, claims)
	if err != nil {
		return nil, err
	}

	res := &domain.ScopedOrgHierarchyResponse{
		EffectiveScope: *eff,
		Tenants:        []domain.OrgTenantOption{},
		Entities:       []domain.OrgEntityOption{},
		Branches:       []domain.OrgBranchOption{},
		Outlets:        []domain.OrgOutletOption{},
	}

	tRows, err := r.pool.Query(ctx, `
SELECT tenant_id, COALESCE(tenant_code, ''), COALESCE(tenant_name, '')
FROM public.t_org_tenant
WHERE `+sqlActiveOrgExpr+`
  AND ($1::bigint IS NULL OR tenant_id = $1::bigint)
ORDER BY tenant_id ASC
`, eff.TenantID)
	if err == nil {
		for tRows.Next() {
			var t domain.OrgTenantOption
			if tRows.Scan(&t.TenantID, &t.TenantCode, &t.TenantName) == nil {
				res.Tenants = append(res.Tenants, t)
			}
		}
		tRows.Close()
	}

	if len(eff.AllowedEntityIDs) > 0 {
		eRows, err := r.pool.Query(ctx, `
SELECT entity_id, COALESCE(tenant_id, 1), COALESCE(entity_code, ''), COALESCE(entity_name, '')
FROM public.t_org_entity
WHERE entity_id = ANY($1::bigint[])
ORDER BY entity_id ASC
`, eff.AllowedEntityIDs)
		if err == nil {
			for eRows.Next() {
				var e domain.OrgEntityOption
				if eRows.Scan(&e.EntityID, &e.TenantID, &e.EntityCode, &e.EntityName) == nil {
					res.Entities = append(res.Entities, e)
				}
			}
			eRows.Close()
		}
	}

	if len(eff.AllowedBranchIDs) > 0 {
		bRows, err := r.pool.Query(ctx, `
SELECT branch_id, entity_id, COALESCE(branch_code, ''), COALESCE(branch_name, '')
FROM public.t_org_branch
WHERE branch_id = ANY($1::bigint[])
ORDER BY entity_id ASC, branch_name ASC
`, eff.AllowedBranchIDs)
		if err == nil {
			for bRows.Next() {
				var b domain.OrgBranchOption
				if bRows.Scan(&b.BranchID, &b.EntityID, &b.BranchCode, &b.BranchName) == nil {
					res.Branches = append(res.Branches, b)
				}
			}
			bRows.Close()
		}
	}

	if len(eff.AllowedOutletIDs) > 0 {
		oRows, err := r.pool.Query(ctx, `
SELECT o.outlet_id, o.branch_id, b.entity_id, COALESCE(o.outlet_code, ''), COALESCE(o.outlet_name, '')
FROM public.t_org_outlet o
INNER JOIN public.t_org_branch b ON b.branch_id = o.branch_id
WHERE o.outlet_id = ANY($1::bigint[])
ORDER BY b.entity_id ASC, o.branch_id ASC, o.outlet_name ASC
`, eff.AllowedOutletIDs)
		if err == nil {
			for oRows.Next() {
				var o domain.OrgOutletOption
				if oRows.Scan(&o.OutletID, &o.BranchID, &o.EntityID, &o.OutletCode, &o.OutletName) == nil {
					res.Outlets = append(res.Outlets, o)
				}
			}
			oRows.Close()
		}
	}

	return res, nil
}

// GetFinancialScopeDrilldown menghitung agregasi Laba Rugi (PSAK 201) dan Posisi Kas/Bank
// secara lazy-expand pada level HOLDING -> ENTITY -> BRANCH -> OUTLET dengan baris Unallocated
// agar total anak selalu 100% rekonsiliasi dengan induknya.
func (r *AccountingRepository) GetFinancialScopeDrilldown(
	ctx context.Context,
	claims *domain.AuthClaims,
	req domain.AccScopeDrilldownRequest,
) (*domain.AccScopeDrilldownResponse, error) {
	eff, err := r.ResolveUserOrgScope(ctx, claims)
	if err != nil {
		return nil, err
	}

	now := time.Now()
	startDate := strings.TrimSpace(req.StartDate)
	endDate := strings.TrimSpace(req.EndDate)
	asOfDate := strings.TrimSpace(req.AsOfDate)
	if _, err := time.Parse("2006-01-02", startDate); err != nil {
		startDate = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Format("2006-01-02")
	}
	if _, err := time.Parse("2006-01-02", endDate); err != nil {
		endDate = now.Format("2006-01-02")
	}
	if _, err := time.Parse("2006-01-02", asOfDate); err != nil {
		asOfDate = endDate
	}

	level := strings.ToUpper(strings.TrimSpace(req.Level))
	if level == "" {
		level = eff.CeilingLevel
	}

	rank := map[string]int{"HOLDING": 1, "ENTITY": 2, "BRANCH": 3, "OUTLET": 4}
	if rank[level] == 0 {
		return nil, fmt.Errorf("%w: level drill-down tidak valid (%s)", domain.ErrInvalidInput, level)
	}
	if rank[level] < rank[eff.CeilingLevel] {
		level = eff.CeilingLevel
	}

	entID := req.EntityID
	brID := req.BranchID
	outID := req.OutletID

	if eff.LockedEntityID != nil {
		if entID != nil && *entID > 0 && *entID != *eff.LockedEntityID {
			return nil, fmt.Errorf("%w: akses ditolak untuk entitas di luar scope Anda", domain.ErrForbidden)
		}
		entID = eff.LockedEntityID
	} else if entID != nil && *entID > 0 && !containsInt64(eff.AllowedEntityIDs, *entID) {
		return nil, fmt.Errorf("%w: akses ditolak untuk entity_id %d", domain.ErrForbidden, *entID)
	}

	if eff.LockedBranchID != nil {
		if brID != nil && *brID > 0 && *brID != *eff.LockedBranchID {
			return nil, fmt.Errorf("%w: akses ditolak untuk cabang di luar scope Anda", domain.ErrForbidden)
		}
		brID = eff.LockedBranchID
	} else if brID != nil && *brID > 0 && !containsInt64(eff.AllowedBranchIDs, *brID) {
		return nil, fmt.Errorf("%w: akses ditolak untuk branch_id %d", domain.ErrForbidden, *brID)
	}

	if eff.LockedOutletID != nil {
		if outID != nil && *outID > 0 && *outID != *eff.LockedOutletID {
			return nil, fmt.Errorf("%w: akses ditolak untuk toko di luar scope Anda", domain.ErrForbidden)
		}
		outID = eff.LockedOutletID
	} else if outID != nil && *outID > 0 && !containsInt64(eff.AllowedOutletIDs, *outID) {
		return nil, fmt.Errorf("%w: akses ditolak untuk outlet_id %d", domain.ErrForbidden, *outID)
	}

	resp := &domain.AccScopeDrilldownResponse{
		CurrentLevel:   level,
		StartDate:      startDate,
		EndDate:        endDate,
		AsOfDate:       asOfDate,
		EffectiveScope: *eff,
		Nodes:          []domain.AccScopeDrilldownNode{},
	}

	switch level {
	case "HOLDING":
		resp.ChildLevel = "ENTITY"
		resp.ScopeLabel = "Konsolidasi Holding (Semua Entitas)"
		resp.IsConsolidated = true
		resp.ConsolidationNote = "Konsolidasi gabungan seluruh Entitas (belum eliminasi transaksi intercompany)."
		if len(eff.AllowedEntityIDs) == 0 {
			return resp, nil
		}
		rows, err := r.pool.Query(ctx, `
WITH pl AS (
SELECT
j.entity_id,
COALESCE(SUM(CASE WHEN c.account_type = 'REVENUE' THEN l.credit - l.debit ELSE 0 END), 0)::float8 AS rev,
COALESCE(SUM(CASE WHEN c.account_type = 'COGS' THEN l.debit - l.credit ELSE 0 END), 0)::float8 AS cogs,
COALESCE(SUM(CASE WHEN c.account_type = 'EXPENSE' THEN l.debit - l.credit ELSE 0 END), 0)::float8 AS exp,
COALESCE(SUM(CASE WHEN c.account_type IN ('OTHER_INCOME','OTHER_EXPENSE') THEN l.credit - l.debit ELSE 0 END), 0)::float8 AS oth
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = ANY($1::bigint[])
  AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_type <> 'CLOSING'
  AND COALESCE(j.source_module, '') <> 'PERIOD_REOPEN'
  AND j.journal_date BETWEEN $2::date AND $3::date
GROUP BY j.entity_id
),
cash AS (
SELECT
j.entity_id,
COALESCE(SUM(l.debit - l.credit), 0)::float8 AS cash_bal
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = ANY($1::bigint[])
  AND j.status IN ('POSTED', 'REVERSED')
  AND c.is_cash_bank = TRUE
  AND j.journal_date <= $4::date
GROUP BY j.entity_id
)
SELECT
e.entity_id, COALESCE(e.entity_code, ''), COALESCE(e.entity_name, ''),
EXISTS(SELECT 1 FROM public.t_org_branch b WHERE b.entity_id = e.entity_id AND b.branch_id = ANY($5::bigint[])) AS has_children,
COALESCE(pl.rev, 0)::float8, COALESCE(pl.cogs, 0)::float8,
COALESCE(pl.exp, 0)::float8, COALESCE(pl.oth, 0)::float8,
COALESCE(cash.cash_bal, 0)::float8
FROM public.t_org_entity e
LEFT JOIN pl ON pl.entity_id = e.entity_id
LEFT JOIN cash ON cash.entity_id = e.entity_id
WHERE e.entity_id = ANY($1::bigint[])
ORDER BY e.entity_id ASC
`, eff.AllowedEntityIDs, startDate, endDate, asOfDate, eff.AllowedBranchIDs)
		if err != nil {
			return nil, fmt.Errorf("drilldown holding: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var n domain.AccScopeDrilldownNode
			n.NodeLevel = "ENTITY"
			if err := rows.Scan(&n.NodeID, &n.NodeCode, &n.NodeName, &n.HasChildren, &n.Revenue, &n.COGS, &n.Expense, &n.OtherNet, &n.CashBalance); err != nil {
				return nil, err
			}
			eCopy := n.NodeID
			n.EntityID = &eCopy
			finalizeDrilldownNode(&n, &resp.Summary)
			resp.Nodes = append(resp.Nodes, n)
		}
		return resp, rows.Err()

	case "ENTITY":
		if entID == nil || *entID <= 0 {
			if len(eff.AllowedEntityIDs) == 0 {
				return resp, nil
			}
			v := eff.AllowedEntityIDs[0]
			entID = &v
		}
		var entName string
		_ = r.pool.QueryRow(ctx, `SELECT COALESCE(entity_code || ' — ' || entity_name, '') FROM public.t_org_entity WHERE entity_id = $1`, *entID).Scan(&entName)
		resp.ChildLevel = "BRANCH"
		resp.ScopeLabel = entName

		rows, err := r.pool.Query(ctx, `
WITH pl AS (
SELECT
COALESCE(l.branch_id, j.branch_id, 0) AS grp_branch_id,
COALESCE(SUM(CASE WHEN c.account_type = 'REVENUE' THEN l.credit - l.debit ELSE 0 END), 0)::float8 AS rev,
COALESCE(SUM(CASE WHEN c.account_type = 'COGS' THEN l.debit - l.credit ELSE 0 END), 0)::float8 AS cogs,
COALESCE(SUM(CASE WHEN c.account_type = 'EXPENSE' THEN l.debit - l.credit ELSE 0 END), 0)::float8 AS exp,
COALESCE(SUM(CASE WHEN c.account_type IN ('OTHER_INCOME','OTHER_EXPENSE') THEN l.credit - l.debit ELSE 0 END), 0)::float8 AS oth
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_type <> 'CLOSING'
  AND COALESCE(j.source_module, '') <> 'PERIOD_REOPEN'
  AND j.journal_date BETWEEN $2::date AND $3::date
GROUP BY 1
),
cash AS (
SELECT
COALESCE(l.branch_id, j.branch_id, 0) AS grp_branch_id,
COALESCE(SUM(l.debit - l.credit), 0)::float8 AS cash_bal
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND c.is_cash_bank = TRUE
  AND j.journal_date <= $4::date
GROUP BY 1
),
known_br AS (
SELECT
b.branch_id AS grp_id,
COALESCE(b.branch_code, '') AS code,
COALESCE(b.branch_name, '') AS name,
FALSE AS is_unalloc,
EXISTS(SELECT 1 FROM public.t_org_outlet o WHERE o.branch_id = b.branch_id AND o.outlet_id = ANY($6::bigint[])) AS has_children,
COALESCE(pl.rev, 0)::float8 AS rev,
COALESCE(pl.cogs, 0)::float8 AS cogs,
COALESCE(pl.exp, 0)::float8 AS exp,
COALESCE(pl.oth, 0)::float8 AS oth,
COALESCE(cash.cash_bal, 0)::float8 AS cash_bal
FROM public.t_org_branch b
LEFT JOIN pl ON pl.grp_branch_id = b.branch_id
LEFT JOIN cash ON cash.grp_branch_id = b.branch_id
WHERE b.entity_id = $1 AND b.branch_id = ANY($5::bigint[])
),
unalloc AS (
SELECT
0::bigint AS grp_id,
'HQ'::varchar AS code,
'Kantor Pusat / Belum Dialokasikan ke Cabang'::varchar AS name,
TRUE AS is_unalloc,
FALSE AS has_children,
COALESCE(pl.rev, 0)::float8 AS rev,
COALESCE(pl.cogs, 0)::float8 AS cogs,
COALESCE(pl.exp, 0)::float8 AS exp,
COALESCE(pl.oth, 0)::float8 AS oth,
COALESCE(cash.cash_bal, 0)::float8 AS cash_bal
FROM (SELECT 0::bigint AS id) dummy
LEFT JOIN pl ON pl.grp_branch_id = 0
LEFT JOIN cash ON cash.grp_branch_id = 0
WHERE COALESCE(pl.rev, 0) <> 0 OR COALESCE(pl.cogs, 0) <> 0
   OR COALESCE(pl.exp, 0) <> 0 OR COALESCE(pl.oth, 0) <> 0
   OR COALESCE(cash.cash_bal, 0) <> 0
)
SELECT grp_id, code, name, is_unalloc, has_children, rev, cogs, exp, oth, cash_bal
FROM (
SELECT * FROM known_br
UNION ALL
SELECT * FROM unalloc
) combined
ORDER BY is_unalloc ASC, name ASC
`, *entID, startDate, endDate, asOfDate, eff.AllowedBranchIDs, eff.AllowedOutletIDs)
		if err != nil {
			return nil, fmt.Errorf("drilldown entity: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var n domain.AccScopeDrilldownNode
			n.NodeLevel = "BRANCH"
			if err := rows.Scan(&n.NodeID, &n.NodeCode, &n.NodeName, &n.IsUnallocated, &n.HasChildren, &n.Revenue, &n.COGS, &n.Expense, &n.OtherNet, &n.CashBalance); err != nil {
				return nil, err
			}
			eCopy := *entID
			n.EntityID = &eCopy
			if !n.IsUnallocated && n.NodeID > 0 {
				bCopy := n.NodeID
				n.BranchID = &bCopy
			}
			finalizeDrilldownNode(&n, &resp.Summary)
			resp.Nodes = append(resp.Nodes, n)
		}
		return resp, rows.Err()

	case "BRANCH":
		if brID == nil || *brID <= 0 {
			if len(eff.AllowedBranchIDs) == 0 {
				return resp, nil
			}
			v := eff.AllowedBranchIDs[0]
			brID = &v
		}
		var brName string
		var brEntityID int64
		_ = r.pool.QueryRow(ctx, `SELECT entity_id, COALESCE(branch_code || ' — ' || branch_name, '') FROM public.t_org_branch WHERE branch_id = $1`, *brID).Scan(&brEntityID, &brName)
		resp.ChildLevel = "OUTLET"
		resp.ScopeLabel = brName

		rows, err := r.pool.Query(ctx, `
WITH pl AS (
SELECT
COALESCE(l.outlet_id, j.outlet_id, 0) AS grp_outlet_id,
COALESCE(SUM(CASE WHEN c.account_type = 'REVENUE' THEN l.credit - l.debit ELSE 0 END), 0)::float8 AS rev,
COALESCE(SUM(CASE WHEN c.account_type = 'COGS' THEN l.debit - l.credit ELSE 0 END), 0)::float8 AS cogs,
COALESCE(SUM(CASE WHEN c.account_type = 'EXPENSE' THEN l.debit - l.credit ELSE 0 END), 0)::float8 AS exp,
COALESCE(SUM(CASE WHEN c.account_type IN ('OTHER_INCOME','OTHER_EXPENSE') THEN l.credit - l.debit ELSE 0 END), 0)::float8 AS oth
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE COALESCE(l.branch_id, j.branch_id) = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_type <> 'CLOSING'
  AND COALESCE(j.source_module, '') <> 'PERIOD_REOPEN'
  AND j.journal_date BETWEEN $2::date AND $3::date
GROUP BY 1
),
cash AS (
SELECT
COALESCE(l.outlet_id, j.outlet_id, 0) AS grp_outlet_id,
COALESCE(SUM(l.debit - l.credit), 0)::float8 AS cash_bal
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE COALESCE(l.branch_id, j.branch_id) = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND c.is_cash_bank = TRUE
  AND j.journal_date <= $4::date
GROUP BY 1
),
known_out AS (
SELECT
o.outlet_id AS grp_id,
COALESCE(o.outlet_code, '') AS code,
COALESCE(o.outlet_name, '') AS name,
FALSE AS is_unalloc,
COALESCE(pl.rev, 0)::float8 AS rev,
COALESCE(pl.cogs, 0)::float8 AS cogs,
COALESCE(pl.exp, 0)::float8 AS exp,
COALESCE(pl.oth, 0)::float8 AS oth,
COALESCE(cash.cash_bal, 0)::float8 AS cash_bal
FROM public.t_org_outlet o
LEFT JOIN pl ON pl.grp_outlet_id = o.outlet_id
LEFT JOIN cash ON cash.grp_outlet_id = o.outlet_id
WHERE o.branch_id = $1 AND o.outlet_id = ANY($5::bigint[])
),
unalloc AS (
SELECT
0::bigint AS grp_id,
'BR-HQ'::varchar AS code,
'Kantor Cabang / Non-Toko'::varchar AS name,
TRUE AS is_unalloc,
COALESCE(pl.rev, 0)::float8 AS rev,
COALESCE(pl.cogs, 0)::float8 AS cogs,
COALESCE(pl.exp, 0)::float8 AS exp,
COALESCE(pl.oth, 0)::float8 AS oth,
COALESCE(cash.cash_bal, 0)::float8 AS cash_bal
FROM (SELECT 0::bigint AS id) dummy
LEFT JOIN pl ON pl.grp_outlet_id = 0
LEFT JOIN cash ON cash.grp_outlet_id = 0
WHERE COALESCE(pl.rev, 0) <> 0 OR COALESCE(pl.cogs, 0) <> 0
   OR COALESCE(pl.exp, 0) <> 0 OR COALESCE(pl.oth, 0) <> 0
   OR COALESCE(cash.cash_bal, 0) <> 0
)
SELECT grp_id, code, name, is_unalloc, rev, cogs, exp, oth, cash_bal
FROM (
SELECT * FROM known_out
UNION ALL
SELECT * FROM unalloc
) combined
ORDER BY is_unalloc ASC, name ASC
`, *brID, startDate, endDate, asOfDate, eff.AllowedOutletIDs)
		if err != nil {
			return nil, fmt.Errorf("drilldown branch: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var n domain.AccScopeDrilldownNode
			n.NodeLevel = "OUTLET"
			if err := rows.Scan(&n.NodeID, &n.NodeCode, &n.NodeName, &n.IsUnallocated, &n.Revenue, &n.COGS, &n.Expense, &n.OtherNet, &n.CashBalance); err != nil {
				return nil, err
			}
			if brEntityID > 0 {
				eCopy := brEntityID
				n.EntityID = &eCopy
			}
			bCopy := *brID
			n.BranchID = &bCopy
			if !n.IsUnallocated && n.NodeID > 0 {
				oCopy := n.NodeID
				n.OutletID = &oCopy
			}
			finalizeDrilldownNode(&n, &resp.Summary)
			resp.Nodes = append(resp.Nodes, n)
		}
		return resp, rows.Err()

	default: // OUTLET
		if outID == nil || *outID <= 0 {
			if len(eff.AllowedOutletIDs) == 0 {
				return resp, nil
			}
			v := eff.AllowedOutletIDs[0]
			outID = &v
		}
		resp.ChildLevel = "NONE"
		var n domain.AccScopeDrilldownNode
		n.NodeLevel = "OUTLET"
		var outBrID, outEntID int64
		err := r.pool.QueryRow(ctx, `
SELECT
o.outlet_id, COALESCE(o.outlet_code, ''), COALESCE(o.outlet_name, ''),
o.branch_id, b.entity_id,
COALESCE((
SELECT SUM(CASE WHEN c.account_type = 'REVENUE' THEN l.credit - l.debit ELSE 0 END)
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE COALESCE(l.outlet_id, j.outlet_id) = o.outlet_id
  AND j.status IN ('POSTED', 'REVERSED') AND j.journal_type <> 'CLOSING'
  AND COALESCE(j.source_module, '') <> 'PERIOD_REOPEN'
  AND j.journal_date BETWEEN $2::date AND $3::date
), 0)::float8,
COALESCE((
SELECT SUM(CASE WHEN c.account_type = 'COGS' THEN l.debit - l.credit ELSE 0 END)
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE COALESCE(l.outlet_id, j.outlet_id) = o.outlet_id
  AND j.status IN ('POSTED', 'REVERSED') AND j.journal_type <> 'CLOSING'
  AND COALESCE(j.source_module, '') <> 'PERIOD_REOPEN'
  AND j.journal_date BETWEEN $2::date AND $3::date
), 0)::float8,
COALESCE((
SELECT SUM(CASE WHEN c.account_type = 'EXPENSE' THEN l.debit - l.credit ELSE 0 END)
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE COALESCE(l.outlet_id, j.outlet_id) = o.outlet_id
  AND j.status IN ('POSTED', 'REVERSED') AND j.journal_type <> 'CLOSING'
  AND COALESCE(j.source_module, '') <> 'PERIOD_REOPEN'
  AND j.journal_date BETWEEN $2::date AND $3::date
), 0)::float8,
COALESCE((
SELECT SUM(CASE WHEN c.account_type IN ('OTHER_INCOME','OTHER_EXPENSE') THEN l.credit - l.debit ELSE 0 END)
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE COALESCE(l.outlet_id, j.outlet_id) = o.outlet_id
  AND j.status IN ('POSTED', 'REVERSED') AND j.journal_type <> 'CLOSING'
  AND COALESCE(j.source_module, '') <> 'PERIOD_REOPEN'
  AND j.journal_date BETWEEN $2::date AND $3::date
), 0)::float8,
COALESCE((
SELECT SUM(l.debit - l.credit)
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE COALESCE(l.outlet_id, j.outlet_id) = o.outlet_id
  AND j.status IN ('POSTED', 'REVERSED') AND c.is_cash_bank = TRUE
  AND j.journal_date <= $4::date
), 0)::float8
FROM public.t_org_outlet o
INNER JOIN public.t_org_branch b ON b.branch_id = o.branch_id
WHERE o.outlet_id = $1
`, *outID, startDate, endDate, asOfDate).Scan(
			&n.NodeID, &n.NodeCode, &n.NodeName, &outBrID, &outEntID,
			&n.Revenue, &n.COGS, &n.Expense, &n.OtherNet, &n.CashBalance,
		)
		if err != nil {
			return nil, fmt.Errorf("drilldown outlet: %w", err)
		}
		n.EntityID = &outEntID
		n.BranchID = &outBrID
		oCopy := n.NodeID
		n.OutletID = &oCopy
		resp.ScopeLabel = n.NodeCode + " — " + n.NodeName
		finalizeDrilldownNode(&n, &resp.Summary)
		resp.Nodes = append(resp.Nodes, n)
		return resp, nil
	}
}

func finalizeDrilldownNode(n *domain.AccScopeDrilldownNode, sum *domain.AccScopeDrilldownSummary) {
	n.Revenue = accRound2(n.Revenue)
	n.COGS = accRound2(n.COGS)
	n.GrossProfit = accRound2(n.Revenue - n.COGS)
	n.Expense = accRound2(n.Expense)
	n.OtherNet = accRound2(n.OtherNet)
	n.NetProfit = accRound2(n.GrossProfit - n.Expense + n.OtherNet)
	n.CashBalance = accRound2(n.CashBalance)

	sum.Revenue = accRound2(sum.Revenue + n.Revenue)
	sum.COGS = accRound2(sum.COGS + n.COGS)
	sum.GrossProfit = accRound2(sum.GrossProfit + n.GrossProfit)
	sum.Expense = accRound2(sum.Expense + n.Expense)
	sum.OtherNet = accRound2(sum.OtherNet + n.OtherNet)
	sum.NetProfit = accRound2(sum.NetProfit + n.NetProfit)
	sum.CashBalance = accRound2(sum.CashBalance + n.CashBalance)
}
