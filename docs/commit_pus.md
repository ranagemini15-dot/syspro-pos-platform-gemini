$ErrorActionPreference = "Stop"

$rootDir   = "D:\AntiGravity\syspro-pos-platform-gemini"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
Set-Location $rootDir

# 1. Pastikan artefak build/deploy & file sensitif ada di .gitignore
$gitignorePath = "$rootDir\.gitignore"
$existingIgnore = if (Test-Path $gitignorePath) { [System.IO.File]::ReadAllText($gitignorePath, $utf8NoBom) } else { "" }

$mustIgnore = @(
    ".env",
    "backend-go/.env",
    "dist/",
    "deploy-package/",
    "backend-go/syspro-pos-api",
    "backend-go/cmd/print-bridge-installer/print-bridge.exe"
)

$added = @()
foreach ($rule in $mustIgnore) {
    if ($existingIgnore -notmatch "(?m)^$([regex]::Escape($rule))\r?$") {
        $added += $rule
    }
}
if ($added.Count -gt 0) {
    $block = "`n# Build & deploy artifacts`n" + ($added -join "`n") + "`n"
    [System.IO.File]::WriteAllText($gitignorePath, $existingIgnore.TrimEnd() + $block, $utf8NoBom)
    Write-Host "[OK] Aturan .gitignore ditambahkan: $($added -join ', ')" -ForegroundColor Green
}

# 2. Cek remote, branch aktif, dan status perubahan
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
Write-Host "`n=== Branch aktif: $branch ===" -ForegroundColor Cyan
git remote -v
git status -s

# 3. Stage, commit, dan push ke GitHub
git add -A

$staged = git diff --cached --name-only
if (-not $staged) {
    Write-Host "`n[INFO] Tidak ada perubahan baru untuk di-commit." -ForegroundColor Yellow
} else {
    $commitMsg = "feat(pos): receipt 1:1 58/78/80mm, copy audit + PIN, deduksi dual-slip, macOS bridge & customer master optimization"
    git commit -m $commitMsg
    git push -u origin $branch
    Write-Host "`n[OK] Berhasil commit dan push ke origin/$branch!" -ForegroundColor Green
}