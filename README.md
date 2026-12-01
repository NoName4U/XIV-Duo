# Thor XIV Companion

A **Final Fantasy XIV** second-screen companion for the **AYN Thor** (or any phone, tablet or browser): a touch hotbar with real cooldowns, a live zone map with in-game POIs, and chat — fed by the game running on your PC over your LAN.

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Platform: Windows + Android](https://img.shields.io/badge/platform-Windows%20%2B%20Android-informational)
![Languages: EN / ES / PT-BR](https://img.shields.io/badge/languages-EN%20%7C%20ES%20%7C%20PT--BR-success)

```text
FFXIV + Dalamud plugin (PC)  ──LAN WebSocket/HTTP──▶  PWA (browser or Thor APK)
```

> Status: **beta**. Built and tested against FFXIV 7.x + Dalamud API 15 on Windows, with the APK on an AYN Thor (Cocoon OS). Game patches can break Dalamud plugins at any time.

## What it does

- **Hotbar** — per-job touch hotbar with grid presets (2×2 / 3×3 / 4×4), three slot kinds (`command`, `sequence`, `Skill` from your class catalog), drag & drop editing, long-press tooltips and JSON import/export. **Each job keeps its own bar** and switches automatically when you change class.
- **Real cooldowns** — skill buttons read live recast from `ActionManager`; a charging button shows the remaining seconds instead of firing.
- **Live map** — the current zone with the player pin on the game's exact coordinate system, zoom/pan and camera modes. POIs (aetheryte, aethernet, shops, quest markers, gates) come from the game's own `MapMarker` data via the plugin, so they appear as soon as the zone loads — no need to open the map first.
- **Chat** — colored channel log plus a send bar (Say / Party / LS1) using the same human-tap executor.
- **Split view** — map on the left, hotbar on the right, persisted between sessions.
- **Three languages** — English, Español and Português (Brasil) in Settings; defaults to your device language.
- **Demo mode** — full UI with simulated data, no game required (also announced offline in the APK).

## ⚠️ Legal & safety notices — read first

- Unofficial fan project, **not affiliated with Square Enix**. FINAL FANTASY XIV © Square Enix Co., Ltd.
- Depends on [XIVLauncher/Dalamud](https://github.com/goatcorp/Dalamud), a third-party tool governed by the game's terms — use at your own risk; game patches may break the plugin at any time.
- **This is not automation.** The executor only injects static `/commands` and skills via `ActionManager.UseAction` (the exact same path as pressing the in-game hotbar button) when **you tap** on the second screen. Nothing reacts to game events, nothing loops, nothing plays for you.
- **Privacy:** the bridge listens **on your LAN only** — no port forwarding, no cloud, no accounts. The only optional outbound traffic is public data: zone map images and icons from the XIVAPI CDN (allowed under SE's fan-content guidelines for non-commercial use). No character data leaves your devices beyond the LAN stream; UI preferences live in the device's `localStorage`.
- No game assets are redistributed in this repository.

## Requirements

- **PC**: Windows with XIVLauncher + Dalamud (API 15), FFXIV 7.x.
- **Second screen**: any modern browser, or the APK (Android 13+; tested on AYN Thor / Cocoon OS).
- PC and second screen on the **same LAN**.
- Optional internet on the device for map images (cached after first visit).

## Quick start

### 1. Bridge plugin on the PC

1. Download `ThorXivBridge-<version>.zip` from [Releases](../../releases) and extract it to a fixed folder, e.g. `C:\Tools\ThorXivBridge`.
2. In game: `/xlsettings` → **Experimental** → *Dev Plugin Locations* → add `C:\Tools\ThorXivBridge\ThorXivBridge.dll` → save.
3. `/xlplugins` → **Dev Tools** → enable **Thor XIV Companion Bridge**.
4. `/thorxiv` in chat prints the bridge URL (`http://<PC-IP>:11436/`) and the number of connected clients.
5. Allow inbound **TCP 11436** (and **UDP 5353** for mDNS discovery) in the Windows firewall — **private networks only**.

### 2. Companion on the second screen

- **APK (recommended on Thor)**: install `thorxiv-companion-<version>.apk` (allow unknown apps). It auto-discovers the bridge (mDNS + subnet scan), lands on the lower display under Cocoon OS, and never takes input focus from the game. No PC? It falls back to demo mode.
- **Browser**: open `http://<PC-IP>:11436/` on the second screen. Nothing else to install.

## Using it

| Tab | What you get |
|---|---|
| **Hotbar** | Tap to run; ✏️ Edit to configure, drag to move/swap, long-press for tooltips; ⚙️ has grid presets, job chip and JSON export/import; ◫ toggles split view. |
| **Map** | Zone background, player pin, zoom +/− and pan; ◎ cycles auto-frame → follow → explore. POIs: cyan diamond = aetheryte, gold = aethernet, triangle = district, dots = shops/quests/gates. |
| **Chat** | Channel log and a send bar (Say / Party / LS1). |
| **Settings** | Language (EN / ES / PT-BR), custom WebSocket endpoint, demo toggle. |

The hotbar only executes **when you tap** — equivalent to pressing an in-game button. That property is intentional and will not change.

## Configuration

Optional `thorxiv.json` next to the plugin DLL (camelCase keys; also read from `%APPDATA%\XIVLauncher\thorxiv.json`):

| Key | Default | Meaning |
|---|---|---|
| `port` | `11436` | HTTP/WebSocket port |
| `broadcastMs` | `200` | WebSocket broadcast interval (5 Hz) |
| `pollMs` | `100` | game-state polling interval |
| `chatEnabled` | `true` | include chat in the snapshot |
| `commandsEnabled` | `true` | allow `POST /api/command` (tap executor) |
| `sequenceDelayMs` | `200` | delay between lines of a sequence |
| `mapsDirectory` | `""` | optional folder with `{mapId}.{png,jpg,webp}` local maps |
| `staticRoot` | `""` | companion files root (default: `companion/` next to the DLL) |

## Troubleshooting

- **The app can't find the bridge** — confirm both devices are on the same LAN, the Windows firewall allows inbound TCP 11436 + UDP 5353 on private networks, and use the PC's LAN IP. You can always set the WebSocket endpoint manually in **Settings** (`ws://<PC-IP>:11436/ws`).
- **Plugin missing in Dalamud** — the *Dev Plugin Locations* entry must point at `ThorXivBridge.dll`; enable it under **Dev Tools**, then check `/xllog`.
- **Map is blank** — the background image needs internet the first time (it is cached afterwards); the POIs themselves come from the game, not the CDN.
- **Plugin broke after a patch** — Dalamud plugins are version-bound; wait for a Dalamud update and rebuild/reinstall the plugin.
- **Thor lower screen** — the APK targets the vendor's presentation display; it may appear on the upper screen first while the game session is starting.

## Security & privacy

- LAN-only by design: no port forwarding, no cloud relay, no telemetry.
- `/api/command` is allow-listed to `command | skill | sequence` and only acts on explicit taps; error responses never include stack traces.
- Secrets, if any, belong in a local `thorxiv.json`/`.env` — never in commits. See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Build from source

```bash
# plugin (needs .NET 10 SDK + Dalamud refs via DALAMUD_HOME)
dotnet build dalamud-plugin/ThorXivBridge -c Release   # -> bin/Release/ThorXivBridge/latest.zip

# protocol validation without the game
dotnet build tests/ServerHarness -c Release
dotnet tests/ServerHarness/bin/Release/net10.0/ServerHarness.dll companion 11437 &
node scripts/smoke.mjs 11437

# APK (JDK 17 + Android build-tools + android-33 platform; Gradle-free, see scripts/build-apk.sh)
APK_VERSION_NAME=x.y.z APK_VERSION_CODE=n scripts/build-apk.sh
```

The PWA is vanilla JS with no build step. See [AGENTS.md](AGENTS.md) for the per-round workflow and engineering notes.

## Project layout

| Path | What it is |
|---|---|
| `dalamud-plugin/ThorXivBridge/` | Dalamud plugin (C#/.NET): live state (HP/MP, job, zone, map coords, target, party, chat, cooldowns), native command executor, PWA + WebSocket server |
| `companion/` | PWA: hotbar, map, chat, split view, i18n, demo mode |
| `android-app/` | Android APK (WebView) for the Thor's lower screen: mDNS/TCP discovery, focus-safe window |
| `tests/` + `scripts/` | Protocol harness, smoke/DOM tests, build and deploy helpers |

## Protocol (summary)

- `GET /` → PWA · `GET /api/state` → snapshot · `GET /api/actions` → current class catalog · `GET /api/macros` → your macros · `WS /ws` → continuous snapshot broadcast · `POST /api/command` → `{type: command|skill|sequence, ...}` (allow-listed, human-triggered)

Coordinate systems follow the official datamining docs (`xivapi/ffxiv-datamining/docs/MapCoordinates.md`); map images and icons come from the XIVAPI v2 CDN.

## Roadmap

Done: per-job hotbar with cooldowns and drag & drop, split view, online map with in-game POIs, chat with sending, EN/ES/PT-BR UI.

Next: quest/duty tracker, party buffs layer, consumable presets, themes and accessibility. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first — in particular the **no-automation** policy, which is a hard constraint.

## Credits

- [goatcorp](https://github.com/goatcorp) — Dalamud / XIVLauncher, FFXIVClientStructs, Lumina
- [XIVAPI](https://xivapi.com) — game data API and icon/map CDN; [ffxiv-datamining](https://github.com/xivapi/ffxiv-datamining) for the map coordinate formulas
- XIVMap / XIVApp communities — map geometry references
- Square Enix — FFXIV and all game assets (none are redistributed here)
- Maintained by **phyro**, developed with AI agents (opencode + Hermes) since 2026-11

## License

MIT — see [LICENSE](LICENSE). Game imagery remains © Square Enix.
