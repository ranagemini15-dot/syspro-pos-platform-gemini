package main

import (
	"bytes"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const defaultServerBaseURL = "https://syspropos.sygmacorp.com"

type renderedLine struct {
	Text  string `json:"text"`
	Align string `json:"align"`
	Bold  bool   `json:"bold"`
}

type receiptJob struct {
	PrinterName       string
	PaperSize         string
	PrintMode         int
	IsAutoCut         bool
	RawPrintLineCount int
	LogoURL           string
	OpenDrawer        bool
	DeduksiSlipRole   string
	PayrollPeriod     string
	PayrollTenor      int
	Receipt           map[string]any
	RenderedLines     []renderedLine
	QRURL             string
	OriginURL         string
}

func corsMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With")
		w.Header().Set("Access-Control-Allow-Private-Network", "true")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next(w, r)
	}
}

func pickString(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := m[k].(string); ok && strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func pickInt(m map[string]any, def int, keys ...string) int {
	for _, k := range keys {
		if v, ok := m[k].(float64); ok {
			return int(v)
		}
	}
	return def
}

func pickBool(m map[string]any, def bool, keys ...string) bool {
	for _, k := range keys {
		if v, ok := m[k].(bool); ok {
			return v
		}
	}
	return def
}

func parseRenderedLines(body map[string]any) []renderedLine {
	raw, ok := body["rendered_lines"].([]any)
	if !ok || len(raw) == 0 {
		return nil
	}
	out := make([]renderedLine, 0, len(raw))
	for _, item := range raw {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		txt, _ := m["text"].(string)
		align, _ := m["align"].(string)
		bold, _ := m["bold"].(bool)
		out = append(out, renderedLine{
			Text:  txt,
			Align: strings.ToLower(strings.TrimSpace(align)),
			Bold:  bold,
		})
	}
	return out
}

func parseReceiptJob(body map[string]any) receiptJob {
	receiptMap, _ := body["receipt"].(map[string]any)
	if receiptMap == nil {
		receiptMap, _ = body["closing_receipt"].(map[string]any)
	}
	if receiptMap == nil {
		receiptMap, _ = body["closing"].(map[string]any)
	}
	if receiptMap == nil {
		receiptMap = body
	}
	logo := pickString(body, "logo_url", "logoUrl")
	if logo == "" {
		logo = pickString(receiptMap, "logo_url", "logoUrl")
	}
	slipRole := strings.ToLower(pickString(body, "deduksi_slip_role", "deduksiSlipRole"))
	if slipRole == "" {
		slipRole = strings.ToLower(pickString(receiptMap, "deduksi_slip_role", "deduksiSlipRole"))
	}
	period := pickString(body, "payroll_period", "payrollPeriod")
	if period == "" {
		period = pickString(receiptMap, "payroll_period", "payrollPeriod")
	}
	tenor := pickInt(body, 0, "payroll_tenor", "payrollTenor")
	if tenor == 0 {
		tenor = pickInt(receiptMap, 0, "payroll_tenor", "payrollTenor")
	}
	qrURL := pickString(body, "qr_url", "qrUrl")
	if qrURL == "" {
		qrURL = pickString(receiptMap, "qr_url", "qrUrl")
	}
	originURL := pickString(body, "origin_url", "originUrl")
	if originURL == "" {
		originURL = pickString(receiptMap, "origin_url", "originUrl")
	}
	return receiptJob{
		QRURL:             qrURL,
		OriginURL:         originURL,
		PrinterName:       pickString(body, "printer_name", "printerName"),
		PaperSize:         pickString(body, "paper_size", "paperSize"),
		PrintMode:         pickInt(body, 1, "print_mode", "printMode"),
		IsAutoCut:         pickBool(body, true, "is_auto_cut", "isAutoCut"),
		RawPrintLineCount: pickInt(body, 3, "raw_print_line_count", "rawPrintLineCount"),
		LogoURL:           logo,
		OpenDrawer:        pickBool(body, false, "open_drawer", "openDrawer"),
		DeduksiSlipRole:   slipRole,
		PayrollPeriod:     period,
		PayrollTenor:      tenor,
		Receipt:           receiptMap,
		RenderedLines:     parseRenderedLines(body),
	}
}

func resolvePaperSpec(paperSize string) (width int, isDotMatrix bool, logoMaxW float64, logoMaxH float64) {
	p := strings.ToLower(strings.TrimSpace(paperSize))
	switch {
	case strings.Contains(p, "58"):
		// 352 dot (44 byte): batas penuh & aman untuk seluruh firmware POS58 (pas selebar 32 kolom)
		return 32, false, 352.0, 150.0
	case strings.Contains(p, "78") || strings.Contains(p, "76") || strings.Contains(p, "dot"):
		return 40, true, 0, 0
	default:
		// 504 dot (63 byte): batas penuh & aman untuk printer thermal 80mm
		return 48, false, 504.0, 190.0
	}
}

func sanitizeEscPosText(s string) string {
	r := strings.NewReplacer(
		"\u2022", "-",
		"\u2013", "-",
		"\u2014", "-",
		"\u2018", "'",
		"\u2019", "'",
		"\u201c", "\"",
		"\u201d", "\"",
		"\u00a0", " ",
	)
	cleaned := r.Replace(s)
	var b strings.Builder
	b.Grow(len(cleaned))
	for _, ch := range cleaned {
		if ch >= 32 && ch <= 126 {
			b.WriteRune(ch)
		} else if ch == '\t' {
			b.WriteByte(' ')
		}
	}
	return b.String()
}

func resolveLogoFullURL(logoURL string) string {
	src := strings.TrimSpace(logoURL)
	if src == "" {
		return ""
	}
	if strings.HasPrefix(src, "data:image/") || strings.HasPrefix(src, "http://") || strings.HasPrefix(src, "https://") {
		return src
	}
	if strings.HasPrefix(src, "/") {
		return defaultServerBaseURL + src
	}
	return defaultServerBaseURL + "/" + src
}

func logoCachePathForURL(urlStr string) string {
	sum := sha256.Sum256([]byte(urlStr))
	return filepath.Join(os.TempDir(), "syspro-logo-cache", hex.EncodeToString(sum[:8])+".img")
}

func fetchLogoBytesWithDiag(logoURL string) ([]byte, string) {
	src := resolveLogoFullURL(logoURL)
	if src == "" {
		return nil, "empty_logo_url"
	}
	if strings.HasPrefix(src, "data:image/") {
		if idx := strings.Index(src, ","); idx > 0 {
			if decoded, err := base64.StdEncoding.DecodeString(src[idx+1:]); err == nil && len(decoded) > 0 {
				return decoded, fmt.Sprintf("ok_data_uri_%dB", len(decoded))
			}
		}
		return nil, "invalid_data_uri"
	}
	if strings.HasPrefix(src, "http://") || strings.HasPrefix(src, "https://") {
		cacheFile := logoCachePathForURL(src)
		if b, err := os.ReadFile(cacheFile); err == nil && len(b) > 0 {
			return b, fmt.Sprintf("ok_cache_%dB (%s)", len(b), src)
		}

		client := &http.Client{
			Timeout: 10 * time.Second,
			Transport: &http.Transport{
				TLSClientConfig: &tls.Config{
					MinVersion:         tls.VersionTLS12,
					InsecureSkipVerify: true,
				},
			},
		}
		req, err := http.NewRequest(http.MethodGet, src, nil)
		if err != nil {
			return nil, "req_err: " + err.Error()
		}
		req.Header.Set("User-Agent", "Mozilla/5.0 SYSPro-PrintBridge/2.7")
		req.Header.Set("Accept", "image/png,image/jpeg,image/*,*/*")
		resp, err := client.Do(req)
		if err != nil {
			return nil, "http_err: " + err.Error()
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Sprintf("http_status_%d (%s)", resp.StatusCode, src)
		}
		b, err := io.ReadAll(resp.Body)
		if err != nil || len(b) == 0 {
			return nil, "empty_http_body"
		}
		_ = os.MkdirAll(filepath.Dir(cacheFile), 0o755)
		_ = os.WriteFile(cacheFile, b, 0o644)
		return b, fmt.Sprintf("ok_http_%dB (%s)", len(b), src)
	}
	if b, err := os.ReadFile(src); err == nil && len(b) > 0 {
		return b, fmt.Sprintf("ok_file_%dB", len(b))
	}
	return nil, "file_not_found: " + src
}

func fetchLogoBytes(logoURL string) []byte {
	b, _ := fetchLogoBytesWithDiag(logoURL)
	return b
}

func formatIDRInt(v float64) string {
	n := int64(math.Round(v))
	neg := n < 0
	if neg {
		n = -n
	}
	s := fmt.Sprintf("%d", n)
	var out []byte
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, '.')
		}
		out = append(out, byte(c))
	}
	if neg {
		return "-" + string(out)
	}
	return string(out)
}

