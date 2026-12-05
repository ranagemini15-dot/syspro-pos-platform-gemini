package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type SessionHandler struct {
	sessionService *service.SessionService
}

func NewSessionHandler(sessionService *service.SessionService) *SessionHandler {
	return &SessionHandler{sessionService: sessionService}
}

func respondShiftGuardOrError(c *gin.Context, err error) {
	var guardErr *domain.ShiftCloseGuardError
	if errors.As(err, &guardErr) {
		c.JSON(http.StatusConflict, gin.H{
			"error":   guardErr.Code,
			"message": guardErr.Message,
			"details": guardErr,
			"data":    guardErr,
		})
		return
	}
	handleDomainError(c, err)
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
		respondShiftGuardOrError(c, err)
		return
	}

	respondOK(c, info)
}

type openSessionRequest struct {
	KodeCabang           string                     `json:"kode_cabang" binding:"required"`
	ModalAwal            float64                    `json:"modal_awal"`
	OpeningDenominations []domain.ShiftDenomination `json:"opening_denominations"`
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
		KodeCabang:           req.KodeCabang,
		ModalAwal:            req.ModalAwal,
		OpeningDenominations: req.OpeningDenominations,
	})
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}

	respondCreated(c, session)
}

type closeSessionRequest struct {
	IDSesi                int64                              `json:"id_sesi"`
	KodeCabang            string                             `json:"kode_cabang"`
	TotalUangFisik        float64                            `json:"total_uang_fisik"`
	ClosingDenominations  []domain.ShiftDenomination         `json:"closing_denominations"`
	VarianceReason        string                             `json:"variance_reason"`
	SupervisorPIN         string                             `json:"supervisor_pin"`
	RetainedFloat         float64                            `json:"retained_float"`
	ForceIgnoreHeld       bool                               `json:"force_ignore_held"`
	NonCashReconciliation []domain.NonCashReconciliationItem `json:"non_cash_reconciliation"`
}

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
		IDSesi:                sessionID,
		KodeCabang:            req.KodeCabang,
		TotalUangFisik:        req.TotalUangFisik,
		ClosingDenominations:  req.ClosingDenominations,
		VarianceReason:        req.VarianceReason,
		SupervisorPIN:         req.SupervisorPIN,
		RetainedFloat:         req.RetainedFloat,
		ForceIgnoreHeld:       req.ForceIgnoreHeld,
		NonCashReconciliation: req.NonCashReconciliation,
	})
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}

	respondOK(c, result)
}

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
		IDSesi:                req.IDSesi,
		KodeCabang:            req.KodeCabang,
		TotalUangFisik:        req.TotalUangFisik,
		ClosingDenominations:  req.ClosingDenominations,
		VarianceReason:        req.VarianceReason,
		SupervisorPIN:         req.SupervisorPIN,
		RetainedFloat:         req.RetainedFloat,
		ForceIgnoreHeld:       req.ForceIgnoreHeld,
		NonCashReconciliation: req.NonCashReconciliation,
	})
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}

	respondOK(c, result)
}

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
	canViewSystem := claims.IsSuperAdmin ||
		(claims.RoleID != nil && (*claims.RoleID == domain.RoleIDAdmin || *claims.RoleID == domain.RoleIDDeveloper)) ||
		claims.HasPermission(domain.PermManageUsers) ||
		claims.HasPermission(domain.PermEditTransaction)
	res, err := h.sessionService.GetShiftSummaryWithBlindPolicy(c.Request.Context(), claims.UserID, kodeCabang, canViewSystem)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondOK(c, res)
}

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
	row, err := h.sessionService.RecordCashFlowWithActor(c.Request.Context(), claims, req)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondCreated(c, row)
}
