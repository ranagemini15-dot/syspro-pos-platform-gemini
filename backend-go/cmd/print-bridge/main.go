package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const (
	createNoWindow     = 0x08000000
	printBridgeVersion = "2.10-cfd"
)

var (
	winspool         = syscall.NewLazyDLL("winspool.Drv")
	procOpenPrinter  = winspool.NewProc("OpenPrinterW")
	procClosePrinter = winspool.NewProc("ClosePrinter")
	procStartDoc     = winspool.NewProc("StartDocPrinterW")
	procEndDoc       = winspool.NewProc("EndDocPrinter")
	procStartPage    = winspool.NewProc("StartPagePrinter")
	procEndPage      = winspool.NewProc("EndPagePrinter")
	procWritePrinter = winspool.NewProc("WritePrinter")
	procEnumPrinters = winspool.NewProc("EnumPrintersW")
)

const (
	printerEnumLocal       = 0x00000002
	printerEnumConnections = 0x00000004
)

type printerInfo4W struct {
	pPrinterName *uint16
	pServerName  *uint16
	Attributes   uint32
}

func utf16PtrToString(p *uint16) string {
	if p == nil {
		return ""
	}
	var buf []uint16
	for i := 0; i < 512; i++ {
		ch := *(*uint16)(unsafe.Add(unsafe.Pointer(p), uintptr(i)*2))
		if ch == 0 {
			break
		}
		buf = append(buf, ch)
	}
	return syscall.UTF16ToString(buf)
}

func enumWindowsPrintersNative() ([]string, error) {
	flags := uintptr(printerEnumLocal | printerEnumConnections)
	var needed, returned uint32
	_, _, _ = procEnumPrinters.Call(
		flags,
		0,
		4, // Level 4: PRINTER_INFO_4W (fast, registry-based, never blocks on offline network printers)
		0,
		0,
		uintptr(unsafe.Pointer(&needed)),
		uintptr(unsafe.Pointer(&returned)),
	)
	if needed == 0 {
		return []string{}, nil
	}
	buf := make([]byte, needed)
	r1, _, callErr := procEnumPrinters.Call(
		flags,
		0,
		4,
		uintptr(unsafe.Pointer(&buf[0])),
		uintptr(needed),
		uintptr(unsafe.Pointer(&needed)),
		uintptr(unsafe.Pointer(&returned)),
	)
	if r1 == 0 {
		return nil, fmt.Errorf("EnumPrintersW failed: %v", callErr)
	}
	elemSize := unsafe.Sizeof(printerInfo4W{})
	list := make([]string, 0, returned)
	seen := make(map[string]struct{}, returned)
	for i := uint32(0); i < returned; i++ {
		info := (*printerInfo4W)(unsafe.Add(unsafe.Pointer(&buf[0]), uintptr(i)*elemSize))
		name := strings.TrimSpace(utf16PtrToString(info.pPrinterName))
		if name == "" {
			continue
		}
		if _, dup := seen[name]; !dup {
			seen[name] = struct{}{}
			list = append(list, name)
		}
	}
	return list, nil
}

type docInfo1W struct {
	pDocName    *uint16
	pOutputFile *uint16
	pDatatype   *uint16
}

func sendRawWinSpool(_ context.Context, printerName string, rawBytes []byte, docName string) error {
	if len(rawBytes) == 0 {
		return nil
	}
	prnPtr, err := syscall.UTF16PtrFromString(printerName)
	if err != nil {
		return err
	}
	var hPrinter uintptr
	r1, _, callErr := procOpenPrinter.Call(
		uintptr(unsafe.Pointer(prnPtr)),
		uintptr(unsafe.Pointer(&hPrinter)),
		0,
	)
	if r1 == 0 || hPrinter == 0 {
		return fmt.Errorf("OpenPrinter gagal untuk '%s': %v", printerName, callErr)
	}
	defer procClosePrinter.Call(hPrinter)

	docPtr, _ := syscall.UTF16PtrFromString(docName)
	rawTypePtr, _ := syscall.UTF16PtrFromString("RAW")
	di := docInfo1W{pDocName: docPtr, pOutputFile: nil, pDatatype: rawTypePtr}

	rDoc, _, docErr := procStartDoc.Call(hPrinter, 1, uintptr(unsafe.Pointer(&di)))
	if rDoc == 0 {
		return fmt.Errorf("StartDocPrinter gagal: %v", docErr)
	}
	defer procEndDoc.Call(hPrinter)

	rPage, _, pageErr := procStartPage.Call(hPrinter)
	if rPage == 0 {
		return fmt.Errorf("StartPagePrinter gagal: %v", pageErr)
	}
	defer procEndPage.Call(hPrinter)

	var written uint32
	rWrite, _, writeErr := procWritePrinter.Call(
		hPrinter,
		uintptr(unsafe.Pointer(&rawBytes[0])),
		uintptr(len(rawBytes)),
		uintptr(unsafe.Pointer(&written)),
	)
	if rWrite == 0 {
		return fmt.Errorf("WritePrinter gagal: %v", writeErr)
	}
	return nil
}

func runHiddenPowershell(ctx context.Context, args ...string) ([]byte, error) {
	cmd := exec.CommandContext(ctx, "powershell", args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow,
	}
	return cmd.CombinedOutput()
}

type gfxLine struct {
	Text  string `json:"text"`
	Align string `json:"align"`
	Bold  bool   `json:"bold"`
}

