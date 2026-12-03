# Panduan Build & Deploy Production — SYSPro Point of Sales

Dokumen ini merupakan panduan standar (*drop-in*) untuk melakukan kompilasi, pengemasan paket rilis, pengunggahan, hingga aktivasi aplikasi **SYSPro Point of Sales** ke server produksi (`syspropos.sygmacorp.com`).

---

## 1. Pemisahan Konfigurasi Environment (`DEV` vs `PROD`)

Sistem dilengkapi mekanisme *auto-resolve* di `backend-go/internal/config/config.go` serta pengaman ganda pada `/api/v1/health` dan `MainLayout.tsx`:

| Parameter | Development (`APP_ENV=development`) | Production (`APP_ENV=production`) |
| :--- | :--- | :--- |
| **Database Target (`DB_NAME`)** | `db_syaamil_store_20240308_20260520_new` *(atau lokal `db_syaamil_store_20240308_20260520`)* | `db_syaamil_store_20240307_comp` |
| **Endpoint `/api/v1/health`** | Menampilkan `app_env`, `database.name`, dan `database.host` | Menyembunyikan `app_env` & `database.name` (`omitempty`) |
| **Badge Database di Header** | Tampil otomatis saat `npm run dev` (amber = `DEV`, merah = alarm `PROD`) | **Hilang 100%** saat `npm run build` (`import.meta.env.DEV === false`) |
| **Lokasi File `.env`** | `backend-go/.env` (PC Lokal, di-ignore Git) | `/home/syspropos/backend/.env` (Server Linux, di luar `public_html`) |

---

## 2. BAGIAN 1: Build & Kemas Paket Rilis (PowerShell — PC Lokal Windows)

> **Lokasi Eksekusi:** PowerShell di PC Lokal Windows (`D:\AntiGravity\syspro-pos-platform-gemini`).  
> Skrip ini mengompilasi backend Linux (`amd64`), Print Bridge Windows & macOS, frontend produksi (`web-pos/dist`), serta **membuat file** `deploy-server.sh` untuk dijalankan di server.

