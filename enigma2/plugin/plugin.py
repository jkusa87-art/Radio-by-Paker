# SPDX-License-Identifier: GPL-3.0-or-later
"""PakerSoft native Enigma2 extension (Python 3)."""
import os
import queue
import threading
from xml.sax.saxutils import escape

from Components.ActionMap import ActionMap
from Components.Label import Label
from Components.MenuList import MenuList
from Components.Pixmap import Pixmap
from Plugins.Plugin import PluginDescriptor
from Screens.ChoiceBox import ChoiceBox
from Screens.MessageBox import MessageBox
from Screens.Screen import Screen
from Screens.VirtualKeyBoard import VirtualKeyBoard
from enigma import eServiceReference, eTimer, getDesktop

from . import core
from .settings import APP, TITLE, ACCENT, PACKAGE

BG, PANEL, TEXT, MUTED = "#0d1526", "#18263f", "#e8eef8", "#9fb0c8"
ICON = os.path.join(os.path.dirname(__file__), "plugin.png")
STATE = "/etc/enigma2/%s.json" % PACKAGE


def build_skin(width, height):
    scale = min(width / 1280.0, height / 720.0)
    def xy(x, y):
        return "%d,%d" % (round(x * scale), round(y * scale))
    def font(n):
        return "Regular;%d" % max(12, round(n * scale))
    def label(name, x, y, w, h, size, fg=TEXT, bg=BG):
        return ('<widget name="%s" position="%s" size="%s" font="%s" foregroundColor="%s"'
                ' backgroundColor="%s" transparent="0" valign="center" />'
                % (name, xy(x, y), xy(w, h), font(size), fg, bg))
    out = ['<screen name="PakerMedia%s" position="center,center" size="%s" flags="wfNoBorder" backgroundColor="%s">' %
           (APP, xy(1184, 648), BG)]
    out.append('<widget name="brand" position="%s" size="%s" pixmap="%s" alphatest="blend" scale="1" />' %
               (xy(28, 14), xy(80, 80), escape(ICON, {'"': '&quot;'})))
    out += [label("headline", 126, 14, 1026, 43, 29),
            label("subtitle", 126, 57, 1026, 34, 20, MUTED),
            '<widget name="items" position="%s" size="%s" font="%s" itemHeight="%d" scrollbarMode="showOnDemand" backgroundColor="%s" foregroundColor="%s" backgroundColorSelected="%s" foregroundColorSelected="#000000" />' %
            (xy(28, 108), xy(730, 436), font(24), max(24, round(44*scale)), PANEL, TEXT, ACCENT),
            label("detail_head", 784, 108, 368, 45, 24, ACCENT, PANEL),
            label("detail", 784, 155, 368, 212, 22, TEXT, PANEL),
            label("status", 784, 369, 368, 175, 20, MUTED, PANEL),
            label("red", 28, 565, 268, 46, 22, "#ffffff", "#a42e40"),
            label("green", 310, 565, 268, 46, 22, "#ffffff", "#176d4c"),
            label("yellow", 592, 565, 268, 46, 22, "#101010", "#e8bd4a"),
            label("blue", 874, 565, 278, 46, 22, "#ffffff", "#225fae"),
            label("footer", 28, 614, 1124, 25, 16, MUTED)]
    return "".join(out) + "</screen>"


