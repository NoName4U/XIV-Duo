# Contributing to Thor XIV Companion

Thanks for taking a look. This is a small, hobby project; focused issues and pull requests are very welcome.

## Hard constraints

1. **No automation.** The executor may only run what the user explicitly taps (a `/command`, a human-paced sequence, or `ActionManager.UseAction`). Nothing may react to game events, loop, or play the game. PRs that add reactive behaviour, targeting automation or rotation bots will be closed.
2. **LAN-only.** The bridge must stay reachable only from the local network. Do not add port forwarding, cloud relays or telemetry.
3. **No game assets in the repo.** Map images and icons are fetched from the XIVAPI CDN at runtime.
4. **English by default** for code comments, docs, commit messages and release notes.

## Before you open a PR

- Keep the change focused; one topic per PR.
- Follow the existing style (vanilla JS in `companion/`, C# in `dalamud-plugin/`, no build step for the PWA).
- All user-visible UI text goes through `companion/js/i18n.js` — add the key to **all** locales (`en`, `es`, `pt`). Never hardcode a translated string in markup or JS.
- Do not commit secrets, tokens, personal IPs or character names.

## Local checks

```bash
# plugin (needs .NET 10 SDK + DALAMUD_HOME pointing at Dalamud refs)
dotnet build dalamud-plugin/ThorXivBridge -c Release          # 0 errors

# protocol + DOM smoke, no game required
dotnet build tests/ServerHarness -c Release
dotnet tests/ServerHarness/bin/Release/net10.0/ServerHarness.dll companion 11437 &
node scripts/smoke.mjs 11437 companion                        # SMOKE PASS
node scripts/check-dom.mjs companion                          # unique ids / valid refs

# APK (JDK 17 + Android build-tools + android-33)
APK_VERSION_NAME=x.y.z APK_VERSION_CODE=n scripts/build-apk.sh
```

`scripts/` and `AGENTS.md` describe the full per-round workflow (build → smoke → bump → deploy → release) and the accumulated engineering lessons. Read them before touching the touch/drag code or the map projection.

## Commit messages

Short imperative subject that starts with the version when it ships, e.g.:

```text
0.5.34: EN/ES/PT-BR language toggle in Settings; public docs
```

## Reporting bugs

Include the plugin version (shown by `/thorxiv`), FFXIV and Dalamud versions, whether you used the APK or a browser, and the relevant `/xllog` lines. For security issues use [SECURITY.md](SECURITY.md), not a public issue.