func buildGraphicLines(req receiptJob) []gfxLine {
	// Utamakan rendered_lines 1:1 dari Preview (receiptLayout.ts)
	if len(req.RenderedLines) > 0 {
		out := make([]gfxLine, 0, len(req.RenderedLines))
		for _, ln := range req.RenderedLines {
			out = append(out, gfxLine{Text: ln.Text, Align: ln.Align, Bold: ln.Bold})
		}
		return out
	}

	width, _, _, _ := resolvePaperSpec(req.PaperSize)
	sep := strings.Repeat("-", width)
	var lines []gfxLine

	if copyFlag, copyNum, _, _, _ := isCopyReceipt(req.Receipt); copyFlag {
		lines = append(lines, gfxLine{Text: fmt.Sprintf("*** COPY #%d ***", copyNum), Align: "center", Bold: true})
	}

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
		lines = append(lines, gfxLine{Text: ln, Align: "center", Bold: true})
	}
	for i := 1; i < len(headers); i++ {
		for _, ln := range wrapTextLines(headers[i], width) {
			lines = append(lines, gfxLine{Text: ln, Align: "center"})
		}
	}

	lines = append(lines, gfxLine{Text: sep})
	if fak := mapString(req.Receipt, "kode_penjualan"); fak != "" {
		lines = append(lines, gfxLine{Text: truncateRunes("Faktur : "+fak, width)})
	}
	lines = append(lines, gfxLine{Text: truncateRunes("Waktu  : "+formatReceiptShortDateTime(req.Receipt), width)})
	if kasir := mapString(req.Receipt, "cashier_name"); kasir != "" {
		lines = append(lines, gfxLine{Text: truncateRunes("Kasir  : "+kasir, width)})
	}
	if custName := formatCustomerNameOnly(req.Receipt); custName != "" {
		lines = append(lines, gfxLine{Text: truncateRunes("Cust   : "+custName, width)})
	}
	lines = append(lines, gfxLine{Text: sep})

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
				lines = append(lines, gfxLine{Text: ln})
			}
			leftLine := fmt.Sprintf("%.0f x %s%s", qty, formatIDRInt(harga), discTag)
			if isComp, _ := it["is_complimentary"].(bool); isComp {
				leftLine = fmt.Sprintf("%.0f x [HADIAH / FREE GIFT]", qty)
				total = 0
			}
			lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR(leftLine, formatIDRInt(total), width), "\n")})
		}
		lines = append(lines, gfxLine{Text: sep})
	}

	if totalQty > 0 {
		lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Total Item", fmt.Sprintf("%.0f pcs", totalQty), width), "\n")})
	}
	lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Subtotal", formatIDRInt(mapFloat(req.Receipt, "subtotal")), width), "\n")})
	if disc := mapFloat(req.Receipt, "total_discount"); disc > 0 {
		lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Total Diskon", "-"+formatIDRInt(disc), width), "\n")})
	}
	pembulatan := mapFloat(req.Receipt, "pembulatan")
	if pembulatan == 0 {
		pembulatan = mapFloat(req.Receipt, "rounding")
	}
	if pembulatan == 0 {
		pembulatan = mapFloat(req.Receipt, "rounding_amount")
	}
	if pembulatan < 0 {
		lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Pembulatan", "-"+formatIDRInt(-pembulatan), width), "\n")})
	} else if pembulatan > 0 {
		lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Pembulatan", "+"+formatIDRInt(pembulatan), width), "\n")})
	}
	lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("GRAND TOTAL", formatIDRInt(mapFloat(req.Receipt, "grand_total")), width), "\n"), Bold: true})

	hasDeduksi, isPureDeduksi := detectDeduksiInfo(req)
	lines = append(lines, buildThermalPaymentGfxLinesPB(req.Receipt, width, isPureDeduksi)...)

	if hasDeduksi {
		lines = append(lines, gfxLine{Text: sep})
		lines = append(lines, gfxLine{Text: "BUKTI POTONG GAJI KARYAWAN", Align: "center", Bold: true})
		if req.DeduksiSlipRole == "employee" {
			lines = append(lines, gfxLine{Text: "[ UNTUK KARYAWAN ]", Align: "center", Bold: true})
		} else {
			lines = append(lines, gfxLine{Text: "[ ARSIP ADMIN / HRD ]", Align: "center", Bold: true})
		}
		empName := formatCustomerNameOnly(req.Receipt)
		empNik := strings.TrimSpace(mapString(req.Receipt, "customer_code"))
		if empName != "" {
			lines = append(lines, gfxLine{Text: truncateRunes("Nama : "+empName, width)})
		}
		if empNik != "" {
			lines = append(lines, gfxLine{Text: truncateRunes("NIK  : "+empNik, width)})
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
			lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR(leftP, rightP, width), "\n")})
		}
		if req.DeduksiSlipRole != "employee" {
			lines = append(lines, gfxLine{Text: ""})
			lines = append(lines, gfxLine{Text: "TTD Karyawan:"})
			lines = append(lines, gfxLine{Text: ""})
			lines = append(lines, gfxLine{Text: ""})
			dots := width - 4
			if dots < 16 {
				dots = 16
			}
			lines = append(lines, gfxLine{Text: "(" + strings.Repeat(".", dots) + ")", Align: "center"})
		}
	}

	if copyFlag, copyNum, repTime, repBy, repSrc := isCopyReceipt(req.Receipt); copyFlag {
		lines = append(lines, gfxLine{Text: sep})
		lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR(fmt.Sprintf("Copy #%d", copyNum), repTime, width), "\n")})
		if repBy != "" {
			who := repBy
			if repSrc != "" {
				who = fmt.Sprintf("%s (%s)", repBy, repSrc)
			}
			lines = append(lines, gfxLine{Text: truncateRunes("Oleh   : "+who, width)})
		}
	}

	lines = append(lines, gfxLine{Text: sep})
	if rawF, ok := req.Receipt["footer_lines"].([]any); ok && len(rawF) > 0 {
		for _, f := range rawF {
			if s, ok := f.(string); ok && strings.TrimSpace(s) != "" {
				for _, ln := range wrapTextLines(s, width) {
					lines = append(lines, gfxLine{Text: ln, Align: "center"})
				}
			}
		}
	} else {
		lines = append(lines, gfxLine{Text: "Terima kasih telah berbelanja!", Align: "center"})
	}
	return lines
}

