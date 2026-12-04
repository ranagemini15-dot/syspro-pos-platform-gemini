package handler

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

type dpRenderedLine struct {
	Text  string `json:"text"`
	Align string `json:"align"`
	Bold  bool   `json:"bold"`
}

type directPrintReceiptReq struct {
	PrinterName       string           `json:"printer_name"`
	PaperSize         string           `json:"paper_size"`
	PrintMode         int              `json:"print_mode"`
	IsAutoCut         *bool            `json:"is_auto_cut"`
	RawPrintLineCount int              `json:"raw_print_line_count"`
	LogoURL           string           `json:"logo_url"`
	OpenDrawer        bool             `json:"open_drawer"`
	Receipt           map[string]any   `json:"receipt"`
	RenderedLines     []dpRenderedLine `json:"rendered_lines"`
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

func padLR(left, right string, width int) string {
	space := width - len(left) - len(right)
	if space < 1 {
		space = 1
	}
	return left + strings.Repeat(" ", space) + right + "\n"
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

func dpSanitizeASCII(s string) string {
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

func dpFetchLogoBytes(logoURL string) []byte {
	src := strings.TrimSpace(logoURL)
	if src == "" {
		return nil
	}
	if strings.HasPrefix(src, "data:image/") {
		if idx := strings.Index(src, ","); idx > 0 {
			if decoded, err := base64.StdEncoding.DecodeString(src[idx+1:]); err == nil {
				return decoded
			}
		}
		return nil
	}
	if strings.HasPrefix(src, "/uploads/") {
		if b, err := os.ReadFile(strings.TrimPrefix(src, "/")); err == nil {
			return b
		}
	}
	if strings.HasPrefix(src, "http://") || strings.HasPrefix(src, "https://") {
		if idx := strings.Index(src, "/uploads/"); idx >= 0 {
			if b, err := os.ReadFile(strings.TrimPrefix(src[idx:], "/")); err == nil {
				return b
			}
		}
		client := &http.Client{
			Timeout: 8 * time.Second,
			Transport: &http.Transport{
				TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12, InsecureSkipVerify: true},
			},
		}
		if resp, err := client.Get(src); err == nil {
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				if b, err := io.ReadAll(resp.Body); err == nil && len(b) > 0 {
					return b
				}
			}
		}
	}
	return nil
}

// buildLogoEscPosRasterGo menghasilkan raster ESC/POS full-width 58mm (376 dot) / 80mm (544 dot) dengan auto-crop
func buildLogoEscPosRasterGo(logoURL, paperSize string) []byte {
	p := strings.ToLower(strings.TrimSpace(paperSize))
	if strings.Contains(p, "78") || strings.Contains(p, "76") || strings.Contains(p, "dot") {
		return nil
	}
	imgBytes := dpFetchLogoBytes(logoURL)
	if len(imgBytes) == 0 {
		return nil
	}
	img, _, err := image.Decode(bytes.NewReader(imgBytes))
	if err != nil {
		return nil
	}
	bounds := img.Bounds()
	minX, minY := bounds.Max.X, bounds.Max.Y
	maxX, maxY := bounds.Min.X, bounds.Min.Y
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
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
				if y < minY {
					minY = y
				}
				if y > maxY {
					maxY = y
				}
			}
		}
	}
	if minX <= maxX && minY <= maxY {
		bounds = image.Rect(minX, minY, maxX+1, maxY+1)
	}

	srcW, srcH := bounds.Dx(), bounds.Dy()
	if srcW <= 0 || srcH <= 0 {
		return nil
	}
	maxW, maxH := 544.0, 200.0
	if strings.Contains(p, "58") {
		maxW, maxH = 376.0, 160.0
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

func buildEscPosReceiptBytes(req directPrintReceiptReq) []byte {
	is58 := strings.Contains(strings.ToLower(strings.TrimSpace(req.PaperSize)), "58")
	width := 48
	if is58 {
		width = 32
	}
	sep := strings.Repeat("-", width) + "\n"
	feed := req.RawPrintLineCount
	if feed < 0 {
		feed = 0
	} else if feed > 20 {
		feed = 20
	}
	autoCut := true
	if req.IsAutoCut != nil {
		autoCut = *req.IsAutoCut
	}

	var buf bytes.Buffer
	buf.Write([]byte{0x1b, 0x40})       // INIT
	buf.Write([]byte{0x1b, 0x4d, 0x00}) // Font A
	buf.Write([]byte{0x1b, 0x33, 0x1e}) // Line spacing

	// Jalur 1:1 langsung dari rendered_lines Preview
	if len(req.RenderedLines) > 0 {
		startIdx := 0
		if strings.HasPrefix(strings.TrimSpace(req.RenderedLines[0].Text), "*** COPY ") {
			buf.Write([]byte{0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01})
			buf.WriteString(dpSanitizeASCII(req.RenderedLines[0].Text) + "\n")
			buf.Write([]byte{0x1b, 0x45, 0x00})
			startIdx = 1
		}
		if logoRaster := buildLogoEscPosRasterGo(req.LogoURL, req.PaperSize); len(logoRaster) > 0 {
			buf.Write(logoRaster)
		}
		for i := startIdx; i < len(req.RenderedLines); i++ {
			ln := req.RenderedLines[i]
			switch strings.ToLower(strings.TrimSpace(ln.Align)) {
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
			buf.WriteString(dpSanitizeASCII(ln.Text) + "\n")
		}
		buf.Write([]byte{0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00})
		if feed > 0 {
			buf.WriteString(strings.Repeat("\n", feed))
		}
		if autoCut {
			buf.Write([]byte{0x1d, 0x56, 0x00})
		}
		if req.OpenDrawer {
			buf.Write([]byte{0x1b, 0x70, 0x00, 0x19, 0xfa})
		}
		return buf.Bytes()
	}

	// Fallback jika request lama tanpa rendered_lines
	buf.Write([]byte{0x1b, 0x61, 0x01})
	if logoRaster := buildLogoEscPosRasterGo(req.LogoURL, req.PaperSize); len(logoRaster) > 0 {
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
	buf.WriteString(dpSanitizeASCII(headers[0]) + "\n")
	buf.Write([]byte{0x1b, 0x45, 0x00})
	for i := 1; i < len(headers); i++ {
		buf.WriteString(dpSanitizeASCII(headers[i]) + "\n")
	}

	buf.Write([]byte{0x1b, 0x61, 0x00})
	buf.WriteString(sep)
	buf.WriteString("Faktur : " + mapString(req.Receipt, "kode_penjualan") + "\n")
	buf.WriteString("Waktu  : " + time.Now().Format("02/01/06 - 15:04") + "\n")
	buf.WriteString("Kasir  : " + mapString(req.Receipt, "cashier_name") + "\n")
	if cn := mapString(req.Receipt, "customer_name"); cn != "" {
		buf.WriteString("Cust   : " + cn + "\n")
	}
	buf.WriteString(sep)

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
			harga := mapFloat(it, "harga")
			total := mapFloat(it, "total")
			buf.WriteString(dpSanitizeASCII(nm) + "\n")
			buf.WriteString(padLR(fmt.Sprintf("%.0f x %s", qty, formatIDRInt(harga)), formatIDRInt(total), width))
		}
	}

	buf.WriteString(sep)
	buf.WriteString(padLR("Subtotal", formatIDRInt(mapFloat(req.Receipt, "subtotal")), width))
	if disc := mapFloat(req.Receipt, "total_discount"); disc > 0 {
		buf.WriteString(padLR("Total Diskon", "-"+formatIDRInt(disc), width))
	}
	buf.Write([]byte{0x1b, 0x45, 0x01})
	buf.WriteString(padLR("GRAND TOTAL", formatIDRInt(mapFloat(req.Receipt, "grand_total")), width))
	buf.Write([]byte{0x1b, 0x45, 0x00})
	buf.WriteString(padLR("Bayar", formatIDRInt(mapFloat(req.Receipt, "uang_diterima")), width))
	buf.WriteString(padLR("Kembali", formatIDRInt(mapFloat(req.Receipt, "kembalian")), width))
	buf.WriteString(sep)

	buf.Write([]byte{0x1b, 0x61, 0x01})
	if rawF, ok := req.Receipt["footer_lines"].([]any); ok && len(rawF) > 0 {
		for _, f := range rawF {
			if s, ok := f.(string); ok && strings.TrimSpace(s) != "" {
				buf.WriteString(dpSanitizeASCII(s) + "\n")
			}
		}
	} else {
		buf.WriteString("Terima kasih telah berbelanja!\n")
	}
	if feed > 0 {
		buf.WriteString(strings.Repeat("\n", feed))
	}
	if autoCut {
		buf.Write([]byte{0x1d, 0x56, 0x00})
	}
	if req.OpenDrawer {
		buf.Write([]byte{0x1b, 0x70, 0x00, 0x19, 0xfa})
	}
	return buf.Bytes()
}

func sendRawWinSpool(ctx context.Context, printerName string, rawBytes []byte, docName string) error {
	if runtime.GOOS != "windows" {
		return fmt.Errorf("direct Windows Spooler hanya didukung pada OS Windows")
	}
	tmpDir := os.TempDir()
	stamp := time.Now().UnixNano()
	tmpBin := filepath.Join(tmpDir, fmt.Sprintf("syspro-go-raw-%d.bin", stamp))
	tmpPs := filepath.Join(tmpDir, fmt.Sprintf("syspro-go-raw-%d.ps1", stamp))
	if err := os.WriteFile(tmpBin, rawBytes, 0o600); err != nil {
		return err
	}
	defer os.Remove(tmpBin)
	defer os.Remove(tmpPs)

	safePrn := strings.ReplaceAll(printerName, "'", "''")
	safeDoc := strings.ReplaceAll(docName, "'", "''")
	safeBin := strings.ReplaceAll(tmpBin, "'", "''")

	psScript := fmt.Sprintf(`
$code = @"
using System;
using System.IO;
using System.Runtime.InteropServices;
public class SysproGoRawPrinter {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public class DOCINFOA {
        [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
        [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
        [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
    }
    [DllImport("winspool.Drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);
    [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool ClosePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
    [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

    public static bool SendFile(string printerName, string filePath, string docName, out string err) {
        err = "";
        byte[] bytes = File.ReadAllBytes(filePath);
        IntPtr hPrinter;
        if (!OpenPrinter(printerName.Normalize(), out hPrinter, IntPtr.Zero)) {
            err = "OpenPrinter gagal (error " + Marshal.GetLastWin32Error() + ") untuk: " + printerName;
            return false;
        }
        try {
            DOCINFOA di = new DOCINFOA();
            di.pDocName = docName;
            di.pDataType = "RAW";
            if (!StartDocPrinter(hPrinter, 1, di)) { err = "StartDocPrinter gagal"; return false; }
            try {
                if (!StartPagePrinter(hPrinter)) { err = "StartPagePrinter gagal"; return false; }
                IntPtr ptr = Marshal.AllocCoTaskMem(bytes.Length);
                try {
                    Marshal.Copy(bytes, 0, ptr, bytes.Length);
                    Int32 written = 0;
                    if (!WritePrinter(hPrinter, ptr, bytes.Length, out written)) { err = "WritePrinter gagal"; return false; }
                } finally {
                    Marshal.FreeCoTaskMem(ptr);
                    EndPagePrinter(hPrinter);
                }
            } finally { EndDocPrinter(hPrinter); }
        } finally { ClosePrinter(hPrinter); }
        return true;
    }
}
"@
Add-Type -TypeDefinition $code -Language CSharp
$errMsg = ""
if (-not [SysproGoRawPrinter]::SendFile('%s', '%s', '%s', [ref]$errMsg)) {
    Write-Error $errMsg
    exit 1
}
`, safePrn, safeBin, safeDoc)

	if err := os.WriteFile(tmpPs, []byte(psScript), 0o600); err != nil {
		return err
	}
	cmd := exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", tmpPs)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s", strings.TrimSpace(string(out)))
	}
	return nil
}

