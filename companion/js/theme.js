// Colour theme: "oled" (pure black, default), "crystal" (blue) or "light", and the map style.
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
  // Map style: "normal" (the game's light paper map) or "dark" (the same map, darkened)
  const MAP_KEY = "mapStyle";
  const MAPS = ["normal", "dark"];
  const getMap = () => (localStorage.getItem(MAP_KEY) === "dark" ? "dark" : "normal");
  const applyMap = (v) => document.documentElement.setAttribute("data-map", v);

  window.TxTheme = {
    list: THEMES,
    get,
    set(v) { if (THEMES.indexOf(v) < 0) return; localStorage.setItem(KEY, v); apply(v); },
    maps: MAPS,
    getMap,
    setMap(v) { if (MAPS.indexOf(v) < 0) return; localStorage.setItem(MAP_KEY, v); applyMap(v); },
  };
  apply(get());
  applyMap(getMap());
})();
