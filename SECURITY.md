# Security Policy

## Scope

XIV Duo Companion is a **LAN-only** second-screen tool: a Dalamud plugin serves a PWA and a WebSocket/HTTP API from your gaming PC, and an optional Android APK displays it. There is no cloud service, no account system and no telemetry.

In scope:

- The Dalamud bridge (`dalamud-plugin/XivDuoBridge/`) — HTTP/WebSocket API, command executor, mDNS advertising.
- The companion PWA (`companion/`) and the Android APK (`android-app/`).

Out of scope: XIVLauncher/Dalamud itself, Final Fantasy XIV, and the network you run it on.

## Supported versions

Only the latest release receives fixes. Rebuild/redeploy after game patches; Dalamud plugins are version-bound.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. If this fork is public, use GitHub's **Security → Report a vulnerability** (private advisory) on it, including:

- affected version (`/xivduo` prints it),
- steps to reproduce,
- impact (e.g. command execution without a tap, data exposure beyond the LAN).

You can expect an initial response within a few days.

## Design guarantees we try to keep

- The bridge binds to the LAN; do not expose it to the internet.
- Every `/api/*` route and the WebSocket require the pairing key (`/xivduo` shows it; `/xivduo newkey` rotates it). The key is a guard against other devices and web pages on the LAN, not internet-grade auth, and it travels unencrypted over plain HTTP.
- `POST /api/command` is allow-listed (`command`, `skill`, `sequence`) and is meant to act only on an explicit user tap.
- Snapshots contain game state (names, HP/MP, positions, chat) and stay on the LAN.
- Error responses do not include stack traces.
- No secrets are stored by the app; UI preferences live in the device's `localStorage`.
