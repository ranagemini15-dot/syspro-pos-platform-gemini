package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPManufacturingHandler struct {
	svc *service.ERPManufacturingService
}

func NewERPManufacturingHandler(svc *service.ERPManufacturingService) *ERPManufacturingHandler {
	return &ERPManufacturingHandler{svc: svc}
}

func (h *ERPManufacturingHandler) ListBOMs(c *gin.Context) {
	items, err := h.svc.ListBOMs(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPManufacturingHandler) GetBOM(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.GetBOM(c.Request.Context(), id)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPManufacturingHandler) CreateBOM(c *gin.Context) {
	var in domain.MfgBOMCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateBOM(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}

func (h *ERPManufacturingHandler) ListWorkCenters(c *gin.Context) {
	items, err := h.svc.ListWorkCenters(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPManufacturingHandler) UpsertWorkCenter(c *gin.Context) {
	var in domain.MfgWorkCenterUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertWorkCenter(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}

func (h *ERPManufacturingHandler) ListRoutings(c *gin.Context) {
	items, err := h.svc.ListRoutings(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPManufacturingHandler) CreateRouting(c *gin.Context) {
	var in domain.MfgRoutingCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateRouting(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}

func (h *ERPManufacturingHandler) ListWorkOrders(c *gin.Context) {
	items, err := h.svc.ListWorkOrders(c.Request.Context(), c.Query("status"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPManufacturingHandler) GetWorkOrder(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.GetWorkOrder(c.Request.Context(), id)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPManufacturingHandler) CreateWorkOrder(c *gin.Context) {
	var in domain.MfgWOCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateWorkOrder(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPManufacturingHandler) ReleaseWorkOrder(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.ReleaseWorkOrder(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPManufacturingHandler) IssueWOMaterials(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.IssueWOMaterials(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPManufacturingHandler) ReceiveWOOutput(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	var in domain.MfgWOReceiveInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.ReceiveWOOutput(c.Request.Context(), id, in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}

func (h *ERPManufacturingHandler) ListShopFloorLogs(c *gin.Context) {
	items, err := h.svc.ListShopFloorLogs(c.Request.Context(), dnaQueryInt64(c, "wo_id"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPManufacturingHandler) RecordShopFloorLog(c *gin.Context) {
	var in domain.MfgShopFloorLogInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.RecordShopFloorLog(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}

func (h *ERPManufacturingHandler) ListMachines(c *gin.Context) {
	items, err := h.svc.ListMachines(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPManufacturingHandler) UpsertMachine(c *gin.Context) {
	var in domain.CMMSMachineUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertMachine(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPManufacturingHandler) ListPMSchedules(c *gin.Context) {
	items, err := h.svc.ListPMSchedules(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPManufacturingHandler) CreatePMSchedule(c *gin.Context) {
	var in domain.CMMSPMScheduleInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreatePMSchedule(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPManufacturingHandler) ListMaintWOs(c *gin.Context) {
	items, err := h.svc.ListMaintWOs(c.Request.Context(), c.Query("status"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPManufacturingHandler) CreateMaintWO(c *gin.Context) {
	var in domain.CMMSMaintWOCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateMaintWO(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPManufacturingHandler) CompleteMaintWO(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	var in domain.CMMSMaintWOCompleteInput
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.CompleteMaintWO(c.Request.Context(), id, in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
