; Closes the app the way its own X does, so it saves everything first. It is never ended by force.
; Only the program at exactly this path counts. Another CubeForge in another folder has nothing to do with this one.

; Pushes 1 while the program is open. Windows doesn't let anyone write to a program that is running.
!macro IsOpen executablePath
  Push $0
  ${If} ${FileExists} "${executablePath}"
    ClearErrors
    FileOpen $0 "${executablePath}" a
    ${If} ${Errors}
      ClearErrors
      StrCpy $0 1
    ${Else}
      FileClose $0
      StrCpy $0 0
    ${EndIf}
  ${Else}
    StrCpy $0 0
  ${EndIf}
  Exch $0
!macroend

; Asks every window of this program to close, and waits until the program has ended.
!macro AskToClose executablePath
  StrCpy $1 0
  ${Do}
    ; The class of every Tauri window. The old CubeForge and other programs have another one.
    FindWindow $1 "Tauri Window" "" 0 $1
    ${IfThen} $1 = 0 ${|} ${ExitDo} ${|}
    System::Call 'user32::GetWindowThreadProcessId(p r1, *i .r2)'
    ; SYNCHRONIZE and PROCESS_QUERY_LIMITED_INFORMATION
    System::Call 'kernel32::OpenProcess(i 0x101000, i 0, i r2) p .r3'
    ${If} $3 P<> 0
      System::Call 'kernel32::QueryFullProcessImageNameW(p r3, i 0, w .r4, *i ${NSIS_MAX_STRLEN}) i .r5'
      ${If} $5 <> 0
      ${AndIf} $4 == "${executablePath}"
        System::Call 'user32::PostMessageW(p r1, i 0x10, p 0, p 0)'
        System::Call 'kernel32::WaitForSingleObject(p r3, i 15000)'
        ; It counts for more, so a window that doesn't close is asked three times and not fifty.
        IntOp $6 $6 + 16
        StrCpy $1 0
      ${EndIf}
      System::Call 'kernel32::CloseHandle(p r3)'
      ; Never forever.
      IntOp $6 $6 + 1
      ${IfThen} $6 > 50 ${|} ${ExitDo} ${|}
    ${EndIf}
  ${Loop}
!macroend

; The name and the arguments are Tauri's, so the script can call it as before.
!macro CheckIfAppIsRunning executablePath productName
  !define UniqueID ${__LINE__}
  !insertmacro IsOpen "${executablePath}"
  Pop $0
  ${If} $0 = 1
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "$(closeApp)" /SD IDOK IDOK close_${UniqueID}
      Abort "$(nothingChanged)"
    close_${UniqueID}:
    DetailPrint "$(closingApp)"
    StrCpy $6 0
    !insertmacro AskToClose "${executablePath}"
    again_${UniqueID}:
    ; Windows needs a moment to let go of the file.
    StrCpy $7 0
    ${Do}
      !insertmacro IsOpen "${executablePath}"
      Pop $0
      ${IfThen} $0 = 0 ${|} ${ExitDo} ${|}
      IntOp $7 $7 + 1
      ${IfThen} $7 > 20 ${|} ${ExitDo} ${|}
      Sleep 100
    ${Loop}
    ${If} $0 = 1
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(stillOpen)" /SD IDCANCEL IDRETRY again_${UniqueID}
      SetErrorLevel 2
      Abort "$(nothingChanged)"
    ${EndIf}
  ${EndIf}
  !undef UniqueID
!macroend