func sendGraphicWinSpool(ctx context.Context, req directPrintReceiptReq) error {
	if runtime.GOOS != "windows" {
		return fmt.Errorf("direct Windows Graphic print hanya didukung pada OS Windows")
	}
	tmpDir := os.TempDir()
	stamp := time.Now().UnixNano()
	tmpLogo := ""
	if imgBytes := dpFetchLogoBytes(req.LogoURL); len(imgBytes) > 0 {
		tmpLogo = filepath.Join(tmpDir, fmt.Sprintf("syspro-go-logo-%d.img", stamp))
		if err := os.WriteFile(tmpLogo, imgBytes, 0o600); err == nil {
			defer os.Remove(tmpLogo)
		} else {
			tmpLogo = ""
		}
	}

	payload := map[string]any{
		"printer_name":         req.PrinterName,
		"paper_size":           req.PaperSize,
		"raw_print_line_count": req.RawPrintLineCount,
		"logo_file":            tmpLogo,
		"lines":                req.RenderedLines,
	}
	jsonBytes, _ := json.Marshal(payload)

	tmpJson := filepath.Join(tmpDir, fmt.Sprintf("syspro-go-gfx-%d.json", stamp))
	tmpPs := filepath.Join(tmpDir, fmt.Sprintf("syspro-go-gfx-%d.ps1", stamp))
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
        $logoImg = $bmp
    } catch {}
}

