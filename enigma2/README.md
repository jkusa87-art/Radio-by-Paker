# Radio by Paker — OpenPLi / Enigma2 0.1.1 beta.1

**Wersja testowa, nie stabilna.** Wspólne źródło zgodne z Python 2.7 i 3, bez Electron/Android.
Pakiety mają architekturę `all`: nie zawierają kodu maszynowego ani własnych kodeków.
Celem jest OpenPLi 4–8.3 (Python 2.7) oraz 9–10 (Python 3), niezależnie od procesora.
Przed OpenPLi 4 mogą występować inne wersje Pythona i API; nie deklarujemy pełnej zgodności.
Rzeczywiste odtwarzanie zależy od dekodera, bibliotek TLS, GStreamera, obsługiwanych kodeków i usług 4097.

## Funkcje

Katalog Radio Browser (Polska i wyszukiwanie światowe), ulubione, własne listy M3U, bezpośrednie strumienie HTTP(S), zatrzymanie radia i powrót do poprzedniego programu po wyjściu.

Nie wdrożono jeszcze logotypów stacji, metadanych utworów, nagrywania ani wyboru wszystkich krajów/gatunków.

Zachowuje zatwierdzoną grafikę `art/icon.png`, ciemną paletę PakerSoft i nawigację pilotem.
Osobna duża lista dla starszych ekranów SD, skalowanie HD/FHD, mniejsze limity pamięci
na dekoderach z Pythonem 2 (2 MiB i 3000 pozycji). Interfejs PL; beta nie zawiera jeszcze 14 lokalizacji i animowanego logo.

## Pakiety i instalacja

- [Python 2: enigma2-plugin-extensions-pakerradio_0.1.1-beta.1_py2_all.ipk](https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/dist/enigma2-plugin-extensions-pakerradio_0.1.1-beta.1_py2_all.ipk) · [SHA-256](https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/dist/enigma2-plugin-extensions-pakerradio_0.1.1-beta.1_py2_all.ipk.sha256)
- [Python 3: enigma2-plugin-extensions-pakerradio_0.1.1-beta.1_py3_all.ipk](https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/dist/enigma2-plugin-extensions-pakerradio_0.1.1-beta.1_py3_all.ipk) · [SHA-256](https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/dist/enigma2-plugin-extensions-pakerradio_0.1.1-beta.1_py3_all.ipk.sha256)

Automatyczny instalator: pobierz [install-openpli.sh](https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/install-openpli.sh)
i uruchom na dekoderze poleceniem `sh install-openpli.sh radio` albo `sh install-openpli.sh all`
(z uprawnieniami instalacji). Wykrywa rzeczywiste ABI Pythona Enigma2 i weryfikuje sumy SHA-256,
nie aktualizuje systemu, nie wymusza zależności i nie wyłącza TLS. Jeżeli nie da się ustalić wersji,
zatrzymuje się i prosi o ręczny wybór odpowiedniej paczki. `sh install-openpli.sh --check` niczego nie instaluje.
Na urządzeniu bez poprawnego HTTPS pobierz plik na PC, sprawdź sumę, prześlij go na dekoder przez SCP/USB
i zainstaluj lokalnie — nie wyłączaj sprawdzania certyfikatów. Lokalny tryb instalatora:
`sh install-openpli.sh --local /tmp radio`.

Możesz też użyć bezpośrednio `opkg install /tmp/NAZWA.ipk` po weryfikacji sumy i wersji Pythona.
Paczka Py2 instalowana na starszym urządzeniu ma archiwum tar.gz (historyczny format opkg),
paczka Py3 format ar. Identyfikator pakietu jest ten sam, dzięki czemu nie ma podwójnych ikon.
Po instalacji wejdź do **Menu → Wtyczki**. Jeżeli aplikacji nie widać, zrestartuj GUI ręcznie w menu.
Odinstalowanie: `opkg remove enigma2-plugin-extensions-pakerradio`.
Ustawienia i adresy list zostają lokalnie w `/etc/enigma2/enigma2-plugin-extensions-pakerradio.json` z prawami 0600; mogą zawierać
tokeny dostawcy, dlatego nie udostępniaj ich publicznie. Nie wysyłamy list ani ulubionych na serwer.

## Testy

`python2.7 enigma2/test_runtime.py` i `python3 enigma2/test_runtime.py` — testy zgodności runtime
z atrapami Enigma2, a nie rzeczywistym dekoderem. `python3 enigma2/test_core.py`,
`python3 enigma2/test_plugin.py`, `python3 enigma2/build.py` — logika, pakiety i geometria.
Na Pythonie 2.7 bez zweryfikowanego TLS katalog sieciowy radia może być niedostępny;
użyj własnej listy M3U lub bezpośredniego URL. Nie obchodzimy weryfikacji TLS.

Kod GPL-3.0-or-later, patrz LICENSE.txt. Kontakt: pakersoft@gmail.com.
