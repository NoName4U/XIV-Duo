// Start menu: when the game's main menu opens (Start on a controller), this screen shows the
// same entries as big touch buttons. Tapping one opens that window in game, like picking it in
// the game's menu. Entries come from GET /api/mainmenu; the snapshot's "startMenu" says when
// the game's menu is open.
(function () {
  "use strict";

  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const haptic = (ms) => { if (window.haptic) window.haptic(ms); };

  // demo mode (no game): a few entries so the menu can be tried out
  const DEMO = { cats: [
    { id: 1, name: "Character", items: [
      { id: 2, name: "Character", icon: 60401 }, { id: 3, name: "Armoury Chest", icon: 60402 },
      { id: 10, name: "Inventory", icon: 60403 }, { id: 12, name: "Gear Set", icon: 60404 },
      { id: 4, name: "Achievements", icon: 60405 } ] },
    { id: 2, name: "Duty", items: [
      { id: 33, name: "Duty Finder", icon: 60411 }, { id: 57, name: "Raid Finder", icon: 60412, locked: true },
      { id: 34, name: "Party Finder", icon: 60413 } ] },
    { id: 3, name: "Logs", items: [
      { id: 6, name: "Journal", icon: 60421 }, { id: 9, name: "Timers", icon: 60422 },
      { id: 85, name: "Hunting Log", icon: 60423 } ] },
    { id: 4, name: "Travel", items: [
      { id: 7, name: "Teleport", icon: 60441 }, { id: 8, name: "Return", icon: 60442 } ] },
    { id: 5, name: "Social", items: [
      { id: 40, name: "Party Members", icon: 60451 }, { id: 41, name: "Friend List", icon: 60452 },
      { id: 42, name: "Linkshells", icon: 60453 }, { id: 43, name: "Free Company", icon: 60454 } ] },
    { id: 6, name: "System", items: [
      { id: 24, name: "Character Configuration", icon: 60431 }, { id: 23, name: "System Configuration", icon: 60432 },
      { id: 26, name: "Log Out", icon: 60433 } ] },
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
    let shown = 0;
    // the categories go in an inner box: on a computer it lays them out in columns and grows
    // downwards, so the body scrolls (columns on the scrolling box itself would overflow sideways,
    // off the card, once the list is taller than the card)
    const cols = document.createElement("div");
    cols.className = "sm-cols";
    body.appendChild(cols);
    for (const cat0 of menu.cats || []) {
      const items = (cat0.items || []).filter((it) => !q || norm(it.name).indexOf(q) >= 0 || norm(cat0.name).indexOf(q) >= 0);
      const cat = Object.assign({}, cat0, { items: items });
      if (!cat.items.length) continue;
      shown++;
      const sec = document.createElement("section");
      sec.className = "sm-cat";
      if (cat.name) {
        const h = document.createElement("h3");
        h.textContent = cat.name;
        sec.appendChild(h);
      }
      const grid = document.createElement("div");
      grid.className = "sm-grid";
      for (const it of cat.items) {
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
      cols.appendChild(sec);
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
