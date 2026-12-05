package main

import (
"bytes"
"context"
"encoding/base64"
"encoding/json"
"fmt"
"log"
"net/http"
"os/exec"
"strings"
"time"
)

func getMacPrinters(ctx context.Context) ([]string, error) {
cmd := exec.CommandContext(ctx, "lpstat", "-a")
out, err := cmd.CombinedOutput()
text := string(out)
if err != nil {
lower := strings.ToLower(text)
if strings.Contains(lower, "no destinations") || strings.Contains(lower, "no such file") {
return []string{}, nil
}
return nil, fmt.Errorf("lpstat gagal: %s", strings.TrimSpace(text))
}
var list []string
seen := make(map[string]struct{})
for _, line := range strings.Split(text, "\n") {
fields := strings.Fields(strings.TrimSpace(line))
if len(fields) == 0 || strings.HasPrefix(fields[0], "lpstat:") {
continue
}
if _, ok := seen[fields[0]]; !ok {
seen[fields[0]] = struct{}{}
list = append(list, fields[0])
}
}
return list, nil
}

func sendRawCUPS(ctx context.Context, printerName string, rawBytes []byte, docName string) error {
if len(rawBytes) == 0 {
return nil
}
cmd := exec.CommandContext(ctx, "lp", "-d", printerName, "-t", docName, "-o", "raw")
cmd.Stdin = bytes.NewReader(rawBytes)
out, err := cmd.CombinedOutput()
if err != nil {
return fmt.Errorf("CUPS lp gagal untuk '%s': %s", printerName, strings.TrimSpace(string(out)))
}
return nil
}

func writeJSON(w http.ResponseWriter, code int, data any) {
w.Header().Set("Content-Type", "application/json")
w.WriteHeader(code)
_ = json.NewEncoder(w).Encode(data)
}

func main() {
mux := http.NewServeMux()
mux.HandleFunc("/health", corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
writeJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "service": "syspro-print-bridge", "os": "darwin"})
}))
mux.HandleFunc("/printers", corsMiddleware(func(w http.ResponseWriter, r *http.Request) {
ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
defer cancel()
printers, err := getMacPrinters(ctx)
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
writeJSON(w, http.StatusBadRequest, map[string]any{"error": "Nama printer CUPS macOS wajib diisi"})
return
}
ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
defer cancel()
raw := buildEscPosReceiptBytes(req)
if err := sendRawCUPS(ctx, req.PrinterName, raw, "SYSPro Receipt"); err != nil {
writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
return
}
writeJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "printer_name": req.PrinterName})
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
if err := sendRawCUPS(ctx, prn, data, docName); err != nil {
writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
return
}
writeJSON(w, http.StatusOK, map[string]any{"ok": true, "status": "ok", "printer_name": prn})
})
mux.HandleFunc("/print/label", handleRaw)
mux.HandleFunc("/print/raw", handleRaw)
mux.HandleFunc("/drawer/open", handleRaw)
mux.HandleFunc("/api/v1/backoffice/hardware-settings/direct-raw", handleRaw)

if err := http.ListenAndServe("127.0.0.1:9100", mux); err != nil {
log.Fatalf("Gagal menjalankan Print Bridge macOS: %v", err)
}
}