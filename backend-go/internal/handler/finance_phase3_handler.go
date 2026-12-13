package handler

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *AccountingHandler) ListFixedAssets(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListFixedAssets(c.Request.Context(), claims, domain.AccFixedAssetFilter{
		EntityID: accQueryInt64(c, "entity_id"),
		BranchID: accQueryOptInt64(c, "branch_id"),
		OutletID: accQueryOptInt64(c, "outlet_id"),
		Status:   c.Query("status"),
		Category: c.Query("category"),
		Search:   c.Query("q"),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetFixedAssetByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "asset_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.GetFixedAssetByID(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) CreateFixedAsset(c *gin.Context) {
	var req domain.AccFixedAssetCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.CreateFixedAsset(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) PreviewMonthlyDepreciation(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	now := time.Now()
	yr, _ := strconv.Atoi(c.Query("year"))
	mo, _ := strconv.Atoi(c.Query("month"))
	if yr <= 0 {
		yr = now.Year()
	}
	if mo <= 0 {
		mo = int(now.Month())
	}
	res, err := h.svc.PreviewMonthlyDepreciation(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), yr, mo)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) RunMonthlyDepreciation(c *gin.Context) {
	var req domain.AccRunDepreciationInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.RunMonthlyDepreciation(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ListDepreciationHistory(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	yr, _ := strconv.Atoi(c.Query("year"))
	items, err := h.svc.ListDepreciationHistory(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), accQueryInt64(c, "asset_id"), yr)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) DisposeFixedAsset(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "asset_id tidak valid")
		return
	}
	var req domain.AccDisposeAssetInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.DisposeFixedAsset(c.Request.Context(), claims, id, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) PreviewFXRevaluation(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.PreviewFXRevaluation(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), strings.TrimSpace(c.Query("reval_date")))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ExecuteFXRevaluation(c *gin.Context) {
	var req domain.FinFXRevalExecuteInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.ExecuteFXRevaluation(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) ListFXRevaluations(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListFXRevaluations(c.Request.Context(), claims, accQueryInt64(c, "entity_id"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) VoidFXRevaluation(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "reval_id tidak valid")
		return
	}
	var req domain.FinCashVoucherVoidInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.VoidFXRevaluation(c.Request.Context(), claims, id, req.Reason)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}
