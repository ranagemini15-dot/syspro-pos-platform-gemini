package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type POSHandler struct {
	productService  *service.ProductService
	repricingEngine *service.RepricingEngine
	qrisService     *service.QRISService
}

func NewPOSHandler(
	productService *service.ProductService,
	repricingEngine *service.RepricingEngine,
	qrisService *service.QRISService,
) *POSHandler {
	return &POSHandler{
		productService:  productService,
		repricingEngine: repricingEngine,
		qrisService:     qrisService,
	}
}

// ScanProduct handles GET /api/v1/pos/products/scan?code=...&kode_cabang=...
// Supports qty*barcode multiplier syntax (e.g. "5*20004224").
func (h *POSHandler) ScanProduct(c *gin.Context) {
	code := strings.TrimSpace(c.Query("code"))
	if code == "" {
		respondError(c, http.StatusBadRequest, "INVALID_QUERY", "query parameter 'code' is required")
		return
	}
	kodeCabang := strings.TrimSpace(c.Query("kode_cabang"))

	res, err := h.productService.Scan(c.Request.Context(), code, kodeCabang)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, res)
}

// SearchProducts handles GET /api/v1/pos/products/search?q=...&category=...&kode_cabang=...&limit=30&offset=0
func (h *POSHandler) SearchProducts(c *gin.Context) {
	q := strings.TrimSpace(c.Query("q"))
	category := strings.TrimSpace(c.Query("category"))
	kodeCabang := strings.TrimSpace(c.Query("kode_cabang"))

	limit := parseIntQuery(c, "limit", 30)
	offset := parseIntQuery(c, "offset", 0)

	items, err := h.productService.SearchProducts(c.Request.Context(), q, category, kodeCabang, limit, offset)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, gin.H{
		"items":  items,
		"count":  len(items),
		"limit":  limit,
		"offset": offset,
	})
}

// ListPromoProducts handles GET /api/v1/pos/products/promo?kode_cabang=...&limit=30
func (h *POSHandler) ListPromoProducts(c *gin.Context) {
	kodeCabang := strings.TrimSpace(c.Query("kode_cabang"))
	limit := parseIntQuery(c, "limit", 30)

	items, err := h.productService.ListPromoProducts(c.Request.Context(), kodeCabang, limit)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, gin.H{
		"items": items,
		"count": len(items),
		"limit": limit,
	})
}

// SearchCustomers handles GET /api/v1/pos/customers/search?q=...&limit=25
func (h *POSHandler) SearchCustomers(c *gin.Context) {
	q := strings.TrimSpace(c.Query("q"))
	limit := parseIntQuery(c, "limit", 25)

	customers, err := h.productService.SearchCustomers(c.Request.Context(), q, limit)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, gin.H{
		"items": customers,
		"count": len(customers),
	})
}

// RepriceCart handles POST /api/v1/pos/cart/reprice
func (h *POSHandler) RepriceCart(c *gin.Context) {
	var req domain.RepriceCartInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	res, err := h.repricingEngine.Reprice(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, res)
}

// GenerateQRIS handles POST /api/v1/pos/qris/generate
func (h *POSHandler) GenerateQRIS(c *gin.Context) {
	var req service.QRISGenerateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	res, err := h.qrisService.BuildDynamicQRIS(req)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	respondOK(c, res)
}

func parseIntQuery(c *gin.Context, key string, fallback int) int {
	raw := strings.TrimSpace(c.Query(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return v
}
