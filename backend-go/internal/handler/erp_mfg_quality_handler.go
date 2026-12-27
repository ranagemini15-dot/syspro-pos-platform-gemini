package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPMfgQualityHandler struct {
	svc *service.ERPMfgQualityService
}

func NewERPMfgQualityHandler(svc *service.ERPMfgQualityService) *ERPMfgQualityHandler {
	return &ERPMfgQualityHandler{svc: svc}
}

// --- Printing Rate Masters ---

func (h *ERPMfgQualityHandler) ListPrnPapers(c *gin.Context) {
	items, err := h.svc.ListPrnPapers(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertPrnPaper(c *gin.Context) {
	var in domain.PrnRatePaper
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertPrnPaper(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) ListPrnPlates(c *gin.Context) {
	items, err := h.svc.ListPrnPlates(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertPrnPlate(c *gin.Context) {
	var in domain.PrnRatePlate
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertPrnPlate(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) ListPrnImpositions(c *gin.Context) {
	items, err := h.svc.ListPrnImpositions(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertPrnImposition(c *gin.Context) {
	var in domain.PrnRateImposition
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertPrnImposition(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) ListPrnFinishings(c *gin.Context) {
	items, err := h.svc.ListPrnFinishings(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertPrnFinishing(c *gin.Context) {
	var in domain.PrnRateFinishing
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertPrnFinishing(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) ListPrnBOPBTKL(c *gin.Context) {
	items, err := h.svc.ListPrnBOPBTKL(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertPrnBOPBTKL(c *gin.Context) {
	var in domain.PrnRateBOPBTKL
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertPrnBOPBTKL(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) ListPrnMOQTiers(c *gin.Context) {
	items, err := h.svc.ListPrnMOQTiers(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertPrnMOQTier(c *gin.Context) {
	var in domain.PrnMOQTier
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertPrnMOQTier(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}

// --- BOM Advanced & Pareto ---

func (h *ERPMfgQualityHandler) ListBOMSubstitutes(c *gin.Context) {
	items, err := h.svc.ListBOMSubstitutes(c.Request.Context(), c.Query("primary"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertBOMSubstitute(c *gin.Context) {
	var in domain.MfgBOMSubstitute
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertBOMSubstitute(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) GetBOMWhereUsed(c *gin.Context) {
	items, err := h.svc.GetBOMWhereUsed(c.Request.Context(), c.Query("kode_produk"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) SimulateBOMPickList(c *gin.Context) {
	var in domain.BOMSimulatePickInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	items, err := h.svc.SimulateBOMPickList(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) ListMfgTools(c *gin.Context) {
	items, err := h.svc.ListMfgTools(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertMfgTool(c *gin.Context) {
	var in domain.MfgTool
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertMfgTool(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) ListMfgReasonCodes(c *gin.Context) {
	items, err := h.svc.ListMfgReasonCodes(c.Request.Context(), c.Query("reason_type"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) UpsertMfgReasonCode(c *gin.Context) {
	var in domain.MfgReasonCode
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertMfgReasonCode(c.Request.Context(), in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) GetDowntimePareto(c *gin.Context) {
	items, err := h.svc.GetDowntimePareto(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// --- CMMS Pro ---

func (h *ERPMfgQualityHandler) ListCMMSPMTemplates(c *gin.Context) {
	items, err := h.svc.ListCMMSPMTemplates(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) CreateCMMSPMTemplate(c *gin.Context) {
	var in domain.CMMSPMTemplate
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateCMMSPMTemplate(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPMfgQualityHandler) ListCMMSMeterLogs(c *gin.Context) {
	mID, _ := strconv.ParseInt(c.Query("machine_id"), 10, 64)
	items, err := h.svc.ListCMMSMeterLogs(c.Request.Context(), mID)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) RecordCMMSMeterLog(c *gin.Context) {
	var in domain.CMMSMeterLog
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.RecordCMMSMeterLog(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPMfgQualityHandler) CheckCMMSPMTriggers(c *gin.Context) {
	items, err := h.svc.CheckCMMSPMTriggers(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// --- QMS ---

func (h *ERPMfgQualityHandler) ListQMSInspections(c *gin.Context) {
	items, err := h.svc.ListQMSInspections(c.Request.Context(), c.Query("insp_type"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) GetQMSInspection(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.GetQMSInspection(c.Request.Context(), id)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) CreateQMSInspection(c *gin.Context) {
	var in domain.QMSInspectionCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateQMSInspection(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPMfgQualityHandler) ListQMSNCRs(c *gin.Context) {
	items, err := h.svc.ListQMSNCRs(c.Request.Context(), c.Query("status"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPMfgQualityHandler) CreateQMSNCR(c *gin.Context) {
	var in domain.QMSNCRCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateQMSNCR(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPMfgQualityHandler) UpdateQMSNCRCAPA(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	var in domain.QMSNCRCAPAInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpdateQMSNCRCAPA(c.Request.Context(), id, in)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPMfgQualityHandler) CloseQMSNCR(c *gin.Context) {
	id, ok := feParamID(c); if !ok { return }
	res, err := h.svc.CloseQMSNCR(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
