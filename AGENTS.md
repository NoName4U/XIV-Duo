# AGENTS.md — XIV Duo

> Fork of Thor XIV Companion by phyro. The lessons below are from the original project (AYN Thor) and still apply.

> Operational guide for AI agents (opencode/Hermes) working in this repo.

## Overview

FFXIV companion for the **second screen of a dual-screen handheld** (originally the AYN Thor; this fork targets the Retroid Pocket Duo) (touch; live data, with an offline view of the last state): a Dalamud plugin (`dalamud-plugin/XivDuoBridge/`) on the PC + a PWA (`companion/`) on the lower screen (WebView via `android-app/` or browser). Architecture details: README.md; version history: CHANGELOG.md.

**Language policy (2026-11-17): English is the default** for docs, code comments, commit messages and release notes. pt-BR may come back as an extra later.

## Working cycle (every code change)

1. Make the changes.
2. Plugin build (needs Dalamud refs): `dotnet build dalamud-plugin/XivDuoBridge -c Release` → 0 errors.
3. Smoke, no game needed: `dotnet build tests/ServerHarness -c Release`, start the harness
   (`dotnet tests/ServerHarness/bin/Release/net10.0/ServerHarness.dll companion 11437`, pairing key `testkey`),
   then `node scripts/smoke.mjs 11437 companion` → SMOKE PASSED ✔. It also runs `scripts/check-dom.mjs`
   (unique ids, valid references, no top-level capture of dynamically-created ids).
4. Bump the csproj version (fix → patch, feature → minor).
5. Rebuild the APK when `android-app/` changed: `APK_VERSION_NAME=<v> APK_VERSION_CODE=<n> scripts/build-apk.sh`.
6. Commit: `<version>: summary`.

## Pairing key (security)

- Every `/api/*` route and `/ws` require the pairing key (`X-Companion-Key` header or `?key=`); static files don't.
- The web app only calls the API through `window.apiFetch` (`companion/js/api.js`) and builds the WebSocket URL with `TxAuth.withKey`. Never call `fetch("/api/...")` directly.
- No `Access-Control-Allow-Origin` header: the web app is always served by the bridge itself.

## Visual identity (fantasy-MMORPG UI, FFXIV-flavored)

- All styling comes from `companion/css/tokens.css`. **No hex or inline colors** outside tokens.
- Window/panel: `--panel` background, `--border` + inner `--border-inner`, `--radius`.
- Titles: `--font-title`, small caps, `--gold`, thin gold rule below.
- Text: always `--text` with `--text-shadow`; secondary in `--text-muted`.
- Button: `--panel-solid` background, `--border`; focus/active uses `--focus-glow`.
- Selected list item: `--select-gradient` (left→right), `--gold-bright` text.
- Divider: 1px gradient fading at both ends.
- Gold only for titles/selection/focus; at most one highlight per area.
- No color gradients, no big shadows, no overly round corners.
- Every interactive element needs a visible focus state.
- Reusable components in `companion/css/components/` (`panel.css` → `.panel`, `button.css` → `.btn` + variants). New screens reuse them instead of reinventing.

## Conventions

- PWA: vanilla JS, no build step; element IDs are contracts across js modules — move DOM keeping ids.
- Touch-first: targets ≥44px; long-press = tooltip; nothing depends on hover.
- Hotbar state: `localStorage` — buckets per job in `hotbar.jobs.v2`, presets `2x2/3x3/4x4/pad (8×4, flips to 4×8 on tall screens)`, split state `split.v1`, caches `txmap.v1`/`txpoi.v1`, last state for the offline view `lastState.v1` (in the Android app: `DuoNative.saveState`, a file). Export/import JSON covers all jobs; Settings → Backup (`js/offline.js`, `TxBackup`) covers every key except the pairing key, endpoint, demo flag and caches — a new per-device key belongs in its `SKIP` list.
- Security: no port-forwarding; bridge LAN-only; no reactive automation in game, ever.
- i18n: every user-visible string goes through `window.I18N.t(key, vars)` (`companion/js/i18n.js`). Add the key to **all** locales (`en`, `es`, `pt`); static HTML uses `data-i18n`/`data-i18n-placeholder`/`data-i18n-title`. Never hardcode translated text in markup or JS. Language is persisted in `lang.v1`.

