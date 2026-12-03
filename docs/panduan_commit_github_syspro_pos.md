# Panduan Commit & Push GitHub — SYSPro Point of Sales

Dokumen ini menjadi acuan standar (*drop-in*) untuk proses verifikasi kode, penulisan pesan *commit*, hingga *push* perubahan repositori `syspro-pos-platform-gemini` ke GitHub secara aman sebelum melakukan rilis produksi.

---

## 1. Aturan Keamanan Sebelum Commit (`.gitignore`)

Pastikan file sensitif dan artefak hasil *build* **tidak pernah ikut ter-commit** ke GitHub:

* **Wajib di-ignore (rahasia & konfigurasi lokal):**
  * `.env`, `backend-go/.env`, `web-pos/.env.local`
* **Wajib di-ignore (artefak build & binary):**
  * `dist/`, `deploy-package/`
  * `backend-go/syspro-pos-api`, `*.exe`, `print-bridge*`
  * `web-pos/dist/`, `web-pos/node_modules/`
* **Yang boleh di-commit:**
  * Template konfigurasi aman tanpa kredensial produksi (`.env.development.example`, `.env.production.example`), kode sumber Go/React/Flutter, skrip SQL migrasi, dan dokumen di folder `docs/`.

---

## 2. Standar Format Pesan Commit (*Conventional Commits*)

Gunakan format `<tipe>(<scope>): <ringkasan singkat>` agar riwayat *commit* mudah diaudit:

| Tipe | Kegunaan | Contoh Pesan Commit |
| :--- | :--- | :--- |
| **`feat`** | Penambahan fitur baru | `feat(env): separate dev/prod database resolution and dev-only db badge` |
| **`fix`** | Perbaikan bug / error | `fix(pos): prevent duplicate invoice number on concurrent checkout` |
| **`perf`** | Optimasi performa / indeks DB | `perf(db): add pg_trgm and covering indexes for promo and product search` |
| **`refactor`** | Perapihan struktur kode tanpa ubah fitur | `refactor(web): split MainLayout header badges into modular component` |
| **`docs`** | Pembaruan dokumentasi | `docs(deploy): add production deploy and github commit guides` |
| **`chore`** | Maintenance, config, dependency | `chore(git): update gitignore for dist and local env files` |

---

## 3. Skrip Drop-In: Verifikasi, Commit & Push (PowerShell Lokal)

> **Lokasi Eksekusi:** PowerShell di PC Lokal Windows (`D:\AntiGravity\syspro-pos-platform-gemini`).

Jalankan skrip berikut setiap kali selesai mengerjakan fitur atau sebelum menjalankan skrip *build* produksi. Ubah isi variabel `$commitMsg` sesuai perubahan yang Anda buat.

```powershell
# ==============================================================================
# [LOKASI EKSEKUSI: POWERSHELL DI PC LOKAL WINDOWS]
# ==============================================================================
$ErrorActionPreference = "Stop"

$rootDir   = "D:\AntiGravity\syspro-pos-platform-gemini"
$goDir     = "$rootDir\backend-go"
$webDir    = "$rootDir\web-pos"
$commitMsg = "feat(env): separate dev/prod database resolution and dev-only db badge"

# 1. Verifikasi Backend Go (vet, unit test, build)
Write-Host "[1/4] Verifikasi Backend Go..." -ForegroundColor Cyan
Set-Location $goDir
go vet ./...
if ($LASTEXITCODE -ne 0) { throw "go vet gagal" }
go test ./internal/config/...
if ($LASTEXITCODE -ne 0) { throw "go test gagal" }
go build ./...
if ($LASTEXITCODE -ne 0) { throw "go build gagal" }
Write-Host "      -> OK: Backend Go lolos verifikasi" -ForegroundColor Green

# 2. Verifikasi Frontend Web POS (TypeScript + Vite production build)
Write-Host "[2/4] Verifikasi Frontend Web POS..." -ForegroundColor Cyan
Set-Location $webDir
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm run build gagal" }
Write-Host "      -> OK: Frontend lolos npm run build" -ForegroundColor Green

# 3. Cek Status Git & Pastikan Tidak Ada File .env yang Ikut Ter-stage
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

# Pengaman: hentikan jika ada file .env asli (bukan .example) yang tidak sengaja ter-stage
$blockedEnv = $stagedFiles | Where-Object { $_ -match '(^|/)\.env(\.(local|development|production))?$' }
if ($blockedEnv) {
    git reset HEAD -- $blockedEnv | Out-Null
    throw "[DIBATALKAN] File sensitif terdeteksi di staging: $($blockedEnv -join ', '). Pastikan sudah masuk .gitignore!"
}

Write-Host "      File yang akan di-commit:" -ForegroundColor Cyan
$stagedFiles | ForEach-Object { Write-Host "       + $_" }

# 4. Commit & Push ke GitHub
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

### A. Sinkronisasi Sebelum Mulai Coding
```powershell
cd D:\AntiGravity\syspro-pos-platform-gemini
git fetch origin
git pull --rebase origin main
```

### B. Cek Riwayat Commit Terakhir & Perubahan File
```powershell
git log origin/main --oneline -n 10
git show --stat HEAD
```

### C. Membatalkan File dari Staging (Jika Salah `git add`)
```powershell
git reset HEAD <path/file>
```

### D. Membatalkan Commit Terakhir (Sebelum di-Push, Kode Tetap Aman)
```powershell
git reset --soft HEAD~1
```

---

## 5. Urutan Alur Kerja Ideal (`DEV` -> `GitHub` -> `PROD`)

1. **Kembangkan & Uji di Lokal (`DEV`):** Pastikan `backend-go/.env` menggunakan `APP_ENV=development` dan badge database `DEV` tampil normal saat `npm run dev`.
2. **Commit & Push ke GitHub:** Jalankan skrip pada **Bagian 3** dokumen ini agar kode sumber terkunci aman di repositori GitHub.
3. **Build & Deploy ke Produksi:** Lanjutkan dengan menjalankan `docs/panduan-deploy-production.md` untuk mengemas `dist/`, mengunggah ke server, dan mengaktifkan rilis pada database produksi `db_syaamil_store_20240307_comp`.