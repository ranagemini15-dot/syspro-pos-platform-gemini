package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func parseOptInt64Query(c *gin.Context, key string) *int64 {
	raw := strings.TrimSpace(c.Query(key))
	if raw == "" {
		return nil
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || v <= 0 {
		return nil
	}
	return &v
}

// ListActiveLookups handles GET /api/v1/lookups (semua role login untuk dropdown POS/Mobile/Backoffice).
func (h *BackofficeHandler) ListActiveLookups(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	var tenantID *int64
	if claims != nil && !claims.IsDeveloper() {
		tenantID = claims.TenantID
	}
	items, err := h.repo.ListLookups(c.Request.Context(), domain.LookupFilter{
		Category:        c.Query("category"),
		Search:          c.Query("q"),
		IncludeInactive: false,
		TenantID:        tenantID,
		EntityID:        parseOptInt64Query(c, "entity_id"),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// ListLookupCategories handles GET /api/v1/backoffice/lookups/categories.
func (h *BackofficeHandler) ListLookupCategories(c *gin.Context) {
	items, err := h.repo.ListLookupCategories(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// ListBackofficeLookups handles GET /api/v1/backoffice/lookups.
func (h *BackofficeHandler) ListBackofficeLookups(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	var tenantID *int64
	if claims != nil && !claims.IsDeveloper() {
		tenantID = claims.TenantID
	}
	incInactive := strings.EqualFold(strings.TrimSpace(c.Query("include_inactive")), "true")
	items, err := h.repo.ListLookups(c.Request.Context(), domain.LookupFilter{
		Category:        c.Query("category"),
		Search:          c.Query("q"),
		IncludeInactive: incInactive,
		TenantID:        tenantID,
		EntityID:        parseOptInt64Query(c, "entity_id"),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertBackofficeLookup handles POST /api/v1/backoffice/lookups.
func (h *BackofficeHandler) UpsertBackofficeLookup(c *gin.Context) {
	var req domain.LookupUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	res, err := h.repo.UpsertLookup(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// ToggleBackofficeLookup handles PATCH /api/v1/backoffice/lookups/:id/toggle.
func (h *BackofficeHandler) ToggleBackofficeLookup(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "lookup_id tidak valid")
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	res, err := h.repo.ToggleLookupStatus(c.Request.Context(), id, req.IsActive, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// DeleteBackofficeLookup handles DELETE /api/v1/backoffice/lookups/:id.
func (h *BackofficeHandler) DeleteBackofficeLookup(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "lookup_id tidak valid")
		return
	}
	if err := h.repo.DeleteLookup(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted_id": id})
}
