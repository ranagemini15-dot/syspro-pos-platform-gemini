package handler

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// GetPublicWisataQuranCMS serves GET /api/v1/public/wisata-quran/cms (no auth required).
func (h *BackofficeHandler) GetPublicWisataQuranCMS(c *gin.Context) {
	tid, _ := strconv.ParseInt(strings.TrimSpace(c.Query("tenant_id")), 10, 64)
	slug := strings.TrimSpace(c.DefaultQuery("slug", "wisata-quran"))
	cfg, err := h.repo.GetLPCMSConfig(c.Request.Context(), tid, slug)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// GetPublicWisataQuranPromos serves GET /api/v1/public/wisata-quran/promotions (no auth required).
func (h *BackofficeHandler) GetPublicWisataQuranPromos(c *gin.Context) {
	includeUpcoming := strings.ToLower(strings.TrimSpace(c.DefaultQuery("include_upcoming", "true"))) != "false"
	items, err := h.repo.ListPublicPromotions(c.Request.Context(), includeUpcoming)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// RequestPublicWisataQuranReschedule serves POST /api/v1/public/wisata-quran/bookings/:code/reschedule-request.
func (h *BackofficeHandler) RequestPublicWisataQuranReschedule(c *gin.Context) {
	code := strings.TrimSpace(c.Param("code"))
	var req domain.PublicRescheduleRequestInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.RequestPublicBookingReschedule(c.Request.Context(), code, req)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// GetBackofficeLPCMS serves GET /api/v1/backoffice/event-calendar/cms.
func (h *BackofficeHandler) GetBackofficeLPCMS(c *gin.Context) {
	slug := strings.TrimSpace(c.DefaultQuery("slug", "wisata-quran"))
	cfg, err := h.repo.GetLPCMSConfig(c.Request.Context(), 0, slug)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// UpsertBackofficeLPCMS serves POST /api/v1/backoffice/event-calendar/cms.
func (h *BackofficeHandler) UpsertBackofficeLPCMS(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.LPCMSConfigUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	cfg, err := h.repo.UpsertLPCMSConfig(c.Request.Context(), req.Slug, req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, cfg)
}

// UploadLPCMSMedia serves POST /api/v1/backoffice/event-calendar/cms/upload-media (multipart form file).
func (h *BackofficeHandler) UploadLPCMSMedia(c *gin.Context) {
	file, err := c.FormFile("file")
	if err != nil {
		respondError(c, http.StatusBadRequest, "FILE_REQUIRED", "File gambar wajib diunggah (field 'file')")
		return
	}
	if file.Size > 8*1024*1024 {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "Ukuran file maksimal 8 MB")
		return
	}
	ext := strings.ToLower(filepath.Ext(file.Filename))
	switch ext {
	case ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".ico":
	default:
		respondError(c, http.StatusBadRequest, "INVALID_FILE_TYPE", "Hanya mendukung gambar PNG, JPG, JPEG, WEBP, GIF, SVG, atau ICO")
		return
	}

	uploadDir := filepath.Join(UploadBaseDir(), "landing-page")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "Gagal membuat folder uploads/landing-page")
		return
	}
	filename := fmt.Sprintf("lp-%d%s", time.Now().UnixNano(), ext)
	dst := filepath.Join(uploadDir, filename)
	if err := c.SaveUploadedFile(file, dst); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_SAVE_ERROR", "Gagal menyimpan file media")
		return
	}
	respondOK(c, gin.H{"media_url": "/uploads/landing-page/" + filename})
}

// ListPromoCalendarItems serves GET /api/v1/backoffice/event-calendar/promotions.
func (h *BackofficeHandler) ListPromoCalendarItems(c *gin.Context) {
	month := strings.TrimSpace(c.Query("month"))
	dateFrom := strings.TrimSpace(c.Query("date_from"))
	dateTo := strings.TrimSpace(c.Query("date_to"))
	if month != "" && dateFrom == "" && dateTo == "" {
		if ms, err := time.Parse("2006-01", month); err == nil {
			dateFrom = ms.Format("2006-01-02")
			dateTo = ms.AddDate(0, 1, -1).Format("2006-01-02")
		}
	}
	items, err := h.repo.ListPromoCalendarItems(c.Request.Context(), dateFrom, dateTo)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// ListEventBlackoutDates serves GET /api/v1/backoffice/event-calendar/blackouts.
func (h *BackofficeHandler) ListEventBlackoutDates(c *gin.Context) {
	cat := strings.TrimSpace(c.Query("category"))
	dateFrom := strings.TrimSpace(c.Query("date_from"))
	dateTo := strings.TrimSpace(c.Query("date_to"))
	month := strings.TrimSpace(c.Query("month"))
	if month != "" && dateFrom == "" && dateTo == "" {
		if ms, err := time.Parse("2006-01", month); err == nil {
			dateFrom = ms.Format("2006-01-02")
			dateTo = ms.AddDate(0, 1, -1).Format("2006-01-02")
		}
	}
	items, err := h.repo.ListEventBlackoutDates(c.Request.Context(), 0, cat, dateFrom, dateTo)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertEventBlackoutDate serves POST /api/v1/backoffice/event-calendar/blackouts.
func (h *BackofficeHandler) UpsertEventBlackoutDate(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.EventBlackoutDateUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.UpsertEventBlackoutDate(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

// DeleteEventBlackoutDate serves DELETE /api/v1/backoffice/event-calendar/blackouts/:id.
func (h *BackofficeHandler) DeleteEventBlackoutDate(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "ID blackout tidak valid")
		return
	}
	if err := h.repo.DeleteEventBlackoutDate(c.Request.Context(), id); err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"deleted": true, "blackout_id": id})
}

// RescheduleEventCalendar serves POST /api/v1/backoffice/event-calendar/:id/reschedule.
func (h *BackofficeHandler) RescheduleEventCalendar(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "event_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.EventRescheduleInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.RescheduleEventBySPV(c.Request.Context(), id, req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// CheckInEventCalendar serves POST /api/v1/backoffice/event-calendar/:id/check-in.
func (h *BackofficeHandler) CheckInEventCalendar(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "event_id tidak valid")
		return
	}
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	ev, err := h.repo.CheckInEvent(c.Request.Context(), id, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, ev)
}

// SendReminderEventCalendar serves POST /api/v1/backoffice/event-calendar/:id/reminder-wa.
func (h *BackofficeHandler) SendReminderEventCalendar(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "event_id tidak valid")
		return
	}
	res, err := h.repo.SendEventReminderWhatsApp(c.Request.Context(), id)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}
