package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
)

// GetPublicWisataQuranCalendar serves GET /api/v1/public/wisata-quran/calendar (no auth).
func (h *BackofficeHandler) GetPublicWisataQuranCalendar(c *gin.Context) {
	var tenantID int64
	if raw := strings.TrimSpace(c.Query("tenant_id")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			tenantID = parsed
		}
	}
	month := strings.TrimSpace(c.Query("month"))
	res, err := h.repo.GetPublicWisataQuranCalendar(c.Request.Context(), tenantID, month)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// SubmitPublicWisataQuranBooking serves POST /api/v1/public/wisata-quran/bookings (no auth).
func (h *BackofficeHandler) SubmitPublicWisataQuranBooking(c *gin.Context) {
	var req domain.PublicWisataQuranBookingInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	if strings.TrimSpace(req.PublicBaseURL) == "" {
		if origin := strings.TrimSpace(c.GetHeader("Origin")); strings.HasPrefix(origin, "http://") || strings.HasPrefix(origin, "https://") {
			req.PublicBaseURL = origin
		} else if host := strings.TrimSpace(c.Request.Host); host != "" && !strings.HasPrefix(host, "127.0.0.1") && !strings.HasPrefix(host, "localhost") {
			scheme := "https"
			if proto := strings.TrimSpace(c.GetHeader("X-Forwarded-Proto")); proto == "http" || proto == "https" {
				scheme = proto
			}
			req.PublicBaseURL = scheme + "://" + host
		}
	}
	res, err := h.repo.SubmitPublicWisataQuranBooking(c.Request.Context(), req)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondCreated(c, res)
}

// GetPublicBookingStatus serves GET /api/v1/public/wisata-quran/bookings/:code (no auth).
func (h *BackofficeHandler) GetPublicBookingStatus(c *gin.Context) {
	code := strings.TrimSpace(c.Param("code"))
	res, err := h.repo.GetPublicBookingStatus(c.Request.Context(), code)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, res)
}

// ListEventCalendar serves GET /api/v1/backoffice/event-calendar.
func (h *BackofficeHandler) ListEventCalendar(c *gin.Context) {
	month := strings.TrimSpace(c.Query("month"))
	category := strings.TrimSpace(c.Query("category"))
	approvalStatus := strings.TrimSpace(c.Query("approval_status"))
	var picID int64
	if raw := strings.TrimSpace(c.Query("pic_id")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			picID = parsed
		}
	}
	items, err := h.repo.ListEventCalendar(c.Request.Context(), month, category, approvalStatus, picID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertEventCalendarItem serves POST /api/v1/backoffice/event-calendar.
func (h *BackofficeHandler) UpsertEventCalendarItem(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.EventCalendarUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.UpsertEventCalendarItem(c.Request.Context(), req, actor)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondOK(c, item)
}

// DecideEventBooking serves POST /api/v1/backoffice/event-calendar/:id/decision.
func (h *BackofficeHandler) DecideEventBooking(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	eventID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || eventID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "id event tidak valid")
		return
	}
	var req domain.EventApprovalDecisionInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.DecideEventBooking(c.Request.Context(), eventID, req, actor)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondOK(c, res)
}

// ListEventSlotTemplates serves GET /api/v1/backoffice/event-calendar/slots.
func (h *BackofficeHandler) ListEventSlotTemplates(c *gin.Context) {
	cat := strings.TrimSpace(c.Query("category"))
	items, err := h.repo.ListEventSlotTemplates(c.Request.Context(), 0, cat, false)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertEventSlotTemplate serves POST /api/v1/backoffice/event-calendar/slots.
func (h *BackofficeHandler) UpsertEventSlotTemplate(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.EventSlotTemplateUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.UpsertEventSlotTemplate(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

// ListEventPackages serves GET /api/v1/backoffice/event-calendar/packages.
func (h *BackofficeHandler) ListEventPackages(c *gin.Context) {
	cat := strings.TrimSpace(c.Query("category"))
	items, err := h.repo.ListEventPackages(c.Request.Context(), 0, cat, false)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertEventPackage serves POST /api/v1/backoffice/event-calendar/packages.
func (h *BackofficeHandler) UpsertEventPackage(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.EventPackageUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.UpsertEventPackage(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}

// GetPublicVisitorCategories serves GET /api/v1/public/wisata-quran/visitor-categories (no auth).
func (h *BackofficeHandler) GetPublicVisitorCategories(c *gin.Context) {
	var tenantID int64
	if raw := strings.TrimSpace(c.Query("tenant_id")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			tenantID = parsed
		}
	}
	items, err := h.repo.ListVisitorGroupCategories(c.Request.Context(), tenantID, true)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// GetPublicVisitsByCategory serves GET /api/v1/public/wisata-quran/visitor-categories/:id/visits (no auth, privacy-safe).
func (h *BackofficeHandler) GetPublicVisitsByCategory(c *gin.Context) {
	catID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || catID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "id kategori rombongan tidak valid")
		return
	}
	var tenantID int64
	if raw := strings.TrimSpace(c.Query("tenant_id")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			tenantID = parsed
		}
	}
	items, err := h.repo.ListPublicVisitsByCategory(c.Request.Context(), tenantID, catID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// ListVisitorGroupCategories serves GET /api/v1/backoffice/event-calendar/visitor-categories.
func (h *BackofficeHandler) ListVisitorGroupCategories(c *gin.Context) {
	items, err := h.repo.ListVisitorGroupCategories(c.Request.Context(), 0, false)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// UpsertVisitorGroupCategory serves POST /api/v1/backoffice/event-calendar/visitor-categories.
func (h *BackofficeHandler) UpsertVisitorGroupCategory(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "system"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	var req domain.VisitorGroupCategoryUpsertInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	item, err := h.repo.UpsertVisitorGroupCategory(c.Request.Context(), req, actor)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, item)
}
