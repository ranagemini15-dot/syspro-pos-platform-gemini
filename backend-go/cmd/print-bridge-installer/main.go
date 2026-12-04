//go:build windows

package main

import (
"context"
_ "embed"
"encoding/json"
"fmt"
"net/http"
"os"
"os/exec"
"path/filepath"
"strings"
"syscall"
"time"
"unsafe"
)

//go:embed print-bridge.exe
var embeddedBridgeExe []byte

const (
installDir = `C:\SYSPro-PrintBridge`
exeName    = "print-bridge.exe"
healthURL  = "http://127.0.0.1:9100/health"

flagCreateNoWindow        = 0x08000000
flagCreateNewProcessGroup = 0x00000200
)

// Skrip PowerShell khusus clean-uninstall:
// Dipanggil otomatis sebelum install/update, dan disimpan ke C:\SYSPro-PrintBridge\uninstall-print-bridge.ps1
const cleanUninstallPS = `
$ErrorActionPreference = "SilentlyContinue"
$foundExisting = $false

# 1. Deteksi apakah ada instalasi/proses lama yang berjalan atau tertinggal
if (Test-Path "C:\SYSPro-PrintBridge") { $foundExisting = $true }
if (Get-Process -Name "print-bridge" -ErrorAction SilentlyContinue) { $foundExisting = $true }
$portConns = Get-NetTCPConnection -LocalPort 9100 -State Listen -ErrorAction SilentlyContinue
if ($portConns) { $foundExisting = $true }

# 2. Hentikan semua proses print-bridge & proses apa pun yang menahan port 9100 (termasuk node.exe lama)
Stop-Process -Name "print-bridge" -Force -ErrorAction SilentlyContinue
if ($portConns) {
    $portConns | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object {
        if ($_ -and $_ -ne $PID) {
            Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue
        }
    }
}

# 3. Hentikan & hapus dari PM2 lokal jika sebelumnya pernah dipasang via PM2
if (Get-Command pm2 -ErrorAction SilentlyContinue) {
    $pm2List = pm2 list 2>$null | Out-String
    if ($pm2List -match "print-bridge") {
        $foundExisting = $true
        pm2 stop print-bridge 2>$null | Out-Null
        pm2 delete print-bridge 2>$null | Out-Null
        pm2 save 2>$null | Out-Null
    }
}

# 4. Bersihkan entri Auto-Startup di Registry (HKCU & HKLM jika punya akses)
foreach ($regPath in @(
    "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run",
    "HKLM:\Software\Microsoft\Windows\CurrentVersion\Run"
)) {
    if (Test-Path $regPath) {
        $props = (Get-ItemProperty -Path $regPath).PSObject.Properties |
            Where-Object { $_.Name -match 'PrintBridge|print-bridge' -or "$($_.Value)" -match 'print-bridge\.exe' }
        foreach ($p in $props) {
            $foundExisting = $true
            Remove-ItemProperty -Path $regPath -Name $p.Name -Force -ErrorAction SilentlyContinue
        }
    }
}

# 5. Bersihkan shortcut lama di folder Startup Windows (User & All Users)
foreach ($dir in @(
    "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup",
    "$env:ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp"
)) {
    $links = Get-ChildItem -Path $dir -Filter "*PrintBridge*" -ErrorAction SilentlyContinue
    if ($links) {
        $foundExisting = $true
        $links | Remove-Item -Force -ErrorAction SilentlyContinue
    }
}

# 6. Hapus Windows Service & Scheduled Task lama (jika ada)
Get-Service -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'print-?bridge' -or $_.DisplayName -match 'Print\s*Bridge' } |
    ForEach-Object {
        $foundExisting = $true
        Stop-Service -Name $_.Name -Force -ErrorAction SilentlyContinue
        sc.exe delete $_.Name 2>$null | Out-Null
    }

Get-ScheduledTask -ErrorAction SilentlyContinue |
    Where-Object { $_.TaskName -match 'print-?bridge' } |
    ForEach-Object {
        $foundExisting = $true
        Unregister-ScheduledTask -TaskName $_.TaskName -Confirm:$false -ErrorAction SilentlyContinue
    }

# 7. Tunggu port 9100 & file lock lepas, lalu hapus bersih folder C:\SYSPro-PrintBridge
for ($i = 0; $i -lt 8; $i++) {
    $stillListening = Get-NetTCPConnection -LocalPort 9100 -State Listen -ErrorAction SilentlyContinue
    if (-not $stillListening -and -not (Get-Process -Name "print-bridge" -ErrorAction SilentlyContinue)) {
        break
    }
    Stop-Process -Name "print-bridge" -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 350
}

if (Test-Path "C:\SYSPro-PrintBridge") {
    for ($r = 0; $r -lt 6; $r++) {
        Remove-Item -Path "C:\SYSPro-PrintBridge" -Recurse -Force -ErrorAction SilentlyContinue
        if (-not (Test-Path "C:\SYSPro-PrintBridge")) { break }
        Start-Sleep -Milliseconds 400
    }
}

if (Test-Path "C:\SYSPro-PrintBridge\print-bridge.exe") {
    Write-Output "ERR_LOCKED"
    exit 2
}

if ($foundExisting) {
    Write-Output "CLEANED_OLD=1"
} else {
    Write-Output "CLEANED_OLD=0"
}
`

