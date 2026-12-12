package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type AccountingHandler struct {
	svc *service.AccountingService
}

func NewAccountingHandler(svc *service.AccountingService) *AccountingHandler {
	return &AccountingHandler{svc: svc}
}

func accQueryInt64(c *gin.Context, key string) int64 {
	raw := strings.TrimSpace(c.Query(key))
	if raw == "" {
		return 0
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || v < 0 {
		return 0
	}
	return v
}

func accQueryOptInt64(c *gin.Context, key string) *int64 {
	v := accQueryInt64(c, key)
	if v <= 0 {
		return nil
	}
	return &v
}

func (h *AccountingHandler) ListCOA(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListCOA(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), c.Query("account_type"), c.Query("q"), strings.EqualFold(c.Query("include_inactive"), "true"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) UpsertCOA(c *gin.Context) {
	var req domain.AccCOAUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.UpsertCOA(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) DeactivateCOA(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "account_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	if err := h.svc.DeactivateCOA(c.Request.Context(), claims, id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"account_id": id, "is_active": false})
}

func (h *AccountingHandler) ListMappings(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListMappings(c.Request.Context(), claims, accQueryInt64(c, "entity_id"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) UpsertMapping(c *gin.Context) {
	var req domain.AccMappingUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.UpsertMapping(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ListPeriods(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListPeriods(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), parseIntQuery(c, "fiscal_year", 0))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) EnsureYearPeriods(c *gin.Context) {
	var req struct {
		EntityID   int64 `json:"entity_id"`
		FiscalYear int   `json:"fiscal_year"`
	}
	_ = c.ShouldBindJSON(&req)
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.EnsureYearPeriods(c.Request.Context(), claims, req.EntityID, req.FiscalYear)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) UpdatePeriodStatus(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "period_id tidak valid")
		return
	}
	var req domain.AccPeriodStatusInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.UpdatePeriodStatus(c.Request.Context(), claims, id, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ListJournals(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListJournals(c.Request.Context(), claims, domain.AccJournalFilter{
		EntityID: accQueryInt64(c, "entity_id"), StartDate: c.Query("tgl_awal"), EndDate: c.Query("tgl_akhir"),
		Status: c.Query("status"), JournalType: c.Query("journal_type"), SourceModule: c.Query("source_module"),
		Search: c.Query("q"), Limit: parseIntQuery(c, "limit", 200),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetJournalByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "journal_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.GetJournalByID(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) CreateManualJournal(c *gin.Context) {
	var req domain.AccJournalCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.CreateManualJournal(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, res)
}

func (h *AccountingHandler) PostDraftJournal(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "journal_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.PostDraftJournal(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ReverseJournal(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "journal_id tidak valid")
		return
	}
	var req domain.AccJournalReverseInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.ReverseJournal(c.Request.Context(), claims, id, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) AutoPostPendingBatch(c *gin.Context) {
	var req domain.AccAutoPostBatchInput
	_ = c.ShouldBindJSON(&req)
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.AutoPostPendingBatch(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ListReconciliations(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListReconciliations(c.Request.Context(), claims, accQueryInt64(c, "entity_id"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) CreateReconciliation(c *gin.Context) {
	var req domain.AccReconcileCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.CreateReconciliation(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, res)
}

func (h *AccountingHandler) ListOpenItems(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.ListOpenItems(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), c.Query("category"), c.Query("status"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetTrialBalance(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.GetTrialBalance(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), c.Query("tgl_awal"), c.Query("tgl_akhir"), accQueryOptInt64(c, "outlet_id"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetGeneralLedger(c *gin.Context) {
	accID := accQueryInt64(c, "account_id")
	if accID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_INPUT", "account_id wajib diisi")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	opening, items, err := h.svc.GetGeneralLedger(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), accID, c.Query("tgl_awal"), c.Query("tgl_akhir"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"opening_balance": opening, "items": items, "count": len(items)})
}

func (h *AccountingHandler) GetProfitLoss(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.GetProfitLoss(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), c.Query("tgl_awal"), c.Query("tgl_akhir"), accQueryOptInt64(c, "outlet_id"), c.Query("event_code"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) GetBalanceSheet(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.GetBalanceSheet(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), c.Query("as_of_date"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) GetCashFlowSummary(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.GetCashFlowSummary(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), c.Query("tgl_awal"), c.Query("tgl_akhir"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetTaxSummary(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.GetTaxSummary(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), c.Query("tgl_awal"), c.Query("tgl_akhir"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetPendingCutOffSummary(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.GetPendingCutOffSummary(c.Request.Context(), claims, accQueryInt64(c, "entity_id"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ListUnpostedQueue(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	limit := int(accQueryInt64(c, "limit"))
	items, err := h.svc.ListUnpostedQueue(c.Request.Context(), claims, accQueryInt64(c, "entity_id"), c.Query("module"), limit)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetPeriodCloseReadiness(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "period_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.GetPeriodCloseReadiness(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ExecutePeriodClose(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "period_id tidak valid")
		return
	}
	var req domain.AccPeriodCloseInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.ExecutePeriodClose(c.Request.Context(), claims, id, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) PreviewUnpostedItem(c *gin.Context) {
	var req domain.AccUnpostedPreviewInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.PreviewUnpostedItem(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) PostSelectedUnposted(c *gin.Context) {
	var req domain.AccPostSelectedInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.PostSelectedUnposted(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
