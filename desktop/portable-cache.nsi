; Custom portable launcher: no installation wizard, shortcuts or uninstaller.
; CACHE_ID is unique to this build. Never reuse or remove another build's cache.
!include "common.nsh"
!include "extractAppPackage.nsh"
RequestExecutionLevel user
CRCCheck on
WindowIcon on
AutoCloseWindow true
Caption "Cavalry"
ShowInstDetails nevershow
InstProgressFlags smooth
Page instfiles
Var cacheMutex

Function .onInit
  !insertmacro check64BitAndSetRegView
  StrCpy $INSTDIR "$LOCALAPPDATA\Cavalry\Runtime\${CACHE_ID}"
  IfFileExists "$INSTDIR\ready" 0 firstLaunch
  IfFileExists "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 firstLaunch
  IfFileExists "$INSTDIR\resources\app.asar" 0 firstLaunch
  SetSilent silent
  firstLaunch:
FunctionEnd

Section
  DetailPrint "Preparing Cavalry. This is only needed on the first launch of this version."
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\CavalryRuntime-${CACHE_ID}") p.r1'
  StrCpy $cacheMutex $1
  StrCmp $cacheMutex 0 failed
  System::Call 'kernel32::WaitForSingleObject(p r1, i 120000) i.r2'
  StrCmp $2 0 locked
  StrCmp $2 128 locked failed
  locked:
  IfFileExists "$INSTDIR\ready" 0 extract
  IfFileExists "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 extract
  IfFileExists "$INSTDIR\resources\app.asar" cached extract
  extract:
  InitPluginsDir
  SetOutPath $INSTDIR
  !insertmacro extractEmbeddedAppPackage
  IfFileExists "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 failed
  IfFileExists "$INSTDIR\resources\app.asar" 0 failed
  ClearErrors
  FileOpen $3 "$INSTDIR\ready" w
  IfErrors failed
  FileWrite $3 "${CACHE_ID}"
  FileClose $3
  cached:
  StrCpy $1 $cacheMutex
  System::Call 'kernel32::ReleaseMutex(p r1)'
  System::Call 'kernel32::CloseHandle(p r1)'
  System::Call 'kernel32::SetEnvironmentVariable(t, t)i ("PORTABLE_EXECUTABLE_DIR", "$EXEDIR").r0'
  System::Call 'kernel32::SetEnvironmentVariable(t, t)i ("PORTABLE_EXECUTABLE_FILE", "$EXEPATH").r0'
  System::Call 'kernel32::SetEnvironmentVariable(t, t)i ("PORTABLE_EXECUTABLE_APP_FILENAME", "${APP_FILENAME}").r0'
  ${StdUtils.GetAllParameters} $R0 0
  HideWindow
  ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" $R0' $0
  SetErrorLevel $0
  Goto done
  failed:
  MessageBox MB_OK|MB_ICONSTOP "Cavalry could not prepare its local runtime. Check available disk space, then try again."
  SetErrorLevel 1
  done:
SectionEnd
