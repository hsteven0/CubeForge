; WebView2 is the part of Windows that shows the app. Windows 11 always has it, and Windows 10 almost always. When it's missing,
; Microsoft's small downloader, which is in this setup, gets it from the internet.

!define /ifndef WEBVIEW2APPGUID "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
; Version that is installed, or empty
Var Webview2Version
Var Webview2InstallExitCode
; Part of the first page
Var WelcomeNote

; Microsoft writes the version here. "0.0.0.0" stands for one that was removed.
!macro FindWebview2
  ReadRegStr $Webview2Version HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WEBVIEW2APPGUID}" "pv"
  ${If} $Webview2Version == ""
  ${OrIf} $Webview2Version == "0.0.0.0"
    ReadRegStr $Webview2Version HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\${WEBVIEW2APPGUID}" "pv"
  ${EndIf}
  ${IfThen} $Webview2Version == "0.0.0.0" ${|} StrCpy $Webview2Version "" ${|}
!macroend

; The first section, so when it fails nothing of the app is on the PC yet.
Section WebView2
  !insertmacro FindWebview2
  ${If} $Webview2Version == ""
    InitPluginsDir
    File "/oname=$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" "${WEBVIEW2BOOTSTRAPPERPATH}"
    webview2_again:
    DetailPrint "$(installingWebview2)"
    ClearErrors
    ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" ${WEBVIEW2INSTALLERARGS} /install' $Webview2InstallExitCode
    ${IfThen} ${Errors} ${|} StrCpy $Webview2InstallExitCode "?" ${|}
    ; What counts is whether it's there now, not what the downloader says.
    !insertmacro FindWebview2
    ${If} $Webview2Version == ""
      DetailPrint "$(webview2InstallError)"
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(webview2Missing)" /SD IDCANCEL IDRETRY webview2_again
      SetErrorLevel 3
      Abort "$(webview2AbortError)"
    ${EndIf}
    DetailPrint "$(webview2InstallSuccess)"
  ${EndIf}
SectionEnd
