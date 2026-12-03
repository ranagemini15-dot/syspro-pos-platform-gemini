# Panduan Commit & Push GitHub — SYSPro Point of Sales

Dokumen ini menjadi acuan standar (*drop-in*) untuk proses verifikasi kode, penulisan pesan *commit*, hingga *push* perubahan repositori `syspro-pos-platform-gemini` ke GitHub secara aman sebelum melakukan rilis produksi.

---

## 1. Aturan Keamanan Sebelum Commit (`.gitignore`)

Pastikan file sensitif dan artefak hasil *build* **tidak pernah ikut ter-commit** ke GitHub:

* **Wajib di-ignore (rahasia & konfigurasi lokal):**
  * `.env`, `backend-go/.env`, `web-pos/.env.local`
* **Wajib di-ignore (artefak build, arsip & binary):**
  * `dist/`, `deploy-package/`
  * `backend-go/syspro-pos-api`, `*.exe`, `print-bridge*`, `*.rar`, `*.zip`, `*.7z`, `*.bak`
  * `web-pos/dist/`, `web-pos/node_modules/`, `web-pos/tsconfig.tsbuildinfo`
  * `backend-go/uploads/*` (kecuali `backend-go/uploads/.gitkeep`)
* **Yang boleh di-commit:**
  * Template konfigurasi tanpa kredensial produksi (`.env.development.example`, `.env.production.example`), kode sumber Go/React/Flutter, skrip SQL migrasi, dan dokumen di `README.md`, `GEMINI.md`, serta `docs/`.

---

## 2. Standar Format Pesan Commit (*Conventional Commits*)

Gunakan format `<tipe>(<scope>): <ringkasan singkat>` agar riwayat *commit* mudah diaudit:

| Tipe | Kegunaan | Contoh Pesan Commit |
| :--- | :--- | :--- |
| **`feat`** | Penambahan fitur baru | `feat(integration): add multi-tenant open integration hub and hris sync` |
| **`fix`** | Perbaikan bug / error | `fix(pos): prevent duplicate invoice number on concurrent checkout` |
| **`perf`** | Optimasi performa / indeks DB | `perf(db): add pg_trgm and covering indexes for promo and product search` |
| **`refactor`** | Perapihan struktur kode tanpa ubah fitur | `refactor(pos): decompose POSCashierPage into modular components` |
| **`docs`** | Pembaruan dokumentasi | `docs(arch): organize markdown docs by category and add multi-tenant skill` |
| **`chore`** | Maintenance, config, dependency | `chore(git): update gitignore for dist and local env files` |

---

## 3. Skrip Drop-In: Verifikasi, Commit & Push (PowerShell Lokal)

> **Lokasi Eksekusi:** PowerShell di PC Lokal Windows (`D:\AntiGravity\syspro-pos-platform-gemini`).

```powershell
# ==============================================================================
# [LOKASI EKSEKUSI: POWERSHELL DI PC LOKAL WINDOWS]
# ==============================================================================
$ErrorActionPreference = "Stop"

$rootDir   = "D:\AntiGravity\syspro-pos-platform-gemini"
$goDir     = "$rootDir\backend-go"
$webDir    = "$rootDir\web-pos"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$commitMsg = "docs(arch): classify markdown docs by category and add multi-tenant skill"

# 1. Pastikan aturan .gitignore wajib terpasang
$gitignorePath = "$rootDir\.gitignore"
$existingIgnore = if (Test-Path $gitignorePath) { [System.IO.File]::ReadAllText($gitignorePath, $utf8NoBom) } else { "" }
$mustIgnore = @(
    ".env",
    "backend-go/.env",
    "dist/",
    "deploy-package/",
    "backend-go/syspro-pos-api",
    "backend-go/cmd/print-bridge-installer/print-bridge.exe",
    "*.rar",
    "*.bak",
    "*.tsbuildinfo"
)
$added = @()
foreach ($rule in $mustIgnore) {
    if ($existingIgnore -notmatch "(?m)^$([regex]::Escape($rule))\r?$") {
        $added += $rule
    }
}
if ($added.Count -gt 0) {
    $block = "`n# Build, archive & local env artifacts`n" + ($added -join "`n") + "`n"
    [System.IO.File]::WriteAllText($gitignorePath, $existingIgnore.TrimEnd() + $block, $utf8NoBom)
    Write-Host "[OK] Aturan .gitignore ditambahkan: $($added -join ', ')" -ForegroundColor Green
}

# 2. Verifikasi Backend Go (vet, unit test, build)
Write-Host "[1/4] Verifikasi Backend Go..." -ForegroundColor Cyan
Set-Location $goDir
go vet ./...
if ($LASTEXITCODE -ne 0) { throw "go vet gagal" }
go test -count=1 ./...
if ($LASTEXITCODE -ne 0) { throw "go test gagal" }
go build ./...
if ($LASTEXITCODE -ne 0) { throw "go build gagal" }
Write-Host "      -> OK: Backend Go lolos verifikasi" -ForegroundColor Green

# 3. Verifikasi Frontend Web POS (TypeScript + Vite production build)
Write-Host "[2/4] Verifikasi Frontend Web POS..." -ForegroundColor Cyan
Set-Location $webDir
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm run build gagal" }
Write-Host "      -> OK: Frontend lolos npm run build" -ForegroundColor Green

# 4. Cek Status Git & Pengaman File Sensitif
Write-Host "[3/4] Memeriksa status Git..." -ForegroundColor Cyan
Set-Location $rootDir
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
Write-Host "      Branch aktif: $branch" -ForegroundColor Yellow

git add -A

$stagedFiles = git diff --cached --name-only
if (-not $stagedFiles) {
    Write-Host "      Tidak ada perubahan baru untuk di-commit." -ForegroundColor Yellow
    exit 0
}

$blockedEnv = $stagedFiles | Where-Object { $_ -match '(^|/)\.env(\.(local|development|production))?$' }
if ($blockedEnv) {
    git reset HEAD -- $blockedEnv | Out-Null
    throw "[DIBATALKAN] File sensitif terdeteksi di staging: $($blockedEnv -join ', ')."
}

Write-Host "      File yang akan di-commit:" -ForegroundColor Cyan
$stagedFiles | ForEach-Object { Write-Host "       + $_" }

# 5. Commit & Push ke GitHub
Write-Host "[4/4] Commit & Push ke origin/$branch..." -ForegroundColor Cyan
git commit -m $commitMsg
if ($LASTEXITCODE -ne 0) { throw "git commit gagal" }

git push -u origin $branch
if ($LASTEXITCODE -ne 0) { throw "git push gagal" }

Write-Host "`n[OK] Berhasil commit dan push ke origin/$branch!" -ForegroundColor Green
git log -n 3 --oneline
```

---

## 4. Perintah Git Cepat Sehari-hari

* **Sinkronisasi sebelum mulai kerja:** `git fetch origin && git pull --rebase origin main`
* **Cek riwayat commit terakhir:** `git log origin/main --oneline -n 10`
* **Batalkan staging file:** `git reset HEAD <path/file>`
* **Batalkan commit terakhir (sebelum push, perubahan tetap utuh):** `git reset --soft HEAD~1`