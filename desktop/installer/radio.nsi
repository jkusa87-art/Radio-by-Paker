; Instalator „Radio by Paker” – NSIS 3, kodowanie UTF-8 z BOM
; Plik generowany: tools/gen-nsi.py z tools/radio.nsi.in
Unicode true
ManifestDPIAware true
!define APPNAME "Radio by Paker"
!define EXE "Radio by Paker.exe"
!ifndef VERSION
  !define VERSION "1.13.5"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\dist\win-unpacked"
!endif
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PakerRadio"

!ifdef LEGACY ; 32 bity, Windows 7 i nowsze
OutFile "Radio-Windows7.exe"
InstallDir "$PROGRAMFILES32\Radio by Paker"
!else
OutFile "Radio-Setup-${VERSION}.exe"
InstallDir "$PROGRAMFILES64\Radio by Paker"
!endif
InstallDirRegKey HKLM "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "Instalator ${APPNAME}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 PakerSoft (pakersoft.com) – licencja GPL v3"
VIAddVersionKey "CompanyName" "Paker"

!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!ifdef LEGACY
  !include "WinVer.nsh"
!endif
!include "nsDialogs.nsh"
!include "skroty.nsh"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_ABORTWARNING
!define MUI_LANGDLL_REGISTRY_ROOT "HKLM"
!define MUI_LANGDLL_REGISTRY_KEY "Software\Paker\Radio"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"

!define MUI_WELCOMEPAGE_TITLE "$(T_WELCOME)"
!ifdef LEGACY
  !define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)$\r$\n$\r$\n$(T_WIN7)"
!else
  !define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)"
!endif
!define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomeAnimShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE WelcomeAnimLeave
!insertmacro MUI_PAGE_WELCOME
Page custom LangPageShow LangPageLeave

; ───── animowany ekran powitalny (4 klatki, kolejność tam i z powrotem) ─────
Var AnimIdx
Var AnimImg
Function WelcomeAnimShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\wa1.bmp" "welcome-1.bmp"
  File "/oname=$PLUGINSDIR\wa2.bmp" "welcome-2.bmp"
  File "/oname=$PLUGINSDIR\wa3.bmp" "welcome-3.bmp"
  File "/oname=$PLUGINSDIR\wa4.bmp" "welcome-4.bmp"
  StrCpy $AnimIdx 0
  StrCpy $AnimImg ""
  ${NSD_CreateTimer} WelcomeAnimTick 250
FunctionEnd
Function WelcomeAnimTick
  Push $0
  IntOp $AnimIdx $AnimIdx + 1
  ${If} $AnimIdx >= 6
    StrCpy $AnimIdx 0
  ${EndIf}
  ${If} $AnimIdx > 3
    IntOp $0 7 - $AnimIdx
  ${Else}
    IntOp $0 $AnimIdx + 1
  ${EndIf}
  ${If} $AnimImg != ""
    ${NSD_FreeImage} $AnimImg
  ${EndIf}
  ${NSD_SetStretchedImage} $mui.WelcomePage.Image "$PLUGINSDIR\wa$0.bmp" $AnimImg
  Pop $0
FunctionEnd
Function WelcomeAnimLeave
  ${NSD_KillTimer} WelcomeAnimTick
FunctionEnd

!insertmacro MUI_PAGE_LICENSE "license.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "$(T_FINISH)"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH_TEXT)"
!define MUI_FINISHPAGE_RUN ""
!define MUI_FINISHPAGE_RUN_TEXT "$(T_RUN)"
!define MUI_FINISHPAGE_RUN_FUNCTION RunAsUser
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishImgShow
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!define LP_FULL
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Polish"
!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "French"
!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "Italian"
!insertmacro MUI_LANGUAGE "PortugueseBR"
!insertmacro MUI_LANGUAGE "Dutch"
!insertmacro MUI_LANGUAGE "Czech"
!insertmacro MUI_LANGUAGE "Slovak"
!insertmacro MUI_LANGUAGE "Ukrainian"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "SimpChinese"
!include "langpage.nsh"
!ifdef LEGACY
  !include "win7.nsh"
