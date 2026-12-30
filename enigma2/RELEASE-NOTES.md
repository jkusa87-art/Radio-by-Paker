# Radio by Paker — Enigma2 / OpenPLi 0.1.1-beta.1

**Publiczna beta / Public beta.** Separate Enigma2 release; existing Windows, Linux and Android stable releases are unchanged.

- Native Python 2.7 and Python 3 extensions, independent of CPU architecture.
- Approved PakerSoft branding, SD/HD interface and remote navigation.
- Two IPK packages, SHA-256 checksums, and an installer detecting the Enigma2 Python ABI. No forced dependencies, system upgrade or TLS bypass.
- Target: OpenPLi 4–8.3 (Python 2.7), OpenPLi 9–10 (Python 3). Real receiver installation, codecs, TLS and playback still need hardware verification; older OpenPLi is not guaranteed. 
- Install via Menu > Plugins after running opkg. If needed restart the GUI manually.

Choose the IPK matching the receiver, or use `install-openpli.sh radio`. For all three use `install-openpli.sh all` only after all three prereleases are published. Transfer packages locally if TLS on your receiver is outdated. The `enigma2-release.json` manifest is intended for future Menedżer Paker for Enigma2 integration; this prerelease is not marked Latest.

[Installation, supported functions and limitations](https://github.com/jkusa87-art/Radio-by-Paker/blob/enigma2-v0.1.1-beta.1/enigma2/README.md)
