; The box for deleting solves on the uninstaller's first page, and what it deletes.
; Everything is deleted by name. A file somebody else put into the folder stays, and so does the folder then.

Var DeleteDataBox
; 1 only when the box was ticked and the question after it was answered with yes
Var DeleteDataState
Var DataFolder

Function un.FindData
  SetShellVarContext current
  StrCpy $DataFolder "$APPDATA\${PRODUCTNAME}"
  SetShellVarContext all
FunctionEnd

Function un.ConfirmShow
  StrCpy $DeleteDataState 0
  StrCpy $DeleteDataBox 0
  Call un.FindData
  ; The page is Windows' own dialog of the script, so the controls are put on it by hand.
  FindWindow $0 "#32770" "" $HWNDPARENT
  System::Call 'user32::GetDpiForWindow(p r0) i .r1'
  SendMessage $HWNDPARENT ${WM_GETFONT} 0 0 $2
  !macro AddToPage class style text y height
    IntOp $3 ${y} * $1
    IntOp $3 $3 / 96
    IntOp $4 450 * $1
    IntOp $4 $4 / 96
    IntOp $5 ${height} * $1
    IntOp $5 $5 / 96
    System::Call 'user32::CreateWindowExW(i 0, w "${class}", w "${text}", i ${style}, i 0, i r3, i r4, i r5, p r0, p 0, p 0, p 0) p .r6'
    SendMessage $6 ${WM_SETFONT} $2 1
  !macroend
  ${If} ${FileExists} "$DataFolder\cubeforge.db"
    !insertmacro AddToPage "STATIC" 0x50000000 "$(dataStays)" 95 34
    ; WS_CHILD, WS_VISIBLE, WS_TABSTOP, BS_AUTOCHECKBOX, BS_MULTILINE, BS_TOP
    !insertmacro AddToPage "BUTTON" 0x50012503 "$(deleteData)" 134 34
    StrCpy $DeleteDataBox $6
    !insertmacro AddToPage "STATIC" 0x50004000 "$DataFolder" 170 18
  ${Else}
    !insertmacro AddToPage "STATIC" 0x50000000 "$(noData)" 95 34
  ${EndIf}
FunctionEnd

Function un.ConfirmLeave
  StrCpy $DeleteDataState 0
  ${If} $DeleteDataBox <> 0
    SendMessage $DeleteDataBox ${BM_GETCHECK} 0 0 $0
    ${If} $0 = ${BST_CHECKED}
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$(deleteDataSure)" IDYES +2
        Abort
      StrCpy $DeleteDataState 1
    ${EndIf}
  ${EndIf}
FunctionEnd

; What the browser part of the app keeps for speed. Nothing of the user is in there. It stays while another copy uses it.
Function un.DeleteBrowserFiles
  ClearErrors
  Delete "$LOCALAPPDATA\${PRODUCTNAME}\web\EBWebView\lockfile"
  ${IfNot} ${Errors}
    RMDir /r "$LOCALAPPDATA\${PRODUCTNAME}\web"
    RMDir "$LOCALAPPDATA\${PRODUCTNAME}"
  ${EndIf}
  ClearErrors
FunctionEnd

Function un.DeleteData
  Call un.FindData
  SetShellVarContext current
  Delete "$DataFolder\cubeforge.db"
  Delete "$DataFolder\cubeforge.db-wal"
  Delete "$DataFolder\cubeforge.db-shm"
  Delete "$DataFolder\settings.json"
  Delete "$DataFolder\settings.new"
  Delete "$DataFolder\settings.damaged.json"
  Delete "$DataFolder\last-folder.txt"
  Delete "$DataFolder\tables\cross.tbl"
  Delete "$DataFolder\tables\cross.new"
  Delete "$DataFolder\tables\xcross.tbl"
  Delete "$DataFolder\tables\xcross.new"
  RMDir "$DataFolder\tables"
  RMDir /r "$DataFolder\backups"
  RMDir /r "$DataFolder\fonts"
  RMDir "$DataFolder"
FunctionEnd
