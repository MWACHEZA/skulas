param(
  [string]$OutFile = ".env"
)

$ErrorActionPreference = "Stop"

if (Test-Path $OutFile) {
  Write-Error "Refusing to overwrite existing $OutFile. Pass a new filename or back up $OutFile first."
  exit 1
}

function New-RandomHex {
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

$pgAdminPass = New-RandomHex
$pgAppPass = New-RandomHex
$redisPass = New-RandomHex
$jwtSec = New-RandomHex
$qrSec = New-RandomHex
$gateSec = New-RandomHex
$waVerify = New-RandomHex

$content = Get-Content -Path ".env.example" -Raw
$content = $content -replace "(?m)^POSTGRES_PASSWORD=.*$", "POSTGRES_PASSWORD=$pgAdminPass"
$content = $content -replace "(?m)^POSTGRES_APP_PASSWORD=.*$", "POSTGRES_APP_PASSWORD=$pgAppPass"
$content = $content -replace "(?m)^DATABASE_URL=.*$", "DATABASE_URL=postgresql://acadex_app:${pgAppPass}@db:5432/acadex?connection_limit=20&pool_timeout=15"
$content = $content -replace "(?m)^DATABASE_MIGRATE_URL=.*$", "DATABASE_MIGRATE_URL=postgresql://acadex_migrator:${pgAdminPass}@db:5432/acadex"
$content = $content -replace "(?m)^REDIS_PASSWORD=.*$", "REDIS_PASSWORD=$redisPass"
$content = $content -replace "(?m)^REDIS_URL=.*$", "REDIS_URL=redis://:${redisPass}@redis:6379"
$content = $content -replace "(?m)^JWT_SECRET=.*$", "JWT_SECRET=$jwtSec"
$content = $content -replace "(?m)^QR_SIGNING_SECRET=.*$", "QR_SIGNING_SECRET=$qrSec"
$content = $content -replace "(?m)^GATE_SECRET=.*$", "GATE_SECRET=$gateSec"
$content = $content -replace "(?m)^WHATSAPP_VERIFY_TOKEN=.*$", "WHATSAPP_VERIFY_TOKEN=$waVerify"

[System.IO.File]::WriteAllText((Join-Path (Get-Location) $OutFile), $content)
Write-Host "Generated hardened $OutFile. Now set APP_DOMAIN, ACME_EMAIL, and third-party API keys."

