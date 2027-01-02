; msoft Restaurants (.NET 10 Native Desktop) Windows Installer Script (NSIS)
; Build on Windows with: makensis /INPUTCHARSET UTF8 installer\msoft-setup.nsi

!include "MUI2.nsh"

Name "msoft Restaurants v2.3.0 — نظام إدارة ومحاسبة المطاعم (.NET 10)"
OutFile "..\release\Msoft-Setup-2.3.0.exe"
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

Section "msoft Restaurants (.NET 10 Native Desktop)" SecMain
  ; Stop any running background msoft.exe before upgrading files (keeps data/ intact)
  nsExec::ExecToLog 'taskkill /F /IM msoft.exe'
  Pop $0
  Sleep 600

  SetOutPath "$INSTDIR"
  File /r "..\publish\win-x64\*.*"
  Delete "$INSTDIR\msoft-icon-*.ico"
  File "/oname=msoft-icon-230.ico" "icon.ico"

  ; Ensure Microsoft Edge WebView2 Runtime is present (already pre-installed on Windows 11 & modern Windows 10)
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 wv2_done
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 wv2_done
  ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 wv2_done

  ; Install WebView2 Runtime silently if missing
  DetailPrint "Installing Microsoft WebView2 Runtime for native desktop window..."
  File "/oname=$TEMP\MicrosoftEdgeWebview2Setup.exe" "MicrosoftEdgeWebview2Setup.exe"
  nsExec::ExecToLog '"$TEMP\MicrosoftEdgeWebview2Setup.exe" /silent /install'
  Pop $0
  Delete "$TEMP\MicrosoftEdgeWebview2Setup.exe"

  wv2_done:

  ; Recreate shortcuts with versioned icon path and notify Windows Shell to flush cached old icon immediately
  Delete "$DESKTOP\msoft.lnk"
  Delete "$SMPROGRAMS\msoft\msoft.lnk"
  CreateDirectory "$SMPROGRAMS\msoft"
  CreateShortcut "$SMPROGRAMS\msoft\msoft.lnk" "$INSTDIR\msoft.exe" "" "$INSTDIR\msoft-icon-230.ico" 0
  CreateShortcut "$SMPROGRAMS\msoft\إلغاء تثبيت msoft.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\msoft.lnk" "$INSTDIR\msoft.exe" "" "$INSTDIR\msoft-icon-230.ico" 0
  System::Call 'shell32.dll::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'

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
