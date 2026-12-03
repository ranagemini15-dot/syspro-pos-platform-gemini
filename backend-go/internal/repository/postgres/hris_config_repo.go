package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func (r *IntegrationRepository) ResolveDefaultTenantID(ctx context.Context) (int64, error) {
	var tid int64
	if err := r.pool.QueryRow(ctx, `SELECT MIN(tenant_id) FROM public.t_org_tenant WHERE COALESCE(is_active, TRUE) = TRUE`).Scan(&tid); err != nil {
		return 0, err
	}
	return tid, nil
}

func (r *IntegrationRepository) GetHRISConfig(ctx context.Context, tenantID int64) (*domain.HRISConnectorConfig, error) {
	const q = `
		SELECT
			tenant_id, enabled, source_system, db_host, db_port, db_name, db_user,
			db_password_enc, db_sslmode, entity_ids, sync_interval_minutes,
			last_sync_at, last_sync_status, last_sync_message, updated_by, updated_at
		FROM public.t_hris_sync_config
		WHERE tenant_id = $1
		LIMIT 1
	`
	var cfg domain.HRISConnectorConfig
	err := r.pool.QueryRow(ctx, q, tenantID).Scan(
		&cfg.TenantID, &cfg.Enabled, &cfg.SourceSystem, &cfg.DBHost, &cfg.DBPort,
		&cfg.DBName, &cfg.DBUser, &cfg.DBPasswordEnc, &cfg.DBSSLMode, &cfg.EntityIDs,
		&cfg.SyncIntervalMinutes, &cfg.LastSyncAt, &cfg.LastSyncStatus,
		&cfg.LastSyncMessage, &cfg.UpdatedBy, &cfg.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return &domain.HRISConnectorConfig{
				TenantID:            tenantID,
				Enabled:             false,
				SourceSystem:        "HRIS-VSU",
				DBPort:              "5432",
				DBSSLMode:           "disable",
				SyncIntervalMinutes: 30,
			}, nil
		}
		return nil, fmt.Errorf("get hris config: %w", err)
	}
	cfg.HasPassword = strings.TrimSpace(cfg.DBPasswordEnc) != ""
	return &cfg, nil
}

