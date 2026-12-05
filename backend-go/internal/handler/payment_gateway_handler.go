package handler

import (
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type PaymentGatewayHandler struct {
	svc *service.PaymentGatewayService
}

func NewPaymentGatewayHandler(svc *service.PaymentGatewayService) *PaymentGatewayHandler {
	return &PaymentGatewayHandler{svc: svc}
}

func parsePGOptionalInt64Query(c *gin.Context, key string) *int64 {
	raw := strings.TrimSpace(c.Query(key))
	if raw == "" {
		return nil
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || v <= 0 {
		return nil
	}
	return &v
}

func (h *PaymentGatewayHandler) GetPOSRouting(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	outletID := parsePGOptionalInt64Query(c, "outlet_id")
	res, err := h.svc.GetPOSRouting(c.Request.Context(), claims, outletID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *PaymentGatewayHandler) CreateIntent(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	var req domain.CreatePaymentIntentInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.svc.CreateIntent(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *PaymentGatewayHandler) CheckIntentStatus(c *gin.Context) {
	ref := strings.TrimSpace(c.Param("ref"))
	if ref == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "reference_id wajib diisi")
		return
	}
	res, err := h.svc.CheckIntentStatus(c.Request.Context(), ref)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *PaymentGatewayHandler) CancelIntent(c *gin.Context) {
	ref := strings.TrimSpace(c.Param("ref"))
	res, err := h.svc.CancelIntent(c.Request.Context(), ref)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *PaymentGatewayHandler) SimulatePaid(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "dev"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	ref := strings.TrimSpace(c.Param("ref"))
	res, err := h.svc.SimulatePaid(c.Request.Context(), ref, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *PaymentGatewayHandler) LinkIntentToSale(c *gin.Context) {
	ref := strings.TrimSpace(c.Param("ref"))
	var req struct {
		KodePenjualan string `json:"kode_penjualan" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.svc.LinkIntentToSale(c.Request.Context(), ref, req.KodePenjualan)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *PaymentGatewayHandler) HandleWebhook(c *gin.Context) {
	provider := strings.TrimSpace(c.Param("provider"))
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, 1<<20))
	if err != nil {
		respondError(c, http.StatusBadRequest, "READ_ERROR", "gagal membaca payload webhook")
		return
	}
	res, err := h.svc.HandleWebhook(c.Request.Context(), provider, c.Request.Header, body)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{
		"reference_id": res.ReferenceID,
		"status":       res.Status,
	})
}

func (h *PaymentGatewayHandler) GetAdminConfig(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	outletID := parsePGOptionalInt64Query(c, "outlet_id")
	res, err := h.svc.GetAdminConfig(c.Request.Context(), claims, outletID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *PaymentGatewayHandler) SaveAdminConfig(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	var req domain.PaymentGatewayConfigInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.svc.SaveAdminConfig(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *PaymentGatewayHandler) TestConnection(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	var req domain.PaymentGatewayConfigInput
	_ = c.ShouldBindJSON(&req)
	msg, err := h.svc.TestConnection(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"ok": true, "message": msg})
}

func (h *PaymentGatewayHandler) ListTransactions(c *gin.Context) {
	items, err := h.svc.ListTransactions(c.Request.Context(), domain.PaymentGatewayTxFilter{
		StartDate:  c.Query("tgl_awal"),
		EndDate:    c.Query("tgl_akhir"),
		KodeCabang: c.Query("kode_cabang"),
		Status:     c.Query("status"),
		Provider:   c.Query("provider"),
		Limit:      parseIntQuery(c, "limit", 100),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}
