package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPPrintingOpsHandler struct {
	svc *service.ERPPrintingOpsService
}

func NewERPPrintingOpsHandler(svc *service.ERPPrintingOpsService) *ERPPrintingOpsHandler {
	return &ERPPrintingOpsHandler{svc: svc}
}

func (h *ERPPrintingOpsHandler) PreviewEstimate(c *gin.Context) {
	var in domain.PrintEstimateCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.PreviewEstimate(in)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPPrintingOpsHandler) ListPrintEstimates(c *gin.Context) {
	items, err := h.svc.ListPrintEstimates(c.Request.Context(), c.Query("status"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPPrintingOpsHandler) GetPrintEstimate(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.GetPrintEstimate(c.Request.Context(), id)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPPrintingOpsHandler) CreatePrintEstimate(c *gin.Context) {
	var in domain.PrintEstimateCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreatePrintEstimate(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPPrintingOpsHandler) ApprovePrintEstimate(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.ApprovePrintEstimate(c.Request.Context(), id, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPPrintingOpsHandler) ConvertPrintEstimateToSQ(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.ConvertPrintEstimateToSQ(c.Request.Context(), id, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPPrintingOpsHandler) ListPBs(c *gin.Context) {
	items, err := h.svc.ListPBs(c.Request.Context(), c.Query("status"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPPrintingOpsHandler) GetPB(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.GetPB(c.Request.Context(), id)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPPrintingOpsHandler) CreatePB(c *gin.Context) {
	var in domain.InternalRequestPBCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreatePB(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPPrintingOpsHandler) ApprovePB(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.ApprovePB(c.Request.Context(), id, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPPrintingOpsHandler) PackPB(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	var in domain.PBPackInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.PackPB(c.Request.Context(), id, in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPPrintingOpsHandler) IssuePB(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.IssuePB(c.Request.Context(), id, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPPrintingOpsHandler) ListRIUs(c *gin.Context) {
	items, err := h.svc.ListRIUs(c.Request.Context(), c.Query("direction"), c.Query("status"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPPrintingOpsHandler) GetRIU(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.GetRIU(c.Request.Context(), id)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
func (h *ERPPrintingOpsHandler) CreateRIU(c *gin.Context) {
	var in domain.UnplannedRIUCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreateRIU(c.Request.Context(), in, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}
func (h *ERPPrintingOpsHandler) PostRIU(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.PostRIU(c.Request.Context(), id, scmActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
