package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// --- Backoffice Admin Handlers for B2B Supplier Portal Accounts ---

func (h *BackofficeHandler) ListSupplierPortalAccounts(c *gin.Context) {
	kode := strings.TrimSpace(c.Param("kode"))
	items, err := h.repo.ListSupplierPortalAccounts(c.Request.Context(), kode)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertSupplierPortalAccount(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.SupplierPortalAccountUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if strings.TrimSpace(req.SupplierCode) == "" {
		req.SupplierCode = strings.TrimSpace(c.Param("kode"))
	}
	item, err := h.repo.UpsertSupplierPortalAccount(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

func (h *BackofficeHandler) SetSupplierPortalAccountStatus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "user_id tidak valid")
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.SetSupplierPortalAccountActive(c.Request.Context(), id, req.IsActive, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"user_id": id, "is_active": req.IsActive})
}

func (h *BackofficeHandler) ResetSupplierPortalPassword(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "user_id tidak valid")
		return
	}
	var req struct {
		Password string `json:"password" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.ResetSupplierPortalPassword(c.Request.Context(), id, req.Password, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"user_id": id, "reset": true})
}

// --- Hard-Scoped B2B Supplier Portal Endpoints (/api/v1/supplier/*) ---

func supplierScopeFromClaims(c *gin.Context) (tenantID int64, supplierCode, subRole string, ok bool) {
	claims, exists := middleware.GetAuthClaims(c)
	if !exists || !claims.IsSupplier() || strings.TrimSpace(claims.SupplierCode) == "" {
		return 0, "", "", false
	}
	if claims.TenantID != nil {
		tenantID = *claims.TenantID
	}
	return tenantID, strings.TrimSpace(claims.SupplierCode), strings.TrimSpace(claims.SupplierSubRole), true
}

func (h *BackofficeHandler) GetSupplierPortalOverview(c *gin.Context) {
	tid, supCode, subRole, ok := supplierScopeFromClaims(c)
	if !ok {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "akses khusus Portal B2B Supplier")
		return
	}
	res, err := h.repo.GetSupplierPortalOverview(
		c.Request.Context(),
		tid, supCode, subRole,
		strings.TrimSpace(c.Query("start_date")),
		strings.TrimSpace(c.Query("end_date")),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ListSupplierPortalStock(c *gin.Context) {
	tid, supCode, subRole, ok := supplierScopeFromClaims(c)
	if !ok {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "akses khusus Portal B2B Supplier")
		return
	}
	items, err := h.repo.ListSupplierPortalStock(
		c.Request.Context(),
		tid, supCode, subRole,
		strings.TrimSpace(c.Query("search")),
		strings.TrimSpace(c.Query("status")),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ListSupplierPortalSales(c *gin.Context) {
	tid, supCode, subRole, ok := supplierScopeFromClaims(c)
	if !ok {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "akses khusus Portal B2B Supplier")
		return
	}
	res, err := h.repo.ListSupplierPortalSales(
		c.Request.Context(),
		tid, supCode, subRole,
		strings.TrimSpace(c.Query("start_date")),
		strings.TrimSpace(c.Query("end_date")),
		strings.TrimSpace(c.Query("mode")),
		strings.TrimSpace(c.Query("settlement_filter")),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ListSupplierPortalOrders(c *gin.Context) {
	tid, supCode, subRole, ok := supplierScopeFromClaims(c)
	if !ok {
		respondError(c, http.StatusForbidden, "FORBIDDEN", "akses khusus Portal B2B Supplier")
		return
	}
	res, err := h.repo.ListSupplierPortalOrders(c.Request.Context(), tid, supCode, subRole)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
