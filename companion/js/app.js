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

  const OFF = window.TxOffline;
  if (OFF && OFF.forced) settings.demo = false; // the Android app's offline view: last state only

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
        if (s.type === "state") {
          window.UI.render(s);
          shown = true;
          setOffline(false);
          if (OFF) OFF.save(s);
        }
      } catch (e) { /* ignore malformed */ }
    };
    ws.onclose = () => {
      window.__txStale = true;
      window.UI.setMode("off");
      setOffline(true);
      if (!wantLive || settings.demo) return;
      if (!opened) probeAuth();
      setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 10000);
    };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* noop */ } };
  }

  // ---- offline badge: the last state stays on screen, marked as old ----
  let shown = false;     // something is on screen (a live snapshot or the saved one)
  let offline = false;
  function ago(t) {
    const m = Math.floor((Date.now() - t) / 60000);
    if (m < 1) return T("off.now");
    if (m < 60) return T("off.min", { n: m });
    const h = Math.floor(m / 60);
    return h < 48 ? T("off.h", { n: h }) : T("off.d", { n: Math.floor(h / 24) });
  }
  function setOffline(on) {
    offline = !!on && shown && !settings.demo;
    document.documentElement.classList.toggle("offline", offline);
    const b = $("off-badge");
    b.classList.toggle("hidden", !offline);
    if (!offline) return;
    const at = OFF ? OFF.lastAt() : 0;
    b.querySelector(".ob-t").textContent = T("off.badge");
    b.querySelector(".ob-ago").textContent = at ? "· " + ago(at) : "";
    b.title = T(window.DuoNative && window.DuoNative.showPicker ? "off.tipApp" : "off.tip");
  }
  $("off-badge").addEventListener("click", () => {
    if (window.DuoNative && window.DuoNative.showPicker) window.DuoNative.showPicker();
  });
  setInterval(() => { if (offline) setOffline(true); }, 30000);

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
    setOffline(!settings.demo && offline);
    if (OFF && OFF.forced) {
      wantLive = false;
      renderSettings();
      return;
    }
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
      setOffline(true);
      try { ws.close(); } catch (e) { /* noop */ }
    }
  }, 2000);

  // ---- tabs ----
  const moreBtn = $("tab-more-btn"), moreMenu = $("more-menu");
  document.querySelectorAll("#tabs button[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#tabs button").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      btn.classList.add("active");
      $("tab-" + btn.dataset.tab).classList.add("active");
      document.documentElement.dataset.tab = btn.dataset.tab; // CSS: Up next shows on Hotbar and Map
      // a tab from the More menu lights up More
      moreBtn.classList.toggle("active", btn.classList.contains("in-more"));
      closeMore();
    });
  });

  // ---- More: Checklist, Currency and Settings, in a menu above the tab bar ----
  function closeMore() {
    moreMenu.classList.add("hidden");
    moreBtn.setAttribute("aria-expanded", "false");
  }
  function openMore() {
    moreMenu.innerHTML = "";
    document.querySelectorAll("#tabs button.in-more").forEach((b) => {
      const it = document.createElement("button");
      it.type = "button";
      it.className = "more-item" + (b.classList.contains("active") ? " active" : "");
      it.setAttribute("role", "menuitem");
      it.innerHTML = b.querySelector("svg").outerHTML + "<span></span>";
      it.querySelector("span").textContent = b.textContent.trim();
      it.addEventListener("click", () => b.click());
      moreMenu.appendChild(it);
    });
    // just above the tab bar, on the More side; beside the More button when the tabs are a rail
    // (short landscape screens: #layout is display: contents there, the menu sits in <body>)
    const z = window.TxZoom ? window.TxZoom() : 1; // Settings → Size: rects are screen pixels
    const bar = $("tabs").getBoundingClientRect();
    const rail = getComputedStyle($("tabs")).flexDirection === "column";
    const box = (rail ? document.body : $("layout")).getBoundingClientRect();
    const from = rail ? moreBtn.getBoundingClientRect().bottom : bar.top - 6;
    moreMenu.style.bottom = Math.max(6, Math.round((box.bottom - from) / z)) + "px";
    moreMenu.classList.remove("hidden");
    moreBtn.setAttribute("aria-expanded", "true");
  }
  moreBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (moreMenu.classList.contains("hidden")) openMore(); else closeMore();
  });
  document.addEventListener("click", (e) => {
    if (!moreMenu.classList.contains("hidden") && !moreMenu.contains(e.target)) closeMore();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMore(); });

  // ---- settings tab ----
  function escAttr(v) { return String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
  function langName(l) { return l === "es" ? "Español" : l === "pt" ? "Português (Brasil)" : "English"; }
  // Settings: sections of rows (name and hint on the left, the control on the right; stacked on narrow screens)
  const SEC_ICO = {
    conn: '<path d="M9 7.5 6.8 5.3a3.5 3.5 0 0 0-5 5L4 12.5M15 16.5l2.2 2.2a3.5 3.5 0 0 0 5-5L20 11.5"/><path d="m7 17 10-10M5.5 12.5 11.5 18.5M12.5 5.5l6 6"/>',
    look: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M12 7.5h6.5M12 12h8.5M12 16.5h6.5"/>',
    dash: '<rect x="3" y="4.5" width="18" height="12.5" rx="2"/><path d="M9 21h6M12 17v4M10.5 4.5V17"/>',
    backup: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 15.5v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5"/>',
    app: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 7.5v6M9.5 11l2.5 2.5 2.5-2.5M10.5 18h3"/>',
  };
  function sec(id, title, body) {
    return `<section class="set-sec" id="set-sec-${id}"><h3 class="set-h"><svg viewBox="0 0 24 24" aria-hidden="true">${SEC_ICO[id]}</svg>${title}</h3>${body}</section>`;
  }
  function row(forId, label, hint, control, stack) {
    return `<div class="set-row${stack ? " stack" : ""}"><div class="set-lbl"><label for="${forId}">${label}</label>${hint ? `<div class="set-sub">${hint}</div>` : ""}</div><div class="set-ctl">${control}</div></div>`;
  }
  // (open tags are written out where used, so each id appears literally once: check-dom.mjs)
  function options(values, cur, label) {
    return values.map((v) => `<option value="${v}"${v === cur ? " selected" : ""}>${label(v)}</option>`).join("") + "</select>";
  }
  const SWITCH = 'type="checkbox" class="cf-switch" role="switch"';

  function renderSettings() {
    const cur = window.I18N ? window.I18N.lang : "en";
    const needKey = !settings.demo && window.TxAuth.unauthorized;
    const conn = `
      ${needKey ? `<div class="status" id="set-key-warn" role="alert">${T(window.TxAuth.key ? "set.key.wrong" : "set.key.missing")}</div>` : ""}
      ${row("set-key", T("set.key"), T(window.TxAuth.fromShell && window.TxAuth.key ? "set.key.dsxiv" : "set.key.hint"), `<input id="set-key" type="text" autocomplete="off" autocapitalize="none" spellcheck="false"
        placeholder="${T("set.key.placeholder")}" value="${escAttr(window.TxAuth.key)}">`, true)}
      ${row("set-ws", T("set.ws"), T("set.ws.hint"), `<input id="set-ws" type="text" placeholder="${T("set.ws.placeholder")}" value="${escAttr(settings.wsUrl || "")}">`, true)}
      ${row("set-demo", T("set.demo.t"), T("set.demo.hint"), `<input id="set-demo" ${SWITCH}${settings.demo ? " checked" : ""}>`)}
      <div class="set-foot"><span class="status">${T("set.current", { v: settings.demo ? T("set.demoMode") : escAttr(currentWsUrl()) })}</span><button id="set-save">${T("set.save")}</button></div>`;
    const look = `
      ${row("set-lang", T("set.lang"), "", `<select id="set-lang">` + options(window.I18N ? window.I18N.langs : ["en"], cur, langName))}
      ${row("set-theme", T("set.theme"), "", `<select id="set-theme">` + options(window.TxTheme.list, window.TxTheme.get(), (v) => T("set.theme." + v)))}
      ${row("set-map", T("set.map"), "", `<select id="set-map">` + options(window.TxTheme.maps, window.TxTheme.getMap(), (v) => T("set.map." + v)))}
      ${row("set-scale", T("set.scale"), T("set.scale.hint"), `<div class="set-scale"><input id="set-scale" type="range" min="0.8" max="1.4" step="0.05" value="${window.TxTheme.getScale()}"><output id="set-scale-val">${Math.round(window.TxTheme.getScale() * 100)}%</output><button type="button" id="set-scale-reset">${T("set.scale.reset")}</button></div>`, true)}
      ${row("set-sts", T("set.sts"), T("set.sts.hint"), `<input id="set-sts" ${SWITCH}${localStorage.getItem("statuses") !== "off" ? " checked" : ""}>`)}
      ${row("set-upnext", T("set.upnext"), T("set.upnext.hint"), `<input id="set-upnext" ${SWITCH}${localStorage.getItem("upnext") !== "off" ? " checked" : ""}>`)}
      ${row("set-nearby", T("set.nearby"), T("set.nearby.hint"), `<input id="set-nearby" ${SWITCH}${localStorage.getItem("nearby.side") !== "off" ? " checked" : ""}>`)}
      ${row("set-role", T("set.role"), T("set.role.hint"), `<input id="set-role" ${SWITCH}${window.TxTheme.getRoleAccent() ? " checked" : ""}>`)}`;
    const dash = window.TxDash && document.documentElement.classList.contains("wide") ? `
      <div class="set-sub set-note">${T("set.dash.hint")}</div>
      <div class="set-btns"><button id="set-dash-edit" type="button">${T("dash.edit")}</button><button id="set-dash-reset" type="button">${T("dash.reset")}</button></div>` : "";
    const backup = `
      <div class="set-sub set-note">${T("set.backup.hint")}</div>
      <div class="set-btns"><button id="set-export" type="button">${T("set.backup.export")}</button><button id="set-import" type="button">${T("set.backup.import")}</button></div>
      <input id="set-import-file" type="file" accept=".json,application/json" hidden>
      <div class="status set-msg" id="set-backup-msg" role="status"></div>`;
    // Android app only (an older APK has no updater): its version and in-app updates
    const app = window.DuoNative && typeof window.DuoNative.updateInfo === "function" ? `
      <div class="set-sub set-note" id="set-app-msg" role="status"></div>
      <div class="set-btns"><button id="set-app-check" type="button">${T("set.app.check")}</button><button id="set-app-update" type="button" hidden></button></div>` : "";
    $("settings-content").innerHTML = `
      <div class="set-title"><span>${T("tab.settings")}</span><button type="button" id="set-close" class="ov-close" title="${T("tp.close")}" aria-label="${T("tp.close")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div>
      <div class="set-grid">
        <div class="set-col">${sec("conn", T("set.sec.conn"), conn)}${sec("backup", T("set.sec.backup"), backup)}${app ? sec("app", T("set.sec.app"), app) : ""}</div>
        <div class="set-col">${sec("look", T("set.sec.look"), look)}${dash ? sec("dash", T("set.dash"), dash) : ""}</div>
      </div>`;
    $("set-close").addEventListener("click", () => { const b = document.querySelector('#tabs button[data-tab="hotbar"]'); if (b) b.click(); });
    $("set-lang").addEventListener("change", () => {
      if (window.I18N) window.I18N.setLang($("set-lang").value);
      renderSettings();
    });
    $("set-theme").addEventListener("change", () => { window.TxTheme.set($("set-theme").value); });
    $("set-map").addEventListener("change", () => { window.TxTheme.setMap($("set-map").value); });
    // size: the number follows the slider; the page resizes when you let go (resizing under your
    // finger would move the slider away from it)
    $("set-scale").addEventListener("input", () => { $("set-scale-val").textContent = Math.round($("set-scale").value * 100) + "%"; });
    $("set-scale").addEventListener("change", () => window.TxTheme.setScale(parseFloat($("set-scale").value)));
    $("set-scale-reset").addEventListener("click", () => {
      window.TxTheme.setScale(1);
      $("set-scale").value = "1";
      $("set-scale-val").textContent = "100%";
    });
    $("set-sts").addEventListener("change", () => {
      localStorage.setItem("statuses", $("set-sts").checked ? "on" : "off");
      if (window.TxStatuses) window.TxStatuses.refresh();
    });
    $("set-upnext").addEventListener("change", () => {
      localStorage.setItem("upnext", $("set-upnext").checked ? "on" : "off");
      if (window.Quest) window.Quest.refresh();
    });
    $("set-nearby").addEventListener("change", () => {
      localStorage.setItem("nearby.side", $("set-nearby").checked ? "on" : "off");
      if (window.Nearby) window.Nearby.refresh();
    });
    $("set-role").addEventListener("change", () => window.TxTheme.setRoleAccent($("set-role").checked));
    if ($("set-dash-edit")) {
      $("set-dash-edit").addEventListener("click", () => window.TxDash.edit(true));
      $("set-dash-reset").addEventListener("click", () => window.TxDash.reset());
    }
    $("set-save").addEventListener("click", () => {
      window.TxAuth.key = $("set-key").value;
      settings.wsUrl = $("set-ws").value.trim();
      settings.demo = $("set-demo").checked;
      localStorage.setItem("wsUrl", settings.wsUrl);
      localStorage.setItem("demo", settings.demo ? "1" : "0");
      applyMode();
    });
    if (app) {
      $("set-app-check").addEventListener("click", () => window.DuoNative.checkUpdate());
      $("set-app-update").addEventListener("click", () => window.DuoNative.installUpdate());
      appUpdate(JSON.parse(window.DuoNative.updateInfo()));
    }
    $("set-export").addEventListener("click", exportBackup);
    $("set-import").addEventListener("click", () => $("set-import-file").click());
    $("set-import-file").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importBackup(f);
    });
  }

  // ---- app updates: Updater.java reports each step here ----
  function appUpdate(u) {
    const msg = $("set-app-msg"), btn = $("set-app-update");
    if (!msg || !btn) return;
    const busy = u.state === "downloading" || u.state === "installing";
    const text = {
      checking: T("set.app.checking"), current: T("set.app.current"), available: T("set.app.available", { v: u.latest }),
      permission: T("set.app.permission"), downloading: T("set.app.downloading", { p: u.progress }),
      installing: T("set.app.installing"), error: T("set.app.error", { e: u.error }),
    }[u.state];
    msg.textContent = T("set.app.ver", { v: u.current }) + (text ? " · " + text : "");
    msg.classList.toggle("bad", u.state === "error");
    btn.hidden = !u.latest || !["available", "permission", "downloading", "installing", "error"].includes(u.state);
    btn.disabled = busy;
    btn.textContent = T("set.app.update", { v: u.latest });
    $("set-app-check").disabled = busy || u.state === "checking";
  }
  window.onDuoUpdate = appUpdate;

  // ---- backup: one JSON file with every setting and custom hotbar (not the pairing key) ----
  function backupMsg(text, bad) {
    const m = $("set-backup-msg");
    if (!m) return;
    m.textContent = text;
    m.classList.toggle("bad", !!bad);
  }
  function exportBackup() {
    const json = JSON.stringify(window.TxBackup.make(), null, 1);
    const name = "xivduo-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    // the Android app can't download blobs: it saves the file itself
    if (window.DuoNative && window.DuoNative.saveFile) {
      const where = window.DuoNative.saveFile(name, json);
      backupMsg(where ? T("set.backup.saved", { f: where }) : T("set.backup.fail"), !where);
      return;
    }
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    backupMsg(T("set.backup.saved", { f: name }));
  }
  function importBackup(file) {
    const r = new FileReader();
    r.onload = () => {
      let obj = null;
      try { obj = JSON.parse(r.result); } catch (e) { obj = null; }
      const n = window.TxBackup.restore(obj, true);
      if (n < 0) { backupMsg(T("set.backup.bad"), true); return; }
      backupMsg(T("set.backup.done", { n }));
      setTimeout(() => location.reload(), 900);
    };
    r.onerror = () => backupMsg(T("set.backup.bad"), true);
    r.readAsText(file);
  }

  window.TxRenderSettings = renderSettings; // wide.js adds its layout options once it loads
  if (window.I18N) window.I18N.applyStatic();
  renderSettings();
  // the last state seen, until the first live snapshot (or for good, in the Android offline view)
  if (!settings.demo && OFF && OFF.saved && OFF.saved.state) {
    try { window.__txStale = true; window.UI.render(OFF.saved.state); shown = true; setOffline(true); } catch (e) { window.jserr("offline", e); }
  }
  applyMode();

  if (window.I18N) window.I18N.onChange(() => { renderSettings(); });

  // --- the system keyboard's focus (Android app only; window.DuoNative doesn't exist in a browser) ---
  if (window.DuoNative) {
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
