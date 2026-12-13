<#
.SYNOPSIS
  Build the Snowlight City Blender assets (GLB files and preview PNGs) on this laptop.

.DESCRIPTION
  1. Refuses to run unless git is on the development branch.
  2. Finds blender.exe (-Blender, then the BLENDER environment variable, then the usual folders).
  3. Runs blender/build_all.py in the background and prints a summary.
  4. Prints the exact git commands to commit and push ONLY the generated files.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File blender\build.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File blender\build.ps1 -Only pipeline_test
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File blender\build.ps1 -NoPreview
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File blender\build.ps1 -Blender "D:\Blender 5.3\blender.exe"
#>
[CmdletBinding()]
param(
    [string]$Only = "",
    [string]$Blender = "",
    [switch]$NoPreview
)

# Native programs (git, blender) report problems through exit codes, which are checked below.
# "Continue" stops Windows PowerShell 5.1 from turning their stderr output into fatal errors.
$ErrorActionPreference = "Continue"

$DevBranch = "claude/compassionate-sagan-xpx6ti"
$RepoRoot = Split-Path -Parent $PSScriptRoot

function Stop-Build([string]$Message) {
    Write-Host ""
    Write-Host "STOPPED: $Message" -ForegroundColor Red
    exit 1
}

Set-Location -LiteralPath $RepoRoot
Write-Host "Snowlight City asset build" -ForegroundColor Cyan
Write-Host "Repository: $RepoRoot"

# --- 1. Branch guard -----------------------------------------------------------------------------
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Stop-Build "git was not found. Install Git for Windows, then try again."
}
$branchOutput = & git rev-parse --abbrev-ref HEAD 2>&1
if ($LASTEXITCODE -ne 0) {
    Stop-Build "This folder is not a git checkout of Snowlight-City."
}
$branch = ("$branchOutput").Trim()
if ($branch -ne $DevBranch) {
    Stop-Build "git is on branch '$branch'. Switch first:  git switch $DevBranch"
}
Write-Host "Branch: $branch (ok)"

# --- 2. Find Blender ------------------------------------------------------------------------------
function Find-Blender {
    if ($Blender) {
        if (Test-Path -LiteralPath $Blender -PathType Leaf) { return (Resolve-Path -LiteralPath $Blender).Path }
        Stop-Build "-Blender points to '$Blender', which does not exist."
    }
    if ($env:BLENDER) {
        if (Test-Path -LiteralPath $env:BLENDER -PathType Leaf) { return (Resolve-Path -LiteralPath $env:BLENDER).Path }
        Write-Host "Note: the BLENDER environment variable points to a missing file; searching instead." -ForegroundColor Yellow
    }
    $default = Join-Path $env:ProgramFiles "Blender Foundation\Blender 5.3\blender.exe"
    if (Test-Path -LiteralPath $default -PathType Leaf) { return $default }

    $roots = @(
        (Join-Path $env:ProgramFiles "Blender Foundation"),
        (Join-Path $env:LOCALAPPDATA "Programs\Blender Foundation")
    )
    if (${env:ProgramFiles(x86)}) { $roots += (Join-Path ${env:ProgramFiles(x86)} "Blender Foundation") }
    foreach ($root in $roots) {
        if (-not (Test-Path -LiteralPath $root)) { continue }
        $found = @(Get-ChildItem -LiteralPath $root -Filter "blender.exe" -Recurse -ErrorAction SilentlyContinue)
        $preferred = @($found | Where-Object { $_.FullName -match "5\.3" })
        if ($preferred.Count -gt 0) { return $preferred[0].FullName }
        if ($found.Count -gt 0) { return ($found | Sort-Object FullName -Descending | Select-Object -First 1).FullName }
    }
    if (${env:ProgramFiles(x86)}) {
        $steam = Join-Path ${env:ProgramFiles(x86)} "Steam\steamapps\common\Blender\blender.exe"
        if (Test-Path -LiteralPath $steam -PathType Leaf) { return $steam }
    }
    $command = Get-Command blender -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    return $null
}

