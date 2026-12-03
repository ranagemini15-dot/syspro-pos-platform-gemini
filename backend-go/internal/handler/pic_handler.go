package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *BackofficeHandler) ListPICs(c *gin.Context) {
	onlyActive := strings.EqualFold(strings.TrimSpace(c.Query("only_active")), "true")
	items, err := h.repo.ListPICs(
		c.Request.Context(),
		c.Query("q"),
		c.Query("pic_type"),
		onlyActive,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertPIC(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}

	var req domain.PICUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	item, err := h.repo.UpsertPIC(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	h.repo.RecordAuditLog(
		c.Request.Context(),
		actor,
		"UPSERT_PIC",
		"t_sales",
		strconv.FormatInt(item.SalesID, 10),
		nil,
		item,
		c.ClientIP(),
		"Simpan Master PIC Event / Pembawa Rombongan",
	)
	respondOK(c, item)
}

func (h *BackofficeHandler) SetPICStatus(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}

	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "invalid sales_id")
		return
	}

	var req domain.PICStatusInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	if err := h.repo.SetPICStatus(c.Request.Context(), id, req.IsActive); err != nil {
		handleDomainError(c, err)
		return
	}

	h.repo.RecordAuditLog(
		c.Request.Context(),
		actor,
		"SET_PIC_STATUS",
		"t_sales",
		strconv.FormatInt(id, 10),
		nil,
		req,
		c.ClientIP(),
		"Ubah status aktif PIC Event",
	)
	respondOK(c, gin.H{"sales_id": id, "is_active": req.IsActive})
}
