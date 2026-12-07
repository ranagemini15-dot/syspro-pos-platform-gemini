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

// UploadPublicEventPaymentProof serves POST /api/v1/public/wisata-quran/bookings/:code/payment-proof (no auth).
// Validates booking code exists before storing customer transfer proof (JPG/PNG/WEBP/PDF max 8 MB).
func (h *BackofficeHandler) UploadPublicEventPaymentProof(c *gin.Context) {
	code := strings.TrimSpace(c.Param("code"))
	if _, err := h.repo.GetPublicBookingStatus(c.Request.Context(), code); err != nil {
		handleDomainError(c, err)
		return
	}

	file, err := c.FormFile("proof")
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_FILE", "File bukti transfer (field 'proof') wajib dipilih")
		return
	}
	if file.Size > 8*1024*1024 {
		respondError(c, http.StatusBadRequest, "FILE_TOO_LARGE", "Ukuran file bukti transfer maksimal 8 MB")
		return
	}
	ext := strings.ToLower(filepath.Ext(file.Filename))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp", ".pdf":
	default:
		respondError(c, http.StatusBadRequest, "UNSUPPORTED_FORMAT", "Format bukti transfer harus JPG, PNG, WEBP, atau PDF")
		return
	}

	uploadDir := filepath.Join(UploadBaseDir(), "event-payment-proof")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_DIR_ERROR", "Gagal menyiapkan folder uploads/event-payment-proof")
		return
	}
	safeCode := strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' {
			return r
		}
		return '_'
	}, strings.ToUpper(code))
	filename := fmt.Sprintf("evt-%s-%d%s", safeCode, time.Now().UnixNano(), ext)
	dst := filepath.Join(uploadDir, filename)
	if err := c.SaveUploadedFile(file, dst); err != nil {
		respondError(c, http.StatusInternalServerError, "UPLOAD_SAVE_ERROR", "Gagal menyimpan file bukti transfer")
		return
	}
	respondOK(c, gin.H{"proof_url": "/uploads/event-payment-proof/" + filename})
}

// SubmitPublicEventPaymentConfirmation serves POST /api/v1/public/wisata-quran/bookings/:code/payment-confirmations (no auth).
func (h *BackofficeHandler) SubmitPublicEventPaymentConfirmation(c *gin.Context) {
	code := strings.TrimSpace(c.Param("code"))
	var req domain.PublicSubmitEventPaymentInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.SubmitPublicEventPaymentConfirmation(c.Request.Context(), code, req, c.ClientIP())
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondCreated(c, res)
}

// ListEventPaymentConfirmations serves GET /api/v1/backoffice/event-payments.
func (h *BackofficeHandler) ListEventPaymentConfirmations(c *gin.Context) {
	status := strings.TrimSpace(c.Query("status"))
	var eventID int64
	if raw := strings.TrimSpace(c.Query("event_id")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			eventID = parsed
		}
	}
	items, err := h.repo.ListEventPaymentConfirmations(c.Request.Context(), status, eventID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// VerifyEventPaymentConfirmation serves POST /api/v1/backoffice/event-payments/:id/verify.
// Restricted to Finance (role 6), Admin (role 1), and Developer (role 99).
func (h *BackofficeHandler) VerifyEventPaymentConfirmation(c *gin.Context) {
	claims, _ := middleware.GetAuthClaims(c)
	actor := "finance"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}
	confID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || confID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "id konfirmasi pembayaran tidak valid")
		return
	}
	var req domain.FinanceVerifyEventPaymentInput
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	res, err := h.repo.VerifyEventPaymentConfirmation(c.Request.Context(), confID, req, actor)
	if err != nil {
		respondShiftGuardOrError(c, err)
		return
	}
	respondOK(c, res)
}

// ListEventStockReservations serves GET /api/v1/backoffice/event-calendar/:id/stock-reservations.
func (h *BackofficeHandler) ListEventStockReservations(c *gin.Context) {
	eventID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || eventID <= 0 {
		respondError(c, http.StatusBadRequest, "INVALID_PARAM", "id event tidak valid")
		return
	}
	items, err := h.repo.ListEventStockReservations(c.Request.Context(), eventID)
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"items": items, "count": len(items)})
}

// ExpireOverdueEventBookings serves POST /api/v1/backoffice/event-calendar/expire-overdue.
func (h *BackofficeHandler) ExpireOverdueEventBookings(c *gin.Context) {
	count, err := h.repo.ExpireOverdueEventBookings(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	respondOK(c, gin.H{"expired_count": count})
}
