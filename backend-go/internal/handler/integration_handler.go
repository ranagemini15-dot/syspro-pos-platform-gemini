package handler

import (
	"context"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type IntegrationStore interface {
	middleware.IntegrationClientFinder
	ListClients(ctx context.Context, tenantFilter *int64) ([]domain.IntegrationClient, error)
	CreateClient(ctx context.Context, in domain.IntegrationClientCreateInput, actor string) (*domain.IntegrationClientCreateResult, error)
	ToggleClient(ctx context.Context, clientID int64, tenantFilter *int64, isActive bool) (*domain.IntegrationClient, error)
	ListLogs(ctx context.Context, tenantFilter *int64, limit int) ([]domain.IntegrationLog, error)
	SyncHRISEmployees(ctx context.Context, tenantID int64, clientCode, idempotencyKey string, req domain.HRISSyncRequest) (*domain.HRISSyncSummary, error)
}

type IntegrationHandler struct {
	repo      IntegrationStore
	connector *service.HRISConnectorService
}

func NewIntegrationHandler(repo IntegrationStore, connector ...*service.HRISConnectorService) *IntegrationHandler {
	h := &IntegrationHandler{repo: repo}
	if len(connector) > 0 {
		h.connector = connector[0]
	}
	return h
}

func (h *IntegrationHandler) ClientFinder() middleware.IntegrationClientFinder {
	if h == nil {
		return nil
	}
	return h.repo
}

// SyncHRISEmployees handles POST /api/v1/integrations/hris/employees/sync (X-API-Key, scope: hris:write).
func (h *IntegrationHandler) SyncHRISEmployees(c *gin.Context) {
	client, ok := middleware.GetIntegrationClient(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "missing integration client context")
		return
	}

	var req domain.HRISSyncRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	idemKey := strings.TrimSpace(c.GetHeader("X-Idempotency-Key"))
	summary, err := h.repo.SyncHRISEmployees(c.Request.Context(), client.TenantID, client.ClientCode, idemKey, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, summary)
}

// resolveIntegrationTenantScope enforces strict tenant isolation for role_id = 1
// while permitting explicit optional ?tenant_id= for role_id = 99.
func resolveIntegrationTenantScope(c *gin.Context) (*int64, bool) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		return nil, false
	}
	if claims.IsDeveloper() {
		if raw := strings.TrimSpace(c.Query("tenant_id")); raw != "" {
			if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
				return &parsed, true
			}
		}
		return nil, true
	}
	if claims.TenantID != nil && *claims.TenantID > 0 {
		tid := *claims.TenantID
		return &tid, true
	}
	return nil, false
}

// ListClients handles GET /api/v1/backoffice/integrations/clients (role_id IN (1, 99)).
func (h *IntegrationHandler) ListClients(c *gin.Context) {
	tenantFilter, ok := resolveIntegrationTenantScope(c)
	if !ok {
		respondError(c, http.StatusForbidden, "TENANT_SCOPE_REQUIRED", "akun belum terikat ke tenant_id")
		return
	}
	items, err := h.repo.ListClients(c.Request.Context(), tenantFilter)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// CreateClient handles POST /api/v1/backoffice/integrations/clients (role_id IN (1, 99)).
func (h *IntegrationHandler) CreateClient(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	var req domain.IntegrationClientCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	// Non-developer Administrator (role_id = 1) is strictly bound to their own tenant_id
	if !claims.IsDeveloper() {
		if claims.TenantID == nil || *claims.TenantID <= 0 {
			respondError(c, http.StatusForbidden, "TENANT_SCOPE_REQUIRED", "akun Administrator belum terikat ke tenant_id")
			return
		}
		req.TenantID = *claims.TenantID
	} else if req.TenantID <= 0 && claims.TenantID != nil {
		req.TenantID = *claims.TenantID
	}

	res, err := h.repo.CreateClient(c.Request.Context(), req, claims.UserName)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}

// ToggleClient handles PATCH /api/v1/backoffice/integrations/clients/:id/toggle (role_id IN (1, 99)).
func (h *IntegrationHandler) ToggleClient(c *gin.Context) {
	tenantFilter, ok := resolveIntegrationTenantScope(c)
	if !ok {
		respondError(c, http.StatusForbidden, "TENANT_SCOPE_REQUIRED", "akun belum terikat ke tenant_id")
		return
	}
	clientID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || clientID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "client_id tidak valid")
		return
	}
	var body struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	updated, err := h.repo.ToggleClient(c.Request.Context(), clientID, tenantFilter, body.IsActive)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, updated)
}

