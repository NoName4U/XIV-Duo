// Custom touch hotbar: a 2x2 / 3x3 / 4x4 / 8x4 grid of your own buttons, one layout per job.
// Drag to move buttons (edit mode only), long-press for a slot's name; a tap runs it in game.
// POST /api/command accepts only type command | skill | sequence.
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const JOBS_KEY = "hotbar.jobs.v2";// { "<jobId>": {slots:[...], preset}, "0": {...} }
  const GRID_KEY = "hotbar.grid.v1";// grid size used for new layouts
  const MAX_SLOTS = 32; // the biggest grid (32, like the controller); slots past the current grid size are kept
  const PRESETS = {
    "2x2": { c: 2, r: 2, label: "2×2", n: 4 },
    "3x3": { c: 3, r: 3, label: "3×3", n: 9 },
    "4x4": { c: 4, r: 4, label: "4×4", n: 16 },
    // 32 slots: 8 across x 4 down on a wide screen, 4 across x 8 down on a tall one
    // (key "pad" kept so a layout saved with it in v0.16.1 still loads)
    "pad": { c: 8, r: 4, label: "8×4", n: 32, flip: true },
  };

  const wrap = $("hotbar-wrap");
  let grid = null; // created inside build(); never look it up before then

  let slots = new Array(MAX_SLOTS).fill(null); // the slots of the layout in use
  let editMode = false;
  let editIdx = -1;
  let selSkill = null;
  let blockClick = false;
  let ttOpen = false;
  let ttTimer = null;
  let ttSuppressUntil = 0; // ignores the tap that closes the tooltip
  let toastTimer = null;

  // cooldowns: the last value drawn per slot, so the DOM is only touched on a change
  const cdLast = new Map(); // idx => { pct: number, active: boolean }
  const cdWatch = new Map(); // actionId => { r, since }: spots a cooldown that stopped updating

  // Is the snapshot fresh? The WebSocket can die without onclose (suspended WebView) and leave a
  // cooldown stuck at ~1 s forever; a stale snapshot's cooldowns are ignored.
  function stateFresh() {
    return !!window.__txStateAt && (Date.now() - window.__txStateAt) < 2500;
  }

  // Remaining recast for an action that can be trusted: null when there is none.
  function cooldownInfo(actionId) {
    if (!stateFresh()) return null;
    const st = window.__txState;
    const c = st && st.cooldowns ? st.cooldowns[String(actionId)] : null;
    if (!c || !(c.r > 0) || !(c.t > 0)) return null;
    const key = String(actionId);
    const now = Date.now();
    const w = cdWatch.get(key);
    if (!w || Math.abs(w.r - c.r) > 0.01) { cdWatch.set(key, { r: c.r, since: now }); return { r: c.r, t: c.t }; }
    if (now - w.since > 3000) return null; // value hasn't moved for 3 s: a stuck entry, ignore it
    return { r: c.r, t: c.t };
  }

  // one layout per job: key = String(player.jobId), or "0" (not logged in / no job)
  const buckets = new Map();
  let currentJobKey = "0"; // key of the layout in use
  let gridPreset = "3x3";  // grid size of the layout in use
  let lastJobKey = null;   // last key seen (spots a job change)

  const TOOLTIP_MS = 400; // hold still this long before the tooltip shows (outside edit mode)
  const DRAG_THRESHOLD = 8; // px of movement that starts a drag (edit mode only)

  // One interaction at a time (press / tooltip / drag / tap)
  let pi = null; // {idx, el, s, x, y, armed, holdArmed, moved, tooltipShown, dragging, src, ghost, overEl, timer, touchId}

  function padToMax(d) {
    const a = d.slice(0, MAX_SLOTS);
    while (a.length < MAX_SLOTS) a.push(null);
    return a;
  }
  // ---------- storage (one layout per job) ----------
  // Layout key: String(player.jobId) for a real job (> 0),
  // otherwise "0" (shared: not logged in, or no job yet).
  function jobKeyOf(state) {
    const p = state && state.player;
    const jid = p && typeof p.jobId === "number" ? p.jobId : null;
    return (jid != null && jid > 0) ? String(jid) : "0";
  }
  function loadJobs() {
    try {
      const o = JSON.parse(localStorage.getItem(JOBS_KEY) || "null");
      if (o && typeof o === "object" && !Array.isArray(o))
        return new Map(Object.entries(o));
    } catch (e) { /* noop */ }
    return new Map();
  }
  function saveJobs() {
    localStorage.setItem(JOBS_KEY, JSON.stringify(Object.fromEntries(buckets)));
  }
  function bucketOf(key) {
    const b = buckets.get(key);
    return b && Array.isArray(b.slots) ? b : null;
  }
  function defaultPreset() {
    const g = localStorage.getItem(GRID_KEY);
    // a saved size that no longer exists (e.g. the old 4x2 / 4x3) -> 3x3;
    // slots past the grid size stay saved in the layout, just not shown
    return PRESETS[g] ? g : "3x3";
  }
  function enterBucket(key) {
    // make layout `key` the current one (creates an empty one if needed)
    const b = bucketOf(key);
    if (b) {
      slots = padToMax(b.slots.slice());
      gridPreset = b.preset && PRESETS[b.preset] ? b.preset : defaultPreset();
    } else {
      slots = new Array(MAX_SLOTS).fill(null);
      gridPreset = defaultPreset();
    }
    buckets.set(key, { slots: padToMax(slots.slice()), preset: gridPreset });
    currentJobKey = key;
  }
  function persistCurrent() {
    // save the layout in use (before a job change and after every edit)
    buckets.set(currentJobKey, { slots: padToMax(slots.slice()), preset: gridPreset });
    saveJobs();
  }
  function save() { persistCurrent(); }
  function gridTotal() { const p = PRESETS[gridPreset]; return p.c * p.r; }

  const skillIconUrl = (icon) => window.TxIcon.url(icon); // HD from the plugin, XIVAPI fallback

  function build() {
    wrap.innerHTML = `
      <div id="hb-gauge" class="hidden"></div>
      <div id="hotbar-grid"></div>
      <button id="hb-gear" type="button" aria-label="${T("hb.tools.aria")}">⚙️</button>
      <button id="hb-split" type="button" aria-label="${T("hb.split.aria")}">◫</button>
      <div id="hb-toast" class="hidden"></div>
      <div id="hb-editor" class="hidden"></div>
      <div id="hb-confirm" class="hidden"></div>
      <div id="hb-tooltip" class="hidden">
        <div class="hb-tooltip-card">
          <div id="hb-tt-name" class="hb-tt-name"></div>
          <div id="hb-tt-desc" class="hb-tt-desc hidden"></div>
          <div id="hb-tt-id" class="hb-tt-id"></div>
        </div>
      </div>`;
    grid = $("hotbar-grid");
    renderGrid();
    if (window.JobGauge) window.JobGauge.paint();
    $("hb-gear").onclick = openTools;
    $("hb-split").onclick = toggleSplit;

    // follow the finger even when it leaves the slot
    document.addEventListener("pointermove", onGlobalMove);
    document.addEventListener("pointerup", onGlobalUp);
    document.addEventListener("pointercancel", onGlobalUp);
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd);
    document.addEventListener("touchcancel", onTouchCancel);

    // WebView: a long-press must not open the browser's context menu (it kills the drag)
    wrap.addEventListener("contextmenu", (e) => e.preventDefault());

    // a tap anywhere closes the tooltip; the tap that closes it doesn't press what it touched (like FFXIV)
    document.addEventListener("pointerdown", (e) => {
      if (!ttOpen) return;
      hideTooltip();
      ttSuppressUntil = Date.now() + 600;
    }, true);
  }

  function renderGrid() {
    cdLast.clear(); // slots recreated: redraw the cooldown overlays
    grid.innerHTML = ""; // always start empty: renderGrid redraws from scratch
    const p = PRESETS[gridPreset];
    shapeGrid();
    grid.className = (editMode ? "editing" : "") + (p.n > 16 ? " dense" : "");
    const total = gridTotal();
    for (let i = 0; i < total; i++) {
      const s = slots[i];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "hb-slot" + (s ? "" : " empty");
      b.dataset.index = i;
      const cdHtml = s && s.kind === "skill"
        ? `<div class="hb-cd hidden"><div class="hb-cd-fill"></div><div class="hb-cd-txt"></div></div>`
        : "";
      b.innerHTML = s
        ? `<span class="hb-ico-wrap">${slotIconHtml(s)}</span><span class="hb-name">${esc(s.name || T("hb.slot"))}</span>${cdHtml}`
        : `<span class="hb-ico empty">+</span>`;
      setupSlot(b, s, i);
      grid.appendChild(b);
    }
  }

  // columns x rows for the current size; the 32-slot grid turns on its side on a tall screen
  function shapeGrid() {
    const p = PRESETS[gridPreset];
    let c = p.c, r = p.r;
    const w = wrap.clientWidth || window.innerWidth, h = wrap.clientHeight || window.innerHeight;
    if (p.flip && h > w) { c = p.r; r = p.c; }
    grid.style.gridTemplateColumns = `repeat(${c}, 1fr)`;
    grid.style.gridTemplateRows = `repeat(${r}, 1fr)`;
  }
  // the hotbar area changes shape with the window, split view and tab switches
  if (window.ResizeObserver) new ResizeObserver(() => { if (grid) shapeGrid(); }).observe(wrap);
  else window.addEventListener("resize", () => { if (grid) shapeGrid(); });

  function slotIconHtml(s) {
    if (s.kind === "skill" && s.actionIcon != null) {
      const url = skillIconUrl(s.actionIcon);
      return `<img class="hb-ico-img" src="${url}" onerror="TxIcon.retry(this)||this.closest('.hb-ico-wrap').classList.add('ico-bad')"><span class="hb-ico hb-ico-fb">${esc(s.icon || "✦")}</span>`;
    }
    return `<span class="hb-ico">${esc(s.icon || (s.kind === "skill" ? "✦" : "#"))}</span>`;
  }

  // ---- tooltip (one, reused) ----
  // a 400 ms long-press opens it; it stays open until the screen is touched again.
  // desktop: hover opens, mouse leave closes.
  function showTooltip(name, desc, idLine) {
    const tt = $("hb-tooltip");
    const nameEl = $("hb-tt-name"), descEl = $("hb-tt-desc"), idEl = $("hb-tt-id");
    nameEl.textContent = esc(name || "");
    if (desc) { descEl.textContent = esc(desc); descEl.classList.remove("hidden"); }
    else descEl.classList.add("hidden");
    idEl.textContent = idLine || "";
    if (tt) tt.classList.remove("hidden");
    ttOpen = true;
    window.haptic?.(15); // long: tooltip opened by a long-press
    clearTimeout(ttTimer); ttTimer = null; // no auto-close
  }
  function hideTooltip() { clearTimeout(ttTimer); ttTimer = null; const tt = $("hb-tooltip"); if (tt) tt.classList.add("hidden"); ttOpen = false; }

  function showSlotTooltip(s) {
    let name = s.name || "", desc = "", idLine = "";
    if (s.kind === "skill") {
      idLine = T("hb.tooltip.actionId") + ": " + s.actionId;
      const cat = catalogItem(s.actionId);
      if (cat) { desc = cat.desc || ""; if (!s.name) name = cat.name; }
    }
    showTooltip(name, desc, idLine);
  }

  // ---- slot press handling ----
  // TOUCH (WebView): hold 400 ms still on a filled slot -> tooltip (in both modes).
  // Moving more than TOUCH_SLOP (16 px): edit mode + filled slot -> drag right away (an open tooltip gives way);
  // otherwise nothing (the tab doesn't scroll). A short tap (<= slop) -> edit mode ? open the editor : run it.
  // Finger jitter never swallows a tap (a generous limit, plus a safety net in touchend).
  // MOUSE (pointer events): drag by moving > 8 px in edit mode; tooltip by holding outside edit mode.
  const TOUCH_SLOP = 16; // px: more than a real finger's jitter on a touch screen
  function setupSlot(b, s, i) {
    b.addEventListener("touchstart", (ev) => startTouch(ev, b, s, i), { passive: true });
    b.addEventListener("pointerdown", (ev) => { if (ev.pointerType === "mouse") startPress(ev, b, s, i); });
    b.addEventListener("pointercancel", () => { if (pi && !pi.touch) cancelPress(); });
    b.addEventListener("click", (ev) => { if (blockClick) { ev.stopImmediatePropagation(); blockClick = false; } });
  }

  function makePi(i, el, s, x, y, isTouch) {
    return { idx: i, el, s, x, y, touch: isTouch, armed: false, holdArmed: false, moved: false, tooltipShown: false, dragging: false, src: -1, ghost: null, overEl: null, timer: null, touchId: null };
  }

  function startPress(ev, b, s, i) { // mouse
    if (Date.now() < ttSuppressUntil) return;
    if (ev.button !== 0) return;
    cancelPress();
    pi = makePi(i, b, s, ev.clientX, ev.clientY, false);
    pi.timer = setTimeout(() => {
      if (!pi) return;
      pi.timer = null;
      if (s && !editMode) { pi.armed = true; showSlotTooltip(s); pi.tooltipShown = true; }
      else if (editMode && s) pi.el.classList.add("hb-dragging");
    }, TOOLTIP_MS);
  }

  function startTouch(ev, b, s, i) { // touch
    if (Date.now() < ttSuppressUntil) return;
    cancelPress();
    const t = ev.changedTouches[0];
    pi = makePi(i, b, s, t.clientX, t.clientY, true);
    pi.touchId = t.identifier;
    pi.t0 = Date.now(); pi.maxDist = 0;
    if (s) {
      // holding still opens the tooltip in both modes (in edit mode, moving afterwards still drags)
      pi.timer = setTimeout(() => {
        if (!pi) return;
        pi.holdArmed = true; pi.timer = null;
        showSlotTooltip(pi.s); pi.tooltipShown = true;
      }, TOOLTIP_MS);
    }
  }

  function cancelPress() {
    if (!pi) return;
    clearTimeout(pi.timer); pi.timer = null;
    endDragVisuals();
    pi = null;
  }

  function endDragVisuals() {
    if (!pi) return;
    if (pi.ghost) { pi.ghost.remove(); pi.ghost = null; }
    if (pi.overEl) { pi.overEl.classList.remove("hb-drag-over"); pi.overEl = null; }
    if (pi.el) pi.el.classList.remove("hb-dragging");
  }

  // MOUSE (pointer events)
  function onGlobalMove(ev) {
    if (!pi || pi.touch) return;
    if (pi.dragging) { placeGhost(ev); updateDragOver(ev); return; }
    if (pi.armed) return; // tooltip showing: it wins, this never becomes a drag
    const dx = Math.abs(ev.clientX - pi.x), dy = Math.abs(ev.clientY - pi.y);
    if (dx > DRAG_THRESHOLD || dy > DRAG_THRESHOLD) {
      clearTimeout(pi.timer); pi.timer = null;
      pi.armed = false;
      if (editMode && pi.s) beginDrag(ev);
      else cancelPress(); // outside edit mode or on an empty slot: no drag
    }
  }

  // TOUCH: drag vs tooltip vs nothing; preventDefault only once a drag is confirmed
  function onTouchMove(ev) {
    if (!pi || !pi.touch) return;
    const t = touchById(ev.changedTouches, pi.touchId);
    if (!t) return;
    const dx = Math.abs(t.clientX - pi.x), dy = Math.abs(t.clientY - pi.y);
    const dist = Math.max(dx, dy);
    if (dist > pi.maxDist) pi.maxDist = dist;
    if (pi.dragging) { ev.preventDefault(); placeGhost(t); updateDragOver(t); return; }
    // 16 px slop: finger jitter on a touch screen neither drags nor cancels the tooltip
    if (dist <= TOUCH_SLOP) return;
    pi.moved = true;
    if (pi.timer) { clearTimeout(pi.timer); pi.timer = null; } // not shown yet: cancel the tooltip
    if (editMode && pi.s) {
      ev.preventDefault();
      if (pi.tooltipShown) hideTooltip(); // tooltip open + finger moved in edit mode: it becomes a drag
      beginDrag(t);
      return;
    }
    if (pi.tooltipShown) ev.preventDefault(); // the tooltip stays open; the gesture is ours
    // outside edit mode / empty slot: nothing (the tab doesn't scroll)
  }
  function touchById(list, id) {
    for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  }

  function beginDrag(ev) {
    pi.dragging = true;
    pi.src = pi.idx;
    pi.el.classList.add("hb-dragging");
    const s = pi.s;
    const url = s.kind === "skill" && s.actionIcon != null ? skillIconUrl(s.actionIcon) : "";
    const fb = (s.kind === "skill" && s.actionIcon == null) ? (s.icon || "✦") : "";
    const ghost = document.createElement("div");
    ghost.id = "hb-drag-ghost";
    ghost.className = "hidden";
    ghost.innerHTML = `<div class="hb-drag-card"><img class="hb-drag-img" src="${url}" onerror="TxIcon.retry(this)"${url ? "" : ' style="display:none"' }><span class="hb-drag-fb">${esc(fb)}</span><span class="hb-drag-name">${esc(s.name || T("hb.slot"))}</span></div>`;
    document.body.appendChild(ghost);
    pi.ghost = ghost;
    placeGhost(ev);
    ghost.classList.remove("hidden");
    updateDragOver(ev);
  }

  function placeGhost(ev) {
    if (!pi || !pi.ghost) return;
    const z = window.TxZoom ? window.TxZoom() : 1; // Settings → Size: screen pixels to page pixels
    pi.ghost.style.left = ev.clientX / z + "px";
    pi.ghost.style.top = ev.clientY / z + "px";
  }

  function updateDragOver(ev) {
    let target = null;
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const slotEl = el && el.closest ? el.closest(".hb-slot") : null;
    if (slotEl && slotEl.dataset.index != null) {
      const idx = +slotEl.dataset.index;
      if (idx >= 0 && idx < gridTotal()) target = slotEl;
    }
    if (pi.overEl && pi.overEl !== target) pi.overEl.classList.remove("hb-drag-over");
    pi.overEl = target;
    if (target) target.classList.add("hb-drag-over");
  }

  // MOUSE (pointer events)
  function onGlobalUp(ev) {
    if (!pi || pi.touch) return;
    if (pi.dragging) { doDrop(); cleanupPress(); return; }
    if (pi.tooltipShown) {
      blockClick = true; setTimeout(() => blockClick = false, 600);
      cleanupPress();
      return;
    }
    if (Date.now() < ttSuppressUntil) { cleanupPress(); return; }
    clearTimeout(pi.timer); pi.timer = null;
    tapSlot(pi.s, pi.idx, pi.el);
    cleanupPress();
  }

  // TOUCH
  function onTouchEnd(ev) {
    if (!pi || !pi.touch) return;
    const p = pi;
    if (p.dragging) {
      // safety net: a "drag" that barely moved was a tap with jitter
      if (p.maxDist < TOUCH_SLOP * 2 && Date.now() - p.t0 < 450) {
        cleanupPress();
        tapSlot(p.s, p.idx, p.el);
        return;
      }
      doDrop(); cleanupPress(); return;
    }
    if (Date.now() < ttSuppressUntil) { cleanupPress(); return; }
    if (p.tooltipShown) { ttSuppressUntil = Date.now() + 600; cleanupPress(); return; } // the tooltip stays open; the touch does nothing
    if (p.moved) { cleanupPress(); return; } // the finger moved without dragging: drop the gesture
    clearTimeout(p.timer); p.timer = null;
    tapSlot(p.s, p.idx, p.el);
    cleanupPress();
  }
  function onTouchCancel() { if (pi && pi.touch) cancelPress(); }

  function cleanupPress() { endDragVisuals(); pi = null; }

  function doDrop() {
    blockClick = true; setTimeout(() => blockClick = false, 600); // the synthetic click on the target slot does nothing
    const src = pi.src;
    const over = pi.overEl ? +pi.overEl.dataset.index : -1;
    let changed = false;
    if (over !== -1 && over !== src && over < gridTotal()) {
      if (slots[over] == null) {
        // dropped on an empty slot: move (the source becomes empty)
        slots[over] = slots[src];
        slots[src] = null;
        changed = true;
      } else {
        // dropped on a filled slot: swap the two
        const tmp = slots[src];
        slots[src] = slots[over];
        slots[over] = tmp;
        changed = true;
      }
    }
    // dropped outside the grid or on the source: cancel (no change)
    if (changed) save();
    renderGrid();
  }

  // ---- short taps on slots ----
  // while ttSuppressUntil is active every tap is ignored.
  // Otherwise: edit mode -> editor (empty or filled; works without logging in);
  // filled outside edit mode -> run it (needs the game); empty outside edit mode -> a hint.
  function tapSlot(s, i, b) {
    if (Date.now() < ttSuppressUntil) return; // the tap that closed the tooltip doesn't run anything
    blockClick = true; setTimeout(() => blockClick = false, 600);
    if (!s) {
      if (editMode) openEditor(i);
      else status(T("hb.status.enableEdit"));
      return;
    }
    if (editMode) { openEditor(i); return; } // editing a filled slot never needs the game
    if (!(window.__txState && window.__txState.loggedIn)) { status(T("hb.status.loginFirst")); return; }
    // a skill on cooldown doesn't run: show how long is left (rounded up)
    if (s.kind === "skill" && s.actionId != null) {
      const c = cooldownInfo(s.actionId);
      if (c) { status(T("hb.status.cooldown", { s: Math.ceil(c.r) })); return; }
    }
    if (s.confirm) confirmThen(s, () => fire(s, b)); else fire(s, b);
  }

  // ---- confirmation ----
  function confirmThen(s, cb) {
    const el = $("hb-confirm");
    el.className = "";
    el.innerHTML = `<div class="hb-confirm-box">
      <p>${T("hb.confirm.title", { name: "__NAME__" }).replace("__NAME__", "<b>" + esc(s.name || T("hb.slot")) + "</b>")}</p>
      <button id="hb-yes">${T("hb.yes")}</button><button id="hb-no">${T("hb.cancel")}</button></div>`;
    $("hb-yes").onclick = () => { el.classList.add("hidden"); cb(); };
    $("hb-no").onclick = () => el.classList.add("hidden");
  }

  // ---- editor (sliding sheet) ----
  let editKind = "command";
  function openEditor(i) {
    editIdx = i;
    const s = slots[i] || { kind: "command" };
    editKind = s.kind || "command";
    selSkill = null;
    if (s.kind === "skill") {
      const cat = catalogItem(s.actionId);
      if (cat) selSkill = { id: cat.id, name: cat.name, icon: cat.icon };
    }
    const el = $("hb-editor");
    el.classList.remove("hidden");
    el.innerHTML = `
      <div class="hb-sheet">
        <div class="hb-sheet-head">
          <button id="ed-close">${T("hb.editor.close")}</button>
          <span class="hb-sheet-title">${T("hb.editor.title", { n: "__N__" }).replace("__N__", "<b>" + (i + 1) + "</b>")}</span>
          <button id="ed-save">${T("hb.editor.save")}</button>
        </div>
        <div class="hb-sheet-body">
          <label>${T("hb.editor.type")}</label>
          <div class="hb-seg" id="ed-kind-seg">
            <button type="button" class="hb-seg-btn${editKind === "command" ? " active" : ""}" data-kind="command">${T("hb.kind.command")}</button>
            <button type="button" class="hb-seg-btn${editKind === "skill" ? " active" : ""}" data-kind="skill">${T("hb.kind.skill")}</button>
            <button type="button" class="hb-seg-btn${editKind === "sequence" ? " active" : ""}" data-kind="sequence">${T("hb.kind.sequence")}</button>
          </div>
          <div id="ed-panel-basic" class="hb-panel${editKind === "skill" ? " hidden" : ""}">
            <label>${T("hb.editor.name")} <input id="ed-name" type="text" value="${esc(s.name || "")}" maxlength="20"></label>
            <label>${T("hb.editor.icon")} <input id="ed-icon" type="text" value="${esc(kindIcon(s))}" maxlength="8"></label>
          </div>
          <div id="ed-panel-command" class="hb-panel${editKind !== "command" ? " hidden" : ""}">
            <label>${T("hb.editor.command")} <input id="ed-cmdv" type="text" value="${esc(s.cmd || "")}" placeholder="${T("hb.editor.command.ph")}"></label>
          </div>
          <div id="ed-panel-skill" class="hb-panel${editKind !== "skill" ? " hidden" : ""}">
            <label>${T("hb.editor.skill")} <input id="ed-skillq" type="text" value="${esc(selSkill ? selSkill.name : s.actionName || "")}" placeholder="${T("hb.editor.skill.ph")}" autocomplete="off"></label>
            <div id="ed-actions-list" class="hb-skill-list"></div>
            <label>${T("hb.editor.target")} <select id="ed-target">
              ${[["auto", T("hb.target.auto")],["target", T("hb.target.target")],["self", T("hb.target.self")],
                 ["p1", T("hb.target.party", { n: 1 })],["p2", T("hb.target.party", { n: 2 })],["p3", T("hb.target.party", { n: 3 })],["p4", T("hb.target.party", { n: 4 })],
                 ["p5", T("hb.target.party", { n: 5 })],["p6", T("hb.target.party", { n: 6 })],["p7", T("hb.target.party", { n: 7 })],["p8", T("hb.target.party", { n: 8 })]]
                .map(([v, l]) => `<option value="${v}" ${((s.target || "auto") === v) ? "selected" : ""}>${l}</option>`).join("")}
            </select></label>
            <div class="dim" id="ed-skill-id">${selSkill ? "actionId " + selSkill.id : s.actionId ? "actionId " + s.actionId : T("hb.editor.nothing")}</div>
          </div>
          <div id="ed-panel-sequence" class="hb-panel${editKind !== "sequence" ? " hidden" : ""}">
            <label>${T("hb.editor.lines")}
              <textarea id="ed-seqv" rows="5" placeholder="/ac &quot;Holy Sheltron&quot; &lt;1&#10;/ac &quot;Goring Blade&quot; &lt;t&gt;">${esc(s.seq || "")}</textarea></label>
            <label>${T("hb.editor.delay")} <input id="ed-delay" type="number" min="50" max="2000" step="50" value="${s.delay || 200}"></label>
          </div>
          <label class="row"><input id="ed-confirm" type="checkbox"${s.confirm ? " checked" : ""}> ${T("hb.editor.confirm")}</label>
        </div>
        <div class="hb-sheet-foot">
          <button id="ed-cancel">${T("hb.cancel")}</button>
          <button id="ed-clear">${T("hb.editor.clear")}</button>
          <button id="ed-save-bottom">${T("hb.editor.saveSlot")}</button>
        </div>
      </div>`;

    const seg = $("ed-kind-seg");
    const setKind = (k) => {
      editKind = k;
      seg.querySelectorAll(".hb-seg-btn").forEach((bt) => bt.classList.toggle("active", bt.dataset.kind === k));
      ["command", "skill", "sequence"].forEach((k2) => {
        $("ed-panel-" + k2).classList.toggle("hidden", k2 !== k);
      });
      $("ed-panel-basic").classList.toggle("hidden", k === "skill");
      if (k === "skill") ensureCatalog(currentJobKey, () => renderSkillList($("ed-skillq").value));
    };
    seg.querySelectorAll(".hb-seg-btn").forEach((bt) => bt.onclick = () => setKind(bt.dataset.kind));
    setKind(editKind);

    const q = $("ed-skillq");
    q.oninput = () => renderSkillList(q.value);
    ensureCatalog(currentJobKey, () => renderSkillList(q.value));

    const doSave = () => {
      const kind = editKind;
      const next = {
        kind,
        name: $("ed-name").value.trim(),
        icon: $("ed-icon").value.trim(),
        confirm: $("ed-confirm").checked,
      };
      if (kind === "skill") {
        if (!selSkill) { status(T("hb.status.pickSkill")); return; }
        next.actionId = selSkill.id;
        next.actionName = selSkill.name;
        next.actionIcon = selSkill.icon;
        next.target = $("ed-target").value;
        next.name = selSkill.name;
        next.icon = selSkill.icon || "✦";
      } else if (kind === "sequence") {
        const lines = splitLines($("ed-seqv").value);
        if (lines.length === 0 || lines.length > 16) { status(T("hb.status.seqLines")); return; }
        if (lines.some((l) => !l.startsWith("/"))) { status(T("hb.status.eachSlash")); return; }
        next.seq = $("ed-seqv").value;
        next.delay = parseInt($("ed-delay").value, 10) || 200;
      } else {
        const cmd = $("ed-cmdv").value.trim();
        if (!cmd.startsWith("/")) { status(T("hb.status.cmdSlash")); return; }
        next.cmd = cmd;
        if (!next.icon) next.icon = "/";
      }
      slots[editIdx] = next; save(); renderGrid(); closeEditor(); status(T("hb.status.slotSaved", { n: editIdx + 1 }));
    };
    $("ed-save").onclick = doSave;
    $("ed-save-bottom").onclick = doSave;
    $("ed-clear").onclick = () => { slots[editIdx] = null; save(); renderGrid(); closeEditor(); status(T("hb.status.slotCleared")); };
    $("ed-cancel").onclick = closeEditor;
    $("ed-close").onclick = closeEditor;
  }
  function kindIcon(s) { return s.icon == null ? (s.kind === "skill" ? "✦" : "") : s.icon; }
  function closeEditor() { editIdx = -1; hideTooltip(); const el = $("hb-editor"); if (el) { el.classList.add("hidden"); el.innerHTML = ""; } }

  // ---- tools popup (⚙️) ----
  // Edit / Done, job gauge, grid size, Export, Import. Closes on a tap outside or the Close button.
  function openTools() {
    closeEditor();
    document.removeEventListener("pointerdown", toolsOutside, true);
    let el = $("hb-tools-pop");
    if (!el) {
      el = document.createElement("div");
      el.id = "hb-tools-pop";
      document.body.appendChild(el);
    }
    const editing = editMode;
    el.innerHTML = `
      <div class="hb-pop-head"><span class="panel-title">${T("hb.tools.title")}</span>
        <button class="btn btn-ghost" id="hb-pop-close">${T("hb.editor.close")}</button></div>
      <p class="hb-pop-hint" id="hb-pop-job"></p>
      <button id="hb-pop-edit" class="btn hb-pop-btn">${editing ? "✅ " + T("hb.tools.done") : "✏️ " + T("hb.tools.edit")}</button>
      <div class="divider"></div>
      <p class="hb-pop-hint dim">${T("hb.tools.grid")}</p>
      <div class="hb-presets" id="hb-pop-presets"></div>
      <div class="divider"></div>
      <button id="hb-pop-gauge" class="btn hb-pop-btn"></button>
      <button id="hb-pop-export" class="btn hb-pop-btn">${T("hb.tools.export")}</button>
      <button id="hb-pop-import" class="btn hb-pop-btn">${T("hb.tools.import")}</button>`;
    el.classList.remove("hidden");
    $("hb-pop-close").onclick = closeTools;
    $("hb-pop-edit").onclick = () => { editMode = !editMode; $("hb-pop-edit").textContent = editMode ? "✅ " + T("hb.tools.done") : "✏️ " + T("hb.tools.edit"); closeEditor(); renderGrid(); };
    // job gauge above the bar: the same on/off setting as on the game hotbar
    const gaugeBtn = $("hb-pop-gauge");
    const gaugeLabel = () => { gaugeBtn.textContent = T("xhb.gauge") + ": " + T(window.JobGauge && window.JobGauge.enabled ? "xhb.wx.on" : "xhb.wx.off"); };
    gaugeLabel();
    gaugeBtn.onclick = () => { if (window.JobGauge) window.JobGauge.set(!window.JobGauge.enabled); gaugeLabel(); };
    if (!window.JobGauge) gaugeBtn.classList.add("hidden");
    const cont = $("hb-pop-presets");
    Object.keys(PRESETS).forEach((k) => {
      const pr = PRESETS[k];
      const bt = document.createElement("button");
      bt.type = "button";
      bt.className = "btn hb-preset-btn" + (k === gridPreset ? " sel" : "");
      bt.dataset.preset = k;
      bt.innerHTML = `<span class="hb-preset-big">${pr.label}</span><span class="hb-preset-small">${T("hb.slots", { n: pr.n })}</span>`;
      bt.onclick = () => { applyPreset(k); closeTools(); };
      cont.appendChild(bt);
    });
    $("hb-pop-export").onclick = () => { closeTools(); exportJson(); };
    $("hb-pop-import").onclick = () => { closeTools(); importJson(); };

    // the current job, shown small (rebuilt each time the popup opens)
    const st = window.__txState;
    const p = st && st.player ? st.player : null;
    const jobEl = $("hb-pop-job");
    if (jobEl) jobEl.textContent = p && p.job ? esc(p.job + (p.level != null ? " " + p.level : "")) : T("hb.tools.noJob");

    document.addEventListener("pointerdown", toolsOutside, true);
  }
  function toolsOutside(ev) {
    const el = $("hb-tools-pop");
    const gear = $("hb-gear");
    if (el && !el.classList.contains("hidden") && !el.contains(ev.target)
        && ev.target !== gear && !gear.contains(ev.target)) closeTools();
  }
  function closeTools() {
    const el = $("hb-tools-pop");
    if (el) el.classList.add("hidden");
    document.removeEventListener("pointerdown", toolsOutside, true);
  }
  function applyPreset(k) {
    gridPreset = k;
    buckets.set(currentJobKey, { slots: padToMax(slots.slice()), preset: k });
    saveJobs();
    localStorage.setItem(GRID_KEY, k); // grid size for new layouts
    renderGrid();
    status(T("hb.status.grid", { label: PRESETS[k].label, n: PRESETS[k].n }));
  }

  // ---- import / export ----
  function exportJson() {
    persistCurrent(); // make sure the current layout is saved before exporting
    const payload = { version: 2, jobs: Object.fromEntries(buckets) };
    const ta = document.createElement("textarea");
    ta.value = JSON.stringify(payload, null, 2);
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); status(T("hb.status.jsonCopied")); } catch (e) { prompt(T("hb.prompt.copy"), ta.value); }
    ta.remove();
  }
  function importJson() {
    const txt = prompt(T("hb.prompt.paste"));
    if (!txt) return;
    try {
      const d = JSON.parse(txt);
      let jobs;
      if (d && d.version === 2 && d.jobs && typeof d.jobs === "object") {
        // replace every job's layout
        jobs = new Map(Object.entries(d.jobs));
      } else if (Array.isArray(d)) {
        // an export from before per-job layouts (a plain array): becomes the shared "0" layout; other jobs are kept
        jobs = new Map(buckets);
        jobs.set("0", { slots: d, preset: defaultPreset() });
      } else {
        throw 0;
      }
      // clean up every layout
      for (const [k, b] of jobs) {
        if (!b || !Array.isArray(b.slots)) { jobs.delete(k); continue; }
        b.slots = padToMax(b.slots.slice(0, MAX_SLOTS)
          .map((s) => s && (s.kind === "command" || s.kind === "skill" || s.kind === "sequence") ? s : null));
        if (!b.preset || !PRESETS[b.preset]) b.preset = defaultPreset();
      }
      buckets.clear();
      jobs.forEach((v, k) => buckets.set(k, v));
      saveJobs();
      enterBucket(currentJobKey); // back to the current job's layout (created if needed)
      renderGrid();
      status(T("hb.status.imported"));
    } catch (e) { status(T("hb.status.jsonInvalid")); }
  }

  function splitLines(text) {
    return String(text || "").split("\n").map((l) => l.trim())
      .filter((l) => l.length && !l.startsWith("//"));
  }

  // ---- the job's skills (cached per job; dropped when the job changes) ----
  let actionsTries = 0;
  let catalogFetching = false;
  function catalogCached(key) {
    return window.__txActionsByJob && window.__txActionsByJob[key]
      && window.__txActionsByJob[key].length;
  }
  function invalidateCatalog() {
    window.__txActionsByJob = null;
    window.__txActions = null;
    actionsTries = 0;
    catalogFetching = false;
    staleTries = 0;
  }
  let staleTries = 0;
  function fetchCatalog(key, cb) {
    if (catalogFetching) { cb && cb(); return; } // a request is already in flight
    const list = $("ed-actions-list");
    if (list) list.innerHTML = '<div class="dim">' + esc(T("hb.status.loadingSkills")) + '</div>';
    catalogFetching = true;
    window.apiFetch("/api/actions").then((r) => r.json()).then((d) => {
      // the bridge rebuilds the list on the frame after the request: right after a job change the
      // answer can still be the previous job's list. Compare d.job with the current jobId.
      const want = window.__txState && window.__txState.player ? window.__txState.player.jobId : null;
      if (want != null && d.job != null && String(d.job) !== String(want) && staleTries < 5) {
        staleTries++;
        setTimeout(() => { catalogFetching = false; fetchCatalog(key, cb); }, 700);
        return;
      }
      staleTries = 0;
      const items = d.items || [];
      window.__txActionsByJob = window.__txActionsByJob || {};
      window.__txActionsByJob[String(key)] = items;
      window.__txActions = items; // kept for the tooltip / current slot
      catalogFetching = false;
      actionsTries = 0;
      cb && cb();
      renderSkillList($("ed-skillq") ? $("ed-skillq").value : "");
    }).catch(() => {
      if (++actionsTries < 4) { setTimeout(() => fetchCatalog(key, cb), 800); return; }
      catalogFetching = false;
      const l = $("ed-actions-list");
      if (l) l.innerHTML = '<div class="dim">' + esc(T("hb.status.catalogEmpty")) + '</div>';
    });
  }
  function ensureCatalog(key, cb) {
    if (catalogCached(key)) { cb && cb(); return; }
    fetchCatalog(key, cb);
  }
  function catalogItem(id) {
    const map = window.__txActionsByJob;
    if (map) for (const k in map) {
      const it = map[k] && map[k].find((a) => a.id == id);
      if (it) return it;
    }
    const cur = window.__txActions;
    if (Array.isArray(cur)) return cur.find((a) => a.id == id);
    return null;
  }

  function renderSkillList(filter) {
    const list = $("ed-actions-list");
    if (!list) return;
    const f = String(filter || "").trim().toLowerCase();
    const items = (window.__txActions || [])
      .filter((a) => !f || a.name.toLowerCase().includes(f))
      .slice(0, 40);
    list.innerHTML = items.map((a) =>
      `<button class="hb-skill-opt ${selSkill && selSkill.id === a.id ? "sel" : ""}" data-id="${a.id}" data-name="${esc(a.name)}" data-desc="${esc(a.desc || "")}" data-icon="${a.icon}">
        <img class="hb-opt-img" src="${skillIconUrl(a.icon)}" onerror="TxIcon.retry(this)||(this.style.display='none')">
        <span class="hb-opt-name">${esc(a.name)}</span>
      </button>`).join("") || '<div class="dim">' + esc((window.__txActions || []).length ? T("hb.status.noMatch") : T("hb.status.loading")) + "</div>";
    list.querySelectorAll(".hb-skill-opt").forEach((b) => {
      b.onclick = () => pickSkill(b);
      attachTooltip(b, b.dataset.name, b.dataset.desc || "", b.dataset.id);
    });
  }
  function pickSkill(b) {
    selSkill = { id: +b.dataset.id, name: b.dataset.name, icon: b.dataset.icon };
    $("ed-skillq").value = selSkill.name;
    $("ed-skill-id").textContent = "actionId " + selSkill.id;
    renderSkillList($("ed-skillq").value);
  }

  // ---- generic tooltip (400 ms long-press, hover on desktop) ----
  function attachTooltip(el, name, desc, id) {
    const rec = pressRecognizer(el, () => showTooltip(name, desc, id ? T("hb.tooltip.actionId") + ": " + id : ""));
    el.addEventListener("pointerup", () => { rec.stop(); }); // the tooltip stays open until a touch somewhere else
    el.addEventListener("click", (e) => { if (blockClick) { e.stopImmediatePropagation(); blockClick = false; } });
  }

  // long-press detection that tolerates some movement (~10 px):
  // small moves during the press don't cancel it; only moving more than MOVE_TOL does.
  // used by the options in the skill list.
  function pressRecognizer(el, onArm) {
    let timer = null;
    let armed = false;
    let px = 0, py = 0;
    const start = (e) => {
      if (Date.now() < ttSuppressUntil) return;
      px = e.clientX; py = e.clientY;
      armed = false;
      timer = setTimeout(() => { armed = true; onArm(); }, TOOLTIP_MS);
    };
    const stop = () => {
      clearTimeout(timer); timer = null;
      const wasArmed = armed;
      armed = false;
      if (Date.now() < ttSuppressUntil) return false; // the tap that closed the tooltip doesn't trigger anything
      if (wasArmed) { blockClick = true; setTimeout(() => blockClick = false, 600); return true; }
      return false;
    };
    const cancel = () => { clearTimeout(timer); timer = null; armed = false; };
    el.addEventListener("pointerdown", start, { passive: true });
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("pointermove", (e) => {
      if (!timer) return;
      if (Math.abs(e.clientX - px) > 10 || Math.abs(e.clientY - py) > 10) cancel();
    });
    el.addEventListener("pointerenter", (ev) => { if (ev.pointerType === "mouse") start(); });
    el.addEventListener("pointerleave", cancel);
    return { stop };
  }

  // ---- running a slot ----
  function fire(s, btn) {
    let telegram;
    if (s.kind === "skill") telegram = { type: "skill", actionId: s.actionId, target: s.target || "auto" };
    else if (s.kind === "sequence") telegram = { type: "sequence", lines: splitLines(s.seq), delayMs: s.delay || 0 };
    else telegram = { type: "command", cmd: s.cmd };

    const done = (ok, msg) => {
      btn && btn.classList.add(ok ? "ok" : "err");
      setTimeout(() => btn && btn.classList.remove("ok", "err"), 350);
      status(msg);
    };

    if (window.__txDemo) { done(true, T("hb.status.demo", { name: s.name || "" })); return; }
    window.apiFetch("/api/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(telegram) })
      .then((r) => r.json())
      .then((d) => done(d.ok, d.ok ? (s.name || T("hb.status.ok")) : T("hb.status.error", { msg: d.error || "?" })))
      .catch(() => done(false, T("hb.status.noBridge")));
  }

  function status(t) {
    const el = $("hb-toast");
    if (!el) return;
    if (!t) { el.classList.add("hidden"); clearTimeout(toastTimer); toastTimer = null; return; }
    el.textContent = t;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.classList.add("hidden"); }, 2500);
  }

  // ---- cooldowns ----
  // Draws the cooldown shade (height = r/t, rising from the bottom) and the seconds left.
  // Touches the DOM only on a real change (>= 1% or on/off).
  function applyCd(i, r, t) {
    const b = grid.children[i];
    if (!b) return;
    const cd = b.querySelector(".hb-cd");
    if (!cd) return; // only skill slots have a cooldown overlay
    const fill = cd.querySelector(".hb-cd-fill");
    const txt = cd.querySelector(".hb-cd-txt");
    if (r > 0 && t > 0) {
      cd.classList.remove("hidden");
      fill.style.height = Math.min(100, Math.round((r / t) * 100)) + "%";
      txt.textContent = Math.ceil(r) + "s";
    } else {
      cd.classList.add("hidden");
    }
  }

  function updateCooldowns(state) {
    if (!grid) return;
    const total = gridTotal();
    for (let i = 0; i < total; i++) {
      const s = slots[i];
      if (!s || s.kind !== "skill" || s.actionId == null) continue;
      const c = cooldownInfo(s.actionId);
      const r = c ? c.r : 0;
      const t = c ? c.t : 0;
      const active = r > 0 && t > 0;
      const pct = active ? Math.round((r / t) * 100) : 0;
      const prev = cdLast.get(i);
      if (prev && prev.pct === pct && prev.active === active) continue; // no change of 1% or more
      cdLast.set(i, { pct, active });
      applyCd(i, r, t);
    }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  loadJobs().forEach((v, k) => buckets.set(k, v));
  enterBucket(jobKeyOf(window.__txState)); // make the current job's layout active (created empty if needed)
  build();
  setInterval(() => {
    const w = $("hotbar-grid");
    if (w) w.classList.toggle("offline", !(window.__txState && window.__txState.loggedIn));
    const st = window.__txState;
    if (st) {
      updateCooldowns(st);
      const key = jobKeyOf(st);
      if (key !== currentJobKey) switchJob(key, st);
    }
  }, 700);

  function switchJob(key, st) {
    // close the layout that was in use
    persistCurrent();
    currentJobKey = key;
    const b = bucketOf(key);
    if (b) {
      slots = padToMax(b.slots.slice());
      gridPreset = b.preset && PRESETS[b.preset] ? b.preset : defaultPreset();
    } else {
      slots = new Array(MAX_SLOTS).fill(null);
      gridPreset = defaultPreset();
    }
    buckets.set(currentJobKey, { slots: padToMax(slots.slice()), preset: gridPreset });
    saveJobs();
    renderGrid();
    // the new job's skills: drop the local list so the editor fetches it again
    invalidateCatalog();
    // toast only from one known job to another (no spam on login / logout)
    const prev = lastJobKey;
    lastJobKey = key;
    if (prev != null && prev !== "0" && key !== "0" && prev !== key) {
      const sig = st && st.player ? st.player.job : null;
      if (sig) status(T("hb.status.hotbar", { job: sig }));
    }
  }
// ==== split view: hotbar on the left, map on the right, 50/50, toggled with ◫ ====
// State: localStorage "split.v1" ("1"/"0"); "split.seen" marks that the hint was shown.
const SPLIT_KEY = "split.v1";
const SPLIT_SEEN = "split.seen";
// Remembers the map's original parent and elements on first use, to put them back exactly.
let splitOrig = null; // { parent: Element, els: [mapFit, mapHud, coords] }

function splitMapEls() {
  const tab = $("tab-mapa");
  return [tab.querySelector(".map-fit"), $("map-hud"), $("coords")];
}

function moveSplitMap(on) {
  const tab = $("tab-mapa");
  const sr = $("split-right");
  const wrap = $("hotbar-wrap");
  if (on) {
    if (!splitOrig) splitOrig = { parent: tab, els: splitMapEls() };
    splitOrig.els.forEach((el) => el && sr.appendChild(el)); // appendChild moves the existing node
    wrap.classList.add("split-left");
  } else {
    if (splitOrig)
      splitOrig.els.forEach((el) => el && splitOrig.parent.appendChild(el)); // back to their original parents
    wrap.classList.remove("split-left");
  }
}

function applySplit(on) {
  on = !!on;
  document.body.classList.toggle("split", on);
  localStorage.setItem(SPLIT_KEY, on ? "1" : "0");
  moveSplitMap(on);
  if (on && !localStorage.getItem(SPLIT_SEEN)) {
    localStorage.setItem(SPLIT_SEEN, "1");
    status(T("hb.split.hint")); // first time: only a hint
  }
}

function toggleSplit() {
  applySplit(!document.body.classList.contains("split"));
}

// language change: update the accessibility labels and redraw (popups use T when they open)
if (window.I18N) window.I18N.onChange(() => {
    const gear = $("hb-gear"), split = $("hb-split");
    if (gear) gear.setAttribute("aria-label", T("hb.tools.aria"));
    if (split) split.setAttribute("aria-label", T("hb.split.aria"));
    closeEditor(); closeTools(); renderGrid();
});

// app.js calls this at start: window.__txSplit.apply(localStorage.getItem("split.v1") === "1")
// view(on): show / undo the split without saving it (the big-screen layout turns it off)
function viewSplit(on) {
  document.body.classList.toggle("split", !!on);
  moveSplitMap(!!on);
}
window.__txSplit = { apply: applySplit, toggle: toggleSplit, view: viewSplit };

})();
