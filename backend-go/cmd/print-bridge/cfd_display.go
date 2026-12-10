package main

import (
"encoding/json"
"fmt"
"net/http"
"net/url"
"os"
"os/exec"
"path/filepath"
"strings"
"sync"
"syscall"
"time"
"unsafe"
)

var (
cfdUser32DLL            = syscall.NewLazyDLL("user32.dll")
procEnumDisplayMonitors = cfdUser32DLL.NewProc("EnumDisplayMonitors")
procGetMonitorInfoW     = cfdUser32DLL.NewProc("GetMonitorInfoW")
)

const cfdMonitorInfoFlagPrimary = 0x00000001

type cfdWinRect struct {
Left   int32
Top    int32
Right  int32
Bottom int32
}

type cfdWinMonitorInfo struct {
CbSize    uint32
RcMonitor cfdWinRect
RcWork    cfdWinRect
DwFlags   uint32
}

type cfdDisplayInfo struct {
Index     int  `json:"index"`
Left      int  `json:"left"`
Top       int  `json:"top"`
Width     int  `json:"width"`
Height    int  `json:"height"`
WorkLeft  int  `json:"work_left"`
WorkTop   int  `json:"work_top"`
WorkW     int  `json:"work_width"`
WorkH     int  `json:"work_height"`
IsPrimary bool `json:"is_primary"`
}

type cfdOpenRequest struct {
URL                string `json:"url"`
Fullscreen         *bool  `json:"fullscreen,omitempty"`
FullscreenOnSingle bool   `json:"fullscreen_on_single,omitempty"`
ForceReopen        bool   `json:"force_reopen,omitempty"`
Browser            string `json:"browser,omitempty"`
}

var (
cfdMu      sync.Mutex
cfdProcess *os.Process
cfdLastURL string
)

func cfdWriteJSON(w http.ResponseWriter, status int, payload any) {
w.Header().Set("Content-Type", "application/json")
w.WriteHeader(status)
_ = json.NewEncoder(w).Encode(payload)
}

func cfdWithCORS(next http.HandlerFunc) http.HandlerFunc {
return func(w http.ResponseWriter, r *http.Request) {
origin := r.Header.Get("Origin")
if origin != "" {
w.Header().Set("Access-Control-Allow-Origin", origin)
w.Header().Set("Vary", "Origin")
} else {
w.Header().Set("Access-Control-Allow-Origin", "*")
}
w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
w.Header().Set("Access-Control-Allow-Private-Network", "true")
if r.Method == http.MethodOptions {
w.WriteHeader(http.StatusNoContent)
return
}
next(w, r)
}
}

func enumerateWindowsDisplays() []cfdDisplayInfo {
var displays []cfdDisplayInfo

cb := syscall.NewCallback(func(hMonitor, hdcMonitor, lprcMonitor, dwData uintptr) uintptr {
var mi cfdWinMonitorInfo
mi.CbSize = uint32(unsafe.Sizeof(mi))
ret, _, _ := procGetMonitorInfoW.Call(hMonitor, uintptr(unsafe.Pointer(&mi)))
if ret != 0 {
displays = append(displays, cfdDisplayInfo{
Index:     len(displays) + 1,
Left:      int(mi.RcMonitor.Left),
Top:       int(mi.RcMonitor.Top),
Width:     int(mi.RcMonitor.Right - mi.RcMonitor.Left),
Height:    int(mi.RcMonitor.Bottom - mi.RcMonitor.Top),
WorkLeft:  int(mi.RcWork.Left),
WorkTop:   int(mi.RcWork.Top),
WorkW:     int(mi.RcWork.Right - mi.RcWork.Left),
WorkH:     int(mi.RcWork.Bottom - mi.RcWork.Top),
IsPrimary: (mi.DwFlags & cfdMonitorInfoFlagPrimary) != 0,
})
}
return 1
})

_, _, _ = procEnumDisplayMonitors.Call(0, 0, cb, 0)
return displays
}

func pickSecondaryDisplay(displays []cfdDisplayInfo) *cfdDisplayInfo {
for i := range displays {
if !displays[i].IsPrimary {
d := displays[i]
return &d
}
}
if len(displays) > 1 {
d := displays[1]
return &d
}
return nil
}

func resolveChromiumExecutable(preferred string) (string, string) {
pf86 := os.Getenv("ProgramFiles(x86)")
pf64 := os.Getenv("ProgramFiles")
localApp := os.Getenv("LOCALAPPDATA")

edgePaths := []string{
filepath.Join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
filepath.Join(pf64, "Microsoft", "Edge", "Application", "msedge.exe"),
}
chromePaths := []string{
filepath.Join(pf64, "Google", "Chrome", "Application", "chrome.exe"),
filepath.Join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
filepath.Join(localApp, "Google", "Chrome", "Application", "chrome.exe"),
}

type candidate struct {
name  string
paths []string
bin   string
}

var order []candidate
switch strings.ToLower(strings.TrimSpace(preferred)) {
case "chrome":
order = []candidate{
{name: "chrome", paths: chromePaths, bin: "chrome.exe"},
{name: "edge", paths: edgePaths, bin: "msedge.exe"},
}
default:
order = []candidate{
{name: "edge", paths: edgePaths, bin: "msedge.exe"},
{name: "chrome", paths: chromePaths, bin: "chrome.exe"},
}
}

for _, c := range order {
for _, p := range c.paths {
if p != "" {
if _, err := os.Stat(p); err == nil {
return p, c.name
}
}
}
if found, err := exec.LookPath(c.bin); err == nil {
return found, c.name
}
}
return "", ""
}