```powershell
# ==============================================================================
# [LOKASI EKSEKUSI: POWERSHELL DI PC LOKAL WINDOWS]
# ==============================================================================
$ErrorActionPreference = "Stop"

$rootDir   = "D:\AntiGravity\syspro-pos-platform-gemini"
$goDir     = "$rootDir\backend-go"
$webDir    = "$rootDir\web-pos"
$dlDir     = "$webDir\public\downloads"
$outDist   = "$rootDir\dist"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Assert-LastExit([string]$StepName) {
    if ($LASTEXITCODE -ne 0) {
        throw "[GAGAL] $StepName keluar dengan kode $LASTEXITCODE. Proses dihentikan."
    }
}

# Bersihkan & buat struktur folder dist utama (PC Lokal)
if (Test-Path $outDist) { Remove-Item -Recurse -Force $outDist }
New-Item -ItemType Directory -Force -Path "$outDist\backend", "$outDist\public_html", $dlDir, "C:\SYSPro-PrintBridge" | Out-Null

# ==============================================================================
# [1/6] Verifikasi & Compile Backend Go API (linux/amd64) — POWERSHELL LOKAL
# ==============================================================================
Write-Host "[1/6] Verifikasi & compile backend Go (linux/amd64)..." -ForegroundColor Cyan
Set-Location $goDir
$apiPkg = if (Test-Path "$goDir\cmd\api\main.go") { "./cmd/api" } else { "." }

# Pastikan config dev/prod & kode Go lolos vet dan unit test sebelum build produksi
go vet ./...
Assert-LastExit "go vet"
go test ./internal/config/...
Assert-LastExit "go test ./internal/config/..."

$env:GOOS = "linux"; $env:GOARCH = "amd64"; $env:CGO_ENABLED = "0"
go build -ldflags="-s -w" -o "$outDist\backend\syspro-pos-api" $apiPkg
Assert-LastExit "go build syspro-pos-api ($apiPkg)"
Remove-Item Env:GOOS, Env:GOARCH, Env:CGO_ENABLED -ErrorAction SilentlyContinue

Copy-Item "$outDist\backend\syspro-pos-api" "$goDir\syspro-pos-api" -Force
Write-Host "      -> OK: $outDist\backend\syspro-pos-api" -ForegroundColor Green

# ==============================================================================
# [2/6] Compile Print Bridge Windows + Installer .ZIP — POWERSHELL LOKAL
# ==============================================================================
Write-Host "[2/6] Compile Print Bridge Windows (.zip)..." -ForegroundColor Cyan
Get-NetTCPConnection -LocalPort 9100 -State Listen -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique |
  ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
Stop-Process -Name "print-bridge" -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

$env:GOOS = "windows"; $env:GOARCH = "amd64"; $env:CGO_ENABLED = "0"
go build -ldflags="-s -w -H=windowsgui" -o "C:\SYSPro-PrintBridge\print-bridge.exe" ./cmd/print-bridge
Assert-LastExit "go build print-bridge.exe"

Copy-Item "C:\SYSPro-PrintBridge\print-bridge.exe" "$goDir\cmd\print-bridge-installer\print-bridge.exe" -Force
go build -ldflags="-s -w -H=windowsgui" -o "$dlDir\SYSPro-PrintBridge-Setup.exe" ./cmd/print-bridge-installer
Assert-LastExit "go build SYSPro-PrintBridge-Setup.exe"
Remove-Item Env:GOOS, Env:GOARCH, Env:CGO_ENABLED -ErrorAction SilentlyContinue

@'
CARA INSTALL SYSPRO PRINT BRIDGE (PC KASIR WINDOWS)
1. Klik kanan file SYSPro-PrintBridge-Setup.zip lalu pilih Extract All...
2. Klik ganda file SYSPro-PrintBridge-Setup.exe.
3. Jika muncul layar biru Windows SmartScreen ("Windows protected your PC"),
   klik tulisan "More info" lalu klik tombol "Run anyway".
4. Tunggu hingga muncul notifikasi "Instalasi SYSPro Print Bridge BERHASIL!".
'@ | Set-Content -Encoding UTF8 "$dlDir\CARA-INSTALL.txt"

Compress-Archive -Path "$dlDir\SYSPro-PrintBridge-Setup.exe", "$dlDir\CARA-INSTALL.txt" `
    -DestinationPath "$dlDir\SYSPro-PrintBridge-Setup.zip" -Force
Remove-Item "$dlDir\SYSPro-PrintBridge-Setup.exe", "$dlDir\CARA-INSTALL.txt" -Force
Start-Process "C:\SYSPro-PrintBridge\print-bridge.exe"
Write-Host "      -> OK: SYSPro-PrintBridge-Setup.zip" -ForegroundColor Green

# ==============================================================================
# [3/6] Compile Print Bridge macOS + Installer .ZIP (0755) — POWERSHELL LOKAL
# ==============================================================================
Write-Host "[3/6] Compile Print Bridge macOS (.zip)..." -ForegroundColor Cyan
$macStage = "$env:TEMP\syspro-mac-dist-stage"
if (Test-Path $macStage) { Remove-Item -Recurse -Force $macStage }
New-Item -ItemType Directory -Force -Path "$macStage\bin" | Out-Null

$env:GOOS = "darwin"; $env:CGO_ENABLED = "0"
$env:GOARCH = "arm64"; go build -ldflags="-s -w" -o "$macStage\bin\print-bridge-arm64" ./cmd/print-bridge-mac
Assert-LastExit "go build print-bridge-mac (arm64)"
$env:GOARCH = "amd64"; go build -ldflags="-s -w" -o "$macStage\bin\print-bridge-amd64" ./cmd/print-bridge-mac
Assert-LastExit "go build print-bridge-mac (amd64)"
Remove-Item Env:GOOS, Env:GOARCH, Env:CGO_ENABLED -ErrorAction SilentlyContinue