// Daftarkan auto-startup tunggal yang bersih di Registry HKCU\...\Run
const registerStartupPS = `
$ErrorActionPreference = "Stop"
$regPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
if (-not (Test-Path $regPath)) {
    New-Item -Path $regPath -Force | Out-Null
}
Set-ItemProperty -Path $regPath -Name "SYSProPrintBridge" -Value '"C:\SYSPro-PrintBridge\print-bridge.exe"'
`

type healthResp struct {
Status  string `json:"status"`
Service string `json:"service"`
Version string `json:"version"`
}

func showMessageBox(title, text string, flags uintptr) {
user32 := syscall.NewLazyDLL("user32.dll")
proc := user32.NewProc("MessageBoxW")
tPtr, _ := syscall.UTF16PtrFromString(title)
mPtr, _ := syscall.UTF16PtrFromString(text)
_, _, _ = proc.Call(
0,
uintptr(unsafe.Pointer(mPtr)),
uintptr(unsafe.Pointer(tPtr)),
flags,
)
}

func runHiddenPowerShell(ctx context.Context, scriptContent string) (string, error) {
tmpFile := filepath.Join(os.TempDir(), fmt.Sprintf("syspro-pb-setup-%d.ps1", time.Now().UnixNano()))
if err := os.WriteFile(tmpFile, []byte(scriptContent), 0o600); err != nil {
return "", err
}
defer os.Remove(tmpFile)

cmd := exec.CommandContext(
ctx,
"powershell",
"-NoProfile",
"-NonInteractive",
"-ExecutionPolicy", "Bypass",
"-File", tmpFile,
)
cmd.SysProcAttr = &syscall.SysProcAttr{
HideWindow:    true,
CreationFlags: flagCreateNoWindow,
}
out, err := cmd.CombinedOutput()
return strings.TrimSpace(string(out)), err
}

func verifyHealth(timeout time.Duration) (*healthResp, error) {
client := &http.Client{Timeout: 1200 * time.Millisecond}
deadline := time.Now().Add(timeout)
var lastErr error

for time.Now().Before(deadline) {
resp, err := client.Get(healthURL)
if err == nil {
var hr healthResp
decErr := json.NewDecoder(resp.Body).Decode(&hr)
resp.Body.Close()
if resp.StatusCode == http.StatusOK && decErr == nil && hr.Service == "syspro-print-bridge" {
return &hr, nil
}
lastErr = fmt.Errorf("HTTP %d / service=%q", resp.StatusCode, hr.Service)
} else {
lastErr = err
}
time.Sleep(350 * time.Millisecond)
}
return nil, lastErr
}

