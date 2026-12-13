package handler

import (
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *AccountingHandler) GetScopedOrgHierarchy(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.GetScopedOrgHierarchy(c.Request.Context(), claims)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) GetFinancialScopeDrilldown(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.GetFinancialScopeDrilldown(c.Request.Context(), claims, domain.AccScopeDrilldownRequest{
		Level:     strings.TrimSpace(c.Query("level")),
		EntityID:  accQueryOptInt64(c, "entity_id"),
		BranchID:  accQueryOptInt64(c, "branch_id"),
		OutletID:  accQueryOptInt64(c, "outlet_id"),
		StartDate: c.Query("tgl_awal"),
		EndDate:   c.Query("tgl_akhir"),
		AsOfDate:  c.Query("as_of_date"),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
