#!/usr/bin/env python3
"""Tworzy android/app/src/main/res/values*/strings.xml (14 języków)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMES = json.load(open(os.path.join(ROOT, 'i18n', 'names.json'), encoding='utf-8'))
L = ['en','pl','de','fr','es','it','pt','nl','cs','sk','uk','ru','tr','zh']
S = {
 'no_app': ['No app can open this','Brak aplikacji, która to otworzy','Keine App kann das öffnen','Aucune application ne peut ouvrir ceci','Ninguna aplicación puede abrir esto','Nessuna app può aprirlo','Nenhuma app pode abrir isto','Geen app kan dit openen','Žádná aplikace to neotevře','Žiadna aplikácia to neotvorí','Немає програми, що це відкриє','Нет приложения, которое это откроет','Bunu açabilecek uygulama yok','没有可打开此内容的应用'],
 'auto_favs': ['Favourites', 'Ulubione', 'Favoriten', 'Favoris', 'Favoritos', 'Preferiti', 'Favoritos', 'Favorieten', 'Oblíbené', 'Obľúbené', 'Улюблені', 'Избранное', 'Favoriler', '收藏'],
 'auto_recent': ['Recent', 'Ostatnio słuchane', 'Zuletzt gehört', 'Récents', 'Recientes', 'Recenti', 'Recentes', 'Recent', 'Poslední', 'Posledné', 'Останні', 'Недавние', 'Son dinlenenler', '最近'],
 'auto_popular': ['Popular','Popularne','Beliebt','Populaires','Populares','Popolari','Populares','Populair','Populární','Populárne','Популярні','Популярные','Popüler','热门'],
 'auto_empty': ['Nothing here yet – see popular stations','Jeszcze pusto – zobacz popularne stacje','Noch leer – beliebte Sender ansehen','Encore vide – voir les stations populaires','Aún vacío: ver emisoras populares','Ancora vuoto: vedi le stazioni popolari','Ainda vazio – ver estações populares','Nog leeg – bekijk populaire zenders','Zatím prázdné – zobrazit populární stanice','Zatiaľ prázdne – zobraziť populárne stanice','Поки порожньо – переглянути популярні станції','Пока пусто – посмотреть популярные станции','Henüz boş – popüler istasyonlara bakın','暂无内容 – 查看热门电台'],
 'cast': ['Casting', 'Przesyłanie', 'Streamen', 'Diffusion', 'Transmitir', 'Trasmissione', 'Transmissão', 'Casten', 'Přenos', 'Prenos', 'Трансляція', 'Трансляция', 'Yayınlama', '投放'],
 'cast_on': ['Playing on:', 'Odtwarzanie na:', 'Wiedergabe auf:', 'Lecture sur :', 'Reproduciendo en:', 'In riproduzione su:', 'A reproduzir em:', 'Speelt af op:', 'Přehrává se na:', 'Prehráva sa na:', 'Грає на:', 'Играет на:', 'Çalınan cihaz:', '正在播放于：'],
 'song_keep': ['Save song', 'Zapamiętaj utwór', 'Titel merken', 'Mémoriser le titre', 'Guardar canción', 'Salva brano', 'Guardar música', 'Nummer onthouden', 'Zapamatovat skladbu', 'Zapamätať skladbu', 'Запам’ятати пісню', 'Запомнить песню', 'Şarkıyı kaydet', '记住歌曲'],
 'song_drop': ['Remove from saved songs', 'Usuń z zapamiętanych', 'Aus gemerkten Titeln entfernen', 'Retirer des titres mémorisés', 'Quitar de canciones guardadas', 'Rimuovi dai brani salvati', 'Remover das músicas guardadas', 'Uit onthouden nummers verwijderen', 'Odebrat ze zapamatovaných', 'Odstrániť zo zapamätaných', 'Видалити із запам’ятованих', 'Удалить из запомненных', 'Kaydedilenlerden çıkar', '从已记住的歌曲中移除'],
 'cast_end': ['Stop casting', 'Zakończ przesyłanie', 'Streaming beenden', 'Arrêter la diffusion', 'Detener transmisión', 'Interrompi trasmissione', 'Parar transmissão', 'Casten stoppen', 'Ukončit přenos', 'Ukončiť prenos', 'Зупинити трансляцію', 'Остановить трансляцию', 'Yayını durdur', '停止投放'],
}
def esc(s): return s.replace('&','&amp;').replace('<','&lt;').replace("'", "\\'").replace('"','\\"')
for i, l in enumerate(L):
    d = os.path.join(ROOT, 'android/app/src/main/res', 'values' if l == 'en' else 'values-' + l)
    os.makedirs(d, exist_ok=True)
    rows = [f'    <string name="app_name">{esc(NAMES[l])}</string>'] + [f'    <string name="{k}">{esc(v[i])}</string>' for k, v in S.items()]
    open(os.path.join(d, 'strings.xml'), 'w', encoding='utf-8').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n' + '\n'.join(rows) + '\n</resources>\n')
print('ok')
