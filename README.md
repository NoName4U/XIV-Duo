# XIV Duo Companion

A **Final Fantasy XIV** second-screen companion for dual-screen handhelds (made with the **Retroid Pocket Duo** in mind) or any phone, tablet or browser. It gives you a touch hotbar with real cooldowns, a live zone map with in-game markers, and chat. The game streams to the top screen; this runs on the bottom one.

```text
FFXIV + Dalamud plugin (PC)  ──LAN WebSocket/HTTP──▶  web app (browser or Android APK) on the second screen
```

> **Based on [Thor XIV Companion](https://github.com/PhyroPhyro/thor-xiv-companion) by phyro** (MIT license, kept in [LICENSE](LICENSE)). This is a personal fork. The original git history is kept, so you can still pull in their updates (see [Keeping up with the original](#keeping-up-with-the-original)).

Status: **beta**. Built against FFXIV 7.x + Dalamud API 15 on Windows. Game patches can break Dalamud plugins at any time.

## What it does

- **Hotbar**: a touch hotbar for each job, with 2×2, 3×3 or 4×4 grids. Slots can be a `/command`, a multi-line sequence, or a skill from your class. You can drag and drop slots, long-press for tooltips, and import or export layouts as JSON. Each job keeps its own bar, and the bar switches when you change class.
- **Real cooldowns**: skill buttons show the live recast time and won't fire while charging.
- **Live map**: the current zone with your position and facing, zoom and pan, and markers (aetherytes, aethernet, shops, quests, gates) read from the game.
- **Chat**: a colored channel log and a send bar for Say, Party and LS1.
- **Split view**: map on the left and hotbar on the right.
- **Languages**: English, Español and Português (Brasil).
- **Demo mode**: the full UI with fake data, so you can try it without the game.
- **Pairing key**: only devices you've paired can read game data or press buttons.

## ⚠️ Read first

- This is an unofficial fan project, **not affiliated with Square Enix**. FINAL FANTASY XIV © Square Enix Co., Ltd.
- It needs [XIVLauncher/Dalamud](https://github.com/goatcorp/Dalamud), a third-party tool that is against the game's terms. Use it at your own risk.
- **It doesn't automate anything.** A button press runs a static `/command` or uses a skill through `ActionManager.UseAction`, the same path as pressing an in-game hotbar button, and only when you tap. Nothing reacts to game events, loops or plays for you. Keep it that way.
- **LAN only.** No port forwarding, no cloud, no accounts. The only optional internet traffic is map images and icons from the XIVAPI CDN.

## Setup on the Retroid Pocket Duo

The top screen streams the game; the bottom screen shows this companion.

### 1. PC: game streaming

Install **[Apollo](https://github.com/ClassicOldSong/Apollo)** or **[Sunshine](https://github.com/LizardByte/Sunshine)** on the PC. Install **Moonlight** on the Duo and run it on the top screen.

### 2. PC: the bridge plugin

1. Build the plugin (see [Building](#building)) or take a zip you built earlier. Extract it to a fixed folder, e.g. `C:\Tools\XivDuoBridge`.
2. In game: `/xlsettings` → **Experimental** → *Dev Plugin Locations*. Add `C:\Tools\XivDuoBridge\XivDuoBridge.dll` and save.
3. `/xlplugins` → **Dev Tools** → enable **XIV Duo Companion Bridge**.
4. In the Windows firewall, allow inbound **TCP 11436** (and **UDP 5353** for auto-discovery) on **private networks only**.

### 3. Pair the bottom screen

Type **`/xivduo`** in game. It prints:

```text
[XIV Duo v0.6.0] Open on the second screen: http://192.168.1.20:11436/?key=k7m2pqx9ab
[XIV Duo] Pairing key: k7m2pqx9ab | connected devices: 0
```

- **Browser (simplest):** open that link once in the browser on the bottom screen. The device stores the key and removes it from the address bar. After that, `http://<PC-IP>:11436/` is enough. Use the browser's "Add to home screen" to make it feel like an app.
- **APK:** install `xivduo-companion-<version>.apk` (allow "Install unknown apps" for your file manager or browser). It looks for the PC on its own. Tap the PC it finds and type the pairing key in **Settings**, or tap **Enter address** and paste the whole `/xivduo` link. **Try demo mode** works with no PC at all. On a dual-screen handheld it tries to move itself to the bottom screen without taking input focus from Moonlight; on a normal phone it behaves like any app.

If the key is missing or wrong, the app opens Settings and says so. `/xivduo newkey` makes a new key and unpairs every device.

> **The Duo is untested so far.** The APK looks for a "presentation" display (how the AYN Thor exposes its lower screen) and otherwise any display that isn't the main one. If it opens on the top screen, use the browser route, or the Duo's own setting for choosing which screen an app runs on.

## Using it

| Tab | What you get |
|---|---|
| **Hotbar** | Tap to run. ✏️ edits: drag to move or swap, long-press for tooltips. ⚙️ has grid presets, the job chip and JSON export/import. ◫ toggles split view. |
| **Map** | Zone map, your position, zoom +/− and pan. ◎ cycles auto-frame → follow → explore. Cyan diamond = aetheryte, gold = aethernet, triangle = district, dots = shops, quests and gates. |
| **Chat** | Channel log and a send bar (Say / Party / LS1). |
| **Settings** | Pairing key, language, a custom WebSocket address, and demo mode. |

## Configuration

`xivduo.json` next to the plugin DLL, or `%APPDATA%\XIVLauncher\xivduo.json` (keys in camelCase). The plugin creates it on first run to store the pairing key.

| Key | Default | Meaning |
|---|---|---|
| `accessKey` | random | The pairing key. Created on first run; `/xivduo newkey` replaces it. |
| `requireKey` | `true` | `false` turns the pairing key off. Not recommended: anything on your network could then send commands to the game. |
| `port` | `11436` | HTTP/WebSocket port |
| `broadcastMs` | `200` | How often state is pushed to the screen (5 Hz) |
| `pollMs` | `100` | How often game state is read |
| `chatEnabled` | `true` | Include chat |
| `commandsEnabled` | `true` | Allow buttons to run things (`POST /api/command`) |
| `sequenceDelayMs` | `200` | Delay between lines of a sequence |
| `mapsDirectory` | `""` | Optional folder of local map images named `{mapId}.{png,jpg,webp}` |
| `staticRoot` | `""` | Web app files folder (default: the copy built into the DLL) |

After editing the file, `/xivduo reload` picks up most changes. A port change needs a plugin restart.

## Troubleshooting

- **"Enter the pairing key" / "refused this pairing key":** run `/xivduo` and use the link or key it prints.
- **The app can't find the PC:** check that both devices are on the same Wi-Fi/LAN and that the firewall rules above exist. In Settings you can enter the address by hand (`ws://<PC-IP>:11436/ws`).
- **Plugin missing in Dalamud:** the *Dev Plugin Locations* entry must point at `XivDuoBridge.dll`. Enable it under **Dev Tools**, then check `/xllog`.
- **The map is blank:** the map image needs internet the first time. It's cached afterwards.
- **It broke after a patch:** wait for Dalamud to update, then rebuild the plugin.

## Building

```bash
# Plugin (needs the .NET 10 SDK, and Dalamud's reference DLLs: install XIVLauncher and run
# the game once, or set DALAMUD_HOME to Dalamud's dev folder)
dotnet build dalamud-plugin/XivDuoBridge -c Release
# -> dalamud-plugin/XivDuoBridge/bin/Release/XivDuoBridge/latest.zip

# Test the server and web app without the game
dotnet build tests/ServerHarness -c Release
dotnet tests/ServerHarness/bin/Release/net10.0/ServerHarness.dll companion 11437 &   # pairing key: testkey
node scripts/smoke.mjs 11437 companion
# then open http://127.0.0.1:11437/?key=testkey in a browser

# APK, no Gradle or Android Studio needed. On Ubuntu/WSL:
#   apt-get install openjdk-17-jdk android-sdk-build-tools dalvik-exchange python3-pil
#   curl -LO https://repo1.maven.org/maven2/org/robolectric/android-all/13-robolectric-9030017/android-all-13-robolectric-9030017.jar
J=$PWD/android-all-13-robolectric-9030017.jar
ANDROID_JAR=$J COMPILE_JAR=$J APK_VERSION_NAME=0.6.0 APK_VERSION_CODE=60 scripts/build-apk.sh
# -> dist/xivduo-companion-0.6.0.apk. Keep scripts/debug.keystore: updates must be signed
#    with the same key, or Android makes you uninstall the old version first.
```

The web app is plain JavaScript with no build step: edit the files in `companion/` and reload.

## Project layout

| Path | What it is |
|---|---|
| `dalamud-plugin/XivDuoBridge/` | Dalamud plugin (C#): reads game state, runs taps, serves the web app and the WebSocket |
| `companion/` | The web app: hotbar, map, chat, split view, translations, demo mode, pairing key (`js/api.js`) |
| `android-app/` | Optional Android wrapper: auto-discovery, second-screen placement, never steals focus |
| `tests/` + `scripts/` | Test server, smoke and DOM checks, APK build script |

## Protocol

Every `/api/*` route and `/ws` needs the pairing key: header `X-Companion-Key: <key>` or `?key=<key>`.

- `GET /` → web app (no key needed, so the page can load and ask for one)
- `GET /api/state` → game snapshot · `GET /api/actions` → current class's skills · `GET /api/macros` → your macros
- `WS /ws?key=…` → a snapshot every `broadcastMs`
- `POST /api/command` → `{type: command|skill|sequence, ...}` (only those three types, only on a tap)

Map coordinates follow [`xivapi/ffxiv-datamining` MapCoordinates.md](https://github.com/xivapi/ffxiv-datamining/blob/master/docs/MapCoordinates.md). Map images and icons come from the XIVAPI v2 CDN.

## Changes from the original

- Renamed: plugin `XivDuoBridge`, command `/xivduo`, config `xivduo.json`, Android package `com.xivduo.app`. It can't share a PC with the original plugin.
- **Pairing key** on every API route and the WebSocket, and the open CORS header removed. Before this, any device on the network, or any web page open in a browser on it, could read game state and send chat or skills.
- The APK falls back to any non-main display when there's no "presentation" display, for handhelds other than the AYN Thor.
- The original maintainer's personal deploy scripts were removed.

## Keeping up with the original

```bash
git remote add upstream https://github.com/PhyroPhyro/thor-xiv-companion.git
git fetch upstream
git merge upstream/master   # expect conflicts where files were renamed; Git usually follows the renames
```

## Credits

- **phyro**: the original [Thor XIV Companion](https://github.com/PhyroPhyro/thor-xiv-companion)
- [goatcorp](https://github.com/goatcorp): Dalamud / XIVLauncher, FFXIVClientStructs, Lumina
- [XIVAPI](https://xivapi.com): game data API and icon/map CDN
- Square Enix: FFXIV and all game assets (none are included here)

## License

MIT, see [LICENSE](LICENSE). Game imagery remains © Square Enix.
