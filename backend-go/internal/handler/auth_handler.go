package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type AuthHandler struct {
	authService *service.AuthService
}

func NewAuthHandler(authService *service.AuthService) *AuthHandler {
	return &AuthHandler{authService: authService}
}

type loginRequest struct {
	UserName           string `json:"user_name"`
	Username           string `json:"username"`
	Password           string `json:"password" binding:"required"`
	Terminal           string `json:"terminal"`
	DeviceID           string `json:"device_id"`
	ComputerName       string `json:"computer_name"`
	ForceTakeover      bool   `json:"force_takeover"`
	SupervisorPIN      string `json:"supervisor_pin"`
	SupervisorUserName string `json:"supervisor_user_name"`
}

func (h *AuthHandler) Login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	userName := strings.TrimSpace(req.UserName)
	if userName == "" {
		userName = strings.TrimSpace(req.Username)
	}
	if userName == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", "user_name is required")
		return
	}

	result, err := h.authService.Login(c.Request.Context(), service.LoginInput{
		UserName:           userName,
		Password:           req.Password,
		Terminal:           req.Terminal,
		DeviceID:           req.DeviceID,
		ComputerName:       req.ComputerName,
		IPAddress:          c.ClientIP(),
		UserAgent:          c.Request.UserAgent(),
		ForceTakeover:      req.ForceTakeover,
		SupervisorPIN:      req.SupervisorPIN,
		SupervisorUserName: req.SupervisorUserName,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, result)
}

type loginPINRequest struct {
	PinCode            string `json:"pin_code" binding:"required"`
	Terminal           string `json:"terminal"`
	DeviceID           string `json:"device_id"`
	ComputerName       string `json:"computer_name"`
	ForceTakeover      bool   `json:"force_takeover"`
	SupervisorPIN      string `json:"supervisor_pin"`
	SupervisorUserName string `json:"supervisor_user_name"`
}

func (h *AuthHandler) LoginPIN(c *gin.Context) {
	var req loginPINRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	result, err := h.authService.LoginWithPIN(c.Request.Context(), service.LoginPINInput{
		PinCode:            req.PinCode,
		Terminal:           req.Terminal,
		DeviceID:           req.DeviceID,
		ComputerName:       req.ComputerName,
		IPAddress:          c.ClientIP(),
		UserAgent:          c.Request.UserAgent(),
		ForceTakeover:      req.ForceTakeover,
		SupervisorPIN:      req.SupervisorPIN,
		SupervisorUserName: req.SupervisorUserName,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, result)
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token" binding:"required"`
}

func (h *AuthHandler) Refresh(c *gin.Context) {
	var req refreshRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	result, err := h.authService.Refresh(c.Request.Context(), req.RefreshToken)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, result)
}

// Me returns the authenticated user's profile, role flags, scopes, menu RBAC, and accessible outlets/pameran.
func (h *AuthHandler) Me(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}

	profile, err := h.authService.GetMe(c.Request.Context(), claims.UserID)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, profile)
}

// Logout handles POST /api/v1/auth/logout.
func (h *AuthHandler) Logout(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondOK(c, gin.H{"logged_out": true})
		return
	}
	_ = h.authService.Logout(c.Request.Context(), claims)
	respondOK(c, gin.H{"logged_out": true})
}

// Heartbeat handles POST /api/v1/auth/heartbeat.
func (h *AuthHandler) Heartbeat(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	_ = h.authService.Heartbeat(c.Request.Context(), claims, c.ClientIP())
	respondOK(c, gin.H{"ok": true})
}

// ListDeviceSessions handles GET /api/v1/backoffice/device-sessions.
func (h *AuthHandler) ListDeviceSessions(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	activeOnly := strings.EqualFold(c.DefaultQuery("active_only", "false"), "true")
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "100"))
	items, err := h.authService.ListDeviceSessions(c.Request.Context(), claims, activeOnly, limit)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, items)
}

type revokeSessionRequest struct {
	Reason string `json:"reason"`
}

// RevokeDeviceSession handles POST /api/v1/backoffice/device-sessions/:sid/revoke.
func (h *AuthHandler) RevokeDeviceSession(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	sid := strings.TrimSpace(c.Param("sid"))
	if sid == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", "session id is required")
		return
	}
	var req revokeSessionRequest
	_ = c.ShouldBindJSON(&req)
	if err := h.authService.RevokeDeviceSession(c.Request.Context(), claims, sid, req.Reason); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"revoked": true, "session_id": sid})
}

type verifyPINRequest struct {
	PinCode            string `json:"pin_code" binding:"required"`
	RequiredPermission string `json:"required_permission"`
	SupervisorUserName string `json:"supervisor_user_name"`
}

func (h *AuthHandler) VerifyPIN(c *gin.Context) {
	var req verifyPINRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	result, err := h.authService.VerifySupervisorPIN(c.Request.Context(), service.VerifyPINInput{
		PinCode:            req.PinCode,
		RequiredPermission: req.RequiredPermission,
		SupervisorUserName: req.SupervisorUserName,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}

	if result != nil && result.Authorized {
if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil {
recordSupervisorOverrideGrant(claims.UserID, result.Supervisor.UserName)
}
}
respondOK(c, result)
}
