// Big-screen layout (a PC monitor, a tablet in landscape): instead of one tab at a time, the
// screen is a grid of widgets (hotbar, map, chat, party, emotes, checklist, currency, notes, Up next). Each has a
// place and size on a 24 × 12 grid, saved on this device, in one of a few layouts (Combat, Town,
// Gathering, and yours) picked in the header. "Edit layout" (the header button, or
// Settings) puts a frame over each widget: drag its title to move it, its corner to resize it,
// × to hide it; the toolbar at the bottom adds hidden ones back. Settings opens over the grid.
(function () {
  "use strict";
  const mq = window.matchMedia("(min-width: 1100px) and (min-height: 640px)");
  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tabBtn = (id) => document.querySelector('#tabs button[data-tab="' + id + '"]');
  const root = document.documentElement;
  const isWide = () => root.classList.contains("wide");

  // the HP / MP / target bars sit in the header row on a big screen, under it otherwise
  const statusBar = $("status-bar"), statusHome = statusBar.parentNode, statusNext = statusBar.nextSibling;
  function placeStatus(wide) {
    if (wide) $("topbar").insertBefore(statusBar, $("et-clock"));
    else if (statusBar.parentNode !== statusHome) statusHome.insertBefore(statusBar, statusNext);
  }

  // ---- the widgets ----
  const COLS = 24, ROWS = 12;
  const WIDGETS = [
    { id: "hotbar", el: "tab-hotbar", t: "tab.hotbar", min: [6, 4], def: [0, 0, 13, 7] },
    { id: "map", el: "tab-mapa", t: "tab.map", min: [4, 4], def: [13, 0, 11, 12] },
    { id: "chat", el: "tab-chat", t: "tab.chat", min: [5, 3], def: [0, 7, 7, 5] },
    { id: "emote", el: "tab-emote", t: "tab.emote", min: [4, 3], def: [7, 7, 6, 5] },
    { id: "party", el: "tab-party", t: "tab.party", min: [4, 3], def: [0, 7, 7, 5] },
    { id: "check", el: "tab-check", t: "tab.check", min: [4, 3], def: [7, 7, 6, 5] },
    { id: "cur", el: "tab-cur", t: "tab.cur", min: [4, 2], def: [7, 7, 6, 4] },
    { id: "notes", el: "tab-notes", t: "tab.notes", min: [3, 2], def: [7, 7, 6, 5] },
    { id: "quest", el: "tab-quest", t: "tab.quest", min: [3, 2], def: [7, 7, 6, 4] },
  ];
  const KEY = "dash.presets.v1";
  const OLD_KEY = "dash.layout.v1"; // 1.9–1.11: one layout; it becomes your Combat layout

  // ---- layouts: Combat, Town and Gathering, and any you add. Each remembers its own changes ----
  // [x, y, w, h] for the widgets each one shows; the rest are hidden (and come back at their def)
  const BUILT_IN = {
    combat: { hotbar: [0, 0, 13, 7], map: [13, 0, 11, 12], chat: [0, 7, 7, 5], party: [7, 7, 6, 5] },
    town: { map: [0, 0, 10, 12], chat: [10, 0, 8, 7], emote: [18, 0, 6, 7], quest: [10, 7, 7, 5], notes: [17, 7, 7, 5] },
    gathering: { hotbar: [0, 0, 13, 7], map: [13, 0, 11, 12], notes: [0, 7, 7, 5], cur: [7, 7, 6, 5] },
  };
  function defaults(id) {
    const on = BUILT_IN[id] || BUILT_IN.combat, L = {};
    for (const w of WIDGETS) {
      const r = on[w.id] || w.def;
      L[w.id] = { x: r[0], y: r[1], w: r[2], h: r[3], on: !!on[w.id] };
    }
    return L;
  }
  // a saved layout, checked: every widget there, sizes in range
  function clean(L, id) {
    const D = defaults(id);
    if (!L || typeof L !== "object") return D;
    for (const w of WIDGETS) {
      const v = L[w.id];
      // one it doesn't know (new in this version, or from an older one): hidden, so nothing overlaps
      if (!v || [v.x, v.y, v.w, v.h].some((n) => typeof n !== "number")) { L[w.id] = Object.assign(D[w.id], { on: false }); continue; }
      v.w = Math.max(w.min[0], Math.min(COLS, Math.round(v.w)));
      v.h = Math.max(w.min[1], Math.min(ROWS, Math.round(v.h)));
      v.x = Math.max(0, Math.min(COLS - v.w, Math.round(v.x)));
      v.y = Math.max(0, Math.min(ROWS - v.h, Math.round(v.y)));
      v.on = !!v.on;
    }
    return L;
  }
  // {cur, list: [{id, name?, layout}]}: built-ins have no name (it's translated), yours do
  function loadPresets() {
    let P = null;
    try { P = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { P = null; }
    if (!P || !Array.isArray(P.list)) {
      let old = null;
      try { old = JSON.parse(localStorage.getItem(OLD_KEY) || "null"); } catch (e) { old = null; }
      P = { cur: "combat", list: Object.keys(BUILT_IN).map((id) => ({ id, layout: id === "combat" && old ? old : null })) };
    }
    for (const id of Object.keys(BUILT_IN)) if (!P.list.some((p) => p.id === id)) P.list.push({ id });
    P.list = P.list.filter((p) => p && typeof p.id === "string" && (BUILT_IN[p.id] || p.name));
    for (const p of P.list) p.layout = clean(p.layout, p.id);
    if (!P.list.some((p) => p.id === P.cur)) P.cur = "combat";
    return P;
  }
  const presets = loadPresets();
  const curPreset = () => presets.list.find((p) => p.id === presets.cur);
  let layout = curPreset().layout;
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(presets)); localStorage.removeItem(OLD_KEY); } catch (e) { /* noop */ }
  };
  const presetName = (p) => (BUILT_IN[p.id] ? T("dash.p." + p.id) : p.name);

  function usePreset(id) {
    if (!presets.list.some((p) => p.id === id)) return;
    presets.cur = id;
    layout = curPreset().layout;
    save();
    place();
  }
  function newPreset() {
    const name = (window.prompt(T("dash.newName"), T("dash.newDefault", { n: presets.list.length + 1 })) || "").trim().slice(0, 24);
    if (!name) return;
    const id = "u" + Date.now().toString(36);
    presets.list.push({ id, name, layout: JSON.parse(JSON.stringify(layout)) }); // starts as a copy of this one
    usePreset(id);
    setEdit(true);
  }
  function deletePreset() {
    const p = curPreset();
    if (BUILT_IN[p.id] || !window.confirm(T("dash.deleteAsk", { n: p.name }))) return;
    presets.list = presets.list.filter((x) => x !== p);
    usePreset("combat");
  }
  // the header's layout picker
  function paintPresets() {
    $("dash-presets").setAttribute("aria-label", T("dash.layouts"));
    $("dash-presets").innerHTML = presets.list.map((p) =>
      `<button type="button" data-p="${p.id}" class="${p.id === presets.cur ? "on" : ""}" aria-pressed="${p.id === presets.cur}">${esc(presetName(p))}</button>`).join("") +
      `<button type="button" data-p="+" class="dp-new" title="${esc(T("dash.new"))}" aria-label="${esc(T("dash.new"))}">+</button>`;
  }
  $("dash-presets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-p]");
    if (!b) return;
    if (b.dataset.p === "+") newPreset(); else usePreset(b.dataset.p);
  });

  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const fits = (id, r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= COLS && r.y + r.h <= ROWS &&
    WIDGETS.every((w) => w.id === id || !layout[w.id].on || !hit(r, layout[w.id]));

  // ---- frames for edit mode (title to drag, × to hide, corner to resize) ----
  const ICON_MOVE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>';
  const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
  for (const w of WIDGETS) {
    const f = document.createElement("div");
    f.className = "w-frame";
    f.innerHTML = `<div class="w-title">${ICON_MOVE}<span></span><button type="button" class="w-hide">${ICON_X}</button></div><div class="w-size"></div><div class="w-grip"></div>`;
    $(w.el).appendChild(f);
    w.frame = f;
    f.querySelector(".w-hide").addEventListener("click", (e) => { e.stopPropagation(); layout[w.id].on = false; save(); place(); });
    drag(w, f.querySelector(".w-title"), "move");
    drag(w, f.querySelector(".w-grip"), "size");
    // ··· on the card's top edge (shows on hover): Hide, Edit layout
    const m = document.createElement("button");
    m.type = "button";
    m.className = "w-more";
    m.dataset.w = w.id;
    m.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>';
    $(w.el).appendChild(m);
    w.more = m;
  }

  const wMenu = $("w-menu");
  const closeMenu = () => wMenu.classList.add("hidden");
  function openMenu(w) {
    wMenu.innerHTML = `<button type="button" role="menuitem" data-a="hide">${esc(T("dash.hide"))}</button>` +
      `<button type="button" role="menuitem" data-a="edit">${esc(T("dash.edit"))}</button>`;
    wMenu.dataset.w = w.id;
    const z = window.TxZoom ? window.TxZoom() : 1, r = w.more.getBoundingClientRect();
    wMenu.style.left = Math.round(r.left / z) + "px";
    wMenu.style.top = Math.round(r.bottom / z + 4) + "px";
    wMenu.classList.remove("hidden");
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".w-more");
    if (b) {
      e.stopPropagation();
      const w = WIDGETS.find((x) => x.id === b.dataset.w);
      if (!wMenu.classList.contains("hidden") && wMenu.dataset.w === w.id) closeMenu(); else openMenu(w);
      return;
    }
    const a = e.target.closest && e.target.closest("#w-menu button");
    if (a) {
      if (a.dataset.a === "hide") { layout[wMenu.dataset.w].on = false; save(); place(); }
      else setEdit(true);
    }
    closeMenu();
  });

  // put every widget where the layout says (only on a big screen: phones keep their tabs)
  function place() {
    const wide = isWide();
    for (const w of WIDGETS) {
      const el = $(w.el), v = layout[w.id];
      el.classList.toggle("w", wide);
      el.classList.toggle("w-off", wide && !v.on);
      el.style.gridArea = wide ? `${v.y + 1} / ${v.x + 1} / span ${v.h} / span ${v.w}` : "";
      w.frame.querySelector(".w-title span").textContent = T(w.t);
      w.frame.querySelector(".w-hide").title = T("dash.hide");
      w.frame.querySelector(".w-size").textContent = v.w + " × " + v.h;
      w.more.title = T("dash.menu") + ": " + T(w.t);
      w.more.setAttribute("aria-label", w.more.title);
    }
    if (wide && layout.emote.on && window.Emotes) window.Emotes.ensure();
    paintPresets();
    paintBar();
    refit();
  }

  let fitQueued = false;
  function refit() {
    // the hotbar and map re-measure on resize; once per frame while dragging
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; window.dispatchEvent(new Event("resize")); });
  }

  // ---- moving and resizing ----
  function cell() {
    const p = $("panels"), cs = getComputedStyle(p), r = p.getBoundingClientRect();
    const gx = parseFloat(cs.columnGap) || 14, gy = parseFloat(cs.rowGap) || 14;
    const cw = r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const ch = r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    return { w: (cw + gx) / COLS, h: (ch + gy) / ROWS };
  }
  function drag(w, handle, kind) {
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !root.classList.contains("dash-edit") || e.target.closest(".w-hide")) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const el = $(w.el), start = Object.assign({}, layout[w.id]), c = cell(), sx = e.clientX, sy = e.clientY;
      el.classList.add("w-moving");
      root.classList.add("dash-dragging");
      const move = (ev) => {
        const dx = Math.round((ev.clientX - sx) / c.w), dy = Math.round((ev.clientY - sy) / c.h);
        const r = Object.assign({}, start);
        if (kind === "move") {
          r.x = Math.max(0, Math.min(COLS - r.w, start.x + dx));
          r.y = Math.max(0, Math.min(ROWS - r.h, start.y + dy));
        } else {
          r.w = Math.max(w.min[0], Math.min(COLS - r.x, start.w + dx));
          r.h = Math.max(w.min[1], Math.min(ROWS - r.y, start.h + dy));
        }
        const ok = fits(w.id, r);
        el.classList.toggle("w-bad", !ok);
        if (ok && (r.x !== layout[w.id].x || r.y !== layout[w.id].y || r.w !== layout[w.id].w || r.h !== layout[w.id].h)) {
          Object.assign(layout[w.id], r);
          place();
        }
      };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
        el.classList.remove("w-moving", "w-bad");
        root.classList.remove("dash-dragging");
        save();
        place();
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
  }

  // a hidden widget comes back where it was if that's free, else in the first gap big enough
  function add(id) {
    const w = WIDGETS.find((x) => x.id === id), v = layout[id];
    const tryAt = (r) => { if (fits(id, r)) { Object.assign(v, r, { on: true }); return true; } return false; };
    let done = tryAt({ x: v.x, y: v.y, w: v.w, h: v.h });
    const sizes = [];
    for (let h = Math.max(v.h, w.min[1]); h >= w.min[1]; h--) for (let ww = Math.max(v.w, w.min[0]); ww >= w.min[0]; ww--) sizes.push([ww, h]);
    sizes.sort((a, b) => b[0] * b[1] - a[0] * a[1]);
    for (const [ww, h] of sizes) {
      if (done) break;
      for (let y = 0; y + h <= ROWS && !done; y++) for (let x = 0; x + ww <= COLS && !done; x++) done = tryAt({ x, y, w: ww, h });
    }
    if (!done) { msg(T("dash.full")); return; }
    msg("");
    save();
    place();
  }

  // ---- edit mode and its toolbar ----
  function setEdit(on) {
    if (on && !isWide()) return;
    root.classList.toggle("dash-edit", !!on);
    $("wide-layout").setAttribute("aria-pressed", on ? "true" : "false");
    if (on && $("tab-settings").classList.contains("active")) tabBtn("hotbar").click();
    msg("");
    paintBar();
  }
  function msg(t) { const m = $("dash-msg"); if (m) m.textContent = t || ""; }
  function paintBar() {
    const bar = $("dash-bar");
    if (!root.classList.contains("dash-edit")) { bar.innerHTML = ""; return; }
    const off = WIDGETS.filter((w) => !layout[w.id].on);
    const keep = $("dash-msg") ? $("dash-msg").textContent : "";
    bar.innerHTML = (off.length ? `<span class="db-label">${T("dash.add")}</span>` +
      off.map((w) => `<button type="button" class="db-add" data-w="${w.id}">${T(w.t)}</button>`).join("") + '<span class="db-sep"></span>'
      : `<span class="db-label">${T("dash.tip")}</span><span class="db-sep"></span>`) +
      (BUILT_IN[presets.cur] ? "" : `<button type="button" class="db-del">${T("dash.delete")}</button>`) +
      `<button type="button" class="db-reset">${T("dash.reset")}</button><button type="button" class="db-done">${T("dash.done")}</button><span id="dash-msg"></span>`;
    $("dash-msg").textContent = keep;
  }
  $("dash-bar").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.classList.contains("db-add")) add(b.dataset.w);
    else if (b.classList.contains("db-reset")) reset();
    else if (b.classList.contains("db-del")) deletePreset();
    else if (b.classList.contains("db-done")) setEdit(false);
  });
  // back to how this layout started (yours: as the built-in Combat one)
  function reset() {
    const p = curPreset();
    p.layout = defaults(p.id);
    layout = p.layout;
    save();
    place();
  }
  $("wide-layout").onclick = () => setEdit(!root.classList.contains("dash-edit"));

  window.TxDash = {
    edit: setEdit,
    reset,
    get editing() { return root.classList.contains("dash-edit"); },
  };

  // Settings opens as a card over the grid, from the header button
  $("wide-settings").onclick = () => {
    const open = $("tab-settings").classList.contains("active");
    if (!open) setEdit(false);
    tabBtn(open ? "hotbar" : "settings").click();
  };
  $("tab-settings").addEventListener("click", (e) => {
    if (isWide() && e.target.id === "tab-settings") tabBtn("hotbar").click(); // click outside the card
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isWide()) return;
    closeMenu();
    if (root.classList.contains("dash-edit")) setEdit(false);
    else if ($("tab-settings").classList.contains("active")) tabBtn("hotbar").click();
  });

  // inside DS-XIV (shell.js) the screen decides: never the grid; the main screen after Swap is
  // hotbar + map side by side, the phone's side panel is too narrow for that
  const shellScreen = window.TxShell && window.TxShell.on ? window.TxShell.screen : "";

  function apply() {
    const wide = mq.matches && !shellScreen;
    const was = isWide();
    root.classList.toggle("wide", wide);
    placeStatus(wide);
    // the phone's "hotbar + map side by side" mode isn't needed here: undo it (not saved), and
    // bring it back when the window gets small again
    if (window.__txSplit) {
      if (wide || shellScreen === "panel") window.__txSplit.view(false);
      else if (shellScreen === "top") window.__txSplit.view(true);
      else window.__txSplit.view(localStorage.getItem("split.v1") === "1");
    }
    if (!wide) setEdit(false);
    // on the grid every widget shows at once; Settings is the only card: don't start with it open
    if (wide && $("tab-settings").classList.contains("active") && !(window.TxAuth && window.TxAuth.unauthorized)) {
      tabBtn("hotbar").click();
    }
    place();
    if (was !== wide && window.TxRenderSettings) window.TxRenderSettings(); // the layout section is for computers
  }

  if (window.I18N) window.I18N.onChange(place);
  if (mq.addEventListener) mq.addEventListener("change", apply); else mq.addListener(apply);
  apply();
  if (window.TxRenderSettings) window.TxRenderSettings();
})();
