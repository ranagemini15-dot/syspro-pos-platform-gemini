package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func parseOptionalInt64Query(c *gin.Context, key string) *int64 {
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

// ListWarehouses handles GET /api/v1/backoffice/warehouses.
func (h *BackofficeHandler) ListWarehouses(c *gin.Context) {
	includeInactive := strings.EqualFold(strings.TrimSpace(c.Query("include_inactive")), "true") ||
		strings.TrimSpace(c.Query("include_inactive")) == "1"

	items, err := h.repo.ListWarehouses(c.Request.Context(), domain.WarehouseFilter{
		EntityID:        parseOptionalInt64Query(c, "entity_id"),
		BranchID:        parseOptionalInt64Query(c, "branch_id"),
		OutletID:        parseOptionalInt64Query(c, "outlet_id"),
		WarehouseType:   c.Query("warehouse_type"),
		Search:          c.Query("q"),
		IncludeInactive: includeInactive,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertWarehouse handles POST /api/v1/backoffice/warehouses.
func (h *BackofficeHandler) UpsertWarehouse(c *gin.Context) {
	var req domain.WarehouseUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := "SYSTEM"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	saved, err := h.repo.UpsertWarehouse(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// SetWarehouseStatus handles PATCH /api/v1/backoffice/warehouses/:id/status.
func (h *BackofficeHandler) SetWarehouseStatus(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "warehouse_id tidak valid")
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := "SYSTEM"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	if err := h.repo.SetWarehouseStatus(c.Request.Context(), id, req.IsActive, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"warehouse_id": id, "is_active": req.IsActive})
}

// ListWarehouseLocations handles GET /api/v1/backoffice/warehouses/:id/locations.
func (h *BackofficeHandler) ListWarehouseLocations(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "warehouse_id tidak valid")
		return
	}
	includeInactive := strings.EqualFold(strings.TrimSpace(c.Query("include_inactive")), "true") ||
		strings.TrimSpace(c.Query("include_inactive")) == "1"

	items, err := h.repo.ListWarehouseLocations(c.Request.Context(), id, includeInactive)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertWarehouseLocation handles POST /api/v1/backoffice/warehouses/:id/locations.
func (h *BackofficeHandler) UpsertWarehouseLocation(c *gin.Context) {
	whID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || whID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "warehouse_id tidak valid")
		return
	}
	var req domain.WarehouseLocationUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	req.WarehouseID = whID
	actor := "SYSTEM"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	saved, err := h.repo.UpsertWarehouseLocation(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// SetWarehouseLocationStatus handles PATCH /api/v1/backoffice/warehouse-locations/:id/status.
func (h *BackofficeHandler) SetWarehouseLocationStatus(c *gin.Context) {
	locID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || locID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "location_id tidak valid")
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := "SYSTEM"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	if err := h.repo.SetWarehouseLocationStatus(c.Request.Context(), locID, req.IsActive, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"location_id": locID, "is_active": req.IsActive})
}

// DeleteWarehouseLocation handles DELETE /api/v1/backoffice/warehouse-locations/:id.
func (h *BackofficeHandler) DeleteWarehouseLocation(c *gin.Context) {
	locID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || locID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "location_id tidak valid")
		return
	}
	if err := h.repo.DeleteWarehouseLocation(c.Request.Context(), locID); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted": true, "location_id": locID})
}
