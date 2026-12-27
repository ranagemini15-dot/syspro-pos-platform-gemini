package postgres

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

	"syspro-pos/backend/internal/domain"
)

func NormalizeWAGatewayDigits(raw string) string {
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
	endpoint := "sendText"
	if hasAttachment {
		endpoint = "sendMedia"
	}
	return fmt.Sprintf("%s/message/%s/%s", strings.TrimRight(base, "/"), endpoint, url.PathEscape(inst))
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

func resolveUploadBaseDir() string {
	if envDir := strings.TrimSpace(os.Getenv("UPLOAD_DIR")); envDir != "" {
		return envDir
	}
	return "uploads"
}

func resolveLocalUploadPDFBytes(pdfURL string) (filename string, rawData []byte, ok bool) {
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
		filepath.Join(resolveUploadBaseDir(), cleanSub),
		filepath.Join("uploads", cleanSub),
		filepath.Join("backend-go", "uploads", cleanSub),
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

func buildWABlastMultipartPayload(numberKey, recipient, message, fileName string, rawPDF []byte) ([]byte, string, error) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)

	for _, kv := range [][2]string{
		{"number_key", numberKey},
		{"recipient", recipient},
		{"message", message},
		{"media_type", "document"},
		{"file_name", fileName},
		{"priority", "1"},
	} {
		if err := mw.WriteField(kv[0], kv[1]); err != nil {
			return nil, "", err
		}
	}

	safeName := strings.NewReplacer("\"", "", "\r", "", "\n", "").Replace(filepath.Base(fileName))
	if safeName == "" || safeName == "." {
		safeName = "Dokumen.pdf"
	}
	h := make(textproto.MIMEHeader)
	h.Set("Content-Disposition", fmt.Sprintf("form-data; name=\"file\"; filename=\"%s\"", safeName))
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

// DispatchWhatsAppWithConfig sends a text or PDF document via the configured WA Gateway (WABlast, Evolution, or WAHA).
func DispatchWhatsAppWithConfig(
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

	digits := NormalizeWAGatewayDigits(toPhone)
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
	case "crm_gateway":
		numberKey := strings.TrimSpace(cfg.WaSessionName)
		if numberKey == "" && token == "" {
			return 0, "", fmt.Errorf("Number Key (nk_...) atau API Key (wb_...) CRMChatEngine wajib diisi")
		}
		base := strings.TrimRight(apiURL, "/")
		base = strings.TrimSuffix(base, "/send-message")
		base = strings.TrimSuffix(base, "/send-invoice")
		if !strings.HasSuffix(base, "/api/v1/external") {
			base = strings.TrimSuffix(base, "/api/v1") + "/api/v1/external"
		}
		if cleanPDF != "" {
			targetURL = base + "/send-invoice"
			fileName := "Struk-POS.pdf"
			if u, err := url.Parse(cleanPDF); err == nil && path.Base(u.Path) != "" && path.Base(u.Path) != "/" {
				fileName = path.Base(u.Path)
			}
			invoiceNo := strings.TrimSuffix(fileName, path.Ext(fileName))
			if invoiceNo == "" {
				invoiceNo = fmt.Sprintf("POS-%d", time.Now().Unix())
			}
			if localName, rawPDF, found := resolveLocalUploadPDFBytes(cleanPDF); found {
				bodyMap = map[string]any{
					"phone":         digits,
					"invoiceNumber": invoiceNo,
					"message":       message,
					"pdfBase64":     base64.StdEncoding.EncodeToString(rawPDF),
					"fileName":      localName,
				}
			} else {
				bodyMap = map[string]any{
					"phone":         digits,
					"invoiceNumber": invoiceNo,
					"message":       message,
					"pdfUrl":        cleanPDF,
					"fileName":      fileName,
				}
			}
		} else {
			targetURL = base + "/send-message"
			bodyMap = map[string]any{
				"phone":   digits,
				"message": message,
			}
		}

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
			if localName, rawPDF, found := resolveLocalUploadPDFBytes(cleanPDF); found {
				mpBytes, mpContentType, mpErr := buildWABlastMultipartPayload(numberKey, digits, message, localName, rawPDF)
				if mpErr != nil {
					return 0, "", fmt.Errorf("gagal menyusun multipart PDF WABlast: %w", mpErr)
				}
				reqBodyBytes = mpBytes
				contentType = mpContentType
			} else {
				fileName := "Dokumen.pdf"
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
			fileName := "Dokumen.pdf"
			mediaVal := cleanPDF
			if localName, rawPDF, found := resolveLocalUploadPDFBytes(cleanPDF); found {
				fileName = localName
				mediaVal = base64.StdEncoding.EncodeToString(rawPDF)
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
				"filename": "Dokumen.pdf",
			}
			if localName, rawPDF, found := resolveLocalUploadPDFBytes(cleanPDF); found {
				fileObj["filename"] = localName
				fileObj["data"] = base64.StdEncoding.EncodeToString(rawPDF)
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
		if sender := NormalizeWAGatewayDigits(cfg.WaDefaultNumber); sender != "" {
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
	case "crm_gateway":
		if numberKey := strings.TrimSpace(cfg.WaSessionName); numberKey != "" {
			req.Header.Set("X-Number-Key", numberKey)
		}
		if token != "" {
			req.Header.Set("X-API-Key", token)
		}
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
		if effectiveMode == "crm_gateway" && resp.StatusCode == http.StatusNotFound && strings.Contains(strings.ToLower(respContentType), "text/html") {
			diagnostic += " | Petunjuk: URL mengarah ke halaman Web/Frontend Next.js (HTML), bukan Backend API CRMChatEngine. Ubah WA_API_URL ke port/host Backend API (mis. http://localhost:3001)."
		}
		if respText != "" {
			diagnostic += fmt.Sprintf(" | Response: %s", respText)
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
