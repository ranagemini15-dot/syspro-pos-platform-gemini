package handler

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// ListDocumentTemplates handles GET /api/v1/backoffice/document-templates.
// Accessible to all authenticated backoffice roles (read-only, strictly tenant-scoped)
// so PrintDocumentViewer automatically applies customized layouts across all modules.
func (h *BackofficeHandler) ListDocumentTemplates(c *gin.Context) {
	items, err := h.repo.ListDocumentTemplates(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertDocumentTemplate handles PUT /api/v1/backoffice/document-templates/:docType.
func (h *BackofficeHandler) UpsertDocumentTemplate(c *gin.Context) {
	docType := strings.TrimSpace(c.Param("docType"))
	var req domain.DocumentTemplateUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_JSON", "payload template dokumen tidak valid")
		return
	}
	if docType != "" {
		req.DocType = docType
	}
	actor := "admin"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	saved, err := h.repo.UpsertDocumentTemplate(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// ResetDocumentTemplate handles DELETE /api/v1/backoffice/document-templates/:docType.
// Removes the tenant customization so the document reverts 100% back to its factory baseline template.
func (h *BackofficeHandler) ResetDocumentTemplate(c *gin.Context) {
	docType := strings.TrimSpace(c.Param("docType"))
	if docType == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "docType wajib diisi")
		return
	}
	if err := h.repo.ResetDocumentTemplate(c.Request.Context(), docType); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"reverted": true, "doc_type": strings.ToUpper(docType)})
}
