#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Install this Antigravity Swarm plugin globally (~/.gemini/config/plugins/<slug>)
  or scoped to a single workspace (<Workspace>/.agents/plugins/<slug>).
  -Target claude-code|codex|gemini-cli|all installs the generated bundle for another host CLI instead
  (delegates to scripts/install.mjs; see README "Multi-host").
#>
param(
  [string]$Workspace = "",
  [string]$Target = "antigravity",
  [switch]$SkipTests = $false
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$PluginSrc = Join-Path $RepoRoot "plugin"
$Manifest = Get-Content (Join-Path $PluginSrc "plugin.json") -Raw | ConvertFrom-Json
$Slug = $Manifest.name

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js (>= 20) is required to run hooks and validation."
}

if ($Target -ne "antigravity") {
  $InstallArgs = @((Join-Path $RepoRoot "scripts\install.mjs"), "--host", $Target)
  if ($Workspace) { $InstallArgs += @("--workspace", $Workspace) }
  & node @InstallArgs
  exit $LASTEXITCODE
}

Write-Host "==> [1/3] Validating Antigravity plugin spec for '$Slug'..." -ForegroundColor Cyan
& node (Join-Path $RepoRoot "scripts\validate-plugin.mjs") --plugin $PluginSrc
if ($LASTEXITCODE -ne 0) { throw "Plugin validation failed." }

if ($Workspace) {
  $DestBase = Join-Path (Resolve-Path $Workspace) ".agents\plugins"
  $ScopeLabel = "workspace ($Workspace)"
} else {
  $HomeDir = if ($env:USERPROFILE) { $env:USERPROFILE } else { $HOME }
  $DestBase = Join-Path $HomeDir ".gemini\config\plugins"
  $ScopeLabel = "global (~/.gemini/config/plugins)"
}

$PluginDest = Join-Path $DestBase $Slug
Write-Host "==> [2/3] Deploying plugin to $PluginDest ($ScopeLabel)..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $DestBase | Out-Null
if (Test-Path $PluginDest) { Remove-Item -Recurse -Force $PluginDest }
Copy-Item -Recurse -Force $PluginSrc $PluginDest

if (-not $Workspace) {
  & node (Join-Path $RepoRoot "scripts\install.mjs") --write-antigravity-receipt $PluginDest
  if ($LASTEXITCODE -ne 0) { throw "Failed to write Antigravity global install receipt." }
}

if (-not $SkipTests -and $env:APS_INSTALL_SKIP_TESTS -ne "1" -and -not $env:NODE_TEST_CONTEXT) {
  Write-Host "==> [3/3] Running automated hook & coexistence test suite..." -ForegroundColor Cyan
  Push-Location $RepoRoot
  try {
    & node --test --test-concurrency=1 tests/*.test.mjs
    if ($LASTEXITCODE -ne 0) { throw "Tests failed." }
  } finally {
    Pop-Location
  }
} else {
  Write-Host "==> [3/3] Skipping nested test suite (-SkipTests / APS_INSTALL_SKIP_TESTS / NODE_TEST_CONTEXT)." -ForegroundColor DarkGray
}

Write-Host "`nSUCCESS! Installed Antigravity Swarm plugin '$Slug' -> $PluginDest" -ForegroundColor Green
Write-Host "Preserved ~/.accept-paper-swarm/styles and ~/.accept-paper-swarm/diagnostics across installs/upgrades." -ForegroundColor Cyan
Write-Host "Tip: Antigravity loads plugins automatically on your next turn. Launch with: /swarm 启动 $Slug ..." -ForegroundColor Yellow
