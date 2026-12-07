; Llama Farm Harness - NSIS customizations (electron-builder `nsis.include`).

; Show the real install/uninstall log instead of only a progress bar.
; These are installer attributes: they must sit at top level (customHeader),
; not inside .onInit (customInit), where NSIS rejects them.
!macro customHeader
  ShowInstDetails show
  ShowUninstDetails show
!macroend

; The bundled local Harness sidecar (resources\sidecar\llama-farm.exe) is
; started detached and outlives the window. electron-builder only closes the
; main exe, so a running sidecar keeps its files locked: the upgrade then
; half-fails and the app re-attaches to the old sidecar (old UI). Stop only the
; copy bundled in an app install (resources\sidecar) - never a farm server or a
; dev checkout someone runs elsewhere.
!macro _stopLocalHarness
  DetailPrint "Stopping the local Harness sidecar if it is running..."
  nsExec::ExecToLog `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-Process -Name llama-farm -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like '*\resources\sidecar\llama-farm.exe' } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800"`
  Pop $0
!macroend

; An open app window locks its own files too: an upgrade run while it was
; open finished "successfully" yet left the old build in place. Close the
; installed app (only the copy in an install folder) before copying files.
!macro _stopApp
  DetailPrint "Closing Llama Farm Harness if it is open..."
  nsExec::ExecToLog `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-Process -Name 'Llama Farm Harness' -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like '*\Llama Farm Harness\Llama Farm Harness.exe' } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800"`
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
