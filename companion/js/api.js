// Pairing key + authenticated fetch. Loaded first so every module can use window.apiFetch.
// The bridge rejects /api/* and /ws without the key (see BridgeServer.IsAuthorized).
(function () {
  "use strict";
  const STORE = "accessKey";

  // "?key=..." (the link /xivduo prints) pairs this device once, then is removed from the URL
  // so it doesn't linger in history or get bookmarked.
  try {
    const params = new URLSearchParams(location.search);
    const fromUrl = (params.get("key") || "").trim();
    if (fromUrl) {
      localStorage.setItem(STORE, fromUrl);
      params.delete("key");
      const rest = params.toString();
      history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    }
  } catch (e) { /* noop */ }

  const listeners = [];
  const api = {
    get key() { try { return localStorage.getItem(STORE) || ""; } catch (e) { return ""; } },
    set key(v) { try { localStorage.setItem(STORE, (v || "").trim()); } catch (e) { /* noop */ } },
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
