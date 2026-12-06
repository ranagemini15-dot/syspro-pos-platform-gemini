package handler

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// GetPublicBranding handles GET /api/v1/branding (public endpoint for LoginPage & PWA shell).
func (h *BackofficeHandler) GetPublicBranding(c *gin.Context) {
	var tenantID int64
	if raw := strings.TrimSpace(c.Query("tenant_id")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			tenantID = parsed
		}
	}
	tenantCode := strings.TrimSpace(c.Query("tenant_code"))

	branding, err := h.repo.GetTenantBranding(c.Request.Context(), tenantID, tenantCode)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, branding)
}

// GetSessionBranding handles GET /api/v1/pos/branding (JWT-authenticated; resolves user's tenant).
func (h *BackofficeHandler) GetSessionBranding(c *gin.Context) {
	var tenantID int64
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && claims.TenantID != nil && *claims.TenantID > 0 {
		tenantID = *claims.TenantID
	}
	branding, err := h.repo.GetTenantBranding(c.Request.Context(), tenantID, "")
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, branding)
}

func canManageTenantBranding(c *gin.Context, targetTenantID int64) (string, bool) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return "", false
	}
	// Super Developer (role_id = 99) can manage any tenant; Admin (role_id = 1) strictly own tenant only.
	if !claims.IsDeveloper() {
		if claims.TenantID == nil || *claims.TenantID <= 0 || *claims.TenantID != targetTenantID {
			respondError(c, http.StatusForbidden, "FORBIDDEN", "Administrator hanya dapat mengubah branding untuk tenant miliknya sendiri")
			return "", false
		}
	}
	return claims.UserName, true
}

// UpdateTenantBranding handles PUT /api/v1/backoffice/org/tenants/:id/branding.
func (h *BackofficeHandler) UpdateTenantBranding(c *gin.Context) {
	tenantID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || tenantID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "tenant_id tidak valid")
		return
	}
	actor, allowed := canManageTenantBranding(c, tenantID)
	if !allowed {
		return
	}

	var req domain.TenantBrandingUpdateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	updated, err := h.repo.UpdateTenantBranding(c.Request.Context(), tenantID, req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, updated)
}

func saveBrandingLogoFile(c *gin.Context, prefix string, id int64) (string, bool) {
	fileHeader, err := c.FormFile("logo")
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_FILE", "file logo (field 'logo') wajib dipilih")
		return "", false
	}
	if fileHeader.Size <= 0 || fileHeader.Size > 2*1024*1024 {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "ukuran file logo maksimal 2 MB")
		return "", false
	}

	ext := strings.ToLower(filepath.Ext(fileHeader.Filename))
	switch ext {
	case ".png", ".jpg", ".jpeg", ".webp", ".svg":
	default:
		respondError(c, http.StatusBadRequest, "UNSUPPORTED_TYPE", "format logo harus PNG, JPG, WEBP, atau SVG")
		return "", false
	}

	uploadDir := filepath.Join(UploadBaseDir(), "branding")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "gagal membuat folder uploads/branding")
		return "", false
	}

	filename := fmt.Sprintf("%s_%d_%d%s", prefix, id, time.Now().UnixMilli(), ext)
	dstPath := filepath.Join(uploadDir, filename)
	if err := c.SaveUploadedFile(fileHeader, dstPath); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_SAVE_ERROR", "gagal menyimpan file logo")
		return "", false
	}
	return "/uploads/branding/" + filename, true
}

// UploadTenantLogo handles POST /api/v1/backoffice/org/tenants/:id/logo (multipart field "logo").
func (h *BackofficeHandler) UploadTenantLogo(c *gin.Context) {
	tenantID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || tenantID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "tenant_id tidak valid")
		return
	}
	actor, allowed := canManageTenantBranding(c, tenantID)
	if !allowed {
		return
	}

	publicURL, ok := saveBrandingLogoFile(c, "tenant", tenantID)
	if !ok {
		return
	}
	updated, err := h.repo.UpdateTenantLogoURL(c.Request.Context(), tenantID, publicURL, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, updated)
}

// UploadEntityLogo handles POST /api/v1/backoffice/org/entities/:id/logo (multipart field "logo").
func (h *BackofficeHandler) UploadEntityLogo(c *gin.Context) {
	entityID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || entityID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "entity_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}

	publicURL, ok := saveBrandingLogoFile(c, "entity", entityID)
	if !ok {
		return
	}
	savedURL, err := h.repo.UpdateEntityLogoURL(c.Request.Context(), entityID, publicURL, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"entity_id": entityID, "logo_url": savedURL})
}

// UploadOutletLogo handles POST /api/v1/backoffice/outlets/:id/logo (multipart field "logo").
func (h *BackofficeHandler) UploadOutletLogo(c *gin.Context) {
	outletID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || outletID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "outlet_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}

	publicURL, ok := saveBrandingLogoFile(c, "outlet", outletID)
	if !ok {
		return
	}
	savedURL, err := h.repo.UpdateOutletLogoURL(c.Request.Context(), outletID, publicURL, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"outlet_id": outletID, "logo_url": savedURL})
}

// UploadBranchLogo handles POST /api/v1/backoffice/org/branches/:id/logo (multipart field "logo").
func (h *BackofficeHandler) UploadBranchLogo(c *gin.Context) {
	branchID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || branchID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "branch_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil {
		actor = claims.UserName
	}

	publicURL, ok := saveBrandingLogoFile(c, "branch", branchID)
	if !ok {
		return
	}
	savedURL, err := h.repo.UpdateBranchLogoURL(c.Request.Context(), branchID, publicURL, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"branch_id": branchID, "logo_url": savedURL})
}

// ListOrgAddresses handles GET /api/v1/backoffice/org/addresses.
func (h *BackofficeHandler) ListOrgAddresses(c *gin.Context) {
	ownerLevel := strings.TrimSpace(c.Query("owner_level"))
	ownerID, _ := strconv.ParseInt(strings.TrimSpace(c.Query("owner_id")), 10, 64)
	items, err := h.repo.ListOrgAddresses(c.Request.Context(), ownerLevel, ownerID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertOrgAddress handles POST /api/v1/backoffice/org/addresses.
func (h *BackofficeHandler) UpsertOrgAddress(c *gin.Context) {
	var req domain.OrgAddressUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	saved, err := h.repo.UpsertOrgAddress(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// DeleteOrgAddress handles DELETE /api/v1/backoffice/org/addresses/:id.
func (h *BackofficeHandler) DeleteOrgAddress(c *gin.Context) {
	addrID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || addrID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "address_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	if err := h.repo.DeleteOrgAddress(c.Request.Context(), addrID, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"address_id": addrID, "deleted": true})
}