$pd = New-Object System.Drawing.Printing.PrintDocument
$pd.DocumentName = "SYSPro Receipt"
$pd.PrinterSettings.PrinterName = $printerName
$pd.PrintController = New-Object System.Drawing.Printing.StandardPrintController
$pd.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(2, 2, 4, 4)
if (-not $pd.PrinterSettings.IsValid) {
    Write-Error ("Printer Windows tidak valid: " + $printerName)
    exit 1
}

$pd.add_PrintPage({
    param($sender, $e)
    $g = $e.Graphics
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

    if ($lines -and $lines.Count -gt 0 -and ([string]$lines[0].text) -like '*** COPY *') {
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

    if ($lines) {
        for ($i = $startIdx; $i -lt $lines.Count; $i++) {
            $ln = $lines[$i]
            $font = if ($ln.bold -eq $true) { $fBold } else { $fReg }
            $sf = if ([string]$ln.align -eq "center") { $sfCenter } else { $sfLeft }
            $g.DrawString([string]$ln.text, $font, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $printW, $rowH)), $sf)
            $y += $rowH
        }
    }
    $e.HasMorePages = $false
})
$pd.Print()
if ($logoImg -ne $null) { $logoImg.Dispose() }
`, safeJson)

	if err := os.WriteFile(tmpPs, []byte(psScript), 0o600); err != nil {
		return err
	}
	cmd := exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", tmpPs)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s", strings.TrimSpace(string(out)))
	}
	return nil
}

// DirectPrintReceipt handles POST /api/v1/backoffice/hardware-settings/direct-print.
func (h *BackofficeHandler) DirectPrintReceipt(c *gin.Context) {
	var req directPrintReceiptReq
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	prn := strings.TrimSpace(req.PrinterName)
	if prn == "" {
		respondError(c, http.StatusBadRequest, "PRINTER_REQUIRED", "Nama driver printer Windows wajib dipilih terlebih dahulu")
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()

	mode := "winspool_raw"
	if req.PrintMode == 2 || req.PrintMode == 3 {
		mode = "winspool_graphic"
		if err := sendGraphicWinSpool(ctx, req); err != nil {
			respondError(c, http.StatusBadGateway, "DIRECT_PRINT_FAILED", err.Error())
			return
		}
		if req.OpenDrawer {
			_ = sendRawWinSpool(ctx, prn, []byte{0x1b, 0x70, 0x00, 0x19, 0xfa}, "SYSPro Drawer")
		}
	} else {
		raw := buildEscPosReceiptBytes(req)
		if err := sendRawWinSpool(ctx, prn, raw, "SYSPro Receipt"); err != nil {
			respondError(c, http.StatusBadGateway, "DIRECT_PRINT_FAILED", err.Error())
			return
		}
	}
	respondOK(c, gin.H{"printer_name": prn, "mode": mode})
}

// DirectPrintRaw handles POST /api/v1/backoffice/hardware-settings/direct-raw (TSPL labels / Cash Drawer).
func (h *BackofficeHandler) DirectPrintRaw(c *gin.Context) {
	var req struct {
		PrinterName string `json:"printer_name"`
		RawText     string `json:"raw_text"`
		Action      string `json:"action"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
		return
	}
	prn := strings.TrimSpace(req.PrinterName)
	if prn == "" {
		respondError(c, http.StatusBadRequest, "PRINTER_REQUIRED", "Nama driver printer Windows wajib dipilih")
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()

	var data []byte
	docName := "SYSPro Raw Job"
	if req.Action == "drawer" {
		data = []byte{0x1b, 0x70, 0x00, 0x19, 0xfa}
		docName = "SYSPro Cash Drawer"
	} else {
		data = []byte(req.RawText)
		docName = "SYSPro Label TSPL"
	}
	if err := sendRawWinSpool(ctx, prn, data, docName); err != nil {
		respondError(c, http.StatusBadGateway, "DIRECT_PRINT_FAILED", err.Error())
		return
	}
	respondOK(c, gin.H{"printer_name": prn, "mode": "winspool_raw"})
}

