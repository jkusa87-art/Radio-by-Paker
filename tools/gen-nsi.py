#!/usr/bin/env python3
"""Tworzy desktop/installer/radio.nsi (UTF-8 z BOM, 14 języków, English pierwszy)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = json.load(open(os.path.join(ROOT, 'i18n', 'names.json'), encoding='utf-8'))
LANGS = [('en','ENGLISH','English'),('pl','POLISH','Polish'),('de','GERMAN','German'),('fr','FRENCH','French'),('es','SPANISH','Spanish'),('it','ITALIAN','Italian'),('pt','PORTUGUESEBR','PortugueseBR'),('nl','DUTCH','Dutch'),('cs','CZECH','Czech'),('sk','SLOVAK','Slovak'),('uk','UKRAINIAN','Ukrainian'),('ru','RUSSIAN','Russian'),('tr','TURKISH','Turkish'),('zh','SIMPCHINESE','SimpChinese')]
T = {
 'T_WELCOME_TEXT': {
  'en':'Free internet radio from the Paker family – no account needed.$\\r$\\n$\\r$\\nThousands of stations from your country and around the world, with logos and the song that is playing right now. The station list updates itself.$\\r$\\n$\\r$\\nClick Next to continue.',
  'pl':'Darmowe radio internetowe z rodziny programów Paker – bez konta.$\\r$\\n$\\r$\\nTysiące stacji z Polski i ze świata, z logo i tytułem utworu, który właśnie leci. Lista stacji aktualizuje się sama.$\\r$\\n$\\r$\\nKliknij Dalej, aby kontynuować.',
  'de':'Kostenloses Internetradio aus der Paker-Familie – ohne Konto.$\\r$\\n$\\r$\\nTausende Sender aus Ihrem Land und aus aller Welt, mit Logo und dem gerade laufenden Titel. Die Senderliste aktualisiert sich selbst.$\\r$\\n$\\r$\\nKlicken Sie auf Weiter.',
  'fr':'Radio Internet gratuite de la famille Paker – sans compte.$\\r$\\n$\\r$\\nDes milliers de stations de votre pays et du monde entier, avec logo et titre en cours. La liste des stations se met à jour toute seule.$\\r$\\n$\\r$\\nCliquez sur Suivant pour continuer.',
  'es':'Radio por Internet gratuita de la familia Paker, sin cuenta.$\\r$\\n$\\r$\\nMiles de emisoras de tu país y de todo el mundo, con logotipo y la canción que suena ahora. La lista de emisoras se actualiza sola.$\\r$\\n$\\r$\\nHaz clic en Siguiente para continuar.',
  'it':'Radio via Internet gratuita della famiglia Paker, senza account.$\\r$\\n$\\r$\\nMigliaia di stazioni del tuo paese e di tutto il mondo, con logo e brano in onda. L’elenco delle stazioni si aggiorna da solo.$\\r$\\n$\\r$\\nFai clic su Avanti per continuare.',
  'pt':'Rádio pela Internet gratuita da família Paker – sem conta.$\\r$\\n$\\r$\\nMilhares de estações do seu país e de todo o mundo, com logótipo e a música que está a tocar. A lista de estações atualiza-se sozinha.$\\r$\\n$\\r$\\nClique em Seguinte para continuar.',
  'nl':'Gratis internetradio uit de Paker-familie – zonder account.$\\r$\\n$\\r$\\nDuizenden zenders uit uw land en de hele wereld, met logo en het nummer dat nu speelt. De zenderlijst werkt zichzelf bij.$\\r$\\n$\\r$\\nKlik op Volgende om door te gaan.',
  'cs':'Bezplatné internetové rádio z rodiny Paker – bez účtu.$\\r$\\n$\\r$\\nTisíce stanic z vaší země i ze světa, s logem a právě hranou skladbou. Seznam stanic se aktualizuje sám.$\\r$\\n$\\r$\\nPokračujte kliknutím na Další.',
  'sk':'Bezplatné internetové rádio z rodiny Paker – bez účtu.$\\r$\\n$\\r$\\nTisíce staníc z vašej krajiny aj zo sveta, s logom a práve hranou skladbou. Zoznam staníc sa aktualizuje sám.$\\r$\\n$\\r$\\nPokračujte kliknutím na Ďalej.',
  'uk':'Безкоштовне інтернет-радіо від родини Paker – без облікового запису.$\\r$\\n$\\r$\\nТисячі станцій з вашої країни та з усього світу, з логотипом і назвою пісні, що грає зараз. Список станцій оновлюється сам.$\\r$\\n$\\r$\\nНатисніть «Далі», щоб продовжити.',
  'ru':'Бесплатное интернет-радио от семейства Paker – без учётной записи.$\\r$\\n$\\r$\\nТысячи станций из вашей страны и со всего мира, с логотипом и названием песни, которая играет сейчас. Список станций обновляется сам.$\\r$\\n$\\r$\\nНажмите «Далее», чтобы продолжить.',
  'tr':'Paker ailesinden ücretsiz internet radyosu – hesap gerekmez.$\\r$\\n$\\r$\\nÜlkenizden ve dünyadan binlerce istasyon, logosu ve şu an çalan şarkıyla. İstasyon listesi kendini günceller.$\\r$\\n$\\r$\\nDevam etmek için İleri’ye tıklayın.',
  'zh':'来自 Paker 系列的免费网络电台，无需账户。$\\r$\\n$\\r$\\n收听本国和全球数千个电台，显示台标和正在播放的歌曲。电台列表会自动更新。$\\r$\\n$\\r$\\n单击“下一步”继续。'},
 'T_FINISH': {'en':'Done','pl':'Gotowe','de':'Fertig','fr':'Terminé','es':'Listo','it':'Fatto','pt':'Pronto','nl':'Klaar','cs':'Hotovo','sk':'Hotovo','uk':'Готово','ru':'Готово','tr':'Tamam','zh':'完成'},
 'T_FINISH_TEXT_X': {
  'en':'is installed.$\\r$\\n$\\r$\\nStart the program and choose a station.',
  'pl':'jest zainstalowane.$\\r$\\n$\\r$\\nUruchom program i wybierz stację.',
  'de':'ist installiert.$\\r$\\n$\\r$\\nStarten Sie das Programm und wählen Sie einen Sender.',
  'fr':'est installé.$\\r$\\n$\\r$\\nLancez le programme et choisissez une station.',
  'es':'está instalado.$\\r$\\n$\\r$\\nInicia el programa y elige una emisora.',
  'it':'è installato.$\\r$\\n$\\r$\\nAvvia il programma e scegli una stazione.',
  'pt':'está instalado.$\\r$\\n$\\r$\\nInicie o programa e escolha uma estação.',
  'nl':'is geïnstalleerd.$\\r$\\n$\\r$\\nStart het programma en kies een zender.',
  'cs':'je nainstalováno.$\\r$\\n$\\r$\\nSpusťte program a vyberte stanici.',
  'sk':'je nainštalované.$\\r$\\n$\\r$\\nSpustite program a vyberte stanicu.',
  'uk':'встановлено.$\\r$\\n$\\r$\\nЗапустіть програму й виберіть станцію.',
  'ru':'установлено.$\\r$\\n$\\r$\\nЗапустите программу и выберите станцию.',
  'tr':'yüklendi.$\\r$\\n$\\r$\\nProgramı başlatın ve bir istasyon seçin.',
  'zh':'已安装。$\\r$\\n$\\r$\\n启动程序并选择一个电台。'},
 'T_RUN_X': {'en':'Run','pl':'Uruchom','de':'Starten:','fr':'Lancer','es':'Ejecutar','it':'Avvia','pt':'Executar','nl':'Start','cs':'Spustit','sk':'Spustiť','uk':'Запустити','ru':'Запустить','tr':'Çalıştır:','zh':'运行'},
 'M_X64': {'en':'This program requires 64-bit Windows 10 or 11.','pl':'Ten program wymaga 64-bitowego Windows 10 lub 11.','de':'Dieses Programm benötigt Windows 10 oder 11 (64 Bit).','fr':'Ce programme nécessite Windows 10 ou 11 en 64 bits.','es':'Este programa requiere Windows 10 u 11 de 64 bits.','it':'Questo programma richiede Windows 10 o 11 a 64 bit.','pt':'Este programa requer Windows 10 ou 11 de 64 bits.','nl':'Dit programma vereist 64-bits Windows 10 of 11.','cs':'Tento program vyžaduje 64bitový Windows 10 nebo 11.','sk':'Tento program vyžaduje 64-bitový Windows 10 alebo 11.','uk':'Для програми потрібна 64-бітна Windows 10 або 11.','ru':'Для программы нужна 64-разрядная Windows 10 или 11.','tr':'Bu program 64 bit Windows 10 veya 11 gerektirir.','zh':'本程序需要 64 位 Windows 10 或 11。'},
 'M_SHORTCUT': {'en':'Radio from your country and around the world','pl':'Radio z Polski i ze świata','de':'Radio aus Ihrem Land und aller Welt','fr':'La radio de votre pays et du monde','es':'Radio de tu país y de todo el mundo','it':'Radio dal tuo paese e dal mondo','pt':'Rádio do seu país e do mundo','nl':'Radio uit uw land en de wereld','cs':'Rádio z vaší země i ze světa','sk':'Rádio z vašej krajiny aj zo sveta','uk':'Радіо з вашої країни та світу','ru':'Радио вашей страны и всего мира','tr':'Ülkenizden ve dünyadan radyo','zh':'本国和全球电台'},
}
lines = []
for k, v in T.items():
    for code, L, _ in LANGS:
        name = N[code]
        if k == 'T_FINISH_TEXT_X': lines.append(f'LangString T_FINISH_TEXT ${{LANG_{L}}} "{name} {v[code]}"')
        elif k == 'T_RUN_X': lines.append(f'LangString T_RUN ${{LANG_{L}}} "{v[code]} {name}"')
        else: lines.append(f'LangString {k} ${{LANG_{L}}} "{v[code]}"')
for code, L, _ in LANGS:
    lines.append(f'LangString APPTITLE ${{LANG_{L}}} "{N[code]}"'); lines.append(f'LangString T_WELCOME ${{LANG_{L}}} "{N[code]}"')
links_del = '\n'.join(f'  Delete "$SMPROGRAMS\\{N[c]}.lnk"' for c, _, _ in LANGS)
tpl = open(os.path.join(ROOT, 'tools', 'radio.nsi.in'), encoding='utf-8').read()
out = tpl.replace('@LANGS@', '\n'.join(f'!insertmacro MUI_LANGUAGE "{n}"' for _, _, n in LANGS)).replace('@STRINGS@', '\n'.join(lines)).replace('@DELLINKS@', links_del)
open(os.path.join(ROOT, 'desktop', 'installer', 'radio.nsi'), 'w', encoding='utf-8-sig').write(out)
print('ok')
