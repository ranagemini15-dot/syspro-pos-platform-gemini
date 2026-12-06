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

// =========================================================================
// SUPPLIER PORTAL: PAPERLESS PO ACKNOWLEDGE, ASN / e-SURAT JALAN, & GRN DETAIL
// =========================================================================

func claimTenantID(claims *domain.AuthClaims) int64 {
	if claims != nil && claims.TenantID != nil {
		return *claims.TenantID
	}
	return 0
}

// GetSupplierPortalPODetail serves GET /api/v1/supplier/orders/po/:id
func (h *BackofficeHandler) GetSupplierPortalPODetail(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "po_id tidak valid")
		return
	}
	po, err := h.repo.GetSupplierPODetail(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, po)
}

// AcknowledgeSupplierPortalPO serves POST /api/v1/supplier/orders/po/:id/acknowledge
func (h *BackofficeHandler) AcknowledgeSupplierPortalPO(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "po_id tidak valid")
		return
	}
	var req domain.POAcknowledgeInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := claims.UserName
	if strings.TrimSpace(actor) == "" {
		actor = claims.SupplierCode
	}
	po, err := h.repo.AcknowledgeSupplierPO(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, id, req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, po)
}

// ListSupplierPortalASNs serves GET /api/v1/supplier/asns
func (h *BackofficeHandler) ListSupplierPortalASNs(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	items, err := h.repo.ListSupplierASNs(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, c.Query("q"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GetSupplierPortalASN serves GET /api/v1/supplier/asns/:id
func (h *BackofficeHandler) GetSupplierPortalASN(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "asn_id tidak valid")
		return
	}
	asn, err := h.repo.GetSupplierASN(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, asn)
}

// CreateSupplierPortalASN serves POST /api/v1/supplier/asns
func (h *BackofficeHandler) CreateSupplierPortalASN(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	var req domain.ASNCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := claims.UserName
	if strings.TrimSpace(actor) == "" {
		actor = claims.SupplierCode
	}
	asn, err := h.repo.CreateSupplierASN(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, asn)
}

// CancelSupplierPortalASN serves POST /api/v1/supplier/asns/:id/cancel
func (h *BackofficeHandler) CancelSupplierPortalASN(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "asn_id tidak valid")
		return
	}
	asn, err := h.repo.CancelSupplierASN(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, id, claims.UserName)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, asn)
}

// GetSupplierPortalGRNDetail serves GET /api/v1/supplier/orders/grn/:id
func (h *BackofficeHandler) GetSupplierPortalGRNDetail(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "grn_id tidak valid")
		return
	}
	grn, err := h.repo.GetSupplierGRNDetail(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, grn)
}

// =========================================================================
// BACKOFFICE WAREHOUSE: SCAN QR ASN TO RECEIVE GRN & UPLOAD DISCREPANCY PHOTO
// =========================================================================

// ListBackofficeASNs serves GET /api/v1/backoffice/scm/asns
func (h *BackofficeHandler) ListBackofficeASNs(c *gin.Context) {
	items, err := h.repo.ListBackofficeASNs(
		c.Request.Context(),
		c.Query("status"),
		c.Query("kode_suplier"),
		c.Query("q"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// LookupBackofficeASN serves GET /api/v1/backoffice/scm/asns/lookup?code=...
func (h *BackofficeHandler) LookupBackofficeASN(c *gin.Context) {
	code := strings.TrimSpace(c.Query("code"))
	asn, err := h.repo.LookupASNByCode(c.Request.Context(), code)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, asn)
}

// UploadGRNDiscrepancyPhoto serves POST /api/v1/backoffice/scm/grn/discrepancy-photo
func (h *BackofficeHandler) UploadGRNDiscrepancyPhoto(c *gin.Context) {
	file, err := c.FormFile("photo")
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_FILE", "File foto bukti (field 'photo') wajib dipilih")
		return
	}
	if file.Size > 5*1024*1024 {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "Ukuran foto bukti maksimal 5 MB")
		return
	}
	ext := strings.ToLower(filepath.Ext(file.Filename))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp":
	default:
		respondError(c, http.StatusBadRequest, "UNSUPPORTED_FORMAT", "Format foto harus JPG, PNG, atau WEBP")
		return
	}

	uploadDir := filepath.Join(UploadBaseDir(), "grn-discrepancy")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "Gagal menyiapkan folder uploads/grn-discrepancy")
		return
	}
	filename := fmt.Sprintf("disc-%d%s", time.Now().UnixNano(), ext)
	dst := filepath.Join(uploadDir, filename)
	if err := c.SaveUploadedFile(file, dst); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_SAVE_ERROR", "Gagal menyimpan foto bukti selisih")
		return
	}
	respondOK(c, gin.H{"photo_url": "/uploads/grn-discrepancy/" + filename})
}
