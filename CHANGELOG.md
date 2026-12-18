# Changelog

Each `## vX.Y.Z` section becomes the notes of that GitHub release.

## v2.3.1

- **Fixed: changing the theme (or the language or map style) closed DS-XIV.** In DS-XIV the companion's screen is a window that never takes focus, and Android's own dropdown list can't open there. Inside DS-XIV, these lists now open inside the page instead.
- Inside DS-XIV the companion now starts with DS-XIV's own theme: OLED if DS-XIV is set to OLED, otherwise the DS-XIV theme.

## v2.3.0

- **DS-XIV mode.** When DS-XIV opens the companion inside its stream (`?shell=dsxiv&screen=bottom|top|panel`), the page fits in: no top bar, a floating tab bar with a **DS-XIV** button at the end that opens DS-XIV's stream menu and shows its latency, frame rate and where you are, and a new **DS-XIV** theme (navy and teal) that is the default there. OLED and the other themes still work, and the theme you pick in DS-XIV is kept apart from the one you use elsewhere.
  - **Bottom screen:** hotbar, map, chat, party and More as usual.
  - **Top screen:** map and hotbar side by side.
  - **Phone side panel:** icon-only tabs, and the hotbar shows one half at a time, with an **LT / RT** switch. It follows the trigger you hold in game.
- DS-XIV can pass the pairing key in the link (`&key=`). Settings then says the screen was paired by DS-XIV.
- Outside DS-XIV nothing changes.

## v2.2.0

- **Update the Android app from the app.** The connect screen shows a card when a newer XIV Duo is out on GitHub, and Settings → App has the version, **Check for updates** and **Update to vX.Y.Z**. One tap downloads the new APK and opens Android's own install dialog; the app also looks on its own when it starts (at most every 6 hours) and tells you with a short message. The first time, Android asks you to allow "Install unknown apps" for XIV Duo. Updating the app keeps demo mode and the offline view in step with the newest features. This version has to be installed by hand once; after that, updates come through the app.

## v2.1.1

- **Expanded Hold Controls, second try.** 2.1.0 only read the LT→RT / RT→LT bar from one place in the game, which wasn't filled in on some setups. The plugin now also reads the controller state together with your Expanded Hold Controls setting (the PvP one in PvP).
- New `/xivduo xhb`: for 8 seconds it prints what the cross hotbar reports in chat while you hold the triggers, to help track down hotbar problems.

## v2.1.0

- **Expanded Hold Controls on the game hotbar.** Like in game, holding LT then RT (or RT then LT) now brings up that extra bar on the companion too: while you hold the combination, the half for the trigger you pressed first is swapped for the set you picked in Character Configuration → Hotbar Settings → Expanded Hold Controls, labelled **LT→RT** / **RT→LT** and lit up. Tapping its slots works like any other slot. It goes back as soon as you let go.

## v2.0.3

- **No more boxes in chat.** The game writes its own icons into chat (the buff / debuff arrows, party numbers and so on) as characters only its own font can draw; on other screens they showed as little boxes. They're left out now, and the high-quality mark shows as "(HQ)". Quest names on the map use the same cleanup.

## v2.0.2

- **Nearby fits on a computer.** The panel beside the map is wider on a computer, the filter buttons wrap onto a second line instead of running off the edge, and long names get two lines instead of being cut off.
- Quest names no longer start with a stray box: the game puts a quest-type icon character in front of some names, and that's now left out (in Nearby, Up next and the Up next widget).

## v2.0.1

- **Fixed: the map's buttons (zoom, follow, remove flag, Nearby, Teleport) disappeared on a computer.** When the map widget was wide enough for the Nearby list to sit beside it, the list covered them. They now sit just left of the list.
- **Hide Nearby anywhere.** The Nearby panel beside the map now has a × too (the list button brings it back), and Settings → Appearance → **Nearby beside the map** turns the side panel off for good, so it only opens from the list button.
- **Bigger controller hotbar on phones.** The LT×2 / RT×2 / LT / RT labels now sit in the empty corner of each diamond instead of on their own rows, the 1–8 set row is slimmer on short screens, and the Up next card is more compact on upright phones. The slots come out about 20 % bigger, upright and sideways.

