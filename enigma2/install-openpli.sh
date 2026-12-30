#!/bin/sh
# PakerSoft.com OpenPLi compatibility beta installer.
# No system upgrade, no force options, no unattended GUI restart.
set -eu

fail() { printf '%s\n' "$*" >&2; exit 1; }

python2_cmd=
python3_cmd=
for candidate in python2.7 python2 python python3; do
    if command -v "$candidate" >/dev/null 2>&1; then
        version=$("$candidate" -c 'import sys; sys.stdout.write("%d.%d" % sys.version_info[:2])' 2>/dev/null || :)
        case "$version" in
            2.7) [ -n "$python2_cmd" ] || python2_cmd="$candidate" ;;
            3.*) [ -n "$python3_cmd" ] || python3_cmd="$candidate" ;;
        esac
    fi
done

# Read the actual running E2 process, not merely an installed interpreter.
detect_major() {
    detected=
    if command -v pidof >/dev/null 2>&1; then
        for pid in $(pidof enigma2 2>/dev/null || :); do
            case "$pid" in *[!0-9]*|'') continue ;; esac
            maps="/proc/$pid/maps"
            if [ -r "$maps" ]; then
                if grep -q 'libpython2\.7' "$maps"; then echo 2; return; fi
                if grep -q 'libpython3\.' "$maps"; then echo 3; return; fi
            fi
        done
    fi
    if [ -n "$python2_cmd" ] && [ -z "$python3_cmd" ]; then echo 2; return; fi
    if [ -n "$python3_cmd" ] && [ -z "$python2_cmd" ]; then echo 3; return; fi
    # When both are installed, use the known OpenPLi image series only.
    if [ -r /etc/issue ]; then
        detected=$(tr A-Z a-z < /etc/issue | sed -n 's/.*openpli[^0-9]*\([0-9][0-9]*\)\..*/\1/p' | head -n 1)
        case "$detected" in
            4|5|6|7|8) echo 2; return ;;
            9|10) echo 3; return ;;
        esac
    fi
    return 1
}
major=$(detect_major) || fail "Cannot identify the Enigma2 Python ABI. Select the matching IPK manually; no changes made."
case "$major" in
    2) interpreter=$python2_cmd ;;
    3) interpreter=$python3_cmd ;;
    *) fail "Unsupported Python version." ;;
esac
[ -n "$interpreter" ] || fail "Required Python interpreter not present. No changes made."
printf 'Detected Enigma2 Python %s (%s).\n' "$major" "$interpreter"

if [ "${1:-}" = "--check" ]; then exit 0; fi
localdir=
if [ "${1:-}" = "--local" ]; then
    [ "$#" -ge 2 ] || fail "Usage: --local DIRECTORY [radio|video|iptv|all]"
    localdir=$2
    [ -d "$localdir" ] || fail "Local directory does not exist."
    shift 2
fi
[ "$#" -le 1 ] || fail "Usage: [--local DIRECTORY] [radio|video|iptv|all]"
case "${1:-all}" in
    radio|video|iptv) apps=$1 ;;
    all) apps="radio video iptv" ;;
    *) fail "Unknown application; no changes made." ;;
esac
[ "$(id -u)" = 0 ] || fail "Run as a user authorized to install opkg packages."
command -v opkg >/dev/null 2>&1 || fail "This system has no opkg; no changes made."
# Standard library modules required by the plugin. No runtime is installed/upgraded.
"$interpreter" -c 'import json, tempfile, socket, threading, xml.sax, hashlib, sys; sys.stdout.write("Python libraries OK\n")' || fail "Required Python standard library is incomplete. Use the image's official packages or install manually."
tmp=$(mktemp -d "/tmp/paker-openpli.XXXXXX") || fail "Cannot create temporary directory."
trap 'rm -rf "$tmp"' 0
trap 'exit 1' 1 2 3 15

download() {
    dest=$1
    url=$2
    if command -v curl >/dev/null 2>&1; then
        if curl -fL --connect-timeout 15 --max-time 120 -o "$dest" "$url"; then return 0; fi
    fi
    if command -v wget >/dev/null 2>&1; then
        wget -O "$dest" "$url" && return 0
    fi
    return 1
}

for app in $apps; do
    package="enigma2-plugin-extensions-paker${app}_0.1.1-beta.1_py${major}_all.ipk"
    case "$app" in
        radio) repo=Radio-by-Paker ;;
        video) repo=Video-by-Paker ;;
        iptv) repo=IPTV-by-Paker ;;
    esac
    case "$app:$major" in
        radio:2) expected=471cb63b512dd31648562210392e6302dfb7a683a6a17dcd67a8517cc25eadfc ;;
        radio:3) expected=6f00321421b67ffcb7f4fb75d26d72691853e26eb8570623bc76156e2c1e3735 ;;
        video:2) expected=cb30f435f86bfae5fcced2c608245c182ff16db6e42b98e83b9867998d83d9ba ;;
        video:3) expected=5079c6e2bc7fdef38e57f5e0aa5baf1c87e4b4e9f607440c34f05b8870c58d99 ;;
        iptv:2) expected=753112d14f2aff38e17f5f7a6960151905bd20393bef816e33d0d331040a4c2f ;;
        iptv:3) expected=4d765d9ddd65799f869ca6bf82c50fb2f3d735169c0a681cbfafde63ad628aa4 ;;
        *) fail "Missing package checksum." ;;
    esac
    if [ -n "$localdir" ]; then
        cp "$localdir/$package" "$tmp/$package" || fail "Missing local IPK: $package"
    else
        url="https://raw.githubusercontent.com/jkusa87-art/$repo/enigma2-beta-0.1.0/enigma2/dist/$package"
        download "$tmp/$package" "$url" || fail "Download failed. Download on a PC, verify and use --local. Never disable TLS verification."
    fi
    if command -v sha256sum >/dev/null 2>&1; then
        actual=$(sha256sum "$tmp/$package" | awk '{print $1}')
    else
        actual=$("$interpreter" -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$tmp/$package")
    fi
    [ "$actual" = "$expected" ] || fail "Invalid SHA-256 for $package. No packages installed."
    printf 'SHA-256 OK: %s\n' "$package"
done

# Stage and verify all selected downloads before making changes.
installed=
for app in $apps; do
    package="enigma2-plugin-extensions-paker${app}_0.1.1-beta.1_py${major}_all.ipk"
    if opkg install "$tmp/$package"; then
        installed="$installed $app"
    else
        fail "Installation failed for $app. Installed before failure:$installed"
    fi
done
printf 'Installed:%s. Open Menu > Plugins; if needed restart GUI from the menu.\n' "$installed"
