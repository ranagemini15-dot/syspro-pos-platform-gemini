package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

func (h *BackofficeHandler) GetFSNConfig(c *gin.Context) {
	res, err := h.repo.GetFSNConfig(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) SaveFSNConfig(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}

	var req domain.FSNConfig
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	saved, err := h.repo.SaveFSNConfig(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	h.repo.RecordAuditLog(
		c.Request.Context(),
		actor,
		"SAVE_FSN_CONFIG",
		"t_fsn_config",
		"config",
		nil,
		saved,
		c.ClientIP(),
		"Perbarui parameter klasifikasi FSN dinamis",
	)
	respondOK(c, saved)
}

func (h *BackofficeHandler) RecalculateFSN(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}

	var req domain.FSNRecalculateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	res, err := h.repo.RecalculateFSN(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}

	if !req.DryRun {
		h.repo.RecordAuditLog(
			c.Request.Context(),
			actor,
			"RECALCULATE_FSN",
			"t_produk",
			"bulk_fsn",
			nil,
			gin.H{
				"total_skus":     res.TotalSKUs,
				"changed_count":  res.ChangedCount,
				"skipped_locked": res.SkippedLocked,
				"override_lock":  req.OverrideLocked,
				"reference_date": res.ReferenceDate,
			},
			c.ClientIP(),
			"Rekalibrasi otomatis klasifikasi pergerakan stok FSN produk",
		)
	}
	respondOK(c, res)
}
