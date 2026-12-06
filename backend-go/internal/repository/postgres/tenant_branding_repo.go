package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func normalizeThemeMode(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "light", "dark", "system":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return "dark"
	}
}

func normalizeThemePreset(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "syaamil", "indigo", "ocean", "amber", "rose", "slate", "emerald":
		v := strings.ToLower(strings.TrimSpace(raw))
		if v == "emerald" {
			return "syaamil"
		}
		return v
	default:
		return "syaamil"
	}
}

func fallbackBranding() *domain.TenantBranding {
	return &domain.TenantBranding{
		TenantID:           1,
		TenantCode:         "SYAAMIL",
		TenantName:         "Syaamil Group",
		BrandName:          "Syaamil Group",
		AppTitle:           "Syaamil Group",
		AppSubtitle:        "SYSPro Point of Sales",
		LogoURL:            "/syaamil-group-logo.svg",
		DefaultThemeMode:   "dark",
		DefaultThemePreset: "syaamil",
	}
}

// GetTenantBranding resolves branding & default theme for a specific tenant_id, tenant_code,
// or the primary active tenant when neither is supplied (used by LoginPage & App shell).
func (r *BackofficeRepository) GetTenantBranding(ctx context.Context, tenantID int64, tenantCode string) (*domain.TenantBranding, error) {
	code := strings.TrimSpace(tenantCode)
	var b domain.TenantBranding
	var err error

	const selectCols = `
		SELECT
			tenant_id,
			COALESCE(tenant_code, ''),
			COALESCE(tenant_name, ''),
			COALESCE(NULLIF(BTRIM(brand_name), ''), COALESCE(tenant_name, 'Syaamil Group')),
			COALESCE(legal_name, ''),
			COALESCE(alamat, ''),
			COALESCE(kota, ''),
			COALESCE(provinsi, ''),
			COALESCE(kode_pos, ''),
			COALESCE(phone, ''),
			COALESCE(email, ''),
			COALESCE(website, ''),
			COALESCE(npwp, ''),
			COALESCE(NULLIF(BTRIM(app_title), ''), COALESCE(NULLIF(BTRIM(brand_name), ''), COALESCE(tenant_name, 'Syaamil Group'))),
			COALESCE(NULLIF(BTRIM(app_subtitle), ''), 'SYSPro Point of Sales'),
			COALESCE(NULLIF(BTRIM(logo_url), ''), '/syaamil-group-logo.svg'),
			COALESCE(NULLIF(BTRIM(default_theme_mode), ''), 'dark'),
			COALESCE(NULLIF(BTRIM(default_theme_preset), ''), 'syaamil'),
			COALESCE(primary_color, '')
		FROM public.t_org_tenant
	`

	switch {
	case tenantID > 0:
		err = r.pool.QueryRow(ctx, selectCols+` WHERE tenant_id = $1 LIMIT 1`, tenantID).Scan(
			&b.TenantID, &b.TenantCode, &b.TenantName, &b.BrandName, &b.LegalName,
			&b.Alamat, &b.Kota, &b.Provinsi, &b.KodePos, &b.Phone, &b.Email, &b.Website, &b.NPWP,
			&b.AppTitle, &b.AppSubtitle, &b.LogoURL,
			&b.DefaultThemeMode, &b.DefaultThemePreset, &b.PrimaryColor,
		)
	case code != "":
		err = r.pool.QueryRow(ctx, selectCols+` WHERE LOWER(tenant_code) = LOWER($1) LIMIT 1`, code).Scan(
			&b.TenantID, &b.TenantCode, &b.TenantName, &b.BrandName, &b.LegalName,
			&b.Alamat, &b.Kota, &b.Provinsi, &b.KodePos, &b.Phone, &b.Email, &b.Website, &b.NPWP,
			&b.AppTitle, &b.AppSubtitle, &b.LogoURL,
			&b.DefaultThemeMode, &b.DefaultThemePreset, &b.PrimaryColor,
		)
	default:
		err = r.pool.QueryRow(ctx, selectCols+` WHERE `+sqlBoolExpr("is_active")+` ORDER BY tenant_id ASC LIMIT 1`).Scan(
			&b.TenantID, &b.TenantCode, &b.TenantName, &b.BrandName, &b.LegalName,
			&b.Alamat, &b.Kota, &b.Provinsi, &b.KodePos, &b.Phone, &b.Email, &b.Website, &b.NPWP,
			&b.AppTitle, &b.AppSubtitle, &b.LogoURL,
			&b.DefaultThemeMode, &b.DefaultThemePreset, &b.PrimaryColor,
		)
	}

	if err == pgx.ErrNoRows {
		return fallbackBranding(), nil
	}
	if err != nil {
		return nil, fmt.Errorf("get tenant branding: %w", err)
	}
	b.DefaultThemeMode = normalizeThemeMode(b.DefaultThemeMode)
	b.DefaultThemePreset = normalizeThemePreset(b.DefaultThemePreset)
	return &b, nil
}

