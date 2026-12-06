package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// SimulatePromoCart handles POST /api/v1/backoffice/promos/simulate.
// Executes the production RepricingEngine in dry-run mode (no CFD broadcast) with HPP margin audit.
func (h *POSHandler) SimulatePromoCart(c *gin.Context) {
	var req domain.RepriceCartInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repricingEngine.SimulateWithMarginAudit(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// GetPromoEventAnalytics handles GET /api/v1/backoffice/promos/analytics?date_from=...&date_to=...
func (h *BackofficeHandler) GetPromoEventAnalytics(c *gin.Context) {
	res, err := h.repo.GetPromoEventAnalytics(
		c.Request.Context(),
		c.Query("date_from"),
		c.Query("date_to"),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// ListPromoVouchers handles GET /api/v1/backoffice/promos/vouchers
func (h *BackofficeHandler) ListPromoVouchers(c *gin.Context) {
	var eventID int64
	if raw := strings.TrimSpace(c.Query("event_id")); raw != "" {
		eventID, _ = strconv.ParseInt(raw, 10, 64)
	}
	items, err := h.repo.ListPromoVouchers(
		c.Request.Context(),
		c.Query("batch_code"),
		c.Query("status"),
		eventID,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GeneratePromoVoucherBatch handles POST /api/v1/backoffice/promos/vouchers/batch
func (h *BackofficeHandler) GeneratePromoVoucherBatch(c *gin.Context) {
	var req domain.PromoVoucherBatchGenerateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := "admin"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	batchCode, items, err := h.repo.GeneratePromoVoucherBatch(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{
		"batch_code": batchCode,
		"items":      items,
		"count":      len(items),
	})
}

// RevokePromoVoucher handles PATCH /api/v1/backoffice/promos/vouchers/:id/revoke
func (h *BackofficeHandler) RevokePromoVoucher(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "voucher_id tidak valid")
		return
	}
	actor := "admin"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	if err := h.repo.RevokePromoVoucher(c.Request.Context(), id, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"voucher_id": id, "status": "REVOKED"})
}

// UpdateEventPaymentStatus handles PATCH /api/v1/backoffice/events/:id/payment
func (h *BackofficeHandler) UpdateEventPaymentStatus(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "event_id tidak valid")
		return
	}
	var req domain.EventPaymentUpdateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor := "admin"
	if claims, ok := middleware.GetAuthClaims(c); ok && claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	if err := h.repo.UpdateEventPaymentStatus(c.Request.Context(), id, req, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{
		"event_id":       id,
		"payment_status": strings.ToUpper(strings.TrimSpace(req.PaymentStatus)),
		"dp_amount":      req.DPAmount,
		"paid_amount":    req.PaidAmount,
	})
}