// ListLogs handles GET /api/v1/backoffice/integrations/logs (role_id IN (1, 99)).
func (h *IntegrationHandler) ListLogs(c *gin.Context) {
	tenantFilter, ok := resolveIntegrationTenantScope(c)
	if !ok {
		respondError(c, http.StatusForbidden, "TENANT_SCOPE_REQUIRED", "akun belum terikat ke tenant_id")
		return
	}
	limit, _ := strconv.Atoi(strings.TrimSpace(c.Query("limit")))
	items, err := h.repo.ListLogs(c.Request.Context(), tenantFilter, limit)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func resolveRequestedTenantID(c *gin.Context, bodyTenantID int64) (int64, bool) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		return 0, false
	}
	if claims.IsDeveloper() {
		if bodyTenantID > 0 {
			return bodyTenantID, true
		}
		if raw := strings.TrimSpace(c.Query("tenant_id")); raw != "" {
			if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
				return parsed, true
			}
		}
		if claims.TenantID != nil && *claims.TenantID > 0 {
			return *claims.TenantID, true
		}
		return 0, true // connector resolves default active tenant_id
	}
	if claims.TenantID != nil && *claims.TenantID > 0 {
		return *claims.TenantID, true
	}
	return 0, false
}

// GetHRISConfig handles GET /api/v1/backoffice/integrations/hris-config (role_id IN (1, 99)).
func (h *IntegrationHandler) GetHRISConfig(c *gin.Context) {
	if h.connector == nil {
		respondError(c, http.StatusServiceUnavailable, "CONNECTOR_UNAVAILABLE", "HRIS connector service tidak aktif")
		return
	}
	tid, ok := resolveRequestedTenantID(c, 0)
	if !ok {
		respondError(c, http.StatusForbidden, "TENANT_SCOPE_REQUIRED", "akun belum terikat ke tenant_id")
		return
	}
	cfg, err := h.connector.GetConfig(c.Request.Context(), tid)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// SaveHRISConfig handles POST /api/v1/backoffice/integrations/hris-config (role_id IN (1, 99)).
func (h *IntegrationHandler) SaveHRISConfig(c *gin.Context) {
	if h.connector == nil {
		respondError(c, http.StatusServiceUnavailable, "CONNECTOR_UNAVAILABLE", "HRIS connector service tidak aktif")
		return
	}
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	var req domain.HRISConnectorConfigInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	tid, okScope := resolveRequestedTenantID(c, req.TenantID)
	if !okScope {
		respondError(c, http.StatusForbidden, "TENANT_SCOPE_REQUIRED", "akun belum terikat ke tenant_id")
		return
	}
	req.TenantID = tid
	saved, err := h.connector.SaveConfig(c.Request.Context(), req, claims.UserName)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// TestHRISConnection handles POST /api/v1/backoffice/integrations/hris-config/test (role_id IN (1, 99)).
func (h *IntegrationHandler) TestHRISConnection(c *gin.Context) {
	if h.connector == nil {
		respondError(c, http.StatusServiceUnavailable, "CONNECTOR_UNAVAILABLE", "HRIS connector service tidak aktif")
		return
	}
	var req domain.HRISConnectorConfigInput
	_ = c.ShouldBindJSON(&req)
	tid, okScope := resolveRequestedTenantID(c, req.TenantID)
	if !okScope {
		respondError(c, http.StatusForbidden, "TENANT_SCOPE_REQUIRED", "akun belum terikat ke tenant_id")
		return
	}
	res, err := h.connector.TestConnection(c.Request.Context(), tid, &req)
	if err != nil {
		respondError(c, http.StatusBadRequest, "HRIS_CONNECTION_FAILED", err.Error())
		return
	}
	respondOK(c, res)
}

// RunHRISSyncNow handles POST /api/v1/backoffice/integrations/hris-config/sync-now (role_id IN (1, 99)).
func (h *IntegrationHandler) RunHRISSyncNow(c *gin.Context) {
	if h.connector == nil {
		respondError(c, http.StatusServiceUnavailable, "CONNECTOR_UNAVAILABLE", "HRIS connector service tidak aktif")
		return
	}
	var req domain.HRISRunSyncInput
	_ = c.ShouldBindJSON(&req)
	tid, okScope := resolveRequestedTenantID(c, req.TenantID)
	if !okScope {
		respondError(c, http.StatusForbidden, "TENANT_SCOPE_REQUIRED", "akun belum terikat ke tenant_id")
		return
	}
	summary, err := h.connector.RunSyncNow(c.Request.Context(), tid, req.SyncMode, req.SinceMinutes)
	if err != nil {
		respondError(c, http.StatusBadRequest, "HRIS_SYNC_FAILED", err.Error())
		return
	}
	respondOK(c, summary)
}
