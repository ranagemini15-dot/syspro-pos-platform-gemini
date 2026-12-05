package main

import (
"bytes"
"context"
"encoding/json"
"fmt"
"math"
"net/http"
"os/exec"
"runtime"
"strconv"
"strings"
"time"
)

func zrCORS(w http.ResponseWriter, r *http.Request) bool {
w.Header().Set("Access-Control-Allow-Origin", "*")
w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
if r.Method == http.MethodOptions {
w.WriteHeader(http.StatusNoContent)
return true
}
return false
}

func zrWriteJSON(w http.ResponseWriter, status int, payload any) {
w.Header().Set("Content-Type", "application/json; charset=utf-8")
w.WriteHeader(status)
_ = json.NewEncoder(w).Encode(payload)
}

func zrPickStr(m map[string]any, keys ...string) string {
for _, k := range keys {
if v, ok := m[k]; ok && v != nil {
switch t := v.(type) {
case string:
if s := strings.TrimSpace(t); s != "" {
return s
}
case float64:
return strconv.FormatInt(int64(t), 10)
}
}
}
return ""
}

func zrPickFloat(m map[string]any, keys ...string) (float64, bool) {
for _, k := range keys {
if v, ok := m[k]; ok && v != nil {
switch t := v.(type) {
case float64:
return t, true
case int64:
return float64(t), true
case int:
return float64(t), true
case string:
if f, err := strconv.ParseFloat(strings.TrimSpace(t), 64); err == nil {
return f, true
}
}
}
}
return 0, false
}

func zrPickBool(m map[string]any, def bool, keys ...string) bool {
for _, k := range keys {
if v, ok := m[k]; ok && v != nil {
switch t := v.(type) {
case bool:
return t
case string:
low := strings.ToLower(strings.TrimSpace(t))
if low == "true" || low == "1" {
return true
}
if low == "false" || low == "0" {
return false
}
}
}
}
return def
}

func zrSanitizeASCII(s string) string {
r := strings.NewReplacer("•", "-", "·", "-", "—", "-", "–", "-", "→", "->")
s = r.Replace(s)
var b strings.Builder
for _, ch := range s {
if ch >= 0x20 && ch <= 0x7e {
b.WriteRune(ch)
}
}
return b.String()
}

func zrFormatIntDots(n int64) string {
neg := n < 0
if neg {
n = -n
}
raw := strconv.FormatInt(n, 10)
var out []byte
rem := len(raw) % 3
if rem > 0 {
out = append(out, raw[:rem]...)
}
for i := rem; i < len(raw); i += 3 {
if len(out) > 0 {
out = append(out, '.')
}
out = append(out, raw[i:i+3]...)
}
if neg {
return "-" + string(out)
}
return string(out)
}

func zrFmtRp(v float64) string {
n := int64(math.Round(v))
if n < 0 {
return "-Rp " + zrFormatIntDots(-n)
}
return "Rp " + zrFormatIntDots(n)
}

func zrFmtSignedRp(v float64) string {
n := int64(math.Round(v))
if n > 0 {
return "+Rp " + zrFormatIntDots(n)
}
if n < 0 {
return "-Rp " + zrFormatIntDots(-n)
}
return "Rp 0"
}

func zrPadLR(left, right string, width int) string {
r := strings.TrimSpace(right)
maxLeft := width - len(r) - 1
if maxLeft < 1 {
maxLeft = 1
}
l := left
if len(l) > maxLeft {
l = l[:maxLeft]
}
spaces := width - len(l) - len(r)
if spaces < 1 {
spaces = 1
}
return l + strings.Repeat(" ", spaces) + r
}

func zrWrapText(raw string, width int) []string {
words := strings.Fields(zrSanitizeASCII(raw))
if len(words) == 0 {
return nil
}
var out []string
line := ""
for _, w := range words {
if line == "" {
for len(w) > width {
out = append(out, w[:width])
w = w[width:]
}
line = w
continue
}
if len(line)+1+len(w) <= width {
line += " " + w
} else {
out = append(out, line)
for len(w) > width {
out = append(out, w[:width])
w = w[width:]
}
line = w
}
}
if line != "" {
out = append(out, line)
}
return out
}

func zrPayMethodLabel(m string) string {
switch strings.ToLower(strings.TrimSpace(m)) {
case "cash":
return "Tunai"
case "qris":
return "QRIS"
case "debit_card":
return "Debit"
case "credit_card":
return "Kredit"
case "transfer":
return "Transfer"
case "deduksi":
return "Deduksi"
case "ewallet":
return "E-Wallet"
default:
if strings.TrimSpace(m) == "" {
return "LAINNYA"
}
return strings.ToUpper(strings.TrimSpace(m))
}
}

