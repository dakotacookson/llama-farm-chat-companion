# Installs the terminal commands for Llama Farm Harness (run by the NSIS
# installer after it copies the app; see build/installer.nsh).
#
#   %LOCALAPPDATA%\Programs\Harness\
#     lrf.exe            the one command; follows the app's mode (farm | local)
#     harness-local.exe  the local-mode TUI (lrf is a copy of it: it reads
#                        mode.json and runs harness.exe in farm mode)
#     harness.exe        the farm TUI, when this build bundles one (otherwise
#                        the app installs it in farm mode)
#
# Overwrites this version's copies (closing TUIs running from that folder,
# since a running exe is locked), removes the stale lrf.cmd shim, adds the
# folder to the user PATH, and removes the old separate Llama Harness app's
# commands (llama-harness / lh), which lrf replaces.
param([Parameter(Mandatory = $true)][string]$Resources)
$ErrorActionPreference = 'Continue'

$dir = Join-Path $env:LOCALAPPDATA 'Programs\Harness'
$local = Join-Path $Resources 'harness-local\harness-windows-amd64.exe'
$farm = Join-Path $Resources 'harness\harness-windows-amd64.exe'

function Remove-FromUserPath([string]$d) {
  $p = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (-not $p) { return }
  $parts = $p -split ';' | Where-Object { $_ -and ($_.TrimEnd('\') -ne $d.TrimEnd('\')) }
  [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')
}

# Win32_Process.ExecutablePath, not Get-Process .Path: from a 32-bit
# PowerShell the latter is empty for 64-bit processes.
function Stop-From([string]$d, [string[]]$names) {
  $want = $names | ForEach-Object { $_.ToLower() + '.exe' }
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -and $want -contains $_.Name.ToLower() -and
      $_.ExecutablePath.StartsWith($d + '\', [StringComparison]::OrdinalIgnoreCase) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

if ((Test-Path $local) -or (Test-Path $farm)) {
  Write-Host "Installing the terminal commands in $dir"
  Stop-From $dir @('lrf', 'harness', 'harness-local')
  Start-Sleep -Milliseconds 500
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  Get-ChildItem $dir -Filter 'lrf.exe.old-*' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
  if (Test-Path $farm) { Copy-Item -Force $farm (Join-Path $dir 'harness.exe') }
  $lrfSource = $farm
  if (Test-Path $local) {
    Copy-Item -Force $local (Join-Path $dir 'harness-local.exe')
    $lrfSource = $local
  }
  $lrf = Join-Path $dir 'lrf.exe'
  try {
    Copy-Item -Force $lrfSource $lrf -ErrorAction Stop
  } catch {
    # still locked: move the old one aside (allowed for a running exe)
    Rename-Item -Force $lrf ("lrf.exe.old-" + [DateTimeOffset]::Now.ToUnixTimeSeconds()) -ErrorAction SilentlyContinue
    Copy-Item -Force $lrfSource $lrf
  }
  Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $dir 'lrf.cmd')
  $p = [Environment]::GetEnvironmentVariable('Path', 'User'); if ($null -eq $p) { $p = '' }
  $parts = $p -split ';' | Where-Object { $_ -ne '' }
  if ($parts -notcontains $dir) { [Environment]::SetEnvironmentVariable('Path', (($parts + $dir) -join ';'), 'User') }
}

# the old separate Llama Harness app's TUI (llama-harness.exe / lh.exe)
$old = Join-Path $env:LOCALAPPDATA 'Programs\LlamaHarness'
if (Test-Path $old) {
  Write-Host "Removing the old Llama Harness terminal commands in $old"
  Stop-From $old @('lh', 'llama-harness')
  Start-Sleep -Milliseconds 300
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $old
  Remove-FromUserPath $old
}
exit 0