$installMacCmd = @'
#!/bin/bash
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$HOME/Library/Application Support/SYSPro-PrintBridge"
LOG_DIR="$HOME/Library/Logs"
AGENT_DIR="$HOME/Library/LaunchAgents"
PLIST_PATH="$AGENT_DIR/com.syspro.printbridge.plist"
TARGET_BIN="$APP_DIR/print-bridge"
UID_NUM="$(id -u)"

ARCH="$(uname -m)"
if [ "$ARCH" = "arm64" ]; then
  SRC_BIN="$SCRIPT_DIR/bin/print-bridge-arm64"
else
  SRC_BIN="$SCRIPT_DIR/bin/print-bridge-amd64"
fi

mkdir -p "$APP_DIR" "$LOG_DIR" "$AGENT_DIR"
launchctl bootout "gui/$UID_NUM" "$PLIST_PATH" 2>/dev/null || launchctl unload "$PLIST_PATH" 2>/dev/null || true
lsof -tiTCP:9100 -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null || true
pkill -f "SYSPro-PrintBridge/print-bridge" 2>/dev/null || true
sleep 1

cp "$SRC_BIN" "$TARGET_BIN"
chmod 755 "$TARGET_BIN"
xattr -d com.apple.quarantine "$TARGET_BIN" 2>/dev/null || true

cat <<EOF > "$PLIST_PATH"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.syspro.printbridge</string>
  <key>ProgramArguments</key><array><string>$TARGET_BIN</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$LOG_DIR/syspro-print-bridge.log</string>
  <key>StandardErrorPath</key><string>$LOG_DIR/syspro-print-bridge.log</string>
</dict>
</plist>
EOF

launchctl bootstrap "gui/$UID_NUM" "$PLIST_PATH" 2>/dev/null || launchctl load -w "$PLIST_PATH"
sleep 1
curl -sf http://127.0.0.1:9100/health && echo "" && echo "[BERHASIL] SYSPro Print Bridge macOS aktif!"
read -r -p "Tekan Enter untuk menutup..."
'@ -replace "`r`n", "`n"
[System.IO.File]::WriteAllText("$macStage\Install-SYSPro-PrintBridge.command", $installMacCmd, $utf8NoBom)

$packerGo = "$macStage\pack_zip.go"
@'
package main
import ("archive/zip"; "io"; "os"; "path/filepath"; "strconv"; "strings")
func main() {
	f, err := os.Create(os.Args[1]); if err != nil { panic(err) }; defer f.Close()
	zw := zip.NewWriter(f); defer zw.Close()
	for _, spec := range os.Args[2:] {
		p := strings.Split(spec, "|")
		modeVal, _ := strconv.ParseUint(p[2], 8, 32)
		info, err := os.Stat(p[0]); if err != nil { panic(err) }
		hdr, _ := zip.FileInfoHeader(info)
		hdr.Name = filepath.ToSlash(p[1]); hdr.Method = zip.Deflate; hdr.SetMode(os.FileMode(modeVal))
		w, _ := zw.CreateHeader(hdr)
		in, _ := os.Open(p[0]); io.Copy(w, in); in.Close()
	}
}
'@ | Set-Content -Encoding UTF8 $packerGo

