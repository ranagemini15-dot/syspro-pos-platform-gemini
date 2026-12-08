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

// --- Inventory Requests (Store Replenishment & Event/Exhibition Support) ---

func (h *BackofficeHandler) ListInventoryRequests(c *gin.Context) {
	items, err := h.repo.ListInventoryRequests(
		c.Request.Context(),
		c.Query("status"),
		c.Query("request_type"),
		parseOptionalInt64Query(c, "warehouse_id"),
		c.Query("q"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) GetInventoryRequest(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "request_id tidak valid")
		return
	}
	ir, err := h.repo.GetInventoryRequest(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, ir)
}

func (h *BackofficeHandler) CreateInventoryRequest(c *gin.Context) {
	var req domain.InventoryRequestCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	ir, err := h.repo.CreateInventoryRequest(c.Request.Context(), req, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, ir)
}

func (h *BackofficeHandler) UpdateInventoryRequestStatus(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "request_id tidak valid")
		return
	}
	var req struct {
		Status string `json:"status"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	ir, err := h.repo.UpdateInventoryRequestStatus(c.Request.Context(), id, req.Status, scmActor(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, ir)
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
	onlyUnsettled := strings.EqualFold(strings.TrimSpace(c.Query("only_unsettled")), "true") || strings.TrimSpace(c.Query("only_unsettled")) == "1"
	items, err := h.repo.ListSupplierStockSalesReport(c.Request.Context(), domain.SupplierStockSalesFilter{
		StartDate:     c.Query("tgl_awal"),
		EndDate:       c.Query("tgl_akhir"),
		EntityID:      parseOptionalInt64Query(c, "entity_id"),
		WarehouseID:   parseOptionalInt64Query(c, "warehouse_id"),
		Search:        c.Query("q"),
		OnlyUnsettled: onlyUnsettled,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) GetSupplierStockSalesDetails(c *gin.Context) {
	sup := strings.TrimSpace(c.Param("kode_suplier"))
	onlySold := strings.EqualFold(strings.TrimSpace(c.Query("only_sold")), "true") || strings.TrimSpace(c.Query("only_sold")) == "1"
	onlyUnsettled := strings.EqualFold(strings.TrimSpace(c.Query("only_unsettled")), "true") || strings.TrimSpace(c.Query("only_unsettled")) == "1"
	items, err := h.repo.GetSupplierStockSalesDetails(c.Request.Context(), sup, domain.SupplierStockSalesFilter{
		StartDate:     c.Query("tgl_awal"),
		EndDate:       c.Query("tgl_akhir"),
		EntityID:      parseOptionalInt64Query(c, "entity_id"),
		WarehouseID:   parseOptionalInt64Query(c, "warehouse_id"),
		KodePameran:   c.Query("kode_pameran"),
		OnlySold:      onlySold,
		OnlyUnsettled: onlyUnsettled,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) ExportSupplierStockSalesItems(c *gin.Context) {
	onlySold := !strings.EqualFold(strings.TrimSpace(c.Query("only_sold")), "false")
	onlyUnsettled := strings.EqualFold(strings.TrimSpace(c.Query("only_unsettled")), "true") || strings.TrimSpace(c.Query("only_unsettled")) == "1"
	var multiSups []string
	if raw := strings.TrimSpace(c.Query("kode_supliers")); raw != "" {
		for _, part := range strings.Split(raw, ",") {
			if p := strings.TrimSpace(part); p != "" {
				multiSups = append(multiSups, p)
			}
		}
	}
	items, err := h.repo.GetSupplierStockSalesDetails(c.Request.Context(), c.Query("kode_suplier"), domain.SupplierStockSalesFilter{
		StartDate:     c.Query("tgl_awal"),
		EndDate:       c.Query("tgl_akhir"),
		EntityID:      parseOptionalInt64Query(c, "entity_id"),
		WarehouseID:   parseOptionalInt64Query(c, "warehouse_id"),
		KodePameran:   c.Query("kode_pameran"),
		KodeSupliers:  multiSups,
		OnlySold:      onlySold,
		OnlyUnsettled: onlyUnsettled,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}
