# One round of the X watcher: the logged-out check, then the logged-in canary.
# The hourly task runs this. It logs every result to .state\watch.log and shows a
# Windows notification when a check fails, once per distinct failure (the same
# failure is not announced again every hour; a pass clears it).
#   powershell -ExecutionPolicy Bypass -File scripts\watch\run.ps1 [-Node C:\path\node.exe] [-NoCanary] [-Force]
# Keep this file ASCII: Windows PowerShell 5.1 reads it as ANSI.
param(
  [string]$Node = 'node',
  [switch]$NoCanary,
  [switch]$Force
)

$watch = $PSScriptRoot
$repo = (Resolve-Path (Join-Path $watch '..\..')).Path
$state = if ($env:BBX_WATCH_STATE) { $env:BBX_WATCH_STATE } else { Join-Path $watch '.state' }
New-Item -ItemType Directory -Force -Path $state | Out-Null
$log = Join-Path $state 'watch.log'
$alertedFile = Join-Path $state 'alerted.json'
Set-Location $repo

if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) { Move-Item -Force $log "$log.1" }

$alerted = @{}
if (Test-Path $alertedFile) {
  (Get-Content $alertedFile -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $alerted[$_.Name] = $_.Value }
}

function Invoke-Check([string]$Name, [string]$Script) {
  $extra = @()
  if ($Force) { $extra += '--force' }
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $output = (& $Node (Join-Path $watch $Script) @extra 2>&1 | ForEach-Object { "$_" }) -join "`n"
  $code = $LASTEXITCODE
  $ErrorActionPreference = $previous
  Add-Content -Path $log -Encoding UTF8 -Value "=== $(Get-Date -Format s) $Name exit $code`n$output`n"
  return @{ Code = $code; Output = $output }
}

# What makes two failures the same one: their report lines, without counts or times.
function Get-Signature([string]$Output) {
  $lines = $Output -split "`n" | Where-Object { $_ -match '^\s+- |^FAIL|^The canary profile|^No built|^Chromium|^The check' }
  (($lines | ForEach-Object { $_ -replace '\d+', '#' }) -join "`n").Trim()
}

function Send-Alert([string]$Name, [string]$Title, [string]$Output, [string]$Report) {
  $signature = Get-Signature $Output
  if (-not $signature) { $signature = $Output.Trim() }
  if ($alerted[$Name] -eq $signature) { return }
  $alerted[$Name] = $signature
  $first = ($signature -split "`n" | Select-Object -First 2) -join ' / '
  $first = $first -replace '^\s*-\s*', '' -replace '^FAIL\s*', ''
  if ($first.Length -gt 180) { $first = $first.Substring(0, 177) + '...' }
  $notify = @{ Title = $Title; Message = $first }
  if ($Report -and (Test-Path $Report)) { $notify.OpenPath = $Report }
  & (Join-Path $watch 'notify.ps1') @notify
}

# 1. Logged out: exit 1 is a change X made, 2 is x.com unreachable (offline: logged only).
$result = Invoke-Check 'x-logged-out' 'x-logged-out.mjs'
switch ($result.Code) {
  0 { $alerted.Remove('x-logged-out') }
  1 { Send-Alert 'x-logged-out' 'X changed something Better Bookmarks uses' $result.Output (Join-Path $state 'x-report.txt') }
}

# 2. Logged in: exit 1 is broken, 2 could not run, 3 not signed in.
if (-not $NoCanary) {
  $result = Invoke-Check 'canary' 'canary.mjs'
  $report = Join-Path $state 'canary-report.txt'
  switch ($result.Code) {
    0 { $alerted.Remove('canary') }
    1 { Send-Alert 'canary' 'Better Bookmarks canary failed on x.com' $result.Output $report }
    2 { Send-Alert 'canary' 'Better Bookmarks canary could not run' $result.Output $report }
    3 { Send-Alert 'canary' 'Canary profile is not signed in to X' $result.Output $report }
  }
}

$alerted | ConvertTo-Json | Set-Content -Path $alertedFile -Encoding UTF8
