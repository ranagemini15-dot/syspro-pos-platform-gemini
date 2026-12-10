package handler

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

func normalizeWAGatewayDigits(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	digits := b.String()
	if digits == "" {
		return ""
	}
	if strings.HasPrefix(digits, "0") {
		return "62" + digits[1:]
	}
	if strings.HasPrefix(digits, "8") {
		return "62" + digits
	}
	return digits
}

func isWABlastEvolutionGateway(apiURL, token, sessionName string) bool {
	lowerURL := strings.ToLower(strings.TrimSpace(apiURL))
	lowerToken := strings.ToLower(strings.TrimSpace(token))
	lowerSession := strings.ToLower(strings.TrimSpace(sessionName))
	return strings.Contains(lowerURL, "/wablast") ||
		strings.Contains(lowerURL, "/api/v1/send_message") ||
		strings.HasPrefix(lowerToken, "wb_") ||
		strings.HasPrefix(lowerSession, "nk_")
}

func resolveWABlastEndpoint(rawURL string) string {
	base := strings.TrimRight(strings.TrimSpace(rawURL), "/")
	lower := strings.ToLower(base)
	if strings.HasSuffix(lower, "/api/v1/send_message") {
		return base
	}
	if parsed, err := url.Parse(base); err == nil && parsed.Host != "" {
		p := strings.TrimRight(parsed.Path, "/")
		parts := strings.Split(p, "/")
		count := len(parts)
		if count >= 3 &&
			strings.EqualFold(parts[count-3], "message") &&
			(strings.EqualFold(parts[count-2], "sendText") ||
				strings.EqualFold(parts[count-2], "sendMedia")) {
			p = strings.Join(parts[:count-3], "/")
		} else if count >= 2 &&
			strings.EqualFold(parts[count-2], "api") &&
			(strings.EqualFold(parts[count-1], "sendText") ||
				strings.EqualFold(parts[count-1], "sendFile")) {
			p = strings.Join(parts[:count-2], "/")
		}
		parsed.Path = strings.TrimRight(p, "/") + "/api/v1/send_message"
		parsed.RawPath = ""
		parsed.RawQuery = ""
		parsed.Fragment = ""
		return parsed.String()
	}
	return base + "/api/v1/send_message"
}

func resolveEvolutionEndpoint(rawURL, instance string, hasAttachment bool) string {
	base := strings.TrimRight(strings.TrimSpace(rawURL), "/")

	inst := strings.TrimSpace(instance)
	if inst == "" {
		inst = "default"
	}

	parsed, err := url.Parse(base)
	if err == nil && parsed.Host != "" {
		p := strings.TrimRight(parsed.Path, "/")
		parts := strings.Split(p, "/")
		count := len(parts)

		if count >= 3 &&
			strings.EqualFold(parts[count-3], "message") &&
			(strings.EqualFold(parts[count-2], "sendText") ||
				strings.EqualFold(parts[count-2], "sendMedia")) {
			p = strings.Join(parts[:count-3], "/")
		} else if count >= 2 &&
			strings.EqualFold(parts[count-2], "api") &&
			(strings.EqualFold(parts[count-1], "sendText") ||
				strings.EqualFold(parts[count-1], "sendFile")) {
			p = strings.Join(parts[:count-2], "/")
		} else if count >= 3 &&
			strings.EqualFold(parts[count-3], "api") &&
			strings.EqualFold(parts[count-2], "v1") &&
			strings.EqualFold(parts[count-1], "send_message") {
			p = strings.Join(parts[:count-3], "/")
		}

		parsed.Path = strings.TrimRight(p, "/")

		endpoint := "sendText"
		if hasAttachment {
			endpoint = "sendMedia"
		}

		parsed.Path += "/message/" + endpoint + "/" + inst
		parsed.RawPath = ""
		parsed.RawQuery = ""
		parsed.Fragment = ""

		return parsed.String()
	}

	lower := strings.ToLower(base)
	for _, suffix := range []string{
		"/api/v1/send_message",
		"/message/sendtext",
		"/message/sendmedia",
		"/api/sendtext",
		"/api/sendfile",
	} {
		if strings.HasSuffix(lower, suffix) {
			base = base[:len(base)-len(suffix)]
			break
		}
	}

	endpoint := "sendText"
	if hasAttachment {
		endpoint = "sendMedia"
	}

	return fmt.Sprintf(
		"%s/message/%s/%s",
		strings.TrimRight(base, "/"),
		endpoint,
		url.PathEscape(inst),
	)
}

