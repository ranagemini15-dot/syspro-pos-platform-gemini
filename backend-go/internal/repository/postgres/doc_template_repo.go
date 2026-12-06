package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"

	"syspro-pos/backend/internal/domain"
)

var validDocTypePattern = regexp.MustCompile(`^[A-Z0-9_]{3,64}$`)

func normalizeDocType(raw string) (string, error) {
	clean := strings.ToUpper(strings.TrimSpace(raw))
	if !validDocTypePattern.MatchString(clean) {
		return "", fmt.Errorf("%w: doc_type harus 3-64 karakter huruf besar/angka/underscore", domain.ErrInvalidInput)
	}
	return clean, nil
}

func (r *BackofficeRepository) resolveDocumentTemplateTenantID(ctx context.Context) int64 {
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf > 0 {
		return *tf
	}
	if tw := domain.EffectiveTenantWriteID(ctx); tw != nil && *tw > 0 {
		return *tw
	}
	var fallbackID int64
	if err := r.pool.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_tenant ORDER BY tenant_id ASC LIMIT 1`).Scan(&fallbackID); err == nil && fallbackID > 0 {
		return fallbackID
	}
	return 1
}

// ListDocumentTemplates returns all saved custom print templates for the caller's tenant.
func (r *BackofficeRepository) ListDocumentTemplates(ctx context.Context) ([]domain.DocumentTemplateItem, error) {
	tenantID := r.resolveDocumentTemplateTenantID(ctx)
	rows, err := r.pool.Query(ctx, `
		SELECT
			template_id,
			tenant_id,
			doc_type,
			COALESCE(template_name, doc_type),
			COALESCE(config_json, '{}'::jsonb),
			is_active,
			COALESCE(updated_by, created_by, ''),
			COALESCE(updated_at, created_at, NOW())
		FROM public.t_doc_print_template
		WHERE tenant_id = $1 AND is_active = TRUE
		ORDER BY doc_type ASC
	`, tenantID)
	if err != nil {
		return nil, fmt.Errorf("list t_doc_print_template: %w", err)
	}
	defer rows.Close()

	items := make([]domain.DocumentTemplateItem, 0)
	for rows.Next() {
		var it domain.DocumentTemplateItem
		var rawCfg []byte
		if err := rows.Scan(
			&it.TemplateID,
			&it.TenantID,
			&it.DocType,
			&it.TemplateName,
			&rawCfg,
			&it.IsActive,
			&it.UpdatedBy,
			&it.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan t_doc_print_template: %w", err)
		}
		if len(rawCfg) == 0 {
			rawCfg = []byte("{}")
		}
		it.ConfigJSON = json.RawMessage(rawCfg)
		items = append(items, it)
	}
	return items, rows.Err()
}

// UpsertDocumentTemplate creates or updates a custom print template for the caller's tenant.
func (r *BackofficeRepository) UpsertDocumentTemplate(
	ctx context.Context,
	in domain.DocumentTemplateUpsertInput,
	actor string,
) (*domain.DocumentTemplateItem, error) {
	docType, err := normalizeDocType(in.DocType)
	if err != nil {
		return nil, err
	}
	name := strings.TrimSpace(in.TemplateName)
	if name == "" {
		name = docType
	}
	cfgBytes := []byte(strings.TrimSpace(string(in.ConfigJSON)))
	if len(cfgBytes) == 0 {
		cfgBytes = []byte("{}")
	}
	if !json.Valid(cfgBytes) {
		return nil, fmt.Errorf("%w: config_json harus berupa objek JSON yang valid", domain.ErrInvalidInput)
	}

	tenantID := r.resolveDocumentTemplateTenantID(ctx)
	cleanActor := truncateString(actor, 50)

	var out domain.DocumentTemplateItem
	var rawCfg []byte
	err = r.pool.QueryRow(ctx, `
		INSERT INTO public.t_doc_print_template (
			tenant_id, doc_type, template_name, config_json, is_active, created_by, created_at, updated_by, updated_at
		)
		VALUES ($1, $2, $3, $4::jsonb, TRUE, $5, NOW(), $5, NOW())
		ON CONFLICT (tenant_id, doc_type) DO UPDATE
		SET template_name = EXCLUDED.template_name,
		    config_json   = EXCLUDED.config_json,
		    is_active     = TRUE,
		    updated_by    = EXCLUDED.updated_by,
		    updated_at    = NOW()
		RETURNING
			template_id,
			tenant_id,
			doc_type,
			template_name,
			config_json,
			is_active,
			COALESCE(updated_by, ''),
			updated_at
	`, tenantID, docType, truncateString(name, 150), string(cfgBytes), cleanActor).Scan(
		&out.TemplateID,
		&out.TenantID,
		&out.DocType,
		&out.TemplateName,
		&rawCfg,
		&out.IsActive,
		&out.UpdatedBy,
		&out.UpdatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("upsert t_doc_print_template: %w", err)
	}
	out.ConfigJSON = json.RawMessage(rawCfg)
	return &out, nil
}

// ResetDocumentTemplate deletes the tenant's custom override for docType so it cleanly reverts to factory defaults.
func (r *BackofficeRepository) ResetDocumentTemplate(ctx context.Context, rawDocType string) error {
	docType, err := normalizeDocType(rawDocType)
	if err != nil {
		return err
	}
	tenantID := r.resolveDocumentTemplateTenantID(ctx)
	if _, err := r.pool.Exec(ctx, `
		DELETE FROM public.t_doc_print_template
		WHERE tenant_id = $1 AND doc_type = $2
	`, tenantID, docType); err != nil {
		return fmt.Errorf("reset t_doc_print_template: %w", err)
	}
	return nil
}