func sendGraphicWinSpool(ctx context.Context, req receiptJob) error {
	_, isDotMatrix, _, _ := resolvePaperSpec(req.PaperSize)
	if isDotMatrix {
		return sendRawWinSpool(ctx, req.PrinterName, buildEscPosReceiptBytes(req), "SYSPro Receipt")
	}

	tmpDir := os.TempDir()
	stamp := time.Now().UnixNano()
	tmpLogo := ""
	if imgBytes := fetchLogoBytes(req.LogoURL); len(imgBytes) > 0 {
		tmpLogo = filepath.Join(tmpDir, fmt.Sprintf("syspro-bridge-logo-%d.img", stamp))
		if err := os.WriteFile(tmpLogo, imgBytes, 0o600); err == nil {
			defer os.Remove(tmpLogo)
		} else {
			tmpLogo = ""
		}
	}

	tmpQR := ""
	if qrPayload := resolveReceiptQRPayload(req); qrPayload != "" {
		if qrBytes, qErr := buildQRPngBytes(qrPayload, req.PaperSize); qErr == nil && len(qrBytes) > 0 {
			tmpQR = filepath.Join(tmpDir, fmt.Sprintf("syspro-bridge-qr-%d.png", stamp))
			if err := os.WriteFile(tmpQR, qrBytes, 0o600); err == nil {
				defer os.Remove(tmpQR)
			} else {
				tmpQR = ""
			}
		}
	}
	feed := req.RawPrintLineCount
	if feed < 0 {
		feed = 0
	} else if feed > 20 {
		feed = 20
	}

	payload := map[string]any{
		"printer_name":         req.PrinterName,
		"paper_size":           req.PaperSize,
		"raw_print_line_count": feed,
		"logo_file":            tmpLogo,
		"qr_file":              tmpQR,
		"lines":                buildGraphicLines(req),
	}
	jsonBytes, _ := json.Marshal(payload)

	tmpJson := filepath.Join(tmpDir, fmt.Sprintf("syspro-bridge-gfx-%d.json", stamp))
	tmpPs := filepath.Join(tmpDir, fmt.Sprintf("syspro-bridge-gfx-%d.ps1", stamp))
	if err := os.WriteFile(tmpJson, jsonBytes, 0o600); err != nil {
		return err
	}
	defer os.Remove(tmpJson)
	defer os.Remove(tmpPs)

	safeJson := strings.ReplaceAll(tmpJson, "'", "''")
	psScript := fmt.Sprintf(`
Add-Type -AssemblyName System.Drawing
$data = Get-Content -Raw -Encoding UTF8 -Path '%s' | ConvertFrom-Json
$printerName = [string]$data.printer_name
$is58 = ([string]$data.paper_size) -like '*58*'
$printW = if ($is58) { 184 } else { 274 }
$feedLines = [int]$data.raw_print_line_count
if ($feedLines -lt 0) { $feedLines = 0 }

$logoImg = $null
if (-not [string]::IsNullOrWhiteSpace($data.logo_file) -and (Test-Path $data.logo_file)) {
    try {
        $rawBytes = [System.IO.File]::ReadAllBytes($data.logo_file)
        $ms = New-Object System.IO.MemoryStream(,$rawBytes)
        $srcImg = [System.Drawing.Image]::FromStream($ms)
        $bmp = New-Object System.Drawing.Bitmap($srcImg.Width, $srcImg.Height)
        $gBmp = [System.Drawing.Graphics]::FromImage($bmp)
        $gBmp.Clear([System.Drawing.Color]::White)
        $gBmp.DrawImage($srcImg, 0, 0, $srcImg.Width, $srcImg.Height)
        $gBmp.Dispose()
        $srcImg.Dispose()

        $minX = $bmp.Width; $minY = $bmp.Height; $maxX = -1; $maxY = -1
        for ($py = 0; $py -lt $bmp.Height; $py += 2) {
            for ($px = 0; $px -lt $bmp.Width; $px += 2) {
                $c = $bmp.GetPixel($px, $py)
                if ($c.R -lt 230 -or $c.G -lt 230 -or $c.B -lt 230) {
                    if ($px -lt $minX) { $minX = $px }
                    if ($px -gt $maxX) { $maxX = $px }
                    if ($py -lt $minY) { $minY = $py }
                    if ($py -gt $maxY) { $maxY = $py }
                }
            }
        }
        if ($maxX -ge $minX -and $maxY -ge $minY) {
            $cX = [Math]::Max(0, $minX - 1)
            $cY = [Math]::Max(0, $minY - 1)
            $cW = [Math]::Min($bmp.Width - $cX, ($maxX - $minX) + 3)
            $cH = [Math]::Min($bmp.Height - $cY, ($maxY - $minY) + 3)
            $cropped = New-Object System.Drawing.Bitmap($cW, $cH)
            $gCrop = [System.Drawing.Graphics]::FromImage($cropped)
            $gCrop.DrawImage($bmp, (New-Object System.Drawing.Rectangle(0, 0, $cW, $cH)), $cX, $cY, $cW, $cH, [System.Drawing.GraphicsUnit]::Pixel)
            $gCrop.Dispose()
            $bmp.Dispose()
            $bmp = $cropped
        }
        $logoImg = $bmp
    } catch {}
}

$pd = New-Object System.Drawing.Printing.PrintDocument
$pd.DocumentName = "SYSPro Receipt"
if (-not [string]::IsNullOrWhiteSpace($printerName)) {
    $pd.PrinterSettings.PrinterName = $printerName
}
$pd.PrintController = New-Object System.Drawing.Printing.StandardPrintController
$pd.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(2, 2, 4, 4)
if (-not $pd.PrinterSettings.IsValid) {
    Write-Error ("Printer Windows tidak ditemukan: " + $printerName)
    exit 1
}

$pd.add_PrintPage({
    param($sender, $e)
    $g = $e.Graphics
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

    $fontSize = if ($is58) { 7.6 } else { 8.0 }
    $fReg  = New-Object System.Drawing.Font("Consolas", $fontSize, [System.Drawing.FontStyle]::Regular)
    $fBold = New-Object System.Drawing.Font("Consolas", $fontSize, [System.Drawing.FontStyle]::Bold)
    $rowH  = [int]([Math]::Ceiling($fReg.GetHeight($g))) + 1

    $sfLeft = New-Object System.Drawing.StringFormat([System.Drawing.StringFormatFlags]::NoWrap)
    $sfCenter = New-Object System.Drawing.StringFormat([System.Drawing.StringFormatFlags]::NoWrap)
    $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center

    $y = 4
    $lines = $data.lines
    $startIdx = 0

    if ($lines.Count -gt 0 -and ([string]$lines[0].text) -like '*** COPY *') {
        $g.DrawString([string]$lines[0].text, $fBold, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $printW, $rowH)), $sfCenter)
        $y += $rowH + 3
        $startIdx = 1
    }

    if ($logoImg -ne $null) {
        $maxW = $printW - 2
        $maxH = if ($is58) { 88 } else { 110 }
        $ratio = [Math]::Min($maxW / [double]$logoImg.Width, $maxH / [double]$logoImg.Height)
        $w = [int]([Math]::Max(32, $logoImg.Width * $ratio))
        $h = [int]([Math]::Max(20, $logoImg.Height * $ratio))
        $x = [int](($printW - $w) / 2)
        $g.DrawImage($logoImg, $x, $y, $w, $h)
        $y += $h + 6
    }

    for ($i = $startIdx; $i -lt $lines.Count; $i++) {
        $ln = $lines[$i]
        $font = if ($ln.bold -eq $true) { $fBold } else { $fReg }
        $sf = if ([string]$ln.align -eq "center") { $sfCenter } else { $sfLeft }
        $g.DrawString([string]$ln.text, $font, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $printW, $rowH)), $sf)
        $y += $rowH
    }

    if ($data.qr_file -and (Test-Path ([string]$data.qr_file))) {
        $qrImg = $null
        $qrMs = $null
        try {
            $qrBytes = [System.IO.File]::ReadAllBytes([string]$data.qr_file)
            $qrMs = New-Object System.IO.MemoryStream(,$qrBytes)
            $qrImg = [System.Drawing.Image]::FromStream($qrMs)
            $y += 4
            $maxQr = [int]([Math]::Min($printW * 0.62, 130))
            $qrX = [int](($printW - $maxQr) / 2)
            $prevInterp = $g.InterpolationMode
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
            $g.DrawImage($qrImg, $qrX, $y, $maxQr, $maxQr)
            $g.InterpolationMode = $prevInterp
            $y += $maxQr + 6
        } catch {} finally {
            if ($qrImg -ne $null) { $qrImg.Dispose() }
            if ($qrMs -ne $null) { $qrMs.Dispose() }
        }
    }
    $bottomMargin = if ($feedLines -eq 0) { 6 } else { $feedLines * 14 }
    $y += $bottomMargin
    $anchorBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(250, 250, 250))
    $g.FillRectangle($anchorBrush, 0, $y, 2, 2)
    $anchorBrush.Dispose()
    $e.HasMorePages = $false
})
$pd.Print()
if ($logoImg -ne $null) { $logoImg.Dispose() }
`, safeJson)

	if err := os.WriteFile(tmpPs, []byte(psScript), 0o600); err != nil {
		return err
	}
	out, err := runHiddenPowershell(ctx, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", tmpPs)
	if err != nil {
		return fmt.Errorf("%s", strings.TrimSpace(string(out)))
	}
	return nil
}

func getWindowsPrinters(ctx context.Context) ([]string, error) {
	// Primary: native Win32 EnumPrintersW (~1-3ms, no PowerShell spawn overhead!)
	if list, err := enumWindowsPrintersNative(); err == nil && len(list) > 0 {
		return list, nil
	}
	// Fallback: PowerShell Get-Printer
	out, err := runHiddenPowershell(ctx, "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", "Get-Printer | Select-Object -ExpandProperty Name")
	if err != nil {
		return nil, fmt.Errorf("%s", strings.TrimSpace(string(out)))
	}
	var list []string
	for _, line := range strings.Split(string(out), "\n") {
		name := strings.TrimSpace(line)
		if name != "" {
			list = append(list, name)
		}
	}
	return list, nil
}

func writeJSON(w http.ResponseWriter, code int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(data)
}

func main() {
	mux := http.NewServeMux()

	mux.HandleFunc("/health", corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"status":   "ok",
			"service":  "syspro-print-bridge",
			"os":       "windows",
			"version":  printBridgeVersion,
			"hostname": func() string { h, _ := os.Hostname(); return h }(),
		})
	}))

	mux.HandleFunc("/printers", corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		printers, err := getWindowsPrinters(ctx)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]any{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "printers": printers, "data": printers})
	}))

	handleReceipt := corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "POST only"})
			return
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
			return
		}
		req := parseReceiptJob(body)
		if req.PrinterName == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "Nama printer Windows wajib diisi"})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()

		if req.PrintMode == 2 || req.PrintMode == 3 {
			if err := sendGraphicWinSpool(ctx, req); err != nil {
				writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
				return
			}
			hasDeduksi, _ := detectDeduksiInfo(req)
			if req.OpenDrawer && !hasDeduksi {
				_ = sendRawWinSpool(ctx, req.PrinterName, []byte{0x1b, 0x70, 0x00, 0x19, 0xfa}, "SYSPro Drawer")
			}
		} else {
			raw := buildEscPosReceiptBytes(req)
			if err := sendRawWinSpool(ctx, req.PrinterName, raw, "SYSPro Receipt"); err != nil {
				writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
				return
			}
		}
		_, logoDiag := fetchLogoBytesWithDiag(req.LogoURL)
		rasterLen := len(buildLogoEscPosRaster(req.LogoURL, req.PaperSize))
		logLine := fmt.Sprintf("[%s] ver=%s printer=%q paper=%q mode=%d lines=%d logo_url=%q logo_diag=%s raster_bytes=%d\n",
			time.Now().Format("2006-01-02 15:04:05"), printBridgeVersion, req.PrinterName, req.PaperSize, req.PrintMode, len(req.RenderedLines), req.LogoURL, logoDiag, rasterLen)
		_ = os.WriteFile(`C:\SYSPro-PrintBridge\last-print.log`, []byte(logLine), 0o644)
		writeJSON(w, http.StatusOK, map[string]any{
			"status":       "ok",
			"version":      printBridgeVersion,
			"printer_name": req.PrinterName,
			"lines_count":  len(req.RenderedLines),
			"logo_status":  logoDiag,
			"raster_bytes": rasterLen,
		})
	})

	mux.HandleFunc("/print/receipt", handleReceipt)
	mux.HandleFunc("/print/closing", handleClosingZReport)
	mux.HandleFunc("/api/v1/backoffice/hardware-settings/direct-print", handleReceipt)

	handleRaw := corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "POST only"})
			return
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
			return
		}
		prn := pickString(body, "printer_name", "printerName")
		if prn == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "Nama printer wajib diisi"})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()

		action := pickString(body, "action")
		rawText := pickString(body, "raw_text", "rawText", "raw_commands", "rawCommands", "tspl", "zpl", "commands", "content", "data", "payload")
		var data []byte
		docName := "SYSPro Raw Job"
		if r.URL.Path == "/drawer/open" || action == "drawer" {
			data = []byte{0x1b, 0x70, 0x00, 0x19, 0xfa}
			docName = "SYSPro Cash Drawer"
		} else if b64 := pickString(body, "raw_base64", "rawBase64"); b64 != "" {
			decoded, err := base64.StdEncoding.DecodeString(b64)
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]any{"error": "Invalid base64 payload"})
				return
			}
			data = decoded
			docName = "SYSPro Label TSPL"
		} else {
			if rawText == "" {
				writeJSON(w, http.StatusBadRequest, map[string]any{"error": "Payload raw_text/raw_commands kosong"})
				return
			}
			if !strings.HasSuffix(rawText, "\n") {
				rawText += "\r\n"
			}
			data = []byte(rawText)
			docName = "SYSPro Label TSPL"
		}
		if err := sendRawWinSpool(ctx, prn, data, docName); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "printer_name": prn})
	})

	mux.HandleFunc("/print/label", handleRaw)
	mux.HandleFunc("/print/raw", handleRaw)
	mux.HandleFunc("/drawer/open", handleRaw)
	mux.HandleFunc("/api/v1/backoffice/hardware-settings/direct-raw", handleRaw)

	addr := "127.0.0.1:9100"
	registerCFDRoutes(mux)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Fatalf("Gagal menjalankan Print Bridge: %v", err)
	}
}

