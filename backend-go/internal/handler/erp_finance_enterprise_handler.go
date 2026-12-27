package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPFinanceEnterpriseHandler struct {
	svc *service.ERPFinanceEnterpriseService
}

func NewERPFinanceEnterpriseHandler(svc *service.ERPFinanceEnterpriseService) *ERPFinanceEnterpriseHandler {
	return &ERPFinanceEnterpriseHandler{svc: svc}
}

func feParamID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return 0, false
	}
	return id, true
}

// --- Fixed Assets ---

func (h *ERPFinanceEnterpriseHandler) ListFAAssets(c *gin.Context) {
	items, err := h.svc.ListFAAssets(c.Request.Context(), c.Query("status"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) GetFAAsset(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.GetFAAsset(c.Request.Context(), id)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) CreateFAAsset(c *gin.Context) {
	var in domain.FAAssetCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateFAAsset(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPFinanceEnterpriseHandler) MoveFAAsset(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	var in domain.FAMoveInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.MoveFAAsset(c.Request.Context(), id, in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) DisposeFAAsset(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	var in domain.FADisposeInput
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.DisposeFAAsset(c.Request.Context(), id, in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) ListFADepreciationRuns(c *gin.Context) {
	items, err := h.svc.ListFADepreciationRuns(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) RunMonthlyDepreciation(c *gin.Context) {
	var in domain.FADeprRunExecuteInput
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.RunMonthlyDepreciation(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}

// --- Multi-Currency & Forex ---

func (h *ERPFinanceEnterpriseHandler) ListCurrencies(c *gin.Context) {
	items, err := h.svc.ListCurrencies(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) UpsertCurrency(c *gin.Context) {
	var in domain.ERPCurrencyUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertCurrency(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) ListExchangeRates(c *gin.Context) {
	items, err := h.svc.ListExchangeRates(c.Request.Context(), c.Query("currency_code"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) UpsertExchangeRate(c *gin.Context) {
	var in domain.ERPExchangeRateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertExchangeRate(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) ResolveExchangeRate(c *gin.Context) {
	res, err := h.svc.ResolveExchangeRate(c.Request.Context(), c.Query("currency_code"), c.Query("as_of_date"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) ListForexRevals(c *gin.Context) {
	items, err := h.svc.ListForexRevals(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) RunForexRevaluation(c *gin.Context) {
	var in domain.FinForexRevalInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.RunForexRevaluation(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}

// --- Treasury Cash Advance & Cross-Budget ---

func (h *ERPFinanceEnterpriseHandler) ListCashAdvances(c *gin.Context) {
	items, err := h.svc.ListCashAdvances(c.Request.Context(), c.Query("status"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) CreateCashAdvance(c *gin.Context) {
	var in domain.FinCashAdvanceCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateCashAdvance(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPFinanceEnterpriseHandler) ApproveCashAdvance(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.ApproveCashAdvance(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) DisburseCashAdvance(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.DisburseCashAdvance(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) SettleCashAdvance(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	var in domain.FinCashAdvanceSettleInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.SettleCashAdvance(c.Request.Context(), id, in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) RejectCashAdvance(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	var in struct{ Notes string `json:"notes"` }
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.RejectCashAdvance(c.Request.Context(), id, in.Notes, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}

func (h *ERPFinanceEnterpriseHandler) ListCrossBudgets(c *gin.Context) {
	items, err := h.svc.ListCrossBudgets(c.Request.Context(), c.Query("status"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) CreateCrossBudget(c *gin.Context) {
	var in domain.FinCrossBudgetCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateCrossBudget(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPFinanceEnterpriseHandler) ApproveCrossBudget(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.ApproveCrossBudget(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) RejectCrossBudget(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	var in struct{ Reason string `json:"reason"` }
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.RejectCrossBudget(c.Request.Context(), id, in.Reason, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}

// --- Cash Flow & Rosetta ---

func (h *ERPFinanceEnterpriseHandler) ListCFRules(c *gin.Context) {
	items, err := h.svc.ListCFRules(c.Request.Context(), c.Query("method"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) UpsertCFRule(c *gin.Context) {
	var in domain.FinCFRuleInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertCFRule(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) DeleteCFRule(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	if err := h.svc.DeleteCFRule(c.Request.Context(), id); err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}
func (h *ERPFinanceEnterpriseHandler) GenerateCashFlowReport(c *gin.Context) {
	entID, _ := strconv.ParseInt(c.Query("entity_id"), 10, 64)
	year, _ := strconv.Atoi(c.Query("year"))
	month, _ := strconv.Atoi(c.Query("month"))
	res, err := h.svc.GenerateCashFlowReport(c.Request.Context(), entID, year, month, c.DefaultQuery("method", "DIRECT"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}

func (h *ERPFinanceEnterpriseHandler) ListRosettaGroups(c *gin.Context) {
	items, err := h.svc.ListRosettaGroups(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPFinanceEnterpriseHandler) UpsertRosettaGroup(c *gin.Context) {
	var in domain.FinRosettaGroupInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertRosettaGroup(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPFinanceEnterpriseHandler) AddRosettaRule(c *gin.Context) {
	var in domain.FinRosettaRuleInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.AddRosettaRule(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPFinanceEnterpriseHandler) GenerateRosettaReport(c *gin.Context) {
	entID, _ := strconv.ParseInt(c.Query("entity_id"), 10, 64)
	year, _ := strconv.Atoi(c.Query("year"))
	month, _ := strconv.Atoi(c.Query("month"))
	res, err := h.svc.GenerateRosettaReport(c.Request.Context(), entID, year, month)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