func getCFDProfileDir() string {
base := os.Getenv("LOCALAPPDATA")
if strings.TrimSpace(base) == "" {
base = os.TempDir()
}
return filepath.Join(base, "SYSProCFDProfile")
}

func stopTrackedCFDProcessLocked() {
if cfdProcess != nil {
_ = cfdProcess.Kill()
_, _ = cfdProcess.Wait()
cfdProcess = nil
cfdLastURL = ""
}
}

func isSafeCFDURL(raw string) bool {
u, err := url.Parse(strings.TrimSpace(raw))
if err != nil {
return false
}
if u.Scheme != "http" && u.Scheme != "https" {
return false
}
return strings.TrimSpace(u.Host) != ""
}

func registerCFDRoutes(mux *http.ServeMux) {
if mux == nil {
mux = http.DefaultServeMux
}

mux.HandleFunc("/cfd/displays", cfdWithCORS(func(w http.ResponseWriter, r *http.Request) {
displays := enumerateWindowsDisplays()
secondary := pickSecondaryDisplay(displays)
cfdMu.Lock()
active := cfdProcess != nil
lastURL := cfdLastURL
cfdMu.Unlock()

cfdWriteJSON(w, http.StatusOK, map[string]any{
"ok":                 true,
"status":             "ok",
"screen_count":       len(displays),
"has_second_display": secondary != nil,
"secondary":          secondary,
"displays":           displays,
"cfd_active":         active,
"cfd_url":            lastURL,
})
}))

mux.HandleFunc("/cfd/open", cfdWithCORS(func(w http.ResponseWriter, r *http.Request) {
if r.Method != http.MethodPost {
cfdWriteJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "error": "POST only"})
return
}

var req cfdOpenRequest
if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
cfdWriteJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": err.Error()})
return
}
if !isSafeCFDURL(req.URL) {
cfdWriteJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "URL CFD tidak valid (wajib http/https)"})
return
}

browserExe, browserName := resolveChromiumExecutable(req.Browser)
if browserExe == "" {
cfdWriteJSON(w, http.StatusInternalServerError, map[string]any{
"ok":    false,
"error": "Microsoft Edge / Google Chrome tidak ditemukan di PC ini",
})
return
}

displays := enumerateWindowsDisplays()
secondary := pickSecondaryDisplay(displays)
hasSecond := secondary != nil

wantFullscreen := true
if req.Fullscreen != nil {
wantFullscreen = *req.Fullscreen
}

var posX, posY, winW, winH int
appliedFullscreen := false
warningMsg := ""

if hasSecond {
posX = secondary.Left
posY = secondary.Top
winW = secondary.Width
winH = secondary.Height
appliedFullscreen = wantFullscreen
} else {
posX = 80
posY = 60
winW = 1024
winH = 640
appliedFullscreen = wantFullscreen && req.FullscreenOnSingle
warningMsg = "Peringatan: Layar kedua / HDMI tidak terdeteksi. CFD dibuka sebagai jendela terpisah di layar utama."
}

profileDir := getCFDProfileDir()
_ = os.MkdirAll(profileDir, 0o755)
_ = os.Remove(filepath.Join(profileDir, "Default", "Preferences"))

args := []string{
fmt.Sprintf("--user-data-dir=%s", profileDir),
"--new-window",
fmt.Sprintf("--window-position=%d,%d", posX, posY),
fmt.Sprintf("--window-size=%d,%d", winW, winH),
fmt.Sprintf("--app=%s", strings.TrimSpace(req.URL)),
"--no-first-run",
"--no-default-browser-check",
"--disable-session-crashed-bubble",
"--autoplay-policy=no-user-gesture-required",
}
if appliedFullscreen {
args = append(args, "--start-fullscreen")
}

cfdMu.Lock()
stopTrackedCFDProcessLocked()
time.Sleep(150 * time.Millisecond)

cmd := exec.Command(browserExe, args...)
if err := cmd.Start(); err != nil {
cfdMu.Unlock()
cfdWriteJSON(w, http.StatusInternalServerError, map[string]any{
"ok":    false,
"error": fmt.Sprintf("Gagal membuka jendela CFD: %v", err),
})
return
}

cfdProcess = cmd.Process
cfdLastURL = strings.TrimSpace(req.URL)
pid := cmd.Process.Pid

go func(p *os.Process) {
_, _ = p.Wait()
cfdMu.Lock()
if cfdProcess == p {
cfdProcess = nil
cfdLastURL = ""
}
cfdMu.Unlock()
}(cmd.Process)
cfdMu.Unlock()

cfdWriteJSON(w, http.StatusOK, map[string]any{
"ok":                 true,
"status":             "ok",
"launched":           true,
"pid":                pid,
"browser":            browserName,
"has_second_display": hasSecond,
"screen_count":       len(displays),
"fullscreen":         appliedFullscreen,
"bounds": map[string]int{
"left":   posX,
"top":    posY,
"width":  winW,
"height": winH,
},
"warning": warningMsg,
})
}))

mux.HandleFunc("/cfd/close", cfdWithCORS(func(w http.ResponseWriter, r *http.Request) {
if r.Method != http.MethodPost {
cfdWriteJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "error": "POST only"})
return
}
cfdMu.Lock()
wasRunning := cfdProcess != nil
stopTrackedCFDProcessLocked()
cfdMu.Unlock()

cfdWriteJSON(w, http.StatusOK, map[string]any{
"ok":         true,
"status":     "ok",
"closed":     wasRunning,
"was_active": wasRunning,
})
}))
}