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

; An open app window locks its own files: an upgrade run while it was open
; could report success yet leave the old build in place. Close the app
; (only processes running "Llama Farm Harness.exe") before copying files.
!macro _stopApp
  DetailPrint "Closing Llama Farm Harness if it is open..."
  nsExec::ExecToLog `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-Process -Name 'Llama Farm Harness' -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like '*\Llama Farm Harness.exe' } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800"`
  Pop $0
!macroend

; Local mode's Harness service (resources\sidecar\llama-harness-service.exe)
; is started detached and outlives the window, so it keeps its files locked
; and the upgrade stalls. Stop only the copy bundled in an app install (this
; app, or the earlier separate "Llama Harness" app) - never a farm server or
; a dev checkout. The old separate app's window is closed too.
!macro _stopLocalHarness
  DetailPrint "Stopping the local Harness service if it is running..."
  nsExec::ExecToLog `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-Process -Name llama-harness-service -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like '*\Llama Farm Harness\resources\sidecar\llama-harness-service.exe' -or $$_.Path -like '*\Llama Harness\resources\sidecar\llama-harness-service.exe' -or $$_.Path -like '*\Llama Harness\service\*\llama-harness-service.exe' } | Stop-Process -Force -ErrorAction SilentlyContinue; Get-Process -Name 'Llama Harness' -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like '*\Llama Harness\Llama Harness.exe' } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800"`
  Pop $0
!macroend

!macro customInit
  !insertmacro _stopApp
  !insertmacro _stopLocalHarness
!macroend

!macro customUnInit
  !insertmacro _stopApp
  !insertmacro _stopLocalHarness
!macroend

; Terminal commands (lrf, harness, harness-local in
; %LOCALAPPDATA%\Programs\Harness): installed/overwritten with this version
; after the files are copied (resources\tui-setup.ps1).
!macro customInstall
  DetailPrint "Installing the terminal commands (lrf)..."
  nsExec::ExecToLog `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\tui-setup.ps1" -Resources "$INSTDIR\resources"`
  Pop $0
!macroend

; ...and deleted on a real uninstall (not when an upgrade runs the old
; uninstaller: the new install puts them straight back). Inline: the app's
; files are already gone at this point.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DetailPrint "Removing the terminal commands (lrf)..."
    nsExec::ExecToLog `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$d = $$env:LOCALAPPDATA + '\Programs\Harness'; Get-Process -Name lrf,harness,harness-local -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like ($$d + '\*') } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 500; foreach ($$f in 'lrf.exe','lrf.cmd','harness.exe','harness-local.exe') { Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $$d $$f) }; Get-ChildItem $$d -Filter 'lrf.exe.old-*' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue; if (-not (Get-ChildItem $$d -ErrorAction SilentlyContinue)) { Remove-Item $$d -ErrorAction SilentlyContinue }; $$p = [Environment]::GetEnvironmentVariable('Path','User'); if ($$p) { [Environment]::SetEnvironmentVariable('Path', (($$p -split ';' | Where-Object { $$_ -and $$_.TrimEnd('\') -ne $$d }) -join ';'), 'User') }"`
    Pop $0
  ${endIf}
!macroend
