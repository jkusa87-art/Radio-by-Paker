# Radio by Paker

**Radio z Polski i ze świata** — darmowy program do słuchania radia internetowego z rodziny programów Paker dla **Windows, Androida, Linuxa, macOS i przeglądarki**. Bez konta i bez opłat. [English](README.en.md)

## Co potrafi

- **Tysiące stacji** z Polski i z ponad 200 krajów: najpopularniejsze w wybranym kraju, najpopularniejsze na świecie, **gatunki** i **wyszukiwanie** po nazwie.
- **Logo stacji** i **tytuł utworu, który właśnie leci** (metadane strumienia; w przeglądarce – gdy serwer stacji go udostępnia).
- **Lista stacji aktualizuje się sama**: katalog [Radio Browser](https://www.radio-browser.info) jest pobierany na bieżąco, a ulubione stacje co kilka godzin dostają nowy adres strumienia, logo i nazwę, jeśli stacja je zmieni. Niedziałające stacje są ukryte.
- **Ulubione**, **Ostatnio słuchane** (3 pozycje + „Pokaż więcej”), poprzednia/następna stacja, głośność, kopiowanie tytułu utworu, strona stacji.
- **Android**: radio gra w tle, z powiadomieniem i sterowaniem z ekranu blokady i słuchawek.
- **Komputer**: klawisze multimedialne i nakładka Windows z nazwą stacji i utworem.
- Program sam informuje o nowej wersji.
- Standard Paker: 14 języków, motyw jak w systemie / jasny / ciemny, animowana ikona, okno bez przewijania (stacje na stronach), pasek programów Paker na dole.

## Pobieranie

Najnowsza wersja: **[Releases](https://github.com/jkusa87-art/Radio-by-Paker/releases/latest)** · w przeglądarce: **[jkusa87-art.github.io/Radio-by-Paker](https://jkusa87-art.github.io/Radio-by-Paker/)**

| System | Plik |
|---|---|
| Windows 10/11 (64-bit) | `Radio-Windows.exe` |
| Android | `Radio-Android.apk` |
| Linux | `Radio-Linux.AppImage` |
| macOS | `Radio-macOS-AppleSilicon.dmg`, `Radio-macOS-Intel.dmg` |

W przeglądarce grają tylko stacje z bezpiecznym strumieniem (https); wszystkie stacje są w programie na komputer i Androida.

## Budowanie

```
node tests/test.js            # testy
python3 tools/gen-i18n.py     # tłumaczenia (i18n/*.txt -> shared/i18n.js)
cd desktop && npm install && npm start
```
Wydania (Windows, Linux, macOS, Android, strona) buduje GitHub Actions po wypchnięciu tagu `v*`.

## Licencja

GNU GPL v3 – `LICENSE.txt`. Autor: pakersoft.com.

### Bezpieczeństwo i aktualizacje (1.9.1)
Na komputerze wybrana stacja HTTP odtwarza się bez modalnego potwierdzenia; HTTP nie szyfruje transmisji i można je wyłączyć w Narzędziach. Na Androidzie nadal wymagana jest zgoda. Minimalizacja okna na komputerze pozostawia odtwarzanie aktywne, a X kończy odtwarzanie i zamyka program. Android Auto korzysta z tej samej zgody i znanych stacji. Logo HTTP nie jest gwarantowane w Android WebView; strumień jest odtwarzany przez natywną usługę. Strumienie HTTPS nie są automatycznie obniżane do HTTP. Nietypowe serwery HLS lub serwery błędnie deklarujące typ audio mogą wymagać poprawnego adresu. Sumy SHA-256 i zgodność podpisu Androida są sprawdzane przed publikacją. Testy: `./sync.sh && node tests/test.js && node tests/security.js`. Testy kodu nie zastępują prób rzeczywistego odtwarzania, Android Auto, słuchawek i długiej sesji.
