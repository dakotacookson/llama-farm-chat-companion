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
