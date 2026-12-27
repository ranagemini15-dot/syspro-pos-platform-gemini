package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// SalesO2CHandler exposes B2B Order-to-Cash endpoints (SQ -> SO -> DO -> AR Invoice & Sales Return / CN).
type SalesO2CHandler struct {
	svc *service.SalesO2CService
}

func NewSalesO2CHandler(svc *service.SalesO2CService) *SalesO2CHandler {
	return &SalesO2CHandler{svc: svc}
}

func o2cFilter(c *gin.Context) domain.O2CListFilter {
	return domain.O2CListFilter{
		Status: c.Query("status"),
		Search: c.Query("q"),
		Limit:  parseIntQuery(c, "limit", 50),
	}
}

func (h *SalesO2CHandler) ListQuotations(c *gin.Context) {
	items, err := h.svc.ListQuotations(c.Request.Context(), o2cFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *SalesO2CHandler) GetQuotation(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "quotation_id tidak valid")
		return
	}
	it, err := h.svc.GetQuotation(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}

func (h *SalesO2CHandler) CreateQuotation(c *gin.Context) {
	var in domain.SalesQuotationCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateQuotation(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}

func (h *SalesO2CHandler) UpdateQuotationStatus(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "quotation_id tidak valid")
		return
	}
	var in struct {
		Status string `json:"status"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.UpdateQuotationStatus(c.Request.Context(), id, in.Status, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *SalesO2CHandler) ConvertQuotationToSO(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "quotation_id tidak valid")
		return
	}
	var in struct {
		WarehouseID int64 `json:"warehouse_id"`
	}
	_ = c.ShouldBindJSON(&in)
	actor, _, _, _ := erpActor(c)
	so, err := h.svc.ConvertQuotationToSO(c.Request.Context(), id, in.WarehouseID, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, so)
}

func (h *SalesO2CHandler) ListSalesOrders(c *gin.Context) {
	items, err := h.svc.ListSalesOrders(c.Request.Context(), o2cFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *SalesO2CHandler) GetSalesOrder(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "so_id tidak valid")
		return
	}
	it, err := h.svc.GetSalesOrder(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}

func (h *SalesO2CHandler) CreateSalesOrder(c *gin.Context) {
	var in domain.SalesOrderCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateSalesOrder(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}

func (h *SalesO2CHandler) ConfirmSalesOrder(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "so_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.ConfirmSalesOrder(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *SalesO2CHandler) CancelSalesOrder(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "so_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CancelSalesOrder(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *SalesO2CHandler) ListDeliveryOrders(c *gin.Context) {
	items, err := h.svc.ListDeliveryOrders(c.Request.Context(), o2cFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *SalesO2CHandler) GetDeliveryOrder(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "do_id tidak valid")
		return
	}
	it, err := h.svc.GetDeliveryOrder(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}

func (h *SalesO2CHandler) CreateDeliveryOrder(c *gin.Context) {
	var in domain.DeliveryOrderCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateDeliveryOrder(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}

func (h *SalesO2CHandler) ShipDeliveryOrder(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "do_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.ShipDeliveryOrder(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *SalesO2CHandler) MarkDeliveryOrderDelivered(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "do_id tidak valid")
		return
	}
	var in domain.DeliveryOrderPODInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.MarkDeliveryOrderDelivered(c.Request.Context(), id, in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *SalesO2CHandler) ConvertDOToARInvoice(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "do_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	inv, err := h.svc.ConvertDOToARInvoice(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, inv)
}

func (h *SalesO2CHandler) ListSalesReturnCNs(c *gin.Context) {
	items, err := h.svc.ListSalesReturnCNs(c.Request.Context(), o2cFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *SalesO2CHandler) GetSalesReturnCN(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "return_id tidak valid")
		return
	}
	it, err := h.svc.GetSalesReturnCN(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}

func (h *SalesO2CHandler) CreateSalesReturnCN(c *gin.Context) {
	var in domain.SalesReturnCNCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateSalesReturnCN(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}

func (h *SalesO2CHandler) PostSalesReturnCN(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "return_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.PostSalesReturnCN(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
