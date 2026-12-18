// DS-XIV mode: the page inside DS-XIV, the game-streaming app for dual-screen handhelds and phones.
// DS-XIV opens it with ?shell=dsxiv&screen=bottom|top|panel (or answers DuoNative.shellInfo()):
//   bottom  the second screen of a dual-screen handheld (game on the other screen)
//   top     the main screen after Swap: hotbar and map side by side
//   panel   a narrow side panel on a phone streaming in landscape
// Here the page owns the one bottom bar: Hotbar, Map, Chat, Party, More, then the DS-XIV button.
// The button shows DS-XIV's ping and fps (the "dsxiv:stats" event, about once a second) and where
// you are; tapping it calls DuoNative.openStreamMenu() (DS-XIV draws Keyboard, Swap, Monitor, End).
// DuoNative.shellReady() tells DS-XIV the bar is up, so it hides its own fallback bar.
// Dropdowns (<select>) open as a list drawn in the page here: DS-XIV shows the page in a window that
// never takes focus (Android Presentation), and Android's own dropdown popup can't open there.
// DS-XIV's theme (theme=dark|oled) is the starting theme (theme.js).
// Loaded in <head> before theme.js: html[data-shell] / [data-screen] are set before the first paint.
(function () {
  "use strict";
  let shell = "", screen = "", theme = "";
  try {
    const p = new URLSearchParams(location.search);
    shell = (p.get("shell") || "").toLowerCase();
    screen = (p.get("screen") || "").toLowerCase();
    theme = (p.get("theme") || "").toLowerCase();
  } catch (e) { /* noop */ }
  if (!shell) {
    try {
      const n = window.DuoNative;
      if (n && typeof n.shellInfo === "function") {
        const i = JSON.parse(n.shellInfo() || "{}") || {};
        shell = String(i.shell || "").toLowerCase();
        screen = String(i.screen || "").toLowerCase();
        theme = String(i.theme || "").toLowerCase();
      }
    } catch (e) { /* noop */ }
  }
  if (shell !== "dsxiv") { window.TxShell = { on: false, screen: "" }; return; }
  if (["bottom", "top", "panel"].indexOf(screen) < 0) screen = "bottom";

  const root = document.documentElement;
  root.setAttribute("data-shell", "dsxiv");
  root.setAttribute("data-screen", screen);
  window.TxShell = { on: true, screen, theme };

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const native = (name) => {
    const n = window.DuoNative;
    return n && typeof n[name] === "function" ? n : null;
  };

  // ---- dropdowns drawn in the page ----
  // The <select> stays (hidden) and keeps the value and its "change" listeners; a button shows the
  // chosen option and opens the list.
  let menu = null;
  function closeMenu() {
    if (!menu) return;
    menu.remove();
    menu = null;
  }
  function labelOf(sel) {
    const o = sel.options[sel.selectedIndex];
    return o ? o.textContent : "";
  }
  function openMenu(sel, btn) {
    closeMenu();
    menu = document.createElement("div");
    menu.className = "dsx-menu";
    menu.setAttribute("role", "listbox");
    Array.prototype.forEach.call(sel.options, (o) => {
      const it = document.createElement("button");
      it.type = "button";
      it.setAttribute("role", "option");
      it.setAttribute("aria-selected", String(o.selected));
      it.disabled = o.disabled;
      it.textContent = o.textContent;
      it.addEventListener("click", (e) => {
        e.stopPropagation();
        closeMenu();
        if (sel.value === o.value) return;
        sel.value = o.value;
        btn.querySelector("span").textContent = labelOf(sel);
        sel.dispatchEvent(new Event("input", { bubbles: true }));
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      });
      menu.appendChild(it);
    });
    document.body.appendChild(menu);
    // under the button, or above it when there's no room; as wide as the button, inside the screen
    const r = btn.getBoundingClientRect(), z = window.TxZoom ? window.TxZoom() : 1;
    const vw = window.innerWidth / z, vh = window.innerHeight / z;
    const top = r.top / z, bottom = r.bottom / z, left = r.left / z, width = r.width / z;
    menu.style.minWidth = width + "px";
    const h = Math.min(menu.offsetHeight, vh - 16);
    menu.style.maxHeight = h + "px";
    menu.style.top = (bottom + 4 + h <= vh - 8 ? bottom + 4 : Math.max(8, top - 4 - h)) + "px";
    menu.style.left = Math.max(8, Math.min(left, vw - 8 - menu.offsetWidth)) + "px";
    const cur = menu.querySelector('[aria-selected="true"]');
    if (cur) cur.scrollIntoView({ block: "nearest" });
  }
  function wrapSelect(sel) {
    if (sel.multiple || sel.size > 1 || sel.dataset.dsx) return;
    sel.dataset.dsx = "1";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dsx-select";
    btn.innerHTML = "<span></span>";
    btn.querySelector("span").textContent = labelOf(sel);
    const lab = sel.id && document.querySelector('label[for="' + sel.id + '"]');
    btn.setAttribute("aria-label", (lab && lab.textContent.trim()) || sel.getAttribute("aria-label") || labelOf(sel));
    btn.setAttribute("aria-haspopup", "listbox");
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (menu) { closeMenu(); return; }
      btn.querySelector("span").textContent = labelOf(sel); // the value can change from code
      openMenu(sel, btn);
    });
    sel.addEventListener("change", () => { btn.querySelector("span").textContent = labelOf(sel); });
    sel.hidden = true;
    sel.after(btn);
  }
  function wrapAll(node) {
    if (node.nodeType !== 1) return;
    if (node.tagName === "SELECT") wrapSelect(node);
    else node.querySelectorAll("select").forEach(wrapSelect);
  }
  document.addEventListener("click", (e) => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
  window.addEventListener("resize", closeMenu);
  document.addEventListener("scroll", closeMenu, true);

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
    wrapAll(document.body);
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(wrapAll)))
      .observe(document.body, { childList: true, subtree: true });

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
