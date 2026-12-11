$ErrorActionPreference = 'Stop'

$desktopDir = Split-Path -Parent $PSScriptRoot
$workspaceDir = Split-Path -Parent $desktopDir

$frontendDir = Join-Path $workspaceDir 'frontend'
$backendDir = Join-Path $workspaceDir 'backend'

Write-Output '==> [0/5] Building trimmed JRE runtime ...'
& (Join-Path $PSScriptRoot 'make-runtime.ps1')
if ($LASTEXITCODE -ne 0) { throw 'runtime build failed' }

Write-Output '==> [1/5] Building teacher frontend ...'
Push-Location $frontendDir
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'frontend build failed' }
} finally {
  Pop-Location
}

Write-Output '==> [2/5] Packaging local backend jar ...'
Push-Location $backendDir
try {
  mvn -q -DskipTests package
  if ($LASTEXITCODE -ne 0) { throw 'backend package failed' }
} finally {
  Pop-Location
}

if (-not $env:GITHUB_ACTIONS) {
  if (-not $env:ELECTRON_MIRROR) {
    $env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
  }
  if (-not $env:ELECTRON_BUILDER_BINARIES_MIRROR) {
    $env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
  }
}
$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'

Write-Output '==> [3/5] Extracting backend once & building EduPlay installer ...'
Push-Location $desktopDir
try {
  node scripts/extract-backend.js
  if ($LASTEXITCODE -ne 0) { throw 'backend extract failed' }
  npx electron-builder --win nsis
  if ($LASTEXITCODE -ne 0) { throw 'electron-builder (nsis) failed' }
} finally {
  Pop-Location
}

# Portable build goes to release-portable\ so it never clashes with the installer artifacts.
Write-Output '==> [4/5] Building portable folder (reusing extracted backend) ...'
Push-Location $desktopDir
try {
  npx electron-builder --win dir '-c.directories.output=release-portable'
  if ($LASTEXITCODE -ne 0) { throw 'electron-builder (dir) failed' }
  node scripts/rename-portable.js
  if ($LASTEXITCODE -ne 0) { throw 'rename-portable failed' }
} finally {
  Pop-Location
}

$pkg = Get-Content (Join-Path $desktopDir 'package.json') -Raw | ConvertFrom-Json
$releaseDir = Join-Path $desktopDir 'release'
$installer = Join-Path $releaseDir "EduPlay Setup $($pkg.version).exe"
# The folder name comes from package.json (portableDirName). rename-portable.js,
# which runs as part of npm run dist:portable, renames electron-builder's hard-coded
# "win-unpacked" output to this name and drops the portable-mode marker inside it.
$portableDir = Join-Path $desktopDir "release-portable\$($pkg.portableDirName)"

Write-Output ''
Write-Output "Done. Installer: $installer"
if (Test-Path -LiteralPath $portableDir) {
  Write-Output "Done. Portable folder: $portableDir"
  Write-Output '      (copy that folder to a USB drive to run)'
} else {
  Write-Output "Warning: portable folder not found at $portableDir"
}