## Lessons (mistakes that don't repeat)

- **A stuck cooldown is a stale snapshot, not a game bug** (0.5.35): a half-open WebSocket (WebView suspended/resumed) kept the last state forever, and a GCD frozen at ~1s blocked every skill tap. Fix: client watchdog closes a socket with no snapshot for 4s and reconnects; `cooldownInfo()` ignores cooldowns when the snapshot is older than 2.5s or when the same `r` hasn't changed for 3s; the plugin only emits when `IsActionOffCooldown` is false and clamps `r`.
- **Unique IDs, always** (v0.5.3): a button and its overlay shared `hb-config`; `$("id")` grabbed the first, the overlay CSS (`position:fixed; inset:0`) applied to the button → full-screen garbage. Before committing: each id exactly once in generated HTML (check-dom enforces).
- **innerHTML elements don't exist at script load** (v0.5.5): `const grid = $("hotbar-grid")` captured `null` (born in `build()`) → empty hotbar hidden behind another bug. Reference ids at use-time, never top-level for dynamic ids (check-dom enforces).
- **WebView scroll × drag** (v0.5.7): `touch-action:none` killed page scrolling and pointer events lose the race to scroll (pointercancel before threshold). Use touch events (`touchmove passive:false`); never `touch-action:none` in a scrollable list. Since the hotbar tab became scroll-free, jitter-aware slop (16px) + hold patterns replaced it — see next.
- **Touch slop is not mouse slop** (0.5.12): 8px is below capacitive finger jitter — every tap became a cancelled drag/killed tooltip. 16px slop + "small drag = tap" safety net at touchend.
- **Map geometry is official, not intuition** (0.5.18/0.5.25): `coord = px/SF*2 + 1` on the 2048 texture (xivapi-datamining MapCoordinates.md); Map.SizeFactor sets the coord SPAN per zone (cities 200–400 → tiny ranges — "8.8" in Idyllshire is mid-town, not a corner). MapMarker raw X/Y are already px2048 (verified live against the player position, 8px apart). Verify with XIVMap/XIVApp sources before inventing.
- **AYN Thor: the lower display belongs to the vendor** (0.4.19): `rip.moth.cocoonshell/.ExternalDisplayActivity` owns the presentation display; activities we start on the upper display get killed in ~4s ("instant flash"), and in-app `startActivity(launchDisplayId)` is silently denied. Only reliable path to the lower screen: `adb shell am start --display <id>`.
- **`Write-Output` inside a PowerShell function becomes its return value** (deploy-thor.sh): logs captured into `$ok` turned assertions into silent truthy — false green. Test functions log into a global array and return a pure bool.
- **Cocoon keeps `topResumedActivity` while a game session runs**: our activity is lifecycle-PAUSED yet visible/interactive — normal. Success asserts: `Displayed` + game activities still resumed (before/after lists) + clean crash buffer; `topResumed=xivduo` is only a WARN.
- **Never start the window focusable** (0.4.20): window focus steals foreground from the streamed game. `FLAG_NOT_FOCUSABLE` always, temporary focus only around text inputs via `DuoNative.requestTextFocus/releaseTextFocus` (picker included).
- **Verify apps by opening them, not by `pidof`** (0.4.17): deploy-thor.sh installs, clears logcat, opens the app on the lower display and requires Displayed + no crash stack; JS errors go to logcat through `DuoNative.log` (window.onerror/rejections wired in app.js).
- **Plugin zip comes from the real build output** (v0.5.7): `bin/Release/latest.zip` once lingered stale while the SDK wrote `bin/Release/XivDuoBridge/latest.zip` — we shipped 0.5.1 for five rounds. Zip = the inner one; after deploy verify the PC manifest `AssemblyVersion` and DLL hash.
- **Hermes delegations: scan for dirty unicode** (0.5.11): the worker once wrote NFD accents and soft-hyphens into comments. After every Hermes round: scan `\u00ad \u0301 \u0131` in touched files + NFC-normalize.
- **Activity lifecycle: never assume initialized fields** (0.4.17): early `return` before init + `finish()` → onDestroy NPE loop. Null-guard lifecycle hooks; pending runnables must be removed on destroy (`removeCallbacksAndMessages`).
- **Re-render = clear before appendChild** (v0.5.6).
- **WebView gestures: yours or the browser's** (v0.5.6): `touch-action:none` only where the page provably cannot scroll; `-webkit-touch-callout/user-select: none`; preventDefault `contextmenu`; `pointer-events:none` on slot `<img>`.
- **Overlays: smallest shape possible** (v0.5.3): popovers anchored/minimal, never full-screen modals for tiny content. Modals only for big content (the slot editor).
- **Stale caches poison new features** (0.5.23): `txmap.v1` entries written by an older version lacked `rowId`, silently disabling POI loading forever. Cache schemas must version-check every field the new code requires.
- **A cached half must carry everything derived from it** (1.6.2): the map markers were rebuilt every 500 ms and reused in between, but the flag field derived from them was cleared on every 200 ms snapshot → the flag blinked. Reset derived fields only when the cache is rebuilt. On the app side, a tap that changes game state (flag, unflag) holds its optimistic value until the game agrees (≤2 s) instead of flickering back.
- **Synchronous events re-enter builders** (1.6.0): the job gauge's `paint()` dispatches `resize`, whose handler rebuilt the hotbar in the middle of a build → every half drawn twice. Builders that can trigger their own triggers need a re-entrancy guard (`building` / `rebuild` in `xhb.js`).
- **check-dom reads `id="..."` literally**: a template like `id="${id}"` counts as one id used twice. Write each id out where it's used.
- **Grid/flex children need `min-width: 0`** (1.9.0): a widget whose content has a nowrap row (the emote category chips) grew past its `minmax(0,1fr)` grid track, because grid and flex items default to `min-width: auto` (their min-content width). The widgets and their wrappers set `min-width: 0`.
- **Desktop widgets are the phone tabs** (1.9.0): `wide.js` gives each `.tab` a `grid-area` from the current layout (`dash.presets.v1`: Combat / Town / Gathering and the user's own, each 24 × 12) and clears it when the window gets small again. A widget a saved layout doesn't know yet starts hidden, so nothing overlaps. A widget that only loads when its tab gets `.active` must also load when it's shown on the grid (`Emotes.ensure()`).
- **Never follow pointers out of game structs you copy** (1.9.1): `MapMarkerData.TooltipString` pointed at a freed string and `Utf8String.ToString()` crashed the game (AccessViolation). .NET can't catch an access violation: `try/catch` does nothing, the process dies. Read values inside the struct only; inline `Utf8String` fields aren't safe either (1.9.2: `MarkerInfo.Label` threw and the shared `try` dropped every quest marker). Don't read marker strings; wrap each list entry in its own `try`.
- **Settings → Size is CSS `zoom` on `<html>`** (1.11.0): pointer positions (`clientX`) and `getBoundingClientRect()` come in screen pixels, but styles, `clientWidth`/`offsetX` and canvas drawing use page pixels. Convert with `TxZoom(el)` (theme.js; it measures the ratio, 1 at 100 %) wherever a pointer position becomes a page position (map gestures, the hotbar drag ghost, the More menu). Comparing two screen positions (thresholds, the widget editor) needs no conversion. The body's size is divided by `--ui-zoom` so the page still fills the screen.
- **A hidden element measures 0** (2.0.0): the game hotbar rebuilt while another tab was open, `sizeBody()` bailed on the 0 × 0 box but kept the old cached size, so its ResizeObserver never re-fitted it when the tab came back (slots overlapping the set row). When a measurement is skipped, clear the cache that decides whether to measure again.
- **OLED dark stays black** (2.0.0): new surfaces use the tokens (`--panel-solid`, `--panel`, `--surface-*`), never a fixed dark colour, so the OLED theme keeps them `#000`. Options that recolour (Accent follows role) change only the `--accent*` tokens.
- **Quest names come from the data files** (2.0.0): a marker carries only the quest's id (`ObjectiveId`); the plugin looks the name, level and main-scenario flag up in Lumina's `Quest` sheet (`QuestInfo`, rows from 65536). Same rule as 1.9.1: no strings out of game structs.
