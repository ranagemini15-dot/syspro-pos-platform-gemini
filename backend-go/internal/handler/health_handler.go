package handler

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

const DefaultAppVersion = "2.8.0"

type HealthHandler struct {
	checker    domain.HealthChecker
	appEnv     string
	appVersion string
	dbHost     string
	dbPort     string
	dbName     string
}

func resolveAppVersion(explicit string) string {
	if v := strings.TrimSpace(explicit); v != "" {
		return v
	}
	if v := strings.TrimSpace(os.Getenv("APP_VERSION")); v != "" {
		return v
	}
	return DefaultAppVersion
}

func NewHealthHandler(checker domain.HealthChecker) *HealthHandler {
	return &HealthHandler{
		checker:    checker,
		appVersion: resolveAppVersion(""),
	}
}

func NewHealthHandlerWithRuntime(checker domain.HealthChecker, appEnv, dbHost, dbPort, dbName string) *HealthHandler {
	return &HealthHandler{
		checker:    checker,
		appEnv:     strings.ToLower(strings.TrimSpace(appEnv)),
		appVersion: resolveAppVersion(""),
		dbHost:     strings.TrimSpace(dbHost),
		dbPort:     strings.TrimSpace(dbPort),
		dbName:     strings.TrimSpace(dbName),
	}
}

func (h *HealthHandler) isDevRuntime() bool {
	return h.appEnv != "" && h.appEnv != "production" && h.appEnv != "prod"
}

func (h *HealthHandler) formattedDBHost() string {
	if h.dbHost == "" {
		return ""
	}
	if h.dbPort != "" {
		return fmt.Sprintf("%s:%s", h.dbHost, h.dbPort)
	}
	return h.dbHost
}

// Check handles GET /api/v1/health (public).
// Exposes DB host/name ONLY in non-production runtime.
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
		if host := h.formattedDBHost(); host != "" {
			dbInfo["host"] = host
		}
	}

	statusCode := http.StatusOK
	statusText := "ok"
	if err != nil {
		statusCode = http.StatusServiceUnavailable
		statusText = "degraded"
		dbInfo["status"] = "down"
		dbInfo["error"] = err.Error()
	}

	resp := gin.H{
		"status":    statusText,
		"service":   "syspro-pos-backend",
		"version":   resolveAppVersion(h.appVersion),
		"database":  dbInfo,
		"timestamp": time.Now().Format(time.RFC3339),
	}
	if h.isDevRuntime() {
		resp["app_env"] = h.appEnv
		if host := strings.TrimSpace(c.Request.Host); host != "" {
			resp["server"] = host
		}
	}
	c.JSON(statusCode, resp)
}

// DeveloperRuntimeInfo handles GET /api/v1/backoffice/dev/runtime-info (strictly role_id = 99).
// Read-only indicator for Developer/Maintenance mode to inspect active environment & DB target.
func (h *HealthHandler) DeveloperRuntimeInfo(c *gin.Context) {
	env := h.appEnv
	if env == "" {
		env = "development"
	}
	respondOK(c, gin.H{
		"app_env": env,
		"server":  strings.TrimSpace(c.Request.Host),
		"db_host": h.formattedDBHost(),
		"db_name": h.dbName,
		"version": resolveAppVersion(h.appVersion),
	})
}
