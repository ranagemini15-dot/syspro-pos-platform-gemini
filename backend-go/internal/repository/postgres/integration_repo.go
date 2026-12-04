package postgres

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

var nonDigitRegex = regexp.MustCompile(`[^0-9]`)

type IntegrationRepository struct {
	pool *pgxpool.Pool
}

func NewIntegrationRepository(pool *pgxpool.Pool) *IntegrationRepository {
	return &IntegrationRepository{pool: pool}
}

func (r *IntegrationRepository) FindActiveClientByAPIKeyHash(ctx context.Context, keyHash string) (*domain.IntegrationClient, error) {
	const q = `
		SELECT
			client_id, tenant_id, client_code, client_name, system_type,
			api_key_prefix, api_key_hash, COALESCE(scopes, ARRAY[]::text[]),
			webhook_url, webhook_secret, is_active, last_used_at,
			created_by, created_at, updated_at
		FROM public.t_integration_clients
		WHERE api_key_hash = $1
		  AND is_active = TRUE
		LIMIT 1
	`
	var c domain.IntegrationClient
	err := r.pool.QueryRow(ctx, q, strings.TrimSpace(keyHash)).Scan(
		&c.ClientID, &c.TenantID, &c.ClientCode, &c.ClientName, &c.SystemType,
		&c.APIKeyPrefix, &c.APIKeyHash, &c.Scopes,
		&c.WebhookURL, &c.WebhookSecret, &c.IsActive, &c.LastUsedAt,
		&c.CreatedBy, &c.CreatedAt, &c.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find integration client: %w", err)
	}
	c.HasWebhook = c.WebhookURL != nil && strings.TrimSpace(*c.WebhookURL) != ""
	return &c, nil
}

func (r *IntegrationRepository) TouchClientLastUsed(ctx context.Context, clientID int64) {
	if r == nil || r.pool == nil || clientID <= 0 {
		return
	}
	tCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	_, _ = r.pool.Exec(tCtx, `UPDATE public.t_integration_clients SET last_used_at = NOW() WHERE client_id = $1`, clientID)
}

