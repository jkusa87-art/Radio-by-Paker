# SPDX-License-Identifier: GPL-3.0-or-later
import hashlib
import importlib.util
import os
import pathlib
import tempfile
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("core", ROOT / "plugin/core.py")
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)

class CoreTests(unittest.TestCase):
    def test_address(self):
        for bad in ["file:///etc/shadow", "javascript:alert(1)", "https://a.com/a\n", "https://x:p@a.com",
                    "https://a.com:99999", "https://a.com/#fragment", "http://127.0.0.1/"]:
            self.assertFalse(core.valid_url(bad, public=True), bad)
        self.assertTrue(core.valid_url("https://example.com/a?token=x"))
        self.assertTrue(core.valid_url("http://192.168.1.10:8080/"))
        self.assertFalse(core.valid_url("http://192.168.1.10:8080/", public=True))

    def test_m3u(self):
        m3u = '''#EXTM3U
#EXTINF:-1 tvg-name="News, live" group-title="News",Stacja 1
https://example.com/1
#EXTINF:-1 group-title='Sport',Stacja 2
http://example.com/2
#EXTINF:-1,Duplicate
https://example.com/1
#EXTINF:-1,Bad
file:///etc/passwd
'''
        entries = core.parse_m3u(m3u)
        self.assertEqual(len(entries), 2)
        self.assertEqual(entries[0]["name"], "Stacja 1")
        self.assertEqual(core.groups(entries), ["News", "Sport"])
        with self.assertRaises(ValueError):
            core.parse_m3u("#EXTM3U\n#EXT-X-TARGETDURATION:5\nhttps://example.com/segment.ts")

    def test_radio_fallback(self):
        data = '[{"name":"Test","url":"https://example.com/radio","country":"Poland"},{"name":"Local","url":"http://127.0.0.1/x"}]'
        with patch.object(core, "read_url", side_effect=[OSError(), data]) as mock:
            self.assertEqual(core.radio_catalog("Test")[0]["name"], "Test")
            self.assertIn("name=Test", mock.call_args.args[0])
            self.assertEqual(mock.call_count, 2)

    def test_local_playlist(self):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d) / "sample.m3u"
            p.write_text("#EXTM3U\n#EXTINF:-1,Test\nhttps://example.com/live")
            self.assertEqual(core.load_playlist(str(p))[0]["name"], "Test")

    def test_private_state(self):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d) / "state.json"
            state = {"favorites":[core.item("Zet", "https://example.com/radio")], "catalog":[]}
            core.save_state(str(p), state)
            self.assertEqual(core.load_state(str(p)), state)
            self.assertEqual(os.stat(p).st_mode & 0o777, 0o600)
            p.write_text("{broken")
            self.assertEqual(core.load_state(str(p)), {})

    def test_package_repeatable(self):
        spec = importlib.util.spec_from_file_location("build", ROOT / "build.py")
        build = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(build)
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            x, y = build.build(pathlib.Path(a)), build.build(pathlib.Path(b))
            self.assertEqual(x.read_bytes(), y.read_bytes())
            self.assertTrue(x.read_bytes().startswith(b"!<arch>\n"))
            self.assertIn(hashlib.sha256(x.read_bytes()).hexdigest(),
                          x.with_name(x.name + ".sha256").read_text())

if __name__ == "__main__":
    unittest.main()