// package main

// import (
// "context"
// "encoding/base64"
// "encoding/json"
// "fmt"
// "log"
// "net/http"
// "os"
// "os/exec"
// "path/filepath"
// "strings"
// "syscall"
// "time"
// "unsafe"
// )

// const createNoWindow = 0x08000000

// var (
// winspool         = syscall.NewLazyDLL("winspool.Drv")
// procOpenPrinter  = winspool.NewProc("OpenPrinterW")
// procClosePrinter = winspool.NewProc("ClosePrinter")
// procStartDoc     = winspool.NewProc("StartDocPrinterW")
// procEndDoc       = winspool.NewProc("EndDocPrinter")
// procStartPage    = winspool.NewProc("StartPagePrinter")
// procEndPage      = winspool.NewProc("EndPagePrinter")
// procWritePrinter = winspool.NewProc("WritePrinter")
// )

// type docInfo1W struct {
// pDocName    *uint16
// pOutputFile *uint16
// pDatatype   *uint16
// }

// func sendRawWinSpool(_ context.Context, printerName string, rawBytes []byte, docName string) error {
// if len(rawBytes) == 0 {
// return nil
// }
// prnPtr, err := syscall.UTF16PtrFromString(printerName)
// if err != nil {
// return err
// }
// var hPrinter uintptr
// r1, _, callErr := procOpenPrinter.Call(
// uintptr(unsafe.Pointer(prnPtr)),
// uintptr(unsafe.Pointer(&hPrinter)),
// 0,
// )
// if r1 == 0 || hPrinter == 0 {
// return fmt.Errorf("OpenPrinter gagal untuk '%s': %v", printerName, callErr)
// }
// defer procClosePrinter.Call(hPrinter)