## v2.0.0

**Phones**
- **Up next.** A card under your bars on the Hotbar and Map tabs points to your next quest step on this map: the objective of a quest you have (main scenario first, then the nearest), or else where the next main scenario quest starts. It shows the quest's name, level, how far it is and an arrow toward it. Tap it to put your map flag there. The plugin now sends each quest marker's quest, name and level, taken from the game's data files (never from the marker itself). Settings → Appearance → **Up next** turns it off.
- **Nearby.** The map's new list button shows what's on this map, nearest first: quests, FATEs (with progress and time left), aetherytes, aethernet and places. Filter by type or search. Tap a row to flag it; aetherytes you've unlocked get a Teleport button.
- **Accent follows role.** Settings → Appearance can make the accent colour follow your job's role: blue for tanks, green for healers, red for DPS. Only the accent changes, so OLED dark stays pure black.

**Retroid Pocket Duo and AYN Thor (short screens sideways)**
- The tabs are now a rail down the left side, so the hotbar keeps the full width and height for all 32 slots. Across the top: the zone line, then you, your target and Up next side by side.
- On the Map tab, Nearby sits beside the map instead of over it.

**Computer**
- **Layouts.** Combat, Town and Gathering in the header, each remembering its own changes; **+** adds your own (it starts as a copy of the one you're on, and you can delete it from the layout bar). Your current layout carries over as Combat.
- A slimmer header, and each widget has a **···** menu on its top edge (Hide, Edit layout).
- **Up next** is also a widget, with the other quest steps on this map listed under it.
- Fixed: the Settings card's close button didn't show.

**Fixes and tidying**
- Fixed: the game hotbar could come back too big (overlapping the set tabs) after another tab had been open.
- Demo mode: map markers in the right place, and the zone no longer flips every second after the first 24 s.
- Removed code and styles nothing used any more, including the 1.5–1.8 layout options migration.

## v1.11.0

- **Notes.** A free-text pad for anything you want to keep handy: a rotation reminder, a shopping list, raid times. It saves as you type, on that device, and it's included in the settings backup. On phones and handhelds it's under **More**; on a computer it's a widget you add from the layout editor.
- **Size slider.** Settings → Appearance → **Size** makes text, buttons, the hotbar and the map bigger or smaller (80–140 %) on that device. **Reset** goes back to 100 %. Long-press flags, map dragging and zooming, and dragging hotbar slots all still land where you touch at any size.

## v1.10.0

- **Quests you can pick up now show on the map,** like on the in-game map: the quest giver icons for quests you haven't accepted yet, including where the next main scenario quest starts. Before, the companion only showed quests you'd already accepted. They don't get an edge arrow; that stays for your current objective.
- `/xivduo markers` now also says how many quests on offer the game has listed.

## v1.9.2

- **Fixed: quest markers missing from the map again (1.9.1).** To keep the quest's name on its marker, 1.9.1 read it from the game's quest entry. On some entries that name can't be read, and one failure dropped every quest marker. The plugin doesn't read quest names any more; markers show without a label. Each marker is also read on its own now, so one bad entry can't hide the others.

## v1.9.1

- **Fixed: the game could crash with the plugin running.** When reading the map's quest and duty markers, the plugin also read each marker's label. That label is a pointer to text the game sometimes frees first (when a quest step changes), and reading freed memory crashes the whole game. The plugin no longer follows those pointers. Quest markers still get their quest's name, from the quest entry itself; other event markers just have no label.

## v1.9.0

- **Computer layout: movable widgets.** On a computer (or a tablet held sideways), every panel is now a widget on one screen: hotbar, map, chat, party, emotes, checklist and currency. Nothing is tucked away in pop-ups any more. Click the new layout button in the header (next to Settings) to edit: drag a widget's title to move it, drag its corner to resize it, click × to hide it, and add hidden ones back from the bar at the bottom. A widget turns red where it won't fit. Your layout is saved on that device; **Reset layout** (in the bar, or Settings → Computer layout) goes back to the default: hotbar, chat and emotes on the left, map on the right. If you'd set the old "under the hotbar" or "map side" options, the new layout starts from them.
- The header's HP and target bars shrink on smaller windows, so the buttons on the right no longer get pushed off screen.
- Phones and handhelds are unchanged.

## v1.8.0

- **Emotes.** A new Emotes tab shows every emote you've unlocked, with its icon, in the game's categories (General, Special, Expressions), plus your in-game favourites and recent ones. Tap one to do it, the same as typing its command. Turn on **Silent** to do the motion without the chat message. Long-press (or right-click) an emote to star it as a favourite here too. There's a search box. On phones and handhelds it's under **More**; on a computer, the smiley button in the header opens it as a card.

## v1.7.1

- **Fixed: quest objectives missing from the map.** The in-game map gets your tracked quests' "go here" markers from the game's quest list, which the plugin wasn't reading; it only read the general marker list, and the objective isn't always in there. Both are read now, so the marker (and its search circle) shows where the in-game map shows it. Levequest objectives too.
- `/xivduo markers` now lists the quest markers as well.

## v1.7.0

- **Objective markers in duties.** The map now shows the marker for where to go next inside a duty. The plugin had been dropping these, because the game files them without a map number.
- **Search areas.** When the game marks an area instead of a spot ("search around here"), the map draws it as a dashed orange circle, like the circle on the in-game minimap. Quest search areas outside duties show too.
- **Edge arrows.** When the current objective is off the part of the map you're looking at, an orange arrow on the edge points to it.
- New `/xivduo markers` command: lists the map markers the game has right now. If an objective still doesn't show somewhere, run it there and send the output.

## v1.6.2

- **Fixed: the map flag blinked.** The flag's distance line and the remove-flag button flickered on and off while a flag was set. The plugin was clearing the flag between its twice-a-second map reads; it now keeps it. Placing or removing a flag from the companion also no longer flickers while the game catches up: the app keeps showing what you tapped until the game agrees (up to 2 seconds).

## v1.6.1

- **A roomier tab bar on phones and handhelds.** The bar is down to five tabs: Hotbar, Map, Chat, Party and **More**. More opens a small menu with Checklist, Currency and Settings, and stays lit while one of them is open. Computers are unchanged (those three are header buttons there).

## v1.6.0

- **New name: XIV Duo.** The app, the plugin (now **XIV Duo Bridge** in `/xlplugins`) and the Android app all go by XIV Duo. Nothing to reinstall: the plugin updates in place and keeps your pairing key and settings.
- **Duty info.** Inside a duty, the header shows its name and the time left, and the top of the Party tab lists the objectives from the game's duty list, ticking them off as they're done.
- **Daily and weekly checklist.** A new **Checklist** tab (on a computer, the checklist button in the header) shows the roulettes you've done today, your tribe quest and leve allowances, Wondrous Tails, Custom Deliveries and the tomestone cap, with countdowns to the daily and weekly resets. **Edit** hides what you don't do.
- **How far is the flag?** The map draws a dashed line from you to your flag with the distance in yalms. The new flag-with-× button on the map removes the flag in game.
- **Redesigned Settings.** Settings are grouped into Connection, Appearance, Computer layout and Backup, with switches for on/off options. On a computer they open as a two-column card.
- **One-file backup.** Settings → Backup → **Export** saves every setting, your custom hotbars and your checklist choices in one file; **Import** restores them on any device. The pairing key isn't included. The Android app saves the file to Downloads.
- **Offline view.** When the game closes or the PC drops off the network, the screen keeps the last state it saw, marked with an **Offline** badge and how long ago, instead of going blank; timers that would be frozen are hidden. It goes live again by itself. On the Android app, the badge takes you to the connect screen, and the connect screen has **Show the last state seen**.
- Fixed: the game hotbar could draw every half twice, at a tiny size, when the job gauge changed shape at the moment the hotbar was built.

## v1.5.4

- **The desktop Start menu fits on one screen.** Instead of leaving empty space and scrolling, the menu now works out how many columns your window has room for and lays the categories out across them in the game's order, keeping each category together where it can. On a typical 1080p screen the whole menu shows at once with nothing to scroll. On smaller windows the rows get a little tighter and a long category can carry on at the top of the next column (its heading marked with ›); only very small windows still scroll. It re-arranges itself when you resize the window or search.
- Demo mode now shows the game's full main menu.

## v1.5.3

- **Fixed: the desktop Start menu was missing categories.** With the game's full menu, the last categories (Social, System and others) were pushed off the right edge of the card where you couldn't see them. Now every category shows, the card scrolls when the list is taller than the screen, and the rows are a little more compact so more fits at once.

## v1.5.2

- **A better-looking Start menu on a computer.** When the game's main menu opens, the desktop now shows a launcher card over the dimmed, blurred dashboard instead of a full-screen grid: the categories sit side by side in columns, each entry a row with its icon and name, with a hover highlight. Type to search (Enter opens the first match), and Esc or a click outside closes it. Phones and handhelds keep the big touch buttons.

## v1.5.1

- **Currencies have their own place.** They moved out of the Party panel into a new **Currency** tab on phones and handhelds. On a computer, the new coin button next to Settings opens them in a card over the dashboard (close it with ×, Esc, or a click outside).

## v1.5.0

- **Party panel.** A new **Party** tab (and, on a computer, a card you can put under the hotbar) shows your party with role colours (blue tank, green healer, red DPS), HP and MP, and each member's buffs and debuffs. Solo, it shows just you.
- **Enmity list.** While you fight, the Party panel lists the enemies on you with their HP and how close each one is to turning on you: green is safe, orange is getting close, red means it's on you.
- **Currencies.** Gil, MGP, your Grand Company seals and the current tomestones, with the cap and this week's tomestone progress.
- **Teleport from the map.** The new ⬦ button on the map opens your unlocked aetherytes: favourites first, then grouped by region, with the gil cost and a search box. Tap one to teleport, the same as picking it in the game's Teleport window.
- **Target cast bar.** Under your target's HP bar, with the spell's name and the time left. It turns red and pulses when the cast can be interrupted.
- **Computer layout options.** In Settings → Computer layout, choose what sits under the hotbar (chat, party, or both side by side) and which side the map is on. The resize handles keep working in every layout.

## v1.4.1

- **Resize the desktop panels.** On a computer screen, drag the gap between the left side and the map to make the map wider or narrower, and the gap between the hotbar and the chat to give either one more height. A small grip shows where to grab, the hotbar and map re-fit as you drag, and your sizes are remembered. Double-click a gap to go back to the default.
- **OLED stays OLED on desktop.** In the OLED theme the desktop cards are true black again, with only a thin outline, instead of dark grey.

## v1.4.0

- **Status effects with timers.** Your buffs and debuffs now show under your HP / MP bars, with the time left under each icon, like the game's status row. Your target shows **your own** effects on it (your DoTs and debuffs), so you can see when to refresh them; the time turns gold in the last 5 seconds. Turn them off in Settings → Status effects.
- **Place your map flag from the companion.** Long-press the map (or right-click it on a computer) and the flag goes there in game, just like right-clicking the in-game map. A ring pulses where it lands, and the flag shows on the companion's map too.
- **FATEs on the map.** Each FATE shows its area as a soft gold circle, its icon with a progress ring around it, and its level, progress and time left. Zoom in to see its name.
- **Sleeker desktop layout.** On a computer screen the panels are proper cards, the map fills its card edge to edge with its zoom buttons and coordinates floating over it, and the header keeps you and your target on one tidy line with your status icons beside your name. Works in all three themes.
- On the map, a tap or a long-press no longer switches off "follow"; only dragging or zooming does.
- The plugin now answers "bad request" to malformed button presses instead of dropping the connection, and its last few error messages are in English.

## v1.3.0

- **`/openduo`.** Type it in chat to open the companion in your web browser on the PC you play on, already paired, with no link to copy. `/xivduo` mentions it too.
- The last two plugin messages that were still in Portuguese are now in English.

## v1.2.0

- **Sharper icons.** Hotbar, custom bar, start menu and map marker icons now come from your own game files, using the game's high-resolution copies (80 × 80, what the game itself uses at high UI scales) instead of the small 40 × 40 ones from XIVAPI. On the big touch slots they look crisp instead of blown-up. They also load faster and work without internet. If the plugin can't provide an icon (or in the app's offline demo), it falls back to XIVAPI as before.
- One last plugin error message translated to English ("commands disabled").

## v1.1.0

- **Dark map.** New option in Settings → Map: **Dark** shows the same game map, just dimmed, so it doesn't glare at night or next to a dark game screen. The colours stay the same (blue water, green land, brown roads), and your marker, party, aetherytes and other markers stay at full brightness on top. Marker names switch to light text so they stay readable. **Normal** is the map as before.
- **Game hotbar no longer runs into the job gauge.** When the gauge wrapped onto a second row (for example Black Mage's Next Polyglot and Paradox), the slots could stay at their old size, overlap the gauge and get cut off at the bottom. They now re-fit whenever their space changes.

## v1.0.0

**XIV Duo Companion 1.0.** Everything from the 0.x releases (game hotbar, custom bars up to 32 slots, job gauge, map with game markers, chat tabs and tells, start menu, themes, and layouts for the Duo, AYN Thor, phones, tablets and desktop) is now considered stable. This release is a clean-up; nothing should look or behave differently.

- **New app download (1.0.0).** The Android app's offline demo mode was still showing the 0.7.4 screens. It now has the current ones. If you already have the app, the new one installs over it as an update. Connected to the game, the app always uses the screens from the plugin, so you don't have to update it.
- **Tidier styles.** About 60 duplicate style rules were folded together. Every screen was compared pixel by pixel before and after (3 themes, 5 screen sizes, and the edit, split-view and tooltip states) with no differences.
- **English throughout the code.** The remaining Portuguese comments and a few plugin error messages are now in English.
- **Old code removed.** The one-time move from the very first hotbar format (pre-0.5.15) is gone, along with other leftover notes.
- **Docs refreshed.** The README lists every feature, and the roadmap shows what's shipped and what might come next.

## v0.16.6

- **Chat tabs fit on phones.** When the chat tabs don't fit on one row (a narrower phone, or a larger Android font or display size), they now squeeze together a little and use slightly smaller text so every tab shows, instead of the last one being cut off under the filter button.

## v0.16.5

- **Ayn Thor bottom screen.** Small near-square screens that are a little taller than wide (like the Thor's 1080 × 1240 bottom screen) now get the same compact layout as the Duo: a one-line HP / MP / target header, so the hotbar gets more room. The chat tabs also fit on one row there instead of running off the edge.

## v0.16.4

- **HP / MP / target numbers fit on small screens.** When a bar is too narrow for the full numbers (a small bottom screen, or a larger Android display size), they shorten to "362K / 432K" instead of wrapping onto two lines and getting cut off. Full numbers still show whenever they fit.

## v0.16.3

- **Job gauge on the custom bar too.** Your job's gauge now also shows above the custom bar, at every grid size, updating live just like on the controller hotbar. Turn it on or off from the custom bar's ⚙️ menu ("Job gauge: On / Off"); it's the same setting as the one in the controller hotbar's ⋯ menu.

## v0.16.2

- **The 32-slot custom bar is now a plain grid** like the other sizes, with each button's name shown: 8 across and 4 down on a wide screen, 4 across and 8 down on a tall one. Pick **8×4** under Grid in the ⚙️ menu. If you already chose the 32-slot size, your buttons carry over. The ⚙️ / ◫ / 🎮 buttons no longer cover the top row at this size.

## v0.16.1

- **32-slot custom bar.** The custom bar's grid sizes now include a 🎮 32-slot option, laid out exactly like the controller hotbar: four groups of two diamonds. It fills the screen on phones, the Duo and big screens, and everything else works the same (edit, drag to move, per-job layouts, cooldowns). Your existing buttons stay where they are; the new slots start empty. Pick it from the ⚙️ menu under Grid.

## v0.16.0

- **Job gauge above the hotbar.** The companion now shows your current job's gauge right above the cross hotbar, updating live: for example Black Mage's Astral Fire / Umbral Ice, Umbral Hearts, Polyglot (with the time to the next one), Paradox and Astral Soul. Every combat job has one: stacks and charges as pips, gauges as bars, timers counting down, and things that are ready lit up (Oath, Beast Gauge, Blood and Darkside, Cartridges, Lilies, Aetherflow and Fae Aether, cards, Addersgall, Chakra and Fury, Firstminds' Focus, Ninki and Kazematoi, Sen and Kenki, Soul and Shroud, Rattling Coils and Serpent Offerings, songs and Soul Voice, Heat and Battery, Feathers and Esprit, attunements and summons, White and Black Mana, Palette and Paint). You can switch it off in the hotbar's ⋯ menu ("Job gauge").

## v0.15.0

- **Big-screen layout.** On a PC monitor, a laptop or a tablet in landscape (at least 1100 × 640), the companion becomes a dashboard instead of one tab at a time: the hotbar and the chat on the left, the map on the right, each in its own panel, all live at once. The zone, your HP / MP, your target and the Eorzea time sit in one header row, and Settings opens as a card from the button at the top right (click outside it or press Esc to close it). In the chat panel, Say / Party / LS1 / NN sit next to the message box. Phones and the Duo look the same as before, and making the window small switches back to the tabs.

## v0.14.2

- **HP and MP bars in the game's colours.** HP is now the game's lime green and MP the game's pink, shaded from the top like the game's bars, in every theme.

## v0.14.1

- Removed the small dot on the chat filter button. The button still turns highlighted when the tab has something switched off.

## v0.14.0

- **Chat filter.** A filter button at the end of the chat tab row lets you choose what the current tab shows: switch off any kind of message (Say, Shout & Yell, Tells, Party, Alliance, Free Company, Linkshells, Cross-world Linkshells, Novice Network, Emotes, PvP Team, Battle, NPC dialogue, Loot, System & other). For example, switch off Novice Network in General and NN messages only show in the NN tab. Each tab keeps its own filter, the app remembers it, and the button lights up when the tab has something switched off. "Show all" undoes it.
- **Fewer dots.** The new-message dot now only shows on the **Tells** and **Party** tabs.

## v0.13.0

- **Answer tells from the Tells tab.** On the Tells tab, the Say / Party / LS1 / NN selector is replaced by who your message goes to: by default **"Reply to <name>"**, the last player who sent you a tell. Type and press Send to answer them.
- **Tap a tell to answer that player.** Tap any tell (in any tab) and your next message goes to that player instead; it switches to the Tells tab and shows "Tell to <name>". Tap ✕ to go back to replying to your last tell.
- Tells go to the player's home world (`/tell Name@World`), so cross-world players get them too. Your own sent tell shows who it went to.

## v0.12.1

- **Novice Network tab.** A new **NN** chat tab shows only Novice Network messages, and a new **NN** button next to Say / Party / LS1 sends your message there. Picking the NN tab switches sending to the Novice Network. NN messages still show in General and Chat too.

## v0.12.0

- **Chat tabs.** The Chat screen now has tabs like the game's chat log: **General** (everything), **Chat** (what players say), **Party**, **Tells**, **FC/LS** (Free Company, linkshells and cross-world linkshells), **Battle** and **System** (system, NPC, loot and other game messages). A dot shows which tabs got new messages since you last looked, and the app remembers the tab you were on.
- Picking the **Party** tab sends your messages to the party, and **FC/LS** sends them to linkshell 1, like the game's tabs do.
- **Longer chat history.** The plugin now keeps player messages and game messages separately (150 + 100), so a long fight no longer pushes your tells and party chat out. The app fills in what it missed when it connects.
- The Say / Party / LS1 selector is centred.

## v0.11.2

- **Esc opens the start menu too.** Pressing Esc on the keyboard now opens the touch menu on the second screen, just like Start on a controller, and pressing it again closes it.

## v0.11.1

- **Start menu now opens from the controller.** v0.11.0 waited for the game's menu window to appear and didn't notice it, so the touch menu never showed up. The plugin now watches the controller itself: **Start** opens the touch menu (and closes it again, like in game), and **B / Circle** closes it.
- **Start menu is centred.** The title, each group's heading and each group's buttons are centred on the screen, including rows that aren't full, and long names such as "Achievements" no longer break in the middle of a word.

## v0.11.0

- **Start menu on the second screen.** Press Start in game and the companion shows the game's main menu as big touch buttons, grouped like the game groups them (Character, Duty, Logs, Travel, Party, Social, System, ...), with the game's own names and icons. Tap one to open that window in game. Entries you haven't unlocked yet are greyed out. The game's own menu still opens on the top screen as usual; the touch menu closes when you close the game's menu, pick an entry, or tap ✕.

## v0.10.10

- **Camera cone redrawn from scratch.** The old cone went flat and then faded in a straight line, and the eye picked out the point where the fade began as an "inner cone". The new cone is one light worked out pixel by pixel with smooth curves at every edge, so there are no inner lines: just a soft beam that fades at its sides and with distance.

## v0.10.9

- **Really just one camera cone now.** Removed the darker shading band that was drawn along the cone's sides; on the map it looked like a second, straight-edged cone behind the soft one. The cone is now a single soft light that fades out at its sides and with distance.

## v0.10.8

- **One camera cone, not two.** Some phones' app views can't draw the cone's soft side fade, so they showed a hard straight-edged cone under the soft one. The soft sides are now drawn a way every phone and the Duo support, so you see a single cone that fades out at the edges, like the game.

## v0.10.7

- Removed the round glow under your map marker added in v0.10.6. The camera cone still starts just past the edge of your marker, so the marker's hole shows the plain map: no cone tip and no circle.

## v0.10.6

- **No more cone corner in your marker's hole.** The camera cone now fades in just past the edge of your marker, and a small round glow sits underneath it, so the hole shows soft light (like the game) instead of the cone's tip.

## v0.10.5

- **Camera cone looks like the game's**: brighter and whiter, about 90 degrees wide and much longer, strongest near you and fading with distance, with a soft darker line along both edges.
- The cone is now drawn underneath map markers and party members, so it no longer washes them out.

## v0.10.4

**Map**
- **Smoother when the map moves.** The map picture is now its own layer that the phone's graphics hardware slides and zooms, instead of being repainted every frame; only the markers are redrawn. On slower devices this removes most of the stutter.
- **Steadier movement.** Your position is now replayed at an even speed between game updates instead of jumping ahead and slowing down, and the plugin sends **10 updates per second** instead of 5.
- **Less data per update**: the zone's fixed map markers are only sent when they change (and every few seconds), so the app has less to process 10 times a second.
- In auto mode the map only re-zooms when the change is noticeable, instead of zooming by tiny amounts all the time.
- **Softer camera cone**, like the game's: it fades in away from your marker (no more tip showing through the marker's hole), fades out with distance, and fades at both sides.

## v0.10.3

- **Your map marker matches the game's more closely**: the centre is now see-through (you can see the map through it) with a bright cyan ring around it, a thin grey outline, and a brighter cyan.

## v0.10.2

- **Camera view cone on the map**, like the in-game minimap: a soft light fan that shows where your **camera** is looking. It turns separately from your marker, so when you look back at your character the marker and the cone point different ways, just like in game.
- **No more white rim** around your marker, to match the game.

## v0.10.1

- **Your map marker now looks like the game's**: a cyan teardrop with a white rim and a white dot in the middle, whose point shows the way your character is facing.

## v0.10.0

**Hotbar**
- **The top row (WXHB) now lights up** when you double-tap and hold LT or RT, just like the LT / RT sections do when you hold a trigger. The app now reads the game's WXHB state, not only the normal trigger hold.

**Map: smooth and closer to the in-game minimap**
- **Smooth movement.** The map is now drawn every frame (60 per second) instead of only when the game sends an update (5 per second); your marker glides between updates instead of jumping. Dragging and pinch-zooming respond instantly.
- **Sharp on high-resolution screens** (phones, the Retroid Duo): the map is drawn at the screen's full pixel density.
- **The game's own map icons** for aetherytes, shops, gates and other points, instead of plain shapes.
- **Live markers** that update as you play: quest and FATE markers, your map flag, gathering points and treasure-map markers.
- **Party members** appear as blue dots.
- **Your marker is an arrow** that points the way your character is facing.
- Map colours follow the chosen theme.

## v0.9.0

**Themes.** Pick one in **Settings → Theme**; it switches right away and is remembered on that device.

- **OLED black** (new default): a true black background, so on OLED screens like the Retroid Pocket Duo the unused pixels are fully off. Neutral greys with a soft white highlight.
- **Crystal blue**: the blue look from v0.8.0.
- **Light**: a bright grey-white page with white tiles and a deep blue highlight, for daytime use.

Skill icons, costs and cooldowns look the same in every theme, so the hotbar always reads like the game.

## v0.8.0

**New look.** The whole app has been restyled to be sleeker and to match the new crystal icon:

- **Crystal-blue accent** instead of the old gold-brown, with soft hairline borders and a subtle glow at the top of the screen.
- **Hotbar slots** are rounded, slightly raised tiles; empty slots are faint outlines. The held trigger side lights up in blue.
- **Set tabs 1–8** are one clean segmented bar; the live set keeps its green dot.
- **HP / MP / target bars** are slimmer rounded bars with a soft gradient.
- **Tab bar** has icons (hotbar, map, chat, settings) and a small glowing marker on the open tab. On short screens (Retroid Duo, phones sideways) it stays thin, with the icon next to the label.
- **Menus, tooltips and pop-ups** are rounded cards with a soft shadow; the chat box is a pill with a blue **Send** button; settings fields light up blue when selected.

Nothing changed in how things work; update the plugin and reopen the app to see it.

## v0.7.5

- **Plugin icon now shows in the game.** The icon link was only in the online plugin list; it is now inside the plugin too, which is where the game looks once the plugin is installed.
- The plugin is now listed as **by NoName4U** in `/xlplugins` (the description still credits Thor XIV Companion by phyro, which this is based on).

## v0.7.4

- **New icon** (the crystal over a hotbar) everywhere:
  - the phone / Retroid app's home-screen icon, plus the logo on its connect screen (**new app download**: install `xivduo-companion.apk` below over the old one; your settings stay);
  - the plugin's icon in the game's plugin list (`/xlplugins`);
  - the browser tab and "add to home screen" icon when you open the app in a browser.
- The web app is no longer locked to portrait when added to a home screen.

## v0.7.3

- **Bigger slots.** The diamonds are now compact like in the game (the top and bottom slots tuck in between the left and right ones), which frees up room: on a phone held upright the slots grow from about 51 to 63 px.
- **Landscape fixed.** Sideways, the hotbar no longer runs off the bottom of the screen: all 32 slots fit in a 2 × 2 layout at full size. On short screens (phones sideways, the Retroid Pocket Duo) the zone line is hidden and the tab bar is thinner, so the hotbar gets the height.
- The hotbar now always shrinks to fit if a screen is too small, instead of spilling over.

## v0.7.2

- **Slot order now matches the game.** In every diamond the right and bottom slots were swapped; they now sit exactly where they are on your in-game cross hotbar.
- **All 32 slots by default**, also on a portrait phone: the WXHB row (LT×2 / RT×2) is always shown above LT / RT, like in the game. You can still turn it off in **⋯ → WXHB row**.
- The hotbar is now **centred** in the free space instead of sitting at the bottom of the screen.

## v0.7.1

**Game hotbar layout fixes for phones and the Retroid Pocket Duo**

- Bigger, tighter slots that use the whole screen, packed like the in-game cross hotbar.
- **The WXHB row now shows automatically only on wider screens** (like the Duo's 4:3 bottom screen, where all 32 slots fit). On a portrait phone you get the 16 main slots, bigger and at the bottom near your thumbs. Change it under **⋯ → WXHB row: Auto / On / Off**.
- The header is one compact row: set tabs **1–8**, **↩ Live** (only shown when you're looking at a set other than the active one), and a **⋯** menu with the WXHB setting, your custom bar and the map + hotbar view.
- Costs look like the game: MP in pink, CP/GP in their colours, "All" and item counts as text. Fixed a stray number (like 67295) on gear set slots, which the game doesn't show either.
- Slots you can't use right now (e.g. in a sanctuary) are dimmed less, so the icons stay recognizable.
- On short screens like the Duo's, the HP/MP strip shrinks to a single line to leave more room for the hotbar.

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
