package handler

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/repository/postgres"
)

func normalizeWAGatewayDigits(raw string) string {
	return postgres.NormalizeWAGatewayDigits(raw)
}

func dispatchWhatsAppGateway(
	ctx context.Context,
	cfg *domain.CommunicationSettings,
	toPhone, message, pdfURL string,
) (int, string, error) {
	return postgres.DispatchWhatsAppWithConfig(ctx, cfg, toPhone, message, pdfURL)
}

// TestCommunicationWhatsApp handles POST /api/v1/backoffice/communication-settings/test-whatsapp.
func (h *BackofficeHandler) TestCommunicationWhatsApp(c *gin.Context) {
	var req struct {
		WaAPIURL        string `json:"wa_api_url"`
		WaAPIToken      string `json:"wa_api_token"`
		WaDefaultNumber string `json:"wa_default_number"`
		WaAuthMode      string `json:"wa_auth_mode"`
		WaSessionName   string `json:"wa_session_name"`
		ToPhone         string `json:"to_phone"`
		Message         string `json:"message"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	saved, _ := h.repo.GetCommunicationSettings(c.Request.Context())
	cfg := &domain.CommunicationSettings{
		WaAPIURL:        strings.TrimSpace(req.WaAPIURL),
		WaAPIToken:      strings.TrimSpace(req.WaAPIToken),
		WaDefaultNumber: strings.TrimSpace(req.WaDefaultNumber),
		WaAuthMode:      strings.TrimSpace(req.WaAuthMode),
		WaSessionName:   strings.TrimSpace(req.WaSessionName),
	}
	if saved != nil {
		if cfg.WaAuthMode == "" {
			cfg.WaAuthMode = saved.WaAuthMode
		}
		if cfg.WaAPIURL == "" {
			cfg.WaAPIURL = saved.WaAPIURL
		}
		if cfg.WaAPIToken == "" && !strings.EqualFold(cfg.WaAuthMode, "waha") && strings.EqualFold(cfg.WaAuthMode, saved.WaAuthMode) {
			cfg.WaAPIToken = saved.WaAPIToken
		}
		if cfg.WaDefaultNumber == "" {
			cfg.WaDefaultNumber = saved.WaDefaultNumber
		}
		if cfg.WaSessionName == "" {
			cfg.WaSessionName = saved.WaSessionName
		}
	}

	target := strings.TrimSpace(req.ToPhone)
	if target == "" {
		target = cfg.WaDefaultNumber
	}
	msg := strings.TrimSpace(req.Message)
	if msg == "" {
		msg = fmt.Sprintf("Tes koneksi WhatsApp Gateway (%s) SYSPro POS (%s). Integrasi aktif.", strings.ToUpper(cfg.WaAuthMode), time.Now().Format("02/01/2006 15:04 WIB"))
	}

	statusCode, gatewayBody, err := dispatchWhatsAppGateway(c.Request.Context(), cfg, target, msg, "")
	if err != nil {
		respondError(c, http.StatusBadGateway, "WA_GATEWAY_ERROR", err.Error())
		return
	}

	respondOK(c, gin.H{
		"status":           "sent",
		"to":               normalizeWAGatewayDigits(target),
		"http_status":      statusCode,
		"gateway_response": gatewayBody,
	})
}

// GetPOSWhatsAppConfig handles GET /api/v1/pos/whatsapp/config.
func (h *BackofficeHandler) GetPOSWhatsAppConfig(c *gin.Context) {
	comm, err := h.repo.GetCommunicationSettings(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}
	mode := "wa_me"
	if strings.EqualFold(strings.TrimSpace(comm.WaSendMode), "gateway") {
		mode = "gateway"
	}
	isWAHA := strings.EqualFold(strings.TrimSpace(comm.WaAuthMode), "waha")
	isCRM := strings.EqualFold(strings.TrimSpace(comm.WaAuthMode), "crm_gateway")
	configured := strings.TrimSpace(comm.WaAPIURL) != "" && (isWAHA || strings.TrimSpace(comm.WaAPIToken) != "" || (isCRM && strings.TrimSpace(comm.WaSessionName) != ""))
	respondOK(c, gin.H{
		"wa_send_mode":         mode,
		"wa_fallback_to_wame":  comm.WaFallbackToWaMe,
		"wa_auto_send_receipt": comm.WaAutoSendReceipt,
		"gateway_configured":   configured,
	})
}

// SendPOSWhatsAppReceipt handles POST /api/v1/pos/whatsapp/send-receipt.
func (h *BackofficeHandler) SendPOSWhatsAppReceipt(c *gin.Context) {
	var req struct {
		Phone         string `json:"phone"`
		Message       string `json:"message"`
		PDFURL        string `json:"pdf_url"`
		KodePenjualan string `json:"kode_penjualan"`
		AutoSend      bool   `json:"auto_send"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}

	comm, err := h.repo.GetCommunicationSettings(c.Request.Context())
	if err != nil {
		handleDomainError(c, err)
		return
	}

	if !strings.EqualFold(strings.TrimSpace(comm.WaSendMode), "gateway") {
		respondOK(c, gin.H{
			"sent":             false,
			"sent_via":         "wa_me",
			"fallback_to_wame": true,
			"reason":           "Mode WhatsApp disetel ke Click-to-Chat (wa.me).",
		})
		return
	}

	if req.AutoSend && !comm.WaAutoSendReceipt {
		respondOK(c, gin.H{
			"sent":             false,
			"sent_via":         "auto_send_disabled",
			"fallback_to_wame": false,
			"reason":           "Auto-kirim struk WA otomatis sedang dinonaktifkan di Pengaturan Komunikasi.",
		})
		return
	}

	isWAHA := strings.EqualFold(strings.TrimSpace(comm.WaAuthMode), "waha")
	isCRM := strings.EqualFold(strings.TrimSpace(comm.WaAuthMode), "crm_gateway")
	if strings.TrimSpace(comm.WaAPIURL) == "" || (!isWAHA && strings.TrimSpace(comm.WaAPIToken) == "" && !(isCRM && strings.TrimSpace(comm.WaSessionName) != "")) {
		respondOK(c, gin.H{
			"sent":             false,
			"sent_via":         "gateway_unconfigured",
			"fallback_to_wame": comm.WaFallbackToWaMe,
			"reason":           "WA_API_URL atau WA_API_TOKEN belum diisi di Pengaturan Komunikasi.",
		})
		return
	}

	statusCode, gatewayBody, sendErr := dispatchWhatsAppGateway(c.Request.Context(), comm, req.Phone, req.Message, req.PDFURL)
	if sendErr != nil {
		respondOK(c, gin.H{
			"sent":             false,
			"sent_via":         "gateway_error",
			"fallback_to_wame": comm.WaFallbackToWaMe,
			"http_status":      statusCode,
			"reason":           sendErr.Error(),
			"gateway_response": gatewayBody,
		})
		return
	}

	respondOK(c, gin.H{
		"sent":             true,
		"sent_via":         "gateway",
		"fallback_to_wame": false,
		"to":               normalizeWAGatewayDigits(req.Phone),
		"http_status":      statusCode,
		"gateway_response": gatewayBody,
	})
}
