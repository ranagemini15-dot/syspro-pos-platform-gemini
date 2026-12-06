package handler

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

type errorResponse struct {
	Error   string `json:"error"`
	Message string `json:"message"`
}

func respondOK(c *gin.Context, data any) {
	c.JSON(http.StatusOK, gin.H{"data": data})
}

func respondCreated(c *gin.Context, data any) {
	c.JSON(http.StatusCreated, gin.H{"data": data})
}

func respondError(c *gin.Context, status int, code, message string) {
	c.JSON(status, errorResponse{
		Error:   code,
		Message: message,
	})
}

func handleDomainError(c *gin.Context, err error) {
	var devErr *domain.DeviceNotRegisteredError
	if errors.As(err, &devErr) {
		c.JSON(http.StatusForbidden, gin.H{
			"success": false,
			"error": gin.H{
				"code":            "DEVICE_NOT_REGISTERED",
				"message":         devErr.Error(),
				"device_id":       devErr.DeviceID,
				"computer_name":   devErr.ComputerName,
				"device_status":   devErr.DeviceStatus,
				"can_self_enroll": devErr.CanSelfEnroll,
			},
		})
		return
	}
	var conflictErr *domain.SessionConflictError
	if errors.As(err, &conflictErr) {
		c.JSON(http.StatusConflict, gin.H{
			"error":          "CASHIER_ALREADY_ONLINE",
			"message":        conflictErr.Error(),
			"active_session": conflictErr.ActiveSession,
		})
		return
	}

	var revokedErr *domain.SessionRevokedError
	if errors.As(err, &revokedErr) {
		respondError(c, http.StatusUnauthorized, "SESSION_REVOKED", revokedErr.Error())
		return
	}

	var guardErr *domain.ShiftCloseGuardError
	if errors.As(err, &guardErr) {
		respondError(c, http.StatusConflict, guardErr.Code, guardErr.Message)
		return
	}

	switch {
	case errors.Is(err, domain.ErrInvalidInput):
		respondError(c, http.StatusBadRequest, "INVALID_INPUT", err.Error())
	case errors.Is(err, domain.ErrEmptyCart):
		respondError(c, http.StatusBadRequest, "EMPTY_CART", err.Error())
	case errors.Is(err, domain.ErrInsufficientPayment):
		respondError(c, http.StatusUnprocessableEntity, "INSUFFICIENT_PAYMENT", err.Error())
	case errors.Is(err, domain.ErrInvalidCredentials):
		respondError(c, http.StatusUnauthorized, "INVALID_CREDENTIALS", err.Error())
	case errors.Is(err, domain.ErrInvalidPIN):
		respondError(c, http.StatusUnauthorized, "INVALID_PIN", err.Error())
	case errors.Is(err, domain.ErrUserInactive):
		respondError(c, http.StatusForbidden, "USER_INACTIVE", err.Error())
	case errors.Is(err, domain.ErrUserExpired):
		respondError(c, http.StatusForbidden, "USER_EXPIRED", err.Error())
	case errors.Is(err, domain.ErrForbidden):
		respondError(c, http.StatusForbidden, "FORBIDDEN", err.Error())
	case errors.Is(err, domain.ErrNotFound):
		respondError(c, http.StatusNotFound, "NOT_FOUND", err.Error())
	case errors.Is(err, domain.ErrSessionAlreadyOpen):
		respondError(c, http.StatusConflict, "SESSION_ALREADY_OPEN", err.Error())
	case errors.Is(err, domain.ErrSessionNotOpen):
		respondError(c, http.StatusConflict, "SESSION_NOT_OPEN", err.Error())
	case errors.Is(err, domain.ErrAlreadyVoided):
		respondError(c, http.StatusConflict, "ALREADY_VOIDED", err.Error())
	default:
		_ = c.Error(err)
		if gin.Mode() != gin.ReleaseMode {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error":   "INTERNAL_ERROR",
				"message": "an unexpected internal error occurred",
				"detail":  err.Error(),
			})
			return
		}
		respondError(c, http.StatusInternalServerError, "INTERNAL_ERROR", "an unexpected internal error occurred")
	}
}