// docPtr, _ := syscall.UTF16PtrFromString(docName)
// rawTypePtr, _ := syscall.UTF16PtrFromString("RAW")
// di := docInfo1W{pDocName: docPtr, pOutputFile: nil, pDatatype: rawTypePtr}

// rDoc, _, docErr := procStartDoc.Call(hPrinter, 1, uintptr(unsafe.Pointer(&di)))
// if rDoc == 0 {
// return fmt.Errorf("StartDocPrinter gagal: %v", docErr)
// }
// defer procEndDoc.Call(hPrinter)

// rPage, _, pageErr := procStartPage.Call(hPrinter)
// if rPage == 0 {
// return fmt.Errorf("StartPagePrinter gagal: %v", pageErr)
// }
// defer procEndPage.Call(hPrinter)

// var written uint32
// rWrite, _, writeErr := procWritePrinter.Call(
// hPrinter,
// uintptr(unsafe.Pointer(&rawBytes[0])),
// uintptr(len(rawBytes)),
// uintptr(unsafe.Pointer(&written)),
// )
// if rWrite == 0 {
// return fmt.Errorf("WritePrinter gagal: %v", writeErr)
// }
// return nil
// }

// func runHiddenPowershell(ctx context.Context, args ...string) ([]byte, error) {
// cmd := exec.CommandContext(ctx, "powershell", args...)
// cmd.SysProcAttr = &syscall.SysProcAttr{
// HideWindow:    true,
// CreationFlags: createNoWindow,
// }
// return cmd.CombinedOutput()
// }

// type gfxLine struct {
// Text  string `json:"text"`
// Align string `json:"align"`
// Bold  bool   `json:"bold"`
// }

// func buildGraphicLines(req receiptJob) []gfxLine {
// width, _, _, _ := resolvePaperSpec(req.PaperSize)
// sep := strings.Repeat("-", width)
// var lines []gfxLine

// if copyFlag, copyNum, _, _, _ := isCopyReceipt(req.Receipt); copyFlag {
// lines = append(lines, gfxLine{Text: fmt.Sprintf("*** COPY #%d ***", copyNum), Align: "center", Bold: true})
// }

// headers := []string{"SYSPro Point of Sales"}
// if rawH, ok := req.Receipt["header_lines"].([]any); ok && len(rawH) > 0 {
// headers = headers[:0]
// for _, h := range rawH {
// if s, ok := h.(string); ok && strings.TrimSpace(s) != "" {
// headers = append(headers, s)
// }
// }
// if len(headers) == 0 {
// headers = []string{"SYSPro Point of Sales"}
// }
// }
// for _, ln := range wrapTextLines(headers[0], width) {
// lines = append(lines, gfxLine{Text: ln, Align: "center", Bold: true})
// }
// for i := 1; i < len(headers); i++ {
// for _, ln := range wrapTextLines(headers[i], width) {
// lines = append(lines, gfxLine{Text: ln, Align: "center"})
// }
// }

// lines = append(lines, gfxLine{Text: sep})
// if fak := mapString(req.Receipt, "kode_penjualan"); fak != "" {
// lines = append(lines, gfxLine{Text: truncateRunes("Faktur : "+fak, width)})
// }
// lines = append(lines, gfxLine{Text: truncateRunes("Waktu  : "+formatReceiptShortDateTime(req.Receipt), width)})
// if kasir := mapString(req.Receipt, "cashier_name"); kasir != "" {
// lines = append(lines, gfxLine{Text: truncateRunes("Kasir  : "+kasir, width)})
// }
// if custName := formatCustomerNameOnly(req.Receipt); custName != "" {
// lines = append(lines, gfxLine{Text: truncateRunes("Cust   : "+custName, width)})
// }
// lines = append(lines, gfxLine{Text: sep})

