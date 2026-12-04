package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func scmActor(c *gin.Context) string {
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && strings.TrimSpace(claims.UserName) != "" {
		return claims.UserName
	}
	return "SYSTEM"
}

// --- Purchase Orders ---

func (h *BackofficeHandler) ListPurchaseOrders(c *gin.Context) {
	items, err := h.repo.ListPurchaseOrders(
		c.Request.Context(),
		c.Query("status"),
		parseOptionalInt64Query(c, "entity_id"),
		parseOptionalInt64Query(c, "warehouse_id"),
		c.Query("q"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) GetPurchaseOrder(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "po_id tidak valid")
		return
	}
	po, err := h.repo.GetPurchaseOrder(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, po)
}

func (h *BackofficeHandler) CreatePurchaseOrder(c *gin.Context) {
	var req domain.PurchaseOrderCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	po, err := h.repo.CreatePurchaseOrder(c.Request.Context(), req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, po)
}

func (h *BackofficeHandler) UpdatePurchaseOrderStatus(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "po_id tidak valid")
		return
	}
	var req struct {
		Status string `json:"status"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	po, err := h.repo.UpdatePurchaseOrderStatus(c.Request.Context(), id, req.Status, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, po)
}

// --- Goods Receipts (GRN) ---

func (h *BackofficeHandler) ListGoodsReceipts(c *gin.Context) {
	items, err := h.repo.ListGoodsReceipts(
		c.Request.Context(),
		parseOptionalInt64Query(c, "entity_id"),
		parseOptionalInt64Query(c, "warehouse_id"),
		c.Query("kode_suplier"),
		c.Query("q"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) GetGoodsReceipt(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "grn_id tidak valid")
		return
	}
	grn, err := h.repo.GetGoodsReceipt(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, grn)
}

func (h *BackofficeHandler) CreateGoodsReceipt(c *gin.Context) {
	var req domain.GoodsReceiptCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	grn, err := h.repo.CreateGoodsReceipt(c.Request.Context(), req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, grn)
}

// --- Multi-Warehouse & Inter-Company Stock Transfers ---

func (h *BackofficeHandler) ListStockTransfers(c *gin.Context) {
	items, err := h.repo.ListStockTransfers(
		c.Request.Context(),
		c.Query("status"),
		c.Query("transfer_mode"),
		parseOptionalInt64Query(c, "entity_id"),
		parseOptionalInt64Query(c, "warehouse_id"),
		c.Query("q"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) GetStockTransfer(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "transfer_id tidak valid")
		return
	}
	tr, err := h.repo.GetStockTransfer(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, tr)
}

func (h *BackofficeHandler) CreateStockTransfer(c *gin.Context) {
	var req domain.StockTransferCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	tr, err := h.repo.CreateStockTransfer(c.Request.Context(), req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, tr)
}

func (h *BackofficeHandler) ShipStockTransfer(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "transfer_id tidak valid")
		return
	}
	tr, err := h.repo.ShipStockTransfer(c.Request.Context(), id, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, tr)
}

func (h *BackofficeHandler) ReceiveStockTransfer(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "transfer_id tidak valid")
		return
	}
	var req domain.StockTransferReceiveInput
	_ = c.ShouldBindJSON(&req)
	tr, err := h.repo.ReceiveStockTransfer(c.Request.Context(), id, req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, tr)
}

// --- Consolidated Supplier Stock & Sales Report ---

func (h *BackofficeHandler) ListSupplierStockSalesReport(c *gin.Context) {
	items, err := h.repo.ListSupplierStockSalesReport(c.Request.Context(), domain.SupplierStockSalesFilter{
		StartDate:   c.Query("tgl_awal"),
		EndDate:     c.Query("tgl_akhir"),
		EntityID:    parseOptionalInt64Query(c, "entity_id"),
		WarehouseID: parseOptionalInt64Query(c, "warehouse_id"),
		Search:      c.Query("q"),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) GetSupplierStockSalesDetails(c *gin.Context) {
	sup := strings.TrimSpace(c.Param("kode_suplier"))
	if sup == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_suplier wajib diisi")
		return
	}
	items, err := h.repo.GetSupplierStockSalesDetails(c.Request.Context(), sup, domain.SupplierStockSalesFilter{
		StartDate:   c.Query("tgl_awal"),
		EndDate:     c.Query("tgl_akhir"),
		EntityID:    parseOptionalInt64Query(c, "entity_id"),
		WarehouseID: parseOptionalInt64Query(c, "warehouse_id"),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}
