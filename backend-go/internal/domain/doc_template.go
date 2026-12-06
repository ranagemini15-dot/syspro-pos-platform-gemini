package domain

import (
	"encoding/json"
	"time"
)

// DocumentTemplateItem represents a tenant-scoped custom print document template
// stored in public.t_doc_print_template. When absent for a doc_type, the frontend
// automatically uses the factory baseline template.
type DocumentTemplateItem struct {
	TemplateID   int64           `json:"template_id"`
	TenantID     int64           `json:"tenant_id"`
	DocType      string          `json:"doc_type"`
	TemplateName string          `json:"template_name"`
	ConfigJSON   json.RawMessage `json:"config_json"`
	IsActive     bool            `json:"is_active"`
	UpdatedBy    string          `json:"updated_by,omitempty"`
	UpdatedAt    time.Time       `json:"updated_at"`
}

// DocumentTemplateUpsertInput is the payload for saving a custom print document template.
type DocumentTemplateUpsertInput struct {
	DocType      string          `json:"doc_type"`
	TemplateName string          `json:"template_name"`
	ConfigJSON   json.RawMessage `json:"config_json"`
}
