; Zusätzliche Schritte des Windows-Installers der OpenKNX Suite (ARB-55.19): je Werkzeug eine eigene Startmenü-Verknüpfung mit dem Symbol des Werkzeugs
; und derselben AppUserModelID wie das Fenster (main.js: setAppDetails, `org.openknx.suite.<werkzeug>`), damit angeheftete Verknüpfung und offenes Fenster
; in der Taskleiste zusammengehören. Die Verknüpfung „OpenKNX Suite“ legt electron-builder selbst an (menuCategory „OpenKNX“, AUMID = appId).
; Namen nach der Windows-Oberflächensprache: Deutsch (Sprach-ID 0x07) „Gerätemanager“, sonst Englisch „Device Manager“.

; Läuft die Suite beim Installieren oder Deinstallieren, endet sie zuerst geordnet (der Editor schreibt zurück): electron-builders Standardweg beendet sie hart (Stop-Process).
; Dazu startet das installierte Programm mit --quit (die Einzelinstanz reicht es an das laufende weiter; läuft keines, startet nichts), bis rund 40 s wird auf das Prozessende gewartet (das Ende darf 8 s für laufende Anfragen und 28 s für die Werkzeuge brauchen),
; danach folgt der Standardweg. Nur Stände mit resources\quit.flag verstehen --quit. Weil es dieses Makro gibt, lädt die Vorlage getProcessInfo.nsh und `pid` nicht selbst.
!include "getProcessInfo.nsh"
Var pid

; Update aus dem Programm (UPD-10): updater.mjs startet den Installer mit `--updated /S --force-run`, auch aus schon ausgelieferten Versionen. Ohne Fenster sah das nach „nichts passiert“ aus,
; darum zeigt genau dieser Aufruf das Fenster mit dem Fortschrittsbalken, ohne einen Klick. Jeder andere Aufruf mit /S bleibt still. SetSilent ist nur in .onInit erlaubt (dort läuft customInit).
!macro customInit
  ${If} ${isUpdated}
  ${AndIf} ${isForceRun}
    SetSilent normal
  ${EndIf}
!macroend

; Die einzige Seite, die dann noch auf einen Klick wartete, ist „für wen installieren“ (multiUserUi.nsh, sie entfällt bei --updated nicht von selbst): die vorhandene Installation gilt, wie im stillen Lauf.
; Das Makro steckt auch in der Seite des Uninstallers, dort bleibt alles, wie es ist.
!macro customInstallMode
  !ifndef BUILD_UNINSTALLER
    ${If} ${isUpdated}
    ${AndIf} ${isForceRun}
      ${If} $hasPerMachineInstallation == "1"
        StrCpy $isForceMachineInstall "1"
      ${Else}
        StrCpy $isForceCurrentInstall "1"
      ${EndIf}
    ${EndIf}
  !endif
!macroend

!macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE
  ${If} ${FileExists} "$INSTDIR\resources\quit.flag"
    !insertmacro FIND_PROCESS "${APP_EXECUTABLE_FILENAME}" $R0
    ${If} $R0 == 0
      ${IfNot} ${isUpdated}
        MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK openknxQuit
        Quit
        openknxQuit:
      ${EndIf}
      DetailPrint "$(appClosing)"
      Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit'
      StrCpy $R1 0
      ${Do}
        Sleep 1000
        IntOp $R1 $R1 + 1
        !insertmacro FIND_PROCESS "${APP_EXECUTABLE_FILENAME}" $R0
        ${If} $R1 >= 40
          ${ExitDo}
        ${EndIf}
      ${LoopUntil} $R0 != 0
    ${EndIf}
  ${EndIf}
  !insertmacro _CHECK_APP_RUNNING
!macroend

!macro openknxToolNames
  System::Call 'kernel32::GetUserDefaultUILanguage() i .r0'
  IntOp $0 $0 & 0xFF
  ${If} $0 == 7
    StrCpy $R1 "OpenKNX Gerätemanager"
    StrCpy $R2 "Verwaltung der OpenKNX-Geräte"
  ${Else}
    StrCpy $R1 "OpenKNX Device Manager"
    StrCpy $R2 "Manage OpenKNX devices"
  ${EndIf}
!macroend

!macro openknxToolLink name args title description
  CreateShortCut "$SMPROGRAMS\${MENU_FILENAME}\${title}.lnk" "$appExe" "${args}" "$INSTDIR\resources\tools\${name}\icon.ico" 0 "" "" "${description}"
  ClearErrors
  WinShell::SetLnkAUMI "$SMPROGRAMS\${MENU_FILENAME}\${title}.lnk" "${APP_ID}.${name}"
!macroend

!macro customInstall
  Push $0
  Push $R1
  Push $R2
  !insertmacro openknxToolNames
  CreateDirectory "$SMPROGRAMS\${MENU_FILENAME}"
  !insertmacro openknxToolLink "editor" "--editor" "OpenKNX Editor" "OpenKNX Editor"
  !insertmacro openknxToolLink "devices" "--devices" "$R1" "$R2"
  !insertmacro openknxToolLink "virtual" "--virtual" "OpenKNX Virtual" "OpenKNX Virtual"
  Pop $R2
  Pop $R1
  Pop $0
  ; Sichtbares Update (UPD-10): statt der Abschlussseite mit Knopf gleich starten und schließen. customInstall ist der letzte Schritt von installSection.nsh; danach folgt dort nur
  ; der Start für den stillen Aufruf (`isForceRun` und `Silent`), der hier nicht gilt – es startet also genau einmal. StartApp ist die Funktion des Knopfs der Abschlussseite (assistedInstaller.nsh).
  ${If} ${isUpdated}
  ${AndIf} ${isForceRun}
  ${AndIfNot} ${Silent}
    HideWindow
    Call StartApp
    !insertmacro quitSuccess
  ${EndIf}
!macroend

!macro customUnInstall
  ; beide Sprachfassungen des Namens entfernen (die Sprache kann sich seit der Installation geändert haben); der Ordner nur, wenn er leer ist, Daten bleiben unberührt
  WinShell::UninstShortcut "$SMPROGRAMS\${MENU_FILENAME}\OpenKNX Editor.lnk"
  Delete "$SMPROGRAMS\${MENU_FILENAME}\OpenKNX Editor.lnk"
  WinShell::UninstShortcut "$SMPROGRAMS\${MENU_FILENAME}\OpenKNX Gerätemanager.lnk"
  Delete "$SMPROGRAMS\${MENU_FILENAME}\OpenKNX Gerätemanager.lnk"
  WinShell::UninstShortcut "$SMPROGRAMS\${MENU_FILENAME}\OpenKNX Device Manager.lnk"
  Delete "$SMPROGRAMS\${MENU_FILENAME}\OpenKNX Device Manager.lnk"
  WinShell::UninstShortcut "$SMPROGRAMS\${MENU_FILENAME}\OpenKNX Virtual.lnk"
  Delete "$SMPROGRAMS\${MENU_FILENAME}\OpenKNX Virtual.lnk"
  WinShell::UninstAppUserModelId "${APP_ID}.editor"
  WinShell::UninstAppUserModelId "${APP_ID}.devices"
  WinShell::UninstAppUserModelId "${APP_ID}.virtual"
  ; Autostart (ARB-71, autostart.mjs RUN_NAME). Beim Update und beim Drüberinstallieren läuft dieser Uninstaller mit --updated (uninstallOldVersion in installUtil.nsh), dann bleibt der Eintrag
  ${IfNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${APP_ID}"
  ${EndIf}
!macroend
