package postgres

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

type orgQueryRower interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// orgHierarchySnapshot carries the 4-level organizational lineage stamped on operational records.
type orgHierarchySnapshot struct {
	TenantID *int64
	EntityID *int64
	BranchID *int64
	OutletID *int64
}

// resolveOrgSnapshotByCode resolves (tenant_id, entity_id, branch_id, outlet_id) from SSOT t_org_outlet
// matching outlet_code (kode_cabang / kode_pameran), falling back to JWT tenant_id when unmatched.
func resolveOrgSnapshotByCode(ctx context.Context, q orgQueryRower, outletCode string) orgHierarchySnapshot {
	snap := orgHierarchySnapshot{}
	if tw := domain.EffectiveTenantWriteID(ctx); tw != nil && *tw > 0 {
		v := *tw
		snap.TenantID = &v
	}

	if code := strings.TrimSpace(outletCode); code != "" && q != nil {
		var oTenant, oEntity, oBranch, oOutlet int64
		if err := q.QueryRow(ctx, `
			SELECT COALESCE(o.tenant_id, 0), COALESCE(o.entity_id, b.entity_id, 0), COALESCE(o.branch_id, 0), o.outlet_id
			FROM public.t_org_outlet o
			LEFT JOIN public.t_org_branch b ON b.branch_id = o.branch_id
			WHERE LOWER(BTRIM(o.outlet_code)) = LOWER(BTRIM($1))
			LIMIT 1
		`, code).Scan(&oTenant, &oEntity, &oBranch, &oOutlet); err == nil {
			if oTenant > 0 {
				snap.TenantID = &oTenant
			}
			if oEntity > 0 {
				snap.EntityID = &oEntity
			}
			if oBranch > 0 {
				snap.BranchID = &oBranch
			}
			if oOutlet > 0 {
				snap.OutletID = &oOutlet
			}
		}
	}

	if snap.TenantID == nil {
		v := int64(1)
		snap.TenantID = &v
	}
	return snap
}
