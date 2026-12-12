package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *AccountingHandler) ListCurrencies(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	inc := strings.EqualFold(c.Query("include_inactive"), "true") || c.Query("include_inactive") == "1"
	items, err := h.svc.ListCurrencies(c.Request.Context(), claims, inc)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) UpsertCurrency(c *gin.Context) {
	var req domain.FinCurrencyUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.UpsertCurrency(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ListExchangeRates(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	limit, _ := strconv.Atoi(c.Query("limit"))
	items, err := h.svc.ListExchangeRates(
		c.Request.Context(), claims,
		accQueryInt64(c, "entity_id"),
		c.Query("from_currency"),
		c.Query("rate_type"),
		limit,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) UpsertExchangeRate(c *gin.Context) {
	var req domain.FinExchangeRateUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.UpsertExchangeRate(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) ResolveExchangeRate(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	res, err := h.svc.ResolveExchangeRate(
		c.Request.Context(), claims,
		accQueryInt64(c, "entity_id"),
		c.Query("from_currency"),
		c.Query("rate_type"),
		c.Query("date"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *AccountingHandler) GetCashBankPositions(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	items, err := h.svc.GetCashBankPositions(
		c.Request.Context(), claims,
		accQueryInt64(c, "entity_id"),
		c.Query("as_of_date"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	var totalBal float64
	for _, it := range items {
		totalBal += it.Balance
	}
	respondOK(c, gin.H{"items": items, "count": len(items), "total_balance": totalBal})
}

func (h *AccountingHandler) ListCashVouchers(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	limit, _ := strconv.Atoi(c.Query("limit"))
	items, err := h.svc.ListCashVouchers(c.Request.Context(), claims, domain.FinCashVoucherFilter{
		EntityID:    accQueryInt64(c, "entity_id"),
		VoucherType: c.Query("voucher_type"),
		Status:      c.Query("status"),
		StartDate:   c.Query("tgl_awal"),
		EndDate:     c.Query("tgl_akhir"),
		Search:      c.Query("q"),
		Limit:       limit,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *AccountingHandler) GetCashVoucherByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "voucher_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.GetCashVoucherByID(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) CreateCashVoucher(c *gin.Context) {
	var req domain.FinCashVoucherCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.CreateCashVoucher(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) PostCashVoucher(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "voucher_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.PostCashVoucher(c.Request.Context(), claims, id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}

func (h *AccountingHandler) VoidCashVoucher(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "voucher_id tidak valid")
		return
	}
	var req domain.FinCashVoucherVoidInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	doc, err := h.svc.VoidCashVoucher(c.Request.Context(), claims, id, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, doc)
}
