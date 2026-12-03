package middleware

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

const integrationClientContextKey = "syspro_integration_client"

// IntegrationClientFinder resolves an active API client from the SHA-256 hash of X-API-Key.
type IntegrationClientFinder interface {
	FindActiveClientByAPIKeyHash(ctx context.Context, keyHash string) (*domain.IntegrationClient, error)
	TouchClientLastUsed(ctx context.Context, clientID int64)
}

// HashAPIKey computes the canonical SHA-256 hex digest of an external X-API-Key.
func HashAPIKey(rawKey string) string {
	sum := sha256.Sum256([]byte(strings.TrimSpace(rawKey)))
	return hex.EncodeToString(sum[:])
}

// SignWebhookHMAC produces the X-SYSPro-Signature header value ("sha256=<hex>").
func SignWebhookHMAC(secret string, payload []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write(payload)
	return "sha256=" + hex.EncodeToString(mac.Sum(nil))
}

// APIKeyAuth authenticates external machine-to-machine requests via X-API-Key,
// validates required scope, and binds the client's tenant_id into both Gin and Request contexts.
func APIKeyAuth(finder IntegrationClientFinder, requiredScope string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if finder == nil {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{
				"error":   "INTEGRATION_UNAVAILABLE",
				"message": "open integration gateway is not configured",
			})
			return
		}

		rawKey := strings.TrimSpace(c.GetHeader("X-API-Key"))
		if rawKey == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "missing X-API-Key header",
			})
			return
		}

		client, err := finder.FindActiveClientByAPIKeyHash(c.Request.Context(), HashAPIKey(rawKey))
		if err != nil || client == nil || !client.IsActive {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "invalid or inactive API key",
			})
			return
		}

		if requiredScope != "" && !client.HasScope(requiredScope) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error":          "FORBIDDEN",
				"message":        "API key lacks required scope",
				"required_scope": requiredScope,
			})
			return
		}

		c.Set(integrationClientContextKey, client)
		ctxWithTenant := domain.WithTenantContext(c.Request.Context(), domain.TenantContext{
			TenantID:    client.TenantID,
			IsDeveloper: false,
			ClientCode:  client.ClientCode,
		})
		c.Request = c.Request.WithContext(ctxWithTenant)

		go finder.TouchClientLastUsed(context.Background(), client.ClientID)
		c.Next()
	}
}

// GetIntegrationClient retrieves the authenticated external client from Gin context.
func GetIntegrationClient(c *gin.Context) (*domain.IntegrationClient, bool) {
	val, ok := c.Get(integrationClientContextKey)
	if !ok {
		return nil, false
	}
	client, ok := val.(*domain.IntegrationClient)
	return client, ok && client != nil
}
