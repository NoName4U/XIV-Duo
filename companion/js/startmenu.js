// Start menu: when the game's main menu opens (Start on a controller), this screen shows the
// same entries as big touch buttons. Tapping one opens that window in game, like picking it in
// the game's menu. Entries come from GET /api/mainmenu; the snapshot's "startMenu" says when
// the game's menu is open.
(function () {
  "use strict";

  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const haptic = (ms) => { if (window.haptic) window.haptic(ms); };

  // demo mode (no game): the game's real menu (entry ids and icons are made up), so the menu
  // can be tried out at full size
  const DEMO = { cats: [
    { id: 1, name: "Character", items: [
      { id: 1, name: "Stance", icon: 60401 }, { id: 2, name: "Actions & Traits", icon: 60402 }, { id: 3, name: "Adventurer Plate", icon: 60403 },
      { id: 4, name: "Portraits", icon: 60404 }, { id: 5, name: "Currency", icon: 60405 }, { id: 6, name: "Character", icon: 60406 },
      { id: 7, name: "Armoury Chest", icon: 60407 }, { id: 8, name: "Inventory", icon: 60408 }, { id: 9, name: "Chocobo Saddlebag", icon: 60409 },
      { id: 10, name: "Companion", icon: 60410 }, { id: 11, name: "Mount Guide", icon: 60411 }, { id: 12, name: "Minion Guide", icon: 60412 },
      { id: 13, name: "Facewear", icon: 60413 }, { id: 14, name: "Fashion Accessories", icon: 60414 }, { id: 15, name: "Blue Magic Spellbook", icon: 60415 },
      { id: 16, name: "Master's Bestiary", icon: 60416, locked: true }, { id: 17, name: "PvP Profile", icon: 60417 }, { id: 18, name: "Gold Saucer", icon: 60418 },
      { id: 19, name: "Achievements", icon: 60419 } ] },
    { id: 2, name: "Duty", items: [
      { id: 20, name: "Recommendations", icon: 60420 }, { id: 21, name: "Collection", icon: 60421 }, { id: 22, name: "Key Items", icon: 60422 },
      { id: 23, name: "Journal", icon: 60423 }, { id: 24, name: "Duty Finder", icon: 60424 }, { id: 25, name: "Raid Finder", icon: 60425 },
      { id: 26, name: "V&C Dungeon Finder", icon: 60426, locked: true }, { id: 27, name: "Duty Support", icon: 60427 }, { id: 28, name: "Trust", icon: 60428 },
      { id: 29, name: "Duty Recorder", icon: 60429 }, { id: 30, name: "New Game+", icon: 60430 }, { id: 31, name: "Hall of the Novice", icon: 60431 },
      { id: 32, name: "Timers", icon: 60432 } ] },
    { id: 3, name: "Logs", items: [
      { id: 33, name: "Hunting Log", icon: 60433 }, { id: 34, name: "Sightseeing Log", icon: 60434 }, { id: 35, name: "Crafting Log", icon: 60435 },
      { id: 36, name: "Gathering Log", icon: 60436 }, { id: 37, name: "Fishing Log", icon: 60437 }, { id: 38, name: "Fish Guide", icon: 60438 },
      { id: 39, name: "Orchestrion List", icon: 60439 }, { id: 40, name: "Challenge Log", icon: 60440 } ] },
    { id: 4, name: "Travel", items: [
      { id: 41, name: "Aether Currents", icon: 60441 }, { id: 42, name: "Mount Speed", icon: 60442 }, { id: 43, name: "Shared FATE", icon: 60443 },
      { id: 44, name: "Map", icon: 60444 } ] },
    { id: 5, name: "Party", items: [
      { id: 45, name: "Party Members", icon: 60445 }, { id: 46, name: "Party Finder", icon: 60446 }, { id: 47, name: "Signs", icon: 60447 },
      { id: 48, name: "Waymarks", icon: 60448 }, { id: 49, name: "Strategy Board", icon: 60449 }, { id: 50, name: "Record Ready Check", icon: 60450, locked: true },
      { id: 51, name: "Ready Check", icon: 60451 }, { id: 52, name: "Countdown", icon: 60452 } ] },
    { id: 6, name: "Social", items: [
      { id: 53, name: "Player Search", icon: 60453 }, { id: 54, name: "Fellowship Finder", icon: 60454 }, { id: 55, name: "Emotes", icon: 60455 },
      { id: 56, name: "Free Company", icon: 60456, locked: true }, { id: 57, name: "Housing", icon: 60457, locked: true }, { id: 58, name: "PvP Team", icon: 60458, locked: true },
      { id: 59, name: "Linkshells", icon: 60459, locked: true }, { id: 60, name: "Cross-world Linkshells", icon: 60460 }, { id: 61, name: "Fellowships", icon: 60461 },
      { id: 62, name: "Friend List", icon: 60462 }, { id: 63, name: "Contacts", icon: 60463 }, { id: 64, name: "Blacklist", icon: 60464 },
      { id: 65, name: "Mute List", icon: 60465 }, { id: 66, name: "Term Filter", icon: 60466 } ] },
    { id: 7, name: "System", items: [
      { id: 67, name: "Support Desk", icon: 60467 }, { id: 68, name: "Official Sites", icon: 60468 }, { id: 69, name: "Playguide", icon: 60469 },
      { id: 70, name: "Active Help", icon: 60470 }, { id: 71, name: "Character Configuration", icon: 60471 }, { id: 72, name: "System Configuration", icon: 60472 },
      { id: 73, name: "HUD Layout", icon: 60473 }, { id: 74, name: "User Macros", icon: 60474 }, { id: 75, name: "Keybind", icon: 60475 },
      { id: 76, name: "Log Out", icon: 60476 }, { id: 77, name: "Exit Game", icon: 60477 } ] },
  ] };

  let el = null;          // overlay root
  let open = false;
  let gameOpen = false;   // last "startMenu" seen in a snapshot
  let menu = null;        // last entry list
  let loading = null;
  let pad = null;         // last controller press counters from the plugin {start, back}

  const iconUrl = (icon) => window.TxIcon.url(icon); // HD from the plugin, XIVAPI fallback
  const isWide = () => document.documentElement.classList.contains("wide");
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  let query = "";         // desktop: the search box's text

  function build() {
    el = document.createElement("div");
    el.id = "start-menu";
    el.className = "hidden";
    // .sm-card is only a box on a computer (a launcher card over the dashboard); on a phone the
    // menu fills the screen and the card adds nothing
    el.innerHTML =
      '<div class="sm-card" role="dialog">' +
      '<div class="sm-head"><span class="sm-side"></span><span class="sm-title"></span>' +
      '<label class="sm-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>' +
      '<input type="search" autocomplete="off" spellcheck="false"></label>' +
      '<button type="button" class="sm-close btn" aria-label="Close">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
      '<div class="sm-body"></div></div>';
    el.querySelector(".sm-close").onclick = () => { haptic(8); hide(); };
    // desktop: click beside the card closes it; typing filters; Enter opens the first match
    el.addEventListener("click", (e) => { if (e.target === el) hide(); });
    const input = el.querySelector(".sm-search input");
    input.addEventListener("input", () => { query = input.value; render(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const first = el.querySelector(".sm-item:not(.locked)");
        if (first) first.click();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && open && isWide()) { e.preventDefault(); hide(); }
    });
    document.getElementById("panels").appendChild(el);
  }

  // one category box (cont = the rest of a category that didn't fit in the previous column)
  function section(title, items, cont) {
    const sec = document.createElement("section");
    sec.className = "sm-cat" + (cont ? " cont" : "");
    if (title) {
      const h = document.createElement("h3");
      h.textContent = title;
      sec.appendChild(h);
    }
    const grid = document.createElement("div");
    grid.className = "sm-grid";
    for (const it of items) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sm-item" + (it.locked ? " locked" : "");
      b.disabled = !!it.locked;
      const img = document.createElement("img");
      img.alt = "";
      img.draggable = false;
      img.src = iconUrl(it.icon);
      img.onerror = () => {
        if (window.TxIcon.retry(img)) return;
        const f = document.createElement("span");
        f.className = "sm-fallback";
        f.textContent = (it.name || "?").slice(0, 1);
        img.replaceWith(f);
      };
      const name = document.createElement("span");
      name.className = "sm-name";
      name.textContent = it.name;
      b.append(img, name);
      b.onclick = () => run(it, b);
      grid.appendChild(b);
    }
    sec.appendChild(grid);
    return sec;
  }

  // ---- desktop layout: as many columns as the window has room for, all the same height, filled
  // top to bottom and left to right in the game's order. A long category carries on at the top
  // of the next column rather than leaving a hole. Sizes match the fixed heights in app.css.
  // Sizes match the fixed heights in app.css (normal, and "dense" for windows that need it).
  const DENSITY = { normal: { row: 36, gap: 2 }, dense: { row: 30, gap: 1 } };
  const BOX = 42, BOX_GAP = 12, COL_W = 226, COL_GAP = 14;
  // fill columns no taller than h; returns the columns, or null if it needs more than n
  function fill(cats, h, n, d, whole) {
    const rowsH = (k) => k * d.row + Math.max(0, k - 1) * d.gap;
    const cols = [[]];
    let used = 0;
    const next = () => { cols.push([]); used = 0; return cols.length <= n; };
    for (const c of cats) {
      let rest = c.items, cont = false;
      while (rest.length) {
        const gap = cols[cols.length - 1].length ? BOX_GAP : 0;
        const room = h - used - gap - BOX;
        let k = 0;
        while (k < rest.length && rowsH(k + 1) <= room) k++;
        // a split leaves at least 3 entries on each side
        if (k < rest.length && rest.length - k < 3) k = Math.max(0, rest.length - 3);
        if (k < rest.length && k < 3) k = 0;
        // whole: never split a category that would fit in an empty column
        if (whole && k < rest.length && cols[cols.length - 1].length) k = 0;
        if (k === 0) {
          if (!cols[cols.length - 1].length) k = Math.min(rest.length, Math.max(1, Math.floor((h - BOX) / (d.row + d.gap)))); // taller than a column: take what fits
          else { if (!next()) return null; continue; }
        }
        cols[cols.length - 1].push({ name: c.name, items: rest.slice(0, k), cont: cont });
        used += gap + BOX + rowsH(k);
        rest = rest.slice(k);
        cont = true;
        if (rest.length && !next()) return null;
      }
    }
    return cols.filter((c) => c.length);
  }
  // layouts in n columns for every column height from the shortest possible up to `maxH`
  // (in steps of about a row): [{cols, h, splits}]
  function layouts(cats, n, d, maxH) {
    const out = [];
    const colH = (col) => col.reduce((a, p, i) => a + (i ? BOX_GAP : 0) + BOX + p.items.length * d.row + (p.items.length - 1) * d.gap, 0);
    const seen = new Set();
    for (let h = BOX + d.row; h <= maxH + d.row; h += Math.max(6, d.row >> 1)) {
      for (const whole of [false, true]) {
      const cols = fill(cats, h, n, d, whole);
      if (!cols) continue;
      const key = cols.map((c) => c.map((p) => p.items.length).join(".")).join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ cols: cols, h: Math.max.apply(null, cols.map(colH)), splits: cols.reduce((a, col) => a + col.filter((p) => p.cont).length, 0) });
      }
    }
    return out;
  }
  // Pick the column count (and density) for this window: among the layouts that fit without
  // scrolling, the shortest, where each category split across columns counts as 200 px extra
  // (so it doesn't chop the menu up just to save a few pixels). If nothing fits, the shortest.
  let density = "normal";
  function planColumns(cats) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const maxN = Math.max(2, Math.min(7, Math.floor((vw - 80 - 40 + COL_GAP) / (COL_W + COL_GAP))));
    // #start-menu padding (top / bottom), the card's 20 px of air, its header and body padding
    const availH = vh - Math.max(20, vh * 0.04) - 40 - 20 - 70 - 40 - 2;
    let pick = null, fallback = null;
    const tallest = Math.max(availH, 1600);
    for (const dn of ["normal", "dense"]) {
      for (let n = 2; n <= maxN; n++) {
        for (const r of layouts(cats, n, DENSITY[dn], tallest)) {
          r.dn = dn;
          if (!fallback || r.h < fallback.h) fallback = r;
          if (r.h > availH) continue;
          r.score = r.h + 200 * r.splits;
          if (!pick || r.score < pick.score) pick = r;
        }
      }
      if (pick) break; // dense only when normal can't fit
    }
    const r = pick || fallback;
    density = r ? r.dn : "normal";
    return r ? r.cols : cats.map((c) => [{ name: c.name, items: c.items, cont: false }]);
  }

  function render() {
    if (!el) return;
    el.querySelector(".sm-title").textContent = T("menu.title");
    el.querySelector(".sm-close").setAttribute("aria-label", T("menu.close"));
    el.querySelector(".sm-search input").placeholder = T("menu.search");
    const body = el.querySelector(".sm-body");
    body.textContent = "";
    if (!menu) {
      const p = document.createElement("div");
      p.className = "sm-note dim";
      p.textContent = loading ? T("menu.loading") : T("menu.empty");
      body.appendChild(p);
      return;
    }
    const q = isWide() ? norm(query.trim()) : "";
    const cats = [];
    for (const c of menu.cats || []) {
      const items = (c.items || []).filter((it) => !q || norm(it.name).indexOf(q) >= 0 || norm(c.name).indexOf(q) >= 0);
      if (items.length) cats.push({ name: c.name, items: items });
    }
    const shown = cats.length;
    const cols = document.createElement("div");
    cols.className = "sm-cols";
    body.appendChild(cols);
    if (isWide() && cats.length) {
      // computer: newspaper columns, filled in the game's order (see planColumns)
      const plan = planColumns(cats);
      el.classList.toggle("dense", density === "dense");
      for (const col of plan) {
        const c = document.createElement("div");
        c.className = "sm-col";
        for (const piece of col) c.appendChild(section(piece.name, piece.items, piece.cont));
        cols.appendChild(c);
      }
    } else {
      for (const c of cats) cols.appendChild(section(c.name, c.items, false));
    }
    if (q && !shown) {
      const p = document.createElement("div");
      p.className = "sm-note dim";
      p.textContent = T("menu.none");
      body.appendChild(p);
    }
  }

  function load(tries) {
    if (window.__txDemo) { menu = DEMO; render(); return; }
    if (loading) return;
    tries = tries || 0;
    let got = false;
    loading = window.apiFetch("/api/mainmenu")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && Array.isArray(d.cats) && d.cats.length) { menu = d; got = true; } })
      .catch(() => { /* keep the last list */ })
      .then(() => {
        loading = null;
        // the plugin builds the list on the game's next tick: ask again shortly
        if (!got && open && tries < 6) { setTimeout(() => load(tries + 1), 300); if (!menu) return; }
        render();
      });
    render();
  }

  function run(it, btn) {
    haptic(12);
    btn.classList.add("pressed");
    setTimeout(() => btn.classList.remove("pressed"), 180);
    if (!window.__txDemo) {
      window.apiFetch("/api/command", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "maincommand", id: it.id }) }).catch(() => { haptic(60); });
    }
    // like the game: picking an entry closes the menu
    setTimeout(hide, 120);
  }

  function show() {
    if (!el) build();
    open = true;
    query = "";
    if (el.querySelector(".sm-search input")) el.querySelector(".sm-search input").value = "";
    load();              // the list can change (entries unlock), so refresh it each time
    el.classList.remove("hidden");
    // on a computer the search box is ready to type in (not on touch: no surprise keyboard)
    if (isWide()) setTimeout(() => { if (open) el.querySelector(".sm-search input").focus({ preventScroll: true }); }, 30);
  }

  function hide() {
    open = false;
    if (el) el.classList.add("hidden");
  }

  let relayout = 0;
  window.addEventListener("resize", () => {
    if (!open || !isWide()) return;
    clearTimeout(relayout);
    relayout = setTimeout(render, 120);
  });

  window.StartMenu = {
    // called with every snapshot: open when the game's menu opens, close when it closes
    update(s) {
      if (!s || !s.loggedIn) { if (open) hide(); pad = null; gameOpen = false; return; }
      // controller: Start opens / closes the menu (like in game), B closes it; Esc works like Start
      const p = s.pad;
      if (p && typeof p.start === "number") {
        if (pad) {
          // Start on the controller or Esc on the keyboard
          if (p.start !== pad.start || (p.esc || 0) !== (pad.esc || 0)) { if (open) hide(); else show(); }
          else if (p.back !== pad.back && open) hide();
        }
        pad = { start: p.start, back: p.back, esc: p.esc || 0 };
      }
      // and the game's menu window, where the plugin can see it
      const now = !!s.startMenu;
      if (now && !gameOpen && !open) show();
      else if (!now && gameOpen && open) hide();
      gameOpen = now;
    },
    show, hide,
    get isOpen() { return open; },
  };

  if (window.I18N) window.I18N.onChange(() => { if (el) render(); });
})();