func resolveWAHAEndpoints(rawURL string, hasAttachment bool) string {
	base := strings.TrimRight(strings.TrimSpace(rawURL), "/")
	lower := strings.ToLower(base)
	for _, suffix := range []string{"/api/sendtext", "/api/sendfile", "/api/v1/send_message"} {
		if strings.HasSuffix(lower, suffix) {
			base = base[:len(base)-len(suffix)]
			break
		}
	}
	if hasAttachment {
		return base + "/api/sendFile"
	}
	return base + "/api/sendText"
}

func resolveLocalReceiptPDFBytes(pdfURL string) (filename string, rawData []byte, ok bool) {
	trimmed := strings.TrimSpace(pdfURL)
	if trimmed == "" {
		return "", nil, false
	}
	relPath := trimmed
	if u, err := url.Parse(trimmed); err == nil && u.Path != "" {
		relPath = u.Path
	}
	idx := strings.Index(relPath, "/uploads/")
	if idx < 0 {
		return "", nil, false
	}
	sub := strings.TrimPrefix(relPath[idx:], "/uploads/")
	cleanSub := filepath.FromSlash(path.Clean("/" + sub))
	cleanSub = strings.TrimPrefix(cleanSub, string(filepath.Separator))
	if cleanSub == "" || cleanSub == "." {
		return "", nil, false
	}

	candidates := []string{
		filepath.Join(UploadBaseDir(), cleanSub),
		filepath.Join("uploads", cleanSub),
	}
	for _, p := range candidates {
		info, err := os.Stat(p)
		if err != nil || info.IsDir() || info.Size() <= 0 || info.Size() > 15*1024*1024 {
			continue
		}
		raw, readErr := os.ReadFile(p)
		if readErr != nil {
			continue
		}
		return filepath.Base(p), raw, true
	}
	return "", nil, false
}

func resolveLocalReceiptPDF(pdfURL string) (filename string, b64Data string, ok bool) {
	name, raw, found := resolveLocalReceiptPDFBytes(pdfURL)
	if !found {
		return "", "", false
	}
	return name, base64.StdEncoding.EncodeToString(raw), true
}

