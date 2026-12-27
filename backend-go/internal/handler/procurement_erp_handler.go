package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// ProcurementERPHandler exposes ERP Phase 3 P2P endpoints (PR, RFQ, RTV/DN, Landed Cost).
type ProcurementERPHandler struct {
	svc *service.ProcurementERPService
}

func NewProcurementERPHandler(svc *service.ProcurementERPService) *ProcurementERPHandler {
	return &ProcurementERPHandler{svc: svc}
}

func p2pFilter(c *gin.Context) domain.P2PListFilter {
	return domain.P2PListFilter{
		Status: c.Query("status"),
		Search: c.Query("q"),
		Limit:  parseIntQuery(c, "limit", 50),
	}
}

func (h *ProcurementERPHandler) ListPRs(c *gin.Context) {
	items, err := h.svc.ListPRs(c.Request.Context(), p2pFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *ProcurementERPHandler) GetPR(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "pr_id tidak valid")
		return
	}
	it, err := h.svc.GetPR(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}
func (h *ProcurementERPHandler) CreatePR(c *gin.Context) {
	var in domain.PurchaseRequisitionCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreatePR(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *ProcurementERPHandler) ApprovePR(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "pr_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.ApprovePR(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
func (h *ProcurementERPHandler) CancelPR(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "pr_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CancelPR(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
func (h *ProcurementERPHandler) ConvertPRToPO(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "pr_id tidak valid")
		return
	}
	var in struct {
		KodeSuplier  string `json:"kode_suplier"`
		SupplierName string `json:"supplier_name"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	poID, poNo, err := h.svc.ConvertPRToPO(c.Request.Context(), id, in.KodeSuplier, in.SupplierName, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, gin.H{"po_id": poID, "po_no": poNo})
}
func (h *ProcurementERPHandler) ConvertPRToRFQ(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "pr_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	rfq, err := h.svc.ConvertPRToRFQ(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, rfq)
}

func (h *ProcurementERPHandler) ListRFQs(c *gin.Context) {
	items, err := h.svc.ListRFQs(c.Request.Context(), p2pFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *ProcurementERPHandler) GetRFQ(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "rfq_id tidak valid")
		return
	}
	it, err := h.svc.GetRFQ(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}
func (h *ProcurementERPHandler) CreateRFQ(c *gin.Context) {
	var in domain.PurchaseRFQCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateRFQ(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *ProcurementERPHandler) AddRFQQuote(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "rfq_id tidak valid")
		return
	}
	var in domain.PurchaseRFQQuoteInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	saved, err := h.svc.AddRFQQuote(c.Request.Context(), id, in)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *ProcurementERPHandler) AwardRFQ(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "rfq_id tidak valid")
		return
	}
	var in struct {
		QuoteID int64 `json:"quote_id"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	poID, poNo, err := h.svc.AwardRFQToPO(c.Request.Context(), id, in.QuoteID, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, gin.H{"po_id": poID, "po_no": poNo})
}

func (h *ProcurementERPHandler) ListReturns(c *gin.Context) {
	items, err := h.svc.ListPurchaseReturnDNs(c.Request.Context(), p2pFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *ProcurementERPHandler) GetReturn(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "rtv_id tidak valid")
		return
	}
	it, err := h.svc.GetPurchaseReturnDN(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}
func (h *ProcurementERPHandler) CreateReturn(c *gin.Context) {
	var in domain.PurchaseReturnDNCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreatePurchaseReturnDN(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *ProcurementERPHandler) PostReturn(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "rtv_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.PostPurchaseReturnDN(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *ProcurementERPHandler) ListLandedCosts(c *gin.Context) {
	items, err := h.svc.ListLandedCosts(c.Request.Context(), p2pFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *ProcurementERPHandler) GetLandedCost(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "landed_cost_id tidak valid")
		return
	}
	it, err := h.svc.GetLandedCost(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}
func (h *ProcurementERPHandler) CreateLandedCost(c *gin.Context) {
	var in domain.LandedCostCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateLandedCost(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *ProcurementERPHandler) PostLandedCost(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "landed_cost_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.PostLandedCost(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
