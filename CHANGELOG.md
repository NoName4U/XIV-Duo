# Changelog

Each `## vX.Y.Z` section becomes the notes of that GitHub release.

## v0.7.0

**Your controller hotbar on the second screen**

- New **game hotbar** view, now the default on the Hotbar tab. It mirrors your controller (cross) hotbar with all **32 slots** laid out like the controller: the LT and RT sides of the active set, plus the two WXHB bars (double-tap LT / RT) above them.
- It shows each slot's icon, MP/cost text (e.g. 800, All), item counts, charges and a live cooldown sweep with seconds. Slots you can't use right now are dimmed, and the side for the trigger you're holding lights up.
- It **follows the set that's active in game** and updates on its own when you switch sets, change jobs, or add, move or remove something on a hotbar.
- **Set tabs 1–8** let you look at your other cross hotbar sets. **Follow game** (or tapping the live set) goes back to following the game.
- **Tap a slot to press it in game**, exactly like pressing it on the controller: one tap, one press. It works for actions, items, macros, emotes, gear sets and everything else a hotbar can hold. **Long-press** shows the slot's name.
- **WXHB** hides or shows the top row (handy on small screens). **My bar** switches to the custom hotbar from earlier versions; the 🎮 button switches back.
- Works in split view (map + hotbar) and in demo mode.

## v0.6.1

- The Android app (`xivduo-companion.apk`) is attached to every release, and `releases/latest/download/xivduo-companion.apk` always points at the newest one.

## v0.6.0

First version of XIV Duo Companion, based on [Thor XIV Companion](https://github.com/PhyroPhyro/thor-xiv-companion) by phyro.

- Installs from `/xlplugins` through a custom plugin repository and updates automatically.
- **Pairing key**: only devices you pair can read game data or press buttons. `/xivduo` shows the key and a one-tap pairing link; `/xivduo newkey` makes a new one.
- Android app: finds your PC on its own, works on single-screen phones as well as dual-screen handhelds, and has a demo mode that works without a PC (it was blank in the original).
- Connect screen in English; "Enter address" accepts the whole `/xivduo` link.