// package handler

// import (
// 	"bytes"
// 	"context"
// 	"encoding/base64"
// 	"encoding/json"
// 	"fmt"
// 	"image"
// 	_ "image/gif"
// 	_ "image/jpeg"
// 	_ "image/png"
// 	"math"
// 	"net/http"
// 	"os"
// 	"os/exec"
// 	"path/filepath"
// 	"runtime"
// 	"strings"
// 	"time"

// 	"github.com/gin-gonic/gin"
// )

// type directPrintReceiptReq struct {
// 	PrinterName       string         `json:"printer_name"`
// 	PaperSize         string         `json:"paper_size"`
// 	PrintMode         int            `json:"print_mode"`
// 	IsAutoCut         *bool          `json:"is_auto_cut"`
// 	RawPrintLineCount int            `json:"raw_print_line_count"`
// 	LogoURL           string         `json:"logo_url"`
// 	OpenDrawer        bool           `json:"open_drawer"`
// 	Receipt           map[string]any `json:"receipt"`
// }

// func formatIDRInt(v float64) string {
// 	n := int64(math.Round(v))
// 	neg := n < 0
// 	if neg {
// 		n = -n
// 	}
// 	s := fmt.Sprintf("%d", n)
// 	var out []byte
// 	for i, c := range s {
// 		if i > 0 && (len(s)-i)%3 == 0 {
// 			out = append(out, '.')
// 		}
// 		out = append(out, byte(c))
// 	}
// 	if neg {
// 		return "-" + string(out)
// 	}
// 	return string(out)
// }

// func padLR(left, right string, width int) string {
// 	space := width - len(left) - len(right)
// 	if space < 1 {
// 		space = 1
// 	}
// 	return left + strings.Repeat(" ", space) + right + "\n"
// }

// func mapFloat(m map[string]any, key string) float64 {
// 	if m == nil {
// 		return 0
// 	}
// 	if v, ok := m[key].(float64); ok {
// 		return v
// 	}
// 	return 0
// }

// func mapString(m map[string]any, key string) string {
// 	if m == nil {
// 		return ""
// 	}
// 	if v, ok := m[key].(string); ok {
// 		return v
// 	}
// 	return ""
// }

// // buildLogoEscPosRasterGo decodes a receipt logo (PNG/JPEG/GIF from /uploads/... or data:image/...)
// // and converts it into ESC/POS GS v 0 monochrome raster bitmap bytes (alpha-blended onto white).
// func buildLogoEscPosRasterGo(logoURL, paperSize string) []byte {
// 	src := strings.TrimSpace(logoURL)
// 	if src == "" {
// 		return nil
// 	}
// 	var imgBytes []byte
// 	if strings.HasPrefix(src, "data:image/") {
// 		if idx := strings.Index(src, ","); idx > 0 {
// 			if decoded, err := base64.StdEncoding.DecodeString(src[idx+1:]); err == nil {
// 				imgBytes = decoded
// 			}
// 		}
// 	} else if strings.HasPrefix(src, "/uploads/") {
// 		rel := strings.TrimPrefix(src, "/")
// 		if b, err := os.ReadFile(rel); err == nil {
// 			imgBytes = b
// 		}
// 	} else if strings.HasPrefix(src, "http://") || strings.HasPrefix(src, "https://") {
// 		if idx := strings.Index(src, "/uploads/"); idx >= 0 {
// 			rel := strings.TrimPrefix(src[idx:], "/")
// 			if b, err := os.ReadFile(rel); err == nil {
// 				imgBytes = b
// 			}
// 		}
// 	}
// 	if len(imgBytes) == 0 {
// 		return nil
// 	}
// 	img, _, err := image.Decode(bytes.NewReader(imgBytes))
// 	if err != nil {
// 		return nil
// 	}
// 	bounds := img.Bounds()
// 	srcW, srcH := bounds.Dx(), bounds.Dy()
// 	if srcW <= 0 || srcH <= 0 {
// 		return nil
// 	}
// 	maxW, maxH := 320.0, 112.0
// 	if strings.TrimSpace(paperSize) == "58mm" {
// 		maxW, maxH = 224.0, 96.0
// 	}
// 	ratio := math.Min(maxW/float64(srcW), maxH/float64(srcH))
// 	if ratio > 1.0 {
// 		ratio = 1.0
// 	}
// 	dstW := int(math.Floor((float64(srcW)*ratio)/8.0)) * 8
// 	if dstW < 8 {
// 		dstW = 8
// 	}
// 	dstH := int(math.Round(float64(srcH) * ratio))
// 	if dstH < 8 {
// 		dstH = 8
// 	}

