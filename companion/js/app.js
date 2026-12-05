// App control: WebSocket connection, tabs, settings, demo mode.
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  // error channel to logcat through DuoNative (Android app), so errors are never silent
  window.jserr = function (tag, e) {
    var m = tag + ": " + (e && (e.stack || e.message) ? (e.stack || e.message) : String(e));
    if (window.DuoNative && window.DuoNative.log) { try { window.DuoNative.log(m); } catch (x) { /* noop */ } }
    if (window.console && console.warn) console.warn(m);
  };
  window.addEventListener("error", function (ev) { window.jserr("window.onerror", ev.error || ev.message); });
  window.addEventListener("unhandledrejection", function (ev) { window.jserr("unhandledrejection", ev.reason); });


  const settings = {
    wsUrl: localStorage.getItem("wsUrl") || "",   // empty = same origin
    demo: localStorage.getItem("demo") === "1",
  };
  // demo mode forced by the query string (the Android app uses it when the PC is offline)
  if (typeof location !== "undefined" && /[?&]demo\b/.test(location.search)) {
    settings.demo = true;
    try { localStorage.setItem("demo", "1"); } catch (e) { /* noop */ }
  }

  // split view: apply the saved state at start, before the WebSocket and timers
  if (window.__txSplit) window.__txSplit.apply(localStorage.getItem("split.v1") === "1");

  let ws = null;
  let demoTimer = null;
  let backoff = 1000;
  let wantLive = true;
  let lastMsgAt = 0; // last snapshot received (watchdog for a dead connection)

  function currentWsUrl() {
    if (settings.wsUrl) return settings.wsUrl;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    return proto + "//" + location.host + "/ws";
  }

  // Browsers can't add headers to a WebSocket, so the pairing key rides in the query string.
  function authedWsUrl() { return window.TxAuth.withKey(currentWsUrl()); }

  // A refused WebSocket looks like any other failure, so ask the HTTP API why (401 = bad key).
  function probeAuth() {
    if (settings.wsUrl) return; // custom endpoint on another origin: can't probe it from here
    window.apiFetch("/api/state").catch(() => { /* bridge offline */ });
  }

  // Missing or wrong key: stop retrying and open Settings so it can be typed in.
  window.TxAuth.onUnauthorized(() => {
    wantLive = false;
    try { ws && ws.close(); } catch (e) { /* noop */ }
    window.UI.setMode("off");
    renderSettings();
    const btn = document.querySelector('#tabs button[data-tab="settings"]');
    if (btn) btn.click();
  });

  function connect() {
    if (!wantLive) return;
    try { ws && ws.close(); } catch (e) { /* noop */ }
    const url = authedWsUrl();
    let opened = false;
    ws = new WebSocket(url);
    ws.onopen = () => { opened = true; window.TxAuth.unauthorized = false; backoff = 1000; lastMsgAt = Date.now(); window.__txStale = false; window.UI.setMode("live"); };
    ws.onmessage = (ev) => {
      lastMsgAt = Date.now();
      window.__txStale = false;
      try {
        const s = JSON.parse(ev.data);
        if (s.type === "state") window.UI.render(s);
      } catch (e) { /* ignore malformed */ }
    };
    ws.onclose = () => {
      window.__txStale = true;
      window.UI.setMode("off");
      if (!wantLive || settings.demo) return;
      if (!opened) probeAuth();
      setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 10000);
    };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* noop */ } };
  }

  function startDemo() {
    window.UI.setMode("demo");
    demoTimer = setInterval(() => window.UI.render(window.demoStep()), 200);
  }

  function stopDemo() {
    clearInterval(demoTimer);
    demoTimer = null;
  }

  function applyMode() {
    window.__txDemo = settings.demo;
    if (settings.demo) {
      wantLive = false;
      try { ws && ws.close(); } catch (e) { /* noop */ }
      stopDemo();
      startDemo();
    } else {
      wantLive = true;
      stopDemo();
      window.TxAuth.unauthorized = false;
      if (!settings.wsUrl && !window.TxAuth.key) { window.TxAuth.markUnauthorized(); return; }
      connect();
    }
    renderSettings();
  }

  // Watchdog: the WebView / socket can end up half-open (no onclose) when the screen sleeps and wakes.
  // No snapshot for 4 s => mark it stale and drop the socket so it reconnects.
  setInterval(() => {
    if (!wantLive || settings.demo) return;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (lastMsgAt && Date.now() - lastMsgAt > 4000) {
      window.__txStale = true;
      window.UI.setMode("off");
      try { ws.close(); } catch (e) { /* noop */ }
    }
  }, 2000);

  // ---- tabs ----
  document.querySelectorAll("#tabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#tabs button").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      btn.classList.add("active");
      $("tab-" + btn.dataset.tab).classList.add("active");
    });
  });

  // ---- settings tab ----
  function escAttr(v) { return String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
  function langName(l) { return l === "es" ? "Español" : l === "pt" ? "Português (Brasil)" : "English"; }
  function renderSettings() {
    const cur = window.I18N ? window.I18N.lang : "en";
    const needKey = !settings.demo && window.TxAuth.unauthorized;
    $("settings-content").innerHTML = `
      ${needKey ? `<div class="status" id="set-key-warn" role="alert">${T(window.TxAuth.key ? "set.key.wrong" : "set.key.missing")}</div>` : ""}
      <label for="set-key">${T("set.key.label")}</label>
      <input id="set-key" type="text" autocomplete="off" autocapitalize="none" spellcheck="false"
        placeholder="${T("set.key.placeholder")}" value="${escAttr(window.TxAuth.key)}">
      <label>${T("set.ws.label")}</label>
      <input id="set-ws" type="text" placeholder="${T("set.ws.placeholder")}" value="${escAttr(settings.wsUrl || "")}">
      <label style="display:flex;align-items:center;gap:8px;margin-top:14px">
        <input id="set-demo" type="checkbox" style="width:auto" ${settings.demo ? "checked" : ""}>
        ${T("set.demo")}
      </label>
      <label for="set-lang" style="margin-top:14px">${T("set.lang")}</label>
      <select id="set-lang">
        ${(window.I18N ? window.I18N.langs : ["en"]).map((l) =>
          `<option value="${l}"${l === cur ? " selected" : ""}>${langName(l)}</option>`).join("")}
      </select>
      <label for="set-theme" style="margin-top:14px">${T("set.theme")}</label>
      <select id="set-theme">
        ${window.TxTheme.list.map((v) =>
          `<option value="${v}"${v === window.TxTheme.get() ? " selected" : ""}>${T("set.theme." + v)}</option>`).join("")}
      </select>
      <label for="set-map" style="margin-top:14px">${T("set.map")}</label>
      <select id="set-map">
        ${window.TxTheme.maps.map((v) =>
          `<option value="${v}"${v === window.TxTheme.getMap() ? " selected" : ""}>${T("set.map." + v)}</option>`).join("")}
      </select>
      <label for="set-sts" style="margin-top:14px">${T("set.sts")}</label>
      <select id="set-sts">
        ${["on", "off"].map((v) =>
          `<option value="${v}"${v === (localStorage.getItem("statuses") === "off" ? "off" : "on") ? " selected" : ""}>${T("set.sts." + v)}</option>`).join("")}
      </select>
      ${window.TxDash ? `<div class="set-group">${T("set.dash")}</div>
      <label for="set-dash-left">${T("set.dash.left")}</label>
      <select id="set-dash-left">
        ${window.TxDash.lefts.map((v) =>
          `<option value="${v}"${v === window.TxDash.getLeft() ? " selected" : ""}>${T("set.dash.left." + v)}</option>`).join("")}
      </select>
      <label for="set-dash-side" style="margin-top:14px">${T("set.dash.side")}</label>
      <select id="set-dash-side">
        ${window.TxDash.sides.map((v) =>
          `<option value="${v}"${v === window.TxDash.getSide() ? " selected" : ""}>${T("set.dash.side." + v)}</option>`).join("")}
      </select>
      <div class="status set-hint">${T("set.dash.hint")}</div>` : ""}
      <button id="set-save">${T("set.save")}</button>
      <div class="status">${T("set.current", { v: settings.demo ? T("set.demoMode") : currentWsUrl() })}</div>`;
    $("set-lang").addEventListener("change", () => {
      if (window.I18N) window.I18N.setLang($("set-lang").value);
      renderSettings();
    });
    $("set-theme").addEventListener("change", () => { window.TxTheme.set($("set-theme").value); });
    $("set-map").addEventListener("change", () => { window.TxTheme.setMap($("set-map").value); });
    $("set-sts").addEventListener("change", () => {
      localStorage.setItem("statuses", $("set-sts").value);
      if (window.TxStatuses) window.TxStatuses.refresh();
    });
    if ($("set-dash-left")) {
      $("set-dash-left").addEventListener("change", () => window.TxDash.set($("set-dash-left").value, null));
      $("set-dash-side").addEventListener("change", () => window.TxDash.set(null, $("set-dash-side").value));
    }
    $("set-save").addEventListener("click", () => {
      window.TxAuth.key = $("set-key").value;
      settings.wsUrl = $("set-ws").value.trim();
      settings.demo = $("set-demo").checked;
      localStorage.setItem("wsUrl", settings.wsUrl);
      localStorage.setItem("demo", settings.demo ? "1" : "0");
      applyMode();
    });
  }

  window.TxRenderSettings = renderSettings; // wide.js adds its layout options once it loads
  if (window.I18N) window.I18N.applyStatic();
  renderSettings();
  applyMode();

  if (window.I18N) window.I18N.onChange(() => { renderSettings(); });

  // --- the system keyboard's focus (Android app only; window.DuoNative doesn't exist in a browser) ---
  if (window.DuoNative) {
    window.__txNative = true;
    function isTextTarget(el) {
      return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    }
    document.addEventListener("focusin", function (e) {
      if (isTextTarget(e.target)) window.DuoNative.requestTextFocus();
    });
    document.addEventListener("focusout", function (e) {
      if (isTextTarget(e.target)) window.DuoNative.releaseTextFocus();
    });
  }
})();
