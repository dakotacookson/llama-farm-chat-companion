# Build the app with local mode bundled, for Windows (NSIS installer). Farm
# mode is unaffected; this adds the local Harness service (local\) and the
# local TUI to the installer.
#
#   powershell -ExecutionPolicy Bypass -File build-local.ps1 [-SkipSidecar] [-ServiceOnly]
#
# -ServiceOnly builds only the service download for releases:
#   local\build\release\llama-harness-service-windows-amd64.tar.gz (+ .sha256)
#
# Needs: Python 3.12 (py launcher or python on PATH), Go 1.22+, Node 20+.
# Writes build.status (RUNNING/OK/FAILED) next to this script and logs to
# build.log, so a scheduled task or SSH session can wait on it.
param([switch]$SkipSidecar, [switch]$ServiceOnly)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Farm = Join-Path $Root 'local'
$Desk = Join-Path $Root 'desktop'
$Status = Join-Path $Root 'build.status'
Set-Content -Path $Status -Value 'RUNNING' -Encoding ascii

function Step($msg) { Write-Host "`n== $msg" }
function Run($exe, [string[]]$argv) {
  & $exe @argv
  if ($LASTEXITCODE -ne 0) { throw "$exe $($argv -join ' ') failed with exit code $LASTEXITCODE" }
}

try {
  if (-not $SkipSidecar) {
    Step 'Python environment'
    $venvPy = Join-Path $Farm '.venv\Scripts\python.exe'
    if (-not (Test-Path $venvPy)) {
      if (Get-Command py -ErrorAction SilentlyContinue) { Run 'py' @('-3.12', '-m', 'venv', (Join-Path $Farm '.venv')) }
      else { Run 'python' @('-m', 'venv', (Join-Path $Farm '.venv')) }
    }
    Run $venvPy @('-m', 'pip', 'install', '-q', '--upgrade', 'pip')
    Run $venvPy @('-m', 'pip', 'install', '-q', '-r', (Join-Path $Farm 'requirements-dev.txt'))

    Step 'Local Harness service (PyInstaller)'
    Push-Location $Farm
    Remove-Item -Recurse -Force build\dist, build\work -ErrorAction SilentlyContinue
    & $venvPy packaging\build_catalogs.py --out build\catalogs
    if ($LASTEXITCODE -ne 0) { Write-Host '(no catalog snapshots; the app fetches them online)' }
    Run $venvPy @('packaging\license_inventory.py', '--out', 'build\licenses')
    Run $venvPy @('-m', 'PyInstaller', 'packaging\sidecar.spec', '--distpath', 'build\dist', '--workpath', 'build\work', '-y', '--log-level', 'WARN')
    Run (Join-Path $Farm 'build\dist\sidecar\llama-harness-service.exe') @('--selftest')
    Pop-Location
  }

  if ($ServiceOnly) {
    Step 'Local TUI (shipped inside the service download)'
    $tdir = Join-Path $Farm 'build\dist\sidecar\harness-local'
    New-Item -ItemType Directory -Force -Path $tdir | Out-Null
    Push-Location (Join-Path $Farm 'tui')
    $env:CGO_ENABLED = '0'
    Run 'go' @('build', '-trimpath', '-ldflags', '-s -w', '-o', (Join-Path $tdir 'harness-windows-amd64.exe'), '.')
    Pop-Location
    $tsha = (Get-FileHash -Algorithm SHA256 (Join-Path $tdir 'harness-windows-amd64.exe')).Hash.ToLower()
    [IO.File]::WriteAllText((Join-Path $tdir 'manifest.json'),
      "{`"tag`": `"local`", `"asset`": `"harness-windows-amd64.exe`", `"sha256`": `"$tsha`"}`n")

    Step 'Service download'
    $rel = Join-Path $Farm 'build\release'
    New-Item -ItemType Directory -Force -Path $rel | Out-Null
    $out = Join-Path $rel 'llama-harness-service-windows-amd64.tar.gz'
    $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
    Run $tar @('-czf', $out, '-C', (Join-Path $Farm 'build\dist\sidecar'), '.')
    $osha = (Get-FileHash -Algorithm SHA256 $out).Hash.ToLower()
    [IO.File]::WriteAllText("$out.sha256", "$osha  llama-harness-service-windows-amd64.tar.gz`n")
    Get-Item $out, "$out.sha256" | ForEach-Object { Write-Host $_.FullName }
    Set-Content -Path $Status -Value 'OK' -Encoding ascii
    exit 0
  }

  Step 'Local TUI (lrf in local mode)'
  $hdir = Join-Path $Desk 'resources\harness-local'
  New-Item -ItemType Directory -Force -Path $hdir | Out-Null
  $asset = 'harness-windows-amd64.exe'
  Push-Location (Join-Path $Farm 'tui')
  $env:CGO_ENABLED = '0'
  Run 'go' @('build', '-trimpath', '-ldflags', '-s -w', '-o', (Join-Path $hdir $asset), '.')
  Pop-Location
  $sha = (Get-FileHash -Algorithm SHA256 (Join-Path $hdir $asset)).Hash.ToLower()
  # no BOM: the app parses this with JSON.parse
  [IO.File]::WriteAllText((Join-Path $hdir 'manifest.json'),
    "{`"tag`": `"local`", `"asset`": `"$asset`", `"sha256`": `"$sha`"}`n")

  Step 'Desktop app'
  Push-Location $Desk
  Run 'node' @('scripts\stage-sidecar.js', '--from', (Join-Path $Farm 'build\dist\sidecar'))
  if (-not (Test-Path 'node_modules')) { Run 'npm.cmd' @('ci', '--no-audit', '--no-fund') }
  $env:LLAMA_LOCAL_BUILD = '1'
  Run 'npx.cmd' @('electron-builder', '--config', 'electron-builder.config.js', '--win', 'nsis', '--publish', 'never')
  Pop-Location

  Step 'Packaged sidecar selftest'
  $packaged = Join-Path $Desk 'dist\win-unpacked\resources\sidecar\llama-harness-service.exe'
  Run $packaged @('--selftest')

  Get-ChildItem (Join-Path $Desk 'dist') -Filter '*-setup.exe' | ForEach-Object { Write-Host $_.FullName }
  Set-Content -Path $Status -Value 'OK' -Encoding ascii
} catch {
  Write-Host "BUILD FAILED: $_"
  Set-Content -Path $Status -Value 'FAILED' -Encoding ascii
  exit 1
}
