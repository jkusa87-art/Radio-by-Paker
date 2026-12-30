# -*- coding: utf-8 -*-
# SPDX-License-Identifier: GPL-3.0-or-later
"""PakerSoft Enigma2 extension for Python 2.7 and 3."""
from __future__ import absolute_import, unicode_literals
import os
import threading
try:
    import queue
except ImportError:
    import Queue as queue
from xml.sax.saxutils import escape

from Components.ActionMap import ActionMap
from Components.Label import Label
from Components.MenuList import MenuList
from Components.Pixmap import Pixmap
from Plugins.Plugin import PluginDescriptor
from Screens.ChoiceBox import ChoiceBox
from Screens.Screen import Screen
from Screens.VirtualKeyBoard import VirtualKeyBoard
from enigma import eServiceReference, eTimer, getDesktop

from . import core
from .settings import APP, TITLE, ACCENT, PACKAGE

BG, PANEL, TEXT, MUTED = "#0d1526", "#18263f", "#e8eef8", "#9fb0c8"
ICON = os.path.join(os.path.dirname(__file__), "plugin.png")
STATE = "/etc/enigma2/%s.json" % PACKAGE


def make_label(value):
    return Label(core.native(value))


def choice_rows(rows):
    return [(core.native(label), value) for label, value in rows]


def current_service(nav):
    for method in ("getCurrentlyPlayingServiceOrGroup", "getCurrentlyPlayingServiceReference"):
        getter = getattr(nav, method, None)
        if getter:
            ref = getter()
            if ref is not None:
                return ref
    return getattr(nav, "currentlyPlayingServiceReference", None)


def build_skin(width, height):
    if width <= 800:
        return build_sd_skin(width, height)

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


def build_sd_skin(width, height):
    # A single large list, no cramped two-column layout on SD sets.
    scale = min(width / 720.0, height / 576.0)
    def xy(x, y):
        return "%d,%d" % (round(x * scale), round(y * scale))
    def label(name, x, y, w, h, size, fg=TEXT, bg=BG):
        return ('<widget name="%s" position="%s" size="%s" font="Regular;%d" foregroundColor="%s"'
                ' backgroundColor="%s" transparent="0" valign="center" />'
                % (name, xy(x, y), xy(w, h), max(12, int(round(size * scale))), fg, bg))
    out = ['<screen name="PakerMediaSD%s" position="center,center" size="%s" flags="wfNoBorder" backgroundColor="%s">' %
           (APP, xy(680, 536), BG)]
    icon = os.path.join(os.path.dirname(__file__), "brand-sd.png")
    out.append('<widget name="brand" position="%s" size="%s" pixmap="%s" alphatest="blend" scale="1" />' %
               (xy(14, 8), xy(48, 48), escape(icon, {'"': '&quot;'})))
    out += [label("headline", 72, 4, 594, 32, 24),
            label("subtitle", 72, 36, 594, 22, 16, MUTED),
            '<widget name="items" position="%s" size="%s" font="Regular;%d" itemHeight="%d" scrollbarMode="showOnDemand" backgroundColor="%s" foregroundColor="%s" backgroundColorSelected="%s" foregroundColorSelected="#000000" />' %
            (xy(14, 64), xy(652, 326), max(14, int(round(22 * scale))), max(24, int(round(32 * scale))), PANEL, TEXT, ACCENT),
            label("detail_head", 14, 394, 652, 22, 17, ACCENT, PANEL),
            label("detail", 14, 417, 652, 32, 17, TEXT, PANEL),
            label("status", 14, 450, 652, 28, 16, MUTED, PANEL),
            label("red", 14, 484, 155, 30, 17, "#ffffff", "#a42e40"),
            label("green", 176, 484, 155, 30, 17, "#ffffff", "#176d4c"),
            label("yellow", 338, 484, 155, 30, 17, "#101010", "#e8bd4a"),
            label("blue", 500, 484, 166, 30, 17, "#ffffff", "#225fae"),
            label("footer", 14, 516, 652, 18, 14, MUTED)]
    return "".join(out) + "</screen>"