go run $packerGo "$dlDir\SYSPro-PrintBridge-Mac.zip" `
    "$macStage\Install-SYSPro-PrintBridge.command|SYSPro-PrintBridge-Mac/Install-SYSPro-PrintBridge.command|0755" `
    "$macStage\bin\print-bridge-arm64|SYSPro-PrintBridge-Mac/bin/print-bridge-arm64|0755" `
    "$macStage\bin\print-bridge-amd64|SYSPro-PrintBridge-Mac/bin/print-bridge-amd64|0755"
Assert-LastExit "pack SYSPro-PrintBridge-Mac.zip"
Remove-Item -Recurse -Force $macStage
Write-Host "      -> OK: SYSPro-PrintBridge-Mac.zip" -ForegroundColor Green

# ==============================================================================
# [4/6] Build Frontend React (web-pos) — POWERSHELL LOKAL
#       Catatan: npm run build otomatis menghapus badge DB DEV dari bundle dist/
# ==============================================================================
Write-Host "[4/6] Build frontend web-pos..." -ForegroundColor Cyan
Set-Location $webDir
if (Test-Path Env:VITE_API_BASE_URL) { Remove-Item Env:VITE_API_BASE_URL }
npm run build
Assert-LastExit "npm run build"
Write-Host "      -> OK: web-pos/dist selesai dibuild" -ForegroundColor Green

# ==============================================================================
# [5/6] Kumpulkan Artefak & Buat File deploy-server.sh — POWERSHELL LOKAL
# ==============================================================================
Write-Host "[5/6] Mengumpulkan seluruh file deploy ke $outDist..." -ForegroundColor Cyan
Copy-Item "$webDir\dist\*" "$outDist\public_html\" -Recurse -Force

# .htaccess Apache (LF murni, meneruskan /api/ dan /uploads/ ke backend Go :8080)
$htaccess = @'
RewriteEngine On

# Teruskan /api/ dan /uploads/ ke backend Go port 8080
RewriteRule ^(api|uploads)/(.*)$ http://127.0.0.1:8080/$1/$2 [P,L]

# SPA fallback untuk React Router (/pos, /login, dll)
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ index.html [L]
'@ -replace "`r`n", "`n"
[System.IO.File]::WriteAllText("$outDist\public_html\.htaccess", $htaccess, $utf8NoBom)

# File migrasi SQL idempoten (copy struk)
$sqlMigrasi = @'
ALTER TABLE public.t_penjualan_master
  ADD COLUMN IF NOT EXISTS reprint_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_reprint_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS last_reprint_by VARCHAR(64);
'@ -replace "`r`n", "`n"
[System.IO.File]::WriteAllText("$outDist\migrasi-copy-struk.sql", $sqlMigrasi, $utf8NoBom)

# ------------------------------------------------------------------------------
# CATATAN: Blok teks $deploySh di bawah ini HANYA DISIMPAN sebagai file .sh oleh
# PowerShell lokal, lalu akan DIJALANKAN DI SERVER LINUX (SSH) pada BAGIAN 3.
# ------------------------------------------------------------------------------
$deploySh = @'
#!/bin/bash
# [LOKASI EKSEKUSI: SERVER LINUX / SSH VIRTUALMIN — BUKAN POWERSHELL]
set -e

echo "=== [1/4] Aktivasi Binary Backend Go (DI SERVER) ==="
if [ -f /home/syspropos/backend/syspro-pos-api.new ]; then
  cp -f /home/syspropos/backend/syspro-pos-api /home/syspropos/backend/syspro-pos-api.bak 2>/dev/null || true
  mv -f /home/syspropos/backend/syspro-pos-api.new /home/syspropos/backend/syspro-pos-api
fi
chmod +x /home/syspropos/backend/syspro-pos-api

echo "=== [2/4] Ekstrak public_html-deploy.zip (DI SERVER) ==="
if [ -f /home/syspropos/public_html/public_html-deploy.zip ]; then
  cd /home/syspropos/public_html
  unzip -o public_html-deploy.zip
  rm -f public_html-deploy.zip
fi

echo "=== [3/4] Pastikan .htaccess Aktif (DI SERVER) ==="
cat << 'HTEOF' > /home/syspropos/public_html/.htaccess
RewriteEngine On

# Teruskan /api/ dan /uploads/ ke backend Go port 8080
RewriteRule ^(api|uploads)/(.*)$ http://127.0.0.1:8080/$1/$2 [P,L]

