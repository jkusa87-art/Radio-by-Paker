#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a reproducible pair of native Enigma2 .ipks, without network."""
import argparse
import gzip
import hashlib
import io
import runpy
import tarfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
VERSION = "0.1.1-beta.1"


def archive(files):
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb", mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w", format=tarfile.GNU_FORMAT) as tar:
            for name, data in files.items():
                entry = tarfile.TarInfo("./" + name)
                entry.mtime, entry.mode, entry.uid, entry.gid = 0, 0o644, 0, 0
                entry.size = len(data)
                tar.addfile(entry, io.BytesIO(data))
    return out.getvalue()


def ar(members):
    out = bytearray(b"!<arch>\n")
    for name, data in members:
        header = (
            "%-16s%-12d%-6d%-6d%-8s%-10d`\n" % (name + "/", 0, 0, 0, "100644", len(data))
        ).encode("ascii")
        assert len(header) == 60
        out += header + data
        if len(data) % 2:
            out += b"\n"
    return bytes(out)


def build(output, major=3):
    cfg = runpy.run_path(str(HERE / "plugin" / "settings.py"))
    package = cfg["PACKAGE"]
    folder = cfg["FOLDER"]
    dependency = "python-core (>= 2.7)" if major == 2 else "python3-core"
    meta = ("Package: %s\nVersion: %s\nArchitecture: all\nSection: extra\n"
            "Priority: optional\nMaintainer: PakerSoft.com <pakersoft@gmail.com>\n"
            "Depends: enigma2, %s\nHomepage: https://pakersoft.com\n"
            "Description: %s native Enigma2 extension (Python %d, experimental beta).\n"
            % (package, VERSION, dependency, cfg["LABEL_ASCII"], major)).encode("ascii")
    base = "usr/lib/enigma2/python/Plugins/Extensions/" + folder + "/"
    files = {base + name: (HERE / "plugin" / name).read_bytes()
             for name in ("__init__.py", "plugin.py", "core.py", "settings.py", "plugin.png", "brand-sd.png")}
    files["usr/share/doc/" + package + "/COPYING"] = (HERE.parent / "LICENSE.txt").read_bytes()
    members = [("debian-binary", b"2.0\n"), ("control.tar.gz", archive({"control": meta})),
               ("data.tar.gz", archive(dict(sorted(files.items()))))]
    # Older opkg builds use the historical gzip-tar IPK format; new ones
    # accept the ar format. Both contain identical portable source code.
    blob = archive(dict(members)) if major == 2 else ar(members)
    output.mkdir(parents=True, exist_ok=True)
    name = package + "_" + VERSION + "_py%d_all.ipk" % major
    (output / name).write_bytes(blob)
    (output / (name + ".sha256")).write_text(hashlib.sha256(blob).hexdigest() + "  " + name + "\n",
                                             encoding="ascii")
    return output / name


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=HERE / "dist")
    parser.add_argument("--python-major", type=int, choices=(2, 3))
    options = parser.parse_args()
    for major in (options.python_major,) if options.python_major else (2, 3):
        print(build(options.out, major))