func buildWABlastMultipart(numberKey, recipient, message, fileName string, rawPDF []byte) ([]byte, string, error) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)

	if err := mw.WriteField("number_key", numberKey); err != nil {
		return nil, "", err
	}
	if err := mw.WriteField("recipient", recipient); err != nil {
		return nil, "", err
	}
	if err := mw.WriteField("message", message); err != nil {
		return nil, "", err
	}
	if err := mw.WriteField("file_name", fileName); err != nil {
		return nil, "", err
	}
	if err := mw.WriteField("media_type", "document"); err != nil {
		return nil, "", err
	}
	if err := mw.WriteField("priority", "1"); err != nil {
		return nil, "", err
	}

	safeName := strings.NewReplacer(`"`, "", "\r", "", "\n", "").Replace(filepath.Base(fileName))
	if safeName == "" || safeName == "." {
		safeName = "Struk-POS.pdf"
	}
	h := make(textproto.MIMEHeader)
	h.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename="%s"`, safeName))
	h.Set("Content-Type", "application/pdf")

	part, err := mw.CreatePart(h)
	if err != nil {
		return nil, "", err
	}
	if _, err := part.Write(rawPDF); err != nil {
		return nil, "", err
	}
	if err := mw.Close(); err != nil {
		return nil, "", err
	}
	return buf.Bytes(), mw.FormDataContentType(), nil
}

func dispatchWhatsAppGateway(
	ctx context.Context,
	cfg *domain.CommunicationSettings,
	toPhone, message, pdfURL string,
) (int, string, error) {
	if cfg == nil {
		return 0, "", fmt.Errorf("konfigurasi WhatsApp belum tersedia")
	}
	apiURL := strings.TrimSpace(cfg.WaAPIURL)
	token := strings.TrimSpace(cfg.WaAPIToken)
	if apiURL == "" || (!strings.HasPrefix(strings.ToLower(apiURL), "http://") && !strings.HasPrefix(strings.ToLower(apiURL), "https://")) {
		return 0, "", fmt.Errorf("WA_API_URL tidak valid (wajib diawali http:// atau https://)")
	}

	digits := normalizeWAGatewayDigits(toPhone)
	if digits == "" {
		return 0, "", fmt.Errorf("nomor WhatsApp tujuan kosong atau tidak valid")
	}

	authMode := strings.ToLower(strings.TrimSpace(cfg.WaAuthMode))
	if authMode == "" {
		authMode = "evolution"
	}

	effectiveMode := authMode
	if effectiveMode == "evolution" && isWABlastEvolutionGateway(apiURL, token, cfg.WaSessionName) {
		effectiveMode = "wablast"
	}

	targetURL := apiURL
	var bodyMap map[string]any
	var reqBodyBytes []byte
	contentType := "application/json"
	cleanPDF := strings.TrimSpace(pdfURL)

	switch effectiveMode {
	case "wablast":
		if token == "" {
			return 0, "", fmt.Errorf("WA_API_TOKEN (x-api-key WABlast) wajib diisi")
		}
		numberKey := strings.TrimSpace(cfg.WaSessionName)
		if numberKey == "" {
			return 0, "", fmt.Errorf("Instance Name / Number Key WABlast wajib diisi (contoh: nk_... atau nama sesi)")
		}
		targetURL = resolveWABlastEndpoint(apiURL)
		if cleanPDF != "" {
			if localName, rawPDF, found := resolveLocalReceiptPDFBytes(cleanPDF); found {
				mpBytes, mpContentType, mpErr := buildWABlastMultipart(numberKey, digits, message, localName, rawPDF)
				if mpErr != nil {
					return 0, "", fmt.Errorf("gagal menyusun multipart PDF WABlast: %w", mpErr)
				}
				reqBodyBytes = mpBytes
				contentType = mpContentType
			} else {
				fileName := "Struk-POS.pdf"
				if u, err := url.Parse(cleanPDF); err == nil && path.Base(u.Path) != "" && path.Base(u.Path) != "/" {
					fileName = path.Base(u.Path)
				}
				bodyMap = map[string]any{
					"number_key": numberKey,
					"recipient":  digits,
					"message":    message,
					"media_type": "document",
					"media_url":  cleanPDF,
					"file_name":  fileName,
					"priority":   1,
				}
			}
		} else {
			bodyMap = map[string]any{
				"number_key": numberKey,
				"recipient":  digits,
				"message":    message,
				"priority":   1,
			}
		}

	case "evolution":
		if token == "" {
			return 0, "", fmt.Errorf("WA_API_TOKEN (Evolution API Key) wajib diisi")
		}
		instanceName := strings.TrimSpace(cfg.WaSessionName)
		if instanceName == "" {
			instanceName = "default"
		}
		if cleanPDF != "" {
			targetURL = resolveEvolutionEndpoint(apiURL, instanceName, true)
			fileName := "Struk-POS.pdf"
			mediaVal := cleanPDF
			if localName, b64, found := resolveLocalReceiptPDF(cleanPDF); found {
				fileName = localName
				mediaVal = b64
			} else if u, err := url.Parse(cleanPDF); err == nil && path.Base(u.Path) != "" && path.Base(u.Path) != "/" {
				fileName = path.Base(u.Path)
			}
			bodyMap = map[string]any{
				"number":    digits,
				"mediatype": "document",
				"mimetype":  "application/pdf",
				"fileName":  fileName,
				"media":     mediaVal,
				"caption":   message,
			}
		} else {
			targetURL = resolveEvolutionEndpoint(apiURL, instanceName, false)
			bodyMap = map[string]any{
				"number": digits,
				"text":   message,
			}
		}

	case "waha":
		sessionName := strings.TrimSpace(cfg.WaSessionName)
		if sessionName == "" {
			sessionName = "default"
		}
		chatID := digits + "@c.us"
		if cleanPDF != "" {
			targetURL = resolveWAHAEndpoints(apiURL, true)
			fileObj := map[string]any{
				"mimetype": "application/pdf",
				"filename": "Struk-POS.pdf",
			}
			if localName, b64, found := resolveLocalReceiptPDF(cleanPDF); found {
				fileObj["filename"] = localName
				fileObj["data"] = b64
			} else {
				if u, err := url.Parse(cleanPDF); err == nil && path.Base(u.Path) != "" && path.Base(u.Path) != "/" {
					fileObj["filename"] = path.Base(u.Path)
				}
				fileObj["url"] = cleanPDF
			}
			bodyMap = map[string]any{
				"session": sessionName,
				"chatId":  chatID,
				"file":    fileObj,
				"caption": message,
			}
		} else {
			targetURL = resolveWAHAEndpoints(apiURL, false)
			bodyMap = map[string]any{
				"session": sessionName,
				"chatId":  chatID,
				"text":    message,
			}
		}

	default:
		if token == "" {
			return 0, "", fmt.Errorf("WA_API_TOKEN belum diisi")
		}
		bodyMap = map[string]any{
			"phone":   digits,
			"target":  digits,
			"number":  digits,
			"message": message,
		}
		if sender := normalizeWAGatewayDigits(cfg.WaDefaultNumber); sender != "" {
			bodyMap["sender"] = sender
		}
		if cleanPDF != "" {
			bodyMap["url"] = cleanPDF
			bodyMap["document"] = cleanPDF
		}
		if effectiveMode == "body" {
			bodyMap["api_key"] = token
			bodyMap["token"] = token
		}
	}

	if len(reqBodyBytes) == 0 {
		var err error
		reqBodyBytes, err = json.Marshal(bodyMap)
		if err != nil {
			return 0, "", fmt.Errorf("gagal encode payload JSON: %w", err)
		}
	}

	reqCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, targetURL, bytes.NewReader(reqBodyBytes))
	if err != nil {
		return 0, "", fmt.Errorf("gagal membuat request ke WA Gateway: %w", err)
	}
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Accept", "application/json")

	switch effectiveMode {
	case "wablast":
		req.Header.Set("x-api-key", token)
	case "evolution":
		req.Header.Set("apikey", token)
	case "waha":
		if token != "" {
			req.Header.Set("X-Api-Key", token)
		}
	case "bearer":
		if strings.HasPrefix(strings.ToLower(token), "bearer ") {
			req.Header.Set("Authorization", token)
		} else {
			req.Header.Set("Authorization", "Bearer "+token)
		}
	case "x-api-key":
		req.Header.Set("X-API-Key", token)
	case "body":
		// Token dikirim di body JSON
	default:
		req.Header.Set("Authorization", token)
	}

	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return 0, "", fmt.Errorf("gagal terhubung ke %s: %w", targetURL, err)
	}
	defer resp.Body.Close()

	rawBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	respText := strings.TrimSpace(string(rawBody))
	if len(respText) > 500 {
		respText = respText[:500] + "..."
	}
	log.Printf("[WA GATEWAY] Mode        : %s (effective: %s)", authMode, effectiveMode)
	log.Printf("[WA GATEWAY] Incoming PDF: %q | Req Content-Type: %s | BodyBytes: %d", cleanPDF, contentType, len(reqBodyBytes))
	log.Printf("[WA GATEWAY] Request URL : %s", targetURL)
	log.Printf("[WA GATEWAY] HTTP Status : %d | Resp Body: %s", resp.StatusCode, respText)
	log.Printf("[WA GATEWAY] Server      : %s", resp.Header.Get("Server"))
	log.Printf("[WA GATEWAY] Content-Type: %s", resp.Header.Get("Content-Type"))

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		serverName := strings.TrimSpace(resp.Header.Get("Server"))
		respContentType := strings.TrimSpace(resp.Header.Get("Content-Type"))
		diagnostic := fmt.Sprintf("WA Gateway (%s) merespons HTTP %d", targetURL, resp.StatusCode)
		if serverName != "" {
			diagnostic += fmt.Sprintf(" | Server: %s", serverName)
		}
		if respContentType != "" {
			diagnostic += fmt.Sprintf(" | Content-Type: %s", respContentType)
		}
		if respText != "" {
			diagnostic += fmt.Sprintf(" | Response: %s", respText)
		}
		if resp.StatusCode == http.StatusNotFound && strings.Contains(strings.ToLower(respContentType), "text/html") {
			diagnostic += " | Indikasi: endpoint tidak ditemukan pada web server/reverse proxy; periksa routing prefix URL, bukan API key."
		}
		return resp.StatusCode, respText, fmt.Errorf("%s", diagnostic)
	}

	var parsed map[string]any
	if json.Unmarshal(rawBody, &parsed) == nil {
		for _, k := range []string{"status", "ok", "success"} {
			if b, isBool := parsed[k].(bool); isBool && !b {
				msg := respText
				for _, mk := range []string{"message", "reason", "error", "detail"} {
					if s, ok := parsed[mk].(string); ok && strings.TrimSpace(s) != "" {
						msg = s
						break
					}
				}
				return resp.StatusCode, respText, fmt.Errorf("WA Gateway menolak pengiriman: %s", msg)
			}
		}
	}

	return resp.StatusCode, respText, nil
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
		if cfg.WaAPIToken == "" && !strings.EqualFold(cfg.WaAuthMode, "waha") {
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
		msg = fmt.Sprintf("Tes koneksi Evolution API / WhatsApp Gateway SYSPro POS (%s). Integrasi aktif.", time.Now().Format("02/01/2006 15:04 WIB"))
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
	configured := strings.TrimSpace(comm.WaAPIURL) != "" && (isWAHA || strings.TrimSpace(comm.WaAPIToken) != "")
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

	isWAHA := strings.EqualFold(strings.TrimSpace(comm.WaAuthMode), "waha")
	if strings.TrimSpace(comm.WaAPIURL) == "" || (!isWAHA && strings.TrimSpace(comm.WaAPIToken) == "") {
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
