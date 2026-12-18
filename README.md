# XIV Duo

A **Final Fantasy XIV** second-screen companion for dual-screen handhelds (made with the **Retroid Pocket Duo** in mind) or any phone, tablet or browser. It gives you a touch hotbar with real cooldowns, a live zone map with in-game markers and teleports, chat, your party and enmity, duty objectives, and a daily / weekly checklist. The game streams to the top screen; this runs on the bottom one. On a computer it becomes a dashboard with everything on one screen.

```text
FFXIV + Dalamud plugin (PC)  ──LAN WebSocket/HTTP──▶  web app (browser or Android APK) on the second screen
```

> **Based on [Thor XIV Companion](https://github.com/PhyroPhyro/thor-xiv-companion) by phyro** (MIT license, kept in [LICENSE](LICENSE)). This is a personal fork.

Status: **stable** (current version: see [Releases](https://github.com/NoName4U/XIV-Duo/releases/latest); history in [CHANGELOG.md](CHANGELOG.md)). Built against FFXIV 7.x + Dalamud API 15 on Windows. Game patches can break Dalamud plugins at any time.

## What it does

- **Custom hotbar**: a touch hotbar for each job, with 2×2, 3×3, 4×4 or 8×4 (32-slot) grids. Slots can be a `/command`, a multi-line sequence, or a skill from your class. You can drag and drop slots, long-press for tooltips, and import or export layouts as JSON. Each job keeps its own bar, and the bar switches when you change class.
- **Game hotbar**: your controller (cross) hotbar mirrored on the screen: 32 slots laid out like the controller (LT and RT sides plus the two WXHB bars), with icons, MP costs, charges and live cooldowns. It follows the set that's active in game (including the LT→RT / RT→LT Expanded Hold Controls bar while you hold it), tabs 1–8 show the other sets, and it updates by itself when you change a slot or switch job. A tap presses that slot in game.
- **Job gauge**: your job's gauge (Beast Chakra, Kenki, Aetherflow and so on), shown on the game hotbar and, if you want, above your custom bar.
- **Real cooldowns**: skill buttons show the live recast time and won't fire while charging.
- **Live map**: the current zone with your position and facing, zoom and pan, and markers (aetherytes, aethernet, shops, quests, gates) read from the game. FATEs show their area, progress and time left. Long-press (or right-click) to put your map flag there in game. A Teleport button lists your unlocked aetherytes (favourites first, by region, with the cost); tap one to go. Optional dark map.
- **Chat**: a colored channel log with channel tabs, tells, and a send bar for Say, Party and LS1.
- **Status**: HP/MP bars for you and your target, plus the Eorzea clock. Your buffs and debuffs, and your own effects on the target (DoTs), with time left. Your target's cast bar, red when it can be interrupted.
- **Party**: your party with role colours, HP / MP and their buffs and debuffs, and the enmity list while you fight.
- **Currency**: gil, MGP, Grand Company seals and tomestones, with the weekly cap.
- **Duty info**: inside a duty, its name, time left and objectives, in the header and at the top of the Party tab.
- **Emotes**: every emote you've unlocked, by category, with your favourites and recent ones; tap to do it, optionally silent.
- **Daily / weekly checklist**: roulettes done today, tribe and leve allowances, Wondrous Tails, Custom Deliveries and the tomestone cap, with countdowns to the daily and weekly resets.
- **Map flag**: a dashed line from you to your flag with the distance in yalms, and a button to remove the flag.
- **Up next**: your next quest step on this map (main scenario first), with its distance and direction; tap to flag it.
- **Nearby**: everything on this map, nearest first, with filters and search; tap to flag, or teleport to an aetheryte.
- **Offline view**: when the game or the PC goes away, the last state stays on screen with an "Offline" badge instead of going blank, and the screen goes live again by itself.
- **Backup**: one file with every setting, your custom hotbars and the checklist, to move to another device.
- **Fits the screen**: lays itself out for whatever screen it's on: the Duo's bottom screen and the AYN Thor's (tabs in a side rail, the full 32-slot hotbar), a phone, a tablet or a desktop browser.
- **Themes**: OLED dark (pure black, the default), Crystal and Light, with an optional accent that follows your role.
- **Split view**: map on the left and hotbar on the right.
- **Languages**: English, Español and Português (Brasil).
- **Demo mode**: the full UI with fake data, so you can try it without the game.
- **Pairing key**: only devices you've paired can read game data or press buttons.

## ⚠️ Read first

- This is an unofficial fan project, **not affiliated with Square Enix**. FINAL FANTASY XIV © Square Enix Co., Ltd.
- It needs [XIVLauncher/Dalamud](https://github.com/goatcorp/Dalamud), a third-party tool that is against the game's terms. Use it at your own risk.
- **It doesn't automate anything.** A button press runs a static `/command` or uses a skill through `ActionManager.UseAction`, the same path as pressing an in-game hotbar button, and only when you tap. Nothing reacts to game events, loops or plays for you. Keep it that way.
- **LAN only.** No port forwarding, no cloud, no accounts. The only optional internet traffic is map images from the XIVAPI CDN (and icons, only if the plugin can't provide them).

## Install

You need [XIVLauncher](https://goatcorp.github.io/) (Dalamud), the same as for any other FFXIV plugin.

### 1. The plugin (once)

1. In game, type `/xlsettings` → **Experimental** → **Custom Plugin Repositories**. Paste this link, tick **Enabled**, then **Save and Close**:
   ```text
   https://raw.githubusercontent.com/NoName4U/XIV-Duo/plugin-repo/repo.json
   ```
2. Type `/xlplugins`, search **XIV Duo**, and click **Install**.

Updates arrive through `/xlplugins` like any other plugin. The phone/handheld screens update with the plugin too, because the plugin serves them.

### 2. The app (once per device)

Download **[xivduo-companion.apk](https://github.com/NoName4U/XIV-Duo/releases/latest/download/xivduo-companion.apk)** on the phone or handheld and open it. Allow "Install unknown apps" when Android asks. If Play Protect warns, tap **More details → Install anyway**; it warns because the app isn't from the Play Store. After that, the app updates itself: it tells you when a new version is out, and **Update** on the connect screen or in Settings → App installs it.

No app? Any browser works too: open the link `/xivduo` shows. On the PC that runs the game, just type **`/openduo`** in chat: it opens the companion in your browser, already paired.

### 3. Connect (once per device)

1. Have FFXIV running, logged in, with the plugin installed.
2. Open **XIV Duo** on the device, which must be on the same Wi-Fi. If Windows asks whether to let FFXIV through the firewall, tick **Private networks** and click **Allow**.
3. Tap your PC when it appears. Type the **pairing key** that `/xivduo` shows in game. Or tap **Enter address** and paste the whole link `/xivduo` shows.

After that the app reconnects by itself whenever the game is running. **Try demo mode** on the first screen shows the app with fake data, no PC needed.

### On the Retroid Pocket Duo or AYN Thor

Stream the game to the top screen with **Moonlight** (and [Apollo](https://github.com/ClassicOldSong/Apollo) or [Sunshine](https://github.com/LizardByte/Sunshine) on the PC), and run XIV Duo on the bottom screen.

> **The Duo is untested so far.** The app looks for a "presentation" display (how the AYN Thor exposes its lower screen) and otherwise any display that isn't the main one. If it opens on the top screen, use the Duo's own setting for choosing which screen an app runs on.

`/xivduo newkey` makes a new pairing key and unpairs every device. `/openduo` opens the companion in this PC's browser.

## Using it

| Tab | What you get |
|---|---|
| **Hotbar → game** | Your cross hotbar. Tap a slot to press it; long-press for its name. **1–8** shows another set; **Follow game** goes back to the live one. **WXHB** shows or hides the top row; **My bar** switches to your own custom hotbar (🎮 switches back). |
| **Hotbar → My bar** | Tap to run. ✏️ edits: drag to move or swap, long-press for tooltips. ⚙️ has grid presets, the job chip and JSON export/import. ◫ toggles split view. |
| **Map** | Zone map, your position, zoom +/− and pan. ◎ cycles auto-frame → follow → explore. Long-press (touch) or right-click (mouse) places your map flag; the dashed line shows how far it is, and the flag-with-× button removes it. Quests you can pick up show their quest giver icon, as in game. Quest and duty objectives show with their search area (dashed orange circle); an orange arrow on the edge points to one that's out of view. FATEs: gold ring = progress, with level and time left. Cyan diamond = aetheryte, gold = aethernet, triangle = district, dots = shops, quests and gates. |
| **Up next** | The card under your bars (Hotbar and Map tabs): your next quest step on this map. Tap it to flag it. |
| **Map → Nearby** | The list button: quests, FATEs, aetherytes and places on this map, nearest first. Tap a row to flag it; the ⬦ on an aetheryte teleports there. Beside the map when there's room (Duo / Thor, a wide map widget); × hides it, or turn that off in Settings. |
| **Map → Teleport** | The ⬦ button lists your unlocked aetherytes: favourites first, then by region, with the gil cost and a search box. Tap one to teleport. |
| **Chat** | Channel log and a send bar (Say / Party / LS1). |
| **Party** | In a duty: its name, time left and objectives. Party members (role colour, HP / MP, buffs and debuffs) and the enmity list in combat (red = it's on you). |
| **More** | On phones and handhelds, **Emotes**, **Checklist**, **Currency**, **Notes** and **Settings** are in the More menu at the end of the tab bar (at the bottom of the side rail on the Duo / Thor). |
| **Emotes** | Tap an emote to do it. **Silent** skips the chat message. Long-press (or right-click) to star it. |
| **Checklist** | Daily and weekly tasks with reset countdowns. **Edit** hides the ones you don't do. |
| **Currency** | Gil, MGP, seals and tomestones (with this week's cap). |
| **On a computer** | Everything at once, as widgets on a grid: hotbar, map, chat, party, emotes, checklist, currency, notes and Up next. Pick a layout in the header (**Combat**, **Town**, **Gathering**, or **+** for your own). Click the layout button in the header, a widget's **···** menu, or Settings → Computer layout → **Edit layout** to rearrange: drag a widget's title to move it, its corner to resize it, × to hide it, and add hidden ones back from the bar at the bottom. Each layout is saved on that device; **Reset layout** puts the current one back how it started. |
| **Notes** | A free-text pad that saves as you type, on that device (and in the backup). Under **More** on phones; a widget on a computer. |
| **Settings** | Grouped in Connection (pairing key, custom address, demo mode), Appearance (language, theme, map, size, status effects, Up next, Nearby beside the map, accent follows role), Computer layout, and Backup (**Export** saves one file with everything but the pairing key; **Import** restores it). On the Android app, the backup goes to Downloads. |

## DS-XIV mode

[DS-XIV](https://github.com/NoName4U/DS-XIV) streams the game to dual-screen handhelds and shows the companion beside it. It opens the page as `http://<PC-IP>:11436/?shell=dsxiv&screen=bottom|top|panel&key=<accessKey>`; the key is moved into storage and taken out of the address bar. `&theme=oled` starts it in the OLED theme (anything else: the DS-XIV theme) until you pick one in Settings. Dropdowns open as lists drawn in the page, since DS-XIV's companion window never takes focus.

| Screen | Layout |
|---|---|
| `bottom` | The usual tabs, as a floating bar, plus the DS-XIV button |
| `top` | Map and hotbar side by side (split view) |
| `panel` | A phone's side panel: icon-only tabs, one hotbar half at a time with an LT / RT switch |

What the page uses from the host (the Android `DuoNative` bridge, all optional):

- `shellInfo()` → `{"shell":"dsxiv","screen":"…","theme":"dark|oled"}`, used when the link has no `shell=`
- `openStreamMenu()` → called when the DS-XIV button is tapped
- `shellReady()` → called once the tab bar is drawn, so DS-XIV can hide its own bar
- `window.dispatchEvent(new CustomEvent("dsxiv:stats", {detail: {ms, fps, good}}))` about every second fills in the button's latency and frame rate (`good: false` turns the dot amber)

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
- **XIV Duo doesn't show up in `/xlplugins`:** check the Custom Plugin Repositories link above is saved and **Enabled**, then click **Reload plugin lists** (or restart the game).
- **The PC isn't found:** the Windows firewall popup may have been dismissed. Open *Windows Security → Firewall & network protection → Allow an app through firewall* and tick **Private** for FFXIV (`ffxiv_dx11.exe`).
- **The map is blank:** the map image needs internet the first time. It's cached afterwards.
- **It broke after a patch:** wait for Dalamud to update, then for a plugin update (see *Releasing* below).

## Releasing

GitHub builds everything (`.github/workflows/release.yml`). To publish an update, bump `<Version>` in `dalamud-plugin/XivDuoBridge/XivDuoBridge.csproj` and push to `main`. The workflow builds and tests the plugin, creates the `v<version>` release, and updates the plugin feed on the `plugin-repo` branch. Players get the update through `/xlplugins`. Pushes that don't change the version only build and test.

The APK is built on GitHub only if the repository has an `ANDROID_KEYSTORE_B64` secret: the base64 of `scripts/debug.keystore`, password `android`. Without it, each release ships `app/xivduo-companion.apk`, a signed build committed to the repo (build it with `scripts/build-apk.sh` and commit it to ship a new app version). That's fine, because the app's screens come from the plugin, so the APK rarely needs to change.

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
ANDROID_JAR=$J COMPILE_JAR=$J APK_VERSION_NAME=2.2.0 APK_VERSION_CODE=2200 scripts/build-apk.sh
# -> dist/xivduo-companion-2.2.0.apk (use the plugin's version; versionCode = major*1000 + minor*100 + patch).
#    Copy it to app/xivduo-companion.apk to ship it with the next release. Keep scripts/debug.keystore: updates must be signed
#    with the same key, or Android makes you uninstall the old version first.
```

The web app is plain JavaScript with no build step: edit the files in `companion/` and reload.

## Project layout

| Path | What it is |
|---|---|
| `dalamud-plugin/XivDuoBridge/` | Dalamud plugin (C#): reads game state, runs taps, serves the web app and the WebSocket |
| `companion/` | The web app: hotbar, map, chat, party, duty and checklist, currencies, settings and backup, offline view (`js/offline.js`), Up next (`js/quest.js`), the map's Nearby list (`js/nearby.js`), desktop widget grid, layouts and editor (`js/wide.js`), translations, demo mode, pairing key (`js/api.js`), DS-XIV mode (`js/shell.js`) |
| `android-app/` | Optional Android wrapper: auto-discovery, second-screen placement, never steals focus, keeps the last state for the offline view |
| `app/` | The signed APK that ships with each release |
| `tests/` + `scripts/` | Test server, smoke and DOM checks, APK build script |

## Protocol

Every `/api/*` route and `/ws` needs the pairing key: header `X-Companion-Key: <key>` or `?key=<key>`.

- `GET /` → web app (no key needed, so the page can load and ask for one)
- `GET /icon/062101.png` → a game icon, high-resolution (80 px) from your game files (no key needed: game pictures only)
- `GET /api/state` → game snapshot · `GET /api/actions` → current class's skills · `GET /api/macros` → your macros
- `WS /ws?key=…` → a snapshot every `broadcastMs`
- `GET /api/teleports` → your unlocked aetherytes `[{id, sub, n, zone, region, cost, fav}]`
- `GET /api/emotes` → your unlocked emotes `{emotes: [{id, n, ic, cat, cmd}], cats, fav, recent}`
- `POST /api/command` → `{type: command|skill|sequence|slot|maincommand|flag|unflag|teleport, ...}` (only these types, only on a tap)

Map coordinates follow [`xivapi/ffxiv-datamining` MapCoordinates.md](https://github.com/xivapi/ffxiv-datamining/blob/master/docs/MapCoordinates.md). Map images come from the XIVAPI v2 CDN; icons come from the plugin, with XIVAPI as the fallback.

## Credits

- **phyro**: the original [Thor XIV Companion](https://github.com/PhyroPhyro/thor-xiv-companion)
- [goatcorp](https://github.com/goatcorp): Dalamud / XIVLauncher, FFXIVClientStructs, Lumina
- [XIVAPI](https://xivapi.com): game data API and icon/map CDN
- Square Enix: FFXIV and all game assets (none are included here)

## License

MIT, see [LICENSE](LICENSE). Game imagery remains © Square Enix.
