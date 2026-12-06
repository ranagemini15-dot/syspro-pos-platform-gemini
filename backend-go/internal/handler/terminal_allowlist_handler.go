package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type TerminalAllowlistHandler struct {
	svc *service.TerminalAllowlistService
}

func NewTerminalAllowlistHandler(svc *service.TerminalAllowlistService) *TerminalAllowlistHandler {
	return &TerminalAllowlistHandler{svc: svc}
}

// CheckDevice handles GET /api/v1/auth/device/status?device_id=... (public, pre-login)
func (h *TerminalAllowlistHandler) CheckDevice(c *gin.Context) {
	deviceID := strings.TrimSpace(c.Query("device_id"))
	res, err := h.svc.CheckDevice(c.Request.Context(), deviceID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// EnrollByPIN handles POST /api/v1/auth/device/enroll-pin (public, authorized by 6-digit Supervisor PIN)
func (h *TerminalAllowlistHandler) EnrollByPIN(c *gin.Context) {
	var req domain.EnrollDeviceByPINInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.svc.EnrollBySupervisorPIN(c.Request.Context(), req, c.ClientIP(), c.Request.UserAgent())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// EnrollByCode handles POST /api/v1/auth/device/enroll-code (public, authorized by 6-char Pairing Code)
func (h *TerminalAllowlistHandler) EnrollByCode(c *gin.Context) {
	var req domain.EnrollDeviceByCodeInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.svc.EnrollByPairingCode(c.Request.Context(), req, c.ClientIP(), c.Request.UserAgent())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// GetPolicy handles GET /api/v1/backoffice/device-allowlist/policy (Admin/Developer)
func (h *TerminalAllowlistHandler) GetPolicy(c *gin.Context) {
	res, err := h.svc.GetPolicySummary(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// UpdatePolicy handles PUT /api/v1/backoffice/device-allowlist/policy (Admin/Developer)
func (h *TerminalAllowlistHandler) UpdatePolicy(c *gin.Context) {
	var req struct {
		Mode string `json:"mode" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.svc.UpdatePolicyMode(c.Request.Context(), req.Mode)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// ListDevices handles GET /api/v1/backoffice/device-allowlist/devices (Admin/Developer)
func (h *TerminalAllowlistHandler) ListDevices(c *gin.Context) {
	items, err := h.svc.ListDevices(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// RevokeDevice handles POST /api/v1/backoffice/device-allowlist/devices/:id/revoke
func (h *TerminalAllowlistHandler) RevokeDevice(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "terminal_id tidak valid")
		return
	}
	var req struct {
		Reason string `json:"reason"`
	}
	_ = c.ShouldBindJSON(&req)
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	res, err := h.svc.RevokeDevice(c.Request.Context(), id, actor, req.Reason)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// ReactivateDevice handles POST /api/v1/backoffice/device-allowlist/devices/:id/reactivate
func (h *TerminalAllowlistHandler) ReactivateDevice(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "terminal_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	res, err := h.svc.ReactivateDevice(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// DeleteDevice handles DELETE /api/v1/backoffice/device-allowlist/devices/:id
func (h *TerminalAllowlistHandler) DeleteDevice(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "terminal_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	res, err := h.svc.DeleteDevice(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// PurgeRevokedDevices handles DELETE /api/v1/backoffice/device-allowlist/devices/revoked
func (h *TerminalAllowlistHandler) PurgeRevokedDevices(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	res, err := h.svc.PurgeRevokedDevices(c.Request.Context(), actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// RequireRegisteredPOSDevice enforces Lapis 1 Device Allowlist on POS operational endpoints
// (open shift, checkout, hold) for non-Admin/non-Developer roles (Cashier, Supervisor, Store Manager).
func (h *TerminalAllowlistHandler) RequireRegisteredPOSDevice() gin.HandlerFunc {
	return func(c *gin.Context) {
		if h == nil || h.svc == nil {
			c.Next()
			return
		}
		claims, ok := middleware.GetAuthClaims(c)
		if !ok || claims == nil {
			c.Next()
			return
		}
		deviceID := strings.TrimSpace(c.GetHeader("X-Device-ID"))
		computerName := strings.TrimSpace(c.GetHeader("X-Computer-Name"))
		if err := h.svc.ValidatePOSDeviceAccess(c.Request.Context(), claims, deviceID, computerName, c.ClientIP()); err != nil {
			handleDomainError(c, err)
			c.Abort()
			return
		}
		c.Next()
	}
}

// CreatePairingCode handles POST /api/v1/backoffice/device-allowlist/pairing-codes
func (h *TerminalAllowlistHandler) CreatePairingCode(c *gin.Context) {
	var req domain.CreatePairingCodeInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.CreatePairingCode(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// ListPairingCodes handles GET /api/v1/backoffice/device-allowlist/pairing-codes
func (h *TerminalAllowlistHandler) ListPairingCodes(c *gin.Context) {
	includeUsed := strings.EqualFold(strings.TrimSpace(c.Query("include_used")), "true")
	items, err := h.svc.ListPairingCodes(c.Request.Context(), includeUsed)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// ImportFromSessions handles POST /api/v1/backoffice/device-allowlist/import-sessions
func (h *TerminalAllowlistHandler) ImportFromSessions(c *gin.Context) {
	var req struct {
		OutletID int64 `json:"outlet_id"`
	}
	_ = c.ShouldBindJSON(&req)
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	res, err := h.svc.ImportFromSessions(c.Request.Context(), actor, req.OutletID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
