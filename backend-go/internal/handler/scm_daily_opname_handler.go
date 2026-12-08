package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// --- DAILY STOCK POSITION (AS-OF DATE) ---

func (h *BackofficeHandler) GetSCMDailyStock(c *gin.Context) {
	var entID *int64
	if raw := strings.TrimSpace(c.Query("entity_id")); raw != "" {
		if v, err := strconv.ParseInt(raw, 10, 64); err == nil && v > 0 {
			entID = &v
		}
	}
	var whID *int64
	if raw := strings.TrimSpace(c.Query("warehouse_id")); raw != "" {
		if v, err := strconv.ParseInt(raw, 10, 64); err == nil && v > 0 {
			whID = &v
		}
	}
	onlyNonZero := strings.EqualFold(strings.TrimSpace(c.Query("only_non_zero")), "true")

	res, err := h.repo.GetDailyStockReport(c.Request.Context(), domain.DailyStockFilter{
		AsOfDate:       c.Query("as_of_date"),
		EntityID:       entID,
		WarehouseID:    whID,
		KodeSuplier:    c.Query("kode_suplier"),
		Category:       c.Query("category"),
		Classification: c.Query("classification"),
		Query:          c.Query("q"),
		OnlyNonZero:    onlyNonZero,
	})
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) GetSCMDailyStockLedger(c *gin.Context) {
	kodeProduk := strings.TrimSpace(c.Query("kode_produk"))
	if kodeProduk == "" {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "kode_produk wajib diisi")
		return
	}
	limit, _ := strconv.Atoi(c.Query("limit"))
	items, err := h.repo.GetDailyStockLedger(
		c.Request.Context(),
		c.Query("kode_cabang"),
		kodeProduk,
		c.Query("as_of_date"),
		limit,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) FreezeSCMDailyStockSnapshot(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.DailyStockSnapshotInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.FreezeDailyStockSnapshot(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(
		c.Request.Context(), actor, "FREEZE_DAILY_STOCK_SNAPSHOT", "t_scm_daily_stock_snapshot",
		res.AsOfDate, nil, res, c.ClientIP(), "Kunci snapshot posisi stok harian",
	)
	respondOK(c, res)
}

// --- ENTERPRISE SCM STOCK OPNAME ---

func (h *BackofficeHandler) ListSCMOpnames(c *gin.Context) {
	var whID *int64
	if raw := strings.TrimSpace(c.Query("warehouse_id")); raw != "" {
		if v, err := strconv.ParseInt(raw, 10, 64); err == nil && v > 0 {
			whID = &v
		}
	}
	items, err := h.repo.ListSCMOpnames(c.Request.Context(), c.Query("status"), whID, c.Query("q"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) GetSCMOpname(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "opname_id tidak valid")
		return
	}
	item, err := h.repo.GetSCMOpname(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

func (h *BackofficeHandler) CreateSCMOpname(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.SCMOpnameCreateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	created, err := h.repo.CreateSCMOpname(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(
		c.Request.Context(), actor, "CREATE_SCM_OPNAME", "t_scm_stock_opname",
		created.OpnameNo, nil, gin.H{"opname_id": created.OpnameID, "total_items": created.TotalItems, "scope": created.OpnameScope},
		c.ClientIP(), "Buat sesi Stock Opname SCM",
	)
	respondOK(c, created)
}

func (h *BackofficeHandler) SaveSCMOpnameCounts(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "opname_id tidak valid")
		return
	}
	var req domain.SCMOpnameSaveCountsInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	updated, err := h.repo.SaveSCMOpnameCounts(c.Request.Context(), id, req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, updated)
}

func (h *BackofficeHandler) SubmitSCMOpname(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "opname_id tidak valid")
		return
	}
	updated, err := h.repo.SubmitSCMOpname(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(
		c.Request.Context(), actor, "SUBMIT_SCM_OPNAME", "t_scm_stock_opname",
		updated.OpnameNo, nil, gin.H{"total_counted": updated.TotalCounted, "variance_value": updated.VarianceValue},
		c.ClientIP(), "Ajukan hasil hitung Stock Opname ke Review",
	)
	respondOK(c, updated)
}

func (h *BackofficeHandler) PostSCMOpname(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "opname_id tidak valid")
		return
	}
	posted, err := h.repo.PostSCMOpname(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(
		c.Request.Context(), actor, "POST_SCM_OPNAME", "t_scm_stock_opname",
		posted.OpnameNo, nil, gin.H{
			"total_counted":   posted.TotalCounted,
			"surplus_value":   posted.SurplusValue,
			"shortage_value":  posted.ShortageValue,
			"variance_value":  posted.VarianceValue,
		},
		c.ClientIP(), "Posting penyesuaian stok hasil Stock Opname SCM",
	)
	respondOK(c, posted)
}

func (h *BackofficeHandler) CancelSCMOpname(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "opname_id tidak valid")
		return
	}
	var req domain.SCMOpnameCancelInput
	_ = c.ShouldBindJSON(&req)
	cancelled, err := h.repo.CancelSCMOpname(c.Request.Context(), id, req.Reason, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(
		c.Request.Context(), actor, "CANCEL_SCM_OPNAME", "t_scm_stock_opname",
		cancelled.OpnameNo, nil, gin.H{"reason": req.Reason},
		c.ClientIP(), "Batalkan sesi Stock Opname SCM",
	)
	respondOK(c, cancelled)
}
