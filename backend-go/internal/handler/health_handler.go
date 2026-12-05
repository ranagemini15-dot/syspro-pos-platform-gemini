package handler

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

type HealthHandler struct {
	checker domain.HealthChecker
	appEnv  string
	dbHost  string
	dbPort  string
	dbName  string
}

func NewHealthHandler(checker domain.HealthChecker) *HealthHandler {
	return &HealthHandler{checker: checker}
}

func NewHealthHandlerWithRuntime(checker domain.HealthChecker, appEnv, dbHost, dbPort, dbName string) *HealthHandler {
	return &HealthHandler{
		checker: checker,
		appEnv:  strings.ToLower(strings.TrimSpace(appEnv)),
		dbHost:  strings.TrimSpace(dbHost),
		dbPort:  strings.TrimSpace(dbPort),
		dbName:  strings.TrimSpace(dbName),
	}
}

func (h *HealthHandler) isDevRuntime() bool {
	return h.appEnv != "" && h.appEnv != "production" && h.appEnv != "prod"
}

func (h *HealthHandler) Check(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 3*time.Second)
	defer cancel()

	start := time.Now()
	err := h.checker.Ping(ctx)
	latencyMs := time.Since(start).Milliseconds()

	dbInfo := gin.H{
		"status":     "up",
		"latency_ms": latencyMs,
	}
	if h.isDevRuntime() && h.dbName != "" {
		dbInfo["name"] = h.dbName
		if h.dbHost != "" {
			if h.dbPort != "" {
				dbInfo["host"] = fmt.Sprintf("%s:%s", h.dbHost, h.dbPort)
			} else {
				dbInfo["host"] = h.dbHost
			}
		}
	}

	if err != nil {
		dbInfo["status"] = "down"
		dbInfo["error"] = err.Error()
		resp := gin.H{
			"status":    "degraded",
			"service":   "syspro-pos-backend",
			"database":  dbInfo,
			"timestamp": time.Now().Format(time.RFC3339),
		}
		if h.isDevRuntime() {
			resp["app_env"] = h.appEnv
		}
		c.JSON(http.StatusServiceUnavailable, resp)
		return
	}

	resp := gin.H{
		"status":    "ok",
		"service":   "syspro-pos-backend",
		"database":  dbInfo,
		"timestamp": time.Now().Format(time.RFC3339),
	}
	if h.isDevRuntime() {
		resp["app_env"] = h.appEnv
	}
	c.JSON(http.StatusOK, resp)
}
