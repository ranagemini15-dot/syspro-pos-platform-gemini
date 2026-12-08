package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type GoodsIssueHandler struct {
	svc *service.GoodsIssueService
}

func NewGoodsIssueHandler(svc *service.GoodsIssueService) *GoodsIssueHandler {
	return &GoodsIssueHandler{svc: svc}
}

// List handles GET /api/v1/backoffice/goods-issues
func (h *GoodsIssueHandler) List(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.List(c.Request.Context(), claims, domain.GoodsIssueListFilter{
		StartDate:   strings.TrimSpace(c.Query("tgl_awal")),
		EndDate:     strings.TrimSpace(c.Query("tgl_akhir")),
		KodePameran: strings.TrimSpace(c.Query("kode_pameran")),
		Status:      strings.TrimSpace(c.Query("status")),
		IssueType:   strings.TrimSpace(c.Query("issue_type")),
		CostBearer:  strings.TrimSpace(c.Query("cost_bearer")),
		Search:      strings.TrimSpace(c.Query("q")),
		Limit:       parseIntQuery(c, "limit", 150),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// CreateDraft handles POST /api/v1/backoffice/goods-issues
func (h *GoodsIssueHandler) CreateDraft(c *gin.Context) {
	var req domain.GoodsIssueCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	created, err := h.svc.CreateDraft(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, created)
}

// GetByID handles GET /api/v1/backoffice/goods-issues/:id
func (h *GoodsIssueHandler) GetByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "issue_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.GetByID(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

// Approve handles POST /api/v1/backoffice/goods-issues/:id/approve
func (h *GoodsIssueHandler) Approve(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "issue_id tidak valid")
		return
	}
	var req domain.GoodsIssueApproveInput
	// Body opsional untuk Admin/Developer (PIN wajib untuk non-admin)
	_ = c.ShouldBindJSON(&req)

	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.Approve(c.Request.Context(), claims, id, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

// Void handles POST /api/v1/backoffice/goods-issues/:id/void
func (h *GoodsIssueHandler) Void(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "issue_id tidak valid")
		return
	}
	var req domain.GoodsIssueVoidInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.Void(c.Request.Context(), claims, id, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

// SalesGridNonSales handles GET /api/v1/backoffice/goods-issues/sales-grid
func (h *GoodsIssueHandler) SalesGridNonSales(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	rows, totalInternalHPP, err := h.svc.ListApprovedForSalesGrid(
		c.Request.Context(),
		claims,
		strings.TrimSpace(c.Query("tgl_awal")),
		strings.TrimSpace(c.Query("tgl_akhir")),
		strings.TrimSpace(c.Query("kode_pameran")),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{
		"items":                    rows,
		"count":                    len(rows),
		"total_internal_promo_hpp": totalInternalHPP,
	})
}
