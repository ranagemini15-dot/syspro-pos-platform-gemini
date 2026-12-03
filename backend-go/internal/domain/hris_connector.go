package domain

import "time"

// HRISConnectorConfig stores tenant-isolated read-only HRIS database connector settings.
// Password is encrypted at rest (DBPasswordEnc) and never serialized back to JSON.
type HRISConnectorConfig struct {
	TenantID            int64      `json:"tenant_id"`
	Enabled             bool       `json:"enabled"`
	SourceSystem        string     `json:"source_system"`
	DBHost              string     `json:"db_host"`
	DBPort              string     `json:"db_port"`
	DBName              string     `json:"db_name"`
	DBUser              string     `json:"db_user"`
	DBPasswordEnc       string     `json:"-"`
	HasPassword         bool       `json:"has_password"`
	DBSSLMode           string     `json:"db_sslmode"`
	EntityIDs           string     `json:"entity_ids"`
	SyncIntervalMinutes int        `json:"sync_interval_minutes"`
	LastSyncAt          *time.Time `json:"last_sync_at,omitempty"`
	LastSyncStatus      *string    `json:"last_sync_status,omitempty"`
	LastSyncMessage     *string    `json:"last_sync_message,omitempty"`
	UpdatedBy           *string    `json:"updated_by,omitempty"`
	UpdatedAt           time.Time  `json:"updated_at"`
}

type HRISConnectorConfigInput struct {
	TenantID            int64  `json:"tenant_id"`
	Enabled             bool   `json:"enabled"`
	SourceSystem        string `json:"source_system"`
	DBHost              string `json:"db_host"`
	DBPort              string `json:"db_port"`
	DBName              string `json:"db_name"`
	DBUser              string `json:"db_user"`
	DBPassword          string `json:"db_password"` // Empty string preserves existing encrypted password
	DBSSLMode           string `json:"db_sslmode"`
	EntityIDs           string `json:"entity_ids"`
	SyncIntervalMinutes int    `json:"sync_interval_minutes"`
}

type HRISTestConnectionResult struct {
	OK            bool                `json:"ok"`
	ActiveCount   int                 `json:"active_count"`
	InactiveCount int                 `json:"inactive_count"`
	Message       string              `json:"message"`
	SampleActive  []HRISEmployeeInput `json:"sample_active,omitempty"`
}

type HRISRunSyncInput struct {
	TenantID     int64  `json:"tenant_id"`
	SyncMode     string `json:"sync_mode"` // full_snapshot | incremental
	SinceMinutes int    `json:"since_minutes"`
}