func truncateRunes(s string, maxChars int) string {
	if maxChars <= 0 {
		return ""
	}
	r := []rune(strings.TrimRight(s, " \t\r\n"))
	if len(r) <= maxChars {
		return string(r)
	}
	return string(r[:maxChars])
}

func padLR(left, right string, width int) string {
	lr := []rune(left)
	rr := []rune(right)
	if len(rr) >= width {
		return string(rr[:width]) + "\n"
	}
	maxLeft := width - len(rr) - 1
	if maxLeft < 0 {
		maxLeft = 0
	}
	if len(lr) > maxLeft {
		lr = lr[:maxLeft]
	}
	space := width - len(lr) - len(rr)
	if space < 1 {
		space = 1
	}
	return string(lr) + strings.Repeat(" ", space) + string(rr) + "\n"
}

func wrapTextLines(text string, width int) []string {
	cleaned := strings.TrimSpace(text)
	if cleaned == "" || width <= 4 {
		return nil
	}
	words := strings.Fields(cleaned)
	var lines []string
	cur := ""
	for _, w := range words {
		wr := []rune(w)
		for len(wr) > width {
			if cur != "" {
				lines = append(lines, cur)
				cur = ""
			}
			lines = append(lines, string(wr[:width]))
			wr = wr[width:]
		}
		w = string(wr)
		if cur == "" {
			cur = w
		} else if len([]rune(cur))+1+len([]rune(w)) <= width {
			cur += " " + w
		} else {
			lines = append(lines, cur)
			cur = w
		}
	}
	if cur != "" {
		lines = append(lines, cur)
	}
	return lines
}