!endif
!insertmacro MUI_RESERVEFILE_LANGDLL

Name "$(APPTITLE)"
BrandingText "$(APPTITLE) ${VERSION}"
LangString T_WELCOME_TEXT ${LANG_ENGLISH} "Free internet radio from the Paker family – no account needed.$\r$\n$\r$\nThousands of stations from your country and around the world, with logos and the song that is playing right now. The station list updates itself.$\r$\n$\r$\nClick Next to continue."
LangString T_WELCOME_TEXT ${LANG_POLISH} "Darmowe radio internetowe z rodziny programów Paker – bez konta.$\r$\n$\r$\nTysiące stacji z Polski i ze świata, z logo i tytułem utworu, który właśnie leci. Lista stacji aktualizuje się sama.$\r$\n$\r$\nKliknij Dalej, aby kontynuować."
LangString T_WELCOME_TEXT ${LANG_GERMAN} "Kostenloses Internetradio aus der Paker-Familie – ohne Konto.$\r$\n$\r$\nTausende Sender aus Ihrem Land und aus aller Welt, mit Logo und dem gerade laufenden Titel. Die Senderliste aktualisiert sich selbst.$\r$\n$\r$\nKlicken Sie auf Weiter."
LangString T_WELCOME_TEXT ${LANG_FRENCH} "Radio Internet gratuite de la famille Paker – sans compte.$\r$\n$\r$\nDes milliers de stations de votre pays et du monde entier, avec logo et titre en cours. La liste des stations se met à jour toute seule.$\r$\n$\r$\nCliquez sur Suivant pour continuer."
LangString T_WELCOME_TEXT ${LANG_SPANISH} "Radio por Internet gratuita de la familia Paker, sin cuenta.$\r$\n$\r$\nMiles de emisoras de tu país y de todo el mundo, con logotipo y la canción que suena ahora. La lista de emisoras se actualiza sola.$\r$\n$\r$\nHaz clic en Siguiente para continuar."
LangString T_WELCOME_TEXT ${LANG_ITALIAN} "Radio via Internet gratuita della famiglia Paker, senza account.$\r$\n$\r$\nMigliaia di stazioni del tuo paese e di tutto il mondo, con logo e brano in onda. L’elenco delle stazioni si aggiorna da solo.$\r$\n$\r$\nFai clic su Avanti per continuare."
LangString T_WELCOME_TEXT ${LANG_PORTUGUESEBR} "Rádio pela Internet gratuita da família Paker – sem conta.$\r$\n$\r$\nMilhares de estações do seu país e de todo o mundo, com logótipo e a música que está a tocar. A lista de estações atualiza-se sozinha.$\r$\n$\r$\nClique em Seguinte para continuar."
LangString T_WELCOME_TEXT ${LANG_DUTCH} "Gratis internetradio uit de Paker-familie – zonder account.$\r$\n$\r$\nDuizenden zenders uit uw land en de hele wereld, met logo en het nummer dat nu speelt. De zenderlijst werkt zichzelf bij.$\r$\n$\r$\nKlik op Volgende om door te gaan."
LangString T_WELCOME_TEXT ${LANG_CZECH} "Bezplatné internetové rádio z rodiny Paker – bez účtu.$\r$\n$\r$\nTisíce stanic z vaší země i ze světa, s logem a právě hranou skladbou. Seznam stanic se aktualizuje sám.$\r$\n$\r$\nPokračujte kliknutím na Další."
LangString T_WELCOME_TEXT ${LANG_SLOVAK} "Bezplatné internetové rádio z rodiny Paker – bez účtu.$\r$\n$\r$\nTisíce staníc z vašej krajiny aj zo sveta, s logom a práve hranou skladbou. Zoznam staníc sa aktualizuje sám.$\r$\n$\r$\nPokračujte kliknutím na Ďalej."
LangString T_WELCOME_TEXT ${LANG_UKRAINIAN} "Безкоштовне інтернет-радіо від родини Paker – без облікового запису.$\r$\n$\r$\nТисячі станцій з вашої країни та з усього світу, з логотипом і назвою пісні, що грає зараз. Список станцій оновлюється сам.$\r$\n$\r$\nНатисніть «Далі», щоб продовжити."
LangString T_WELCOME_TEXT ${LANG_RUSSIAN} "Бесплатное интернет-радио от семейства Paker – без учётной записи.$\r$\n$\r$\nТысячи станций из вашей страны и со всего мира, с логотипом и названием песни, которая играет сейчас. Список станций обновляется сам.$\r$\n$\r$\nНажмите «Далее», чтобы продолжить."
LangString T_WELCOME_TEXT ${LANG_TURKISH} "Paker ailesinden ücretsiz internet radyosu – hesap gerekmez.$\r$\n$\r$\nÜlkenizden ve dünyadan binlerce istasyon, logosu ve şu an çalan şarkıyla. İstasyon listesi kendini günceller.$\r$\n$\r$\nDevam etmek için İleri’ye tıklayın."
LangString T_WELCOME_TEXT ${LANG_SIMPCHINESE} "来自 Paker 系列的免费网络电台，无需账户。$\r$\n$\r$\n收听本国和全球数千个电台，显示台标和正在播放的歌曲。电台列表会自动更新。$\r$\n$\r$\n单击“下一步”继续。"
LangString T_FINISH ${LANG_ENGLISH} "Done"
LangString T_FINISH ${LANG_POLISH} "Gotowe"
LangString T_FINISH ${LANG_GERMAN} "Fertig"
LangString T_FINISH ${LANG_FRENCH} "Terminé"
LangString T_FINISH ${LANG_SPANISH} "Listo"
LangString T_FINISH ${LANG_ITALIAN} "Fatto"
LangString T_FINISH ${LANG_PORTUGUESEBR} "Pronto"
LangString T_FINISH ${LANG_DUTCH} "Klaar"
LangString T_FINISH ${LANG_CZECH} "Hotovo"
LangString T_FINISH ${LANG_SLOVAK} "Hotovo"
LangString T_FINISH ${LANG_UKRAINIAN} "Готово"
LangString T_FINISH ${LANG_RUSSIAN} "Готово"
LangString T_FINISH ${LANG_TURKISH} "Tamam"
LangString T_FINISH ${LANG_SIMPCHINESE} "完成"
LangString T_FINISH_TEXT ${LANG_ENGLISH} "Radio by Paker is installed.$\r$\n$\r$\nStart the program and choose a station."
LangString T_FINISH_TEXT ${LANG_POLISH} "Radio by Paker jest zainstalowane.$\r$\n$\r$\nUruchom program i wybierz stację."
LangString T_FINISH_TEXT ${LANG_GERMAN} "Radio by Paker ist installiert.$\r$\n$\r$\nStarten Sie das Programm und wählen Sie einen Sender."
LangString T_FINISH_TEXT ${LANG_FRENCH} "Radio by Paker est installé.$\r$\n$\r$\nLancez le programme et choisissez une station."
LangString T_FINISH_TEXT ${LANG_SPANISH} "Radio by Paker está instalado.$\r$\n$\r$\nInicia el programa y elige una emisora."
LangString T_FINISH_TEXT ${LANG_ITALIAN} "Radio by Paker è installato.$\r$\n$\r$\nAvvia il programma e scegli una stazione."
LangString T_FINISH_TEXT ${LANG_PORTUGUESEBR} "Rádio by Paker está instalado.$\r$\n$\r$\nInicie o programa e escolha uma estação."
LangString T_FINISH_TEXT ${LANG_DUTCH} "Radio by Paker is geïnstalleerd.$\r$\n$\r$\nStart het programma en kies een zender."
LangString T_FINISH_TEXT ${LANG_CZECH} "Rádio by Paker je nainstalováno.$\r$\n$\r$\nSpusťte program a vyberte stanici."
LangString T_FINISH_TEXT ${LANG_SLOVAK} "Rádio by Paker je nainštalované.$\r$\n$\r$\nSpustite program a vyberte stanicu."
LangString T_FINISH_TEXT ${LANG_UKRAINIAN} "Радіо by Paker встановлено.$\r$\n$\r$\nЗапустіть програму й виберіть станцію."
LangString T_FINISH_TEXT ${LANG_RUSSIAN} "Радио by Paker установлено.$\r$\n$\r$\nЗапустите программу и выберите станцию."
LangString T_FINISH_TEXT ${LANG_TURKISH} "Radyo by Paker yüklendi.$\r$\n$\r$\nProgramı başlatın ve bir istasyon seçin."
LangString T_FINISH_TEXT ${LANG_SIMPCHINESE} "电台 by Paker 已安装。$\r$\n$\r$\n启动程序并选择一个电台。"
LangString T_RUN ${LANG_ENGLISH} "Run Radio by Paker"
LangString T_RUN ${LANG_POLISH} "Uruchom Radio by Paker"
LangString T_RUN ${LANG_GERMAN} "Starten: Radio by Paker"
LangString T_RUN ${LANG_FRENCH} "Lancer Radio by Paker"
LangString T_RUN ${LANG_SPANISH} "Ejecutar Radio by Paker"
LangString T_RUN ${LANG_ITALIAN} "Avvia Radio by Paker"
LangString T_RUN ${LANG_PORTUGUESEBR} "Executar Rádio by Paker"
LangString T_RUN ${LANG_DUTCH} "Start Radio by Paker"
LangString T_RUN ${LANG_CZECH} "Spustit Rádio by Paker"
LangString T_RUN ${LANG_SLOVAK} "Spustiť Rádio by Paker"
LangString T_RUN ${LANG_UKRAINIAN} "Запустити Радіо by Paker"
LangString T_RUN ${LANG_RUSSIAN} "Запустить Радио by Paker"
LangString T_RUN ${LANG_TURKISH} "Çalıştır: Radyo by Paker"
LangString T_RUN ${LANG_SIMPCHINESE} "运行 电台 by Paker"
LangString M_X64 ${LANG_ENGLISH} "This program requires 64-bit Windows 10 or 11."
LangString M_X64 ${LANG_POLISH} "Ten program wymaga 64-bitowego Windows 10 lub 11."
LangString M_X64 ${LANG_GERMAN} "Dieses Programm benötigt Windows 10 oder 11 (64 Bit)."
LangString M_X64 ${LANG_FRENCH} "Ce programme nécessite Windows 10 ou 11 en 64 bits."
LangString M_X64 ${LANG_SPANISH} "Este programa requiere Windows 10 u 11 de 64 bits."
LangString M_X64 ${LANG_ITALIAN} "Questo programma richiede Windows 10 o 11 a 64 bit."
LangString M_X64 ${LANG_PORTUGUESEBR} "Este programa requer Windows 10 ou 11 de 64 bits."
LangString M_X64 ${LANG_DUTCH} "Dit programma vereist 64-bits Windows 10 of 11."
LangString M_X64 ${LANG_CZECH} "Tento program vyžaduje 64bitový Windows 10 nebo 11."
LangString M_X64 ${LANG_SLOVAK} "Tento program vyžaduje 64-bitový Windows 10 alebo 11."
LangString M_X64 ${LANG_UKRAINIAN} "Для програми потрібна 64-бітна Windows 10 або 11."
LangString M_X64 ${LANG_RUSSIAN} "Для программы нужна 64-разрядная Windows 10 или 11."
LangString M_X64 ${LANG_TURKISH} "Bu program 64 bit Windows 10 veya 11 gerektirir."
LangString M_X64 ${LANG_SIMPCHINESE} "本程序需要 64 位 Windows 10 或 11。"
LangString M_SHORTCUT ${LANG_ENGLISH} "Radio from your country and around the world"
LangString M_SHORTCUT ${LANG_POLISH} "Radio z Polski i ze świata"
LangString M_SHORTCUT ${LANG_GERMAN} "Radio aus Ihrem Land und aller Welt"
LangString M_SHORTCUT ${LANG_FRENCH} "La radio de votre pays et du monde"
LangString M_SHORTCUT ${LANG_SPANISH} "Radio de tu país y de todo el mundo"
LangString M_SHORTCUT ${LANG_ITALIAN} "Radio dal tuo paese e dal mondo"
LangString M_SHORTCUT ${LANG_PORTUGUESEBR} "Rádio do seu país e do mundo"
LangString M_SHORTCUT ${LANG_DUTCH} "Radio uit uw land en de wereld"
LangString M_SHORTCUT ${LANG_CZECH} "Rádio z vaší země i ze světa"
LangString M_SHORTCUT ${LANG_SLOVAK} "Rádio z vašej krajiny aj zo sveta"
LangString M_SHORTCUT ${LANG_UKRAINIAN} "Радіо з вашої країни та світу"
LangString M_SHORTCUT ${LANG_RUSSIAN} "Радио вашей страны и всего мира"
LangString M_SHORTCUT ${LANG_TURKISH} "Ülkenizden ve dünyadan radyo"
LangString M_SHORTCUT ${LANG_SIMPCHINESE} "本国和全球电台"
LangString APPTITLE ${LANG_ENGLISH} "Radio by Paker"
LangString T_WELCOME ${LANG_ENGLISH} "Radio by Paker"
LangString APPTITLE ${LANG_POLISH} "Radio by Paker"
LangString T_WELCOME ${LANG_POLISH} "Radio by Paker"
LangString APPTITLE ${LANG_GERMAN} "Radio by Paker"
LangString T_WELCOME ${LANG_GERMAN} "Radio by Paker"
LangString APPTITLE ${LANG_FRENCH} "Radio by Paker"
LangString T_WELCOME ${LANG_FRENCH} "Radio by Paker"
LangString APPTITLE ${LANG_SPANISH} "Radio by Paker"
LangString T_WELCOME ${LANG_SPANISH} "Radio by Paker"
LangString APPTITLE ${LANG_ITALIAN} "Radio by Paker"
LangString T_WELCOME ${LANG_ITALIAN} "Radio by Paker"
LangString APPTITLE ${LANG_PORTUGUESEBR} "Rádio by Paker"
LangString T_WELCOME ${LANG_PORTUGUESEBR} "Rádio by Paker"
LangString APPTITLE ${LANG_DUTCH} "Radio by Paker"
LangString T_WELCOME ${LANG_DUTCH} "Radio by Paker"
LangString APPTITLE ${LANG_CZECH} "Rádio by Paker"
LangString T_WELCOME ${LANG_CZECH} "Rádio by Paker"
LangString APPTITLE ${LANG_SLOVAK} "Rádio by Paker"
LangString T_WELCOME ${LANG_SLOVAK} "Rádio by Paker"
LangString APPTITLE ${LANG_UKRAINIAN} "Радіо by Paker"
LangString T_WELCOME ${LANG_UKRAINIAN} "Радіо by Paker"
LangString APPTITLE ${LANG_RUSSIAN} "Радио by Paker"
LangString T_WELCOME ${LANG_RUSSIAN} "Радио by Paker"
LangString APPTITLE ${LANG_TURKISH} "Radyo by Paker"
LangString T_WELCOME ${LANG_TURKISH} "Radyo by Paker"
LangString APPTITLE ${LANG_SIMPCHINESE} "电台 by Paker"
LangString T_WELCOME ${LANG_SIMPCHINESE} "电台 by Paker"

