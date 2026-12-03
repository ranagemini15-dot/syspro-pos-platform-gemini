package domain

import "context"

type tenantContextKey struct{}

// TenantContext carries the authenticated request's tenant boundary across service and repository layers.
type TenantContext struct {
	TenantID    int64
	IsDeveloper bool
	ClientCode  string
}

// WithTenantContext attaches multi-tenant isolation metadata to ctx.
func WithTenantContext(ctx context.Context, tc TenantContext) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, tenantContextKey{}, tc)
}

// TenantContextFrom retrieves tenant isolation metadata from ctx, if present.
func TenantContextFrom(ctx context.Context) (TenantContext, bool) {
	if ctx == nil {
		return TenantContext{}, false
	}
	tc, ok := ctx.Value(tenantContextKey{}).(TenantContext)
	return tc, ok
}

// EffectiveTenantFilter returns a non-nil tenant_id pointer when queries MUST be isolated
// to a specific tenant (non-developer authenticated user or API Key client with tenant_id > 0).
// Super Developer (role_id = 99) returns nil so cross-tenant operations remain permitted.
func EffectiveTenantFilter(ctx context.Context) *int64 {
	tc, ok := TenantContextFrom(ctx)
	if !ok || tc.IsDeveloper || tc.TenantID <= 0 {
		return nil
	}
	id := tc.TenantID
	return &id
}

// EffectiveTenantWriteID returns the tenant_id to stamp on newly inserted rows when available.
func EffectiveTenantWriteID(ctx context.Context) *int64 {
	tc, ok := TenantContextFrom(ctx)
	if !ok || tc.TenantID <= 0 {
		return nil
	}
	id := tc.TenantID
	return &id
}
