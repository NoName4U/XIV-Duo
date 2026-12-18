// Backup (one file with every setting and custom hotbar) and the offline view (the last state seen,
// kept so the screen isn't blank when the game or the PC goes away). Loaded first, in <head>:
// the Android offline view copies the saved settings into this page's storage before anything reads them.
(function () {
  "use strict";
  // never in a backup: the pairing key and the endpoint belong to this device, the rest is cache/state
  const SKIP = ["accessKey", "accessKeyFrom", "wsUrl", "demo", "txmap.v1", "lastState.v1"];
  const STATE_KEY = "lastState.v1";

  function collect() {
    const data = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && SKIP.indexOf(k) < 0) data[k] = localStorage.getItem(k);
      }
    } catch (e) { /* noop */ }
    return data;
  }

  // writes the keys of a backup; returns how many were written, or -1 when it isn't one
  function restore(obj, replace) {
    if (!obj || obj.app !== "xivduo" || typeof obj.data !== "object" || !obj.data) return -1;
    let n = 0;
    try {
      if (replace) Object.keys(collect()).forEach((k) => localStorage.removeItem(k));
      for (const k of Object.keys(obj.data)) {
        if (SKIP.indexOf(k) >= 0 || typeof obj.data[k] !== "string") continue;
        localStorage.setItem(k, obj.data[k]);
        n++;
      }
    } catch (e) { /* storage full or blocked */ }
    return n;
  }

  window.TxBackup = {
    make() { return { app: "xivduo", v: 1, at: new Date().toISOString(), data: collect() }; },
    restore,
  };

  // ---- offline view ----
  const native = () => window.DuoNative && typeof window.DuoNative.saveState === "function";
  const forced = /[?&]offline\b/.test(location.search); // the Android app's bundled copy, PC unreachable
  let saved = null;
  try {
    if (window.DuoNative && window.DuoNative.lastState) {
      // Android app: the snapshot lives in the app, shared by the PC's page and the bundled copy
      saved = JSON.parse(window.DuoNative.lastState() || "null");
      if (forced && saved && saved.prefs) restore({ app: "xivduo", data: saved.prefs }, false);
    } else {
      saved = JSON.parse(localStorage.getItem(STATE_KEY) || "null");
    }
  } catch (e) { saved = null; }
  if (saved && (!saved.state || typeof saved.at !== "number")) saved = null;

  let lastSave = 0;
  window.TxOffline = {
    forced,
    saved, // { at, state, hotbars } or null
    hotbars: saved && saved.hotbars ? saved.hotbars : null, // the game hotbar layout (GET /api/hotbars)
    // called with each live snapshot; written at most every 10 s
    save(state) {
      const now = Date.now();
      if (now - lastSave < 10000 || !state || !state.loggedIn) return;
      lastSave = now;
      const rec = { at: now, state, hotbars: this.hotbars };
      try {
        if (native()) {
          rec.prefs = collect(); // the bundled offline copy has its own storage, so it needs the settings too
          window.DuoNative.saveState(JSON.stringify(rec));
        } else {
          localStorage.setItem(STATE_KEY, JSON.stringify(rec));
        }
      } catch (e) { /* noop */ }
      this.saved = { at: now, state: null };
    },
    lastAt() { return this.saved ? this.saved.at : 0; },
  };
})();
