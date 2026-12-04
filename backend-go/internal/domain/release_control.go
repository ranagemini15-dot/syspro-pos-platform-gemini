package domain

import "time"

// ScopeTargetRule represents a single INCLUDE or EXCLUDE targeting rule in public.t_org_scope_target.
type ScopeTargetRule struct {
	TargetID     int64   `json:"target_id"`
	TenantID     int64   `json:"tenant_id"`
	ResourceType string  `json:"resource_type"` // DISCOUNT_RULE, PROMOTION, EVENT, PRICE_LIST, PAKET, BANK, PAYMENT_METHOD
	ResourceID   string  `json:"resource_id"`
	RuleEffect   string  `json:"rule_effect"` // INCLUDE, EXCLUDE
	EntityID     *int64  `json:"entity_id,omitempty"`
	EntityName   *string `json:"entity_name,omitempty"`
	BranchID     *int64  `json:"branch_id,omitempty"`
	BranchName   *string `json:"branch_name,omitempty"`
	OutletID     *int64  `json:"outlet_id,omitempty"`
	OutletCode   *string `json:"outlet_code,omitempty"`
	OutletName   *string `json:"outlet_name,omitempty"`
	OutletType   *string `json:"outlet_type,omitempty"`
	IsActive     bool    `json:"is_active"`
}

// ReleaseScopeConfig is the complete Central Release configuration for a transactional master item.
type ReleaseScopeConfig struct {
	ResourceType      string            `json:"resource_type"`
	ResourceID        string            `json:"resource_id"`
	ResourceLabel     string            `json:"resource_label,omitempty"`
	ReleaseScope      string            `json:"release_scope"` // ALL_TENANT, BY_OUTLET_TYPE, SPECIFIC_TARGETS
	TargetOutletTypes []string          `json:"target_outlet_types"`
	Targets           []ScopeTargetRule `json:"targets"`
}

// ReleaseScopeSaveInput replaces the Central Release configuration atomically.
type ReleaseScopeSaveInput struct {
	ResourceType      string                 `json:"resource_type"`
	ResourceID        string                 `json:"resource_id"`
	ReleaseScope      string                 `json:"release_scope"`
	TargetOutletTypes []string               `json:"target_outlet_types"`
	Targets           []ScopeTargetRuleInput `json:"targets"`
}

type ScopeTargetRuleInput struct {
	RuleEffect string  `json:"rule_effect"` // INCLUDE or EXCLUDE
	EntityID   *int64  `json:"entity_id,omitempty"`
	BranchID   *int64  `json:"branch_id,omitempty"`
	OutletID   *int64  `json:"outlet_id,omitempty"`
	OutletType *string `json:"outlet_type,omitempty"`
}

// ReleaseCatalogRow summarizes any release-controlled master record for the Central Release dashboard.
type ReleaseCatalogRow struct {
	ResourceType      string   `json:"resource_type"`
	ResourceID        string   `json:"resource_id"`
	ResourceCode      string   `json:"resource_code"`
	ResourceName      string   `json:"resource_name"`
	IsActive          bool     `json:"is_active"`
	ReleaseScope      string   `json:"release_scope"`
	TargetOutletTypes []string `json:"target_outlet_types"`
	IncludeCount      int      `json:"include_count"`
	ExcludeCount      int      `json:"exclude_count"`
}

// PaymentChannelConfig controls Payment Method, Bank/EDC, MDR, and QRIS overrides per Org Level.
type PaymentChannelConfig struct {
	ConfigID         int64     `json:"config_id"`
	TenantID         int64     `json:"tenant_id"`
	EntityID         *int64    `json:"entity_id,omitempty"`
	EntityName       *string   `json:"entity_name,omitempty"`
	BranchID         *int64    `json:"branch_id,omitempty"`
	BranchName       *string   `json:"branch_name,omitempty"`
	OutletID         *int64    `json:"outlet_id,omitempty"`
	OutletCode       *string   `json:"outlet_code,omitempty"`
	OutletName       *string   `json:"outlet_name,omitempty"`
	IDPayment        int       `json:"id_payment"`
	KodePayment      string    `json:"kode_payment,omitempty"`
	NamaPayment      string    `json:"nama_payment,omitempty"`
	KategoryPayment  string    `json:"kategory_payment,omitempty"`
	BankID           *int      `json:"bank_id,omitempty"`
	BankCode         *string   `json:"bank_code,omitempty"`
	BankName         *string   `json:"bank_name,omitempty"`
	IsEnabled        bool      `json:"is_enabled"`
	IsDefault        bool      `json:"is_default"`
	MDRPercent       float64   `json:"mdr_percent"`
	FixedFee         float64   `json:"fixed_fee"`
	QRISNMIDOverride *string   `json:"qris_nmid_override,omitempty"`
	QRISMIDOverride  *string   `json:"qris_mid_override,omitempty"`
	QRISRawOverride  *string   `json:"qris_raw_override,omitempty"`
	Notes            *string   `json:"notes,omitempty"`
	UpdatedAt        time.Time `json:"updated_at"`
}

// PaymentChannelConfigInput creates or updates a payment/QRIS channel rule.
type PaymentChannelConfigInput struct {
	ConfigID         int64   `json:"config_id"`
	EntityID         *int64  `json:"entity_id,omitempty"`
	BranchID         *int64  `json:"branch_id,omitempty"`
	OutletID         *int64  `json:"outlet_id,omitempty"`
	IDPayment        int     `json:"id_payment"`
	BankID           *int    `json:"bank_id,omitempty"`
	IsEnabled        bool    `json:"is_enabled"`
	IsDefault        bool    `json:"is_default"`
	MDRPercent       float64 `json:"mdr_percent"`
	FixedFee         float64 `json:"fixed_fee"`
	QRISNMIDOverride *string `json:"qris_nmid_override,omitempty"`
	QRISMIDOverride  *string `json:"qris_mid_override,omitempty"`
	QRISRawOverride  *string `json:"qris_raw_override,omitempty"`
	Notes            *string `json:"notes,omitempty"`
}
