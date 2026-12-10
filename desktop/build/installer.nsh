; Llama Farm Harness - NSIS customizations (electron-builder `nsis.include`).
; The wizard itself (license, just me / all users, install folder) comes from
; package.json build.nsis: oneClick false, allowToChangeInstallationDirectory.

; Show the real install/uninstall log instead of only a progress bar.
; These are installer attributes: they must sit at top level (customHeader),
; not inside .onInit (customInit), where NSIS rejects them.
!macro customHeader
  ShowInstDetails show
  ShowUninstDetails show
!macroend

; 64-bit PowerShell: the installer is 32-bit, and a 32-bit PowerShell cannot
; read 64-bit processes' paths (Get-Process .Path is empty), so path filters
; silently matched nothing and nothing was closed.
!macro _ps64 _VAR
  ${If} ${FileExists} "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
    StrCpy ${_VAR} "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
  ${Else}
    StrCpy ${_VAR} "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"
  ${EndIf}
!macroend

; Replaces electron-builder's "is the app running" check (install, upgrade
; and uninstall). build/stop-app.ps1 stops everything that holds the app's
; files: the app window, the local Harness service (it outlives the window),
; and open lrf/harness terminals (a local TUI restarts a lost service). Only
; if something survives does it ask the user to close it and retry.
!macro customCheckAppRunning
  InitPluginsDir
  File "/oname=$PLUGINSDIR\stop-app.ps1" "${BUILD_RESOURCES_DIR}\stop-app.ps1"
  !insertmacro _ps64 $R9
  _lfh_stop_retry:
  DetailPrint "Closing Llama Farm Harness, its local service and terminals..."
  nsExec::ExecToLog `"$R9" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\stop-app.ps1" -InstDir "$INSTDIR"`
  Pop $R8
  ${If} $R8 != 0
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Llama Farm Harness (or an lrf terminal) is still running and could not be closed.$\r$\n$\r$\nClose it, then press Retry." /SD IDCANCEL IDRETRY _lfh_stop_retry
    Quit
  ${EndIf}
!macroend

; Terminal commands (lrf, harness, harness-local in
; %LOCALAPPDATA%\Programs\Harness): installed/overwritten with this version
; after the files are copied (resources\tui-setup.ps1).
!macro customInstall
  DetailPrint "Installing the terminal commands (lrf)..."
  !insertmacro _ps64 $R9
  nsExec::ExecToLog `"$R9" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\tui-setup.ps1" -Resources "$INSTDIR\resources"`
  Pop $0
!macroend

; ...and deleted on a real uninstall (not when an upgrade runs the old
; uninstaller: the new install puts them straight back). Inline: the app's
; files are already gone at this point.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DetailPrint "Removing the terminal commands (lrf)..."
    !insertmacro _ps64 $R9
    nsExec::ExecToLog `"$R9" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$d = $$env:LOCALAPPDATA + '\Programs\Harness'; foreach ($$f in 'lrf.exe','lrf.cmd','harness.exe','harness-local.exe') { Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $$d $$f) }; Get-ChildItem $$d -Filter 'lrf.exe.old-*' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue; if (-not (Get-ChildItem $$d -ErrorAction SilentlyContinue)) { Remove-Item $$d -ErrorAction SilentlyContinue }; $$p = [Environment]::GetEnvironmentVariable('Path','User'); if ($$p) { [Environment]::SetEnvironmentVariable('Path', (($$p -split ';' | Where-Object { $$_ -and $$_.TrimEnd('\') -ne $$d }) -join ';'), 'User') }"`
    Pop $0
  ${endIf}
!macroend