# SPA fallback untuk React Router (/pos, /login, dll)
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ index.html [L]
HTEOF

echo "=== [4/4] Kunci .env Produksi, Restart PM2 & Verifikasi (DI SERVER) ==="
if [ -f /home/syspropos/backend/.env ]; then
  grep -q '^APP_ENV=' /home/syspropos/backend/.env \
    && sed -i 's/^APP_ENV=.*/APP_ENV=production/' /home/syspropos/backend/.env \
    || echo 'APP_ENV=production' >> /home/syspropos/backend/.env
  grep -q '^DB_NAME=' /home/syspropos/backend/.env \
    && sed -i 's/^DB_NAME=.*/DB_NAME=db_syaamil_store_20240307_comp/' /home/syspropos/backend/.env \
    || echo 'DB_NAME=db_syaamil_store_20240307_comp' >> /home/syspropos/backend/.env
  grep -E '^(APP_ENV|DB_HOST|DB_PORT|DB_NAME)=' /home/syspropos/backend/.env
fi

pm2 describe syspro-pos-api >/dev/null 2>&1 \
  && pm2 restart syspro-pos-api --update-env \
  || pm2 start /home/syspropos/backend/syspro-pos-api --name syspro-pos-api --cwd /home/syspropos/backend
pm2 save
sleep 2
pm2 status

echo ""
echo "=== Uji Endpoint Produksi (DI SERVER) ==="
curl -s -o /dev/null -w "GET  /api/v1/health                  -> HTTP %{http_code}\n" https://syspropos.sygmacorp.com/api/v1/health
echo -n "BODY /api/v1/health                  -> "
curl -s https://syspropos.sygmacorp.com/api/v1/health && echo ""
curl -s -o /dev/null -w "POST /api/v1/auth/login-pin        -> HTTP %{http_code} (400 = OK)\n" -X POST -H "Content-Type: application/json" -d '{}' https://syspropos.sygmacorp.com/api/v1/auth/login-pin
curl -s -o /dev/null -w "HEAD /downloads/Setup.zip (Win)    -> HTTP %{http_code}\n" -I https://syspropos.sygmacorp.com/downloads/SYSPro-PrintBridge-Setup.zip
curl -s -o /dev/null -w "HEAD /downloads/Mac.zip (macOS)    -> HTTP %{http_code}\n" -I https://syspropos.sygmacorp.com/downloads/SYSPro-PrintBridge-Mac.zip
'@ -replace "`r`n", "`n"
[System.IO.File]::WriteAllText("$outDist\deploy-server.sh", $deploySh, $utf8NoBom)

# ==============================================================================
# [6/6] Kemas public_html-deploy.zip (termasuk .htaccess) — POWERSHELL LOKAL
# ==============================================================================
Write-Host "[6/6] Mengemas $outDist\public_html-deploy.zip..." -ForegroundColor Cyan
$zipPublicGo = "$env:TEMP\pack_public_html_dist.go"
@'
package main
import ("archive/zip"; "io"; "os"; "path/filepath")
func main() {
	srcRoot, outZip := os.Args[1], os.Args[2]
	f, err := os.Create(outZip); if err != nil { panic(err) }; defer f.Close()
	zw := zip.NewWriter(f); defer zw.Close()
	err = filepath.Walk(srcRoot, func(path string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() { return err }
		rel, _ := filepath.Rel(srcRoot, path)
		hdr, _ := zip.FileInfoHeader(info)
		hdr.Name = filepath.ToSlash(rel)
		hdr.Method = zip.Deflate
		hdr.SetMode(0644)
		w, err := zw.CreateHeader(hdr); if err != nil { return err }
		in, err := os.Open(path); if err != nil { return err }
		_, err = io.Copy(w, in); in.Close()
		return err
	})
	if err != nil { panic(err) }
}
'@ | Set-Content -Encoding UTF8 $zipPublicGo

