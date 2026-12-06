// Up next: where your quest goes next on this map, as a card under your bars (phones and handhelds)
// and as a widget on a computer. It's the objective of a quest you have (main scenario first, then
// the nearest), else the next main scenario quest on offer here. A tap puts the map flag on it.
// The data is the map's live markers: the plugin adds the quest's id, name, level and "msq" from
// the game's data files.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const OFF_KEY = "upnext";
  const clean = (s) => String(s || "").replace(/[\uE000-\uF8FF]/g, "").trim(); // the game's icon glyphs

  let pick = null; // the marker the cards show
  let others = []; // the rest, listed in the widget
  let lastKey = "";

  const me = (s) => s && s.player && s.player.mapCoords;
  const yalms = (a, b) => Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 50);

  // the quest markers on this map, best first
  function candidates(s) {
    const live = (s && Array.isArray(s.live) ? s.live : []).filter((m) => typeof m.x === "number");
    const me = s && s.player && s.player.mapCoords;
    const d = (m) => (me ? Math.hypot(m.x - me.x, m.y - me.y) : 0);
    const by = (a, b) => (b.msq ? 1 : 0) - (a.msq ? 1 : 0) || d(a) - d(b);
    const mine = live.filter((m) => m.obj && m.q).sort(by);
    const offers = live.filter((m) => m.offer && m.msq).sort(by);
    const other = live.filter((m) => m.obj && !m.q).sort(by); // duty objectives and older plugins
    return mine.concat(offers, other);
  }

  function kicker(m) {
    if (m.offer) return T("up.offerMsq");
    if (!m.q) return T("up.objective");
    return T(m.msq ? "up.msq" : "up.quest");
  }

  function body(m, s) {
    const me = s.player && s.player.mapCoords;
    const map = window.__txMap;
    const flagged = map && map.flag && Math.abs(map.flag.x - m.x) < 0.3 && Math.abs(map.flag.y - m.y) < 0.3;
    const sub = [];
    if (me) sub.push(T("up.yalms", { n: yalms(m, me).toLocaleString() }));
    if (m.lv) sub.push(T("ui.lv", { n: m.lv }));
    sub.push(T(flagged ? "up.flagged" : "up.tap"));
    // arrow toward it: map y grows southward, so north is -y
    const deg = me ? Math.round(Math.atan2(m.x - me.x, -(m.y - me.y)) * 180 / Math.PI) : null;
    const icon = m.icon && window.TxIcon
      ? `<img src="${window.TxIcon.url(m.icon)}" alt="" draggable="false" onerror="TxIcon.retry(this)||this.classList.add('gone')"><b>!</b>`
      : "<b>!</b>";
    return `<span class="un-ico${m.msq ? " msq" : ""}">${icon}</span>` +
      `<span class="un-txt"><span class="un-kick">${esc(kicker(m))}</span>` +
      `<span class="un-name">${esc(clean(m.name) || T("up.unnamed"))}</span>` +
      `<span class="un-sub">${esc(sub.join(" · "))}</span></span>` +
      (deg == null ? "" : `<svg class="un-dir" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${deg}deg)"><path d="M12 19V5M6.5 10.5 12 5l5.5 5.5"/></svg>`);
  }

  function update(s) {
    const off = localStorage.getItem(OFF_KEY) === "off";
    const list = s && s.loggedIn !== false && !off ? candidates(s) : [];
    pick = list[0] || null;
    const html = pick ? body(pick, s) : "";
    const key = html + "|" + list.slice(1, 6).map((m) => m.name + m.x + m.y).join();
    if (key === lastKey) return;
    lastKey = key;
    document.querySelectorAll(".upnext").forEach((el) => {
      el.classList.toggle("hidden", !pick);
      el.innerHTML = html;
      el.setAttribute("aria-label", pick ? kicker(pick) + ": " + (clean(pick.name) || T("up.unnamed")) : "");
    });
    $("upnext-none").classList.toggle("hidden", !!pick);
    // the widget also lists the other quest steps on this map
    others = list.slice(1, 6);
    $("upnext-more").innerHTML = others.map((m, i) =>
      `<button type="button" class="un-row" data-i="${i}"><span class="un-row-n">${esc(clean(m.name) || T("up.unnamed"))}</span>` +
      `<span class="un-row-d">${me(s) ? esc(T("up.yalms", { n: yalms(m, me(s)).toLocaleString() })) : ""}</span></button>`).join("");
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".upnext, .un-row");
    const m = b && (b.classList.contains("un-row") ? others[+b.dataset.i] : pick);
    if (!m || !window.__txMap) return;
    window.__txMap.flagAt(m.x, m.y);
    lastKey = ""; // repaint: "flag set"
    update(window.__txState);
  });

  window.Quest = { update, refresh() { lastKey = ""; update(window.__txState); } };
})();
