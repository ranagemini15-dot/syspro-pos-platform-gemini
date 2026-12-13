package handler

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *AccountingHandler) ListProductLines(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	inc := strings.EqualFold(strings.TrimSpace(c.Query("include_inactive")), "true")
	items, err := h.svc.ListProductLines(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), inc)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) UpsertProductLine(c *gin.Context) {
	var req domain.AccProductLineUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.UpsertProductLine(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) BulkAssignProductLine(c *gin.Context) {
	var req domain.AccProductLineBulkAssignInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.BulkAssignProductLine(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
