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
 'pilot_on': ['Telepilot is waiting', 'Telepilot czeka', 'Telepilot wartet', 'Telepilot est en attente', 'Telepilot está esperando', 'Telepilot è in attesa', 'O Telepilot está à espera', 'Telepilot wacht', 'Telepilot čeká', 'Telepilot čaká', 'Telepilot чекає', 'Telepilot ждёт', 'Telepilot bekliyor', 'Telepilot 正在等待'],
 'pilot_text': ['You can turn the radio on from the other phone', 'Radio można włączyć z drugiego telefonu', 'Das Radio lässt sich vom anderen Handy einschalten', 'Vous pouvez allumer la radio depuis l’autre téléphone', 'Puedes encender la radio desde el otro móvil', 'Puoi accendere la radio dall’altro telefono', 'Pode ligar o rádio a partir do outro telemóvel', 'Je kunt de radio aanzetten met de andere telefoon', 'Rádio můžete zapnout z druhého telefonu', 'Rádio môžete zapnúť z druhého telefónu', 'Радіо можна ввімкнути з іншого телефону', 'Радио можно включить с другого телефона', 'Radyoyu diğer telefondan açabilirsiniz', '可以用另一部手机打开收音机'],
 'pilot_off': ['Turn off Telepilot', 'Wyłącz Telepilot', 'Telepilot ausschalten', 'Désactiver Telepilot', 'Desactivar Telepilot', 'Disattiva Telepilot', 'Desligar o Telepilot', 'Telepilot uitschakelen', 'Vypnout Telepilot', 'Vypnúť Telepilot', 'Вимкнути Telepilot', 'Выключить Telepilot', 'Telepilot’u kapat', '关闭 Telepilot'],
 'cast_end': ['Stop casting', 'Zakończ przesyłanie', 'Streaming beenden', 'Arrêter la diffusion', 'Detener transmisión', 'Interrompi trasmissione', 'Parar transmissão', 'Casten stoppen', 'Ukončit přenos', 'Ukončiť prenos', 'Зупинити трансляцію', 'Остановить трансляцию', 'Yayını durdur', '停止投放'],
 'f_prev': ['Previous station','Poprzednia stacja','Vorheriger Sender','Station précédente','Emisora anterior','Stazione precedente','Estação anterior','Vorige zender','Předchozí stanice','Predchádzajúca stanica','Попередня станція','Предыдущая станция','Önceki istasyon','上一个电台'],
 'f_next': ['Next station','Następna stacja','Nächster Sender','Station suivante','Emisora siguiente','Stazione successiva','Estação seguinte','Volgende zender','Další stanice','Ďalšia stanica','Наступна станція','Следующая станция','Sonraki istasyon','下一个电台'],
 'f_stop': ['Stop','Zatrzymaj','Stopp','Arrêter','Detener','Ferma','Parar','Stoppen','Zastavit','Zastaviť','Зупинити','Остановить','Durdur','停止'],
 'f_play': ['Play','Odtwórz','Abspielen','Lecture','Reproducir','Riproduci','Reproduzir','Afspelen','Přehrát','Prehrať','Відтворити','Воспроизвести','Oynat','播放'],
 'f_open': ['Open Radio','Otwórz Radio','Radio öffnen','Ouvrir Radio','Abrir Radio','Apri Radio','Abrir o Rádio','Radio openen','Otevřít Radio','Otvoriť Radio','Відкрити Радіо','Открыть Радио','Radyoyu aç','打开收音机'],
 'f_close': ['Hide the bar','Schowaj pasek','Leiste ausblenden','Masquer la barre','Ocultar la barra','Nascondi la barra','Ocultar a barra','Balk verbergen','Skrýt lištu','Skryť lištu','Сховати панель','Скрыть панель','Çubuğu gizle','隐藏工具栏'],
}
def esc(s): return s.replace('&','&amp;').replace('<','&lt;').replace("'", "\\'").replace('"','\\"')
for i, l in enumerate(L):
    d = os.path.join(ROOT, 'android/app/src/main/res', 'values' if l == 'en' else 'values-' + l)
    os.makedirs(d, exist_ok=True)
    rows = [f'    <string name="app_name">{esc(NAMES[l])}</string>'] + [f'    <string name="{k}">{esc(v[i])}</string>' for k, v in S.items()]
    open(os.path.join(d, 'strings.xml'), 'w', encoding='utf-8').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n' + '\n'.join(rows) + '\n</resources>\n')
print('ok')
