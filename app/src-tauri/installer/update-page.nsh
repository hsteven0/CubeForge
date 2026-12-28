; Finds an installed CubeForge, says what this setup will do with it, and checks the folder.

; Version that is installed now, or empty
Var InstalledVersion
; Tick for going back to an older version
Var OlderAnyway
Var NextButton
; Tauri's shortcut functions read this. There never was a WiX version, so it stays empty.
Function FindInstalled
  StrCpy $WixUninstallKey ""
  StrCpy $InstalledVersion ""
  Call GetPreviousInstallLocation
  ; When someone deleted the folder by hand, nothing is installed any more.
  ${If} $PreviousInstallDir != ""
  ${AndIf} ${FileExists} "$PreviousInstallDir\${MAINBINARYNAME}.exe"
    ReadRegStr $InstalledVersion SHCTX "${UNINSTKEY}" "DisplayVersion"
  ${EndIf}
FunctionEnd

Function PageUpdate
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  ${IfThen} $InstalledVersion == "" ${|} Abort ${|}
  nsis_tauri_utils::SemverCompare "${VERSION}" $InstalledVersion
  Pop $VersionCompareResult

  nsDialogs::Create 1018
  Pop $0
  ; The folder page after this one is skipped, so this button starts the installing.
  GetDlgItem $NextButton $HWNDPARENT 1
  SendMessage $NextButton ${WM_SETTEXT} 0 "STR:$(^InstallBtn)"
  ${If} $VersionCompareResult = 1
    !insertmacro MUI_HEADER_TEXT "$(updateTitle)" "$(updateSubtitle)"
    ${NSD_CreateLabel} 0 0 100% 60u "$(updateText)"
    Pop $0
  ${ElseIf} $VersionCompareResult = 0
    !insertmacro MUI_HEADER_TEXT "$(againTitle)" "$(updateSubtitle)"
    ${NSD_CreateLabel} 0 0 100% 60u "$(againText)"
    Pop $0
  ${Else}
    !insertmacro MUI_HEADER_TEXT "$(olderTitle)" "$(olderSubtitle)"
    ${NSD_CreateLabel} 0 0 100% 60u "$(olderText)"
    Pop $0
    ${NSD_CreateCheckbox} 0 70u 100% 12u "$(olderAnyway)"
    Pop $OlderAnyway
    ${NSD_OnClick} $OlderAnyway OlderAnywayClicked
    EnableWindow $NextButton 0
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function OlderAnywayClicked
  Pop $0
  ${NSD_GetState} $OlderAnyway $0
  EnableWindow $NextButton $0
FunctionEnd

Function PageLeaveUpdate
  ${If} $VersionCompareResult = -1
    ${NSD_GetState} $OlderAnyway $0
    ${IfThen} $0 <> ${BST_CHECKED} ${|} Abort ${|}
  ${EndIf}
FunctionEnd

Function SkipFolderPage
  ${If} $PassiveMode = 1
  ${OrIf} $InstalledVersion != ""
    Abort
  ${EndIf}
FunctionEnd

; Pushes why this folder can't be used, or an empty text.
Function CheckFolder
  StrCpy $0 ""
  ${If} $InstalledVersion == ""
    ; For example the folder of the old CubeForge, which has a program with the same name.
    ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
      StrCpy $0 "$(folderTaken)"
    ${EndIf}
    SetShellVarContext current
    ${If} ${FileExists} "$INSTDIR\cubeforge.db"
    ${OrIf} "$INSTDIR" == "$APPDATA\${PRODUCTNAME}"
      StrCpy $0 "$(folderIsData)"
    ${EndIf}
    SetShellVarContext all
  ${EndIf}
  Push $0
FunctionEnd

Function LeaveFolderPage
  Call CheckFolder
  Pop $0
  ${If} $0 != ""
    MessageBox MB_ICONEXCLAMATION $0
    Abort
  ${EndIf}
FunctionEnd
