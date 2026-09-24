Unicode true
!include MUI2.nsh
Name "Cavalry Desktop"
OutFile "${OUTPUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\Cavalry"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Cavalry Desktop"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Cavalry.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Cavalry"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Cavalry Desktop"
  SetShellVarContext current
  IfFileExists "$INSTDIR\Cavalry.exe" 0 copy_files
  DetailPrint "Stopping Cavalry…"
  ExecWait '"$INSTDIR\Cavalry.exe" --shutdown-for-setup' $0
  StrCmp $0 0 remove_old
  MessageBox MB_OK|MB_ICONSTOP "Close Cavalry before installing this update."
  Abort
  remove_old:
  ; Fixed program directory only. User data lives outside the installation.
  GetFullPathName $0 "$INSTDIR"
  GetFullPathName $1 "$LOCALAPPDATA\Programs\Cavalry"
  StrCmp $0 $1 0 invalid_path
  RMDir /r "$INSTDIR"
  copy_files:
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD_DIR}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Cavalry.exe"
  CreateShortcut "$DESKTOP\Cavalry.lnk" "$INSTDIR\Cavalry.exe"
  CreateDirectory "$SMPROGRAMS\Cavalry"
  CreateShortcut "$SMPROGRAMS\Cavalry\Cavalry.lnk" "$INSTDIR\Cavalry.exe"
  CreateShortcut "$SMPROGRAMS\Cavalry\Uninstall Cavalry.lnk" "$INSTDIR\Uninstall Cavalry.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CavalryDesktop" "DisplayName" "Cavalry Desktop"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CavalryDesktop" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CavalryDesktop" "Publisher" "Cavalry"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CavalryDesktop" "DisplayIcon" "$INSTDIR\Cavalry.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CavalryDesktop" "UninstallString" '$\"$INSTDIR\Uninstall Cavalry.exe$\"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CavalryDesktop" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CavalryDesktop" "NoRepair" 1
  WriteRegStr HKCU "Software\Classes\cavalry-desktop" "" "URL:Cavalry Desktop"
  WriteRegStr HKCU "Software\Classes\cavalry-desktop" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\cavalry-desktop\shell\open\command" "" '$\"$INSTDIR\Cavalry.exe$\" $\"%1$\"'
  Goto installed
  invalid_path:
  MessageBox MB_OK|MB_ICONSTOP "Unexpected installation directory."
  Abort
  installed:
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  MessageBox MB_YESNO|MB_ICONEXCLAMATION "Delete Cavalry Desktop and all its managed local files? This includes connections, settings, local projects, imported media and renders. This cannot be undone. Data on your Cavalry server is preserved." IDYES remove_cavalry
  Abort
  remove_cavalry:
  ExecWait '"$INSTDIR\Cavalry.exe" --shutdown-for-setup' $0
  StrCmp $0 0 cleanup
  MessageBox MB_OK|MB_ICONSTOP "Close Cavalry and retry."
  Abort
  cleanup:
  ExecWait '"$INSTDIR\Cavalry.exe" --uninstall-cleanup' $0
  StrCmp $0 0 delete_program
  MessageBox MB_OK|MB_ICONSTOP "Some Cavalry files could not be removed. Check folder permissions, then retry."
  Abort
  delete_program:
  GetFullPathName $0 "$INSTDIR"
  GetFullPathName $1 "$LOCALAPPDATA\Programs\Cavalry"
  StrCmp $0 $1 0 unsafe_path
  SetOutPath "$TEMP"
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\Cavalry.lnk"
  RMDir /r "$SMPROGRAMS\Cavalry"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CavalryDesktop"
  DeleteRegKey HKCU "Software\Classes\cavalry-desktop"
  Goto removed
  unsafe_path:
  MessageBox MB_OK|MB_ICONSTOP "Unexpected installation directory."
  Abort
  removed:
SectionEnd
