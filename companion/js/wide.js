// Big-screen layout (a PC monitor, a tablet in landscape): the hotbar, map and chat are shown
// side by side as panels instead of one tab at a time; Settings opens over them from the header.
// The layout itself is CSS (html.wide); this file switches it on and off with the window size.
(function () {
  "use strict";
  const mq = window.matchMedia("(min-width: 1100px) and (min-height: 640px)");
  const $ = (id) => document.getElementById(id);
  const tabBtn = (id) => document.querySelector('#tabs button[data-tab="' + id + '"]');

  // the HP / MP / target bars sit in the header row on a big screen, under it otherwise
  const statusBar = $("status-bar"), statusHome = statusBar.parentNode, statusNext = statusBar.nextSibling;
  function placeStatus(wide) {
    if (wide) $("topbar").insertBefore(statusBar, $("et-clock"));
    else if (statusBar.parentNode !== statusHome) statusHome.insertBefore(statusBar, statusNext);
  }

  // layout options from Settings: what sits under the hotbar, and which side the map is on
  const LEFT_KEY = "dash.left", SIDE_KEY = "dash.mapSide";
  const LEFTS = ["chat", "party", "both"], SIDES = ["right", "left"];
  function applyOptions() {
    const left = localStorage.getItem(LEFT_KEY), side = localStorage.getItem(SIDE_KEY);
    document.documentElement.dataset.dashLeft = LEFTS.indexOf(left) >= 0 ? left : "chat";
    document.documentElement.dataset.dashMap = SIDES.indexOf(side) >= 0 ? side : "right";
  }
  applyOptions();
  window.TxDash = {
    lefts: LEFTS, sides: SIDES,
    getLeft: () => document.documentElement.dataset.dashLeft,
    getSide: () => document.documentElement.dataset.dashMap,
    set(left, side) {
      if (left) localStorage.setItem(LEFT_KEY, left);
      if (side) localStorage.setItem(SIDE_KEY, side);
      applyOptions();
      window.dispatchEvent(new Event("resize"));
      requestAnimationFrame(placeHandles);
    },
  };

  if (window.TxRenderSettings) window.TxRenderSettings();

  function apply() {
    const wide = mq.matches;
    document.documentElement.classList.toggle("wide", wide);
    placeStatus(wide);
    // the phone's "hotbar + map side by side" mode isn't needed here: undo it (not saved), and
    // bring it back when the window gets small again
    if (window.__txSplit) {
      if (wide) window.__txSplit.view(false);
      else window.__txSplit.view(localStorage.getItem("split.v1") === "1");
    }
    // in the big layout the Settings tab is an overlay: don't start with it open
    if (wide && ["cur", "check", "emote"].some((id) => $("tab-" + id).classList.contains("active"))) tabBtn("hotbar").click();
    if (wide && $("tab-settings").classList.contains("active") && !(window.TxAuth && window.TxAuth.unauthorized)) {
      tabBtn("hotbar").click();
    }
    // panels changed size: let the hotbar and map re-measure
    window.dispatchEvent(new Event("resize"));
    if (typeof placeHandles === "function") requestAnimationFrame(placeHandles);
  }

  // Settings and Currencies open as cards over the dashboard, from the header buttons
  const OVERLAYS = ["settings", "cur", "check", "emote"];
  const isWide = () => document.documentElement.classList.contains("wide");
  for (const id of OVERLAYS) {
    $("wide-" + id).onclick = () => {
      const open = $("tab-" + id).classList.contains("active");
      tabBtn(open ? "hotbar" : id).click();
    };
    // click outside the card closes it
    $("tab-" + id).addEventListener("click", (e) => {
      if (isWide() && e.target.id === "tab-" + id) tabBtn("hotbar").click();
    });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isWide() && OVERLAYS.some((id) => $("tab-" + id).classList.contains("active"))) tabBtn("hotbar").click();
  });
  $("cur-close").onclick = () => tabBtn("hotbar").click();
  $("check-close").onclick = () => tabBtn("hotbar").click();
  $("emote-close").onclick = () => tabBtn("hotbar").click();

  // ---- resizable panels: drag the gap between the left side and the map (map width) and the
  // gap between the hotbar and the chat (their heights). Saved; double-click a handle resets it.
  const panels = $("panels"), root = document.documentElement;
  const MAP_KEY = "dash.mapW", TOP_KEY = "dash.top";
  const colH = document.createElement("div"), rowH = document.createElement("div");
  colH.className = "dash-split col"; rowH.className = "dash-split row";
  colH.title = rowH.title = "Drag to resize · double-click to reset";
  panels.appendChild(colH); panels.appendChild(rowH);

  function setMapW(px) {
    // never squeeze the hotbar / chat side below ~560 px, whatever the window size
    if (px) panels.style.setProperty("--dash-map-w", "min(" + Math.round(px) + "px, calc(100vw - 600px))");
    else panels.style.removeProperty("--dash-map-w");
  }
  function setTop(f) {
    if (f) { panels.style.setProperty("--dash-top", f + "fr"); panels.style.setProperty("--dash-bottom", (1 - f) + "fr"); }
    else { panels.style.removeProperty("--dash-top"); panels.style.removeProperty("--dash-bottom"); }
  }
  setMapW(+localStorage.getItem(MAP_KEY) || 0);
  setTop(+localStorage.getItem(TOP_KEY) || 0);

  // put the handles in the gaps, wherever the panels are now
  function placeHandles() {
    if (!root.classList.contains("wide")) return;
    const p = panels.getBoundingClientRect();
    const hb = $("tab-hotbar").getBoundingClientRect(), ch = bottomRect(), mp = $("tab-mapa").getBoundingClientRect();
    if (!hb.width || !mp.width || !ch) return;
    const mapLeft = mp.left < hb.left;
    const gapL = mapLeft ? mp.right : hb.right, gapR = mapLeft ? hb.left : mp.left;
    Object.assign(colH.style, { left: (gapL - p.left) + "px", top: (hb.top - p.top) + "px",
      width: Math.max(8, gapR - gapL) + "px", height: (ch.bottom - hb.top) + "px" });
    Object.assign(rowH.style, { left: (hb.left - p.left) + "px", top: (hb.bottom - p.top) + "px",
      width: hb.width + "px", height: Math.max(8, ch.top - hb.bottom) + "px" });
  }
  // the panel(s) under the hotbar: chat, party, or both side by side
  function bottomRect() {
    const rs = ["tab-chat", "tab-party"].map((id) => $(id).getBoundingClientRect()).filter((r) => r.width > 0);
    if (!rs.length) return null;
    return { top: Math.min.apply(null, rs.map((r) => r.top)), bottom: Math.max.apply(null, rs.map((r) => r.bottom)) };
  }

  if (window.ResizeObserver) {
    const ro = new ResizeObserver(placeHandles);
    ro.observe(panels); ro.observe($("tab-hotbar")); ro.observe($("tab-mapa"));
  }
  window.addEventListener("resize", placeHandles);

  let fitQueued = false;
  const refit = () => {
    // the hotbar and map re-measure on resize; once per frame while dragging
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; window.dispatchEvent(new Event("resize")); });
  };
  function drag(handle, kind, onMove, onDone) {
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      handle.classList.add("dragging");
      root.classList.add("dash-dragging", kind);
      const move = (ev) => { onMove(ev); refit(); };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
        handle.classList.remove("dragging");
        root.classList.remove("dash-dragging", kind);
        onDone();
        refit();
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
  }
  let mapW = 0, topF = 0;
  drag(colH, "col", (e) => {
    const p = panels.getBoundingClientRect();
    const padR = parseFloat(getComputedStyle(panels).paddingRight) || 0;
    const gap = parseFloat(getComputedStyle(panels).columnGap) || 16;
    const padL = parseFloat(getComputedStyle(panels).paddingLeft) || 0;
    const mapLeft = root.dataset.dashMap === "left";
    const want = mapLeft ? e.clientX - p.left - padL - gap / 2 : p.right - padR - e.clientX - gap / 2;
    mapW = Math.max(300, Math.min(want, p.width - 600));
    setMapW(mapW);
  }, () => { if (mapW) localStorage.setItem(MAP_KEY, String(Math.round(mapW))); });
  drag(rowH, "row", (e) => {
    const hb = $("tab-hotbar").getBoundingClientRect(), ch = bottomRect();
    if (!ch) return;
    const gap = ch.top - hb.bottom, total = ch.bottom - hb.top - gap;
    topF = Math.max(0.2, Math.min(0.85, (e.clientY - gap / 2 - hb.top) / total));
    topF = Math.round(topF * 1000) / 1000;
    setTop(topF);
  }, () => { if (topF) localStorage.setItem(TOP_KEY, String(topF)); });
  colH.addEventListener("dblclick", () => { localStorage.removeItem(MAP_KEY); setMapW(0); refit(); });
  rowH.addEventListener("dblclick", () => { localStorage.removeItem(TOP_KEY); setTop(0); refit(); });

  if (mq.addEventListener) mq.addEventListener("change", apply); else mq.addListener(apply);
  apply();
})();
