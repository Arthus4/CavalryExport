; Drain the previous companion before replacing its program files.
!macro customCheckAppRunning
  IfFileExists "$INSTDIR\Cavalry.exe" 0 cloud_not_running
  ExecWait '"$INSTDIR\Cavalry.exe" --shutdown-for-setup' $0
  !insertmacro IS_POWERSHELL_AVAILABLE
  StrCpy $R1 0
  cloud_wait:
    !insertmacro FIND_PROCESS "Cavalry.exe" $R0
    ${if} $R0 != 0
      Goto cloud_not_running
    ${endif}
    Sleep 1000
    IntOp $R1 $R1 + 1
    ${if} $R1 < 30
      Goto cloud_wait
    ${endif}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "CavalryExport Desktop is finishing its transfers. Wait, then retry." IDRETRY cloud_wait
    Abort
  cloud_not_running:
!macroend

!macro customInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\RunOnce" "CavalrySetup"
!macroend

; Uninstall the application, never the user's synchronized media or historical Hermes data.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\Cavalry.exe" --uninstall-cleanup' $0
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\RunOnce" "CavalrySetup"
    ReadRegStr $0 HKCU "Software\Classes\cavalry-desktop\shell\open\command" ""
    ${if} $0 == '$\"$INSTDIR\Cavalry.exe$\" $\"%1$\"'
      DeleteRegKey HKCU "Software\Classes\cavalry-desktop"
    ${endif}
  ${endif}
!macroend