class PakerMedia(Screen):
    def __init__(self, session):
        size = getDesktop(0).size()
        self.skin = build_skin(size.width(), size.height())
        Screen.__init__(self, session)
        self["brand"] = Pixmap()
        self["headline"] = Label(TITLE)
        self["subtitle"] = Label("PakerSoft.com  •  Enigma2  •  0.1.0 beta")
        self["items"] = MenuList([])
        self["detail_head"] = Label("Wybrana pozycja")
        self["detail"] = Label("")
        self["status"] = Label("Gotowe")
        self["red"] = Label("  Zamknij")
        self["green"] = Label("  " + {"radio": "Szukaj stacji", "iptv": "Dodaj listę", "video": "Dyski / USB"}[APP])
        self["yellow"] = Label("  Ulubione")
        self["blue"] = Label("  Opcje")
        self["footer"] = Label("OK – odtwarzaj  •  EXIT – wróć  •  PakerSoft.com")
        self["actions"] = ActionMap(["OkCancelActions", "ColorActions", "MenuActions"], {
            "ok": self.activate, "cancel": self.back, "red": self.back,
            "green": self.primary, "yellow": self.toggle_favorites, "blue": self.options,
            "menu": self.options}, -2)
        self.state = core.load_state(STATE)
        self.favorites = self.state.get("favorites", [])
        self.catalog = self.state.get("catalog", [])
        self.visible = []
        self.show_favorites = False
        self.group = ""
        self.filter = ""
        self.folder = None
        self.started_radio = False
        self.closed = False
        self.busy = False
        self.previous = session.nav.getCurrentlyPlayingServiceReference()
        self.results = queue.Queue()
        self.timer = eTimer()
        self.timer.callback.append(self.poll)
        self["items"].onSelectionChanged.append(self.selection)
        self.onLayoutFinish.append(self.initialize)
        self.onClose.append(self.cleanup)

    def initialize(self):
        # MenuList uses a native listbox, and old skins may ignore font/itemHeight.
        width = getDesktop(0).size().width()
        height = getDesktop(0).size().height()
        try:
            from enigma import gFont
            scale = min(width / 1280.0, height / 720.0)
            self["items"].l.setFont(gFont("Regular", max(16, round(24 * scale))))
            self["items"].l.setItemHeight(max(24, round(44 * scale)))
        except (AttributeError, TypeError):
            pass
        self.refresh()
        if APP == "radio" and not self.catalog:
            self.fetch_catalog("")
        elif APP == "video" and not self.catalog:
            self.open_folder("/media")

    def selection(self):
        entry = self.selected()
        if entry:
            self["detail"].setText(entry["name"] + "\n\n" + entry.get("group", ""))
        else:
            self["detail"].setText("Brak pozycji. Użyj zielonego przycisku, aby rozpocząć.")

    def selected(self):
        try:
            i = self["items"].getSelectedIndex()
            return self.visible[i] if 0 <= i < len(self.visible) else None
        except (AttributeError, TypeError):
            return None

    def refresh(self):
        source = self.favorites if self.show_favorites else self.catalog
        self.visible = [r for r in source if (not self.group or r.get("group") == self.group)
                        and (not self.filter or self.filter.casefold() in r["name"].casefold())]
        names = [("[Katalog] " if r.get("directory") else "") + r["name"] for r in self.visible]
        self["items"].setList(names)
        self["status"].setText(("%s • " % ("Ulubione" if self.show_favorites else "Biblioteka"))
                               + "%d pozycji" % len(self.visible))
        self.selection()

    def persist(self):
        try:
            # Local folder listings are rebuilt; never persist directory shortcuts.
            catalog = [] if APP == "video" else self.catalog
            core.save_state(STATE, {"favorites": self.favorites, "catalog": catalog})
        except (OSError, ValueError):
            self["status"].setText("Nie udało się zapisać ustawień.")

    def worker(self, function, on_done):
        if self.busy:
            self["status"].setText("Trwa wczytywanie…")
            return
        self.busy = True
        self["status"].setText("Wczytywanie…")
        def task():
            try:
                self.results.put((on_done, function(), True))
            except Exception:
                # Addresses sometimes contain IPTV credentials; never log exception text.
                self.results.put((on_done, None, False))
        threading.Thread(target=task, daemon=True).start()
        self.timer.start(200, False)

    def poll(self):
        if self.closed:
            return
        try:
            callback, result, ok = self.results.get_nowait()
        except queue.Empty:
            return
        self.timer.stop()
        self.busy = False
        if ok:
            callback(result)
        else:
            self["status"].setText("Nie udało się wczytać. Sprawdź źródło, sieć lub format.")

    def replace(self, rows):
        self.catalog = rows
        self.show_favorites = False
        self.group = self.filter = ""
        self.refresh()
        self.persist()

    def fetch_catalog(self, query):
        if query is not None:
            self.worker(lambda: core.radio_catalog(query), self.replace)

    def ask(self, title, callback, text=""):
        self.session.openWithCallback(callback, VirtualKeyBoard, title=title, text=text)

    def primary(self):
        if APP == "radio":
            self.ask("Nazwa stacji (puste = Polska)", self.fetch_catalog)
        elif APP == "iptv":
            self.ask("Adres listy M3U/M3U8 lub pełna ścieżka pliku", self.import_playlist)
        else:
            choices = [(p, p) for p in ("/media", "/mnt", "/hdd") if os.path.isdir(p)]
            self.session.openWithCallback(self.choose_folder, ChoiceBox, title="Dyski i urządzenia USB", list=choices)

    def choose_folder(self, choice):
        if choice:
            self.open_folder(choice[1])

    def open_folder(self, path):
        def done(rows):
            self.folder = path
            self.replace(rows)
        self.worker(lambda: core.media_entries(path), done)

    def import_playlist(self, source):
        if source:
            self.worker(lambda: core.load_playlist(source.strip()), self.replace)

    def toggle_favorites(self):
        self.show_favorites = not self.show_favorites
        self.group = self.filter = ""
        self.refresh()

    def favorite(self):
        row = self.selected()
        if not row or row.get("directory"):
            return
        if any(f["url"] == row["url"] for f in self.favorites):
            self.favorites = [f for f in self.favorites if f["url"] != row["url"]]
        else:
            self.favorites.append(row)
        self.refresh()
        self.persist()

    def options(self):
        choices = [("Dodaj / usuń wybraną pozycję z ulubionych", "favorite"),
                   ("Wyszukaj w bieżącej liście", "filter"),
                   ("Odtwórz bezpośredni adres HTTP(S)", "direct")]
        if APP == "iptv":
            choices.append(("Wybierz grupę", "groups"))
        if APP == "radio":
            choices.append(("Odśwież katalog Polski", "refresh"))
            choices.append(("Zatrzymaj radio", "stop"))
        if APP == "video" and self.folder:
            choices.append(("Folder nadrzędny", "parent"))
        self.session.openWithCallback(self.option_selected, ChoiceBox, title="Opcje", list=choices)

    def option_selected(self, choice):
        if not choice:
            return
        action = choice[1]
        if action == "favorite":
            self.favorite()
        elif action == "filter":
            self.ask("Nazwa", self.apply_filter)
        elif action == "direct":
            self.ask("Bezpośredni adres strumienia HTTP(S)", self.direct)
        elif action == "groups":
            source = self.favorites if self.show_favorites else self.catalog
            choices = [("Wszystkie", "")] + [(g, g) for g in core.groups(source)]
            self.session.openWithCallback(self.choose_group, ChoiceBox, title="Grupy", list=choices)
        elif action == "refresh":
            self.fetch_catalog("")
        elif action == "stop":
            self.restore_radio()
        elif action == "parent":
            parent = os.path.dirname(self.folder.rstrip("/"))
            if parent and parent != "/":
                self.open_folder(parent)
            else:
                self.primary()

    def choose_group(self, choice):
        if choice:
            self.group = choice[1]
            self.filter = ""
            self.refresh()

    def apply_filter(self, value):
        if value is not None:
            self.filter = value.strip()
            self.refresh()

    def direct(self, url):
        if url:
            url = url.strip()
            if core.valid_url(url):
                self.play(core.item("Strumień", url))
            else:
                self["status"].setText("Nieprawidłowy adres HTTP(S).")

    def activate(self):
        row = self.selected()
        if not row:
            return
        if row.get("directory"):
            self.open_folder(row["url"])
        else:
            self.play(row)

    def play(self, row):
        url = row["url"]
        if not core.valid_url(url) and not (os.path.isabs(url) and os.path.isfile(url)):
            self["status"].setText("Źródło jest niedostępne.")
            return
        try:
            ref = eServiceReference(4097, 0, url)
            ref.setName(row["name"])
            if APP == "radio":
                self.started_radio = True
                self.session.nav.playService(ref)
                self["status"].setText("Wybrano radio: " + row["name"])
            else:
                from Screens.InfoBar import MoviePlayer
                self.session.openWithCallback(self.movie_closed, MoviePlayer, ref)
        except Exception:
            self["status"].setText("Nie można uruchomić odtwarzacza dekodera.")

    def movie_closed(self, *args):
        if not self.closed:
            self["status"].setText("Zakończono odtwarzanie.")

    def restore_radio(self):
        if self.started_radio:
            self.started_radio = False
            try:
                if self.previous is not None:
                    self.session.nav.playService(self.previous)
                else:
                    self.session.nav.stopService()
            except Exception:
                pass
            if not self.closed:
                self["status"].setText("Radio zatrzymane.")

    def back(self):
        if self.show_favorites or self.group or self.filter:
            self.show_favorites = False
            self.group = self.filter = ""
            self.refresh()
        else:
            self.close()

    def cleanup(self):
        self.closed = True
        self.timer.stop()
        self.restore_radio()


def main(session, **kwargs):
    session.open(PakerMedia)


def Plugins(**kwargs):
    return [PluginDescriptor(name=TITLE, description="PakerSoft.com • Enigma2 (beta)",
            where=PluginDescriptor.WHERE_PLUGINMENU, icon="plugin.png", fnc=main, needsRestart=False)]
