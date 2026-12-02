package handler

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type SalesHandler struct {
	salesService *service.SalesService
	authService  *service.AuthService
}

func NewSalesHandler(salesService *service.SalesService, authService ...*service.AuthService) *SalesHandler {
	var auth *service.AuthService
	if len(authService) > 0 {
		auth = authService[0]
	}
	return &SalesHandler{salesService: salesService, authService: auth}
}

// CreateTransaction handles POST /api/v1/pos/transactions (protected by X-Idempotency-Key).
func (h *SalesHandler) CreateTransaction(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}

	var req service.CreateTransactionInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	idempotencyKey := strings.TrimSpace(c.GetHeader(middleware.IdempotencyKeyHeader))
	res, err := h.salesService.CreateFinalSale(c.Request.Context(), claims, idempotencyKey, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondCreated(c, res)
}

// HoldTransaction handles POST /api/v1/pos/transactions/hold
func (h *SalesHandler) HoldTransaction(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}

	var req service.CreateTransactionInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	res, err := h.salesService.CreateHoldSale(c.Request.Context(), claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondCreated(c, res)
}

// ListHeldTransactions handles GET /api/v1/pos/transactions/hold?kode_pameran=...&mine=true&limit=50
func (h *SalesHandler) ListHeldTransactions(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}

	kodePameran := strings.TrimSpace(c.Query("kode_pameran"))
	userEntry := ""
	if strings.EqualFold(strings.TrimSpace(c.Query("mine")), "true") {
		userEntry = claims.UserName
	}
	limit := parseIntQuery(c, "limit", 50)

	items, err := h.salesService.ListHeldSales(c.Request.Context(), kodePameran, userEntry, limit)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, gin.H{
		"items": items,
		"count": len(items),
	})
}

// VoidTransaction handles POST /api/v1/pos/transactions/:id/void
func (h *SalesHandler) VoidTransaction(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}

	kodePenjualan := strings.TrimSpace(c.Param("id"))
	if kodePenjualan == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "transaction id (kode_penjualan) is required")
		return
	}

	var req service.VoidTransactionInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	res, err := h.salesService.VoidSale(c.Request.Context(), kodePenjualan, claims, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, res)
}

// GetReceipt handles GET /api/v1/pos/transactions/:id/receipt?kode_cabang=...
func (h *SalesHandler) GetReceipt(c *gin.Context) {
	kodePenjualan := strings.TrimSpace(c.Param("id"))
	if kodePenjualan == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "transaction id (kode_penjualan) is required")
		return
	}
	kodeCabang := strings.TrimSpace(c.Query("kode_cabang"))

	receipt, err := h.salesService.GetReceipt(c.Request.Context(), kodePenjualan, kodeCabang)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, receipt)
}

type reprintReceiptRequest struct {
	KodeCabang    string `json:"kode_cabang"`
	Source        string `json:"source"`
	SupervisorPIN string `json:"supervisor_pin"`
}

// ReprintReceipt handles POST /api/v1/pos/transactions/:id/reprint
func (h *SalesHandler) ReprintReceipt(c *gin.Context) {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
		return
	}
	kodePenjualan := strings.TrimSpace(c.Param("id"))
	if kodePenjualan == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "transaction id (kode_penjualan) is required")
		return
	}

	var req reprintReceiptRequest
	_ = c.ShouldBindJSON(&req)
	if strings.TrimSpace(req.KodeCabang) == "" {
		req.KodeCabang = strings.TrimSpace(c.Query("kode_cabang"))
	}

	res, err := h.salesService.ReprintReceipt(c.Request.Context(), claims, h.authService, domain.ReprintReceiptInput{
		KodePenjualan: kodePenjualan,
		KodeCabang:    req.KodeCabang,
		Source:        req.Source,
		SupervisorPIN: req.SupervisorPIN,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, res)
}
