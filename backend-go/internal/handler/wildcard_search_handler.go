package handler

import (
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/middleware"
)

// GlobalWildcardSearch serves GET /api/v1/pos/search/wildcard?q=*madina*&limit=8
// for the centered Spotlight-style Wildcard Search Palette (Win+Space / Ctrl+Space / Ctrl+K).
// Enforces strict numeric RBAC: Cashier (role_id = 2) only searches Products & Customers;
// Backoffice roles also search Transactions, Suppliers, and Events within their tenant.
func (h *BackofficeHandler) GlobalWildcardSearch(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	allowBackoffice := claims != nil && claims.RoleID != nil && *claims.RoleID != 2
	productsOnly := strings.EqualFold(strings.TrimSpace(c.Query("scope")), "products")
	kodeCabang := strings.TrimSpace(c.Query("kode_cabang"))

	limit, _ := strconv.Atoi(strings.TrimSpace(c.Query("limit")))
	if limit <= 0 || limit > 25 {
		if productsOnly {
			limit = 15
		} else {
			limit = 8
		}
	}

	res, err := h.repo.GlobalWildcardSearch(
		c.Request.Context(),
		c.Query("q"),
		limit,
		allowBackoffice,
		productsOnly,
		kodeCabang,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