$blenderExe = Find-Blender
if (-not $blenderExe) {
    Stop-Build "blender.exe was not found. Run again with -Blender ""C:\path\to\blender.exe"" or set the BLENDER environment variable."
}
Write-Host "Blender: $blenderExe"
$versionOutput = & $blenderExe --version 2>&1
$versionLine = @($versionOutput | ForEach-Object { "$_" } | Where-Object { $_ -match "^Blender \d" }) | Select-Object -First 1
if (-not $versionLine) { $versionLine = "(version not reported)" }
Write-Host "Version: $versionLine"
if ($versionLine -notmatch "^Blender 5\.3\.") {
    Write-Host "Warning: these scripts target Blender 5.3.x. Building anyway; the log will say if anything fails." -ForegroundColor Yellow
}

# --- 3. Build -------------------------------------------------------------------------------------
$buildArgs = @("--out", "blender/export", "--previews", "blender/previews")
if ($Only) { $buildArgs += @("--only", $Only) }
if ($NoPreview) { $buildArgs += "--no-preview" }
$blenderArgs = @("--background", "--factory-startup", "--python-exit-code", "1", "--python", "blender/build_all.py", "--") + $buildArgs

Write-Host ""
Write-Host "Running: blender $($blenderArgs -join ' ')" -ForegroundColor Cyan
Write-Host "(Preview renders use the CPU and can take a minute or two per asset.)"
Write-Host ""
$started = Get-Date
& $blenderExe @blenderArgs
$exitCode = $LASTEXITCODE
$seconds = [int]((Get-Date) - $started).TotalSeconds

# --- 4. Summary -----------------------------------------------------------------------------------
Write-Host ""
Write-Host "==================== summary ====================" -ForegroundColor Cyan
if (Test-Path -LiteralPath "blender\export") {
    Get-ChildItem -LiteralPath "blender\export" -Filter "*.glb" | ForEach-Object {
        Write-Host ("  glb      {0,-34} {1,10:N1} kB" -f $_.Name, ($_.Length / 1KB))
    }
}
if (Test-Path -LiteralPath "blender\previews") {
    Get-ChildItem -LiteralPath "blender\previews" -Filter "*.png" | ForEach-Object {
        Write-Host ("  preview  {0,-34} {1,10:N1} kB" -f $_.Name, ($_.Length / 1KB))
    }
}
if (Test-Path -LiteralPath "blender\build_log.txt") {
    Write-Host ""
    Write-Host "Last lines of blender\build_log.txt:"
    Get-Content -LiteralPath "blender\build_log.txt" -Tail 12 | ForEach-Object { Write-Host "  $_" }
}
Write-Host ""
Write-Host "Changed generated files:"
& git status --short -- blender/export blender/previews blender/build_log.txt
Write-Host ""

if ($exitCode -eq 0) {
    Write-Host "BUILD OK in $seconds s." -ForegroundColor Green
    $message = "assets: Blender build"
} else {
    Write-Host "BUILD FAILED (exit code $exitCode) after $seconds s. Details are in blender\build_log.txt." -ForegroundColor Red
    Write-Host "Push it anyway: the log is how Claude sees what went wrong." -ForegroundColor Yellow
    $message = "assets: failed Blender build (log for Claude)"
}
Write-Host ""
Write-Host "Next, commit and push ONLY the generated files (copy one line at a time):" -ForegroundColor Cyan
Write-Host "  git add blender/export blender/previews blender/build_log.txt"
Write-Host "  git commit -m ""$message"""
Write-Host "  git fetch origin $DevBranch"
Write-Host "  git merge --no-edit origin/$DevBranch"
Write-Host "  git push origin $DevBranch"
Write-Host "Never use --force and never push to main. If the merge reports a conflict, stop and tell Claude."
exit $exitCode
