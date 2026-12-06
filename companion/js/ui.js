// Draws the UI from the bridge's snapshots.
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);

  const minimap = new window.Minimap($("minimap"));

  function pct(cur, max) {
    if (!max) return 0;
    return Math.min(100, Math.max(0, (cur / max) * 100));
  }

  function setBar(fillId, txtId, cur, max) {
    $(fillId).style.width = pct(cur, max) + "%";
    barText($(txtId), cur, max);
  }

  // "332,104 / 432,100", or "332K / 432K" (then just "332K") when the bar is too narrow for it
  function short(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
    if (n >= 1e4) return Math.round(n / 1e3) + "K";
    return n.toLocaleString();
  }
  function barText(el, cur, max) {
    const tries = [cur.toLocaleString() + " / " + max.toLocaleString(), short(cur) + " / " + short(max), short(cur)];
    for (const t of tries) {
      if (el.textContent !== t) el.textContent = t;
      if (!el.clientWidth || el.scrollWidth <= el.clientWidth) return;
    }
  }

  function renderPlayer(p) {
    if (!p) return;
    $("self-name").textContent = p.name;
    $("self-job").textContent = p.job || "?";
    const role = window.Party ? window.Party.roleOf(p) : ""; // "Accent follows role" (tokens.css)
    if (document.documentElement.dataset.role !== role) document.documentElement.dataset.role = role;
    $("self-level").textContent = T("ui.lv", { n: p.level });
    setBar("self-hp-fill", "self-hp-txt", p.hp, p.maxHp);
    setBar("self-mp-fill", "self-mp-txt", p.mp, p.maxMp);
    renderStatuses("self-sts", p.statuses);

    if (p.mapCoords) {
      $("coords").textContent = p.mapCoords.x.toFixed(1) + ", " + p.mapCoords.y.toFixed(1);
      minimap.loadImage(state ? state.zone && state.zone.id : null);
      minimap.setRotation(p.rot);
      minimap.setCamera(p.cam);
      minimap.render(p.mapCoords);
    } else {
      $("coords").textContent = "--.--, --.--";
      minimap.render(null);
    }
  }

  // ---- status effects: icon + time left, like the game's status rows ----
  const stsOn = () => localStorage.getItem("statuses") !== "off";
  function fmtLeft(t) {
    if (!(t > 0)) return "";
    if (t >= 3600) return Math.floor(t / 3600) + "h";
    if (t >= 60) return Math.floor(t / 60) + "m";
    return String(Math.ceil(t));
  }
  function renderStatuses(id, list) {
    const el = $(id);
    if (!el) return;
    if (!stsOn() || !Array.isArray(list)) list = [];
    const key = list.map((s) => s.id + ":" + s.ic).join(",");
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      el.innerHTML = list.map((s) =>
        `<span class="st${s.d ? " debuff" : ""}" title="${escapeHtml(s.n || "")}">` +
        `<img src="${window.TxIcon.url(s.ic)}" alt="" draggable="false" onerror="TxIcon.retry(this)||(this.parentNode.style.display='none')">` +
        "<em></em></span>").join("");
    }
    const ems = el.getElementsByTagName("em");
    list.forEach((s, i) => {
      const em = ems[i];
      if (!em) return;
      const v = fmtLeft(s.t);
      if (em.textContent !== v) em.textContent = v;
      em.classList.toggle("low", s.t > 0 && s.t <= 5); // about to wear off
    });
  }
  window.TxStatuses = { refresh() { renderStatuses("self-sts", []); renderStatuses("target-sts", []); } };

  function renderTarget(t) {
    if (!t) { $("target").classList.add("hidden"); renderStatuses("target-sts", []); renderCast(null); return; }
    $("target").classList.remove("hidden");
    $("target-name").textContent = t.name + (t.job ? " (" + t.job + ")" : "");
    $("target-job").textContent = "T";
    const fill = $("target-hp-fill");
    fill.style.width = pct(t.hp, t.maxHp) + "%";
    if (t.dead) $("target-hp-txt").textContent = T("ui.dead");
    else barText($("target-hp-txt"), t.hp, t.maxHp);
    renderStatuses("target-sts", t.statuses);
    renderCast(t.dead ? null : t.cast);
  }

  // ---- the target's cast bar: action name and time left, red and pulsing when it can be
  // interrupted. Snapshots come ~5 times a second, so it runs on smoothly between them. ----
  let cast = null, castFrame = 0;
  function renderCast(c) {
    const el = $("target-cast");
    if (!c || !(c.tot > 0)) {
      cast = null;
      el.classList.add("hidden");
      return;
    }
    const same = cast && cast.n === c.n && cast.tot === c.tot && c.cur >= cast.cur0 - 0.05;
    cast = { n: c.n, tot: c.tot, cur0: c.cur, at: performance.now(), int: !!c.int };
    if (!same || el.classList.contains("hidden")) {
      el.querySelector(".cast-name").textContent = c.n || T("ui.casting");
    }
    el.classList.remove("hidden");
    el.classList.toggle("int", cast.int);
    if (!castFrame) castFrame = requestAnimationFrame(tickCast);
  }
  function tickCast() {
    castFrame = 0;
    if (!cast) return;
    const el = $("target-cast");
    // don't run past the next snapshot by much (a stale socket shouldn't fake a finished cast)
    const cur = Math.min(cast.tot, cast.cur0 + Math.min(0.6, (performance.now() - cast.at) / 1000));
    el.querySelector("i").style.width = (cur / cast.tot) * 100 + "%";
    const left = Math.max(0, cast.tot - cur).toFixed(1);
    const lEl = el.querySelector(".cast-left");
    if (lEl.textContent !== left) lEl.textContent = left;
    castFrame = requestAnimationFrame(tickCast);
  }


  // ---- chat tabs (like the game's chat log tabs) ----
  // Each message is kept once; a tab shows the messages whose channel it lists.
  const isBattle = (ch) => ch >= 41 && ch <= 55;
  const isPlayer = (ch) => (ch >= 10 && ch <= 30 && ch !== 25 && ch !== 26) || ch === 32 || ch === 36 || ch === 37 || (ch >= 101 && ch <= 107);
  const CHAT_TABS = [
    { id: "all", key: "chat.tab.all", has: () => true },
    { id: "chat", key: "chat.tab.chat", has: isPlayer },
    { id: "party", key: "chat.tab.party", has: (ch) => ch === 14 || ch === 15 || ch === 32, send: "/p " },
    { id: "tell", key: "chat.tab.tell", has: (ch) => ch === 12 || ch === 13, tells: true },
    { id: "fcls", key: "chat.tab.fcls", has: (ch) => (ch >= 16 && ch <= 24) || ch === 37 || (ch >= 101 && ch <= 107), send: "/ls1 " },
    { id: "nn", key: "chat.tab.nn", has: (ch) => ch === 27, send: "/beginner " },
    { id: "battle", key: "chat.tab.battle", has: isBattle },
    { id: "sys", key: "chat.tab.system", has: (ch) => !isPlayer(ch) && !isBattle(ch) },
  ];
  // Kinds of message a tab can be filtered by (the filter button): a tab shows a message when
  // its channel belongs to the tab and its kind isn't switched off for that tab.
  const CHAT_KINDS = [
    { id: "say", has: (ch) => ch === 10 },
    { id: "shout", has: (ch) => ch === 11 || ch === 30 },
    { id: "tell", has: (ch) => ch === 12 || ch === 13 },
    { id: "party", has: (ch) => ch === 14 || ch === 32 },
    { id: "alliance", has: (ch) => ch === 15 },
    { id: "fc", has: (ch) => ch === 24 },
    { id: "ls", has: (ch) => ch >= 16 && ch <= 23 },
    { id: "cwls", has: (ch) => ch === 37 || (ch >= 101 && ch <= 107) },
    { id: "nn", has: (ch) => ch === 27 },
    { id: "emote", has: (ch) => ch === 28 || ch === 29 },
    { id: "pvp", has: (ch) => ch === 36 },
    { id: "battle", has: isBattle },
    { id: "npc", has: (ch) => ch === 61 || ch === 68 },
    { id: "loot", has: (ch) => ch === 62 || ch === 69 },
    { id: "system", has: () => true },     // everything else
  ];
  const kindOf = (ch) => CHAT_KINDS.find((k) => k.has(ch)).id;
  const FILTER_KEY = "chat.filters.v1";
  let chatOff = (() => { try { return JSON.parse(localStorage.getItem(FILTER_KEY) || "{}") || {}; } catch (e) { return {}; } })();
  const offList = (tabId) => (Array.isArray(chatOff[tabId]) ? chatOff[tabId] : []);
  // does tab `tabId` show a message on channel `ch`?
  const tabShows = (tabId, ch) => tabDef(tabId).has(ch) && offList(tabId).indexOf(kindOf(ch)) < 0;
  // kinds a tab can contain (all channels that map to the kind are tried: 0-127 and CWLS 101-107)
  const kindsOfTab = (tabId) => {
    const out = [];
    for (let ch = 0; ch < 128; ch++) {
      if (!tabDef(tabId).has(ch)) continue;
      const k = kindOf(ch);
      if (out.indexOf(k) < 0) out.push(k);
    }
    return CHAT_KINDS.map((k) => k.id).filter((k) => out.indexOf(k) >= 0);
  };
  // the unread dot is only for the tabs you'd want to notice (like a notification)
  const DOT_TABS = ["party", "tell"];

  const CHAT_KEEP = 400;
  const TAB_KEY = "chat.tab.v1";
  let chatTab = (() => { try { return localStorage.getItem(TAB_KEY) || "all"; } catch (e) { return "all"; } })();
  if (!CHAT_TABS.some((t) => t.id === chatTab)) chatTab = "all";
  const unread = {};
  let chatMsgs = [];          // oldest first
  const chatKeys = new Set();
  let chatLastId = 0;
  let chatDirty = true;
  let historyLoading = false;

  const chOf = (m) => (m.channel | 0) & 0x7f;
  const keyOf = (m) => (typeof m.id === "number" ? "#" + m.id : m.stamp + "|" + m.channel + "|" + m.sender + "|" + m.text);
  const tabDef = (id) => CHAT_TABS.find((t) => t.id === id) || CHAT_TABS[0];

  // add messages; live ones light up the unread dot of the tabs they belong to
  function addChat(list, live) {
    let added = false, unordered = false;
    for (const m of list || []) {
      const k = keyOf(m);
      if (chatKeys.has(k)) continue;
      chatKeys.add(k);
      if (typeof m.id === "number") {
        if (m.id < chatLastId) unordered = true;
        else chatLastId = m.id;
      }
      chatMsgs.push(m);
      added = true;
      if (live) {
        const ch = chOf(m);
        for (const id of DOT_TABS) if (id !== chatTab && tabShows(id, ch)) unread[id] = true;
      }
    }
    if (!added) return;
    if (unordered) chatMsgs.sort((x, y) => (x.id || 0) - (y.id || 0));
    if (chatMsgs.length > CHAT_KEEP) {
      for (const m of chatMsgs.splice(0, chatMsgs.length - CHAT_KEEP)) chatKeys.delete(keyOf(m));
    }
    chatDirty = true;
  }

  // the snapshot carries only the newest messages: when some were missed (just connected,
  // or the app slept), fetch the plugin's kept history
  function loadChatHistory() {
    if (historyLoading || window.__txDemo) return;
    historyLoading = true;
    window.apiFetch("/api/chatlog").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (Array.isArray(d)) { addChat(d, false); paintChat(); }
    }).catch(() => { /* older plugin or offline */ }).then(() => { historyLoading = false; });
  }

  function renderChat(list) {
    if (Array.isArray(list) && list.length) {
      const first = list[0];
      if (typeof first.id === "number" && first.id > chatLastId + 1) loadChatHistory();
      addChat(list, chatMsgs.length > 0);
    }
    paintChat();
    paintSendBar();
  }

  // ---- replying to tells ----
  // Who a tell message is with: {name, world} (world is missing from older plugins / demo).
  let chatShown = [];
  let tellPinned = null;      // the player you tapped; null = whoever sent the last tell
  function tellTarget(m) {
    const name = m.player || (m.sender || "").replace(/[^\p{L}\p{M}' -]/gu, "").trim();
    if (!name) return null;
    return { name: name, world: m.world || "" };
  }
  function lastTellFrom() {
    for (let i = chatMsgs.length - 1; i >= 0; i--) {
      if (chOf(chatMsgs[i]) === 13) { const t = tellTarget(chatMsgs[i]); if (t) return t; }
    }
    return null;
  }
  const tellTo = () => tellPinned || lastTellFrom();
  const tellLabel = (t) => t.name + (t.world ? " @ " + t.world : "");
  let sendBarSig = "";
  function paintSendBar() {
    const onTells = !!tabDef(chatTab).tells;
    const t = onTells ? tellTo() : null;
    const sig = onTells + "|" + (t ? tellLabel(t) : "") + "|" + !!tellPinned + "|" + (window.I18N ? window.I18N.lang : "");
    if (sig === sendBarSig) return;
    sendBarSig = sig;
    $("chat-seg").classList.toggle("hidden", onTells);
    const box = $("chat-tellto");
    box.classList.toggle("hidden", !onTells);
    if (!onTells) { restorePlaceholder(); return; }
    box.querySelector(".tellto-text").textContent = t
      ? T(tellPinned ? "chat.tellTo" : "chat.replyTo", { name: tellLabel(t) })
      : T("chat.replyNone");
    box.querySelector(".tellto-clear").classList.toggle("hidden", !tellPinned);
    $("chat-input").placeholder = t ? T("chat.tellPlaceholder", { name: t.name }) : T("ui.chat.placeholder");
  }
  function restorePlaceholder() { $("chat-input").placeholder = T("ui.chat.placeholder"); }

  // tap a tell (in any tab): answer that player, in the Tells tab
  $("chat-log").addEventListener("click", (e) => {
    const line = e.target.closest && e.target.closest(".tell-line");
    if (!line) return;
    const m = chatShown[+line.dataset.i];
    const t = m && tellTarget(m);
    if (!t) return;
    haptic(8);
    tellPinned = t;
    sendBarSig = "";
    if (chatTab !== "tell") selectChatTab("tell"); else paintSendBar();
    $("chat-input").focus();
  });
  document.querySelector("#chat-tellto .tellto-clear").onclick = () => {
    haptic(8); tellPinned = null; sendBarSig = ""; paintSendBar();
  };


  function paintTabs() {
    const bar = $("chat-tabs");
    if (!bar) return;
    if (!bar.childElementCount) {
      for (const t of CHAT_TABS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "chat-tab";
        b.dataset.tab = t.id;
        b.innerHTML = '<span class="chat-tab-name"></span><i class="chat-tab-dot"></i>';
        b.onclick = () => selectChatTab(t.id);
        bar.appendChild(b);
      }
      setTimeout(fitTabs, 0);
    }
    for (const b of bar.children) {
      const id = b.dataset.tab;
      b.querySelector(".chat-tab-name").textContent = T(tabDef(id).key);
      b.classList.toggle("active", id === chatTab);
      b.classList.toggle("unread", !!unread[id] && id !== chatTab);
    }
  }

  // Squeeze the tabs a little (smaller padding, then smaller text) when they don't fit on one
  // row; only if even that isn't enough does the row scroll sideways.
  const TAB_FITS = ["", "tight", "tighter"];
  function fitTabs() {
    const bar = $("chat-tabs");
    if (!bar || !bar.clientWidth) return;
    for (const f of TAB_FITS) {
      TAB_FITS.forEach((c) => c && bar.classList.toggle(c, c === f));
      if (bar.scrollWidth <= bar.clientWidth + 1) return;
    }
  }
  if (window.ResizeObserver && $("chat-tabs")) new ResizeObserver(fitTabs).observe($("chat-tabs"));
  if (window.I18N) window.I18N.onChange(() => setTimeout(fitTabs, 0));

  // ---- filter: which kinds of message the current tab shows ----
  function paintFilterBtn() {
    const b = $("chat-filter-btn");
    if (b) b.classList.toggle("on", offList(chatTab).length > 0);
  }
  function openChatFilter() {
    const sheet = $("chat-filter");
    const list = sheet.querySelector(".cf-list");
    sheet.querySelector(".cf-title").textContent = T("chat.filter.title", { tab: T(tabDef(chatTab).key) });
    list.textContent = "";
    for (const k of kindsOfTab(chatTab)) {
      const row = document.createElement("label");
      row.className = "cf-row";
      const name = document.createElement("span");
      name.textContent = T("chat.kind." + k);
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "cf-switch";
      cb.checked = offList(chatTab).indexOf(k) < 0;
      cb.onchange = () => {
        const off = offList(chatTab).filter((x) => x !== k);
        if (!cb.checked) off.push(k);
        if (off.length) chatOff[chatTab] = off; else delete chatOff[chatTab];
        try { localStorage.setItem(FILTER_KEY, JSON.stringify(chatOff)); } catch (e) { /* noop */ }
        haptic(6);
        chatDirty = true;
        paintChat();
      };
      row.append(name, cb);
      list.appendChild(row);
    }
    sheet.classList.remove("hidden");
  }
  function closeChatFilter() { $("chat-filter").classList.add("hidden"); }
  $("chat-filter-btn").onclick = () => { haptic(8); openChatFilter(); };
  $("chat-filter").querySelector(".cf-done").onclick = closeChatFilter;
  $("chat-filter").addEventListener("click", (e) => { if (e.target.id === "chat-filter") closeChatFilter(); });
  $("chat-filter").querySelector(".cf-reset").onclick = () => {
    delete chatOff[chatTab];
    try { localStorage.setItem(FILTER_KEY, JSON.stringify(chatOff)); } catch (e) { /* noop */ }
    chatDirty = true; paintChat(); openChatFilter();
  };

  function selectChatTab(id) {
    if (id === chatTab) return;
    chatTab = id;
    unread[id] = false;
    try { localStorage.setItem(TAB_KEY, id); } catch (e) { /* noop */ }
    // like the game: the Party tab talks to the party, the FC/LS tab to linkshell 1
    const send = tabDef(id).send;
    if (send) { const b = document.querySelector('#chat-seg .hb-seg-btn[data-prefix="' + send + '"]'); if (b) b.click(); }
    chatDirty = true;
    paintChat(true);
    paintSendBar();
    const act = document.querySelector('#chat-tabs .chat-tab.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function paintChat(toBottom) {
    paintTabs();
    if (!chatDirty) return;
    chatDirty = false;
    const box = $("chat-log");
    const nearBottom = toBottom || box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    const info = window.channelInfo;
    const shown = chatMsgs.filter((m) => tabShows(chatTab, chOf(m)));
    paintFilterBtn();
    chatShown = shown;
    box.innerHTML = shown.length ? shown.map((m, i) => {
      const c = chOf(m);
      const ch = info(c);
      const tell = (c === 12 || c === 13) && tellTarget(m);
      const head = '<span class="' + ch.cls + '"><span class="ch-tag">[' + ch.name + "]</span> ";
      const sender = m.sender ? '<span class="ch-sender">' + escapeHtml(gameText(m.sender)) + ":</span> " : "";
      return '<div class="line ' + ch.cls + (tell ? " tell-line" : "") + '" data-i="' + i + '">' + head + sender + escapeHtml(gameText(m.text)) + "</div>";
    }).join("") : '<div class="chat-empty dim">' + escapeHtml(T(tabDef(chatTab).tells ? "chat.emptyTells" : "chat.empty")) + "</div>";
    if (nearBottom) box.scrollTop = box.scrollHeight;
  }

  // the game's own icon characters (buff arrows, party numbers, the HQ mark...) are in a private
  // range no font draws: they'd show as boxes. HQ becomes text; the rest goes.
  const gameText = (s) => String(s || "").replace(/\uE03C/g, " (HQ)").replace(/[\uE000-\uF8FF]/g, "");
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ---- sending chat ----
  const CHAT_MAX = 500;
  // command prefix -> XivChatType of the local echo (Say=10, Party=14, LS1=16)
  const CHAT_CHANNELS = { "/say ": 10, "/p ": 14, "/ls1 ": 16, "/beginner ": 27 };
  let chatPrefix = "/say ";

  // the app's one vibration helper. No browser support / no motor -> does nothing.
  function haptic(ms) { if (navigator.vibrate) navigator.vibrate(ms); }
  window.haptic = haptic; // also used by hotbar.js (long-press tooltips)

  function chatEcho(channelId, text, to) {
    if (!tabShows(chatTab, channelId)) return; // the current tab doesn't show that channel
    const box = $("chat-log");
    const ch = window.channelInfo(channelId);
    const cls = ch.cls || "";
    const div = document.createElement("div");
    div.className = "line " + cls;
    div.innerHTML = "<span class=\"" + cls + "\"><span class=\"ch-tag\">[" + ch.name + "]</span> </span>" +
      '<span class="dim">' + escapeHtml(T("ui.you")) + '</span> ' +
      (to ? '<span class="dim">→</span> <span class="ch-sender">' + escapeHtml(to) + ":</span> " : "") + escapeHtml(text);
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  let chatStatusTimer = null;
  function chatStatus(msg) {
    const el = $("chat-status");
    if (!el) return;
    if (!msg) { el.textContent = ""; clearTimeout(chatStatusTimer); chatStatusTimer = null; return; }
    el.textContent = msg;
    clearTimeout(chatStatusTimer);
    chatStatusTimer = setTimeout(() => { el.textContent = ""; }, 2500);
  }

  // the player a tell from the Tells tab goes to (shown in your echoed line)
  function echoTo() { if (!tabDef(chatTab).tells) return ""; const t = tellTo(); return t ? t.name : ""; }

  function chatChannelId() { return tabDef(chatTab).tells ? 12 : CHAT_CHANNELS[chatPrefix] || 10; }

  // the command that sends `text` from the current tab
  function chatCommand(text) {
    if (!tabDef(chatTab).tells) return chatPrefix + text;
    const t = tellTo();
    if (!t) return "/r " + text;                       // the game's reply: whoever told you last
    return "/tell " + t.name + (t.world ? "@" + t.world : "") + " " + text;
  }

  function chatSend() {
    const input = $("chat-input");
    let text = String(input.value || "").replace(/\r\n|\r|\n/g, " ").trim();
    if (!text) { chatStatus(T("ui.chat.type")); return; }
    if (text.length > CHAT_MAX) text = text.slice(0, CHAT_MAX);
    if (!(window.__txState && window.__txState.loggedIn)) { chatStatus(T("ui.chat.loginFirst")); haptic(60); return; }
    if (window.__txDemo) { haptic(10); chatEcho(chatChannelId(), text, echoTo()); input.value = ""; chatStatus(T("ui.chat.sentDemo")); return; }
    const cmd = chatCommand(text);
    window.apiFetch("/api/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "command", cmd: cmd }) })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) { haptic(10); chatEcho(chatChannelId(), text, echoTo()); input.value = ""; chatStatus(T("ui.chat.sent")); }
        else { haptic(60); chatStatus(T("ui.chat.error", { msg: d.error || "?" })); }
      })
      .catch(() => { haptic(60); chatStatus(T("ui.chat.noBridge")); });
  }

  let state = null;

  window.UI = {
    render(s) {
      state = s;
      window.__txState = s;
      window.__txStateAt = Date.now(); // snapshot freshness (cooldowns only count when recent)
      const zoneId = s.zone ? s.zone.id : null;
      minimap.loadImage(zoneId);
      if (Array.isArray(s.pois)) {
        const zn = state && state.zone ? state.zone.name : "";
        minimap.setPois(s.pois.map((q) => (q.name === zn ? Object.assign({}, q, { name: "" }) : q)));
      } // in game: pois from the state; none => xivapi fallback
      minimap.setLive(s.live);
      minimap.setFates(s.fates);
      // the flag: the plugin sends it on its own (older plugins: find its marker among "live")
      const flag = s.flag !== undefined ? s.flag : (s.live || []).find((m) => m.icon === 60561) || null;
      minimap.setFlag(flag);
      $("map-unflag").classList.toggle("hidden", !minimap.flag);
      minimap.setParty(s.party);
      const zone = s.zone ? s.zone.name : "—";
      $("zone-name").textContent = s.loggedIn ? zone : T("ui.noCharacter");
      $("map-name").textContent = s.map && s.map.name !== zone ? s.map.name : ""; // only when it says more
      renderPlayer(s.player);
      renderTarget(s.loggedIn ? s.target : null);
      renderChat(s.chat);
      if (window.StartMenu) window.StartMenu.update(s);
      if (window.Party) window.Party.update(s);
      if (window.Duty) window.Duty.update(s);
      if (window.Quest) window.Quest.update(s);
      if (window.Nearby) window.Nearby.update(s);
    },
    setMode(mode) {
      const dot = $("conn-dot");
      dot.className = "dot " + (mode === "demo" ? "demo" : mode === "live" ? "on" : "off");
    },
  };

  // Eorzean clock
  setInterval(() => {
    const etSec = (Date.now() / 1000) * (86400 / 4200);
    const h = Math.floor(etSec / 3600) % 24;
    const m = Math.floor((etSec % 3600) / 60);
    $("et-clock").textContent = "ET " + String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }, 1000);

  if (window.I18N) window.I18N.onChange(() => { chatDirty = true; if (state) window.UI.render(state); });

  // wiring of the chat send bar (ids are static in index.html, safe to look up here)
  (function () {
    const seg = $("chat-seg");
    seg.querySelectorAll(".hb-seg-btn").forEach((bt) => {
      bt.onclick = function () {
        seg.querySelectorAll(".hb-seg-btn").forEach((b) => b.classList.remove("active"));
        this.classList.add("active");
        chatPrefix = this.dataset.prefix;
      };
    });
    $("chat-input").addEventListener("keydown", function (e) { if (e.key === "Enter") chatSend(); });
    $("chat-send").onclick = chatSend;
  })();
})();
