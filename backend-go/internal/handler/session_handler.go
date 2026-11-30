package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type SessionHandler struct {
	sessionService *service.SessionService
}

func NewSessionHandler(sessionService *service.SessionService) *SessionHandler {
	return &SessionHandler{sessionService: sessionService}
}

func (h *SessionHandler) GetActive(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}

	kodeCabang := strings.TrimSpace(c.Query("kode_cabang"))
	var outletID *int64
	if rawOutletID := strings.TrimSpace(c.Query("outlet_id")); rawOutletID != "" {
		parsed, err := strconv.ParseInt(rawOutletID, 10, 64)
		if err != nil || parsed <= 0 {
			respondError(c, http.StatusBadRequest, "INVALID_QUERY", "outlet_id must be a positive integer")
			return
		}
		outletID = &parsed
	}

	info, err := h.sessionService.GetActiveSession(c.Request.Context(), claims.UserID, kodeCabang, outletID)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, info)
}

type openSessionRequest struct {
	KodeCabang string  `json:"kode_cabang" binding:"required"`
	ModalAwal  float64 `json:"modal_awal"`
}

func (h *SessionHandler) Open(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}

	var req openSessionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	session, err := h.sessionService.OpenSession(c.Request.Context(), claims.UserID, service.OpenSessionInput{
		KodeCabang: req.KodeCabang,
		ModalAwal:  req.ModalAwal,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondCreated(c, session)
}

type closeSessionRequest struct {
	IDSesi         int64   `json:"id_sesi"`
	KodeCabang     string  `json:"kode_cabang"`
	TotalUangFisik float64 `json:"total_uang_fisik"`
}

// Close closes a specific cashier session identified by path param :id (POST /api/v1/sessions/:id/close).
func (h *SessionHandler) Close(c *gin.Context) {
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

	var req closeSessionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	result, err := h.sessionService.CloseSession(c.Request.Context(), sessionID, claims, service.CloseSessionInput{
		IDSesi:         sessionID,
		KodeCabang:     req.KodeCabang,
		TotalUangFisik: req.TotalUangFisik,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, result)
}

// CloseCurrent closes a session via POST /api/v1/pos/session/close using either id_sesi or kode_cabang in JSON body (Blueprint §5).
func (h *SessionHandler) CloseCurrent(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}

	var req closeSessionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	result, err := h.sessionService.CloseSession(c.Request.Context(), req.IDSesi, claims, service.CloseSessionInput{
		IDSesi:         req.IDSesi,
		KodeCabang:     req.KodeCabang,
		TotalUangFisik: req.TotalUangFisik,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, result)
}

// Summary handles GET /api/v1/pos/session/summary?kode_cabang=... (live X-Report + t_arus_kas cash flows).
func (h *SessionHandler) Summary(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	kodeCabang := strings.TrimSpace(c.Query("kode_cabang"))
	if kodeCabang == "" {
		respondError(c, http.StatusBadRequest, "INVALID_QUERY", "kode_cabang is required")
		return
	}
	res, err := h.sessionService.GetShiftSummary(c.Request.Context(), claims.UserID, kodeCabang)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// RecordCashFlow handles POST /api/v1/pos/session/cash-flow (Kas Masuk / Kas Keluar / Petty Cash / Cash Drop).
func (h *SessionHandler) RecordCashFlow(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	var req service.ShiftCashFlowInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	row, err := h.sessionService.RecordCashFlow(c.Request.Context(), claims.UserID, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, row)
}
