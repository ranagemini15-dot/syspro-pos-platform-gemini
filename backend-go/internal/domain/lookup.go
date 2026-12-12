package domain

import (
	"encoding/json"
	"time"
)

// LookupItem maps to public.t_lookup (extended Code Master).
type LookupItem struct {
	LookupID    int64           `json:"lookup_id"`
	TenantID    *int64          `json:"tenant_id,omitempty"`
	EntityID    *int64          `json:"entity_id,omitempty"`
	Category    string          `json:"category"`
	LookupCode  string          `json:"lookup_code"`
	LookupValue string          `json:"lookup_value"`
	ExtraValue  *string         `json:"extra_value,omitempty"`
	MetaJSON    json.RawMessage `json:"meta_json"`
	SortOrder   int             `json:"sort_order"`
	IsSystem    bool            `json:"is_system"`
	IsActive    bool            `json:"is_active"`
	CreatedAt   time.Time       `json:"created_at"`
	CreatedBy   *string         `json:"created_by,omitempty"`
	UpdatedAt   time.Time       `json:"updated_at"`
	UpdatedBy   *string         `json:"updated_by,omitempty"`
}

type LookupCategorySummary struct {
	Category    string `json:"category"`
	TotalCount  int64  `json:"total_count"`
	ActiveCount int64  `json:"active_count"`
}

type LookupFilter struct {
	Category        string
	Search          string
	IncludeInactive bool
	TenantID        *int64
	EntityID        *int64
}

type LookupUpsertInput struct {
	LookupID    int64           `json:"lookup_id"`
	TenantID    *int64          `json:"tenant_id"`
	EntityID    *int64          `json:"entity_id"`
	Category    string          `json:"category" binding:"required"`
	LookupCode  string          `json:"lookup_code" binding:"required"`
	LookupValue string          `json:"lookup_value" binding:"required"`
	ExtraValue  string          `json:"extra_value"`
	MetaJSON    json.RawMessage `json:"meta_json"`
	SortOrder   int             `json:"sort_order"`
	IsActive    bool            `json:"is_active"`
}
