param(
    [switch]$NoPrintBridge
)

$ErrorActionPreference = "Continue"
$RootDir = $PSScriptRoot

function Stop-PortListener {
    param([int]$Port)
    $pids = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($procId in $pids) {
        if ($procId -and $procId -ne $PID) {
            Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        }
    }
}

Write-Host "Menyiapkan SYSPro Point of Sales (DEV)..." -ForegroundColor Cyan

# 1. Backend Go API (:8080)
Stop-PortListener -Port 8080
Start-Process powershell -WorkingDirectory "$RootDir\backend-go" -ArgumentList @(
    "-NoExit",
    "-Command",
    "`$Host.UI.RawUI.WindowTitle = 'SYSPro Backend API (:8080)'; go run ./cmd/api"
)

# 2. Frontend Web POS (:5173)
Stop-PortListener -Port 5173
Start-Process powershell -WorkingDirectory "$RootDir\web-pos" -ArgumentList @(
    "-NoExit",
    "-Command",
    "`$Host.UI.RawUI.WindowTitle = 'SYSPro Web POS (:5173)'; npm run dev"
)

# 3. Local Print Bridge Go (:9100) — jalan langsung dari source (bukan binary terinstal)
if (-not $NoPrintBridge) {
    Stop-PortListener -Port 9100
    Stop-Process -Name "print-bridge" -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300

    Start-Process powershell -WorkingDirectory "$RootDir\backend-go" -ArgumentList @(
        "-NoExit",
        "-Command",
        "`$Host.UI.RawUI.WindowTitle = 'SYSPro Print Bridge (:9100) [DEV]'; Write-Host 'SYSPro Print Bridge [DEV] berjalan dari source di http://127.0.0.1:9100' -ForegroundColor Cyan; Write-Host 'Tekan Ctrl+C atau tutup jendela ini untuk mematikan.' -ForegroundColor DarkGray; go run ./cmd/print-bridge"
    )
}

Write-Host ""
Write-Host "Service DEV dijalankan di 3 jendela terpisah:" -ForegroundColor Green
Write-Host "  - Backend API  : http://localhost:8080/api/v1/health"
Write-Host "  - Web POS      : http://localhost:5173/login"
if (-not $NoPrintBridge) {
    Write-Host "  - Print Bridge : http://127.0.0.1:9100/health (go run ./cmd/print-bridge)" -ForegroundColor Green
} else {
    Write-Host "  - Print Bridge : Dilewati (-NoPrintBridge)" -ForegroundColor Yellow
}