// totalQty := 0.0
// if items, ok := req.Receipt["items"].([]any); ok {
// for _, rawIt := range items {
// it, ok := rawIt.(map[string]any)
// if !ok {
// continue
// }
// nm := mapString(it, "nama_produk")
// if nm == "" {
// nm = mapString(it, "kode_produk")
// }
// qty := mapFloat(it, "jumlah")
// if qty == 0 {
// qty = mapFloat(it, "qty")
// }
// totalQty += qty
// harga := mapFloat(it, "harga")
// total := mapFloat(it, "total")
// discTag := formatItemDiscountTag(it, qty, harga, total)
// for _, ln := range wrapTextLines(nm, width) {
// lines = append(lines, gfxLine{Text: ln})
// }
// leftLine := fmt.Sprintf("%.0f x %s%s", qty, formatIDRInt(harga), discTag)
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR(leftLine, formatIDRInt(total), width), "\n")})
// }
// lines = append(lines, gfxLine{Text: sep})
// }

// if totalQty > 0 {
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Total Item", fmt.Sprintf("%.0f pcs", totalQty), width), "\n")})
// }
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Subtotal", formatIDRInt(mapFloat(req.Receipt, "subtotal")), width), "\n")})
// if disc := mapFloat(req.Receipt, "total_discount"); disc > 0 {
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Total Diskon", "-"+formatIDRInt(disc), width), "\n")})
// }
// pembulatan := mapFloat(req.Receipt, "pembulatan")
// if pembulatan == 0 {
// pembulatan = mapFloat(req.Receipt, "rounding")
// }
// if pembulatan == 0 {
// pembulatan = mapFloat(req.Receipt, "rounding_amount")
// }
// if pembulatan < 0 {
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Pembulatan", "-"+formatIDRInt(-pembulatan), width), "\n")})
// } else if pembulatan > 0 {
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Pembulatan", "+"+formatIDRInt(pembulatan), width), "\n")})
// }
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("GRAND TOTAL", formatIDRInt(mapFloat(req.Receipt, "grand_total")), width), "\n"), Bold: true})

// hasDeduksi, isPureDeduksi := detectDeduksiInfo(req)
// if payments, ok := req.Receipt["payments"].([]any); ok && len(payments) > 0 {
// for _, rawP := range payments {
// p, ok := rawP.(map[string]any)
// if !ok {
// continue
// }
// lbl := paymentMethodLabel(mapString(p, "payment_method"))
// amt := mapFloat(p, "amount")
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR(lbl, formatIDRInt(amt), width), "\n")})
// }
// }
// if !isPureDeduksi {
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Bayar", formatIDRInt(mapFloat(req.Receipt, "uang_diterima")), width), "\n")})
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR("Kembali", formatIDRInt(mapFloat(req.Receipt, "kembalian")), width), "\n")})
// }

// if hasDeduksi {
// lines = append(lines, gfxLine{Text: sep})
// lines = append(lines, gfxLine{Text: "BUKTI POTONG GAJI KARYAWAN", Align: "center", Bold: true})
// if req.DeduksiSlipRole == "employee" {
// lines = append(lines, gfxLine{Text: "[ UNTUK KARYAWAN ]", Align: "center", Bold: true})
// } else {
// lines = append(lines, gfxLine{Text: "[ ARSIP ADMIN / HRD ]", Align: "center", Bold: true})
// }
// empName := formatCustomerNameOnly(req.Receipt)
// empNik := strings.TrimSpace(mapString(req.Receipt, "customer_code"))
// if empName != "" {
// lines = append(lines, gfxLine{Text: truncateRunes("Nama : "+empName, width)})
// }
// if empNik != "" {
// lines = append(lines, gfxLine{Text: truncateRunes("NIK  : "+empNik, width)})
// }
// if req.PayrollPeriod != "" || req.PayrollTenor > 0 {
// leftP := ""
// if req.PayrollPeriod != "" {
// leftP = "Periode: " + req.PayrollPeriod
// }
// rightP := ""
// if req.PayrollTenor > 0 {
// rightP = fmt.Sprintf("Skema: %dx", req.PayrollTenor)
// }
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR(leftP, rightP, width), "\n")})
// }
// if req.DeduksiSlipRole != "employee" {
// lines = append(lines, gfxLine{Text: ""})
// lines = append(lines, gfxLine{Text: "TTD Karyawan:"})
// lines = append(lines, gfxLine{Text: ""})
// lines = append(lines, gfxLine{Text: ""})
// dots := width - 4
// if dots < 16 {
// dots = 16
// }
// lines = append(lines, gfxLine{Text: "(" + strings.Repeat(".", dots) + ")", Align: "center"})
// }
// }

// if copyFlag, copyNum, repTime, repBy, repSrc := isCopyReceipt(req.Receipt); copyFlag {
// lines = append(lines, gfxLine{Text: sep})
// lines = append(lines, gfxLine{Text: strings.TrimSuffix(padLR(fmt.Sprintf("Copy #%d", copyNum), repTime, width), "\n")})
// if repBy != "" {
// who := repBy
// if repSrc != "" {
// who = fmt.Sprintf("%s (%s)", repBy, repSrc)
// }
// lines = append(lines, gfxLine{Text: truncateRunes("Oleh   : "+who, width)})
// }
// }

// lines = append(lines, gfxLine{Text: sep})
// if rawF, ok := req.Receipt["footer_lines"].([]any); ok && len(rawF) > 0 {
// for _, f := range rawF {
// if s, ok := f.(string); ok && strings.TrimSpace(s) != "" {
// for _, ln := range wrapTextLines(s, width) {
// lines = append(lines, gfxLine{Text: ln, Align: "center"})
// }
// }
// }
// } else {
// lines = append(lines, gfxLine{Text: "Terima kasih telah berbelanja!", Align: "center"})
// }
// return lines
// }

// func sendGraphicWinSpool(ctx context.Context, req receiptJob) error {
// _, isDotMatrix, _, _ := resolvePaperSpec(req.PaperSize)
// if isDotMatrix {
// return sendRawWinSpool(ctx, req.PrinterName, buildEscPosReceiptBytes(req), "SYSPro Receipt")
// }

// tmpDir := os.TempDir()
// stamp := time.Now().UnixNano()
// tmpLogo := ""
// if imgBytes := fetchLogoBytes(req.LogoURL); len(imgBytes) > 0 {
// tmpLogo = filepath.Join(tmpDir, fmt.Sprintf("syspro-bridge-logo-%d.img", stamp))
// if err := os.WriteFile(tmpLogo, imgBytes, 0o600); err == nil {
// defer os.Remove(tmpLogo)
// } else {
// tmpLogo = ""
// }
// }