func mapFloat(m map[string]any, key string) float64 {
	if m == nil {
		return 0
	}
	if v, ok := m[key].(float64); ok {
		return v
	}
	return 0
}

func mapString(m map[string]any, key string) string {
	if m == nil {
		return ""
	}
	if v, ok := m[key].(string); ok {
		return v
	}
	return ""
}

func parseFullTimestamp(raw string) (time.Time, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return time.Time{}, false
	}
	for _, layout := range []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05.999999999-07:00",
		"2006-01-02 15:04:05-07:00",
		"2006-01-02 15:04:05.999999999-07",
		"2006-01-02 15:04:05-07",
		"2006-01-02T15:04:05.999999999",
		"2006-01-02T15:04:05",
		"2006-01-02 15:04:05.999999999",
		"2006-01-02 15:04:05",
	} {
		if strings.Contains(layout, "Z07") || strings.Contains(layout, "-07") {
			if t, err := time.Parse(layout, s); err == nil {
				return t.Local(), true
			}
		} else {
			if t, err := time.ParseInLocation(layout, s, time.Local); err == nil {
				return t, true
			}
		}
	}
	return time.Time{}, false
}

func formatReceiptShortDateTime(m map[string]any) string {
	rawWkt := strings.TrimSpace(mapString(m, "waktu"))
	rawTgl := strings.TrimSpace(mapString(m, "tanggal"))
	rawCreated := strings.TrimSpace(mapString(m, "created_at"))

	if t, ok := parseFullTimestamp(rawWkt); ok {
		return t.Format("02/01/06 - 15:04")
	}
	if rawWkt == "" {
		if t, ok := parseFullTimestamp(rawCreated); ok {
			return t.Format("02/01/06 - 15:04")
		}
	}

	tglFormatted := ""
	if t, ok := parseFullTimestamp(rawTgl); ok {
		tglFormatted = t.Format("02/01/06")
		if rawWkt == "" && (t.Hour() != 0 || t.Minute() != 0 || t.Second() != 0) {
			return t.Format("02/01/06 - 15:04")
		}
	} else if len(rawTgl) >= 10 {
		for _, layout := range []string{"2006-01-02", "02-01-2006", "02/01/2006"} {
			if t, err := time.Parse(layout, rawTgl[:10]); err == nil {
				tglFormatted = t.Format("02/01/06")
				break
			}
		}
	}

	wktFormatted := ""
	if rawWkt != "" {
		cleanWkt := strings.ReplaceAll(rawWkt, ".", ":")
		if t, err := time.Parse("15:04:05", cleanWkt); err == nil {
			wktFormatted = t.Format("15:04")
		} else if t2, err2 := time.Parse("15:04", cleanWkt); err2 == nil {
			wktFormatted = t2.Format("15:04")
		} else if len(cleanWkt) >= 5 {
			wktFormatted = cleanWkt[:5]
		}
	}

	if tglFormatted != "" && wktFormatted != "" {
		return tglFormatted + " - " + wktFormatted
	}
	if tglFormatted != "" {
		return tglFormatted + " - " + time.Now().Format("15:04")
	}
	if wktFormatted != "" {
		return time.Now().Format("02/01/06") + " - " + wktFormatted
	}
	return time.Now().Format("02/01/06 - 15:04")
}