// UpdateTenantBranding updates branding & default theme columns for a single tenant.
func (r *BackofficeRepository) UpdateTenantBranding(ctx context.Context, tenantID int64, in domain.TenantBrandingUpdateInput, actor string) (*domain.TenantBranding, error) {
	if tenantID <= 0 {
		return nil, fmt.Errorf("%w: tenant_id tidak valid", domain.ErrInvalidInput)
	}
	mode := normalizeThemeMode(in.DefaultThemeMode)
	preset := normalizeThemePreset(in.DefaultThemePreset)

	tz := strings.TrimSpace(in.DefaultTimezone)
	if tz == "" {
		tz = "Asia/Jakarta"
	}

	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_org_tenant
		SET
			brand_name           = COALESCE(NULLIF($2, ''), brand_name),
			legal_name           = COALESCE(NULLIF($3, ''), legal_name),
			alamat               = NULLIF($4, ''),
			kota                 = NULLIF($5, ''),
			provinsi             = NULLIF($6, ''),
			kode_pos             = NULLIF($7, ''),
			phone                = NULLIF($8, ''),
			email                = NULLIF($9, ''),
			website              = NULLIF($10, ''),
			npwp                 = NULLIF($11, ''),
			default_timezone     = $12,
			app_title            = NULLIF($13, ''),
			app_subtitle         = NULLIF($14, ''),
			logo_url             = NULLIF($15, ''),
			default_theme_mode   = $16,
			default_theme_preset = $17,
			primary_color        = NULLIF($18, ''),
			updated_by           = $19,
			updated_at           = NOW()
		WHERE tenant_id = $1
	`,
		tenantID,
		strings.TrimSpace(in.BrandName),
		strings.TrimSpace(in.LegalName),
		strings.TrimSpace(in.Alamat),
		strings.TrimSpace(in.Kota),
		strings.TrimSpace(in.Provinsi),
		strings.TrimSpace(in.KodePos),
		strings.TrimSpace(in.Phone),
		strings.TrimSpace(in.Email),
		strings.TrimSpace(in.Website),
		strings.TrimSpace(in.NPWP),
		tz,
		strings.TrimSpace(in.AppTitle),
		strings.TrimSpace(in.AppSubtitle),
		strings.TrimSpace(in.LogoURL),
		mode,
		preset,
		strings.TrimSpace(in.PrimaryColor),
		truncateString(actor, 50),
	)
	if err != nil {
		return nil, fmt.Errorf("update tenant branding: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: tenant tidak ditemukan", domain.ErrNotFound)
	}
	return r.GetTenantBranding(ctx, tenantID, "")
}

// UpdateTenantLogoURL persists a newly uploaded logo path to public.t_org_tenant.
func (r *BackofficeRepository) UpdateTenantLogoURL(ctx context.Context, tenantID int64, logoURL, actor string) (*domain.TenantBranding, error) {
	if tenantID <= 0 {
		return nil, fmt.Errorf("%w: tenant_id tidak valid", domain.ErrInvalidInput)
	}
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_org_tenant
		SET logo_url = NULLIF($2, ''), updated_by = $3, updated_at = NOW()
		WHERE tenant_id = $1
	`, tenantID, strings.TrimSpace(logoURL), truncateString(actor, 50))
	if err != nil {
		return nil, fmt.Errorf("update tenant logo: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: tenant tidak ditemukan", domain.ErrNotFound)
	}
	return r.GetTenantBranding(ctx, tenantID, "")
}

// UpdateEntityLogoURL persists a newly uploaded PT/Entity logo path to public.t_org_entity.
func (r *BackofficeRepository) UpdateEntityLogoURL(ctx context.Context, entityID int64, logoURL, actor string) (string, error) {
	if entityID <= 0 {
		return "", fmt.Errorf("%w: entity_id tidak valid", domain.ErrInvalidInput)
	}
	var existingTenant int64
	if err := r.pool.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_entity WHERE entity_id = $1`, entityID).Scan(&existingTenant); err != nil {
		return "", fmt.Errorf("%w: entitas tidak ditemukan", domain.ErrNotFound)
	}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && existingTenant != *tf {
		return "", domain.ErrForbidden
	}
	cleanURL := strings.TrimSpace(logoURL)
	if _, err := r.pool.Exec(ctx, `
		UPDATE public.t_org_entity
		SET logo_url = NULLIF($2, ''), updated_by = $3, updated_at = NOW()
		WHERE entity_id = $1
	`, entityID, cleanURL, truncateString(actor, 50)); err != nil {
		return "", fmt.Errorf("update entity logo: %w", err)
	}
	return cleanURL, nil
}

// UpdateOutletLogoURL persists a newly uploaded Store/Outlet logo path to public.t_org_outlet.
func (r *BackofficeRepository) UpdateOutletLogoURL(ctx context.Context, outletID int64, logoURL, actor string) (string, error) {
	if outletID <= 0 {
		return "", fmt.Errorf("%w: outlet_id tidak valid", domain.ErrInvalidInput)
	}
	var existingTenant int64
	if err := r.pool.QueryRow(ctx, `SELECT COALESCE(tenant_id, 0) FROM public.t_org_outlet WHERE outlet_id = $1`, outletID).Scan(&existingTenant); err != nil {
		return "", fmt.Errorf("%w: outlet tidak ditemukan", domain.ErrNotFound)
	}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && existingTenant > 0 && existingTenant != *tf {
		return "", domain.ErrForbidden
	}
	cleanURL := strings.TrimSpace(logoURL)
	if _, err := r.pool.Exec(ctx, `
		UPDATE public.t_org_outlet
		SET logo_url = NULLIF($2, ''), updated_at = NOW()
		WHERE outlet_id = $1
	`, outletID, cleanURL); err != nil {
		return "", fmt.Errorf("update outlet logo: %w", err)
	}
	return cleanURL, nil
}
