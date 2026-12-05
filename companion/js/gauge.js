// Job gauge: the current job's gauge (Black Mage's Elemental Gauge, Paladin's Oath Gauge, ...)
// drawn above the game hotbar from the snapshot's "gauge": {job, parts:[...]}. The plugin
// decides what each job shows; this file only draws the kinds of part it sends:
// pips (stacks), bar (a filling gauge), timer (seconds left), flag (ready / active) and text.
(function () {
  "use strict";
  const KEY = "xhb.gauge.v1";
  const COLORS = {
    fire: "#ff6a3d", ice: "#5cc0ff", heart: "#a9dcff", poly: "#c08cff", paradox: "#ffe08a",
    oath: "#7fb6ff", beast: "#ff8a4c", blood: "#e0475e", dark: "#a86bff", ammo: "#f0c05a",
    lily: "#8fd8ff", bloodlily: "#ff5c7a", aether: "#62d6a8", fairy: "#b5f0c8", card: "#f0d78c",
    adder: "#6fd0ff", sting: "#ff7a9c", chakra: "#ffd04a", fury: "#ffa75a", eye: "#e0505a",
    ninki: "#c47cff", kaze: "#7fd0ff", setsu: "#8fd8ff", getsu: "#9a8cff", ka: "#ff7a5c",
    kenki: "#ff8a5c", soul: "#ff5c8a", shroud: "#5cf0d0", void: "#9a7cff", coil: "#ff6a5c",
    offering: "#ffb25c", tribute: "#b47cff", song: "#9ee870", voice: "#c8f07a", heat: "#ff8a3d",
    battery: "#5cc0ff", feather: "#f0b8ff", esprit: "#ff9ccf", smn: "#7fe0b8", ifrit: "#ff6a3d",
    titan: "#e0b060", garuda: "#7fe08a", white: "#f2f2f8", black: "#9c7cff", manastack: "#ff6a8a",
    palette: "#ffd75c", paint: "#8fb0ff",
  };
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // drawn in two places: above the game hotbar (#job-gauge) and above the custom bar (#hb-gauge)
  const SPOTS = ["job-gauge", "hb-gauge"];
  const last = new WeakMap(); // element -> html it shows

  const enabled = () => localStorage.getItem(KEY) !== "off";

  function part(p) {
    const c = COLORS[p.c] || "var(--accent)";
    const head = '<span class="jg-label">' + esc(p.label) + "</span>";
    let body = "";
    if (p.k === "pips") {
      const max = Math.min(10, Math.max(1, p.max | 0)), n = Math.min(max, p.n | 0);
      for (let i = 0; i < max; i++) body += '<i class="jg-pip' + (i < n ? " on" : "") + '"></i>';
      body = '<span class="jg-pips">' + body + "</span>";
    } else if (p.k === "bar" || p.k === "timer") {
      const pct = Math.max(0, Math.min(100, (p.v / (p.max || 1)) * 100));
      const num = p.k === "timer" ? (p.v > 0 ? (p.v < 10 ? p.v.toFixed(1) : Math.ceil(p.v)) + "s" : "—") : String(p.v | 0);
      body = '<span class="jg-bar' + (p.k === "timer" ? " timer" : "") + '"><i style="width:' + pct.toFixed(1) + '%"></i></span>' +
        '<span class="jg-num">' + num + "</span>";
    } else if (p.k === "flag") {
      return '<div class="jg-part jg-flag' + (p.on ? " on" : "") + '" style="--g:' + c + '">' + esc(p.label) + "</div>";
    } else if (p.k === "text") {
      body = '<span class="jg-text">' + esc(p.v) + "</span>";
    }
    return '<div class="jg-part jg-k-' + p.k + '" style="--g:' + c + '">' + head + '<span class="jg-row">' + body + "</span></div>";
  }

  // draw (or clear) the gauge in each spot that exists
  function paint() {
    const s = window.__txState;
    const g = enabled() && s && s.loggedIn && s.gauge && Array.isArray(s.gauge.parts) && s.gauge.parts.length ? s.gauge : null;
    const html = g ? g.parts.map(part).join("") : "";
    let reshaped = false;
    SPOTS.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const prev = last.get(el);
      if (prev === html) return;
      if (prev !== undefined && shape(prev) !== shape(html)) reshaped = true;
      last.set(el, html);
      el.innerHTML = html;
      el.classList.toggle("hidden", !g);
    });
    // the hotbar below measures the space it has: tell it when the gauge appears, goes or
    // changes what it shows (not on every value change)
    if (reshaped) window.dispatchEvent(new Event("resize"));
  }
  // what the gauge looks like, without the values
  const shape = (html) => html.replace(/style="width:[^"]*"|<span class="jg-num">[^<]*<\/span>|jg-pip on|jg-flag on|<span class="jg-text">[^<]*<\/span>/g, "");

  window.JobGauge = {
    paint,
    get enabled() { return enabled(); },
    set(on) { localStorage.setItem(KEY, on ? "on" : "off"); paint(); window.dispatchEvent(new Event("resize")); },
  };
  setInterval(paint, 100);
})();