func formatItemDiscountTag(it map[string]any, qty, harga, total float64) string {
	discPct := mapFloat(it, "diskon_persen")
	if discPct == 0 {
		discPct = mapFloat(it, "discount_percent")
	}
	if discPct == 0 && qty > 0 && harga > 0 {
		gross := qty * harga
		if gross > 0 && total > 0 && total < gross {
			calc := math.Round(((gross-total)/gross)*1000.0) / 10.0
			if calc >= 0.5 && calc <= 100 {
				discPct = calc
			}
		}
	}
	if discPct > 0 {
		return fmt.Sprintf(" (%s%%)", strconv.FormatFloat(discPct, 'f', -1, 64))
	}
	discAmt := mapFloat(it, "diskon_angka")
	if discAmt == 0 {
		discAmt = mapFloat(it, "discount_amount")
	}
	if discAmt > 0 {
		return fmt.Sprintf(" (-%s)", formatIDRInt(discAmt))
	}
	return ""
}

func formatCustomerNameOnly(m map[string]any) string {
	cn := strings.TrimSpace(mapString(m, "customer_name"))
	cc := strings.TrimSpace(mapString(m, "customer_code"))
	if cn == "" {
		return ""
	}
	if cc != "" {
		prefixDash := cc + " - "
		if strings.HasPrefix(strings.ToLower(cn), strings.ToLower(prefixDash)) {
			cn = strings.TrimSpace(cn[len(prefixDash):])
		} else if strings.HasPrefix(strings.ToLower(cn), strings.ToLower(cc+"-")) {
			cn = strings.TrimSpace(cn[len(cc)+1:])
		}
	}
	return cn
}

func isDeduksiMethodName(raw string) bool {
	s := strings.ToLower(strings.TrimSpace(raw))
	return s == "deduksi" || strings.Contains(s, "deduksi") || strings.Contains(s, "potong") || strings.Contains(s, "gaji") || strings.Contains(s, "payroll")
}

func paymentMethodLabel(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	switch {
	case isDeduksiMethodName(s):
		return "Deduksi (Potong Gaji)"
	case s == "cash" || s == "tunai" || s == "01":
		return "Tunai"
	case strings.Contains(s, "qris"):
		return "QRIS"
	case strings.Contains(s, "debit"):
		return "Debit"
	case strings.Contains(s, "credit") || strings.Contains(s, "kredit"):
		return "Kredit"
	case strings.Contains(s, "transfer"):
		return "Transfer"
	case strings.Contains(s, "wallet"):
		return "E-Wallet"
	default:
		if raw == "" {
			return "Tunai"
		}
		return strings.ToUpper(raw)
	}
}

func detectDeduksiInfo(req receiptJob) (hasDeduksi bool, isPureDeduksi bool) {
	if req.DeduksiSlipRole != "" {
		hasDeduksi = true
	}
	payments, _ := req.Receipt["payments"].([]any)
	nonDeduksiCount := 0
	for _, rawP := range payments {
		p, ok := rawP.(map[string]any)
		if !ok {
			continue
		}
		m := mapString(p, "payment_method")
		if isDeduksiMethodName(m) {
			hasDeduksi = true
		} else if strings.TrimSpace(m) != "" {
			nonDeduksiCount++
		}
	}
	if hasDeduksi && nonDeduksiCount == 0 {
		isPureDeduksi = true
	}
	return hasDeduksi, isPureDeduksi
}

