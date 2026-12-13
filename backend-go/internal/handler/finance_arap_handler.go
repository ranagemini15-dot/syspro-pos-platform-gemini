package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func finDocFilterFromQuery(c *gin.Context) domain.FinDocListFilter {
	limit, _ := strconv.Atoi(c.Query("limit"))
	return domain.FinDocListFilter{
		EntityID:  accQueryInt64(c, "entity_id"),
		BranchID:  accQueryOptInt64(c, "branch_id"),
		OutletID:  accQueryOptInt64(c, "outlet_id"),
		Status:    c.Query("status"),
		StartDate: c.Query("tgl_awal"),
		EndDate:   c.Query("tgl_akhir"),
		Search:    c.Query("q"),
		Limit:     limit,
	}
}

func (h *AccountingHandler) ListEventBillingCandidates(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	limit, _ := strconv.Atoi(c.Query("limit"))
	items, err := h.svc.ListEventBillingCandidates(
		c.Request.Context(), claims,
		accQueryInt64(c, "entity_id"),
		c.Query("q"),
		limit,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}
func (h *AccountingHandler) ListARInvoices(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListARInvoices(c.Request.Context(), claims, finDocFilterFromQuery(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetARInvoiceByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invoice_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.GetARInvoiceByID(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) CreateARInvoice(c *gin.Context) {
	var req domain.FinARInvoiceCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.CreateARInvoice(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) PostARInvoice(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invoice_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.PostARInvoice(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) VoidARInvoice(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invoice_id tidak valid")
		return
	}
	var req domain.FinCashVoucherVoidInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.VoidARInvoice(c.Request.Context(), claims, id, req.Reason)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) ListAPReceiptCandidates(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	limit, _ := strconv.Atoi(c.Query("limit"))
	res, err := h.svc.ListAPReceiptCandidates(
		c.Request.Context(), claims,
		accQueryInt64(c, "entity_id"),
		c.Query("kode_suplier"),
		c.Query("q"),
		limit,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
func (h *AccountingHandler) PreviewAPBillThreeWayMatch(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	billAmt, _ := strconv.ParseFloat(c.Query("bill_amount"), 64)
	res, err := h.svc.PreviewAPBillThreeWayMatch(
		c.Request.Context(), claims,
		accQueryInt64(c, "entity_id"),
		accQueryOptInt64(c, "po_id"),
		accQueryOptInt64(c, "grn_id"),
		billAmt,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ListAPBills(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListAPBills(c.Request.Context(), claims, finDocFilterFromQuery(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetAPBillByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "bill_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.GetAPBillByID(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) CreateAPBill(c *gin.Context) {
	var req domain.FinAPBillCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.CreateAPBill(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) PostAPBill(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "bill_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.PostAPBill(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) VoidAPBill(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "bill_id tidak valid")
		return
	}
	var req domain.FinCashVoucherVoidInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.VoidAPBill(c.Request.Context(), claims, id, req.Reason)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) ListPaymentAllocations(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListPaymentAllocations(c.Request.Context(), claims, finDocFilterFromQuery(c), c.Query("allocation_type"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetPaymentAllocationByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "allocation_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.GetPaymentAllocationByID(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) CreatePaymentAllocation(c *gin.Context) {
	var req domain.FinPaymentAllocationCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.CreatePaymentAllocation(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) VoidPaymentAllocation(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "allocation_id tidak valid")
		return
	}
	var req domain.FinCashVoucherVoidInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.VoidPaymentAllocation(c.Request.Context(), claims, id, req.Reason)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) ListHRISDeductionBatches(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListHRISDeductionBatches(c.Request.Context(), claims, accQueryInt64(c, "entity_id"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) SettleHRISDeductionBatch(c *gin.Context) {
	var req domain.FinHRISBatchSettleInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.SettleHRISDeductionBatch(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}
