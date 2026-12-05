package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *SessionHandler) ListShiftMonitor(c *gin.Context) {
	res, err := h.sessionService.ListShiftMonitor(
		c.Request.Context(),
		c.Query("tgl_awal"),
		c.Query("tgl_akhir"),
		c.Query("kode_cabang"),
		c.Query("status"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *SessionHandler) ForceCloseShift(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	sessionID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || sessionID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "session id must be a positive integer")
		return
	}
	var req domain.ForceCloseShiftInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.sessionService.ForceCloseShift(c.Request.Context(), sessionID, claims, req)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *SessionHandler) GetStoreEODPreview(c *gin.Context) {
	res, err := h.sessionService.GetStoreEODPreview(
		c.Request.Context(),
		c.Query("kode_cabang"),
		c.Query("business_date"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *SessionHandler) FinalizeStoreEOD(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	var req domain.StoreEODFinalizeInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.sessionService.FinalizeStoreEOD(c.Request.Context(), claims, req)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondCreated(c, res)
}

func (h *SessionHandler) ListStoreEODHistory(c *gin.Context) {
	items, err := h.sessionService.ListStoreEODHistory(
		c.Request.Context(),
		c.Query("tgl_awal"),
		c.Query("tgl_akhir"),
		c.Query("kode_cabang"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}
