// Emotes: your unlocked emotes from the game (GET /api/emotes), by the game's categories, with
// your in-game favourites and recent ones. A tap does the emote: it sends its text command
// ("/bow"), the same as typing it. "Silent" adds "motion" (the emote without its chat message).
// Long-press (or right-click) stars an emote here, on top of the game's own favourites.
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  const STAR_KEY = "emote.stars", CAT_KEY = "emote.cat", SILENT_KEY = "emote.silent";

  // demo: a sample of the game's emotes (icons come from XIVAPI in a browser)
  const DEMO = (function () {
    const g = ["Bow", "Wave", "Cheer", "Dance", "Clap", "Doze", "Beckon", "Point", "Salute", "Thumbs Up", "Kneel", "Sit",
      "Ground Sit", "Lean", "Blow Kiss", "Hug", "Pet", "Rally", "Victory Pose", "Joy", "Psych", "Stretch", "Cross Arms", "Comfort"];
    const s = ["Air Quotes", "Step Dance", "Harvest Dance", "Ball Dance", "Manderville Dance", "Gratuity", "Draw Weapon", "Lali Ho"];
    const e = ["Smile", "Grin", "Pout", "Frighten", "Shocked", "Annoyed", "Furious", "Huh"];
    const list = [];
    let id = 1;
    [[g, 1], [s, 2], [e, 3]].forEach(([names, cat]) => names.forEach((n) => {
      list.push({ id, n, ic: 64000 + id, cat, cmd: "/" + n.toLowerCase().replace(/[^a-z]/g, "") });
      id++;
    }));
    return { emotes: list, cats: [{ id: 1, n: "General" }, { id: 2, n: "Special" }, { id: 3, n: "Expressions" }], fav: [1, 2, 4, 26], recent: [3, 2] };
  })();

  let data = null;           // the last list from the plugin
  let loading = false;
  let cat = localStorage.getItem(CAT_KEY) || "fav";
  const stars = new Set((() => { try { return JSON.parse(localStorage.getItem(STAR_KEY) || "[]"); } catch (e) { return []; } })());

  function saveStars() { try { localStorage.setItem(STAR_KEY, JSON.stringify([...stars])); } catch (e) { /* noop */ } }
  function status(msg) { $("emote-status").textContent = msg || ""; }

  function favIds() {
    const s = new Set((data && data.fav) || []);
    stars.forEach((id) => s.add(id));
    return s;
  }

  function load() {
    if (window.__txDemo) { data = DEMO; paint(); return; }
    if (loading) return;
    loading = true;
    if (!data) $("emote-grid").innerHTML = `<div class="emo-empty dim">${esc(T("emote.loading"))}</div>`;
    // the plugin reads the list on the game thread when asked: ask, then ask again for the fresh one
    const get = () => window.apiFetch("/api/emotes").then((r) => (r.ok ? r.json() : null));
    get().then((d) => {
      if (d && Array.isArray(d.emotes) && d.emotes.length) { data = d; paint(); }
      return new Promise((res) => setTimeout(res, 450)).then(get);
    }).then((d) => {
      if (d && Array.isArray(d.emotes)) data = d;
      paint();
    }).catch(() => { if (!data) paint(); }).finally(() => { loading = false; });
  }

  function chips() {
    const list = [];
    if (favIds().size) list.push(["fav", "★ " + T("emote.fav")]);
    if (data && data.recent && data.recent.length) list.push(["recent", T("emote.recent")]);
    ((data && data.cats) || []).forEach((c) => list.push([String(c.id), c.n || "?"]));
    list.push(["all", T("emote.all")]);
    return list;
  }

  function paint() {
    const grid = $("emote-grid");
    if (!data || !Array.isArray(data.emotes) || !data.emotes.length) {
      $("emote-cats").innerHTML = "";
      grid.innerHTML = `<div class="emo-empty dim">${esc(T("emote.unavailable"))}</div>`;
      return;
    }
    const cs = chips();
    if (!cs.some(([k]) => k === cat)) cat = cs[0][0];
    const q = norm($("emote-search").value.trim());
    $("emote-cats").innerHTML = cs.map(([k, n]) =>
      `<button type="button" class="emo-cat${!q && k === cat ? " active" : ""}" data-cat="${esc(k)}" role="tab">${esc(n)}</button>`).join("");

    const byId = new Map(data.emotes.map((e) => [e.id, e]));
    const fav = favIds();
    let shown;
    if (q) shown = data.emotes.filter((e) => norm(e.n + " " + e.cmd).indexOf(q) >= 0);
    else if (cat === "fav") shown = [...fav].map((id) => byId.get(id)).filter(Boolean);
    else if (cat === "recent") shown = (data.recent || []).map((id) => byId.get(id)).filter(Boolean);
    else if (cat === "all") shown = data.emotes.slice().sort((a, b) => a.n.localeCompare(b.n));
    else shown = data.emotes.filter((e) => String(e.cat) === cat);

    if (!shown.length) { grid.innerHTML = `<div class="emo-empty dim">${esc(T("emote.none"))}</div>`; return; }
    grid.innerHTML = shown.map((e) => {
      const ph = esc((e.n || "?").slice(0, 2));
      return `<button type="button" class="emo" data-id="${e.id}" title="${esc(e.cmd)}">` +
        (fav.has(e.id) ? '<i class="emo-star">★</i>' : "") +
        `<img src="${window.TxIcon.url(e.ic)}" alt="" draggable="false" onerror="TxIcon.retry(this)||this.classList.add('gone')"><span class="emo-ph">${ph}</span>` +
        `<span class="emo-n">${esc(e.n)}</span></button>`;
    }).join("");
  }

  function doEmote(id, el) {
    const e = data && data.emotes.find((x) => x.id === id);
    if (!e) return;
    const cmd = e.cmd + ($("emote-silent").checked ? " motion" : "");
    if (navigator.vibrate) try { navigator.vibrate(10); } catch (err) { /* noop */ }
    el.classList.add("sent");
    setTimeout(() => el.classList.remove("sent"), 450);
    status(cmd);
    clearTimeout(doEmote.t);
    doEmote.t = setTimeout(() => status(""), 1800);
    if (window.__txDemo) return;
    window.apiFetch("/api/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "command", cmd }) })
      .then((r) => { if (!r.ok) status(T("emote.failed")); })
      .catch(() => status(T("emote.failed")));
  }

  function toggleStar(id) {
    if (stars.has(id)) stars.delete(id); else stars.add(id);
    saveStars();
    if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) { /* noop */ }
    status(T(stars.has(id) ? "emote.starred" : "emote.unstarred"));
    paint();
  }

  // ---- wiring ----
  $("emote-silent").checked = localStorage.getItem(SILENT_KEY) === "1";
  $("emote-silent").addEventListener("change", () => localStorage.setItem(SILENT_KEY, $("emote-silent").checked ? "1" : "0"));
  $("emote-search").addEventListener("input", paint);
  $("emote-cats").addEventListener("click", (ev) => {
    const b = ev.target.closest(".emo-cat");
    if (!b) return;
    cat = b.dataset.cat;
    localStorage.setItem(CAT_KEY, cat);
    $("emote-search").value = "";
    paint();
  });

  // tap = emote; long-press / right-click = star
  let press = null;
  const grid = $("emote-grid");
  grid.addEventListener("pointerdown", (ev) => {
    const b = ev.target.closest(".emo");
    if (!b || ev.button > 0) return;
    press = { b, x: ev.clientX, y: ev.clientY, long: false, t: setTimeout(() => { if (press) { press.long = true; toggleStar(+b.dataset.id); } }, 550) };
  });
  grid.addEventListener("pointermove", (ev) => {
    if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 16) { clearTimeout(press.t); press = null; }
  });
  const cancel = () => { if (press) { clearTimeout(press.t); press = null; } };
  grid.addEventListener("pointercancel", cancel);
  grid.addEventListener("pointerleave", cancel);
  grid.addEventListener("pointerup", (ev) => {
    if (!press) return;
    clearTimeout(press.t);
    const p = press;
    press = null;
    if (!p.long && ev.target.closest(".emo") === p.b) doEmote(+p.b.dataset.id, p.b);
  });
  grid.addEventListener("click", (ev) => { if (ev.detail === 0) { const b = ev.target.closest(".emo"); if (b) doEmote(+b.dataset.id, b); } }); // keyboard
  grid.addEventListener("contextmenu", (ev) => {
    const b = ev.target.closest(".emo");
    if (!b) return;
    ev.preventDefault();
    toggleStar(+b.dataset.id);
  });

  // load when the tab opens (phone tab or More menu)
  new MutationObserver(() => { if ($("tab-emote").classList.contains("active")) load(); })
    .observe($("tab-emote"), { attributes: true, attributeFilter: ["class"] });
  if (window.I18N) window.I18N.onChange(() => { if (data) paint(); });

  // on a big screen the widget is always showing: wide.js asks once it's placed
  window.Emotes = { load, ensure() { if (!data && !loading) load(); } };
})();