; Uruchomienie programu na koncie użytkownika (bez uprawnień administratora) – przez Eksploratora.
Function RunAsUser
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
FunctionEnd

Var FinImg
Function FinishImgShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\fin.bmp" "welcome.bmp"
  ${NSD_SetStretchedImage} $mui.FinishPage.Image "$PLUGINSDIR\fin.bmp" $FinImg
FunctionEnd

Section "Program" SecMain
  SectionIn RO
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 400
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "Radio by Paker"
    StrCpy $INSTDIR "$INSTDIR\Radio by Paker"
  ${EndIf}
!ifdef LEGACY
  !insertmacro PakerInnaKopia "${UNINSTKEY}"
!endif
  SetOutPath "$INSTDIR"
  File /r /x "*.pdb" "${SRCDIR}\*.*"
  File "license.txt"
  WriteUninstaller "$INSTDIR\Odinstaluj.exe"
  ; Telepilot: telefony z tej samej sieci mogą sterować radiem, gdy użytkownik go włączy
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Radio by Paker"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Radio by Paker" dir=in action=allow program="$INSTDIR\${EXE}" enable=yes profile=any remoteip=localsubnet'

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}" "" "$INSTDIR\${EXE}"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Rádio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Rádio by Paker.lnk"
  Delete "$SMPROGRAMS\Rádio by Paker.lnk"
  Delete "$SMPROGRAMS\Радіо by Paker.lnk"
  Delete "$SMPROGRAMS\Радио by Paker.lnk"
  Delete "$SMPROGRAMS\Radyo by Paker.lnk"
  Delete "$SMPROGRAMS\电台 by Paker.lnk"
  CreateShortCut "$SMPROGRAMS\$(APPTITLE).lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0 SW_SHOWNORMAL "" "$(M_SHORTCUT)"

  WriteRegStr HKLM "${UNINSTKEY}" "DisplayName" "$(APPTITLE)"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINSTKEY}" "Publisher" "pakersoft.com"
  WriteRegStr HKLM "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Odinstaluj.exe"'
  WriteRegStr HKLM "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Odinstaluj.exe" /S'
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKLM "${UNINSTKEY}" "EstimatedSize" "$0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Function .onInstSuccess
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RUN" $R1
  ${IfNot} ${Errors}
    Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

