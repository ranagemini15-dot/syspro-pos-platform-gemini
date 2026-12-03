package middleware

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

const authClaimsContextKey = "syspro_auth_claims"

// JWTAuth validates Bearer JWT access tokens and stores AuthClaims into the Gin context.
func JWTAuth(jwtManager *service.JWTManager) gin.HandlerFunc {
	return func(c *gin.Context) {
		authHeader := strings.TrimSpace(c.GetHeader("Authorization"))
		if authHeader == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "missing Authorization header",
			})
			return
		}

		parts := strings.SplitN(authHeader, " ", 2)
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || strings.TrimSpace(parts[1]) == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "invalid Authorization header format; expected Bearer <token>",
			})
			return
		}

		claims, err := jwtManager.Parse(strings.TrimSpace(parts[1]))
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "invalid or expired access token",
			})
			return
		}

		c.Set(authClaimsContextKey, claims)

		var tenantID int64
		if claims.TenantID != nil {
			tenantID = *claims.TenantID
		}
		ctxWithTenant := domain.WithTenantContext(c.Request.Context(), domain.TenantContext{
			TenantID:    tenantID,
			IsDeveloper: claims.IsDeveloper(),
		})
		c.Request = c.Request.WithContext(ctxWithTenant)
		c.Next()
	}
}

// GetAuthClaims retrieves authenticated user claims set by JWTAuth.
func GetAuthClaims(c *gin.Context) (*domain.AuthClaims, bool) {
	val, exists := c.Get(authClaimsContextKey)
	if !exists {
		return nil, false
	}
	claims, ok := val.(*domain.AuthClaims)
	return claims, ok && claims != nil
}