func isCopyReceipt(m map[string]any) (bool, int, string, string, string) {
	if m == nil {
		return false, 0, "", "", ""
	}
	isCopy, _ := m["is_copy"].(bool)
	count := pickInt(m, 0, "reprint_count")
	if count > 0 {
		isCopy = true
	}
	if !isCopy {
		return false, 0, "", "", ""
	}
	if count <= 0 {
		count = 1
	}
	by := strings.TrimSpace(mapString(m, "reprinted_by"))
	src := strings.TrimSpace(mapString(m, "reprint_source"))
	reprintTimeStr := ""
	rawRepAt := strings.TrimSpace(mapString(m, "reprinted_at"))
	if t, ok := parseFullTimestamp(rawRepAt); ok {
		reprintTimeStr = t.Format("02/01/06 - 15:04")
	} else if rawRepAt != "" {
		reprintTimeStr = rawRepAt
	} else {
		reprintTimeStr = time.Now().Format("02/01/06 - 15:04")
	}
	return true, count, reprintTimeStr, by, src
}

// buildLogoEscPosRaster: auto-crop tepi putih + buang noise terisolasi + skala penuh aman 352 dot (58mm) / 504 dot (80mm)
func buildLogoEscPosRaster(logoURL, paperSize string) []byte {
	_, isDotMatrix, maxW, maxH := resolvePaperSpec(paperSize)
	if isDotMatrix || maxW <= 0 {
		return nil
	}
	imgBytes := fetchLogoBytes(logoURL)
	if len(imgBytes) == 0 {
		return nil
	}
	img, _, err := image.Decode(bytes.NewReader(imgBytes))
	if err != nil {
		return nil
	}
	bounds := img.Bounds()
	srcFullW := bounds.Dx()
	srcFullH := bounds.Dy()
	if srcFullW <= 0 || srcFullH <= 0 {
		return nil
	}

	rowCounts := make([]int, srcFullH)
	maxRowInk := 0
	for y := 0; y < srcFullH; y++ {
		cnt := 0
		for x := 0; x < srcFullW; x++ {
			r16, g16, b16, a16 := img.At(bounds.Min.X+x, bounds.Min.Y+y).RGBA()
			alpha := float64(a16) / 65535.0
			r := (float64(r16)/257.0)*alpha + 255.0*(1.0-alpha)
			g := (float64(g16)/257.0)*alpha + 255.0*(1.0-alpha)
			bl := (float64(b16)/257.0)*alpha + 255.0*(1.0-alpha)
			if 0.299*r+0.587*g+0.114*bl < 230.0 {
				cnt++
			}
		}
		rowCounts[y] = cnt
		if cnt > maxRowInk {
			maxRowInk = cnt
		}
	}

	minRowThreshold := int(math.Max(2, float64(maxRowInk)*0.08))
	topY, botY := 0, srcFullH-1
	for topY < srcFullH && rowCounts[topY] == 0 {
		topY++
	}
	for botY > topY && rowCounts[botY] == 0 {
		botY--
	}
	for botY > topY {
		gapEnd := botY
		fragPeak := 0
		for gapEnd > topY && rowCounts[gapEnd] > 0 {
			if rowCounts[gapEnd] > fragPeak {
				fragPeak = rowCounts[gapEnd]
			}
			gapEnd--
		}
		gapStart := gapEnd
		for gapStart > topY && rowCounts[gapStart] == 0 {
			gapStart--
		}
		if gapStart > topY && (gapEnd-gapStart) >= 2 && fragPeak < minRowThreshold {
			botY = gapStart
		} else {
			break
		}
	}

	minX, maxX := bounds.Max.X, bounds.Min.X
	for y := bounds.Min.Y + topY; y <= bounds.Min.Y+botY; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			r16, g16, b16, a16 := img.At(x, y).RGBA()
			alpha := float64(a16) / 65535.0
			r := (float64(r16)/257.0)*alpha + 255.0*(1.0-alpha)
			g := (float64(g16)/257.0)*alpha + 255.0*(1.0-alpha)
			bl := (float64(b16)/257.0)*alpha + 255.0*(1.0-alpha)
			if 0.299*r+0.587*g+0.114*bl < 230.0 {
				if x < minX {
					minX = x
				}
				if x > maxX {
					maxX = x
				}
			}
		}
	}
	if minX <= maxX && topY <= botY {
		bounds = image.Rect(minX, bounds.Min.Y+topY, maxX+1, bounds.Min.Y+botY+1)
	}

	srcW, srcH := bounds.Dx(), bounds.Dy()
	if srcW <= 0 || srcH <= 0 {
		return nil
	}
	ratio := math.Min(maxW/float64(srcW), maxH/float64(srcH))
	if ratio > 4.0 {
		ratio = 4.0
	}
	dstW := int(math.Floor((float64(srcW)*ratio)/8.0)) * 8
	if dstW < 8 {
		dstW = 8
	}
	dstH := int(math.Round(float64(srcH) * ratio))
	if dstH < 8 {
		dstH = 8
	}

	wBytes := dstW / 8
	var out bytes.Buffer
	out.Write([]byte{
		0x1b, 0x61, 0x01,
		0x1d, 0x76, 0x30, 0x00,
		byte(wBytes & 0xff), byte((wBytes >> 8) & 0xff),
		byte(dstH & 0xff), byte((dstH >> 8) & 0xff),
	})
	for y := 0; y < dstH; y++ {
		sy := bounds.Min.Y + int(float64(y)*float64(srcH)/float64(dstH))
		if sy >= bounds.Max.Y {
			sy = bounds.Max.Y - 1
		}
		for bx := 0; bx < wBytes; bx++ {
			var b byte
			for bit := 0; bit < 8; bit++ {
				dx := bx*8 + bit
				sx := bounds.Min.X + int(float64(dx)*float64(srcW)/float64(dstW))
				if sx >= bounds.Max.X {
					sx = bounds.Max.X - 1
				}
				r16, g16, b16, a16 := img.At(sx, sy).RGBA()
				alpha := float64(a16) / 65535.0
				r := (float64(r16)/257.0)*alpha + 255.0*(1.0-alpha)
				g := (float64(g16)/257.0)*alpha + 255.0*(1.0-alpha)
				bl := (float64(b16)/257.0)*alpha + 255.0*(1.0-alpha)
				if 0.299*r+0.587*g+0.114*bl < 170.0 {
					b |= 1 << (7 - bit)
				}
			}
			out.WriteByte(b)
		}
	}
	out.WriteByte('\n')
	return out.Bytes()
}

