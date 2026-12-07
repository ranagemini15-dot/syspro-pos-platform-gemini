param(
    [Alias("m")]
    [string]$Message,

    [switch]$SkipVerify,

    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

function Invoke-NativeStep([string]$StepName, [scriptblock]$Command) {
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $global:LASTEXITCODE = 0
        & $Command
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPref
    }
    if ($code -ne 0) {
        throw "[GAGAL] $StepName gagal (exit $code)."
    }
}

$rootDir = if ($PSScriptRoot) { $PSScriptRoot } else { "D:\AntiGravity\syspro-pos-platform-gemini" }
$goDir = "$rootDir\backend-go"
$webDir = "$rootDir\web-pos"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# ==============================================================================
# [1/5] Pastikan aturan .gitignore wajib terpasang (termasuk build-deploy.ps1)
# ==============================================================================
$gitignorePath = "$rootDir\.gitignore"
$existingIgnore = if (Test-Path $gitignorePath) { [System.IO.File]::ReadAllText($gitignorePath, $utf8NoBom) } else { "" }
$mustIgnore = @(
    ".env",
    "backend-go/.env",
    "web-pos/.env.local",
    "build-deploy.ps1",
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
    $block = "`n# Build, archive, local script & env artifacts`n" + ($added -join "`n") + "`n"
    [System.IO.File]::WriteAllText($gitignorePath, $existingIgnore.TrimEnd() + $block, $utf8NoBom)
    Write-Host "[OK] Aturan .gitignore ditambahkan: $($added -join ', ')" -ForegroundColor Green
}

# ==============================================================================
# [2/5] Cek perubahan Git lebih awal sebelum build
# ==============================================================================
Set-Location $rootDir
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
$statusPreview = git status --porcelain
if (-not $statusPreview) {
    Write-Host "[INFO] Working tree bersih di branch '$branch'. Tidak ada perubahan untuk di-commit." -ForegroundColor Yellow
    exit 0
}

# ==============================================================================
# [3/5] Verifikasi Backend Go & Frontend Web POS (kecuali -SkipVerify)
# ==============================================================================
if (-not $SkipVerify) {
    Write-Host "[1/4] Verifikasi Backend Go (vet, test, build)..." -ForegroundColor Cyan
    Set-Location $goDir
    Invoke-NativeStep "go vet" { go vet ./... }
    Invoke-NativeStep "go test" { go test -count=1 ./... }
    Invoke-NativeStep "go build" { go build ./... }
    Write-Host "      -> OK: Backend Go lolos verifikasi" -ForegroundColor Green

    Write-Host "[2/4] Verifikasi Frontend Web POS (npm run build)..." -ForegroundColor Cyan
    Set-Location $webDir
    Invoke-NativeStep "npm run build" { npm run build }
    Write-Host "      -> OK: Frontend lolos npm run build" -ForegroundColor Green
}
else {
    Write-Host "[INFO] Verifikasi build/test dilewati (-SkipVerify)." -ForegroundColor Yellow
}

# ==============================================================================
# [4/5] Stage & Pengaman File Sensitif
# ==============================================================================
Write-Host "[3/4] Memeriksa staging Git (branch: $branch)..." -ForegroundColor Cyan
Set-Location $rootDir
git add -A

$stagedFiles = git diff --cached --name-only
if (-not $stagedFiles) {
    Write-Host "[INFO] Tidak ada file baru di staging untuk di-commit." -ForegroundColor Yellow
    exit 0
}

$blockedSensitive = $stagedFiles | Where-Object {
    $_ -match '(^|/)\.env(\.(local|development|production))?$' -or
    $_ -match '(^|/)build-deploy\.ps1$'
}
if ($blockedSensitive) {
    git reset HEAD -- $blockedSensitive | Out-Null
    throw "[DIBATALKAN] File sensitif terdeteksi di staging: $($blockedSensitive -join ', ')."
}

Write-Host "      File yang akan di-commit ($($stagedFiles.Count) file):" -ForegroundColor Cyan
$stagedFiles | ForEach-Object { Write-Host "       + $_" }

if ($DryRun) {
    git reset HEAD | Out-Null
    Write-Host "`n[DRY-RUN] Simulasi selesai. Staging dikembalikan seperti semula." -ForegroundColor Yellow
    exit 0
}

# ==============================================================================
# [5/5] Minta Pesan Commit (jika belum diisi), Commit & Push ke GitHub
# ==============================================================================
if ([string]::IsNullOrWhiteSpace($Message)) {
    Write-Host ""
    Write-Host "Contoh format: feat(pos): ... | fix(print): ... | perf(db): ... | docs(arch): ..." -ForegroundColor DarkGray
    $Message = Read-Host "Masukkan pesan commit"
    if ([string]::IsNullOrWhiteSpace($Message)) {
        $Message = "chore(repo): update project files ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
    }
}

Write-Host "[4/4] Commit & Push ke origin/$branch..." -ForegroundColor Cyan
Invoke-NativeStep "git commit" { git commit -m $Message }
Invoke-NativeStep "git push" { git push -u origin $branch }

Write-Host "`n[OK] Berhasil commit dan push ke origin/$branch!" -ForegroundColor Green
git log -n 3 --oneline