package domain

import (
	"encoding/json"
	"time"
)

// IntegrationClient represents a registered multi-tenant external API consumer
// (HRIS, ERP, E-Commerce, Webhook) stored in public.t_integration_clients.
type IntegrationClient struct {
	ClientID      int64      `json:"client_id"`
	TenantID      int64      `json:"tenant_id"`
	ClientCode    string     `json:"client_code"`
	ClientName    string     `json:"client_name"`
	SystemType    string     `json:"system_type"`
	APIKeyPrefix  string     `json:"api_key_prefix"`
	APIKeyHash    string     `json:"-"`
	Scopes        []string   `json:"scopes"`
	WebhookURL    *string    `json:"webhook_url,omitempty"`
	WebhookSecret *string    `json:"-"`
	HasWebhook    bool       `json:"has_webhook"`
	IsActive      bool       `json:"is_active"`
	LastUsedAt    *time.Time `json:"last_used_at,omitempty"`
	CreatedBy     *string    `json:"created_by,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

func (c *IntegrationClient) HasScope(required string) bool {
	if required == "" {
		return true
	}
	for _, s := range c.Scopes {
		if s == "*" || s == required {
			return true
		}
	}
	return false
}

type IntegrationClientCreateInput struct {
	TenantID      int64    `json:"tenant_id"`
	ClientCode    string   `json:"client_code" binding:"required"`
	ClientName    string   `json:"client_name" binding:"required"`
	SystemType    string   `json:"system_type"`
	Scopes        []string `json:"scopes"`
	WebhookURL    string   `json:"webhook_url"`
	WebhookSecret string   `json:"webhook_secret"`
}

type IntegrationClientCreateResult struct {
	Client IntegrationClient `json:"client"`
	APIKey string            `json:"api_key"` // Plaintext returned ONCE at creation
}

type IntegrationLog struct {
	LogID            int64           `json:"log_id"`
	TenantID         int64           `json:"tenant_id"`
	ClientCode       string          `json:"client_code"`
	IdempotencyKey   *string         `json:"idempotency_key,omitempty"`
	Direction        string          `json:"direction"`
	Endpoint         string          `json:"endpoint"`
	HTTPStatus       int             `json:"http_status"`
	TotalReceived    int             `json:"total_received"`
	TotalInserted    int             `json:"total_inserted"`
	TotalUpdated     int             `json:"total_updated"`
	TotalDeactivated int             `json:"total_deactivated"`
	RequestSummary   json.RawMessage `json:"request_summary,omitempty"`
	ResponseBody     json.RawMessage `json:"response_body,omitempty"`
	ErrorMessage     *string         `json:"error_message,omitempty"`
	CreatedAt        time.Time       `json:"created_at"`
}

type HRISEmployeeInput struct {
	NIK        string `json:"nik" binding:"required"`
	FullName   string `json:"full_name" binding:"required"`
	Department string `json:"department"`
	Phone      string `json:"phone"`
	Status     string `json:"status" binding:"required"` // ACTIVE | INACTIVE
}

type HRISSyncRequest struct {
	SyncMode     string              `json:"sync_mode"` // incremental (default) | full_snapshot
	SourceSystem string              `json:"source_system"`
	Employees    []HRISEmployeeInput `json:"employees" binding:"required"`
}

type HRISSyncSummary struct {
	Status             string   `json:"status"`
	SyncMode           string   `json:"sync_mode"`
	SourceSystem       string   `json:"source_system"`
	TenantID           int64    `json:"tenant_id"`
	IdempotentReplay   bool     `json:"idempotent_replay"`
	TotalReceived      int      `json:"total_received"`
	TotalInserted      int      `json:"total_inserted"`
	TotalUpdated       int      `json:"total_updated"`
	TotalMigratedCST   int      `json:"total_migrated_cst"`
	TotalDeactivated   int      `json:"total_deactivated"`
	UsersDeactivated   int      `json:"users_deactivated"`
	SkippedInvalidRows int      `json:"skipped_invalid_rows"`
	Warnings           []string `json:"warnings,omitempty"`
}

type HRISDeduksiWebhookEvent struct {
	Event         string  `json:"event"` // sale.deduksi.created | sale.deduksi.voided
	TenantID      int64   `json:"tenant_id"`
	KodePenjualan string  `json:"kode_penjualan"`
	EmployeeNIK   string  `json:"employee_nik"`
	EmployeeName  string  `json:"employee_name"`
	Department    string  `json:"department,omitempty"`
	Amount        float64 `json:"amount"`
	TimestampWIB  string  `json:"timestamp_wib"`
}
