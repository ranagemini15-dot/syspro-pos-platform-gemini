package handler

import (
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

// SalesDetailGridReport serves GET /api/v1/backoffice/reports/sales-detail-grid
// returning the 14-column Excel-style Store Sales Detail Grid ("LAPORAN PENJUALAN TOKO").
func (h *BackofficeHandler) SalesDetailGridReport(c *gin.Context) {
	incRetRaw := strings.TrimSpace(c.Query("include_returns"))
	includeReturns := incRetRaw == "" || strings.EqualFold(incRetRaw, "true") || incRetRaw == "1"

	res, err := h.repo.GetSalesDetailGridReport(c.Request.Context(), domain.SalesDetailGridFilter{
		StartDate:      c.Query("tgl_awal"),
		EndDate:        c.Query("tgl_akhir"),
		KodePameran:    c.Query("kode_pameran"),
		KodeSuplier:    c.Query("kode_suplier"),
		KodeEvent:      c.Query("kode_event"),
		PaymentMethod:  c.Query("payment_method"),
		Query:          c.Query("q"),
		IncludeReturns: includeReturns,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