func fail(msg string) {
// 0x10 = MB_ICONERROR
showMessageBox("SYSPro Print Bridge Installer - Gagal", msg, 0x10)
os.Exit(1)
}

func main() {
if len(embeddedBridgeExe) == 0 {
fail("File binary print-bridge.exe tidak ditemukan di dalam installer.")
}

// 1. Cek, hentikan, uninstall, dan bersihkan versi lama terlebih dahulu
ctxClean, cancelClean := context.WithTimeout(context.Background(), 25*time.Second)
cleanOut, cleanErr := runHiddenPowerShell(ctxClean, cleanUninstallPS)
cancelClean()
if cleanErr != nil || strings.Contains(cleanOut, "ERR_LOCKED") {
fail(fmt.Sprintf(
"Gagal menghapus versi Print Bridge lama (file/port 9100 masih terkunci).\n\n"+
"Coba jalankan installer ini dengan klik kanan -> Run as administrator.\n\nDetail: %v\n%s",
cleanErr, cleanOut,
))
}
wasUpgrade := strings.Contains(cleanOut, "CLEANED_OLD=1")

// 2. Buat folder bersih & salin binary terbaru + skrip uninstaller mandiri
if err := os.MkdirAll(installDir, 0o755); err != nil {
fail(fmt.Sprintf("Gagal membuat folder %s:\n%v", installDir, err))
}

targetExe := filepath.Join(installDir, exeName)
if err := os.WriteFile(targetExe, embeddedBridgeExe, 0o755); err != nil {
fail(fmt.Sprintf("Gagal menulis %s:\n%v", targetExe, err))
}

// Simpan skrip uninstaller terpisah agar admin/user bisa uninstall manual kapan saja
uninstallFile := filepath.Join(installDir, "uninstall-print-bridge.ps1")
_ = os.WriteFile(uninstallFile, []byte(strings.TrimSpace(cleanUninstallPS)+"\r\n"), 0o644)

// 3. Daftarkan Auto-Startup tunggal di Windows Registry
ctxReg, cancelReg := context.WithTimeout(context.Background(), 10*time.Second)
if out, err := runHiddenPowerShell(ctxReg, registerStartupPS); err != nil {
cancelReg()
fail(fmt.Sprintf("Gagal mendaftarkan Startup Windows:\n%v\n%s", err, out))
}
cancelReg()

// 4. Jalankan Print Bridge versi baru secara silent di latar belakang
startCmd := exec.Command(targetExe)
startCmd.Dir = installDir
startCmd.SysProcAttr = &syscall.SysProcAttr{
HideWindow:    true,
CreationFlags: flagCreateNoWindow | flagCreateNewProcessGroup,
}
if err := startCmd.Start(); err != nil {
fail(fmt.Sprintf("Gagal menjalankan %s:\n%v", targetExe, err))
}

// 5. Verifikasi layanan aktif di http://127.0.0.1:9100/health
hr, err := verifyHealth(6 * time.Second)
if err != nil {
fail(fmt.Sprintf(
"File sudah terpasang di %s, tetapi layanan port 9100 belum merespons.\n\n"+
"Pastikan antivirus/Windows Defender tidak memblokir print-bridge.exe.\n\nDetail: %v",
targetExe, err,
))
}

verText := hr.Version
if verText == "" {
verText = "terbaru"
}

modeMsg := "Instalasi baru SYSPro Print Bridge BERHASIL!"
if wasUpgrade {
modeMsg = "Update SYSPro Print Bridge BERHASIL!\n(Versi lama otomatis di-uninstall & dibersihkan terlebih dahulu.)"
}

// 0x40 = MB_ICONINFORMATION
showMessageBox(
"SYSPro Print Bridge Installer",
fmt.Sprintf(
"%s\n\n"+
"Status  : ON (%s)\n"+
"Versi   : %s\n"+
"Lokasi  : %s\n"+
"Startup : Aktif otomatis saat Windows dinyalakan",
modeMsg, healthURL, verText, targetExe,
),
0x40,
)
}