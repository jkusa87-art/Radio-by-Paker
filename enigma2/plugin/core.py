# SPDX-License-Identifier: GPL-3.0-or-later
"""Native Enigma2 media helpers. No Enigma2 dependencies."""
import ipaddress
import json
import os
import re
import tempfile
from urllib.parse import urlsplit, urlencode
from urllib.request import Request, urlopen

MAX_BYTES = 8 * 1024 * 1024
MAX_ITEMS = 10000
MEDIA = (".mp4", ".mkv", ".avi", ".ts", ".m2ts", ".mov", ".webm", ".mpg", ".mpeg",
         ".m4v", ".wmv", ".flv", ".mp3", ".aac", ".flac", ".ogg", ".wav")
RADIO_SERVERS = ("https://de1.api.radio-browser.info", "https://de2.api.radio-browser.info",
                 "https://all.api.radio-browser.info")


def clean(text, limit=180):
    return " ".join(str(text or "").split())[:limit]


def valid_url(url, public=False):
    if not isinstance(url, str) or not url or len(url) > 8192 or re.search(r"[\s\x00-\x1f\x7f\\]", url):
        return False
    try:
        p = urlsplit(url)
        if p.scheme.lower() not in ("http", "https") or not p.hostname or p.username or p.password or p.fragment:
            return False
        p.port  # force verification of malformed ports
        if public:
            host = p.hostname.rstrip(".").lower()
            if host == "localhost" or host.endswith(".localhost") or "." not in host and ":" not in host:
                return False
            try:
                if not ipaddress.ip_address(host).is_global:
                    return False
            except ValueError:
                if not any(c.isalpha() for c in host):
                    return False
        return True
    except (ValueError, UnicodeError):
        return False


def item(name, url, group=""):
    return {"name": clean(name) or "Media", "url": url, "group": clean(group)}


def read_url(url, limit=MAX_BYTES):
    if not valid_url(url):
        raise ValueError("Invalid address")
    req = Request(url, headers={"User-Agent": "PakerSoft-Enigma2/0.1 (pakersoft.com)",
                                 "Accept": "*/*"})
    # urllib validates HTTPS by default; never disable certificates.
    with urlopen(req, timeout=8) as response:
        if not valid_url(response.geturl()):
            raise ValueError("Invalid redirect")
        content = response.read(limit + 1)
    if len(content) > limit:
        raise ValueError("Size limit")
    return content.decode("utf-8-sig", errors="replace")


def read_local_playlist(path):
    if not os.path.isfile(path) or not path.lower().endswith((".m3u", ".m3u8")):
        raise ValueError("Select an M3U file")
    with open(path, "rb") as f:
        data = f.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("Size limit")
    return data.decode("utf-8-sig", errors="replace")


def split_extinf(line):
    quote = None
    for i, char in enumerate(line):
        if quote:
            if char == quote:
                quote = None
        elif char in ("'", '"'):
            quote = char
        elif char == ",":
            return line[:i], line[i + 1:]
    return line, ""


def parse_m3u(text):
    if not isinstance(text, str) or len(text) > MAX_BYTES:
        raise ValueError("Size limit")
    # HLS manifests describe one stream, not a channel catalogue.
    if any(line.startswith("#EXT-X-") for line in text.splitlines()):
        raise ValueError("HLS manifest; enter as a single stream")
    out, seen, name, group = [], set(), "", ""
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("#EXTINF:"):
            attrs, name = split_extinf(line[len("#EXTINF:"):])
            match = re.search(r'group-title\s*=\s*(?:"([^"]*)"|\'([^\']*)\')', attrs, re.I)
            group = (match.group(1) or match.group(2) or "") if match else ""
        elif line.startswith("#EXTGRP:"):
            group = line.split(":", 1)[1]
        elif not line or line.startswith("#"):
            continue
        else:
            if valid_url(line) and line not in seen:
                seen.add(line)
                out.append(item(name or "Kanał %d" % (len(out) + 1), line, group))
                if len(out) >= MAX_ITEMS:
                    break
            name, group = "", ""
    return out


def load_playlist(source):
    text = read_url(source) if valid_url(source) else read_local_playlist(source)
    result = parse_m3u(text)
    if not result:
        raise ValueError("Empty playlist")
    return result


def radio_catalog(query=""):
    params = {"hidebroken": "true", "order": "clickcount", "reverse": "true", "limit": 300}
    if query:
        params["name"] = clean(query, 100)
    else:
        params["countrycode"] = "PL"
    for server in RADIO_SERVERS:
        try:
            rows = json.loads(read_url(server + "/json/stations/search?" + urlencode(params)))
            if not isinstance(rows, list):
                continue
            result, seen = [], set()
            for row in rows:
                if not isinstance(row, dict):
                    continue
                url = row.get("url_resolved") or row.get("url")
                if not valid_url(url, public=True) or url in seen:
                    continue
                seen.add(url)
                result.append(item(row.get("name"), url, row.get("country") or row.get("tags")))
            return result
        except (ValueError, OSError):
            continue
    raise OSError("Radio catalog unavailable")


def media_entries(folder):
    roots = ("/media", "/mnt", "/hdd")
    real = os.path.realpath(folder)
    allowed = any(real == os.path.realpath(root) or
                  real.startswith(os.path.realpath(root) + os.sep) for root in roots if os.path.isdir(root))
    if not allowed or not os.path.isdir(real):
        raise ValueError("Select a media directory")
    result = []
    with os.scandir(real) as entries:
        for entry in entries:
            if entry.name.startswith("."):
                continue
            # Only follow symlinks if their resolved target stays in the media roots.
            target = os.path.realpath(entry.path)
            if not any(target == os.path.realpath(root) or target.startswith(os.path.realpath(root) + os.sep)
                       for root in roots if os.path.isdir(root)):
                continue
            if entry.is_dir():
                result.append({"name": entry.name, "url": target, "group": "Folder", "directory": True})
            elif entry.is_file() and entry.name.lower().endswith(MEDIA):
                result.append(item(entry.name, target, "Plik lokalny"))
            if len(result) >= MAX_ITEMS:
                break
    return sorted(result, key=lambda x: (not x.get("directory"), x["name"].casefold()))


def valid_record(record):
    if not isinstance(record, dict):
        return False
    url = record.get("url")
    return isinstance(url, str) and (valid_url(url) or
           (url.startswith(("/media/", "/mnt/", "/hdd/")) and url.lower().endswith(MEDIA)))


def load_state(path):
    try:
        with open(path, "rb") as f:
            data = f.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            return {}
        state = json.loads(data.decode("utf-8"))
        if isinstance(state, dict):
            return {key: [item(r.get("name"), r.get("url"), r.get("group")) for r in state.get(key, [])
                          if valid_record(r)][:MAX_ITEMS] for key in ("favorites", "catalog")}
    except (OSError, ValueError, TypeError):
        pass
    return {}


def save_state(path, state):
    payload = json.dumps(state, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(payload) > MAX_BYTES:
        raise ValueError("Size limit")
    fd, tmp = tempfile.mkstemp(prefix=".paker-", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(payload)
            file.flush()
            os.fsync(file.fileno())
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def groups(rows):
    return sorted({r["group"] for r in rows if r.get("group")}, key=str.casefold)
