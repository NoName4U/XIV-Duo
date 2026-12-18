// Colour theme: "oled" (pure black, default), "crystal" (blue), "light" or "dsxiv" (DS-XIV's navy
// and plum, glass cards, teal accent), and the map style. Inside DS-XIV (shell.js) the theme is
// kept apart and starts from DS-XIV's own theme ("oled" there stays OLED, anything else is "dsxiv"),
// so the app's own theme stays as you set it.
// Loaded in <head> after shell.js, so the right colours are there before the first paint.
(function () {
  "use strict";
  const inShell = !!(window.TxShell && window.TxShell.on);
  const KEY = inShell ? "theme.shell" : "theme";
  const THEMES = ["oled", "crystal", "light", "dsxiv"];
  const BAR = { oled: "#000000", crystal: "#0a0e15", light: "#f2f4f8", dsxiv: "#121624" }; // browser / status bar colour

  function get() {
    const v = localStorage.getItem(KEY);
    if (THEMES.indexOf(v) >= 0) return v;
    return inShell && window.TxShell.theme !== "oled" ? "dsxiv" : "oled";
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

  // Size of everything (text, buttons, hotbar): CSS zoom on the page. The body's height and width are
  // divided by it (app.css, --ui-zoom) so the page still fills the screen exactly.
  const SCALE_KEY = "uiScale";
  const getScale = () => { const v = parseFloat(localStorage.getItem(SCALE_KEY)); return v >= 0.8 && v <= 1.4 ? v : 1; };
  function applyScale(v) {
    const r = document.documentElement;
    r.style.zoom = v === 1 ? "" : String(v);
    r.style.setProperty("--ui-zoom", String(v));
    window.dispatchEvent(new Event("resize")); // the hotbar and map re-measure
  }

  // how many screen pixels one page pixel is (Settings → Size), measured, so it's right whatever the
  // browser does with zoom: pointer positions and rects are in screen pixels, styles in page pixels
  window.TxZoom = (el) => {
    el = el || document.body;
    const w = el && el.offsetWidth;
    if (!w) return 1;
    const r = el.getBoundingClientRect().width / w;
    return r > 0.5 && r < 2 ? r : 1;
  };

  // "Accent follows role": the accent takes the colour of your job's role (tokens.css); ui.js sets
  // data-role on <html> from your job
  const ROLE_KEY = "roleAccent";
  const getRoleAccent = () => localStorage.getItem(ROLE_KEY) === "1";
  const applyRoleAccent = (on) => document.documentElement.toggleAttribute("data-role-accent", on);

  window.TxTheme = {
    list: THEMES,
    get,
    set(v) { if (THEMES.indexOf(v) < 0) return; localStorage.setItem(KEY, v); apply(v); },
    maps: MAPS,
    getMap,
    setMap(v) { if (MAPS.indexOf(v) < 0) return; localStorage.setItem(MAP_KEY, v); applyMap(v); },
    getScale,
    getRoleAccent,
    setRoleAccent(on) { localStorage.setItem(ROLE_KEY, on ? "1" : "0"); applyRoleAccent(!!on); },
    setScale(v) { v = Math.round(Math.max(0.8, Math.min(1.4, v)) * 20) / 20; localStorage.setItem(SCALE_KEY, String(v)); applyScale(v); },
  };
  applyScale(getScale());
  apply(get());
  applyMap(getMap());
  applyRoleAccent(getRoleAccent());
})();
