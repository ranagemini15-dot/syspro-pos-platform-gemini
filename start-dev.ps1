param(
    [switch]$NoPrintBridge
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function Stop-PortListener([int]$Port) {
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
        $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($procId in $pids) {
            if ($procId -gt 0) {
                Write-Host "Menghentikan proses lama di port $Port (PID $procId)..." -ForegroundColor Yellow
                Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
            }
        }
        Start-Sleep -Milliseconds 400
    }
}

Write-Host "Menyiapkan & menjalankan SYSPro POS Platform..." -ForegroundColor Cyan

# Bersihkan proses lama agar kode terbaru langsung aktif
Stop-PortListener -Port 8080
Stop-PortListener -Port 5173

# 1. Backend Golang API (:8080)
Start-Process powershell -WorkingDirectory $RootDir -ArgumentList @(
    "-NoExit",
    "-Command",
    "`$Host.UI.RawUI.WindowTitle = 'SYSPro Backend API (:8080)'; go -C backend-go run ./cmd/api"
)

# 2. Web POS & Customer Display (:5173)
Start-Process powershell -WorkingDirectory $RootDir -ArgumentList @(
    "-NoExit",
    "-Command",
    "`$Host.UI.RawUI.WindowTitle = 'SYSPro Web POS (:5173)'; npm --prefix web-pos run dev"
)

# 3. Local Print Bridge (:9100 — aktif otomatis untuk Direct Print tanpa preview)
if (-not $NoPrintBridge) {
    Stop-PortListener -Port 9100
    Start-Process powershell -WorkingDirectory $RootDir -ArgumentList @(
        "-NoExit",
        "-Command",
        "`$Host.UI.RawUI.WindowTitle = 'SYSPro Print Bridge (:9100)'; if (-not (Get-NetTCPConnection -LocalPort 9100 -State Listen -ErrorAction SilentlyContinue)) { Start-Process 'C:\SYSPro-PrintBridge\print-bridge.exe' }; exit"
    )
}

Write-Host ""
Write-Host "Service terbaru dijalankan di jendela terminal terpisah:" -ForegroundColor Green
Write-Host "  - Backend API  : http://localhost:8080/api/v1/health"
Write-Host "  - Web POS      : http://localhost:5173/login"
if (-not $NoPrintBridge) {
    Write-Host "  - Print Bridge : http://127.0.0.1:9100/health"
}

# Tampilkan alamat LAN agar PC kasir / HP / tablet lain bisa mengakses Web POS
$lanIps = @()
try {
    $lanIps = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
    Where-Object { $_.AddressFamily -eq 'InterNetwork' -and $_.IPAddressToString -notlike '127.*' -and $_.IPAddressToString -notlike '169.254.*' } |
    ForEach-Object { $_.IPAddressToString }
}
catch {}
if ($lanIps.Count -gt 0) {
    Write-Host ""
    Write-Host "Akses dari perangkat lain di jaringan yang sama (LAN/WiFi):" -ForegroundColor Green
    foreach ($ip in $lanIps) {
        Write-Host "  - Web POS      : http://${ip}:5173/login"
        Write-Host "  - Display CFD  : http://${ip}:5173/display/<terminal_id>"
    }
    Write-Host "  (Jika tidak bisa dibuka, izinkan port 5173 di Windows Firewall - lihat README)" -ForegroundColor DarkGray
}
