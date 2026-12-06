// Nearby: what's on this map, nearest first (quests, FATEs, aetherytes and the rest), from the map's
// own markers. A tap on a row flags it; aetherytes you have unlocked also get a Teleport button.
// Beside the map when the Map tab is wide (handhelds sideways, a big map widget), else a sheet from
// the map's list button.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clean = (s) => String(s || "").replace(/[\uE000-\uF8FF]/g, "").trim(); // the game's icon glyphs
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const AETHERYTE = [60453, 71001], AETHERNET = [60311, 71021];
  const FLAG_ICON = 60561;
  const KEY = "nearby"; // "open" / "closed": your last choice (the side panel starts open, the sheet closed)

  const panel = $("near"), list = $("near-list");
  let filter = "all";
  let rows = [];
  let lastKey = "";

  // beside the map when the Map tab has room for it, unless Settings says never
  const side = () => localStorage.getItem("nearby.side") !== "off" &&
    getComputedStyle(panel).getPropertyValue("--near-side").trim() === "1";
  const shown = () => {
    const st = localStorage.getItem(KEY);
    return side() ? st !== "closed" : st === "open";
  };

  // everything on this map as {kind, name, sub, x, y, icon}
  function collect(s) {
    const map = window.__txMap;
    const out = [];
    if (!map) return out;
    for (const m of map.live || []) {
      if (!m.name || m.icon === FLAG_ICON || typeof m.x !== "number") continue;
      const sub = [T(m.msq ? "up.msq" : m.q || m.obj ? "up.quest" : "near.marker")];
      if (m.offer) sub.push(T("near.offer"));
      if (m.lv) sub.push(T("ui.lv", { n: m.lv }));
      out.push({ kind: "quest", name: clean(m.name), sub: sub.join(" · "), x: m.x, y: m.y, icon: m.icon, msq: !!m.msq });
    }
    for (const f of map.fates || []) {
      if (typeof f.x !== "number") continue;
      const t = f.t > 0 ? Math.floor(f.t / 60) + ":" + String(f.t % 60).padStart(2, "0") : "";
      const sub = ["FATE", f.lv ? T("ui.lv", { n: f.lv }) : "", f.p ? f.p + "%" : "", t].filter(Boolean);
      out.push({ kind: "fate", name: clean(f.n) || "FATE", sub: sub.join(" · "), x: f.x, y: f.y, icon: f.ic });
    }
    for (const p of map.pois || []) {
      if (!p.name || typeof p.x !== "number" || p.x > 60) continue; // nameless, or not map coordinates
      const kind = AETHERYTE.indexOf(p.icon) >= 0 ? "aetheryte" : AETHERNET.indexOf(p.icon) >= 0 ? "aethernet" : "place";
      const sub = kind === "place" ? "" : T(kind === "aetheryte" ? "map.label.aetheryte" : "map.label.aethernet");
      out.push({ kind, name: clean(p.name), sub, x: p.x, y: p.y, icon: p.icon });
    }
    return out;
  }

  const inFilter = (r) => filter === "all" ||
    (filter === "quest" && r.kind === "quest") || (filter === "fate" && r.kind === "fate") ||
    (filter === "aeth" && (r.kind === "aetheryte" || r.kind === "aethernet"));

  function paint() {
    const s = window.__txState;
    if (!shown()) { lastKey = ""; return; }
    const me = s && s.player && s.player.mapCoords;
    const q = norm($("near-search").value.trim());
    const dist = (r) => (me ? Math.hypot(r.x - me.x, r.y - me.y) : 0);
    rows = collect(s).filter(inFilter).filter((r) => !q || norm(r.name + " " + r.sub).indexOf(q) >= 0)
      .sort((a, b) => dist(a) - dist(b));
    const map = window.__txMap;
    const fl = map && map.flag;
    const html = rows.length ? rows.map((r, i) => {
      const flagged = fl && Math.abs(fl.x - r.x) < 0.3 && Math.abs(fl.y - r.y) < 0.3;
      const tp = r.kind === "aetheryte" && window.Teleport && window.Teleport.find(r.name);
      const ico = r.icon && window.TxIcon
        ? `<img src="${window.TxIcon.url(r.icon)}" alt="" draggable="false" onerror="TxIcon.retry(this)||this.classList.add('gone')">` : "";
      return `<div class="nr k-${r.kind}${flagged ? " flagged" : ""}${r.msq ? " msq" : ""}">` +
        `<button type="button" class="nr-main" data-i="${i}" title="${esc(T("up.tap"))}"><span class="nr-ico">${ico}</span>` +
        `<span class="nr-txt"><span class="nr-name">${esc(r.name)}</span>${r.sub ? `<span class="nr-sub">${esc(r.sub)}</span>` : ""}</span>` +
        `<span class="nr-d">${me ? Math.round(dist(r) * 50).toLocaleString() + " y" : ""}</span></button>` +
        (tp ? `<button type="button" class="nr-tp" data-i="${i}" title="${esc(T("tp.open"))}" aria-label="${esc(T("tp.open"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 7 9l5 12 5-12z"/><path d="M7 9h10"/></svg></button>` : "") +
        `</div>`;
    }).join("") : `<div class="near-empty dim">${esc(T("near.none"))}</div>`;
    if (html === lastKey) return;
    lastKey = html;
    list.innerHTML = html;
  }

  function apply() {
    const on = shown();
    panel.classList.toggle("hidden", !on);
    $("tab-mapa").classList.toggle("near-side", on && side());
    $("map-near").classList.toggle("on", on);
    $("map-near").setAttribute("aria-pressed", on ? "true" : "false");
    if (on && window.Teleport) window.Teleport.load().then(() => { lastKey = ""; paint(); });
    lastKey = "";
    paint();
    window.dispatchEvent(new Event("resize")); // the map re-measures around the panel
  }

  $("map-near").addEventListener("click", (e) => {
    e.stopPropagation();
    localStorage.setItem(KEY, shown() ? "closed" : "open");
    apply();
  });
  $("near-close").addEventListener("click", () => { localStorage.setItem(KEY, "closed"); apply(); });
  $("near-chips").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-f]");
    if (!b) return;
    filter = b.dataset.f;
    $("near-chips").querySelectorAll("button").forEach((c) => c.classList.toggle("on", c === b));
    lastKey = "";
    paint();
  });
  $("near-search").addEventListener("input", () => { lastKey = ""; paint(); });
  list.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]");
    const r = b && rows[+b.dataset.i];
    if (!r) return;
    if (b.classList.contains("nr-tp")) {
      const a = window.Teleport.find(r.name);
      if (a) window.Teleport.go(a, (m) => { $("near-status").textContent = m; setTimeout(() => { $("near-status").textContent = ""; }, 2500); });
      return;
    }
    if (window.__txMap) window.__txMap.flagAt(r.x, r.y);
    lastKey = "";
    paint();
  });
  // side panel or sheet follows the Map tab's shape (a container query): re-check when it changes
  if (window.ResizeObserver) {
    let wasSide = null;
    new ResizeObserver(() => { const sd = side(); if (sd !== wasSide) { wasSide = sd; apply(); } }).observe($("tab-mapa"));
  }
  if (window.I18N) window.I18N.onChange(() => { lastKey = ""; paint(); });

  window.Nearby = { update: paint, refresh: apply };
})();
