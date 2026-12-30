# -*- coding: utf-8 -*-
# SPDX-License-Identifier: GPL-3.0-or-later
"""Run on actual Python 2.7/3 with offline E2 API doubles; no network."""
from __future__ import absolute_import, unicode_literals
import os
import shutil
import sys
import tempfile
import types
import unittest
from xml.etree import ElementTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plugin import core

class Bag(object):
    def __init__(self, **kw):
        self.__dict__.update(kw)

class Label(object):
    def __init__(self, value=""):
        self.setText(value)
    def setText(self, value):
        assert isinstance(value, bytes if core.PY2 else str)
        self.value = value

class Menu(object):
    def __init__(self, rows):
        self.rows, self.onSelectionChanged = rows, []
        self.l = Bag()
        self.index = 0
    def setList(self, rows):
        assert all(isinstance(row, bytes if core.PY2 else str) for row in rows)
        self.rows = rows
        self.index = 0
    def getSelectedIndex(self): return self.index if self.rows else -1
    def up(self): self.index = max(0, self.index - 1)
    def down(self): self.index = min(len(self.rows)-1, self.index + 1)
    def pageUp(self): self.up()
    def pageDown(self): self.down()

class Screen(dict):
    def __init__(self, session):
        dict.__init__(self)
        self.session = session
        self.onLayoutFinish, self.onClose = [], []
    def close(self):
        for callback in self.onClose:
            callback()

class Timer(object):
    def __init__(self): self.callback = []
    def start(self, *args): pass
    def stop(self): pass

class LegacyTimer(object):
    def __init__(self):
        self.callbacks = []
        self.timeout = Bag(get=lambda: self.callbacks)
    def start(self, *args): pass
    def stop(self): pass

class Ref(object):
    def __init__(self, kind, flags, url):
        assert isinstance(url, bytes if core.PY2 else str)
        self.url = core.text(url)
    def setName(self, value):
        assert isinstance(value, bytes if core.PY2 else str)
        self.name = core.text(value)

class Nav(object):
    def __init__(self): self.played = []
    def getCurrentlyPlayingServiceReference(self): return "previous"
    def playService(self, ref): self.played.append(ref)

class Session(object):
    def __init__(self):
        self.nav = Nav()
        self.opened = []
    def openWithCallback(self, *args, **kwargs):
        self.opened.append((args, kwargs))

def stub(module, **objects):
    value = types.ModuleType(str(module))
    value.__dict__.update(objects)
    sys.modules[module] = value

def stub_parent(name):
    value = types.ModuleType(str(name))
    value.__path__ = []
    sys.modules[name] = value

for parent in ("Components", "Plugins", "Screens"):
    stub_parent(parent)
stub("Components.ActionMap", ActionMap=lambda *a, **k: a[1])
stub("Components.Label", Label=Label)
stub("Components.MenuList", MenuList=Menu)
stub("Components.Pixmap", Pixmap=lambda: Bag())
stub("Plugins.Plugin", PluginDescriptor=type(str("PluginDescriptor"), (), {
    "WHERE_PLUGINMENU":3, "__init__":lambda self, **kw: self.__dict__.update(kw)}))
stub("Screens.ChoiceBox", ChoiceBox=object)
stub("Screens.Screen", Screen=Screen)
stub("Screens.VirtualKeyBoard", VirtualKeyBoard=object)
stub("Screens.InfoBar", MoviePlayer=object)
stub("enigma", eServiceReference=Ref, eTimer=Timer,
     getDesktop=lambda n: Bag(size=lambda: Bag(width=lambda:720, height=lambda:576)))

from plugin import plugin

class RuntimeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.old_state = plugin.STATE
        plugin.STATE = os.path.join(self.tmp, "state.json")
    def tearDown(self):
        plugin.STATE = self.old_state
        shutil.rmtree(self.tmp)
    def test_unicode_m3u(self):
        rows = core.parse_m3u("#EXTM3U\n#EXTINF:-1 group-title=\"Polska\",Śląsk Łódź\nhttps://example.com/a")
        self.assertEqual(rows[0]["name"], "Śląsk Łódź")
        self.assertEqual(core.text(core.native(rows[0]["name"])), "Śląsk Łódź")
        core.save_state(plugin.STATE, {"favorites": rows, "catalog": rows})
        self.assertEqual(core.load_state(plugin.STATE)["favorites"], rows)
    def test_private_hosts_legacy_no_ipaddress(self):
        prev = core.ipaddress
        core.ipaddress = None
        try:
            for url in ("http://127.0.0.1", "http://192.168.1.1", "http://0x7f.0.0.1", "http://169.254.1.1",
                        "http://100.64.0.1", "http://[::1]", "http://10.0.0.1"):
                self.assertFalse(core.valid_url(url, public=True), url)
            self.assertTrue(core.valid_url("https://example.com/abc", public=True))
        finally:
            core.ipaddress = prev
    def test_legacy_tls_fails_closed(self):
        previous = core.ssl
        core.ssl = None
        try:
            self.assertRaises(ValueError, core.read_url, "https://example.com/")
            self.assertRaises(ValueError, core.VerifiedRedirect(False).redirect_request,
                              core.Request(core.native("http://example.com/")), None, 302, "", {}, "https://example.com/")
            self.assertRaises(ValueError, core.VerifiedRedirect(True).redirect_request,
                              core.Request(core.native("https://example.com/")), None, 302, "", {}, "http://example.com/")
        finally:
            core.ssl = previous
    def test_definition_and_sd_layout(self):
        self.assertEqual(core.text(plugin.Plugins()[0].name), core.text(plugin.TITLE))
        for width, height in ((640,480), (720,576), (1280,720), (1920,1080)):
            screen = ElementTree.fromstring(plugin.build_skin(width,height).encode("utf-8"))
            sw, sh = map(int, screen.attrib["size"].split(","))
            self.assertTrue(sw <= width and sh <= height)
            for widget in screen:
                x,y = map(int, widget.attrib["position"].split(","))
                w,h = map(int, widget.attrib["size"].split(","))
                self.assertTrue(x+w <= sw and y+h <= sh)
    def test_navigation_and_selection(self):
        session = Session()
        screen = plugin.PakerMedia(session)
        rows = [core.item("Łódź", "https://example.com/1"), core.item("Żary", "https://example.com/2")]
        screen.replace(rows)
        screen["actions"]["down"]()
        self.assertEqual(screen.selected(), rows[1])
        screen.favorite()
        screen.toggle_favorites()
        self.assertEqual(screen.selected(), rows[1])
        screen.activate()
        if plugin.APP == "radio":
            self.assertEqual(session.nav.played[-1].url, rows[1]["url"])
            screen.cleanup()
            self.assertEqual(session.nav.played[-1], "previous")
        else:
            self.assertEqual(session.opened[-1][0][2].url, rows[1]["url"])
        self.assertEqual(core.load_state(plugin.STATE)["favorites"], [rows[1]])
    def test_legacy_timer_and_background_close(self):
        previous = plugin.eTimer
        plugin.eTimer = LegacyTimer
        try:
            screen = plugin.PakerMedia(Session())
            self.assertEqual(len(screen.timer_callbacks), 1)
            screen.cleanup()
            self.assertEqual(screen.timer_callbacks, [])
        finally:
            plugin.eTimer = previous
    def test_keyboard_utf8_roundtrip(self):
        screen = plugin.PakerMedia(Session())
        result = []
        screen.ask("Nazwa", result.append)
        callback = screen.session.opened[-1][0][0]
        callback(core.native("Żółć"))
        self.assertEqual(result, ["Żółć"])
    def test_thread_result(self):
        screen = plugin.PakerMedia(Session())
        screen.worker(lambda: ["ok"], lambda rows: setattr(screen, "worker_result", rows))
        import time
        for unused in range(100):
            screen.poll()
            if not screen.busy: break
            time.sleep(.01)
        self.assertEqual(screen.worker_result, ["ok"])

if __name__ == "__main__":
    unittest.main()
