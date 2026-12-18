#!/usr/bin/env python3
"""Tworzy android/app/src/main/res/values*/strings.xml (14 języków)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMES = json.load(open(os.path.join(ROOT, 'i18n', 'names.json'), encoding='utf-8'))
L = ['en','pl','de','fr','es','it','pt','nl','cs','sk','uk','ru','tr','zh']
S = {
 'no_app': ['No app can open this','Brak aplikacji, która to otworzy','Keine App kann das öffnen','Aucune application ne peut ouvrir ceci','Ninguna aplicación puede abrir esto','Nessuna app può aprirlo','Nenhuma app pode abrir isto','Geen app kan dit openen','Žádná aplikace to neotevře','Žiadna aplikácia to neotvorí','Немає програми, що це відкриє','Нет приложения, которое это откроет','Bunu açabilecek uygulama yok','没有可打开此内容的应用'],
}
def esc(s): return s.replace('&','&amp;').replace('<','&lt;').replace("'", "\\'").replace('"','\\"')
for i, l in enumerate(L):
    d = os.path.join(ROOT, 'android/app/src/main/res', 'values' if l == 'en' else 'values-' + l)
    os.makedirs(d, exist_ok=True)
    rows = [f'    <string name="app_name">{esc(NAMES[l])}</string>'] + [f'    <string name="{k}">{esc(v[i])}</string>' for k, v in S.items()]
    open(os.path.join(d, 'strings.xml'), 'w', encoding='utf-8').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n' + '\n'.join(rows) + '\n</resources>\n')
print('ok')