// feed := req.RawPrintLineCount
// if feed < 0 {
// feed = 0
// } else if feed > 20 {
// feed = 20
// }

// payload := map[string]any{
// "printer_name":         req.PrinterName,
// "paper_size":           req.PaperSize,
// "raw_print_line_count": feed,
// "logo_file":            tmpLogo,
// "lines":                buildGraphicLines(req),
// }
// jsonBytes, _ := json.Marshal(payload)

// tmpJson := filepath.Join(tmpDir, fmt.Sprintf("syspro-bridge-gfx-%d.json", stamp))
// tmpPs := filepath.Join(tmpDir, fmt.Sprintf("syspro-bridge-gfx-%d.ps1", stamp))
// if err := os.WriteFile(tmpJson, jsonBytes, 0o600); err != nil {
// return err
// }
// defer os.Remove(tmpJson)
// defer os.Remove(tmpPs)

// safeJson := strings.ReplaceAll(tmpJson, "'", "''")
// psScript := fmt.Sprintf(`
// Add-Type -AssemblyName System.Drawing
// $data = Get-Content -Raw -Encoding UTF8 -Path '%s' | ConvertFrom-Json
// $printerName = [string]$data.printer_name
// $is58 = ([string]$data.paper_size) -like '*58*'
// $printW = if ($is58) { 180 } else { 274 }
// $feedLines = [int]$data.raw_print_line_count
// if ($feedLines -lt 0) { $feedLines = 0 }

// $logoImg = $null
// if (-not [string]::IsNullOrWhiteSpace($data.logo_file) -and (Test-Path $data.logo_file)) {
//     try {
//         $rawBytes = [System.IO.File]::ReadAllBytes($data.logo_file)
//         $ms = New-Object System.IO.MemoryStream(,$rawBytes)
//         $srcImg = [System.Drawing.Image]::FromStream($ms)
//         $bmp = New-Object System.Drawing.Bitmap($srcImg.Width, $srcImg.Height)
//         $gBmp = [System.Drawing.Graphics]::FromImage($bmp)
//         $gBmp.Clear([System.Drawing.Color]::White)
//         $gBmp.DrawImage($srcImg, 0, 0, $srcImg.Width, $srcImg.Height)
//         $gBmp.Dispose()
//         $srcImg.Dispose()

//         $minX = $bmp.Width; $minY = $bmp.Height; $maxX = -1; $maxY = -1
//         for ($py = 0; $py -lt $bmp.Height; $py += 2) {
//             for ($px = 0; $px -lt $bmp.Width; $px += 2) {
//                 $c = $bmp.GetPixel($px, $py)
//                 if ($c.R -lt 230 -or $c.G -lt 230 -or $c.B -lt 230) {
//                     if ($px -lt $minX) { $minX = $px }
//                     if ($px -gt $maxX) { $maxX = $px }
//                     if ($py -lt $minY) { $minY = $py }
//                     if ($py -gt $maxY) { $maxY = $py }
//                 }
//             }
//         }
//         if ($maxX -ge $minX -and $maxY -ge $minY) {
//             $cX = [Math]::Max(0, $minX - 1)
//             $cY = [Math]::Max(0, $minY - 1)
//             $cW = [Math]::Min($bmp.Width - $cX, ($maxX - $minX) + 3)
//             $cH = [Math]::Min($bmp.Height - $cY, ($maxY - $minY) + 3)
//             $cropped = New-Object System.Drawing.Bitmap($cW, $cH)
//             $gCrop = [System.Drawing.Graphics]::FromImage($cropped)
//             $gCrop.DrawImage($bmp, (New-Object System.Drawing.Rectangle(0, 0, $cW, $cH)), $cX, $cY, $cW, $cH, [System.Drawing.GraphicsUnit]::Pixel)
//             $gCrop.Dispose()
//             $bmp.Dispose()
//             $bmp = $cropped
//         }
//         $logoImg = $bmp
//     } catch {}
// }

// $pd = New-Object System.Drawing.Printing.PrintDocument
// $pd.DocumentName = "SYSPro Receipt"
// if (-not [string]::IsNullOrWhiteSpace($printerName)) {
//     $pd.PrinterSettings.PrinterName = $printerName
// }
// $pd.PrintController = New-Object System.Drawing.Printing.StandardPrintController
// $pd.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(2, 2, 4, 4)
// if (-not $pd.PrinterSettings.IsValid) {
//     Write-Error ("Printer Windows tidak ditemukan: " + $printerName)
//     exit 1
// }

// $pd.add_PrintPage({
//     param($sender, $e)
//     $g = $e.Graphics
//     $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

//     $fontSize = if ($is58) { 7.6 } else { 8.0 }
//     $fReg  = New-Object System.Drawing.Font("Consolas", $fontSize, [System.Drawing.FontStyle]::Regular)
//     $fBold = New-Object System.Drawing.Font("Consolas", $fontSize, [System.Drawing.FontStyle]::Bold)
//     $rowH  = [int]([Math]::Ceiling($fReg.GetHeight($g))) + 1

//     $sfLeft = New-Object System.Drawing.StringFormat([System.Drawing.StringFormatFlags]::NoWrap)
//     $sfCenter = New-Object System.Drawing.StringFormat([System.Drawing.StringFormatFlags]::NoWrap)
//     $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center

//     $y = 4
//     $lines = $data.lines
//     $startIdx = 0

//     # Jika baris 0 adalah *** COPY #N ***, cetak sebelum logo
//     if ($lines.Count -gt 0 -and ([string]$lines[0].text) -like '*** COPY *') {
//         $g.DrawString([string]$lines[0].text, $fBold, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $printW, $rowH)), $sfCenter)
//         $y += $rowH + 3
//         $startIdx = 1
//     }

//     if ($logoImg -ne $null) {
//         $maxW = $printW - 4
//         $maxH = if ($is58) { 86 } else { 110 }
//         $ratio = [Math]::Min($maxW / [double]$logoImg.Width, $maxH / [double]$logoImg.Height)
//         $w = [int]([Math]::Max(32, $logoImg.Width * $ratio))
//         $h = [int]([Math]::Max(20, $logoImg.Height * $ratio))
//         $x = [int](($printW - $w) / 2)
//         $g.DrawImage($logoImg, $x, $y, $w, $h)
//         $y += $h + 6
//     }