Set-Location $goDir
go run $zipPublicGo "$outDist\public_html" "$outDist\public_html-deploy.zip"
Assert-LastExit "pack public_html-deploy.zip"
Remove-Item -Force $zipPublicGo

Set-Location $rootDir
Write-Host "`n=== SEMUA ARTEFAK DEPLOY TERKUMPUL DI: $outDist ===" -ForegroundColor Green
Get-Item `
  "$outDist\backend\syspro-pos-api", `
  "$outDist\public_html-deploy.zip", `
  "$outDist\public_html\.htaccess", `
  "$outDist\public_html\downloads\SYSPro-PrintBridge-Setup.zip", `
  "$outDist\public_html\downloads\SYSPro-PrintBridge-Mac.zip", `
  "$outDist\migrasi-copy-struk.sql", `
  "$outDist\deploy-server.sh" |
  Select-Object Name, Length, LastWriteTime
```

---

## 3. BAGIAN 2: Upload Paket ke Server (PowerShell / WinSCP — PC Lokal Windows)

> **Lokasi Eksekusi:** PowerShell di PC Lokal Windows (atau *drag & drop* menggunakan WinSCP).

| File Sumber (`D:\AntiGravity\syspro-pos-platform-gemini\dist\`) | Lokasi Tujuan di Server Linux |
| :--- | :--- |
| `dist\backend\syspro-pos-api` | `/home/syspropos/backend/syspro-pos-api.new` |
| `dist\public_html-deploy.zip` | `/home/syspropos/public_html/public_html-deploy.zip` |
| `dist\deploy-server.sh` | `/home/syspropos/deploy-server.sh` |

```powershell
# ==============================================================================
# [LOKASI EKSEKUSI: POWERSHELL DI PC LOKAL WINDOWS — ATAU DRAG & DROP VIA WINSCP]
# ==============================================================================
$server  = "syspropos@syspropos.sygmacorp.com"
$outDist = "D:\AntiGravity\syspro-pos-platform-gemini\dist"

scp "$outDist\backend\syspro-pos-api"  "${server}:/home/syspropos/backend/syspro-pos-api.new"
scp "$outDist\public_html-deploy.zip"  "${server}:/home/syspropos/public_html/public_html-deploy.zip"
scp "$outDist\deploy-server.sh"        "${server}:/home/syspropos/deploy-server.sh"
```

---

## 4. BAGIAN 3: Aktivasi & Verifikasi Rilis (Terminal SSH — Server Linux Virtualmin)

> **Lokasi Eksekusi:** Terminal SSH pada server Linux (`syspropos@webserver`).

```bash
# ==============================================================================
# [LOKASI EKSEKUSI: TERMINAL SSH DI SERVER LINUX / VIRTUALMIN]
# ==============================================================================
chmod +x /home/syspropos/deploy-server.sh
/home/syspropos/deploy-server.sh

# Cek log startup untuk memastikan koneksi DB aktif ke db_syaamil_store_20240307_comp (env: production)
pm2 logs syspro-pos-api --lines 15 --nostream
```

---

## 5. Checklist Verifikasi Pasca-Publish

- [ ] `GET /api/v1/health` mengembalikan `HTTP 200` dengan `"status": "ok"` dan `"database": {"status": "up"}`.
- [ ] Body JSON `/api/v1/health` **tidak** menampilkan field `"app_env"` maupun `"name"`.
- [ ] Log PM2 (`pm2 logs syspro-pos-api`) mencatat `"database": "db_syaamil_store_20240307_comp"` dan `"env": "production"`.
- [ ] Buka `https://syspropos.sygmacorp.com` lalu tekan **`Ctrl + Shift + R`** — pastikan badge database `DEV` tidak muncul di header.
- [ ] Tautan unduhan `SYSPro-PrintBridge-Setup.zip` (Windows) dan `SYSPro-PrintBridge-Mac.zip` (macOS) merespons `HTTP 200`.