Function .onInit
  Call LangParse
!ifdef LEGACY
  ${IfNot} ${AtLeastWin7}
    MessageBox MB_ICONSTOP "$(M_WIN7)"
    Abort
  ${EndIf}
  ${If} ${RunningX64} ; ten sam wpis co wydanie 64-bitowe, żeby widział go Menedżer
    SetRegView 64
  ${EndIf}
!else
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(M_X64)"
    Abort
  ${EndIf}
  SetRegView 64
!endif
FunctionEnd

Function un.onInit
  !insertmacro MUI_UNGETLANGUAGE
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
FunctionEnd

Section "Uninstall"
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 300
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Radio by Paker"'
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}"
  DeleteRegKey HKLM "Software\Paker\Radio"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "io.github.jkusa87art.radio"
  !insertmacro PakerUsunSkroty "$INSTDIR\${EXE}" all
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Rádio by Paker.lnk"
  Delete "$SMPROGRAMS\Radio by Paker.lnk"
  Delete "$SMPROGRAMS\Rádio by Paker.lnk"
  Delete "$SMPROGRAMS\Rádio by Paker.lnk"
  Delete "$SMPROGRAMS\Радіо by Paker.lnk"
  Delete "$SMPROGRAMS\Радио by Paker.lnk"
  Delete "$SMPROGRAMS\Radyo by Paker.lnk"
  Delete "$SMPROGRAMS\电台 by Paker.lnk"
  !include "uninstall-files.nsh"
  Delete "$INSTDIR\license.txt"
  Delete "$INSTDIR\Odinstaluj.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKLM "${UNINSTKEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
