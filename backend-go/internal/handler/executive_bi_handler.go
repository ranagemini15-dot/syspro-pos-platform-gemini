package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// ExecutiveBIHandler exposes POS <-> ERP ATP Sync and Executive BI Command Center endpoints.
type ExecutiveBIHandler struct {
	svc *service.ExecutiveBIService
}

func NewExecutiveBIHandler(svc *service.ExecutiveBIService) *ExecutiveBIHandler {
	return &ExecutiveBIHandler{svc: svc}
}

// POS ATP Check (Cashier-accessible!)
func (h *ExecutiveBIHandler) CheckPOSATP(c *gin.Context) {
	kodeCabang := c.Query("kode_cabang")
	kodeProduk := c.Query("kode_produk")
	qty := 1.0
	if raw := c.Query("qty"); raw != "" {
		if v, err := strconv.ParseFloat(raw, 64); err == nil && v > 0 {
			qty = v
		}
	}
	res, err := h.svc.CheckPOSATPBatch(c.Request.Context(), domain.POSATPBatchCheckInput{
		KodeCabang: kodeCabang,
		Items:      []domain.POSATPCheckItem{{KodeProduk: kodeProduk, RequestedQty: qty}},
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	if len(res) > 0 {
		respondOK(c, res[0])
		return
	}
	respondOK(c, domain.POSATPCheckResult{KodeProduk: kodeProduk, RequestedQty: qty})
}

func (h *ExecutiveBIHandler) CheckPOSATPBatch(c *gin.Context) {
	var in domain.POSATPBatchCheckInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	items, err := h.svc.CheckPOSATPBatch(c.Request.Context(), in)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

// Executive BI Command Center (Backoffice only — Cashier 403)
func (h *ExecutiveBIHandler) GetExecutiveOverview(c *gin.Context) {
	ov, err := h.svc.GetExecutiveOverview(c.Request.Context(), domain.ExecutiveBIFilter{
		EntityID:  parseOptionalEntityID(c),
		StartDate: c.Query("start_date"),
		EndDate:   c.Query("end_date"),
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, ov)
}

func (h *ExecutiveBIHandler) ListKPISnapshots(c *gin.Context) {
	items, err := h.svc.ListKPISnapshots(c.Request.Context(), parseOptionalEntityID(c), parseIntQuery(c, "limit", 30))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *ExecutiveBIHandler) CaptureKPISnapshot(c *gin.Context) {
	var body struct {
		EntityID *int64 `json:"entity_id"`
	}
	_ = c.ShouldBindJSON(&body)
	actor, _, _, _ := erpActor(c)
	snap, err := h.svc.CaptureKPISnapshot(c.Request.Context(), body.EntityID, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, snap)
}

func (h *ExecutiveBIHandler) ListPOSATPDrift(c *gin.Context) {
	items, err := h.svc.ListPOSATPDrift(c.Request.Context(), parseOptionalWarehouseID(c), c.Query("q"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}

func (h *ExecutiveBIHandler) RunPOSATPSync(c *gin.Context) {
	var in domain.POSATPSyncRunInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	logRow, err := h.svc.RunPOSATPSync(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, logRow)
}

func (h *ExecutiveBIHandler) ListPOSATPSyncLogs(c *gin.Context) {
	items, err := h.svc.ListPOSATPSyncLogs(c.Request.Context(), parseOptionalWarehouseID(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
