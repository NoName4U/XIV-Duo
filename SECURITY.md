# Security Policy

## Scope

Thor XIV Companion is a **LAN-only** second-screen tool: a Dalamud plugin serves a PWA and a WebSocket/HTTP API from your gaming PC, and an optional Android APK displays it. There is no cloud service, no account system and no telemetry.

In scope:

- The Dalamud bridge (`dalamud-plugin/ThorXivBridge/`) — HTTP/WebSocket API, command executor, mDNS advertising.
- The companion PWA (`companion/`) and the Android APK (`android-app/`).

Out of scope: XIVLauncher/Dalamud itself, Final Fantasy XIV, and the network you run it on.

## Supported versions

Only the latest release receives fixes. Rebuild/redeploy after game patches; Dalamud plugins are version-bound.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Use GitHub's **Security → Report a vulnerability** (private advisory) on this repository, including:

- affected version (`/thorxiv` prints it),
- steps to reproduce,
- impact (e.g. command execution without a tap, data exposure beyond the LAN).

You can expect an initial response within a few days.

## Design guarantees we try to keep

- The bridge binds to the LAN; do not expose it to the internet. There is no authentication layer because it is not designed to be reachable from outside your network.
- `POST /api/command` is allow-listed (`command`, `skill`, `sequence`) and is meant to act only on an explicit user tap.
- Snapshots contain game state (names, HP/MP, positions, chat) and stay on the LAN.
- Error responses do not include stack traces.
- No secrets are stored by the app; UI preferences live in the device's `localStorage`.
