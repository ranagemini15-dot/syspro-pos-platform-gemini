package handler

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// FinanceControllingHandler exposes ERP Phase 5 Finance & Controlling endpoints.
type FinanceControllingHandler struct {
	svc *service.FinanceControllingService
}

func NewFinanceControllingHandler(svc *service.FinanceControllingService) *FinanceControllingHandler {
	return &FinanceControllingHandler{svc: svc}
}

func parseOptionalEntityID(c *gin.Context) *int64 {
	if raw := c.Query("entity_id"); raw != "" {
		if v, err := strconv.ParseInt(raw, 10, 64); err == nil && v > 0 {
			return &v
		}
	}
	return nil
}

// Budgets
func (h *FinanceControllingHandler) ListBudgets(c *gin.Context) {
	items, err := h.svc.ListBudgets(c.Request.Context(), parseOptionalEntityID(c), parseIntQuery(c, "year", 0))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *FinanceControllingHandler) GetBudget(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "budget_id tidak valid")
		return
	}
	it, err := h.svc.GetBudget(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}
func (h *FinanceControllingHandler) CreateBudget(c *gin.Context) {
	var in domain.FinBudgetCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateBudget(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *FinanceControllingHandler) UpdateBudgetStatus(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "budget_id tidak valid")
		return
	}
	var body struct {
		Status string `json:"status"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.UpdateBudgetStatus(c.Request.Context(), id, body.Status, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
func (h *FinanceControllingHandler) GetBudgetVarianceReport(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "budget_id tidak valid")
		return
	}
	rep, err := h.svc.GetBudgetVarianceReport(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, rep)
}

// Bank Statements & Auto-Reconcile
func (h *FinanceControllingHandler) ListBankStatements(c *gin.Context) {
	items, err := h.svc.ListBankStatements(c.Request.Context(), parseOptionalEntityID(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *FinanceControllingHandler) GetBankStatement(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "statement_id tidak valid")
		return
	}
	it, err := h.svc.GetBankStatement(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}
func (h *FinanceControllingHandler) ImportBankStatement(c *gin.Context) {
	var in domain.FinBankStatementImportInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.ImportBankStatement(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *FinanceControllingHandler) AutoReconcileBankStatement(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "statement_id tidak valid")
		return
	}
	actor, _, _, _ := erpActor(c)
	res, err := h.svc.AutoReconcileBankStatement(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
func (h *FinanceControllingHandler) ManualMatchStatementLine(c *gin.Context) {
	lineID, err := strconv.ParseInt(c.Param("line_id"), 10, 64)
	if err != nil || lineID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "stmt_line_id tidak valid")
		return
	}
	var in domain.FinBankLineMatchInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.ManualMatchStatementLine(c.Request.Context(), lineID, in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// Inter-Company & Consolidation
func (h *FinanceControllingHandler) ListInterCompanyTxs(c *gin.Context) {
	items, err := h.svc.ListInterCompanyTxs(c.Request.Context(), c.Query("status"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *FinanceControllingHandler) CreateInterCompanyTx(c *gin.Context) {
	var in domain.InterCompanyCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateInterCompanyTx(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *FinanceControllingHandler) SettleInterCompanyTx(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "interco_id tidak valid")
		return
	}
	var in domain.InterCompanySettleInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.SettleInterCompanyTx(c.Request.Context(), id, in.PaidAmount, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
func (h *FinanceControllingHandler) GetConsolidationReport(c *gin.Context) {
	year := parseIntQuery(c, "year", time.Now().Year())
	month := parseIntQuery(c, "month", 0)
	rep, err := h.svc.GetConsolidationReport(c.Request.Context(), year, month)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, rep)
}

// Tax Center & CSV e-Faktur Export
func (h *FinanceControllingHandler) GetTaxCenterSummary(c *gin.Context) {
	rep, err := h.svc.GetTaxCenterSummary(c.Request.Context(), domain.TaxCenterFilter{
		EntityID: parseOptionalEntityID(c),
		Year:     parseIntQuery(c, "year", time.Now().Year()),
		Month:    parseIntQuery(c, "month", 0),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, rep)
}
func (h *FinanceControllingHandler) ExportTaxCenterCSV(c *gin.Context) {
	year := parseIntQuery(c, "year", time.Now().Year())
	month := parseIntQuery(c, "month", 0)
	rep, err := h.svc.GetTaxCenterSummary(c.Request.Context(), domain.TaxCenterFilter{
		EntityID: parseOptionalEntityID(c),
		Year:     year,
		Month:    month,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	_ = w.Write([]string{"TAX_TYPE", "DOC_MODULE", "DOC_NO", "DOC_DATE", "ENTITY", "PARTNER", "TAX_CODE", "TAX_RATE", "DPP_BASE", "TAX_AMOUNT"})
	for _, ln := range rep.Lines {
		_ = w.Write([]string{
			ln.TaxType, ln.DocModule, ln.DocNo, ln.DocDate, ln.EntityName, ln.Partner, ln.TaxCode,
			fmt.Sprintf("%.2f", ln.TaxRate), fmt.Sprintf("%.2f", ln.DPPBase), fmt.Sprintf("%.2f", ln.TaxAmount),
		})
	}
	w.Flush()
	filename := fmt.Sprintf("tax-center-%04d-%02d.csv", year, month)
	c.Header("Content-Disposition", `attachment; filename="`+filename+`"`)
	c.Data(http.StatusOK, "text/csv; charset=utf-8", buf.Bytes())
}
