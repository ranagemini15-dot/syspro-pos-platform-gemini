package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPCommercialHandler struct {
	svc *service.ERPCommercialService
}

func NewERPCommercialHandler(svc *service.ERPCommercialService) *ERPCommercialHandler {
	return &ERPCommercialHandler{svc: svc}
}

func (h *ERPCommercialHandler) ListSOSchedules(c *gin.Context) {
	items, err := h.svc.ListSOSchedules(c.Request.Context(), dnaQueryInt64(c, "so_id"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialHandler) CreateSOSchedule(c *gin.Context) {
	var in domain.SalesOrderScheduleInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreateSOSchedule(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialHandler) ListPOSchedules(c *gin.Context) {
	items, err := h.svc.ListPOSchedules(c.Request.Context(), dnaQueryInt64(c, "po_id"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialHandler) CreatePOSchedule(c *gin.Context) {
	var in domain.PurchaseOrderScheduleInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreatePOSchedule(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}

func (h *ERPCommercialHandler) ListUnbilledDOs(c *gin.Context) {
	items, err := h.svc.ListUnbilledDOs(c.Request.Context())
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialHandler) ConsolidateDOsToARInvoice(c *gin.Context) {
	var in domain.ConsolidateDOsToARInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.ConsolidateDOsToARInvoice(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialHandler) ListUnbilledGRNs(c *gin.Context) {
	items, err := h.svc.ListUnbilledGRNs(c.Request.Context())
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialHandler) ConsolidateGRNsToAPBill(c *gin.Context) {
	var in domain.ConsolidateGRNsToAPInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.ConsolidateGRNsToAPBill(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}

func (h *ERPCommercialHandler) ListMktBatches(c *gin.Context) {
	items, err := h.svc.ListMktBatches(c.Request.Context(), c.Query("platform"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialHandler) GetMktBatch(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.GetMktBatch(c.Request.Context(), id)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialHandler) CreateMktBatch(c *gin.Context) {
	var in domain.MktSettlementCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreateMktBatch(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialHandler) ImportMktBatchCSV(c *gin.Context) {
	var in domain.MktSettlementCSVImportInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.ImportMktBatchCSV(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialHandler) PostMktBatch(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.PostMktBatch(c.Request.Context(), id, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCommercialHandler) ListGiros(c *gin.Context) {
	items, err := h.svc.ListGiros(c.Request.Context(), c.Query("status"), c.Query("direction"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialHandler) GetGiro(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.GetGiro(c.Request.Context(), id)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialHandler) CreateGiro(c *gin.Context) {
	var in domain.FinGiroCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreateGiro(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialHandler) DepositGiro(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.DepositGiro(c.Request.Context(), id, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialHandler) ClearGiro(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	var in domain.FinGiroClearInput
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.ClearGiro(c.Request.Context(), id, in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialHandler) BounceGiro(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	var in domain.FinGiroBounceInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.BounceGiro(c.Request.Context(), id, in.BounceReason, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCommercialHandler) ListTaxSeries(c *gin.Context) {
	items, err := h.svc.ListTaxSeries(c.Request.Context())
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialHandler) CreateTaxSeries(c *gin.Context) {
	var in domain.FinTaxSeriesCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreateTaxSeries(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialHandler) ListTaxInvoices(c *gin.Context) {
	items, err := h.svc.ListTaxInvoices(c.Request.Context(), c.Query("status"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPCommercialHandler) IssueTaxInvoice(c *gin.Context) {
	var in domain.FinTaxInvoiceIssueInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.IssueTaxInvoice(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPCommercialHandler) ReplaceTaxInvoice(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	var in domain.FinTaxInvoiceReplaceInput
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.ReplaceTaxInvoice(c.Request.Context(), id, in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialHandler) CancelTaxInvoice(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	var in struct {
		Notes string `json:"notes"`
	}
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.CancelTaxInvoice(c.Request.Context(), id, in.Notes, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPCommercialHandler) ExportCoreTaxXML(c *gin.Context) {
	tin := c.DefaultQuery("tin", "0000000000000000")
	xmlStr, err := h.svc.ExportCoreTaxXML(c.Request.Context(), tin)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.Header("Content-Disposition", `attachment; filename="coretax-efaktur.xml"`)
	c.Data(http.StatusOK, "application/xml; charset=utf-8", []byte(xmlStr))
}
