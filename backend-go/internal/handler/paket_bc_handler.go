package handler

import (
	"context"
	"fmt"
	"net/http"
	"net/smtp"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// --- Paket B: Paket Bundling (t_paket) ---

func (h *BackofficeHandler) ListPaketBundling(c *gin.Context) {
	items, err := h.repo.ListPaketBundlingWithBranch(c.Request.Context(), c.Query("kode_cabang"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertPaketBundling(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.PaketBundlingUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertPaketBundling(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(c.Request.Context(), actor, "UPSERT_PAKET", "t_paket", res.KodePaket, nil, res, c.ClientIP(), "Simpan paket bundling")
	respondOK(c, res)
}

func (h *BackofficeHandler) DeletePaketBundling(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	code := strings.TrimSpace(c.Param("code"))
	if err := h.repo.DeletePaketBundling(c.Request.Context(), code, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(c.Request.Context(), actor, "DELETE_PAKET", "t_paket", code, nil, nil, c.ClientIP(), "Hapus paket bundling")
	respondOK(c, gin.H{"deleted": code})
}

// --- Paket B: Rekap Potong Gaji HRD (Deduksi) & Komisi PIC Event ---

func (h *BackofficeHandler) ListDeduksiReport(c *gin.Context) {
	onlyUnreported := strings.EqualFold(strings.TrimSpace(c.Query("only_unreported")), "true") || strings.TrimSpace(c.Query("only_unreported")) == "1"
	items, err := h.repo.ListDeduksiPayrollReport(c.Request.Context(), c.Query("tgl_awal"), c.Query("tgl_akhir"), onlyUnreported)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) LockDeduksiPayrollBatch(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.LockDeduksiPayrollInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.LockDeduksiPayrollBatch(c.Request.Context(), req.StartDate, req.EndDate, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(c.Request.Context(), actor, "LOCK_DEDUKSI_BATCH", "t_penjualan_master", res.BatchNo, nil, res, c.ClientIP(), "Kunci batch pelaporan potong gaji HRD (anti-double)")
	respondOK(c, res)
}

func (h *BackofficeHandler) ListEventCommissions(c *gin.Context) {
	var salesID int64
	if raw := strings.TrimSpace(c.Query("sales_id")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			salesID = parsed
		}
	}
	onlyUnpaid := strings.EqualFold(strings.TrimSpace(c.Query("only_unpaid")), "true") || strings.TrimSpace(c.Query("only_unpaid")) == "1"

	items, err := h.repo.ListEventCommissions(
		c.Request.Context(),
		c.Query("tgl_awal"),
		c.Query("tgl_akhir"),
		c.Query("kode_event"),
		salesID,
		c.Query("pic_type"),
		onlyUnpaid,
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) SettleEventCommission(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "admin"
	if claims != nil {
		actor = claims.UserName
	}
	var req domain.SettleCommissionInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.SettleEventCommission(c.Request.Context(), req, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	h.repo.RecordAuditLog(c.Request.Context(), actor, "SETTLE_COMMISSION", "t_sales_event_commission", strings.Join([]string{c.Query("event_id"), c.Query("sales_id")}, ":"), nil, req, c.ClientIP(), "Update status komisi PIC event")
	respondOK(c, gin.H{"status": "updated"})
}

// --- Paket C: Smart CFD Signage & Broadcasts ---

func (h *BackofficeHandler) GetPublicCFDSignage(c *gin.Context) {
	previewID, _ := strconv.ParseInt(strings.TrimSpace(c.Query("preview_template_id")), 10, 64)
	res, err := h.repo.GetCFDSignage(c.Request.Context(), true, previewID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) ManageCFDSignage(c *gin.Context) {
	res, err := h.repo.GetCFDSignage(c.Request.Context(), false, 0)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) UpsertCFDAd(c *gin.Context) {
	var req domain.CFDAdRow
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertCFDAd(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) UpsertCFDTicker(c *gin.Context) {
	var req domain.CFDTickerRow
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertCFDTicker(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) UpsertBroadcastMsg(c *gin.Context) {
	var req domain.BroadcastMsgRow
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertBroadcastMsg(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// UploadCFDMedia handles POST /api/v1/backoffice/cfd/media (multipart form field "media" — Image or MP4/WebM video).
func (h *BackofficeHandler) UploadCFDMedia(c *gin.Context) {
	file, err := c.FormFile("media")
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_FILE", "File media (field 'media') wajib diunggah")
		return
	}
	if file.Size > 30<<20 {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "Ukuran file media CFD maksimal 30 MB")
		return
	}
	ext := strings.ToLower(filepath.Ext(file.Filename))
	mediaType := "image"
	switch ext {
	case ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg":
		mediaType = "image"
	case ".mp4", ".webm":
		mediaType = "video"
	default:
		respondError(c, http.StatusBadRequest, "INVALID_FORMAT", "Format media harus PNG, JPG, WEBP, GIF, SVG, MP4, atau WEBM")
		return
	}
	uploadDir := filepath.Join(UploadBaseDir(), "cfd")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "Gagal membuat folder uploads/cfd")
		return
	}
	filename := fmt.Sprintf("cfd-%d%s", time.Now().UnixMilli(), ext)
	dst := filepath.Join(uploadDir, filename)
	if err := c.SaveUploadedFile(file, dst); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_SAVE_ERROR", "Gagal menyimpan file media CFD")
		return
	}
	respondOK(c, gin.H{
		"media_url":  "/uploads/cfd/" + filename,
		"file_name":  file.Filename,
		"media_type": mediaType,
	})
}

func (h *BackofficeHandler) DeleteCFDAd(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "id tidak valid")
		return
	}
	if err := h.repo.DeleteCFDAd(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted_id": id})
}

func (h *BackofficeHandler) DeleteCFDTicker(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "id tidak valid")
		return
	}
	if err := h.repo.DeleteCFDTicker(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted_id": id})
}

func (h *BackofficeHandler) DeleteBroadcastMsg(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "id tidak valid")
		return
	}
	if err := h.repo.DeleteBroadcastMsg(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted_id": id})
}

func (h *BackofficeHandler) ReorderCFDAds(c *gin.Context) {
	var req struct {
		OrderedIDs []int64 `json:"ordered_ids" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.ReorderCFDAds(c.Request.Context(), req.OrderedIDs); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"reordered": len(req.OrderedIDs)})
}

func (h *BackofficeHandler) SaveCFDPrefs(c *gin.Context) {
	var req domain.CFDPrefsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if err := h.repo.SaveCFDPrefs(c.Request.Context(), req); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, req)
}

func (h *BackofficeHandler) ListCFDFeedback(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	summary, err := h.repo.ListCFDFeedback(c.Request.Context(), limit)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, summary)
}

func (h *BackofficeHandler) GetPublicReceipt(c *gin.Context) {
	kode := c.Param("kode")
	receipt, err := h.repo.GetPublicReceipt(c.Request.Context(), kode)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, receipt)
}

func (h *BackofficeHandler) SubmitCFDFeedback(c *gin.Context) {
	var req domain.CFDFeedbackRow
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if req.Rating < 1 || req.Rating > 5 {
		respondError(c, http.StatusBadRequest, "INVALID_RATING", "Rating harus bernilai 1 sampai 5")
		return
	}
	saved, err := h.repo.SubmitCFDFeedback(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, saved)
}

func (h *BackofficeHandler) ListCFDTemplates(c *gin.Context) {
	items, err := h.repo.ListCFDTemplates(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertCFDTemplate(c *gin.Context) {
	var req domain.CFDTemplateRow
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertCFDTemplate(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) SetDefaultCFDTemplate(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "id template tidak valid")
		return
	}
	if err := h.repo.SetDefaultCFDTemplate(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"default_template_id": id})
}

func (h *BackofficeHandler) DeleteCFDTemplate(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "id template tidak valid")
		return
	}
	if err := h.repo.DeleteCFDTemplate(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted_id": id})
}

func (h *BackofficeHandler) ListCFDTemplateSchedules(c *gin.Context) {
	items, err := h.repo.ListCFDTemplateSchedules(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

func (h *BackofficeHandler) UpsertCFDTemplateSchedule(c *gin.Context) {
	var req domain.CFDTemplateScheduleRow
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.UpsertCFDTemplateSchedule(c.Request.Context(), req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

func (h *BackofficeHandler) DeleteCFDTemplateSchedule(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "id jadwal tidak valid")
		return
	}
	if err := h.repo.DeleteCFDTemplateSchedule(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted_id": id})
}

// --- Paket C: Enterprise Audit Trail (t_audit_log) ---

func (h *BackofficeHandler) ListAuditLogs(c *gin.Context) {
	items, err := h.repo.ListAuditLogs(
		c.Request.Context(),
		c.Query("table_name"),
		c.Query("action_type"),
		parseIntQuery(c, "limit", 150),
	)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GetCashierShiftHistory handles GET /api/v1/pos/transactions/shift-history for F4 quick reprint/void in POS.
func (h *BackofficeHandler) GetCashierShiftHistory(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	userName := ""
	if claims != nil && !claims.IsDeveloper() && claims.RoleIDValue() != domain.RoleIDAdmin {
		userName = claims.UserName
	}
	items, err := h.repo.ListCashierShiftHistory(c.Request.Context(), userName, c.Query("kode_pameran"))
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GetPOSSettings handles GET /api/v1/pos/settings and GET /api/v1/backoffice/pos-settings.
func (h *BackofficeHandler) GetPOSSettings(c *gin.Context) {
	cfg, err := h.repo.GetPOSSettings(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// SavePOSSettings handles POST /api/v1/backoffice/pos-settings (Admin/Developer only).
func (h *BackofficeHandler) SavePOSSettings(c *gin.Context) {
	var req domain.POSSettings
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	cfg, err := h.repo.SavePOSSettings(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// UpsertTerminal handles POST /api/v1/backoffice/terminals (frmMasterTerminal save).
func (h *BackofficeHandler) UpsertTerminal(c *gin.Context) {
	var req domain.TerminalUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	item, err := h.repo.UpsertTerminal(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

// SetTerminalStatus handles PATCH /api/v1/backoffice/terminals/:id/status.
func (h *BackofficeHandler) SetTerminalStatus(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "terminal_id tidak valid")
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	if err := h.repo.SetTerminalStatus(c.Request.Context(), id, req.IsActive, actor); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"terminal_id": id, "is_active": req.IsActive})
}

// ListHardwareSettings handles GET /api/v1/backoffice/hardware-settings (frmSettingHardware).
func (h *BackofficeHandler) ListHardwareSettings(c *gin.Context) {
	items, err := h.repo.ListHardwareSettings(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GetHardwareSetting handles GET /api/v1/pos/hardware-setting?terminal_name=...
func (h *BackofficeHandler) GetHardwareSetting(c *gin.Context) {
	term := strings.TrimSpace(c.Query("terminal_name"))
	item, err := h.repo.GetHardwareSetting(c.Request.Context(), term)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

// SaveHardwareSetting handles POST /api/v1/backoffice/hardware-settings (frmSettingHardware).
func (h *BackofficeHandler) SaveHardwareSetting(c *gin.Context) {
	var req domain.TerminalHardwareSetting
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	item, err := h.repo.SaveHardwareSetting(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

// UploadReceiptLogo handles POST /api/v1/backoffice/hardware-settings/logo (multipart form field "logo").
func (h *BackofficeHandler) UploadReceiptLogo(c *gin.Context) {
	file, err := c.FormFile("logo")
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_FILE", "File logo (field 'logo') wajib diunggah")
		return
	}
	if file.Size > 5<<20 {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "Ukuran file logo maksimal 5 MB")
		return
	}
	ext := strings.ToLower(filepath.Ext(file.Filename))
	switch ext {
	case ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".svg":
	default:
		respondError(c, http.StatusBadRequest, "INVALID_FORMAT", "Format logo harus PNG, JPG, WEBP, BMP, atau SVG")
		return
	}
	uploadDir := filepath.Join(UploadBaseDir(), "receipt")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "Gagal membuat folder uploads/receipt")
		return
	}
	filename := fmt.Sprintf("receipt-logo-%d%s", time.Now().UnixMilli(), ext)
	dst := filepath.Join(uploadDir, filename)
	if err := c.SaveUploadedFile(file, dst); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_SAVE_ERROR", "Gagal menyimpan file logo")
		return
	}
	respondOK(c, gin.H{"logo_url": "/uploads/receipt/" + filename})
}

// ListSystemPrinters handles GET /api/v1/backoffice/hardware-settings/printers.
// Returns installed OS printer drivers (Windows Print Spooler / CUPS) for dropdown selection.
func (h *BackofficeHandler) ListSystemPrinters(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 8*time.Second)
	defer cancel()

	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = exec.CommandContext(
			ctx,
			"powershell",
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			"Add-Type -AssemblyName System.Drawing; [System.Drawing.Printing.PrinterSettings]::InstalledPrinters",
		)
	} else {
		cmd = exec.CommandContext(ctx, "lpstat", "-e")
	}

	outBytes, err := cmd.Output()
	printers := make([]string, 0)
	if err == nil {
		seen := make(map[string]struct{})
		for _, raw := range strings.Split(strings.ReplaceAll(string(outBytes), "\r\n", "\n"), "\n") {
			name := strings.TrimSpace(raw)
			if name == "" {
				continue
			}
			if _, ok := seen[name]; !ok {
				seen[name] = struct{}{}
				printers = append(printers, name)
			}
		}
	}
	respondOK(c, gin.H{
		"printers": printers,
		"count":    len(printers),
		"os":       runtime.GOOS,
	})
}

// GetPublicSupportContacts handles GET /api/v1/public/support-contacts?outlet_id=...
func (h *BackofficeHandler) GetPublicSupportContacts(c *gin.Context) {
	var outletID int64
	if raw := strings.TrimSpace(c.Query("outlet_id")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			outletID = parsed
		}
	}
	res, err := h.repo.GetPublicSupportContacts(c.Request.Context(), outletID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// GetCommunicationSettings handles GET /api/v1/backoffice/communication-settings.
func (h *BackofficeHandler) GetCommunicationSettings(c *gin.Context) {
	cfg, err := h.repo.GetCommunicationSettings(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// SaveCommunicationSettings handles POST /api/v1/backoffice/communication-settings.
func (h *BackofficeHandler) SaveCommunicationSettings(c *gin.Context) {
	var req domain.CommunicationSettings
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && claims.UserName != "" {
		actor = claims.UserName
	}
	cfg, err := h.repo.SaveCommunicationSettings(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// TestCommunicationEmail handles POST /api/v1/backoffice/communication-settings/test-email.
func (h *BackofficeHandler) TestCommunicationEmail(c *gin.Context) {
	var req struct {
		SMTPHost   string `json:"smtp_host"`
		SMTPPort   int    `json:"smtp_port"`
		SMTPUser   string `json:"smtp_user"`
		SMTPPass   string `json:"smtp_pass"`
		SenderName string `json:"sender_name"`
		ToEmail    string `json:"to_email"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	host := strings.TrimSpace(req.SMTPHost)
	user := strings.TrimSpace(req.SMTPUser)
	to := strings.TrimSpace(req.ToEmail)
	if to == "" {
		to = user
	}
	if host == "" || user == "" {
		respondError(c, http.StatusBadRequest, "INVALID_SMTP", "SMTP Host dan Email Pengirim wajib diisi")
		return
	}
	port := req.SMTPPort
	if port <= 0 {
		port = 587
	}
	addr := fmt.Sprintf("%s:%d", host, port)
	auth := smtp.PlainAuth("", user, req.SMTPPass, host)
	fromHeader := user
	if strings.TrimSpace(req.SenderName) != "" {
		fromHeader = fmt.Sprintf("%s <%s>", strings.TrimSpace(req.SenderName), user)
	}
	msg := []byte(fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: Test Koneksi Email SYSPro POS\r\n\r\nTest kirim email dari SYSPro POS Web Backoffice berhasil!", fromHeader, to))
	if err := smtp.SendMail(addr, auth, user, []string{to}, msg); err != nil {
		respondError(c, http.StatusBadGateway, "SMTP_TEST_FAILED", "Gagal mengirim email test: "+err.Error())
		return
	}
	respondOK(c, gin.H{"status": "SENT", "to": to})
}
