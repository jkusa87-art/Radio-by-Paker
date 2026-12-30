#!/usr/bin/env python3
"""Verify both published package formats, payloads, and SHA-256 files."""
import argparse
import hashlib
import io
import runpy
import tarfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CFG = runpy.run_path(str(HERE / "plugin/settings.py"))

def unpack_tar(blob):
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as t:
        return {member.name.removeprefix("./"): t.extractfile(member).read()
                for member in t.getmembers() if member.isfile()}

def outer(blob):
    if not blob.startswith(b"!<arch>\n"):
        return unpack_tar(blob)
    members = {}
    i = 8
    while i < len(blob):
        header = blob[i:i+60]
        assert len(header) == 60 and header[58:60] == b"`\n"
        name = header[:16].decode("ascii").strip().rstrip("/")
        size = int(header[48:58].decode())
        i += 60
        members[name] = blob[i:i+size]
        i += size + (size % 2)
    assert i == len(blob)
    return members

def verify(folder):
    for major in (2,3):
        name = CFG["PACKAGE"] + "_0.1.1-beta.1_py%d_all.ipk" % major
        p = folder / name
        blob = p.read_bytes()
        assert hashlib.sha256(blob).hexdigest() == p.with_name(name+".sha256").read_text().split()[0]
        members = outer(blob)
        assert set(members) == {"debian-binary","control.tar.gz","data.tar.gz"}
        assert members["debian-binary"] == b"2.0\n"
        control = unpack_tar(members["control.tar.gz"])["control"].decode("ascii")
        assert "Package: " + CFG["PACKAGE"] in control
        assert "Architecture: all" in control and "Version: 0.1.1-beta.1" in control
        assert ("python-core (>= 2.7)" if major == 2 else "python3-core") in control
        data = unpack_tar(members["data.tar.gz"])
        root = "usr/lib/enigma2/python/Plugins/Extensions/" + CFG["FOLDER"] + "/"
        names = ["__init__.py","plugin.py","core.py","settings.py","plugin.png","brand-sd.png"]
        for file in names:
            assert data[root + file] == (HERE / "plugin" / file).read_bytes()
        assert data["usr/share/doc/" + CFG["PACKAGE"] + "/COPYING"] == (HERE.parent / "LICENSE.txt").read_bytes()
        assert len(data) == 7
        print(name, "OK")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", type=Path, default=HERE / "dist")
    verify(parser.parse_args().dir)
