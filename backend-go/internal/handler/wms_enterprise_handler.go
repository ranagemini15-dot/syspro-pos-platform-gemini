package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// WMSEnterpriseHandler exposes ERP Phase 4 WMS Enterprise endpoints.
type WMSEnterpriseHandler struct {
	svc *service.WMSEnterpriseService
}

func NewWMSEnterpriseHandler(svc *service.WMSEnterpriseService) *WMSEnterpriseHandler {
	return &WMSEnterpriseHandler{svc: svc}
}

func wmsFilter(c *gin.Context) domain.WMSListFilter {
	var whID *int64
	if raw := c.Query("warehouse_id"); raw != "" {
		if v, err := strconv.ParseInt(raw, 10, 64); err == nil && v > 0 {
			whID = &v
		}
	}
	return domain.WMSListFilter{
		WarehouseID: whID,
		Status:      c.Query("status"),
		QCStatus:    c.Query("qc_status"),
		Search:      c.Query("q"),
		Limit:       parseIntQuery(c, "limit", 150),
	}
}

func parseOptionalWarehouseID(c *gin.Context) *int64 {
	if raw := c.Query("warehouse_id"); raw != "" {
		if v, err := strconv.ParseInt(raw, 10, 64); err == nil && v > 0 {
			return &v
		}
	}
	return nil
}

// Lots
func (h *WMSEnterpriseHandler) ListLots(c *gin.Context) {
	items, err := h.svc.ListLots(c.Request.Context(), wmsFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *WMSEnterpriseHandler) UpsertLot(c *gin.Context) {
	var in domain.WMSLotUpsertInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.UpsertLot(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
func (h *WMSEnterpriseHandler) UpdateLotQC(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "lot_id tidak valid")
		return
	}
	var in domain.WMSLotQCUpdateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.UpdateLotQC(c.Request.Context(), id, in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// ATP & Reservations
func (h *WMSEnterpriseHandler) ListATPSummary(c *gin.Context) {
	items, err := h.svc.ListATPSummary(c.Request.Context(), parseOptionalWarehouseID(c), c.Query("q"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *WMSEnterpriseHandler) ListReservations(c *gin.Context) {
	items, err := h.svc.ListReservations(c.Request.Context(), wmsFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *WMSEnterpriseHandler) CreateReservation(c *gin.Context) {
	var in domain.WMSReservationCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateReservation(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *WMSEnterpriseHandler) ReleaseReservation(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "reservation_id tidak valid")
		return
	}
	var body struct {
		Status string `json:"status"`
	}
	_ = c.ShouldBindJSON(&body)
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.ReleaseReservation(c.Request.Context(), id, body.Status, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// Putaway & QC
func (h *WMSEnterpriseHandler) ListPutawayTasks(c *gin.Context) {
	items, err := h.svc.ListPutawayTasks(c.Request.Context(), wmsFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *WMSEnterpriseHandler) CreatePutawayTask(c *gin.Context) {
	var in domain.WMSPutawayCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreatePutawayTask(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *WMSEnterpriseHandler) CompletePutawayTask(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "putaway_id tidak valid")
		return
	}
	var in domain.WMSPutawayCompleteInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CompletePutawayTask(c.Request.Context(), id, in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// Bin-to-Bin Move
func (h *WMSEnterpriseHandler) ListBinMoves(c *gin.Context) {
	items, err := h.svc.ListBinMoves(c.Request.Context(), wmsFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *WMSEnterpriseHandler) CreateBinMove(c *gin.Context) {
	var in domain.WMSBinMoveCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreateBinMove(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}

// Wave Pick/Pack
func (h *WMSEnterpriseHandler) ListPickWaves(c *gin.Context) {
	items, err := h.svc.ListPickWaves(c.Request.Context(), wmsFilter(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *WMSEnterpriseHandler) GetPickWave(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "wave_id tidak valid")
		return
	}
	it, err := h.svc.GetPickWave(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, it)
}
func (h *WMSEnterpriseHandler) CreatePickWave(c *gin.Context) {
	var in domain.WMSPickWaveCreateInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.CreatePickWave(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, saved)
}
func (h *WMSEnterpriseHandler) ConfirmPickWave(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "wave_id tidak valid")
		return
	}
	var in domain.WMSPickConfirmInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.ConfirmPickWave(c.Request.Context(), id, in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

// Replenishment Min/Max -> PR
func (h *WMSEnterpriseHandler) ListReplenishmentRules(c *gin.Context) {
	items, err := h.svc.ListReplenishmentRules(c.Request.Context(), parseOptionalWarehouseID(c), c.Query("q"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *WMSEnterpriseHandler) UpsertReplenishmentRule(c *gin.Context) {
	var in domain.WMSReplenishmentRuleInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	saved, err := h.svc.UpsertReplenishmentRule(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}
func (h *WMSEnterpriseHandler) DeleteReplenishmentRule(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "rule_id tidak valid")
		return
	}
	if err := h.svc.DeleteReplenishmentRule(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted": true})
}
func (h *WMSEnterpriseHandler) ScanReplenishmentSuggestions(c *gin.Context) {
	items, err := h.svc.ScanReplenishmentSuggestions(c.Request.Context(), parseOptionalWarehouseID(c))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items})
}
func (h *WMSEnterpriseHandler) GeneratePRFromReplenishment(c *gin.Context) {
	var in domain.WMSReplenishPRInput
	if err := c.ShouldBindJSON(&in); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	actor, _, _, _ := erpActor(c)
	res, err := h.svc.GeneratePRFromReplenishment(c.Request.Context(), in, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondCreated(c, res)
}
