package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

type HealthHandler struct {
	checker domain.HealthChecker
}

func NewHealthHandler(checker domain.HealthChecker) *HealthHandler {
	return &HealthHandler{checker: checker}
}

func (h *HealthHandler) Check(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 3*time.Second)
	defer cancel()

	start := time.Now()
	err := h.checker.Ping(ctx)
	latencyMs := time.Since(start).Milliseconds()

	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"status":  "degraded",
			"service": "syspro-pos-backend",
			"database": gin.H{
				"status":     "down",
				"latency_ms": latencyMs,
				"error":      err.Error(),
			},
			"timestamp": time.Now().Format(time.RFC3339),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"status":  "ok",
		"service": "syspro-pos-backend",
		"database": gin.H{
			"status":     "up",
			"latency_ms": latencyMs,
		},
		"timestamp": time.Now().Format(time.RFC3339),
	})
}
