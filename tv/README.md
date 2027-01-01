# Radio by Paker na telewizory Samsung i LG

Ten sam program co w `shared/`, przepisany na starsze przeglądarki telewizorów: Samsung od 2018 roku (Tizen 4), LG od 2018 roku (webOS 4).

    cd tv && npm ci && node build.js     # wynik w tv/out
    node tests/tv.js                     # pilot, Wstecz, wyjście, praca w tle

**Stan: sprawdzone w przeglądarkach Chromium 53, 56, 61 i 69, jeszcze nie na prawdziwym telewizorze.**

## LG: próba na telewizorze

1. Załóż konto na webostv.developer.lge.com i zainstaluj na telewizorze program „Developer Mode” ze sklepu LG.
2. W nim zaloguj się, włącz „Dev Mode Status” i „Key Server”.
3. Na komputerze z Node.js: `npm install -g @webos-tools/cli`, potem `ares-setup-device` (adres telewizora) i `ares-novacom --device NAZWA --getkey` (hasło z ekranu telewizora).
4. `ares-install --device NAZWA Radio-LG.ipk`

Sklep: LG Seller Lounge (seller.lgappstv.com), konto sprzedawcy, plik `.ipk`, opis działania (UX scenario) i wypełniona lista kontrolna.

## Samsung: próba na telewizorze

1. Zainstaluj Tizen Studio z dodatkami „TV Extensions” i „Samsung Certificate Extension”.
2. Na telewizorze: Aplikacje, na pilocie 1 2 3 4 5, włącz „Developer mode” i wpisz adres IP komputera. Uruchom telewizor ponownie.
3. W Device Manager połącz telewizor, a w Certificate Manager załóż certyfikat typu Samsung (konto Samsung).
4. `tizen package -t wgt -s NAZWA_PROFILU -- Radio-Samsung-unsigned.wgt`, potem `tizen install -n Radio-Samsung-unsigned.wgt -t NAZWA_TELEWIZORA`

**Kopię certyfikatu autora i jego hasło trzeba zachować.** Każda następna wersja w sklepie musi mieć ten sam podpis. Certyfikatu nie wolno wkładać do repozytorium.

Sklep: Samsung Apps TV Seller Office (seller.samsungapps.com/tv), ikony 1920 × 1080 i 512 × 423, cztery zrzuty ekranu JPEG 1280 × 720 albo 1920 × 1080, każdy poniżej 500 kB.

## Hisense i inne telewizory z systemem VIDAA

`node build.js` robi też `tv/out/vidaa`: zwykłą stronę, którą telewizor otwiera w przeglądarce spod adresu pakersoft.com/vidaa/radio/. Do repozytorium strony przenosi ją `python3 scripts/vidaa.py <folder z repozytoriami>`, a test to tam `tests/vidaa.cjs`.
Strona działa przez https, więc nie otworzy adresów http ani serwerów bez zgody CORS. Wstecz to klawisz 8 albo krok w historii (`src/vidaa.js`). Jeszcze niesprawdzone na prawdziwym telewizorze.
