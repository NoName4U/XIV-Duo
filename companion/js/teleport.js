// Teleport list, opened from the map's button: your unlocked aetherytes, favourites first, then
// by region. A tap teleports there (the same as picking it in the game's Teleport window).
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  const DEMO = [
    ["Limsa Lominsa Lower Decks", "Limsa Lominsa Lower Decks", "La Noscea", 0, true],
    ["Summerford Farms", "Middle La Noscea", "La Noscea", 213, false],
    ["Aleport", "Western La Noscea", "La Noscea", 302, false],
    ["New Gridania", "New Gridania", "The Black Shroud", 422, true],
    ["Bentbranch Meadows", "Central Shroud", "The Black Shroud", 404, false],
    ["Ul'dah - Steps of Nald", "Ul'dah - Steps of Nald", "Thanalan", 512, false],
    ["Horizon", "Western Thanalan", "Thanalan", 497, false],
    ["Tuliyollal", "Tuliyollal", "Yok Tural", 999, true],
    ["Wachunpelo", "Urqopacha", "Yok Tural", 1012, false],
    ["Solution Nine", "Solution Nine", "Xak Tural", 1102, false],
  ].map((a, i) => ({ id: 8 + i, sub: 0, n: a[0], zone: a[1], region: a[2], cost: a[3], fav: a[4] }));

  let list = [];
  let busy = false;

  // the plugin reads the list on the game thread when asked: ask, then ask again for the fresh one
  let loading = null;
  function fetchList() {
    if (window.__txDemo) { list = DEMO; return Promise.resolve(list); }
    if (loading) return loading;
    const load = () => window.apiFetch("/api/teleports").then((r) => (r.ok ? r.json() : null));
    loading = load().then((d) => {
      if (Array.isArray(d) && d.length) list = d;
      return new Promise((res) => setTimeout(res, 400)).then(load);
    }).then((d) => {
      if (Array.isArray(d)) list = d;
      return list;
    }).finally(() => { loading = null; });
    return loading;
  }

  function open() {
    $("tp-sheet").classList.remove("hidden");
    $("tp-search").value = "";
    status("");
    if (!list.length && !window.__txDemo) $("tp-list").innerHTML = `<div class="tp-empty dim">${esc(T("tp.loading"))}</div>`;
    else paint();
    fetchList().then(paint, () => { if (!list.length) $("tp-list").innerHTML = `<div class="tp-empty dim">${esc(T("tp.unavailable"))}</div>`; });
  }
  function close() { $("tp-sheet").classList.add("hidden"); }
  function status(msg) { $("tp-status").textContent = msg || ""; }

  function row(a, i) {
    const sub = a.zone && a.zone !== a.n ? `<span class="tp-zone dim">${esc(a.zone)}</span>` : "";
    const cost = a.cost ? `<span class="tp-cost">${a.cost.toLocaleString()}<em>${esc(T("tp.gil"))}</em></span>` : `<span class="tp-cost free">${esc(T("tp.free"))}</span>`;
    return `<button type="button" class="tp-row" data-i="${i}"><span class="tp-main"><span class="tp-name">${a.fav ? '<i class="tp-fav">★</i>' : ""}${esc(a.n)}</span>${sub}</span>${cost}</button>`;
  }

  function paint() {
    const q = norm($("tp-search").value.trim());
    const shown = list.map((a, i) => [a, i]).filter(([a]) => !q || norm(a.n + " " + a.zone + " " + a.region).indexOf(q) >= 0);
    if (!shown.length) {
      $("tp-list").innerHTML = `<div class="tp-empty dim">${esc(T(list.length ? "tp.none" : "tp.unavailable"))}</div>`;
      return;
    }
    const groups = [];
    const favs = shown.filter(([a]) => a.fav);
    if (favs.length && !q) groups.push([T("tp.favourites"), favs]);
    const byRegion = new Map();
    for (const e of shown) {
      if (favs.length && !q && e[0].fav) continue;
      const r = e[0].region || T("tp.other");
      if (!byRegion.has(r)) byRegion.set(r, []);
      byRegion.get(r).push(e);
    }
    for (const [r, items] of byRegion) groups.push([r, items]);
    $("tp-list").innerHTML = groups.map(([title, items]) =>
      `<div class="tp-group"><h4>${esc(title)}</h4>${items.map(([a, i]) => row(a, i)).join("")}</div>`).join("");
  }

  // teleport to a; say(msg) shows how it went (the sheet's status line, or the Nearby list's)
  function go(a, say) {
    say = say || ((m, ok) => { status(m); if (ok) setTimeout(close, 700); });
    if (busy) return;
    if (window.haptic) window.haptic(10);
    if (window.__txDemo) { say(T("tp.sentDemo", { n: a.n }), true); return; }
    busy = true;
    window.apiFetch("/api/command", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "teleport", id: a.id, sub: a.sub | 0 }) })
      .then((r) => r.json())
      .then((d) => { if (d.ok) say(T("tp.sent", { n: a.n }), true); else say(T("ui.chat.error", { msg: d.error || "?" })); })
      .catch(() => say(T("ui.chat.noBridge")))
      .then(() => { busy = false; });
  }

  $("map-tp").addEventListener("click", (e) => { e.stopPropagation(); open(); });
  $("tp-close").onclick = close;
  $("tp-sheet").addEventListener("click", (e) => { if (e.target.id === "tp-sheet") close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("tp-sheet").classList.contains("hidden")) close(); });
  $("tp-search").addEventListener("input", paint);
  $("tp-list").addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".tp-row");
    if (b) go(list[+b.dataset.i]);
  });

  // for the map's Nearby list: the aetheryte with this name, if you have it unlocked
  window.Teleport = {
    load: () => fetchList().catch(() => list),
    find(name) {
      const n = norm(name);
      if (!n) return null;
      return list.find((a) => norm(a.n) === n) || null;
    },
    go,
  };
})();
