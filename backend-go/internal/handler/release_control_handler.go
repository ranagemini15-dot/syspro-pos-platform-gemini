package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

// ListReleaseCatalog handles GET /api/v1/backoffice/release-scope/catalog?resource_type=...
func (h *BackofficeHandler) ListReleaseCatalog(c *gin.Context) {
	rt := strings.TrimSpace(c.Query("resource_type"))
	if rt == "" {
		rt = "DISCOUNT_RULE"
	}
	items, err := h.repo.ListReleaseControlCatalog(c.Request.Context(), rt)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GetReleaseScopeConfig handles GET /api/v1/backoffice/release-scope?resource_type=...&resource_id=...
func (h *BackofficeHandler) GetReleaseScopeConfig(c *gin.Context) {
	cfg, err := h.repo.GetReleaseScopeConfig(
		c.Request.Context(),
		c.Query("resource_type"),
		c.Query("resource_id"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// SaveReleaseScopeConfig handles PUT /api/v1/backoffice/release-scope
func (h *BackofficeHandler) SaveReleaseScopeConfig(c *gin.Context) {
	var req domain.ReleaseScopeSaveInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	saved, err := h.repo.SaveReleaseScopeConfig(c.Request.Context(), req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// ListPaymentChannelConfigs handles GET /api/v1/backoffice/payment-channels
func (h *BackofficeHandler) ListPaymentChannelConfigs(c *gin.Context) {
	items, err := h.repo.ListPaymentChannelConfigs(
		c.Request.Context(),
		parseOptionalInt64Query(c, "entity_id"),
		parseOptionalInt64Query(c, "branch_id"),
		parseOptionalInt64Query(c, "outlet_id"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertPaymentChannelConfig handles POST /api/v1/backoffice/payment-channels
func (h *BackofficeHandler) UpsertPaymentChannelConfig(c *gin.Context) {
	var req domain.PaymentChannelConfigInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	saved, err := h.repo.UpsertPaymentChannelConfig(c.Request.Context(), req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// DeletePaymentChannelConfig handles DELETE /api/v1/backoffice/payment-channels/:id
func (h *BackofficeHandler) DeletePaymentChannelConfig(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "config_id tidak valid")
		return
	}
	if err := h.repo.DeletePaymentChannelConfig(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted": true, "config_id": id})
}