// 	wBytes := dstW / 8
// 	var out bytes.Buffer
// 	// ESC a 1 (Center) + GS v 0 m=0 xL xH yL yH
// 	out.Write([]byte{
// 		0x1b, 0x61, 0x01,
// 		0x1d, 0x76, 0x30, 0x00,
// 		byte(wBytes & 0xff), byte((wBytes >> 8) & 0xff),
// 		byte(dstH & 0xff), byte((dstH >> 8) & 0xff),
// 	})
// 	for y := 0; y < dstH; y++ {
// 		sy := bounds.Min.Y + int(float64(y)*float64(srcH)/float64(dstH))
// 		if sy >= bounds.Max.Y {
// 			sy = bounds.Max.Y - 1
// 		}
// 		for bx := 0; bx < wBytes; bx++ {
// 			var b byte
// 			for bit := 0; bit < 8; bit++ {
// 				dx := bx*8 + bit
// 				sx := bounds.Min.X + int(float64(dx)*float64(srcW)/float64(dstW))
// 				if sx >= bounds.Max.X {
// 					sx = bounds.Max.X - 1
// 				}
// 				r16, g16, b16, a16 := img.At(sx, sy).RGBA()
// 				// Alpha-blend onto pure white background so transparent PNG stays white
// 				alpha := float64(a16) / 65535.0
// 				r := (float64(r16)/257.0)*alpha + 255.0*(1.0-alpha)
// 				g := (float64(g16)/257.0)*alpha + 255.0*(1.0-alpha)
// 				bl := (float64(b16)/257.0)*alpha + 255.0*(1.0-alpha)
// 				lum := 0.299*r + 0.587*g + 0.114*bl
// 				if lum < 165.0 {
// 					b |= 1 << (7 - bit)
// 				}
// 			}
// 			out.WriteByte(b)
// 		}
// 	}
// 	out.WriteByte('\n')
// 	return out.Bytes()
// }

// func buildEscPosReceiptBytes(req directPrintReceiptReq) []byte {
// 	is58 := strings.TrimSpace(req.PaperSize) == "58mm"
// 	width := 48
// 	if is58 {
// 		width = 32
// 	}
// 	sep := strings.Repeat("-", width) + "\n"
// 	feed := req.RawPrintLineCount
// 	if feed < 1 || feed > 12 {
// 		feed = 3
// 	}
// 	autoCut := true
// 	if req.IsAutoCut != nil {
// 		autoCut = *req.IsAutoCut
// 	}

// 	var buf bytes.Buffer
// 	buf.Write([]byte{0x1b, 0x40})       // INIT
// 	buf.Write([]byte{0x1b, 0x61, 0x01}) // CENTER
// 	if logoRaster := buildLogoEscPosRasterGo(req.LogoURL, req.PaperSize); len(logoRaster) > 0 {
// 		buf.Write(logoRaster)
// 	}
// 	buf.Write([]byte{0x1b, 0x45, 0x01}) // BOLD ON

// 	headers := []string{"SYSPro Point of Sales"}
// 	if rawH, ok := req.Receipt["header_lines"].([]any); ok && len(rawH) > 0 {
// 		headers = headers[:0]
// 		for _, h := range rawH {
// 			if s, ok := h.(string); ok && strings.TrimSpace(s) != "" {
// 				headers = append(headers, s)
// 			}
// 		}
// 		if len(headers) == 0 {
// 			headers = []string{"SYSPro Point of Sales"}
// 		}
// 	}
// 	buf.WriteString(headers[0] + "\n")
// 	buf.Write([]byte{0x1b, 0x45, 0x00}) // BOLD OFF
// 	for i := 1; i < len(headers); i++ {
// 		buf.WriteString(headers[i] + "\n")
// 	}

// 	buf.Write([]byte{0x1b, 0x61, 0x00}) // LEFT
// 	buf.WriteString(sep)
// 	buf.WriteString("Faktur : " + mapString(req.Receipt, "kode_penjualan") + "\n")
// 	buf.WriteString("Kasir  : " + mapString(req.Receipt, "cashier_name") + "\n")
// 	if cn := mapString(req.Receipt, "customer_name"); cn != "" {
// 		buf.WriteString("Cust   : " + cn + "\n")
// 	}
// 	buf.WriteString(sep)

// 	if items, ok := req.Receipt["items"].([]any); ok {
// 		for _, rawIt := range items {
// 			it, ok := rawIt.(map[string]any)
// 			if !ok {
// 				continue
// 			}
// 			nm := mapString(it, "nama_produk")
// 			if nm == "" {
// 				nm = mapString(it, "kode_produk")
// 			}
// 			qty := mapFloat(it, "jumlah")
// 			if qty == 0 {
// 				qty = mapFloat(it, "qty")
// 			}
// 			harga := mapFloat(it, "harga")
// 			total := mapFloat(it, "total")
// 			buf.WriteString(nm + "\n")
// 			buf.WriteString(padLR(fmt.Sprintf(" %.0f x %s", qty, formatIDRInt(harga)), formatIDRInt(total), width))
// 		}
// 	}