//     for ($i = $startIdx; $i -lt $lines.Count; $i++) {
//         $ln = $lines[$i]
//         $font = if ($ln.bold -eq $true) { $fBold } else { $fReg }
//         $sf = if ([string]$ln.align -eq "center") { $sfCenter } else { $sfLeft }
//         $g.DrawString([string]$ln.text, $font, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $printW, $rowH)), $sf)
//         $y += $rowH
//     }

//     $bottomMargin = if ($feedLines -eq 0) { 6 } else { $feedLines * 14 }
//     $y += $bottomMargin
//     $anchorBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(250, 250, 250))
//     $g.FillRectangle($anchorBrush, 0, $y, 2, 2)
//     $anchorBrush.Dispose()
//     $e.HasMorePages = $false
// })
// $pd.Print()
// if ($logoImg -ne $null) { $logoImg.Dispose() }
// `, safeJson)

// if err := os.WriteFile(tmpPs, []byte(psScript), 0o600); err != nil {
// return err
// }
// out, err := runHiddenPowershell(ctx, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", tmpPs)
// if err != nil {
// return fmt.Errorf("%s", strings.TrimSpace(string(out)))
// }
// return nil
// }

// func getWindowsPrinters(ctx context.Context) ([]string, error) {
// out, err := runHiddenPowershell(ctx, "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", "Get-Printer | Select-Object -ExpandProperty Name")
// if err != nil {
// return nil, fmt.Errorf("%s", strings.TrimSpace(string(out)))
// }
// var list []string
// for _, line := range strings.Split(string(out), "\n") {
// name := strings.TrimSpace(line)
// if name != "" {
// list = append(list, name)
// }
// }
// return list, nil
// }

// func writeJSON(w http.ResponseWriter, code int, data any) {
// w.Header().Set("Content-Type", "application/json")
// w.WriteHeader(code)
// _ = json.NewEncoder(w).Encode(data)
// }

// func main() {
// mux := http.NewServeMux()

// mux.HandleFunc("/health", corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
// writeJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "service": "syspro-print-bridge", "os": "windows"})
// }))

// mux.HandleFunc("/printers", corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
// ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
// defer cancel()
// printers, err := getWindowsPrinters(ctx)
// if err != nil {
// writeJSON(w, http.StatusInternalServerError, map[string]any{"error": err.Error()})
// return
// }
// writeJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "printers": printers, "data": printers})
// }))

// handleReceipt := corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
// if r.Method != http.MethodPost {
// writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "POST only"})
// return
// }
// var body map[string]any
// if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
// writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
// return
// }
// req := parseReceiptJob(body)
// if req.PrinterName == "" {
// writeJSON(w, http.StatusBadRequest, map[string]any{"error": "Nama printer Windows wajib diisi"})
// return
// }
// ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
// defer cancel()

// if req.PrintMode == 2 || req.PrintMode == 3 {
// if err := sendGraphicWinSpool(ctx, req); err != nil {
// writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
// return
// }
// hasDeduksi, _ := detectDeduksiInfo(req)
// if req.OpenDrawer && !hasDeduksi {
// _ = sendRawWinSpool(ctx, req.PrinterName, []byte{0x1b, 0x70, 0x00, 0x19, 0xfa}, "SYSPro Drawer")
// }
// } else {
// raw := buildEscPosReceiptBytes(req)
// if err := sendRawWinSpool(ctx, req.PrinterName, raw, "SYSPro Receipt"); err != nil {
// writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
// return
// }
// }
// _, logoDiag := fetchLogoBytesWithDiag(req.LogoURL)
// rasterLen := len(buildLogoEscPosRaster(req.LogoURL, req.PaperSize))
// logLine := fmt.Sprintf("[%s] printer=%q paper=%q mode=%d logo_url=%q logo_diag=%s raster_bytes=%d\n",
// time.Now().Format("2006-01-02 15:04:05"), req.PrinterName, req.PaperSize, req.PrintMode, req.LogoURL, logoDiag, rasterLen)
// _ = os.WriteFile(`C:\SYSPro-PrintBridge\last-print.log`, []byte(logLine), 0o644)
// writeJSON(w, http.StatusOK, map[string]any{
// "status":       "ok",
// "printer_name": req.PrinterName,
// "logo_status":  logoDiag,
// "raster_bytes": rasterLen,
// })
// })

// mux.HandleFunc("/print/receipt", handleReceipt)
// mux.HandleFunc("/print/closing", handleReceipt)
// mux.HandleFunc("/api/v1/backoffice/hardware-settings/direct-print", handleReceipt)

// handleRaw := corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
// if r.Method != http.MethodPost {
// writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "POST only"})
// return
// }
// var body map[string]any
// if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
// writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
// return
// }
// prn := pickString(body, "printer_name", "printerName")
// if prn == "" {
// writeJSON(w, http.StatusBadRequest, map[string]any{"error": "Nama printer wajib diisi"})
// return
// }
// ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
// defer cancel()

// action := pickString(body, "action")
// rawText := pickString(body, "raw_text", "rawText", "raw_commands", "rawCommands", "tspl", "zpl", "commands", "content", "data", "payload")
// var data []byte
// docName := "SYSPro Raw Job"
// if r.URL.Path == "/drawer/open" || action == "drawer" {
// data = []byte{0x1b, 0x70, 0x00, 0x19, 0xfa}
// docName = "SYSPro Cash Drawer"
// } else if b64 := pickString(body, "raw_base64", "rawBase64"); b64 != "" {
// decoded, err := base64.StdEncoding.DecodeString(b64)
// if err != nil {
// writeJSON(w, http.StatusBadRequest, map[string]any{"error": "Invalid base64 payload"})
// return
// }
// data = decoded
// docName = "SYSPro Label TSPL"
// } else {
// data = []byte(rawText)
// docName = "SYSPro Label TSPL"
// }
// if err := sendRawWinSpool(ctx, prn, data, docName); err != nil {
// writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
// return
// }
// writeJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "printer_name": prn})
// })

// mux.HandleFunc("/print/label", handleRaw)
// mux.HandleFunc("/print/raw", handleRaw)
// mux.HandleFunc("/drawer/open", handleRaw)
// mux.HandleFunc("/api/v1/backoffice/hardware-settings/direct-raw", handleRaw)

// addr := "127.0.0.1:9100"
// if err := http.ListenAndServe(addr, mux); err != nil {
// log.Fatalf("Gagal menjalankan Print Bridge: %v", err)
// }
// }