func zrFormatTime(raw string) string {
raw = strings.TrimSpace(raw)
if raw == "" {
return time.Now().Format("02/01/2006 15:04:05")
}
if t, err := time.Parse(time.RFC3339, raw); err == nil {
return t.Local().Format("02/01/2006 15:04:05")
}
return raw
}

func buildClosingZReportEscPos(body map[string]any) []byte {
paperSize := strings.ToLower(zrPickStr(body, "paper_size", "paperSize"))
width := 32
if strings.Contains(paperSize, "80") {
width = 48
}
feedF, _ := zrPickFloat(body, "raw_print_line_count", "rawPrintLineCount")
feed := int(feedF)
if feed < 3 {
feed = 3
}
autoCut := zrPickBool(body, true, "is_auto_cut", "isAutoCut")

var buf bytes.Buffer
buf.Write([]byte{0x1b, 0x40}) // ESC @

writeLine := func(text, align string, bold bool) {
switch strings.ToLower(strings.TrimSpace(align)) {
case "center":
buf.Write([]byte{0x1b, 0x61, 0x01})
case "right":
buf.Write([]byte{0x1b, 0x61, 0x02})
default:
buf.Write([]byte{0x1b, 0x61, 0x00})
}
if bold {
buf.Write([]byte{0x1b, 0x45, 0x01})
} else {
buf.Write([]byte{0x1b, 0x45, 0x00})
}
buf.WriteString(zrSanitizeASCII(text))
buf.WriteByte('\n')
}

// 1. Prioritas utama: rendered_lines 1:1 dari closingReceiptLayout.ts
if rawLines, ok := body["rendered_lines"].([]any); ok && len(rawLines) > 0 {
for _, item := range rawLines {
lm, ok := item.(map[string]any)
if !ok {
continue
}
txt, _ := lm["text"].(string)
align, _ := lm["align"].(string)
bold, _ := lm["bold"].(bool)
writeLine(txt, align, bold)
}
} else {
// 2. Fallback native Go dari objek closing_receipt / closing / receipt / body
c := body
for _, k := range []string{"closing_receipt", "closing", "receipt"} {
if sub, ok := body[k].(map[string]any); ok && len(sub) > 0 {
c = sub
break
}
}

sep := strings.Repeat("-", width)
cabang := zrPickStr(c, "kode_cabang")
if cabang == "" {
cabang = "-"
}
idSesi := zrPickStr(c, "id_sesi")
blindTag := ""
if zrPickBool(c, false, "blind_closing_used") {
blindTag = " (BLIND)"
}

writeLine("Z-REPORT CLOSING SHIFT", "center", true)
writeLine(fmt.Sprintf("%s - Sesi #%s%s", cabang, idSesi, blindTag), "center", false)
writeLine(zrFormatTime(zrPickStr(c, "waktu_tutup")), "center", false)
writeLine(sep, "left", false)

kasir := zrPickStr(c, "cashier_user_name", "cashier_user_id")
if kasir == "" {
kasir = "-"
}
writeLine("Kasir : "+kasir, "left", false)
if wb := zrPickStr(c, "waktu_buka"); wb != "" {
writeLine("Buka  : "+zrFormatTime(wb), "left", false)
}
writeLine(sep, "left", false)

modalAwal, _ := zrPickFloat(c, "modal_awal")
cashSales, hasCashSales := zrPickFloat(c, "cash_sales_total")
if !hasCashSales {
cashSales, _ = zrPickFloat(c, "total_penjualan_sistem")
}
nonCash, _ := zrPickFloat(c, "non_cash_total")
cashIn, _ := zrPickFloat(c, "cash_in_total")
cashOut, _ := zrPickFloat(c, "cash_out_total")

writeLine(zrPadLR("Modal Awal", zrFmtRp(modalAwal), width), "left", false)
writeLine(zrPadLR("Penjualan Tunai", zrFmtRp(cashSales), width), "left", false)
if nonCash > 0 {
writeLine(zrPadLR("Penjualan Non-Tunai", zrFmtRp(nonCash), width), "left", false)
}
if cashIn > 0 {
writeLine(zrPadLR("Kas Masuk Shift", "+"+zrFmtRp(cashIn), width), "left", false)
}
if cashOut > 0 {
writeLine(zrPadLR("Kas Keluar/Drop", "-"+zrFmtRp(cashOut), width), "left", false)
}

if pbs, ok := c["payment_breakdown"].([]any); ok && len(pbs) > 0 {
writeLine(sep, "left", false)
writeLine("RINCIAN METODE BAYAR", "left", true)
for _, rawPB := range pbs {
pb, ok := rawPB.(map[string]any)
if !ok {
continue
}
mName := zrPayMethodLabel(zrPickStr(pb, "payment_method"))
cnt, _ := zrPickFloat(pb, "tx_count")
amt, _ := zrPickFloat(pb, "total_amount")
writeLine(zrPadLR(fmt.Sprintf("%s (%.0f)", mName, cnt), zrFmtRp(amt), width), "left", false)
}
}

expectedCash, _ := zrPickFloat(c, "expected_cash")
physicalCash, _ := zrPickFloat(c, "total_uang_fisik")
selisih, _ := zrPickFloat(c, "selisih")
vStatus := zrPickStr(c, "variance_status")
if vStatus == "" {
vStatus = "BALANCED"
}

writeLine(sep, "left", false)
writeLine(zrPadLR("Kas Seharusnya", zrFmtRp(expectedCash), width), "left", false)
writeLine(zrPadLR("Uang Fisik", zrFmtRp(physicalCash), width), "left", false)
writeLine(zrPadLR(fmt.Sprintf("Selisih (%s)", vStatus), zrFmtSignedRp(selisih), width), "left", true)

retained, _ := zrPickFloat(c, "retained_float")
if retained < 0 {
retained = 0
}
deposit, hasDeposit := zrPickFloat(c, "cash_to_deposit")
if !hasDeposit {
deposit = math.Max(0, physicalCash-retained)
}

writeLine(sep, "left", false)
writeLine(zrPadLR("Modal Laci Next", zrFmtRp(retained), width), "left", false)
writeLine(zrPadLR("SETORAN BRANKAS", zrFmtRp(deposit), width), "left", true)

if denoms, ok := c["closing_denominations"].([]any); ok && len(denoms) > 0 {
writeLine(sep, "left", false)
writeLine("PECAHAN UANG FISIK", "left", true)
for _, rawD := range denoms {
dm, ok := rawD.(map[string]any)
if !ok {
continue
}
dVal, _ := zrPickFloat(dm, "denom")
qty, _ := zrPickFloat(dm, "qty")
sub, _ := zrPickFloat(dm, "subtotal")
if qty <= 0 {
continue
}
writeLine(zrPadLR(fmt.Sprintf("%s x%.0f", zrFmtRp(dVal), qty), zrFmtRp(sub), width), "left", false)
}
}

reason := zrPickStr(c, "variance_reason")
verifier := zrPickStr(c, "verified_by")
if reason != "" || verifier != "" {
writeLine(sep, "left", false)
if reason != "" {
writeLine("Alasan Selisih:", "left", true)
for _, wl := range zrWrapText(reason, width) {
writeLine(wl, "left", false)
}
}
if verifier != "" {
spvLine := "Otorisasi SPV: " + verifier
if len(spvLine) <= width {
writeLine(spvLine, "left", true)
} else {
writeLine("Otorisasi SPV:", "left", true)
for _, wl := range zrWrapText(verifier, width) {
writeLine(wl, "left", false)
}
}
}
}

writeLine(sep, "left", false)
writeLine(zrPadLR("  Kasir", "Supervisor  ", width), "left", false)
writeLine("", "left", false)
writeLine("", "left", false)
writeLine(zrPadLR("(...........)", "(...........)", width), "left", false)
}

buf.Write([]byte{0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00})
buf.WriteString(strings.Repeat("\n", feed))
if autoCut {
buf.Write([]byte{0x1d, 0x56, 0x42, 0x00})
}
return buf.Bytes()
}

