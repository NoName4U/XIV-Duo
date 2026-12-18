// Pairing key + authenticated fetch. Loaded first so every module can use window.apiFetch.
// The bridge rejects /api/* and /ws without the key (see BridgeServer.IsAuthorized).
(function () {
  "use strict";
  const STORE = "accessKey";

  // "?key=..." (the link /xivduo prints, or DS-XIV opening the page) pairs this device once, then
  // is removed from the URL so it doesn't linger in history or get bookmarked.
  const FROM = "accessKeyFrom"; // "dsxiv" when DS-XIV gave the key (Settings says so)
  try {
    const params = new URLSearchParams(location.search);
    const fromUrl = (params.get("key") || "").trim();
    if (fromUrl) {
      localStorage.setItem(STORE, fromUrl);
      if (window.TxShell && window.TxShell.on) localStorage.setItem(FROM, "dsxiv"); else localStorage.removeItem(FROM);
      params.delete("key");
      const rest = params.toString();
      history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    }
  } catch (e) { /* noop */ }

  const listeners = [];
  const api = {
    get key() { try { return localStorage.getItem(STORE) || ""; } catch (e) { return ""; } },
    set key(v) {
      try {
        v = (v || "").trim();
        if (v !== (localStorage.getItem(STORE) || "")) localStorage.removeItem(FROM); // typed in by hand
        localStorage.setItem(STORE, v);
      } catch (e) { /* noop */ }
    },
    get fromShell() { try { return localStorage.getItem(FROM) === "dsxiv"; } catch (e) { return false; } },
    // true once the bridge has answered 401: the key is missing or wrong
    unauthorized: false,
    onUnauthorized(fn) { listeners.push(fn); },
    markUnauthorized() {
      if (api.unauthorized) return;
      api.unauthorized = true;
      listeners.forEach((fn) => { try { fn(); } catch (e) { /* noop */ } });
    },
    withKey(url) {
      const k = api.key;
      if (!k) return url;
      return url + (url.indexOf("?") >= 0 ? "&" : "?") + "key=" + encodeURIComponent(k);
    },
  };
  window.TxAuth = api;

  // Game icons. The plugin serves the game's own high-resolution copies (80 px) at
  // /icon/NNNNNN.png; XIVAPI's 40 px copies are the fallback (offline demo, older plugin).
  function pluginOrigin() {
    let ws = "";
    try { ws = localStorage.getItem("wsUrl") || ""; } catch (e) { /* noop */ }
    const m = /^(wss?):\/\/([^/?#]+)/i.exec(ws);
    if (m) return (m[1].toLowerCase() === "wss" ? "https://" : "http://") + m[2];
    return /^https?:$/.test(location.protocol) ? location.origin : "";
  }
  const pad6 = (id) => String(id | 0).padStart(6, "0");
  window.TxIcon = {
    xivapi(id) { const n = pad6(id); return "https://xivapi.com/i/" + n.slice(0, 3) + "000/" + n + ".png"; },
    url(id) {
      id = id | 0;
      if (id <= 0) return "";
      const o = pluginOrigin();
      return o ? o + "/icon/" + pad6(id) + ".png" : window.TxIcon.xivapi(id);
    },
    // For an <img> onerror: switch a plugin icon to XIVAPI once. True if it did (so the
    // caller's own "no icon" handling should wait for the second try).
    retry(img) {
      const m = /\/icon\/(\d{6})\.png$/.exec(img.src || "");
      if (!m || img.dataset.icoRetry) return false;
      img.dataset.icoRetry = "1";
      img.src = window.TxIcon.xivapi(+m[1]);
      return true;
    },
  };

  window.apiFetch = function (path, opts) {
    opts = Object.assign({}, opts || {});
    opts.headers = Object.assign({}, opts.headers || {}, { "X-Companion-Key": api.key });
    return fetch(path, opts).then((r) => {
      if (r.status === 401) api.markUnauthorized();
      else if (r.ok) api.unauthorized = false;
      return r;
    });
  };
})();
