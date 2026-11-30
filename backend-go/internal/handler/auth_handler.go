package handler

import (
	"net/http"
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
	UserName string `json:"user_name"`
	Username string `json:"username"`
	Password string `json:"password" binding:"required"`
	Terminal string `json:"terminal"`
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
		UserName: userName,
		Password: req.Password,
		Terminal: req.Terminal,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, result)
}

type loginPINRequest struct {
	PinCode  string `json:"pin_code" binding:"required"`
	Terminal string `json:"terminal"`
}

func (h *AuthHandler) LoginPIN(c *gin.Context) {
	var req loginPINRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	result, err := h.authService.LoginWithPIN(c.Request.Context(), service.LoginPINInput{
		PinCode:  req.PinCode,
		Terminal: req.Terminal,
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

// Me returns the authenticated user's profile, role flags, scopes, menu RBAC, and accessible outlets/pameran (Blueprint §5).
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

	respondOK(c, result)
}