// 	buf.WriteString(sep)
// 	buf.WriteString(padLR("Subtotal", formatIDRInt(mapFloat(req.Receipt, "subtotal")), width))
// 	if disc := mapFloat(req.Receipt, "total_discount"); disc > 0 {
// 		buf.WriteString(padLR("Diskon", "-"+formatIDRInt(disc), width))
// 	}
// 	buf.Write([]byte{0x1b, 0x45, 0x01})
// 	buf.WriteString(padLR("GRAND TOTAL", formatIDRInt(mapFloat(req.Receipt, "grand_total")), width))
// 	buf.Write([]byte{0x1b, 0x45, 0x00})
// 	buf.WriteString(padLR("Bayar", formatIDRInt(mapFloat(req.Receipt, "uang_diterima")), width))
// 	buf.WriteString(padLR("Kembali", formatIDRInt(mapFloat(req.Receipt, "kembalian")), width))
// 	buf.WriteString(sep)

// 	buf.Write([]byte{0x1b, 0x61, 0x01}) // CENTER
// 	if rawF, ok := req.Receipt["footer_lines"].([]any); ok && len(rawF) > 0 {
// 		for _, f := range rawF {
// 			if s, ok := f.(string); ok && strings.TrimSpace(s) != "" {
// 				buf.WriteString(s + "\n")
// 			}
// 		}
// 	} else {
// 		buf.WriteString("Terima kasih telah berbelanja!\n")
// 	}
// 	buf.WriteString(strings.Repeat("\n", feed))
// 	if autoCut {
// 		buf.Write([]byte{0x1d, 0x56, 0x41, 0x03})
// 	}
// 	if req.OpenDrawer {
// 		buf.Write([]byte{0x1b, 0x70, 0x00, 0x19, 0xfa})
// 	}
// 	return buf.Bytes()
// }

// func sendRawWinSpool(ctx context.Context, printerName string, rawBytes []byte, docName string) error {
// 	if runtime.GOOS != "windows" {
// 		return fmt.Errorf("direct Windows Spooler hanya didukung pada OS Windows")
// 	}
// 	tmpDir := os.TempDir()
// 	stamp := time.Now().UnixNano()
// 	tmpBin := filepath.Join(tmpDir, fmt.Sprintf("syspro-go-raw-%d.bin", stamp))
// 	tmpPs := filepath.Join(tmpDir, fmt.Sprintf("syspro-go-raw-%d.ps1", stamp))
// 	if err := os.WriteFile(tmpBin, rawBytes, 0o600); err != nil {
// 		return err
// 	}
// 	defer os.Remove(tmpBin)
// 	defer os.Remove(tmpPs)

// 	safePrn := strings.ReplaceAll(printerName, "'", "''")
// 	safeDoc := strings.ReplaceAll(docName, "'", "''")
// 	safeBin := strings.ReplaceAll(tmpBin, "'", "''")

// 	psScript := fmt.Sprintf(`
// $code = @"
// using System;
// using System.IO;
// using System.Runtime.InteropServices;
// public class SysproGoRawPrinter {
//     [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
//     public class DOCINFOA {
//         [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
//         [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
//         [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
//     }
//     [DllImport("winspool.Drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
//     public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);
//     [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
//     public static extern bool ClosePrinter(IntPtr hPrinter);
//     [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
//     public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
//     [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
//     public static extern bool EndDocPrinter(IntPtr hPrinter);
//     [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
//     public static extern bool StartPagePrinter(IntPtr hPrinter);
//     [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
//     public static extern bool EndPagePrinter(IntPtr hPrinter);
//     [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
//     public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

//     public static bool SendFile(string printerName, string filePath, string docName, out string err) {
//         err = "";
//         byte[] bytes = File.ReadAllBytes(filePath);
//         IntPtr hPrinter;
//         if (!OpenPrinter(printerName.Normalize(), out hPrinter, IntPtr.Zero)) {
//             err = "OpenPrinter gagal (error " + Marshal.GetLastWin32Error() + ") untuk: " + printerName;
//             return false;
//         }
//         try {
//             DOCINFOA di = new DOCINFOA();
//             di.pDocName = docName;
//             di.pDataType = "RAW";
//             if (!StartDocPrinter(hPrinter, 1, di)) { err = "StartDocPrinter gagal"; return false; }
//             try {
//                 if (!StartPagePrinter(hPrinter)) { err = "StartPagePrinter gagal"; return false; }
//                 IntPtr ptr = Marshal.AllocCoTaskMem(bytes.Length);
//                 try {
//                     Marshal.Copy(bytes, 0, ptr, bytes.Length);
//                     Int32 written = 0;
//                     if (!WritePrinter(hPrinter, ptr, bytes.Length, out written)) { err = "WritePrinter gagal"; return false; }
//                 } finally {
//                     Marshal.FreeCoTaskMem(ptr);
//                     EndPagePrinter(hPrinter);
//                 }
//             } finally { EndDocPrinter(hPrinter); }
//         } finally { ClosePrinter(hPrinter); }
//         return true;
//     }
// }
// "@
// Add-Type -TypeDefinition $code -Language CSharp
// $errMsg = ""
// if (-not [SysproGoRawPrinter]::SendFile('%s', '%s', '%s', [ref]$errMsg)) {
//     Write-Error $errMsg
//     exit 1
// }
// `, safePrn, safeBin, safeDoc)

// 	if err := os.WriteFile(tmpPs, []byte(psScript), 0o600); err != nil {
// 		return err
// 	}
// 	cmd := exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", tmpPs)
// 	out, err := cmd.CombinedOutput()
// 	if err != nil {
// 		return fmt.Errorf("%s", strings.TrimSpace(string(out)))
// 	}
// 	return nil
// }

