# Roadmap — XIV Duo Companion

> Updated for v1.5.0 (2026-12). Version history is in [CHANGELOG.md](../CHANGELOG.md).

## Shipped

- **Bridge**: Dalamud plugin with WebSocket (~5 Hz) + HTTP + mDNS, serves the web app itself, pairing key on every route.
- **Game hotbar**: the controller (cross) hotbar mirrored with icons, MP costs, charges, live cooldowns, WXHB, sets 1–8 and follow-game.
- **Custom hotbar**: per-job bars, 2×2 / 3×3 / 4×4 / 8×4 (32 slots), `/command`, multi-line sequences and native skills, drag & drop, JSON import/export.
- **Job gauge**: on the game hotbar, and optionally above the custom bar.
- **Map**: zone image, player position and facing, markers read from the game (aetherytes, aethernet, shops, quests, gates), FATEs with progress and time left, long-press / right-click to place the map flag, teleport list, dark map option, follow/explore camera.
- **Chat**: channel log with tabs, tells, and a send bar (Say / Party / LS1).
- **Status**: self and target bars, target cast bar, status effects with timers (yours, and your effects on the target), Eorzea clock, start menu.
- **Party**: role colours, HP / MP, buffs and debuffs; enmity list; currencies (gil, MGP, seals, tomestones).
- **Layout**: fits any screen (Retroid Pocket Duo, AYN Thor, phones, tablets, desktop), split view, desktop dashboard with resizable panels, map side and chat / party choice.
- **Settings**: themes, language (EN / ES / PT-BR), custom address, demo mode.
- **Android app**: auto-discovery, opens on the second screen, never steals focus from the game.

## Ideas for later

- **Map**: hunt marks.
- **Party**: job icons.
- **Chat**: per-channel filters and search; more send channels.
- **Quests/duties**: tracked quest panel, duty progress.
- **Settings**: UI scale, bigger buttons, reduced motion, one-file backup of everything.
- **Android app**: show the last known state while offline.

## Policy (unchanged)

- A tap does exactly one thing: a static `/command`, a sequence, or a skill through `ActionManager.UseAction`, the same as pressing an in-game hotbar button. No automation, no loops, nothing that reacts to game events.
- `/api/command` only accepts `command | skill | sequence | slot | maincommand | flag | teleport`, only on the LAN, and error responses never leak stack traces.