func buildEscPosReceiptBytes(req receiptJob) []byte {
	width, isDotMatrix, _, _ := resolvePaperSpec(req.PaperSize)
	sep := strings.Repeat("-", width) + "\n"

	feed := req.RawPrintLineCount
	if feed < 0 {
		feed = 0
	} else if feed > 20 {
		feed = 20
	}

	hasDeduksi, isPureDeduksi := detectDeduksiInfo(req)

	var buf bytes.Buffer
	buf.Write([]byte{0x1b, 0x40})       // ESC @ (Init sekali di paling awal)
	buf.Write([]byte{0x1b, 0x4d, 0x00}) // Font A Standar (32 kolom di 58mm, 48 kolom di 80mm)
	if !isDotMatrix {
		buf.Write([]byte{0x1b, 0x33, 0x1e}) // Line spacing thermal nyaman dibaca
	}

	// JALUR UTAMA 1:1 — Cetak langsung rendered_lines dari Preview (receiptLayout.ts)
	if len(req.RenderedLines) > 0 {
		startIdx := 0
		if strings.HasPrefix(strings.TrimSpace(req.RenderedLines[0].Text), "*** COPY ") {
			buf.Write([]byte{0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01})
			buf.WriteString(sanitizeEscPosText(req.RenderedLines[0].Text) + "\n")
			buf.Write([]byte{0x1b, 0x45, 0x00})
			startIdx = 1
		}

		if logoRaster := buildLogoEscPosRaster(req.LogoURL, req.PaperSize); len(logoRaster) > 0 {
			buf.Write(logoRaster)
		}

		for i := startIdx; i < len(req.RenderedLines); i++ {
			ln := req.RenderedLines[i]
			switch ln.Align {
			case "center":
				buf.Write([]byte{0x1b, 0x61, 0x01})
			case "right":
				buf.Write([]byte{0x1b, 0x61, 0x02})
			default:
				buf.Write([]byte{0x1b, 0x61, 0x00})
			}
			if ln.Bold {
				buf.Write([]byte{0x1b, 0x45, 0x01})
			} else {
				buf.Write([]byte{0x1b, 0x45, 0x00})
			}
			buf.WriteString(sanitizeEscPosText(ln.Text) + "\n")
		}
		buf.Write([]byte{0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00})

		if !isDotMatrix {
			if qrRaster := buildReceiptQREscPosBytes(req); len(qrRaster) > 0 {
				buf.Write(qrRaster)
			}
		}

		if feed > 0 {
			buf.WriteString(strings.Repeat("\n", feed))
		}
		if req.IsAutoCut {
			buf.Write([]byte{0x1d, 0x56, 0x00})
		}
		if req.OpenDrawer && !hasDeduksi {
			buf.Write([]byte{0x1b, 0x70, 0x00, 0x19, 0xfa})
		}
		return buf.Bytes()
	}

	// FALLBACK (jika klien tidak mengirim rendered_lines)
	buf.Write([]byte{0x1b, 0x61, 0x01})
	if copyFlag, copyNum, _, _, _ := isCopyReceipt(req.Receipt); copyFlag {
		buf.Write([]byte{0x1b, 0x45, 0x01})
		buf.WriteString(fmt.Sprintf("*** COPY #%d ***\n", copyNum))
		buf.Write([]byte{0x1b, 0x45, 0x00})
	}

	if logoRaster := buildLogoEscPosRaster(req.LogoURL, req.PaperSize); len(logoRaster) > 0 {
		buf.Write(logoRaster)
	}

	buf.Write([]byte{0x1b, 0x45, 0x01})
	headers := []string{"SYSPro Point of Sales"}
	if rawH, ok := req.Receipt["header_lines"].([]any); ok && len(rawH) > 0 {
		headers = headers[:0]
		for _, h := range rawH {
			if s, ok := h.(string); ok && strings.TrimSpace(s) != "" {
				headers = append(headers, s)
			}
		}
		if len(headers) == 0 {
			headers = []string{"SYSPro Point of Sales"}
		}
	}
	for _, ln := range wrapTextLines(headers[0], width) {
		buf.WriteString(sanitizeEscPosText(ln) + "\n")
	}
	buf.Write([]byte{0x1b, 0x45, 0x00})
	for i := 1; i < len(headers); i++ {
		for _, ln := range wrapTextLines(headers[i], width) {
			buf.WriteString(sanitizeEscPosText(ln) + "\n")
		}
	}

	buf.Write([]byte{0x1b, 0x61, 0x00})
	buf.WriteString(sep)
	if fak := mapString(req.Receipt, "kode_penjualan"); fak != "" {
		buf.WriteString(sanitizeEscPosText(truncateRunes("Faktur : "+fak, width)) + "\n")
	}
	buf.WriteString(sanitizeEscPosText(truncateRunes("Waktu  : "+formatReceiptShortDateTime(req.Receipt), width)) + "\n")
	if kasir := mapString(req.Receipt, "cashier_name"); kasir != "" {
		buf.WriteString(sanitizeEscPosText(truncateRunes("Kasir  : "+kasir, width)) + "\n")
	}
	if custName := formatCustomerNameOnly(req.Receipt); custName != "" {
		buf.WriteString(sanitizeEscPosText(truncateRunes("Cust   : "+custName, width)) + "\n")
	}
	buf.WriteString(sep)

	totalQty := 0.0
	if items, ok := req.Receipt["items"].([]any); ok {
		for _, rawIt := range items {
			it, ok := rawIt.(map[string]any)
			if !ok {
				continue
			}
			nm := mapString(it, "nama_produk")
			if nm == "" {
				nm = mapString(it, "kode_produk")
			}
			qty := mapFloat(it, "jumlah")
			if qty == 0 {
				qty = mapFloat(it, "qty")
			}
			totalQty += qty
			harga := mapFloat(it, "harga")
			total := mapFloat(it, "total")
			discTag := formatItemDiscountTag(it, qty, harga, total)
			for _, ln := range wrapTextLines(nm, width) {
				buf.WriteString(sanitizeEscPosText(ln) + "\n")
			}
			leftLine := fmt.Sprintf("%.0f x %s%s", qty, formatIDRInt(harga), discTag)
			buf.WriteString(padLR(leftLine, formatIDRInt(total), width))
		}
		buf.WriteString(sep)
	}

	if totalQty > 0 {
		buf.WriteString(padLR("Total Item", fmt.Sprintf("%.0f pcs", totalQty), width))
	}
	buf.WriteString(padLR("Subtotal", formatIDRInt(mapFloat(req.Receipt, "subtotal")), width))
	if disc := mapFloat(req.Receipt, "total_discount"); disc > 0 {
		buf.WriteString(padLR("Total Diskon", "-"+formatIDRInt(disc), width))
	}
	pembulatan := mapFloat(req.Receipt, "pembulatan")
	if pembulatan == 0 {
		pembulatan = mapFloat(req.Receipt, "rounding")
	}
	if pembulatan == 0 {
		pembulatan = mapFloat(req.Receipt, "rounding_amount")
	}
	if pembulatan < 0 {
		buf.WriteString(padLR("Pembulatan", "-"+formatIDRInt(-pembulatan), width))
	} else if pembulatan > 0 {
		buf.WriteString(padLR("Pembulatan", "+"+formatIDRInt(pembulatan), width))
	}

	buf.Write([]byte{0x1b, 0x45, 0x01})
	buf.WriteString(padLR("GRAND TOTAL", formatIDRInt(mapFloat(req.Receipt, "grand_total")), width))
	buf.Write([]byte{0x1b, 0x45, 0x00})

	if payments, ok := req.Receipt["payments"].([]any); ok && len(payments) > 0 {
		for _, rawP := range payments {
			p, ok := rawP.(map[string]any)
			if !ok {
				continue
			}
			lbl := paymentMethodLabel(mapString(p, "payment_method"))
			amt := mapFloat(p, "amount")
			buf.WriteString(padLR(lbl, formatIDRInt(amt), width))
		}
	}
	if !isPureDeduksi {
		buf.WriteString(padLR("Bayar", formatIDRInt(mapFloat(req.Receipt, "uang_diterima")), width))
		buf.WriteString(padLR("Kembali", formatIDRInt(mapFloat(req.Receipt, "kembalian")), width))
	}

	if hasDeduksi {
		buf.WriteString(sep)
		buf.Write([]byte{0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01})
		buf.WriteString("BUKTI POTONG GAJI KARYAWAN\n")
		if req.DeduksiSlipRole == "employee" {
			buf.WriteString("[ UNTUK KARYAWAN ]\n")
		} else {
			buf.WriteString("[ ARSIP ADMIN / HRD ]\n")
		}
		buf.Write([]byte{0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00})

		empName := formatCustomerNameOnly(req.Receipt)
		empNik := strings.TrimSpace(mapString(req.Receipt, "customer_code"))
		if empName != "" {
			buf.WriteString(sanitizeEscPosText(truncateRunes("Nama : "+empName, width)) + "\n")
		}
		if empNik != "" {
			buf.WriteString(sanitizeEscPosText(truncateRunes("NIK  : "+empNik, width)) + "\n")
		}
		if req.PayrollPeriod != "" || req.PayrollTenor > 0 {
			leftP := ""
			if req.PayrollPeriod != "" {
				leftP = "Periode: " + req.PayrollPeriod
			}
			rightP := ""
			if req.PayrollTenor > 0 {
				rightP = fmt.Sprintf("Skema: %dx", req.PayrollTenor)
			}
			buf.WriteString(padLR(leftP, rightP, width))
		}
		if req.DeduksiSlipRole != "employee" {
			buf.WriteString("\nTTD Karyawan:\n\n\n")
			buf.Write([]byte{0x1b, 0x61, 0x01})
			dots := width - 4
			if dots < 16 {
				dots = 16
			}
			buf.WriteString("(" + strings.Repeat(".", dots) + ")\n")
			buf.Write([]byte{0x1b, 0x61, 0x00})
		}
	}

	if copyFlag, copyNum, repTime, repBy, repSrc := isCopyReceipt(req.Receipt); copyFlag {
		buf.WriteString(sep)
		buf.WriteString(padLR(fmt.Sprintf("Copy #%d", copyNum), repTime, width))
		if repBy != "" {
			who := repBy
			if repSrc != "" {
				who = fmt.Sprintf("%s (%s)", repBy, repSrc)
			}
			buf.WriteString(sanitizeEscPosText(truncateRunes("Oleh   : "+who, width)) + "\n")
		}
	}

	buf.WriteString(sep)
	buf.Write([]byte{0x1b, 0x61, 0x01})
	if rawF, ok := req.Receipt["footer_lines"].([]any); ok && len(rawF) > 0 {
		for _, f := range rawF {
			if s, ok := f.(string); ok && strings.TrimSpace(s) != "" {
				for _, ln := range wrapTextLines(s, width) {
					buf.WriteString(sanitizeEscPosText(ln) + "\n")
				}
			}
		}
	} else {
		buf.WriteString("Terima kasih telah berbelanja!\n")
	}

	if feed > 0 {
		buf.WriteString(strings.Repeat("\n", feed))
	}
	if req.IsAutoCut {
		buf.Write([]byte{0x1d, 0x56, 0x00})
	}
	if req.OpenDrawer && !hasDeduksi {
		buf.Write([]byte{0x1b, 0x70, 0x00, 0x19, 0xfa})
	}
	return buf.Bytes()
}