class PakerMedia(Screen):
    def __init__(self, session):
        size = getDesktop(0).size()
        self.sd = size.width() <= 800
        self.skin = core.native(build_skin(size.width(), size.height()))
        Screen.__init__(self, session)
        self["brand"] = Pixmap()
        self["headline"] = make_label(TITLE)
        self["subtitle"] = make_label("PakerSoft.com  •  Enigma2  •  0.1.1 beta")
        self["items"] = MenuList([])
        self["detail_head"] = make_label("Wybrana pozycja")
        self["detail"] = make_label("")
        self["status"] = make_label("Gotowe")
        self["red"] = make_label("  Zamknij")
        self["green"] = make_label("  " + {"radio": "Szukaj stacji", "iptv": "Dodaj listę", "video": "Dyski / USB"}[APP])
        self["yellow"] = make_label("  Ulubione")
        self["blue"] = make_label("  Opcje")
        self["footer"] = make_label("OK – odtwarzaj  •  EXIT – wróć  •  PakerSoft.com")
        self["actions"] = ActionMap([core.native(ctx) for ctx in ("OkCancelActions", "ColorActions", "MenuActions", "DirectionActions")], {
            "ok": self.activate, "cancel": self.back, "red": self.back,
            "green": self.primary, "yellow": self.toggle_favorites, "blue": self.options,
            "menu": self.options, "up": self["items"].up, "down": self["items"].down,
            "left": self["items"].pageUp, "right": self["items"].pageDown}, -2)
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
        self.previous = current_service(session.nav)
        self.results = queue.Queue()
        self.timer = eTimer()
        self.timer_callbacks = None
        self.timer_connection = None
        if hasattr(self.timer, "callback"):
            self.timer_callbacks = self.timer.callback
        elif hasattr(self.timer.timeout, "get"):
            self.timer_callbacks = self.timer.timeout.get()
        else:
            self.timer_connection = self.timer.timeout.connect(self.poll)
        if self.timer_callbacks is not None:
            self.timer_callbacks.append(self.poll)
        self["items"].onSelectionChanged.append(self.selection)
        self.onLayoutFinish.append(self.initialize)
        self.onClose.append(self.cleanup)

    def set_text(self, name, value):
        self[name].setText(core.native(value))

    def initialize(self):
        # MenuList uses a native listbox, and old skins may ignore font/itemHeight.
        width = getDesktop(0).size().width()
        height = getDesktop(0).size().height()
        try:
            from enigma import gFont
            scale = min(width / 720.0, height / 576.0) if self.sd else min(width / 1280.0, height / 720.0)
            self["items"].l.setFont(gFont(core.native("Regular"), max(14, int(round((22 if self.sd else 24) * scale)))))
            self["items"].l.setItemHeight(max(24, int(round((32 if self.sd else 44) * scale))))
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
            self.set_text("detail", entry["name"] + ("  ·  " if self.sd else "\n\n") + entry.get("group", ""))
        else:
            self.set_text("detail", "Brak pozycji. Użyj zielonego przycisku, aby rozpocząć.")

    def selected(self):
        try:
            i = self["items"].getSelectedIndex()
            return self.visible[i] if 0 <= i < len(self.visible) else None
        except (AttributeError, TypeError):
            return None

    def refresh(self):
        source = self.favorites if self.show_favorites else self.catalog
        self.visible = [r for r in source if (not self.group or r.get("group") == self.group)
                        and (not self.filter or core.folded(self.filter) in core.folded(r["name"]))]
        names = [("[Katalog] " if r.get("directory") else "") + r["name"] for r in self.visible]
        self["items"].setList([core.native(name) for name in names])
        self.set_text("status", ("%s • " % ("Ulubione" if self.show_favorites else "Biblioteka"))
                               + "%d pozycji" % len(self.visible))
        self.selection()

    def persist(self):
        try:
            # Local folder listings are rebuilt; never persist directory shortcuts.
            catalog = [] if APP == "video" else self.catalog
            core.save_state(STATE, {"favorites": self.favorites, "catalog": catalog})
        except (OSError, IOError, ValueError):
            self.set_text("status", "Nie udało się zapisać ustawień.")

    def worker(self, function, on_done):
        if self.busy:
            self.set_text("status", "Trwa wczytywanie…")
            return
        self.busy = True
        self.set_text("status", "Wczytywanie…")
        # Do not dereference Screen after Enigma2 calls doClose()/clears its dict.
        results = self.results
        def task():
            try:
                results.put((on_done, function(), True))
            except Exception:
                results.put((on_done, None, False))
        thread = threading.Thread(target=task)
        thread.daemon = True
        thread.start()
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
            self.set_text("status", "Nie udało się wczytać. Sprawdź źródło, sieć, TLS lub format.")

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
        def convert(value):
            if not self.closed:
                callback(None if value is None else core.text(value))
        self.session.openWithCallback(convert, VirtualKeyBoard, title=core.native(title), text=core.native(text))

    def primary(self):
        if APP == "radio":
            self.ask("Nazwa stacji (puste = Polska)", self.fetch_catalog)
        elif APP == "iptv":
            self.ask("Adres listy M3U/M3U8 lub pełna ścieżka pliku", self.import_playlist)
        else:
            choices = [(p, p) for p in ("/media", "/mnt", "/hdd") if os.path.isdir(p)]
            self.session.openWithCallback(self.choose_folder, ChoiceBox, title=core.native("Dyski i urządzenia USB"), list=choice_rows(choices))

    def choose_folder(self, choice):
        if choice:
            self.open_folder(choice[1])

    def open_folder(self, path):
        def done(rows):
            self.folder = core.text(path)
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
            choices.append(("Wczytaj własną listę stacji M3U", "playlist"))
            choices.append(("Zatrzymaj radio", "stop"))
        if APP == "video" and self.folder:
            choices.append(("Folder nadrzędny", "parent"))
        self.session.openWithCallback(self.option_selected, ChoiceBox, title=core.native("Opcje"), list=choice_rows(choices))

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
            self.session.openWithCallback(self.choose_group, ChoiceBox, title=core.native("Grupy"), list=choice_rows(choices))
        elif action == "refresh":
            self.fetch_catalog("")
        elif action == "playlist":
            self.ask("Adres lub ścieżka własnej listy M3U", self.import_playlist)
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
                self.set_text("status", "Nieprawidłowy adres HTTP(S).")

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
            self.set_text("status", "Źródło jest niedostępne.")
            return
        try:
            ref = eServiceReference(4097, 0, core.native(url))
            ref.setName(core.native(row["name"]))
            if APP == "radio":
                self.started_radio = True
                result = self.session.nav.playService(ref)
                if result not in (0, None):
                    self.restore_radio()
                    self.set_text("status", "Dekoder nie obsłużył tego strumienia.")
                else:
                    self.set_text("status", "Wybrano radio: " + row["name"])
            else:
                from Screens.InfoBar import MoviePlayer
                self.session.openWithCallback(self.movie_closed, MoviePlayer, ref)
        except Exception:
            self.set_text("status", "Nie można uruchomić odtwarzacza dekodera.")

    def movie_closed(self, *args):
        if not self.closed:
            self.set_text("status", "Zakończono odtwarzanie.")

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
                self.set_text("status", "Radio zatrzymane.")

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
        if self.timer_callbacks is not None and self.poll in self.timer_callbacks:
            self.timer_callbacks.remove(self.poll)
        self.timer_connection = None
        self.restore_radio()


def main(session, **kwargs):
    session.open(PakerMedia)


def Plugins(**kwargs):
    return [PluginDescriptor(name=core.native(TITLE), description=core.native("PakerSoft.com • Enigma2 (beta)"),
            where=PluginDescriptor.WHERE_PLUGINMENU, icon=core.native("plugin.png"), fnc=main, needsRestart=False)]
