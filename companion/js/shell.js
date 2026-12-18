// DS-XIV mode: the page inside DS-XIV, the game-streaming app for dual-screen handhelds and phones.
// DS-XIV opens it with ?shell=dsxiv&screen=bottom|top|panel (or answers DuoNative.shellInfo()):
//   bottom  the second screen of a dual-screen handheld (game on the other screen)
//   top     the main screen after Swap: hotbar and map side by side
//   panel   a narrow side panel on a phone streaming in landscape
// Here the page owns the one bottom bar: Hotbar, Map, Chat, Party, More, then the DS-XIV button.
// The button shows DS-XIV's ping and fps (the "dsxiv:stats" event, about once a second) and where
// you are; tapping it calls DuoNative.openStreamMenu() (DS-XIV draws Keyboard, Swap, Monitor, End).
// DuoNative.shellReady() tells DS-XIV the bar is up, so it hides its own fallback bar.
// Loaded in <head> before theme.js: html[data-shell] / [data-screen] are set before the first paint.
(function () {
  "use strict";
  let shell = "", screen = "";
  try {
    const p = new URLSearchParams(location.search);
    shell = (p.get("shell") || "").toLowerCase();
    screen = (p.get("screen") || "").toLowerCase();
  } catch (e) { /* noop */ }
  if (!shell) {
    try {
      const n = window.DuoNative;
      if (n && typeof n.shellInfo === "function") {
        const i = JSON.parse(n.shellInfo() || "{}") || {};
        shell = String(i.shell || "").toLowerCase();
        screen = String(i.screen || "").toLowerCase();
      }
    } catch (e) { /* noop */ }
  }
  if (shell !== "dsxiv") { window.TxShell = { on: false, screen: "" }; return; }
  if (["bottom", "top", "panel"].indexOf(screen) < 0) screen = "bottom";

  const root = document.documentElement;
  root.setAttribute("data-shell", "dsxiv");
  root.setAttribute("data-screen", screen);
  window.TxShell = { on: true, screen };

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const native = (name) => {
    const n = window.DuoNative;
    return n && typeof n[name] === "function" ? n : null;
  };

  // ---- the DS-XIV button, at the right end of the bar ----
  const CRYSTAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l6 7-6 12-6-12z"/><path d="M6 9.5h12M12 2.5l-2.5 7 2.5 12 2.5-12"/></svg>';
  let stats = "", warn = false, statsAt = 0;

  function paint() {
    const b = $("dsx-btn");
    if (!b) return;
    const where = ($("zone-name") && $("zone-name").textContent.trim()) || "";
    b.querySelector(".dsx-stats span").textContent = stats || "DS-XIV";
    b.querySelector(".dsx-where").textContent = where;
    b.classList.toggle("warn", warn);
    b.classList.toggle("live", !!stats);
    b.setAttribute("aria-label", T("dsx.menu") + (stats ? " · " + stats : "") + (where ? " · " + where : ""));
    b.title = T("dsx.menu");
  }

  // {ms, fps, network, good}: good false = more than 5% loss or a round trip over 80 ms
  window.addEventListener("dsxiv:stats", (e) => {
    const d = (e && e.detail) || {};
    const parts = [];
    if (Number.isFinite(+d.ms) && d.ms !== null && d.ms !== "") parts.push(Math.round(+d.ms) + " ms");
    if (Number.isFinite(+d.fps) && d.fps !== null && d.fps !== "") parts.push(Math.round(+d.fps) + " fps");
    stats = parts.join(" · ");
    warn = d.good === false;
    statsAt = Date.now();
    paint();
  });
  // no stats for a while (stream paused, an older DS-XIV): back to the plain label
  setInterval(() => {
    if (stats && Date.now() - statsAt > 5000) { stats = ""; warn = false; paint(); }
  }, 2000);

  document.addEventListener("DOMContentLoaded", () => {
    const tabs = $("tabs");
    if (!tabs) return;
    const b = document.createElement("button");
    b.type = "button";
    b.id = "dsx-btn";
    b.innerHTML = `<span class="dsx-ico">${CRYSTAL}<i class="dsx-dot dsx-corner"></i></span>` +
      `<span class="dsx-txt"><b class="dsx-stats"><i class="dsx-dot"></i><span></span></b><span class="dsx-where"></span></span>`;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const n = native("openStreamMenu");
      if (n) n.openStreamMenu();
    });
    tabs.appendChild(b);

    // the location line follows the zone name (ui.js keeps it, "disconnected" included)
    const zone = $("zone-name");
    if (zone && window.MutationObserver) new MutationObserver(paint).observe(zone, { childList: true, characterData: true, subtree: true });
    if (window.I18N) window.I18N.onChange(paint);
    paint();

    // main screen after Swap: the hotbar and the map are both on screen, so Map lights up with
    // Hotbar and a tap on it just shows them
    if (screen === "top") {
      tabs.addEventListener("click", (e) => {
        const m = e.target.closest('button[data-tab="mapa"]');
        if (!m) return;
        e.stopPropagation();
        const h = tabs.querySelector('button[data-tab="hotbar"]');
        if (h) h.click();
      }, true);
    }

    // the bar is drawn: DS-XIV can hide its own
    requestAnimationFrame(() => { const n = native("shellReady"); if (n) n.shellReady(); });
  });
})();
