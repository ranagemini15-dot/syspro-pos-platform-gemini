package handler

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPCoreDNAHandler struct {
	svc *service.ERPCoreDNAService
}

func NewERPCoreDNAHandler(svc *service.ERPCoreDNAService) *ERPCoreDNAHandler {
	return &ERPCoreDNAHandler{svc: svc}
}

func dnaHandleErr(c *gin.Context, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidInput):
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
	case errors.Is(err, domain.ErrNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
	case errors.Is(err, domain.ErrForbidden):
		c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
	default:
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
	}
}

func dnaActor(c *gin.Context) string {
	return scmActor(c)
}

func dnaQueryInt64(c *gin.Context, key string) *int64 {
	raw := c.Query(key)
	if raw == "" {
		return nil
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || v <= 0 {
		return nil
	}
	return &v
}

// --- Sub-Accounts ---

func (h *ERPCoreDNAHandler) ListSubAccounts(c *gin.Context) {
	items, err := h.svc.ListSubAccounts(c.Request.Context(), dnaQueryInt64(c, "entity_id"), c.Query("include_inactive") == "true")
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (h *ERPCoreDNAHandler) UpsertSubAccount(c *gin.Context) {
	var in domain.AccSubAccountUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.UpsertSubAccount(c.Request.Context(), in, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

// --- 44-Key Product Line Posting Matrix ---

func (h *ERPCoreDNAHandler) ListPostingKeyCatalog(c *gin.Context) {
	items, err := h.svc.ListPostingKeyCatalog(c.Request.Context())
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (h *ERPCoreDNAHandler) ListProductLinePostings(c *gin.Context) {
	entID, _ := strconv.ParseInt(c.Query("entity_id"), 10, 64)
	plID, _ := strconv.ParseInt(c.Query("product_line_id"), 10, 64)
	items, err := h.svc.ListProductLinePostings(c.Request.Context(), entID, plID)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (h *ERPCoreDNAHandler) BatchUpsertProductLinePostings(c *gin.Context) {
	var in domain.AccProductLinePostingBatchInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	items, err := h.svc.BatchUpsertProductLinePostings(c.Request.Context(), in, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// --- Multi-Tier Pricelist Engine ---

func (h *ERPCoreDNAHandler) ListPriceLists(c *gin.Context) {
	items, err := h.svc.ListPriceLists(c.Request.Context(), c.Query("include_inactive") == "true")
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (h *ERPCoreDNAHandler) GetPriceList(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.GetPriceList(c.Request.Context(), id)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCoreDNAHandler) UpsertPriceList(c *gin.Context) {
	var in domain.ERPPriceListUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.UpsertPriceList(c.Request.Context(), in, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCoreDNAHandler) UpsertPriceListItem(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	var in domain.ERPPriceListItemUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.UpsertPriceListItem(c.Request.Context(), id, in, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCoreDNAHandler) DeletePriceListItem(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	itemID, err2 := strconv.ParseInt(c.Param("itemId"), 10, 64)
	if err != nil || err2 != nil || id <= 0 || itemID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "parameter id tidak valid"})
		return
	}
	if err := h.svc.DeletePriceListItem(c.Request.Context(), id, itemID); err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}

func (h *ERPCoreDNAHandler) EvaluatePricelist(c *gin.Context) {
	var req domain.PricelistEvalRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.EvaluatePricelist(c.Request.Context(), req)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

// --- Warehouse Governance & Assembly ---

func (h *ERPCoreDNAHandler) ListWarehouseGovernance(c *gin.Context) {
	items, err := h.svc.ListWarehouseGovernance(c.Request.Context())
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (h *ERPCoreDNAHandler) UpdateWarehouseGovernance(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	var in domain.WarehouseGovernanceUpdateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.UpdateWarehouseGovernance(c.Request.Context(), id, in, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCoreDNAHandler) ListWMSAssemblies(c *gin.Context) {
	items, err := h.svc.ListWMSAssemblies(c.Request.Context(), dnaQueryInt64(c, "warehouse_id"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (h *ERPCoreDNAHandler) GetWMSAssembly(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.GetWMSAssembly(c.Request.Context(), id)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCoreDNAHandler) CreateWMSAssembly(c *gin.Context) {
	var in domain.WMSAssemblyCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.CreateWMSAssembly(c.Request.Context(), in, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}

func (h *ERPCoreDNAHandler) PostWMSAssembly(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.PostWMSAssembly(c.Request.Context(), id, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

// --- Standard Cost Review & Rollup ---

func (h *ERPCoreDNAHandler) ListStdCostRuns(c *gin.Context) {
	items, err := h.svc.ListStdCostRuns(c.Request.Context(), dnaQueryInt64(c, "entity_id"))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (h *ERPCoreDNAHandler) GetStdCostRun(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.GetStdCostRun(c.Request.Context(), id)
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCoreDNAHandler) GenerateStdCostRun(c *gin.Context) {
	var in domain.FinStdCostRunCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.GenerateStdCostRun(c.Request.Context(), in, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusCreated, res)
}

func (h *ERPCoreDNAHandler) UpdateStdCostItemDecision(c *gin.Context) {
	runID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	itemID, err2 := strconv.ParseInt(c.Param("itemId"), 10, 64)
	if err != nil || err2 != nil || runID <= 0 || itemID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "parameter id tidak valid"})
		return
	}
	var in domain.FinStdCostItemDecisionInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payload tidak valid"})
		return
	}
	res, err := h.svc.UpdateStdCostItemDecision(c.Request.Context(), runID, itemID, in, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *ERPCoreDNAHandler) PostStdCostRun(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id tidak valid"})
		return
	}
	res, err := h.svc.PostStdCostRun(c.Request.Context(), id, dnaActor(c))
	if err != nil {
		dnaHandleErr(c, err)
		return
	}
	c.JSON(http.StatusOK, res)
}
