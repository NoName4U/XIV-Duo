// Colour theme: "oled" (pure black, default), "crystal" (blue) or "light".
// Loaded in <head> so the right colours are there before the first paint.
(function () {
  "use strict";
  const KEY = "theme";
  const THEMES = ["oled", "crystal", "light"];
  const BAR = { oled: "#000000", crystal: "#0a0e15", light: "#f2f4f8" }; // browser / status bar colour

  function get() {
    const v = localStorage.getItem(KEY);
    return THEMES.indexOf(v) >= 0 ? v : "oled";
  }
  function apply(v) {
    document.documentElement.setAttribute("data-theme", v);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", BAR[v]);
  }
  window.TxTheme = {
    list: THEMES,
    get,
    set(v) { if (THEMES.indexOf(v) < 0) return; localStorage.setItem(KEY, v); apply(v); },
  };
  apply(get());
})();
