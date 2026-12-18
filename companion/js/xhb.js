// Game hotbar: mirrors the game's controller (cross) hotbars.
// 32 slots like the controller layout: the active cross hotbar set (LT and RT sides) plus the two
// WXHB bars (double-tap LT / RT). Set tabs 1-8 show the other sets; by default the view follows
// the set that's active in game. Layout comes from GET /api/hotbars (refetched when the
// snapshot's xhb.rev changes); cooldowns, charges and usability come with every snapshot.
// A tap presses that slot in game (POST /api/command {type:"slot"}), exactly like the controller.
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const MODE_KEY = "hbmode.v1";   // "game" | "custom"
  const WX_KEY = "xhb.wx.v3";     // "on" (default: all 32 slots, like the game) | "off"
  const FIRST = 10, COUNT = 8;
  // Order of the 4 slots in each diamond, as the game stores them: left, up, down, right.
  // Game slot order inside a diamond: left, up, right, down. [x, y] in cells. Like the game, the
  // diamond is compact: up/down overlap the left/right row by half a slot, so it is 3 cells wide
  // and DIAMOND_H cells tall instead of a 3x3 grid. That leaves room for bigger slots.
  const DIAMOND_V = 0.55;
  const DIAMOND_H = 1 + 2 * DIAMOND_V;
  const DIAMOND_POS = [[0, DIAMOND_V], [1, 0], [2, DIAMOND_V], [1, 2 * DIAMOND_V]];

  const tab = $("tab-hotbar");
  const wrap = $("xhb-wrap");
  let layout = null;        // { rev, bars: { "10": [16 slots], ... } }
  let fetching = false;
  let viewBar = null;       // null = follow the game's active set
  let lastKey = "";         // what the DOM currently shows (rebuild when it changes)
  let slotEls = [];         // [{ el, bar, slot }]
  let ttTimer = null, ttShown = false, suppressUntil = 0;

  // DS-XIV's phone side panel (shell.js) is too narrow for both triggers: one half at a time,
  // picked with LT / RT in the header. While a trigger is held in game, its half shows.
  const onePanel = () => !!(window.TxShell && window.TxShell.screen === "panel");
  const SIDE_KEY = "xhb.side";
  let side = localStorage.getItem(SIDE_KEY) === "rt" ? "rt" : "lt";

  function mode() { return localStorage.getItem(MODE_KEY) === "custom" ? "custom" : "game"; }
  const gaugeOn = () => !window.JobGauge || window.JobGauge.enabled;
  function wxSetting() { return localStorage.getItem(WX_KEY) === "off" ? "off" : "on"; }
  // The WXHB row (LT×2 / RT×2) is shown by default, so the app has all 32 slots like the game.
  function showWx() { return wxSetting() === "on"; }

  function applyMode() {
    const m = mode();
    tab.classList.toggle("mode-game", m === "game");
    tab.classList.toggle("mode-custom", m === "custom");
  }
  function setMode(m) { localStorage.setItem(MODE_KEY, m); applyMode(); lastKey = ""; tick(); }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  function iconUrl(icon) {
    icon = icon | 0;
    if (icon >= 1000000) icon -= 1000000; // HQ item icons: use the normal one
    return window.TxIcon.url(icon); // HD from the plugin, XIVAPI fallback
  }

  function stateFresh() { return !!window.__txStateAt && (Date.now() - window.__txStateAt) < 2500; }
  function xhbState() { const st = window.__txState; return st && st.xhb ? st.xhb : null; }

  // ---- layout data ----
  function ensureLayout(x) {
    if (window.__txDemo) {
      if (!layout && window.demoHotbars) layout = window.demoHotbars();
      return;
    }
    const off = window.TxOffline;
    if (!layout && window.__txStale && off && off.hotbars) layout = off.hotbars; // offline: the saved one
    if (!x || fetching || window.__txStale) return;
    if (layout && layout.rev === x.rev) return;
    fetching = true;
    window.apiFetch("/api/hotbars").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d && d.bars) { layout = d; lastKey = ""; if (window.TxOffline) window.TxOffline.hotbars = d; }
    }).catch(() => { /* retry on the next tick */ }).finally(() => { fetching = false; });
  }

  function barSlots(bar) { return layout && layout.bars ? layout.bars[String(bar)] || null : null; }

  // ---- what to show: 4 halves of 8 slots ----
  // Each half = { key, label, bar, offset (0 = left half of the bar, 8 = right half) }
  function halves(x) {
    const active = x && x.active ? x.active : FIRST;
    const main = viewBar != null ? viewBar : active;
    const list = [];
    const wx = x && Array.isArray(x.wx) ? x.wx : [null, null];
    if (showWx() && (wx[0] || wx[1])) {
      [["wxl", "LT×2", wx[0]], ["wxr", "RT×2", wx[1]]].forEach(([key, label, m]) => {
        list.push(m ? { key, label, bar: m[0], offset: m[1] ? 0 : 8, top: true } : { key, label, bar: null, offset: 0, top: true });
      });
    }
    list.push({ key: "lt", label: "LT", bar: main, offset: 0 });
    list.push({ key: "rt", label: "RT", bar: main, offset: 8 });
    // Expanded Hold Controls (hold LT then RT, or RT then LT): while held in game, that set's half
    // takes the place of the trigger held first, like the game's own bar swaps
    const ex = x && Array.isArray(x.ex) ? x.ex : null;
    if (ex && viewBar == null) {
      const rl = ex[2] === "RL";
      list[list.length - (rl ? 1 : 2)] = { key: "ex", label: rl ? "RT→LT" : "LT→RT", bar: ex[0], offset: ex[1] ? 0 : 8 };
    }
    if (onePanel()) {
      const held = x && x.held ? x.held : "";
      const s = held === "L" || held === "WL" ? "lt" : held === "R" || held === "WR" ? "rt" : side;
      const pair = list.filter((l) => !l.top); // [LT side, RT side], an Expanded Hold half in its place
      return { list: [pair[s === "rt" ? 1 : 0]], main, active, side: s };
    }
    return { list, main, active };
  }

  // ---- DOM ----
  function build(h) {
    const chips = [];
    for (let i = 0; i < COUNT; i++) {
      const bar = FIRST + i;
      const cls = ["xhb-set"];
      if (bar === h.main) cls.push("viewing");
      if (bar === h.active) cls.push("live");
      chips.push(`<button type="button" class="${cls.join(" ")}" data-bar="${bar}" aria-label="${esc(T("xhb.set", { n: i + 1 }))}">${i + 1}</button>`);
    }
    const following = viewBar == null;
    const wxv = wxSetting();
    wrap.innerHTML = `
      <div id="xhb-head">
        ${h.side ? `<div id="xhb-side" class="xhb-seg" role="group">${["lt", "rt"].map((v) =>
          `<button type="button" class="xhb-sideopt${v === h.side ? " on" : ""}" data-v="${v}" aria-pressed="${v === h.side}">${v.toUpperCase()}</button>`).join("")}</div>` : ""}
        <div id="xhb-sets">${chips.join("")}</div>
        <button type="button" id="xhb-follow" class="xhb-pill${following ? " hidden" : ""}" aria-label="${esc(T("xhb.follow"))}">↩ ${esc(T("xhb.live"))}</button>
        <button type="button" id="xhb-menu-btn" class="xhb-pill" aria-label="${esc(T("xhb.menu"))}">⋯</button>
      </div>
      <div id="job-gauge" class="hidden"></div>
      <div id="xhb-body"></div>
      <div id="xhb-menu" class="hidden">
        <div class="xhb-menu-row"><span>${esc(T("xhb.wxhb"))}</span>
          <div class="xhb-seg">${["on", "off"].map((v) =>
            `<button type="button" class="xhb-wxopt${v === wxv ? " on" : ""}" data-v="${v}">${esc(T("xhb.wx." + v))}</button>`).join("")}</div>
        </div>
        <div class="xhb-menu-row"><span>${esc(T("xhb.gauge"))}</span>
          <div class="xhb-seg">${["on", "off"].map((v) =>
            `<button type="button" class="xhb-gaugeopt${(v === "on") === gaugeOn() ? " on" : ""}" data-v="${v}">${esc(T("xhb.wx." + v))}</button>`).join("")}</div>
        </div>
        <button type="button" id="xhb-custom" class="xhb-menu-item">${esc(T("xhb.custom"))}</button>
        <button type="button" id="xhb-split" class="xhb-menu-item">◫ ${esc(T("xhb.split"))}</button>
      </div>
      <div id="xhb-tip" class="hidden"></div>
      <div id="xhb-msg" class="hidden"></div>`;
    if (bodyRO) bodyRO.observe($("xhb-body"));

    wrap.querySelectorAll(".xhb-set").forEach((b) => {
      b.onclick = () => {
        const bar = parseInt(b.dataset.bar, 10);
        const x = xhbState();
        viewBar = (x && x.active === bar) ? null : bar; // tapping the live set = follow the game again
        lastKey = ""; tick();
      };
    });
    wrap.querySelectorAll(".xhb-sideopt").forEach((b) => {
      b.onclick = () => { side = b.dataset.v; localStorage.setItem(SIDE_KEY, side); lastKey = ""; tick(); };
    });
    $("xhb-follow").onclick = () => { viewBar = null; lastKey = ""; tick(); };
    $("xhb-menu-btn").onclick = (e) => { e.stopPropagation(); $("xhb-menu").classList.toggle("hidden"); };
    wrap.querySelectorAll(".xhb-wxopt").forEach((b) => {
      b.onclick = () => { localStorage.setItem(WX_KEY, b.dataset.v); lastKey = ""; tick(); };
    });
    wrap.querySelectorAll(".xhb-gaugeopt").forEach((b) => {
      b.onclick = () => { if (window.JobGauge) window.JobGauge.set(b.dataset.v === "on"); lastKey = ""; tick(); };
    });
    // draw the gauge now, so the hotbar below is sized with it in place
    if (window.JobGauge) window.JobGauge.paint();
    $("xhb-custom").onclick = () => setMode("custom");
    $("xhb-split").onclick = () => { if (window.__txSplit && window.__txSplit.toggle) window.__txSplit.toggle(); lastKey = ""; setTimeout(tick, 50); };

    const body = $("xhb-body");
    slotEls = [];
    if (!layout) {
      body.innerHTML = `<div class="xhb-empty">${esc(T(window.__txState && window.__txState.loggedIn ? "xhb.loading" : "xhb.offline"))}</div>`;
      return;
    }
    h.list.forEach((half) => {
      const hd = document.createElement("div");
      hd.className = "xhb-half" + (half.top ? " top" : "") + " k-" + half.key;
      hd.dataset.key = half.key;
      hd.innerHTML = `<div class="xhb-label">${esc(half.label)}</div><div class="xhb-diamonds"></div>`;
      const dWrap = hd.querySelector(".xhb-diamonds");
      const slots = half.bar != null ? barSlots(half.bar) : null;
      for (let d = 0; d < 2; d++) {
        const dia = document.createElement("div");
        dia.className = "xhb-diamond";
        for (let k = 0; k < 4; k++) {
          const slotIdx = half.offset + d * 4 + k;
          const s = slots ? slots[slotIdx] : null;
          const el = document.createElement("button");
          el.type = "button";
          el.className = "xs" + (s ? "" : " empty");
          el.style.left = `calc(var(--cell) * ${DIAMOND_POS[k][0]})`;
          el.style.top = `calc(var(--cell) * ${DIAMOND_POS[k][1]})`;
          if (s) {
            const url = iconUrl(s.ic);
            el.innerHTML =
              (url ? `<img class="xs-img" src="${url}" alt="" draggable="false" onerror="TxIcon.retry(this)||this.remove()">` : "") +
              `<span class="xs-fb">${esc((s.n || "?").slice(0, 2))}</span>` +
              `<span class="xs-cd hidden"></span><span class="xs-sec"></span>` +
              (s.c ? `<span class="xs-cost ct${s.ct | 0}">${esc(s.c)}</span>` : "") +
              `<span class="xs-ch"></span>`;
            wireSlot(el, half.bar, slotIdx, s);
            slotEls.push({ el, bar: half.bar, slot: slotIdx, s });
          }
          dia.appendChild(el);
        }
        dWrap.appendChild(dia);
      }
      body.appendChild(hd);
    });
    sizeBody(h.list.length);
  }

  // Pick the arrangement with the biggest slots: halves in 2 columns (landscape) or 1 (portrait).
  let sizedN = 0, sizedW = 0, sizedH = 0;
  // Re-fit whenever the space for the slots changes, whatever the cause: the gauge above
  // gaining or losing a row, fonts or the Android text size, the tab becoming visible.
  const bodyRO = window.ResizeObserver ? new ResizeObserver(() => {
    const body = $("xhb-body");
    if (body && sizedN && (body.clientWidth !== sizedW || body.clientHeight !== sizedH)) sizeBody(sizedN);
  }) : null;
  function sizeBody(n) {
    const body = $("xhb-body");
    if (!body) return;
    const W = body.clientWidth, H = body.clientHeight;
    sizedN = n;
    if (!W || !H) { sizedW = sizedH = 0; return; } // hidden (another tab): fit when it shows again
    sizedW = W; sizedH = H;
    // Each half is two diamonds side by side: 6.3 cells wide (0.3 = gap between the diamonds)
    // and DIAMOND_H cells tall. Try 1 and 2 columns of halves; keep the bigger slots.
    const colGap = 14, rowGap = 4, label = 0; // the label sits in the diamond's empty top-left corner
    let best = null;
    [2, 1].forEach((cols) => {
      if (n === 1 && cols === 2) return;
      const rows = Math.ceil(n / cols);
      const cw = (W - colGap * (cols - 1)) / (cols * 6.3);
      const ch = (H - rowGap * (rows - 1) - rows * label) / (rows * DIAMOND_H);
      const cell = Math.floor(Math.min(cw, ch));
      if (!best || cell > best.cell) best = { cols, cell };
    });
    body.style.gridTemplateColumns = `repeat(${best.cols}, auto)`;
    body.style.columnGap = colGap + "px";
    body.style.rowGap = rowGap + "px";
    // Never spill out of the screen: shrink until it fits (rounding, labels, fonts).
    let cell = Math.max(20, Math.min(best.cell, 120));
    body.style.setProperty("--cell", cell + "px");
    while (cell > 20 && (body.scrollHeight > body.clientHeight + 1 || body.scrollWidth > body.clientWidth + 1)) {
      cell -= 2;
      body.style.setProperty("--cell", cell + "px");
    }
  }

  // ---- taps and long-press ----
  function wireSlot(el, bar, slot, s) {
    let timer = null, startX = 0, startY = 0, moved = false;
    const down = (x, y) => {
      startX = x; startY = y; moved = false;
      clearTimeout(timer);
      timer = setTimeout(() => { timer = null; showTip(el, s); }, 450);
    };
    const move = (x, y) => { if (Math.abs(x - startX) > 16 || Math.abs(y - startY) > 16) { moved = true; clearTimeout(timer); timer = null; } };
    const up = () => {
      if (timer) { clearTimeout(timer); timer = null; if (!moved && Date.now() > suppressUntil) press(el, bar, slot, s); }
    };
    el.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") down(e.clientX, e.clientY); });
    el.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") move(e.clientX, e.clientY); });
    el.addEventListener("pointerup", (e) => { if (e.pointerType !== "touch") up(); });
    el.addEventListener("touchstart", (e) => { const t = e.touches[0]; down(t.clientX, t.clientY); }, { passive: true });
    el.addEventListener("touchmove", (e) => { const t = e.touches[0]; move(t.clientX, t.clientY); }, { passive: true });
    el.addEventListener("touchend", (e) => { e.preventDefault(); up(); });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  function showTip(el, s) {
    const tip = $("xhb-tip");
    if (!tip) return;
    tip.textContent = s.n || "?";
    tip.classList.remove("hidden");
    ttShown = true;
    if (window.haptic) window.haptic(10);
  }
  document.addEventListener("pointerdown", (e) => {
    const menu = $("xhb-menu");
    if (menu && !menu.classList.contains("hidden") && !menu.contains(e.target) && e.target.id !== "xhb-menu-btn") menu.classList.add("hidden");
    if (!ttShown) return;
    ttShown = false;
    const tip = $("xhb-tip");
    if (tip) tip.classList.add("hidden");
    suppressUntil = Date.now() + 500; // the tap that closes the tooltip doesn't press anything
  }, true);

  function flash(el, ok) {
    el.classList.add(ok ? "ok" : "fail");
    setTimeout(() => el.classList.remove("ok", "fail"), 350);
  }

  function msg(text) {
    const m = $("xhb-msg");
    if (!m) return;
    m.textContent = text;
    m.classList.remove("hidden");
    clearTimeout(msg.t);
    msg.t = setTimeout(() => m.classList.add("hidden"), 2200);
  }

  function press(el, bar, slot, s) {
    if (window.haptic) window.haptic(10);
    if (window.__txDemo) { flash(el, true); msg(T("xhb.demoPress", { name: s.n || "?" })); return; }
    window.apiFetch("/api/command", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "slot", bar: bar, slot: slot }),
    }).then((r) => r.json()).then((d) => {
      flash(el, !!d.ok);
      if (!d.ok) msg(T("hb.status.error", { msg: d.error || "?" }));
    }).catch(() => { flash(el, false); msg(T("hb.status.noBridge")); });
  }

  // ---- live state: cooldowns, charges, usable ----
  function updateLive(x) {
    const cd = stateFresh() && x && x.cd ? x.cd : {};
    slotEls.forEach((o) => {
      const v = cd[o.bar + ":" + o.slot];
      const pct = v ? v[0] : 0, secs = v ? v[1] : 0, charges = v ? v[2] : 0, usable = v ? v[3] !== 0 : true;
      const cdEl = o.el.querySelector(".xs-cd"), secEl = o.el.querySelector(".xs-sec"), chEl = o.el.querySelector(".xs-ch");
      if (pct > 0) {
        cdEl.classList.remove("hidden");
        cdEl.style.setProperty("--p", pct + "%");
      } else cdEl.classList.add("hidden");
      const st = secs > 0 ? String(secs) : "";
      if (secEl.textContent !== st) secEl.textContent = st;
      const ct = o.s.mc > 1 ? String(v ? charges : o.s.mc) : "";
      if (chEl.textContent !== ct) chEl.textContent = ct;
      o.el.classList.toggle("unusable", !usable);
    });
    const held = x && x.held ? x.held : "";
    wrap.querySelectorAll(".xhb-half").forEach((h) => {
      const k = h.dataset.key;
      h.classList.toggle("held", k === "ex" || (held === "L" && k === "lt") || (held === "R" && k === "rt") ||
        (held === "WL" && k === "wxl") || (held === "WR" && k === "wxr"));
    });
  }

  let building = false, rebuild = false;
  function tick() {
    if (mode() !== "game") return;
    if (building) { rebuild = true; return; }
    const x = window.__txDemo ? (window.__txState && window.__txState.xhb) : xhbState();
    ensureLayout(x);
    const h = halves(x);
    const key = [layout ? layout.rev : "-", h.main, h.active, h.list.map((l) => l.key + l.bar + "/" + l.offset).join(","),
      document.body.classList.contains("split") ? "s" : "", window.I18N ? window.I18N.lang : "", wxSetting()].join("|");
    if (key !== lastKey) {
      lastKey = key;
      // build() draws the gauge, which can fire "resize" and land back here: finish this build
      // first, then rebuild once (otherwise both builds fill the same body: every half twice)
      building = true;
      try { build(h); } finally { building = false; }
      if (rebuild) { rebuild = false; lastKey = ""; setTimeout(tick, 0); }
    }
    updateLive(x);
  }

  // "Game hotbar" button shown over the custom hotbar
  const back = document.createElement("button");
  back.type = "button";
  back.id = "hb-to-game";
  back.textContent = "🎮";
  back.setAttribute("aria-label", T("xhb.backToGame"));
  back.onclick = () => setMode("game");
  tab.appendChild(back);

  window.addEventListener("resize", () => { lastKey = ""; tick(); });
  if (window.I18N) window.I18N.onChange(() => { back.setAttribute("aria-label", T("xhb.backToGame")); lastKey = ""; tick(); });

  applyMode();
  tick();
  setInterval(tick, 200);
})();
