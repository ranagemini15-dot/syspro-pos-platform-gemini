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
// BACKOFFICE ADMIN: SUPPLIER SALES CLOSING & ANTI-DOUBLE SETTLEMENT
// =========================================================================

// PreviewSupplierSettlement serves GET /api/v1/backoffice/scm/settlements/preview
func (h *BackofficeHandler) PreviewSupplierSettlement(c *gin.Context) {
	var marginPtr *float64
	if raw := strings.TrimSpace(c.Query("margin_pct")); raw != "" {
		if v, err := strconv.ParseFloat(raw, 64); err == nil {
			marginPtr = &v
		}
	}
	prev, err := h.repo.PreviewSupplierSettlement(
		c.Request.Context(),
		c.Query("kode_suplier"),
		c.Query("period_start"),
		c.Query("period_end"),
		c.Query("calc_basis"),
		marginPtr,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, prev)
}

// ListBackofficeSupplierSettlements serves GET /api/v1/backoffice/scm/settlements
func (h *BackofficeHandler) ListBackofficeSupplierSettlements(c *gin.Context) {
	items, err := h.repo.ListSupplierSettlements(
		c.Request.Context(),
		0,
		c.Query("kode_suplier"),
		c.Query("status"),
		c.Query("q"),
		false,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GetBackofficeSupplierSettlement serves GET /api/v1/backoffice/scm/settlements/:id
func (h *BackofficeHandler) GetBackofficeSupplierSettlement(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "settlement_id tidak valid")
		return
	}
	st, err := h.repo.GetSupplierSettlement(c.Request.Context(), 0, "", id, false)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, st)
}

// CreateSupplierSettlement serves POST /api/v1/backoffice/scm/settlements
func (h *BackofficeHandler) CreateSupplierSettlement(c *gin.Context) {
	var req domain.SupplierSettlementCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	st, err := h.repo.CreateSupplierSettlement(c.Request.Context(), req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, st)
}

// MarkSupplierSettlementPaid serves POST /api/v1/backoffice/scm/settlements/:id/pay
func (h *BackofficeHandler) MarkSupplierSettlementPaid(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "settlement_id tidak valid")
		return
	}
	var req domain.SupplierSettlementPayInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	st, err := h.repo.MarkSupplierSettlementPaid(c.Request.Context(), id, req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, st)
}

// VoidSupplierSettlement serves POST /api/v1/backoffice/scm/settlements/:id/void
func (h *BackofficeHandler) VoidSupplierSettlement(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "settlement_id tidak valid")
		return
	}
	var req domain.SupplierSettlementVoidInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	st, err := h.repo.VoidSupplierSettlement(c.Request.Context(), id, req.VoidReason, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, st)
}

// UploadSettlementPaymentProof serves POST /api/v1/backoffice/scm/settlements/payment-proof
func (h *BackofficeHandler) UploadSettlementPaymentProof(c *gin.Context) {
	file, err := c.FormFile("proof")
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_FILE", "File bukti transfer (field 'proof') wajib dipilih")
		return
	}
	if file.Size > 8*1024*1024 {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "Ukuran file bukti transfer maksimal 8 MB")
		return
	}
	ext := strings.ToLower(filepath.Ext(file.Filename))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp", ".pdf":
	default:
		respondError(c, http.StatusBadRequest, "UNSUPPORTED_FORMAT", "Format bukti transfer harus JPG, PNG, WEBP, atau PDF")
		return
	}

	uploadDir := filepath.Join(UploadBaseDir(), "settlement-proof")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "Gagal menyiapkan folder uploads/settlement-proof")
		return
	}
	filename := fmt.Sprintf("pay-%d%s", time.Now().UnixNano(), ext)
	dst := filepath.Join(uploadDir, filename)
	if err := c.SaveUploadedFile(file, dst); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_SAVE_ERROR", "Gagal menyimpan file bukti transfer")
		return
	}
	respondOK(c, gin.H{"proof_url": "/uploads/settlement-proof/" + filename})
}

// =========================================================================
// SUPPLIER PORTAL: VIEW & CONFIRM CLOSING / SETTLEMENT DOCUMENTS
// =========================================================================

// ListSupplierPortalSettlements serves GET /api/v1/supplier/settlements
func (h *BackofficeHandler) ListSupplierPortalSettlements(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	items, err := h.repo.ListSupplierSettlements(
		c.Request.Context(),
		claimTenantID(claims),
		claims.SupplierCode,
		c.Query("status"),
		c.Query("q"),
		true,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GetSupplierPortalSettlement serves GET /api/v1/supplier/settlements/:id
func (h *BackofficeHandler) GetSupplierPortalSettlement(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "settlement_id tidak valid")
		return
	}
	st, err := h.repo.GetSupplierSettlement(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, id, true)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, st)
}

// ConfirmSupplierPortalSettlement serves POST /api/v1/supplier/settlements/:id/confirm
func (h *BackofficeHandler) ConfirmSupplierPortalSettlement(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok || claims == nil || strings.TrimSpace(claims.SupplierCode) == "" {
		respondError(c, http.StatusForbidden, "SUPPLIER_CONTEXT_MISSING", "Sesi supplier tidak valid")
		return
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "settlement_id tidak valid")
		return
	}
	var req domain.SupplierSettlementConfirmInput
	_ = c.ShouldBindJSON(&req)
	actor := claims.UserName
	if strings.TrimSpace(actor) == "" {
		actor = claims.SupplierCode
	}
	st, err := h.repo.ConfirmSupplierSettlement(c.Request.Context(), claimTenantID(claims), claims.SupplierCode, id, req.Note, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, st)
}
