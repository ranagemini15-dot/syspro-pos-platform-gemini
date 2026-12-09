package handler

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *BackofficeHandler) PreviewPaketAssembly(c *gin.Context) {
	code := strings.TrimSpace(c.Param("code"))
	if code == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_paket wajib diisi")
		return
	}
	var req domain.PaketAssemblyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.PreviewPaketAssembly(c.Request.Context(), code, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ExecutePaketAssembly(c *gin.Context) {
	code := strings.TrimSpace(c.Param("code"))
	if code == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_paket wajib diisi")
		return
	}
	var req domain.PaketAssemblyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	res, err := h.repo.ExecutePaketAssembly(c.Request.Context(), code, req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, res)
}

func (h *BackofficeHandler) ListPaketAssemblies(c *gin.Context) {
	limit := parseIntQuery(c, "limit", 60)
	items, err := h.repo.ListPaketAssemblies(
		c.Request.Context(),
		c.Query("kode_paket"),
		c.Query("kode_cabang"),
		limit,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}
