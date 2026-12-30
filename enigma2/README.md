# Radio by Paker — Enigma2 0.1.0 beta.1

**Wersja testowa.** Wtyczka natywna Python 3, bez Electron/Android. Wymaga Enigma2 z Pythonem 3,
standardową biblioteką Pythona i działającym odtwarzaczem usług 4097. Paczka `all` nie zawiera
binarnych kodeków CPU; odtwarzanie zależy od konkretnego dekodera, obrazu systemu i zainstalowanych
backendów. Starsze obrazy z Pythonem 2 nie są obsługiwane. Test na fizycznym dekoderze jest nadal wymagany.

## Funkcje

Katalog Radio Browser (Polska i wyszukiwanie światowe), ulubione, bezpośrednie strumienie HTTP(S), zatrzymanie radia i powrót do poprzedniego programu po wyjściu.

Nie wdrożono jeszcze logotypów stacji, metadanych utworów, nagrywania ani wyboru wszystkich krajów/gatunków.

Zachowuje zatwierdzoną grafikę `art/icon.png` (przeskalowana bez zmiany treści), ciemną paletę PakerSoft,
akcent aplikacji i dużą typografię pod telewizor. Interfejs pilota PL, skalowanie 720p/1080p i innych
rozdzielczości; wersja beta nie zawiera jeszcze 14 lokalizacji i animowanego logo.

## Pobieranie i instalacja

- [Paczka enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk](https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/dist/enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk)
- [Suma SHA-256](https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/dist/enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk.sha256)

Połącz się z terminalem swojego dekodera jako użytkownik z uprawnieniami instalacji (zaufana sieć lokalna).
Sprawdź uprzednio `python3 --version`; użyj obrazu z Pythonem 3.
Poniższe polecenie sprawdza poprawność pobrania (nie zastępuje podpisu cyfrowego). Nie wyłączaj TLS.

```sh
cd /tmp &&
wget -O enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk 'https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/dist/enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk' &&
wget -O enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk.sha256 'https://raw.githubusercontent.com/jkusa87-art/Radio-by-Paker/enigma2-beta-0.1.0/enigma2/dist/enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk.sha256' &&
sha256sum -c enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk.sha256 &&
opkg install ./enigma2-plugin-extensions-pakerradio_0.1.0-beta.1_all.ipk
```

Po instalacji wejdź do **Menu → Wtyczki**. Jeżeli wtyczki nie widać, zrestartuj GUI ręcznie w menu dekodera.
Nie restartujemy całego urządzenia automatycznie. Odinstalowanie: `opkg remove enigma2-plugin-extensions-pakerradio`.
Ustawienia i adresy list zostają lokalnie w `/etc/enigma2/enigma2-plugin-extensions-pakerradio.json` z prawami 0600; mogą zawierać
tokeny dostawcy, dlatego nie udostępniaj ich publicznie. Nie wysyłamy list ani ulubionych na serwer.

## Budowanie i kontrola

Z katalogu repozytorium: `python3 enigma2/test_core.py && python3 enigma2/test_plugin.py && python3 enigma2/build.py`.
Budowanie nie pobiera plików z internetu. Testy podstawowej logiki, nawigacji z atrapami API E2, geometrii skina
i powtarzalności paczki nie zastępują instalacji i rzeczywistego odtwarzania na dekoderze. Pakiet testowy
nie jest podpisany — pobieraj wyłącznie z repozytorium PakerSoft.

Źródła: GPL-3.0-or-later, patrz LICENSE.txt w katalogu repozytorium. Kontakt: pakersoft@gmail.com.
