; msoft (.NET 10) Windows Installer Script (NSIS)
; Build on Windows with: makensis /INPUTCHARSET UTF8 installer\msoft-setup.nsi

!include "MUI2.nsh"

Name "msoft v1.3.2 — نظام إدارة ومحاسبة المطاعم (.NET 10)"
OutFile "..\release\Msoft-Setup-1.3.2.exe"
InstallDir "$LOCALAPPDATA\msoft"
RequestExecutionLevel user
Unicode True

!define MUI_ABORTWARNING
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\msoft.exe"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Arabic"
!insertmacro MUI_LANGUAGE "English"

Section "msoft (.NET 10)" SecMain
  ; Stop any running background msoft.exe before upgrading files (keeps data/ intact)
  nsExec::ExecToLog 'taskkill /F /IM msoft.exe'
  Pop $0
  Sleep 500

  SetOutPath "$INSTDIR"
  File /r "..\publish\win-x64\*.*"

  CreateDirectory "$SMPROGRAMS\msoft"
  CreateShortcut "$SMPROGRAMS\msoft\msoft.lnk" "$INSTDIR\msoft.exe" "" "$INSTDIR\msoft.exe" 0
  CreateShortcut "$SMPROGRAMS\msoft\إلغاء تثبيت msoft.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\msoft.lnk" "$INSTDIR\msoft.exe" "" "$INSTDIR\msoft.exe" 0

  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Uninstall"
  nsExec::ExecToLog 'taskkill /F /IM msoft.exe'
  Pop $0
  Sleep 500

  Delete "$DESKTOP\msoft.lnk"
  RMDir /r "$SMPROGRAMS\msoft"
  RMDir /r "$INSTDIR"
SectionEnd