func (r *IntegrationRepository) ListClients(ctx context.Context, tenantFilter *int64) ([]domain.IntegrationClient, error) {
	const q = `
		SELECT
			client_id, tenant_id, client_code, client_name, system_type,
			api_key_prefix, COALESCE(scopes, ARRAY[]::text[]),
			webhook_url, is_active, last_used_at,
			created_by, created_at, updated_at
		FROM public.t_integration_clients
		WHERE ($1::bigint IS NULL OR tenant_id = $1)
		ORDER BY client_id DESC
	`
	rows, err := r.pool.Query(ctx, q, tenantFilter)
	if err != nil {
		return nil, fmt.Errorf("list integration clients: %w", err)
	}
	defer rows.Close()

	out := make([]domain.IntegrationClient, 0)
	for rows.Next() {
		var c domain.IntegrationClient
		if err := rows.Scan(
			&c.ClientID, &c.TenantID, &c.ClientCode, &c.ClientName, &c.SystemType,
			&c.APIKeyPrefix, &c.Scopes,
			&c.WebhookURL, &c.IsActive, &c.LastUsedAt,
			&c.CreatedBy, &c.CreatedAt, &c.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan integration client: %w", err)
		}
		c.HasWebhook = c.WebhookURL != nil && strings.TrimSpace(*c.WebhookURL) != ""
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *IntegrationRepository) CreateClient(ctx context.Context, in domain.IntegrationClientCreateInput, actor string) (*domain.IntegrationClientCreateResult, error) {
	code := strings.ToUpper(strings.TrimSpace(in.ClientCode))
	name := strings.TrimSpace(in.ClientName)
	if code == "" || name == "" {
		return nil, fmt.Errorf("%w: client_code dan client_name wajib diisi", domain.ErrInvalidInput)
	}
	if in.TenantID <= 0 {
		var defaultTenant int64
		if err := r.pool.QueryRow(ctx, `SELECT MIN(tenant_id) FROM public.t_org_tenant WHERE COALESCE(is_active, TRUE) = TRUE`).Scan(&defaultTenant); err == nil && defaultTenant > 0 {
			in.TenantID = defaultTenant
		}
	}
	if in.TenantID <= 0 {
		return nil, fmt.Errorf("%w: tenant_id wajib diisi", domain.ErrInvalidInput)
	}
	sysType := strings.ToUpper(strings.TrimSpace(in.SystemType))
	if sysType == "" {
		sysType = "HRIS"
	}
	scopes := in.Scopes
	if len(scopes) == 0 {
		scopes = []string{"hris:write"}
	}

	prefixBytes := make([]byte, 4)
	secretBytes := make([]byte, 24)
	if _, err := rand.Read(prefixBytes); err != nil {
		return nil, fmt.Errorf("generate api key prefix: %w", err)
	}
	if _, err := rand.Read(secretBytes); err != nil {
		return nil, fmt.Errorf("generate api key secret: %w", err)
	}
	prefix := hex.EncodeToString(prefixBytes) // 8 hex chars
	rawKey := fmt.Sprintf("syspro_live_%s_%s", prefix, hex.EncodeToString(secretBytes))
	sum := sha256.Sum256([]byte(rawKey))
	keyHash := hex.EncodeToString(sum[:])

	var webhookURL, webhookSecret *string
	if u := strings.TrimSpace(in.WebhookURL); u != "" {
		webhookURL = &u
	}
	if s := strings.TrimSpace(in.WebhookSecret); s != "" {
		webhookSecret = &s
	}

	const q = `
		INSERT INTO public.t_integration_clients (
			tenant_id, client_code, client_name, system_type,
			api_key_prefix, api_key_hash, scopes,
			webhook_url, webhook_secret, is_active, created_by
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, NULLIF($10, ''))
		RETURNING
			client_id, tenant_id, client_code, client_name, system_type,
			api_key_prefix, COALESCE(scopes, ARRAY[]::text[]),
			webhook_url, is_active, last_used_at, created_by, created_at, updated_at
	`
	var c domain.IntegrationClient
	err := r.pool.QueryRow(ctx, q,
		in.TenantID, code, name, sysType,
		prefix, keyHash, scopes,
		webhookURL, webhookSecret, strings.TrimSpace(actor),
	).Scan(
		&c.ClientID, &c.TenantID, &c.ClientCode, &c.ClientName, &c.SystemType,
		&c.APIKeyPrefix, &c.Scopes,
		&c.WebhookURL, &c.IsActive, &c.LastUsedAt, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("create integration client: %w", err)
	}
	c.HasWebhook = c.WebhookURL != nil && strings.TrimSpace(*c.WebhookURL) != ""
	return &domain.IntegrationClientCreateResult{
		Client: c,
		APIKey: rawKey,
	}, nil
}

func (r *IntegrationRepository) ToggleClient(ctx context.Context, clientID int64, tenantFilter *int64, isActive bool) (*domain.IntegrationClient, error) {
	const q = `
		UPDATE public.t_integration_clients
		SET is_active = $3, updated_at = NOW()
		WHERE client_id = $1
		  AND ($2::bigint IS NULL OR tenant_id = $2)
		RETURNING
			client_id, tenant_id, client_code, client_name, system_type,
			api_key_prefix, COALESCE(scopes, ARRAY[]::text[]),
			webhook_url, is_active, last_used_at, created_by, created_at, updated_at
	`
	var c domain.IntegrationClient
	err := r.pool.QueryRow(ctx, q, clientID, tenantFilter, isActive).Scan(
		&c.ClientID, &c.TenantID, &c.ClientCode, &c.ClientName, &c.SystemType,
		&c.APIKeyPrefix, &c.Scopes,
		&c.WebhookURL, &c.IsActive, &c.LastUsedAt, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("toggle integration client: %w", err)
	}
	c.HasWebhook = c.WebhookURL != nil && strings.TrimSpace(*c.WebhookURL) != ""
	return &c, nil
}

func (r *IntegrationRepository) ListLogs(ctx context.Context, tenantFilter *int64, limit int) ([]domain.IntegrationLog, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	const q = `
		SELECT
			log_id, tenant_id, client_code, idempotency_key, direction, endpoint,
			http_status, total_received, total_inserted, total_updated, total_deactivated,
			request_summary, response_body, error_message, created_at
		FROM public.t_integration_logs
		WHERE ($1::bigint IS NULL OR tenant_id = $1)
		ORDER BY created_at DESC, log_id DESC
		LIMIT $2
	`
	rows, err := r.pool.Query(ctx, q, tenantFilter, limit)
	if err != nil {
		return nil, fmt.Errorf("list integration logs: %w", err)
	}
	defer rows.Close()

	out := make([]domain.IntegrationLog, 0)
	for rows.Next() {
		var l domain.IntegrationLog
		if err := rows.Scan(
			&l.LogID, &l.TenantID, &l.ClientCode, &l.IdempotencyKey, &l.Direction, &l.Endpoint,
			&l.HTTPStatus, &l.TotalReceived, &l.TotalInserted, &l.TotalUpdated, &l.TotalDeactivated,
			&l.RequestSummary, &l.ResponseBody, &l.ErrorMessage, &l.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan integration log: %w", err)
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// normalizeHRISPhone normalizes Indonesian phone numbers to 08... format.
func normalizeHRISPhone(raw string) string {
	digits := nonDigitRegex.ReplaceAllString(strings.TrimSpace(raw), "")
	if digits == "" {
		return ""
	}
	if strings.HasPrefix(digits, "62") && len(digits) > 2 {
		return "0" + digits[2:]
	}
	if strings.HasPrefix(digits, "8") {
		return "0" + digits
	}
	return digits
}

// SyncHRISEmployees executes atomic, idempotent, tenant-isolated employee sync from HRIS
// into public.t_customer and public.t_user per docs/02-api-integrations/open-integration-hub-hris.md.
func (r *IntegrationRepository) SyncHRISEmployees(
	ctx context.Context,
	tenantID int64,
	clientCode string,
	idempotencyKey string,
	req domain.HRISSyncRequest,
) (*domain.HRISSyncSummary, error) {
	syncMode := strings.ToLower(strings.TrimSpace(req.SyncMode))
	if syncMode == "" {
		syncMode = "incremental"
	}
	if syncMode != "incremental" && syncMode != "full_snapshot" {
		return nil, fmt.Errorf("%w: sync_mode harus 'incremental' atau 'full_snapshot'", domain.ErrInvalidInput)
	}
	sourceSystem := strings.TrimSpace(req.SourceSystem)
	if sourceSystem == "" {
		sourceSystem = clientCode
	}
	idemKey := strings.TrimSpace(idempotencyKey)

	var result domain.HRISSyncSummary
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// 1. Idempotency check
		if idemKey != "" {
			var cachedBody []byte
			err := tx.QueryRow(ctx, `
				SELECT response_body
				FROM public.t_integration_logs
				WHERE tenant_id = $1
				  AND client_code = $2
				  AND idempotency_key = $3
				  AND http_status = 200
				LIMIT 1
			`, tenantID, clientCode, idemKey).Scan(&cachedBody)
			if err == nil && len(cachedBody) > 0 {
				if uErr := json.Unmarshal(cachedBody, &result); uErr == nil {
					result.IdempotentReplay = true
					return nil
				}
			} else if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return fmt.Errorf("check integration idempotency: %w", err)
			}
		}

		result = domain.HRISSyncSummary{
			Status:        "OK",
			SyncMode:      syncMode,
			SourceSystem:  sourceSystem,
			TenantID:      tenantID,
			TotalReceived: len(req.Employees),
		}

		activeNIKs := make([]string, 0, len(req.Employees))
		for _, emp := range req.Employees {
			nik := strings.ToUpper(strings.TrimSpace(emp.NIK))
			fullName := strings.TrimSpace(emp.FullName)
			status := strings.ToUpper(strings.TrimSpace(emp.Status))
			if nik == "" || fullName == "" || (status != "ACTIVE" && status != "INACTIVE") {
				result.SkippedInvalidRows++
				continue
			}
			dept := clampUTF8(strings.TrimSpace(emp.Department), 40)
			phone := clampUTF8(normalizeHRISPhone(emp.Phone), 20)

			if status == "ACTIVE" {
				activeNIKs = append(activeNIKs, nik)

				var existingID int64
				findErr := tx.QueryRow(ctx, `
					SELECT customer_id
					FROM public.t_customer
					WHERE LOWER(BTRIM(kode_customer)) = LOWER($1)
					  AND (tenant_id IS NULL OR tenant_id = $2)
					LIMIT 1
				`, nik, tenantID).Scan(&existingID)

				if findErr == nil {
					_, uErr := tx.Exec(ctx, `
						UPDATE public.t_customer
						SET
							tenant_id = $2,
							nama_customer = $3,
							remark = COALESCE(NULLIF($4, ''), remark),
							telepon_customer = COALESCE(NULLIF(BTRIM(telepon_customer), ''), NULLIF($5, '')),
							is_employee = 'Y',
							sync_source = $6,
							external_employee_id = $7,
							last_synced_at = NOW(),
							updated_at = NOW()
						WHERE customer_id = $1
					`, existingID, tenantID, clampUTF8(fullName, 100), dept, phone, clampUTF8(sourceSystem, 50), clampUTF8(nik, 80))
					if uErr != nil {
						return fmt.Errorf("update active employee %s: %w", nik, uErr)
					}
					result.TotalUpdated++
					continue
				}
				if !errors.Is(findErr, pgx.ErrNoRows) {
					return fmt.Errorf("lookup employee %s: %w", nik, findErr)
				}

				// Check temporary CST-... customer on same tenant matching phone or exact lower name
				var cstID int64
				var cstCode string
				cstErr := tx.QueryRow(ctx, `
					SELECT customer_id, kode_customer
					FROM public.t_customer
					WHERE (tenant_id IS NULL OR tenant_id = $1)
					  AND UPPER(BTRIM(kode_customer)) LIKE 'CST-%'
					  AND (
						($2 <> '' AND regexp_replace(COALESCE(telepon_customer, ''), '[^0-9]', '', 'g') = regexp_replace($2, '[^0-9]', '', 'g'))
						OR LOWER(BTRIM(COALESCE(nama_customer, ''))) = LOWER($3)
					  )
					ORDER BY customer_id ASC
					LIMIT 1
				`, tenantID, phone, fullName).Scan(&cstID, &cstCode)

				if cstErr == nil {
					if _, mErr := tx.Exec(ctx, `
						UPDATE public.t_customer
						SET
							tenant_id = $2,
							kode_customer = $3,
							nama_customer = $4,
							remark = COALESCE(NULLIF($5, ''), remark),
							telepon_customer = COALESCE(NULLIF($6, ''), telepon_customer),
							is_employee = 'Y',
							sync_source = $7,
							external_employee_id = $8,
							last_synced_at = NOW(),
							updated_at = NOW()
						WHERE customer_id = $1
					`, cstID, tenantID, clampUTF8(nik, 30), clampUTF8(fullName, 100), dept, phone, clampUTF8(sourceSystem, 50), clampUTF8(nik, 80)); mErr != nil {
						return fmt.Errorf("migrate CST customer %s -> %s: %w", cstCode, nik, mErr)
					}
					_, _ = tx.Exec(ctx, `
						UPDATE public.t_penjualan_master
						SET cust_kode = $1
						WHERE LOWER(BTRIM(COALESCE(cust_kode, ''))) = LOWER(BTRIM($2))
						  AND (tenant_id IS NULL OR tenant_id = $3)
					`, clampUTF8(nik, 30), cstCode, tenantID)
					result.TotalMigratedCST++
					result.TotalUpdated++
					continue
				}

				// Insert brand-new active HRIS employee
				if _, iErr := tx.Exec(ctx, `
					INSERT INTO public.t_customer (
						tenant_id, kode_customer, nama_customer, telepon_customer, remark,
						is_employee, is_member, is_institution,
						sync_source, external_employee_id, last_synced_at, created_at, updated_at
					)
					VALUES (
						$1, $2, $3, NULLIF($4, ''), NULLIF($5, ''),
						'Y', 'N', 'N',
						$6, $7, NOW(), NOW(), NOW()
					)
				`, tenantID, clampUTF8(nik, 30), clampUTF8(fullName, 100), phone, dept, clampUTF8(sourceSystem, 50), clampUTF8(nik, 80)); iErr != nil {
					return fmt.Errorf("insert active employee %s: %w", nik, iErr)
				}
				result.TotalInserted++
			} else {
				// INACTIVE / Resign: revoke employee flag without deleting invoice history
				tag, dErr := tx.Exec(ctx, `
					UPDATE public.t_customer
					SET
						is_employee = 'N',
						sync_source = $3,
						last_synced_at = NOW(),
						updated_at = NOW()
					WHERE LOWER(BTRIM(kode_customer)) = LOWER($1)
					  AND (tenant_id IS NULL OR tenant_id = $2)
					  AND COALESCE(is_employee, 'N') <> 'N'
				`, nik, tenantID, clampUTF8(sourceSystem, 50))
				if dErr != nil {
					return fmt.Errorf("deactivate employee %s: %w", nik, dErr)
				}
				result.TotalDeactivated += int(tag.RowsAffected())

				// Also deactivate matching EMPLOYEE POS user account on same tenant (never OUTSOURCE or SYSTEM)
				uTag, uErr := tx.Exec(ctx, `
					UPDATE public.t_user
					SET active = 'N'::char(1), updated_at = NOW()
					WHERE (tenant_id IS NULL OR tenant_id = $2)
					  AND COALESCE(NULLIF(BTRIM(user_type), ''), 'EMPLOYEE') = 'EMPLOYEE'
					  AND (
						LOWER(BTRIM(COALESCE(employee_nik, ''))) = LOWER($1)
						OR LOWER(BTRIM(user_name)) = LOWER($1)
						OR LOWER(BTRIM(COALESCE(user_code, ''))) = LOWER($1)
					  )
					  AND COALESCE(role_id, 0) <> 99
					  AND UPPER(BTRIM(COALESCE(active, 'N'))) NOT IN ('N', '0', 'F')
				`, nik, tenantID)
				if uErr == nil {
					result.UsersDeactivated += int(uTag.RowsAffected())
				}

				// Also deactivate internal KARYAWAN PIC profile in t_sales (never touches MITRA_EKSTERNAL/TOUR_LEADER)
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_sales s
					SET is_active = false, updated_at = NOW()
					FROM public.t_customer c
					WHERE s.customer_id = c.customer_id
					  AND (s.tenant_id IS NULL OR s.tenant_id = $2)
					  AND UPPER(BTRIM(COALESCE(s.pic_type, 'KARYAWAN'))) = 'KARYAWAN'
					  AND LOWER(BTRIM(c.kode_customer)) = LOWER($1)
					  AND s.is_active = true
				`, nik, tenantID)
			}
		}

		// Full snapshot reconciliation: revoke is_employee = 'N' for ALL customers on this tenant
		// currently flagged is_employee = 'Y' (including legacy manual rows) whose NIK is NOT in activeNIKs.
		// Safety guard: require len(activeNIKs) > 0 so an empty payload cannot accidentally revoke everyone.
		if syncMode == "full_snapshot" && len(activeNIKs) > 0 {
			tag, sErr := tx.Exec(ctx, `
				UPDATE public.t_customer
				SET
					tenant_id = COALESCE(tenant_id, $1),
					is_employee = 'N',
					sync_source = $3,
					last_synced_at = NOW(),
					updated_at = NOW()
				WHERE (tenant_id IS NULL OR tenant_id = $1)
				  AND BTRIM(COALESCE(is_employee, 'N')) = 'Y'
				  AND NOT (UPPER(BTRIM(kode_customer)) = ANY($2::text[]))
			`, tenantID, activeNIKs, clampUTF8(sourceSystem, 50))
			if sErr != nil {
				return fmt.Errorf("full_snapshot deactivate missing employees: %w", sErr)
			}
			result.TotalDeactivated += int(tag.RowsAffected())

			// Deactivate EMPLOYEE users bound via employee_nik who are no longer active in HRIS
			uTag, uErr := tx.Exec(ctx, `
				UPDATE public.t_user
				SET active = 'N'::char(1), updated_at = NOW()
				WHERE (tenant_id IS NULL OR tenant_id = $1)
				  AND COALESCE(NULLIF(BTRIM(user_type), ''), 'EMPLOYEE') = 'EMPLOYEE'
				  AND employee_nik IS NOT NULL
				  AND BTRIM(employee_nik) <> ''
				  AND NOT (UPPER(BTRIM(employee_nik)) = ANY($2::text[]))
				  AND COALESCE(role_id, 0) <> 99
				  AND UPPER(BTRIM(COALESCE(active, 'N'))) NOT IN ('N', '0', 'F')
			`, tenantID, activeNIKs)
			if uErr == nil {
				result.UsersDeactivated += int(uTag.RowsAffected())
			}

			// Deactivate KARYAWAN PICs whose HRIS employee is no longer active
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_sales s
				SET is_active = false, updated_at = NOW()
				FROM public.t_customer c
				WHERE s.customer_id = c.customer_id
				  AND (s.tenant_id IS NULL OR s.tenant_id = $1)
				  AND UPPER(BTRIM(COALESCE(s.pic_type, 'KARYAWAN'))) = 'KARYAWAN'
				  AND NOT (UPPER(BTRIM(c.kode_customer)) = ANY($2::text[]))
				  AND s.is_active = true
			`, tenantID, activeNIKs)
		}

		reqSummaryJSON, _ := json.Marshal(map[string]any{
			"sync_mode":     syncMode,
			"source_system": sourceSystem,
			"employees":     len(req.Employees),
		})
		respJSON, _ := json.Marshal(result)

		var idemPtr *string
		if idemKey != "" {
			idemPtr = &idemKey
		}
		if _, lErr := tx.Exec(ctx, `
			INSERT INTO public.t_integration_logs (
				tenant_id, client_code, idempotency_key, direction, endpoint,
				http_status, total_received, total_inserted, total_updated, total_deactivated,
				request_summary, response_body
			)
			VALUES ($1, $2, $3, 'INBOUND', '/api/v1/integrations/hris/employees/sync', 200, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
		`,
			tenantID, clientCode, idemPtr,
			result.TotalReceived, result.TotalInserted, result.TotalUpdated, result.TotalDeactivated,
			string(reqSummaryJSON), string(respJSON),
		); lErr != nil {
			return fmt.Errorf("record integration audit log: %w", lErr)
		}

		return nil
	})
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// DispatchDeduksiWebhook sends HMAC-SHA256 signed outbound webhook notifications asynchronously
// to active HRIS clients with webhook_url configured on the given tenant_id.
func (r *IntegrationRepository) DispatchDeduksiWebhook(ctx context.Context, evt domain.HRISDeduksiWebhookEvent) {
	if r == nil || r.pool == nil || evt.TenantID <= 0 {
		return
	}
	payload, err := json.Marshal(evt)
	if err != nil {
		return
	}

	go func() {
		bgCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		rows, qErr := r.pool.Query(bgCtx, `
			SELECT client_code, webhook_url, COALESCE(webhook_secret, '')
			FROM public.t_integration_clients
			WHERE tenant_id = $1
			  AND is_active = TRUE
			  AND webhook_url IS NOT NULL
			  AND BTRIM(webhook_url) <> ''
		`, evt.TenantID)
		if qErr != nil {
			return
		}
		defer rows.Close()

		httpClient := &http.Client{Timeout: 5 * time.Second}
		for rows.Next() {
			var clientCode, webhookURL, secret string
			if err := rows.Scan(&clientCode, &webhookURL, &secret); err != nil {
				continue
			}

			req, reqErr := http.NewRequestWithContext(bgCtx, http.MethodPost, webhookURL, bytes.NewReader(payload))
			if reqErr != nil {
				continue
			}
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("X-SYSPro-Event", evt.Event)
			if secret != "" {
				req.Header.Set("X-SYSPro-Signature", middleware.SignWebhookHMAC(secret, payload))
			}

			status := 0
			var errMsg *string
			resp, doErr := httpClient.Do(req)
			if doErr != nil {
				msg := doErr.Error()
				errMsg = &msg
			} else {
				status = resp.StatusCode
				_ = resp.Body.Close()
			}

			_, _ = r.pool.Exec(bgCtx, `
				INSERT INTO public.t_integration_logs (
					tenant_id, client_code, direction, endpoint, http_status,
					total_received, request_summary, error_message
				)
				VALUES ($1, $2, 'OUTBOUND', $3, $4, 1, $5::jsonb, $6)
			`, evt.TenantID, clientCode, clampUTF8(webhookURL, 200), status, string(payload), errMsg)
		}
	}()
}
