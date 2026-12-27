package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPCommercialGrowthHandler struct {
	svc *service.ERPCommercialGrowthService
}

func NewERPCommercialGrowthHandler(svc *service.ERPCommercialGrowthService) *ERPCommercialGrowthHandler {
	return &ERPCommercialGrowthHandler{svc: svc}
}

// --- Project / BOQ / Marketing Order ---

func (h *ERPCommercialGrowthHandler) ListProjects(c *gin.Context) {
	items, err := h.svc.ListProjects(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) CreateProject(c *gin.Context) {
	var in domain.PrjProject
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateProject(c.Request.Context(), in, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialGrowthHandler) ListBOQs(c *gin.Context) {
	items, err := h.svc.ListBOQs(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) GetBOQ(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.GetBOQ(c.Request.Context(), id); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) CreateBOQ(c *gin.Context) {
	var in domain.PrjBOQ
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateBOQ(c.Request.Context(), in, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialGrowthHandler) ApproveBOQ(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.ApproveBOQ(c.Request.Context(), id, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) GeneratePRFromBOQ(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.GeneratePRFromBOQ(c.Request.Context(), id, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) ListMarketingOrders(c *gin.Context) {
	items, err := h.svc.ListMarketingOrders(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) CreateMarketingOrder(c *gin.Context) {
	var in domain.PrjMarketingOrder
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateMarketingOrder(c.Request.Context(), in, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}

// --- Sales Plan & Funnel ---

func (h *ERPCommercialGrowthHandler) ListSalesPlans(c *gin.Context) {
	items, err := h.svc.ListSalesPlans(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) GetSalesPlan(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.GetSalesPlan(c.Request.Context(), id); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) CreateSalesPlan(c *gin.Context) {
	var in domain.SlsPlan
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateSalesPlan(c.Request.Context(), in, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialGrowthHandler) ImportSalesPlanCSV(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	var in struct{ CSV string `json:"csv"` }
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.ImportSalesPlanCSV(c.Request.Context(), id, in.CSV); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) ListFunnelLeads(c *gin.Context) {
	items, err := h.svc.ListFunnelLeads(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	tot, w, wr := service.ComputeWeightedFunnelPipeline(items)
	c.JSON(http.StatusOK, gin.H{"items": items, "total_pipeline": tot, "weighted_value": w, "win_rate_pct": wr})
}
func (h *ERPCommercialGrowthHandler) CreateFunnelLead(c *gin.Context) {
	var in domain.SlsFunnelLead
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateFunnelLead(c.Request.Context(), in, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialGrowthHandler) UpdateFunnelStage(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	var in struct {
		Stage          string `json:"stage"`
		ProbabilityPct int    `json:"probability_pct"`
	}
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpdateFunnelStage(c.Request.Context(), id, in.Stage, in.ProbabilityPct); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}

// --- Royalti & Insentif ---

func (h *ERPCommercialGrowthHandler) ListRoyaltyRules(c *gin.Context) {
	items, err := h.svc.ListRoyaltyRules(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) UpsertRoyaltyRule(c *gin.Context) {
	var in domain.SlsRoyaltyRule
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertRoyaltyRule(c.Request.Context(), in); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) ListRoyaltyRuns(c *gin.Context) {
	items, err := h.svc.ListRoyaltyRuns(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) GetRoyaltyRun(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.GetRoyaltyRun(c.Request.Context(), id); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) GenerateRoyaltyRun(c *gin.Context) {
	var in struct {
		EntityID int64  `json:"entity_id"`
		PeriodYM string `json:"period_ym"`
	}
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.GenerateRoyaltyRun(c.Request.Context(), in.EntityID, in.PeriodYM, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialGrowthHandler) ApproveRoyaltyRun(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.ApproveRoyaltyRun(c.Request.Context(), id, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) ListIncentiveRules(c *gin.Context) {
	items, err := h.svc.ListIncentiveRules(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) UpsertIncentiveRule(c *gin.Context) {
	var in domain.SlsIncentiveRule
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertIncentiveRule(c.Request.Context(), in); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) ListIncentiveRuns(c *gin.Context) {
	items, err := h.svc.ListIncentiveRuns(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) GenerateIncentiveRun(c *gin.Context) {
	var in domain.SlsIncentiveGenInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.GenerateIncentiveRun(c.Request.Context(), in, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}

// --- Smart Logistics ---

func (h *ERPCommercialGrowthHandler) ListSubLocations(c *gin.Context) {
	whID, _ := strconv.ParseInt(c.Query("warehouse_id"), 10, 64)
	items, err := h.svc.ListSubLocations(c.Request.Context(), whID); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) UpsertSubLocation(c *gin.Context) {
	var in domain.WMSSubLocation
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertSubLocation(c.Request.Context(), in); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialGrowthHandler) ListQRLabels(c *gin.Context) {
	items, err := h.svc.ListQRLabels(c.Request.Context(), c.Query("label_type")); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) GenerateQRLabelsBatch(c *gin.Context) {
	var in domain.WMSQRBatchInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	items, err := h.svc.GenerateQRLabelsBatch(c.Request.Context(), in, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) MarkQRLabelsPrinted(c *gin.Context) {
	var in struct{ QRIDs []int64 `json:"qr_ids"` }
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	cnt, err := h.svc.MarkQRLabelsPrinted(c.Request.Context(), in.QRIDs); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"updated": cnt})
}
func (h *ERPCommercialGrowthHandler) ListScanAuditLogs(c *gin.Context) {
	items, err := h.svc.ListScanAuditLogs(c.Request.Context()); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialGrowthHandler) RecordScanAuditLog(c *gin.Context) {
	var in domain.WMSScanAuditLog
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.RecordScanAuditLog(c.Request.Context(), in, scmActor(c)); if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
