# Stops everything that holds the app's files, before an install, upgrade or
# uninstall (run by build/installer.nsh customCheckAppRunning, which replaces
# electron-builder's own "is the app running" check).
#
#   - anything running from the install folder: the app window(s) and the
#     local Harness service (resources\sidecar), which outlives the window
#   - the terminal apps in %LOCALAPPDATA%\Programs\Harness (lrf, harness,
#     harness-local): an open local TUI restarts the service it lost
#   - a downloaded local service (%APPDATA%\Llama Harness\service\...) and the
#     old separate Llama Harness app
#
# Uses Win32_Process.ExecutablePath: the installer is 32-bit, and from a
# 32-bit PowerShell Get-Process returns no Path for 64-bit processes, so a
# Path filter silently matched nothing. Exit 0 when nothing is left, 1
# otherwise (the installer then asks the user to close it and retry).
# -List only prints what it would stop.
param([Parameter(Mandatory = $true)][string]$InstDir, [switch]$List)
$ErrorActionPreference = 'SilentlyContinue'

function Under([string]$path, [string]$dir) {
  if (-not $path -or -not $dir) { return $false }
  return $path.StartsWith($dir.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)
}

$tuiDir = Join-Path $env:LOCALAPPDATA 'Programs\Harness'
$svcDir = Join-Path $env:APPDATA 'Llama Harness\service'
$oldApp = Join-Path $env:LOCALAPPDATA 'Programs\Llama Harness'
$self = $PID

function Find-Holders {
  Get-CimInstance Win32_Process | Where-Object {
    $p = $_.ExecutablePath
    $_.ProcessId -ne $self -and $p -and (
      (Under $p $InstDir) -or
      ((Under $p $tuiDir) -and ($_.Name -match '^(lrf|harness|harness-local)\.exe$')) -or
      ((Under $p $svcDir) -and ($_.Name -eq 'llama-harness-service.exe')) -or
      (Under $p $oldApp))
  }
}

if ($List) {
  Find-Holders | ForEach-Object { Write-Host "$($_.Name) ($($_.ProcessId)) $($_.ExecutablePath)" }
  exit 0
}

for ($i = 0; $i -lt 20; $i++) {
  $procs = @(Find-Holders)
  if ($procs.Count -eq 0) {
    if ($i -gt 0) { Write-Host 'Closed.' }
    exit 0
  }
  foreach ($p in $procs) {
    if ($i -eq 0) { Write-Host "Closing $($p.Name) ($($p.ProcessId))" }
    Stop-Process -Id $p.ProcessId -Force
  }
  Start-Sleep -Milliseconds 500
}
$left = @(Find-Holders)
foreach ($p in $left) { Write-Host "Still running: $($p.Name) ($($p.ProcessId)) $($p.ExecutablePath)" }
if ($left.Count -eq 0) { exit 0 }
exit 1