// func sendGraphicWinSpool(ctx context.Context, req directPrintReceiptReq) error {
// 	if runtime.GOOS != "windows" {
// 		return fmt.Errorf("direct Windows Graphic print hanya didukung pada OS Windows")
// 	}
// 	logoPath := strings.TrimSpace(req.LogoURL)
// 	if strings.HasPrefix(logoPath, "/uploads/") {
// 		if abs, err := filepath.Abs(strings.TrimPrefix(logoPath, "/")); err == nil {
// 			logoPath = abs
// 		}
// 	}
// 	payload := map[string]any{
// 		"printer_name": req.PrinterName,
// 		"paper_size":   req.PaperSize,
// 		"logo_url":     logoPath,
// 		"receipt":      req.Receipt,
// 	}
// 	jsonBytes, _ := json.Marshal(payload)

// 	tmpDir := os.TempDir()
// 	stamp := time.Now().UnixNano()
// 	tmpJson := filepath.Join(tmpDir, fmt.Sprintf("syspro-go-gfx-%d.json", stamp))
// 	tmpPs := filepath.Join(tmpDir, fmt.Sprintf("syspro-go-gfx-%d.ps1", stamp))
// 	if err := os.WriteFile(tmpJson, jsonBytes, 0o600); err != nil {
// 		return err
// 	}
// 	defer os.Remove(tmpJson)
// 	defer os.Remove(tmpPs)

// 	safeJson := strings.ReplaceAll(tmpJson, "'", "''")
// 	psScript := fmt.Sprintf(`
// Add-Type -AssemblyName System.Drawing
// $data = Get-Content -Raw -Path '%s' | ConvertFrom-Json
// $printerName = [string]$data.printer_name
// $is58 = ([string]$data.paper_size) -eq '58mm'
// $pageW = if ($is58) { 190 } else { 275 }
// $chars = if ($is58) { 30 } else { 42 }

// $logoImg = $null
// if (-not [string]::IsNullOrWhiteSpace($data.logo_url)) {
//     try {
//         if ($data.logo_url.StartsWith('data:image/')) {
//             $b64 = $data.logo_url.Substring($data.logo_url.IndexOf(',') + 1)
//             $imgBytes = [Convert]::FromBase64String($b64)
//             $ms = New-Object System.IO.MemoryStream(,$imgBytes)
//             $logoImg = [System.Drawing.Image]::FromStream($ms)
//         } elseif ($data.logo_url.StartsWith('http://') -or $data.logo_url.StartsWith('https://')) {
//             $wc = New-Object System.Net.WebClient
//             $imgBytes = $wc.DownloadData($data.logo_url)
//             $ms = New-Object System.IO.MemoryStream(,$imgBytes)
//             $logoImg = [System.Drawing.Image]::FromStream($ms)
//         } elseif (Test-Path $data.logo_url) {
//             $logoImg = [System.Drawing.Image]::FromFile($data.logo_url)
//         }
//     } catch {}
// }

// $pd = New-Object System.Drawing.Printing.PrintDocument
// $pd.DocumentName = "SYSPro Receipt"
// $pd.PrinterSettings.PrinterName = $printerName
// $pd.PrintController = New-Object System.Drawing.Printing.StandardPrintController
// $pd.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(4, 4, 4, 4)
// if (-not $pd.PrinterSettings.IsValid) {
//     Write-Error ("Printer Windows tidak valid: " + $printerName)
//     exit 1
// }

// $pd.add_PrintPage({
//     param($sender, $e)
//     $g = $e.Graphics
//     $fHead = New-Object System.Drawing.Font("Consolas", $(if ($is58) { 9 } else { 10 }), [System.Drawing.FontStyle]::Bold)
//     $fBody = New-Object System.Drawing.Font("Consolas", $(if ($is58) { 7.5 } else { 8.5 }), [System.Drawing.FontStyle]::Regular)
//     $fBold = New-Object System.Drawing.Font("Consolas", $(if ($is58) { 8 } else { 9 }), [System.Drawing.FontStyle]::Bold)
//     $sfCenter = New-Object System.Drawing.StringFormat
//     $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center
//     $y = 6

//     if ($logoImg -ne $null) {
//         $maxW = if ($is58) { 100 } else { 140 }
//         $maxH = 52
//         $ratio = [Math]::Min($maxW / [double]$logoImg.Width, $maxH / [double]$logoImg.Height)
//         $w = [int]([Math]::Max(20, $logoImg.Width * $ratio))
//         $h = [int]([Math]::Max(20, $logoImg.Height * $ratio))
//         $x = [int](($pageW - $w) / 2)
//         $g.DrawImage($logoImg, $x, $y, $w, $h)
//         $y += $h + 6
//     }

//     $headers = $data.receipt.header_lines
//     if ($headers -and $headers.Count -gt 0) {
//         $g.DrawString([string]$headers[0], $fHead, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $pageW, 18)), $sfCenter)
//         $y += 16
//         for ($i = 1; $i -lt $headers.Count; $i++) {
//             $g.DrawString([string]$headers[$i], $fBody, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $pageW, 14)), $sfCenter)
//             $y += 13
//         }
//     }

//     $sep = "-" * $chars
//     $g.DrawString($sep, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
//     $g.DrawString(("No   : " + $data.receipt.kode_penjualan), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
//     $g.DrawString(("Kasir: " + $data.receipt.cashier_name), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
//     $g.DrawString($sep, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12