func zrSendRawCUPS(ctx context.Context, printerName string, rawBytes []byte, docName string) error {
args := []string{"-o", "raw", "-t", docName}
if strings.TrimSpace(printerName) != "" {
args = append([]string{"-d", strings.TrimSpace(printerName)}, args...)
}
cmd := exec.CommandContext(ctx, "lp", args...)
cmd.Stdin = bytes.NewReader(rawBytes)
out, err := cmd.CombinedOutput()
if err != nil {
return fmt.Errorf("lp raw failed: %v (%s)", err, strings.TrimSpace(string(out)))
}
return nil
}

func handleClosingZReport(w http.ResponseWriter, r *http.Request) {
if zrCORS(w, r) {
return
}
if r.Method != http.MethodPost {
zrWriteJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "POST only"})
return
}
var body map[string]any
if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
zrWriteJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
return
}
prn := zrPickStr(body, "printer_name", "printerName")
data := buildClosingZReportEscPos(body)
ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
defer cancel()

var err error
if runtime.GOOS == "windows" {
if prn == "" {
zrWriteJSON(w, http.StatusBadRequest, map[string]any{"error": "Nama printer wajib diisi"})
return
}
err = zrSendRawPlatform(ctx, prn, data, "SYSPro Z-Report Closing Shift")
} else {
err = zrSendRawCUPS(ctx, prn, data, "SYSPro Z-Report Closing Shift")
}
if err != nil {
zrWriteJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
return
}
zrWriteJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "printer_name": prn})
}
func zrSendRawPlatform(ctx context.Context, printerName string, rawBytes []byte, docName string) error {
	return sendRawWinSpool(ctx, printerName, rawBytes, docName)
}