func (r *IntegrationRepository) UpsertHRISConfig(ctx context.Context, cfg domain.HRISConnectorConfig, actor string) (*domain.HRISConnectorConfig, error) {
	if cfg.TenantID <= 0 {
		return nil, fmt.Errorf("%w: tenant_id wajib diisi", domain.ErrInvalidInput)
	}
	if cfg.SyncIntervalMinutes < 5 {
		cfg.SyncIntervalMinutes = 30
	}
	if strings.TrimSpace(cfg.SourceSystem) == "" {
		cfg.SourceSystem = "HRIS-VSU"
	}
	if strings.TrimSpace(cfg.DBPort) == "" {
		cfg.DBPort = "5432"
	}
	if strings.TrimSpace(cfg.DBSSLMode) == "" {
		cfg.DBSSLMode = "disable"
	}

	const q = `
		INSERT INTO public.t_hris_sync_config (
			tenant_id, enabled, source_system, db_host, db_port, db_name, db_user,
			db_password_enc, db_sslmode, entity_ids, sync_interval_minutes,
			updated_by, updated_at
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULLIF($12, ''), NOW())
		ON CONFLICT (tenant_id) DO UPDATE SET
			enabled               = EXCLUDED.enabled,
			source_system         = EXCLUDED.source_system,
			db_host               = EXCLUDED.db_host,
			db_port               = EXCLUDED.db_port,
			db_name               = EXCLUDED.db_name,
			db_user               = EXCLUDED.db_user,
			db_password_enc       = CASE WHEN EXCLUDED.db_password_enc <> '' THEN EXCLUDED.db_password_enc ELSE public.t_hris_sync_config.db_password_enc END,
			db_sslmode            = EXCLUDED.db_sslmode,
			entity_ids            = EXCLUDED.entity_ids,
			sync_interval_minutes = EXCLUDED.sync_interval_minutes,
			updated_by            = EXCLUDED.updated_by,
			updated_at            = NOW()
		RETURNING
			tenant_id, enabled, source_system, db_host, db_port, db_name, db_user,
			db_password_enc, db_sslmode, entity_ids, sync_interval_minutes,
			last_sync_at, last_sync_status, last_sync_message, updated_by, updated_at
	`
	var out domain.HRISConnectorConfig
	err := r.pool.QueryRow(ctx, q,
		cfg.TenantID, cfg.Enabled, clampUTF8(strings.TrimSpace(cfg.SourceSystem), 50),
		clampUTF8(strings.TrimSpace(cfg.DBHost), 160), clampUTF8(strings.TrimSpace(cfg.DBPort), 10),
		clampUTF8(strings.TrimSpace(cfg.DBName), 100), clampUTF8(strings.TrimSpace(cfg.DBUser), 80),
		cfg.DBPasswordEnc, clampUTF8(strings.TrimSpace(cfg.DBSSLMode), 20),
		clampUTF8(strings.TrimSpace(cfg.EntityIDs), 200), cfg.SyncIntervalMinutes,
		clampUTF8(strings.TrimSpace(actor), 64),
	).Scan(
		&out.TenantID, &out.Enabled, &out.SourceSystem, &out.DBHost, &out.DBPort,
		&out.DBName, &out.DBUser, &out.DBPasswordEnc, &out.DBSSLMode, &out.EntityIDs,
		&out.SyncIntervalMinutes, &out.LastSyncAt, &out.LastSyncStatus,
		&out.LastSyncMessage, &out.UpdatedBy, &out.UpdatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("upsert hris config: %w", err)
	}
	out.HasPassword = strings.TrimSpace(out.DBPasswordEnc) != ""
	return &out, nil
}

func (r *IntegrationRepository) ListEnabledHRISConfigs(ctx context.Context) ([]domain.HRISConnectorConfig, error) {
	const q = `
		SELECT
			tenant_id, enabled, source_system, db_host, db_port, db_name, db_user,
			db_password_enc, db_sslmode, entity_ids, sync_interval_minutes,
			last_sync_at, last_sync_status, last_sync_message, updated_by, updated_at
		FROM public.t_hris_sync_config
		WHERE enabled = TRUE
		  AND BTRIM(db_host) <> ''
		  AND BTRIM(db_name) <> ''
		  AND BTRIM(db_user) <> ''
	`
	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("list enabled hris configs: %w", err)
	}
	defer rows.Close()

	out := make([]domain.HRISConnectorConfig, 0)
	for rows.Next() {
		var cfg domain.HRISConnectorConfig
		if err := rows.Scan(
			&cfg.TenantID, &cfg.Enabled, &cfg.SourceSystem, &cfg.DBHost, &cfg.DBPort,
			&cfg.DBName, &cfg.DBUser, &cfg.DBPasswordEnc, &cfg.DBSSLMode, &cfg.EntityIDs,
			&cfg.SyncIntervalMinutes, &cfg.LastSyncAt, &cfg.LastSyncStatus,
			&cfg.LastSyncMessage, &cfg.UpdatedBy, &cfg.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan enabled hris config: %w", err)
		}
		cfg.HasPassword = strings.TrimSpace(cfg.DBPasswordEnc) != ""
		out = append(out, cfg)
	}
	return out, rows.Err()
}

func (r *IntegrationRepository) UpdateHRISConfigSyncStatus(ctx context.Context, tenantID int64, status, message string) {
	if r == nil || r.pool == nil || tenantID <= 0 {
		return
	}
	_, _ = r.pool.Exec(ctx, `
		UPDATE public.t_hris_sync_config
		SET last_sync_at = NOW(), last_sync_status = $2, last_sync_message = $3, updated_at = NOW()
		WHERE tenant_id = $1
	`, tenantID, clampUTF8(status, 20), clampUTF8(message, 500))
}
