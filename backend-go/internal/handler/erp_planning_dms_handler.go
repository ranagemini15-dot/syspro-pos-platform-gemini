package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPPlanningDMSHandler struct {
	svc *service.ERPPlanningDMSService
}

func NewERPPlanningDMSHandler(svc *service.ERPPlanningDMSService) *ERPPlanningDMSHandler {
	return &ERPPlanningDMSHandler{svc: svc}
}

func (h *ERPPlanningDMSHandler) ListMRPPolicies(c *gin.Context) {
	items, err := h.svc.ListMRPPolicies(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPPlanningDMSHandler) UpsertMRPPolicy(c *gin.Context) {
	var in domain.MRPItemPolicyInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.UpsertMRPPolicy(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPPlanningDMSHandler) ListMRPRuns(c *gin.Context) {
	items, err := h.svc.ListMRPRuns(c.Request.Context())
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPPlanningDMSHandler) GetMRPRun(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.GetMRPRun(c.Request.Context(), id)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPPlanningDMSHandler) ExecuteMRPRun(c *gin.Context) {
	var in domain.MRPRunExecuteInput
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.ExecuteMRPRun(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPPlanningDMSHandler) ReleaseMRPPlannedOrder(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.ReleaseMRPPlannedOrder(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPPlanningDMSHandler) GetCRPCapacityHeatmap(c *gin.Context) {
	hDays, _ := strconv.Atoi(c.DefaultQuery("horizon_days", "30"))
	items, err := h.svc.GetCRPCapacityHeatmap(c.Request.Context(), hDays)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (h *ERPPlanningDMSHandler) ListCashRequests(c *gin.Context) {
	items, err := h.svc.ListCashRequests(c.Request.Context(), c.Query("status"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPPlanningDMSHandler) CreateCashRequest(c *gin.Context) {
	var in domain.FinCashRequestCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateCashRequest(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPPlanningDMSHandler) ApproveCashRequest(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.ApproveCashRequest(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPPlanningDMSHandler) DisburseCashRequest(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.DisburseCashRequest(c.Request.Context(), id, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPPlanningDMSHandler) RejectCashRequest(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	var in struct{ Notes string `json:"notes"` }
	_ = c.ShouldBindJSON(&in)
	res, err := h.svc.RejectCashRequest(c.Request.Context(), id, in.Notes, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}

func (h *ERPPlanningDMSHandler) ListDMSDocuments(c *gin.Context) {
	items, err := h.svc.ListDMSDocuments(c.Request.Context(), c.Query("category"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPPlanningDMSHandler) GetDMSDocument(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	res, err := h.svc.GetDMSDocument(c.Request.Context(), id)
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, res)
}
func (h *ERPPlanningDMSHandler) CreateDMSDocument(c *gin.Context) {
	var in domain.DMSDocumentCreateInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.CreateDMSDocument(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
func (h *ERPPlanningDMSHandler) AddDMSRevision(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 { c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"}); return }
	var in domain.DMSRevisionAddInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.AddDMSRevision(c.Request.Context(), id, in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}

func (h *ERPPlanningDMSHandler) ListDocComments(c *gin.Context) {
	items, err := h.svc.ListDocComments(c.Request.Context(), c.Query("doc_type"), c.Query("doc_id"))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusOK, gin.H{"items": items})
}
func (h *ERPPlanningDMSHandler) AddDocComment(c *gin.Context) {
	var in domain.ERPDocCommentInput
	if err := c.ShouldBindJSON(&in); err != nil { c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"}); return }
	res, err := h.svc.AddDocComment(c.Request.Context(), in, scmActor(c))
	if err != nil { dnaHandleErr(c, err); return }
	c.JSON(http.StatusCreated, res)
}