//     foreach ($it in $data.receipt.items) {
//         $nm = if ($it.nama_produk) { [string]$it.nama_produk } else { [string]$it.kode_produk }
//         if ($nm.Length -gt $chars) { $nm = $nm.Substring(0, $chars) }
//         $g.DrawString($nm, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
//         $left = " " + $it.jumlah + " x " + ([string]::Format("{0:N0}", [double]$it.harga))
//         $right = [string]::Format("{0:N0}", [double]$it.total)
//         $pad = [Math]::Max(1, $chars - $left.Length - $right.Length)
//         $g.DrawString(($left + (" " * $pad) + $right), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
//     }

//     $g.DrawString($sep, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
//     $totR = [string]::Format("Rp {0:N0}", [double]$data.receipt.grand_total)
//     $g.DrawString(("TOTAL" + (" " * [Math]::Max(1, $chars - 5 - $totR.Length)) + $totR), $fBold, [System.Drawing.Brushes]::Black, 2, $y); $y += 14
//     $payR = [string]::Format("Rp {0:N0}", [double]$data.receipt.uang_diterima)
//     $g.DrawString(("Bayar" + (" " * [Math]::Max(1, $chars - 5 - $payR.Length)) + $payR), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
//     $chgR = [string]::Format("Rp {0:N0}", [double]$data.receipt.kembalian)
//     $g.DrawString(("Kembali" + (" " * [Math]::Max(1, $chars - 7 - $chgR.Length)) + $chgR), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 14

//     $g.DrawString($sep, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
//     foreach ($fl in $data.receipt.footer_lines) {
//         $g.DrawString([string]$fl, $fBody, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $pageW, 16)), $sfCenter)
//         $y += 13
//     }
//     $e.HasMorePages = $false
// })
// $pd.Print()
// if ($logoImg -ne $null) { $logoImg.Dispose() }
// `, safeJson)

// 	if err := os.WriteFile(tmpPs, []byte(psScript), 0o600); err != nil {
// 		return err
// 	}
// 	cmd := exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", tmpPs)
// 	out, err := cmd.CombinedOutput()
// 	if err != nil {
// 		return fmt.Errorf("%s", strings.TrimSpace(string(out)))
// 	}
// 	return nil
// }

// // DirectPrintReceipt handles POST /api/v1/backoffice/hardware-settings/direct-print.
// func (h *BackofficeHandler) DirectPrintReceipt(c *gin.Context) {
// 	var req directPrintReceiptReq
// 	if err := c.ShouldBindJSON(&req); err != nil {
// 		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
// 		return
// 	}
// 	prn := strings.TrimSpace(req.PrinterName)
// 	if prn == "" {
// 		respondError(c, http.StatusBadRequest, "PRINTER_REQUIRED", "Nama driver printer Windows wajib dipilih terlebih dahulu")
// 		return
// 	}
// 	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
// 	defer cancel()

// 	mode := "winspool_raw"
// 	if req.PrintMode == 2 || req.PrintMode == 3 {
// 		mode = "winspool_graphic"
// 		if err := sendGraphicWinSpool(ctx, req); err != nil {
// 			respondError(c, http.StatusBadGateway, "DIRECT_PRINT_FAILED", err.Error())
// 			return
// 		}
// 		if req.OpenDrawer {
// 			_ = sendRawWinSpool(ctx, prn, []byte{0x1b, 0x70, 0x00, 0x19, 0xfa}, "SYSPro Drawer")
// 		}
// 	} else {
// 		raw := buildEscPosReceiptBytes(req)
// 		if err := sendRawWinSpool(ctx, prn, raw, "SYSPro Receipt"); err != nil {
// 			respondError(c, http.StatusBadGateway, "DIRECT_PRINT_FAILED", err.Error())
// 			return
// 		}
// 	}
// 	respondOK(c, gin.H{"printer_name": prn, "mode": mode})
// }

// // DirectPrintRaw handles POST /api/v1/backoffice/hardware-settings/direct-raw (TSPL labels / Cash Drawer).
// func (h *BackofficeHandler) DirectPrintRaw(c *gin.Context) {
// 	var req struct {
// 		PrinterName string `json:"printer_name"`
// 		RawText     string `json:"raw_text"`
// 		Action      string `json:"action"` // "drawer" | "raw"
// 	}
// 	if err := c.ShouldBindJSON(&req); err != nil {
// 		respondError(c, http.StatusBadRequest, "INVALID_PAYLOAD", err.Error())
// 		return
// 	}
// 	prn := strings.TrimSpace(req.PrinterName)
// 	if prn == "" {
// 		respondError(c, http.StatusBadRequest, "PRINTER_REQUIRED", "Nama driver printer Windows wajib dipilih")
// 		return
// 	}
// 	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
// 	defer cancel()

// 	var data []byte
// 	docName := "SYSPro Raw Job"
// 	if req.Action == "drawer" {
// 		data = []byte{0x1b, 0x70, 0x00, 0x19, 0xfa}
// 		docName = "SYSPro Cash Drawer"
// 	} else {
// 		data = []byte(req.RawText)
// 		docName = "SYSPro Label TSPL"
// 	}
// 	if err := sendRawWinSpool(ctx, prn, data, docName); err != nil {
// 		respondError(c, http.StatusBadGateway, "DIRECT_PRINT_FAILED", err.Error())
// 		return
// 	}
// 	respondOK(c, gin.H{"printer_name": prn, "mode": "winspool_raw"})
// }
