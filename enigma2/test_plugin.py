# SPDX-License-Identifier: GPL-3.0-or-later
"""Off-device tests: fake E2 modules only; not a receiver playback test."""
import importlib
import pathlib
import sys
import types
import unittest
from unittest.mock import patch
from xml.etree import ElementTree

ROOT = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

class Label:
    def __init__(self, value=""):
        self.value = value
    def setText(self, value):
        self.value = value

class Menu(Label):
    def __init__(self, rows):
        super().__init__()
        self.rows, self.onSelectionChanged = rows, []
        self.l = types.SimpleNamespace()
    def setList(self, rows):
        self.rows = rows
    def up(self): pass
    def down(self): pass
    def pageUp(self): pass
    def pageDown(self): pass
    def getSelectedIndex(self):
        return 0 if self.rows else -1

class Screen(dict):
    def __init__(self, session):
        super().__init__()
        self.session = session
        self.onLayoutFinish, self.onClose = [], []
    def close(self):
        for callback in self.onClose:
            callback()

class Timer:
    def __init__(self):
        self.callback = []
    def start(self, *args):
        pass
    def stop(self):
        pass

class Ref:
    def __init__(self, kind, flags, url):
        self.url = url
    def setName(self, value):
        self.name = value

class Nav:
    def __init__(self):
        self.played = []
    def getCurrentlyPlayingServiceReference(self):
        return "previous"
    def playService(self, ref):
        self.played.append(ref)

class Session:
    def __init__(self):
        self.nav = Nav()
        self.opened = []
    def openWithCallback(self, *args, **kwargs):
        self.opened.append((args, kwargs))

def stub(module, **objects):
    value = types.ModuleType(module)
    value.__dict__.update(objects)
    sys.modules[module] = value

stub("Components.ActionMap", ActionMap=lambda *a, **k: a[1])
stub("Components.Label", Label=Label)
stub("Components.MenuList", MenuList=Menu)
stub("Components.Pixmap", Pixmap=Label)
stub("Plugins.Plugin", PluginDescriptor=type("PluginDescriptor", (), {
    "WHERE_PLUGINMENU":3, "__init__":lambda self, **kw: self.__dict__.update(kw)}))
stub("Screens.ChoiceBox", ChoiceBox=object)
stub("Screens.MessageBox", MessageBox=object)
stub("Screens.Screen", Screen=Screen)
stub("Screens.VirtualKeyBoard", VirtualKeyBoard=object)
stub("Screens.InfoBar", MoviePlayer=object)
stub("enigma", eServiceReference=Ref, eTimer=Timer,
     getDesktop=lambda n: types.SimpleNamespace(size=lambda: types.SimpleNamespace(width=lambda:1280, height=lambda:720)))
plugin = importlib.import_module("plugin.plugin")

class PluginTests(unittest.TestCase):
    def test_registration(self):
        self.assertEqual(plugin.Plugins()[0].name, plugin.TITLE)
        self.assertEqual(plugin.Plugins()[0].icon, "plugin.png")

    def test_layout(self):
        for w, h in ((640, 480), (720, 576), (1280, 720), (1920, 1080), (3840, 2160)):
            screen = ElementTree.fromstring(plugin.build_skin(w, h))
            sw, sh = map(int, screen.attrib["size"].split(","))
            self.assertLessEqual(sw, w)
            self.assertLessEqual(sh, h)
            for widget in screen:
                x, y = map(int, widget.attrib["position"].split(","))
                ww, hh = map(int, widget.attrib["size"].split(","))
                self.assertLessEqual(x + ww, sw)
                self.assertLessEqual(y + hh, sh)

    def test_actions_favorites_playback_and_exit(self):
        session = Session()
        with patch.object(plugin.core, "load_state", return_value={}), patch.object(plugin.core, "save_state"):
            screen = plugin.PakerMedia(session)
            row = plugin.core.item("Test", "https://example.com/stream", "Music")
            screen.replace([row])
            self.assertEqual(screen.selected(), row)
            screen.favorite()
            screen.toggle_favorites()
            self.assertEqual(screen.selected(), row)
            screen.activate()
            if plugin.APP == "radio":
                self.assertEqual(session.nav.played[-1].url, row["url"])
                screen.cleanup()
                self.assertEqual(session.nav.played[-1], "previous")
            else:
                self.assertEqual(session.opened[-1][0][2].url, row["url"])
            screen.back()
            self.assertFalse(screen.show_favorites)

if __name__ == "__main__":
    unittest.main()
