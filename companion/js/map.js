// Minimap: the zone's map picture (XIVAPI v2) as the background, the coordinate grid,
// zoom / pan, and your marker placed at your real position.
// zone.id -> {sheetKey,index} is looked up asynchronously and cached in localStorage ("txmap.v1").
(function () {
  "use strict";

  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  // Colours come from css/tokens.css; re-read when the theme (html[data-theme]) changes.
  let C = {};
  function readColors() {
    const r = getComputedStyle(document.documentElement);
    const g = (n) => r.getPropertyValue(n).trim();
    C = {
      bg: g("--map-bg"), grid: g("--map-grid"), label: g("--map-label"), pin: g("--map-pin"),
      pinStroke: g("--map-pin-stroke"), offline: g("--map-offline"), aetheryte: g("--poi-aetheryte"),
      commerce: g("--poi-commerce"), def: g("--poi-default"), ink: g("--map-label-ink"),
      halo: g("--map-label-halo"), party: g("--map-party") || g("--mp"),
      you: g("--map-you"), youDeep: g("--map-you-deep"), youRing: g("--map-you-ring"), youEdge: g("--map-you-edge"), cone: g("--map-cone"), coneEnd: g("--map-cone-end"), shade: g("--map-cone-shade"), shadeEnd: g("--map-cone-shade-end"), mask: g("--map-mask"), maskClear: g("--map-mask-clear"), youShadow: g("--map-you-shadow"),
      fate: g("--map-fate"), fateTrack: g("--map-fate-track"), fateArea: g("--map-fate-area"), fateEdge: g("--map-fate-edge"), flag: g("--map-flag"),
      questArea: g("--map-quest-area"), questEdge: g("--map-quest-edge"),
    };
  }
  readColors();
  new MutationObserver(() => { readColors(); if (window.__txMap) window.__txMap.dirty = true; })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-map"] });

  // Game marker icons (same icon server as the hotbar). Cached per icon id; null while loading.
  const ICONS = new Map();
  function markerIcon(id, onReady) {
    id = id | 0;
    if (id <= 0) return null;
    if (ICONS.has(id)) { const v = ICONS.get(id); return v && v.ok ? v.img : null; }
    const img = new Image();
    const v = { img, ok: false };
    ICONS.set(id, v);
    img.onload = () => { v.ok = true; onReady(); };
    img.onerror = () => { if (!window.TxIcon.retry(img)) ICONS.set(id, { ok: false }); };
    img.src = window.TxIcon.url(id); // HD from the plugin, XIVAPI fallback
    return null;
  }

  const POI_TIMEOUT_MS = 8000;
  const POI_LIMIT = 100;

  // The game's points of interest only matter for the current zone and session: kept in memory
  // (mapRowId -> list), not in localStorage.
  const POI_MEM = new Map();

  const MAP_CACHE_KEY = "txmap.v1";
  // 60311 = aetheryte.
  // No shop icons showed up in the data collected so far; the class stays defined so real ids
  // can be added once confirmed.
  // icon classes by the real icon (checked on xivapi):
  // 60453 = crystal (aetheryte) | 60311 = small gold chocobo (aethernet) | 60441 = triangle (district aetheryte)
  // icon sets cover BOTH marker families the game draws: static sheet ids (60xxx) and
  // runtime event-layer ids (71xxx): 71001/60453 aetheryte, 71021/60311 aethernet, 71151 district
  const POI_AETHERYTE_ICONS = new Set([60453, 71001]);
  const POI_AETHERNET_ICONS = new Set([60311, 71021]);
  const POI_DISTRICT_ICONS = new Set([60441, 71151]);

  const RESOLVE_TIMEOUT_MS = 6000;
  const XIVAPI_BASE = "https://v2.xivapi.com";
  const Y_FLIP = true; // true if north and south are mirrored in the xivapi picture

  const ZOOM_STEP = 1.6;
  const ZOOM_MIN = 1;
  const ZOOM_MAX = 8;
  const GRID_STEP = 10; // map coordinate units between grid lines

  const $ = (id) => document.getElementById(id);
  const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

  class Minimap {
    constructor(canvas) {
      // Layers: the map picture is its own element (#map-base) moved and scaled with a CSS
      // transform, which the phone's graphics hardware does for free; the canvas on top only
      // draws the light things (grid, markers, you) each frame.
      const stack = document.createElement("div");
      stack.id = "map-stack";
      canvas.parentNode.insertBefore(stack, canvas);
      this.base = document.createElement("div");
      this.base.id = "map-base";
      stack.appendChild(this.base);
      stack.appendChild(canvas);
      this.stack = stack;
      this.baseLevel = null;
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.zoneId = null;      // zone whose picture is (or was) on the canvas
      this.img = null;         // the zone's map picture, once loaded
      this.imgW = 100;         // natural width of the picture (0..100 in map coords while there is none)
      this.imgH = 100;         // natural height of the picture
      this.resolved = null;    // {key,index} | false (known to be unavailable) | null (not tried yet)
      this.loading = false;    // a lookup / load is running for this.zoneId
      this.pendingZoneId = null; // zone of the request in flight (dropped if the zone changes meanwhile)

      // view: {scale, cx, cy}; cx/cy in map coords 0..100 (x = east, y = north)
      this.scale = ZOOM_MIN;   // zoom on top of "fit" (1 = the whole picture visible)
      this.cx = 50;            // centre of the view
      this.cy = 50;
      this.follow = true;      // re-centre on the player on every update (turned off by ◎ or a manual drag / zoom)
      this.SF = { x: 100, y: 100 }; // SizeFactor of the Map row: picture px per coord unit = (imgW/2.54)/SF
      this.lastCoords = null;  // last coords seen (to place the marker even when the view isn't following)
      this.mode = "auto";      // "auto" | "follow" | "explore" (◎ cycles; dragging or ± -> explore)
      this.autoFrame = true;   // frames the area you move around in (average + spread of recent positions); off after a manual pan/zoom
      this.buf = [];           // recent coords in this zone
      this.lastPos = null;
      this.pois = null; // the current zone's markers (null = not loaded yet; [] = none)
      this.poiSource = null; // "game" | "api" | null: where this.pois came from (the game, or the xivapi fallback)

      // smooth drawing: the game sends ~5 updates/s; the map is drawn every animation frame
      // and the player glides between updates.
      this.target = null;      // newest player coords from the game
      this.samples = [];       // recent positions with arrival time, replayed smoothly
      this.interval = 120;     // measured time between game updates (ms)
      this.disp = null;        // drawn player coords (eases toward target)
      this.rot = null;         // player facing (radians, 0 = south)
      this.dispRot = null;
      this.live = [];          // quest / flag / gathering markers (state.live)
      this.fates = [];         // FATEs in the zone (state.fates): position, radius, progress, time left
      this.flagPulse = null;   // {x, y, t0}: feedback where a flag was just placed
      this.party = [];         // party members with mapCoords
      this.dirty = true;
      this.vw = 0; this.vh = 0; this.dpr = 1;
      this.lastFrame = 0;
      window.__txMap = this;

      this.bindHUD();
      this.bindInput();
      const loop = (t) => { this.frame(t); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }

    setLive(list) { this.live = Array.isArray(list) ? list : []; this.dirty = true; }
    setFates(list) { this.fates = Array.isArray(list) ? list : []; this.dirty = true; }
    // The flag from the game. Right after a tap here (place / remove) the game takes a moment to
    // catch up: until it agrees (or 2 s pass) keep what was tapped, so the flag doesn't blink.
    setFlag(f) {
      const g = f && typeof f.x === "number" ? { x: f.x, y: f.y } : null;
      const h = this.flagHold;
      if (h && performance.now() < h.until) {
        const agrees = h.want ? g && Math.abs(g.x - h.want.x) < 0.3 && Math.abs(g.y - h.want.y) < 0.3 : !g;
        if (!agrees) return;
      }
      this.flagHold = null;
      this.gameFlag = g;
      const same = (a, b) => (!a && !b) || (a && b && a.x === b.x && a.y === b.y);
      if (same(this.flag, g)) return;
      this.flag = g;
      this.dirty = true;
    }
    hold(want) { this.flagHold = { until: performance.now() + 2000, want }; }
    setParty(list) { this.party = Array.isArray(list) ? list.filter((m) => m && m.mapCoords) : []; this.dirty = true; }
    setRotation(r) { this.rot = typeof r === "number" ? r : null; this.dirty = true; }
    setCamera(r) { this.cam = typeof r === "number" ? r : null; this.dirty = true; }

    // The camera's view cone, drawn once into its own small canvas (pointing up) and reused every
    // frame. Soft like the game's: it fades in away from the marker (nothing shows through the
    // marker's hole), fades out with distance, and fades at both sides.
    coneSprite() {
      const len = 150, dpr = this.dpr, key = C.cone + "|" + dpr;
      if (this._cone && this._cone.key === key) return this._cone;
      const n = Math.ceil(len * 2 * dpr);
      const cv = document.createElement("canvas");
      cv.width = cv.height = n;
      const g = cv.getContext("2d");
      // the theme's cone colour, as plain numbers
      g.fillStyle = C.cone; g.fillRect(0, 0, 1, 1);
      const [cr, cg, cb, ca] = g.getImageData(0, 0, 1, 1).data;
      g.clearRect(0, 0, 1, 1);
      // One smooth light, worked out per pixel. Every fade is a "smootherstep" curve, which
      // starts and ends with no visible corner, so the eye sees no inner cone or rim lines.
      const ss = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
      const HALF = 50, FADE = 34;                 // degrees: total half-width, soft part of it
      const img = g.createImageData(n, n), px = img.data, c = n / 2, R = n / 2;
      for (let y = 0; y < n; y++) {
        const dy = y + 0.5 - c;
        for (let x = 0; x < n; x++) {
          const dx = x + 0.5 - c;
          const r = Math.hypot(dx, dy) / R;
          if (r >= 1) continue;
          const deg = Math.abs(Math.atan2(dx, -dy)) * 180 / Math.PI;   // from "up"
          if (deg >= HALF) continue;
          const ang = ss((HALF - deg) / FADE);
          // starts just past your marker (so its hole stays clear), fades out with distance
          const rad = ss((r - 0.06) / 0.12) * (1 - ss((r - 0.2) / 0.8));
          const al = ang * rad;
          if (al <= 0) continue;
          const i = (y * n + x) * 4;
          px[i] = cr; px[i + 1] = cg; px[i + 2] = cb; px[i + 3] = Math.round(al * ca);
        }
      }
      g.putImageData(img, 0, 0);
      this._cone = { canvas: cv, len, key };
      return this._cone;
    }

    // Smaller copies of the map image (2048, 1024, 512 ... px), made once per zone, with the
    // 90% opacity baked in. Returns the smallest copy that is still at least as big as on screen.
    mapLevel(screenPx) {
      const img = this.img;
      if (!this._levels || this._levels.img !== img) {
        const list = [];
        let w = this.imgW, h = this.imgH, src = img;
        while (true) {
          const cv = document.createElement("canvas");
          cv.width = w; cv.height = h;
          const g = cv.getContext("2d");
          g.imageSmoothingQuality = "high";
          if (src === img) g.globalAlpha = 0.9;
          g.drawImage(src, 0, 0, w, h);
          list.push(cv);
          if (w <= 256 || h <= 256) break;
          src = cv; w = Math.round(w / 2); h = Math.round(h / 2);
        }
        this._levels = { img, list };
      }
      const list = this._levels.list;
      let best = list[0];
      for (const cv of list) if (cv.width >= screenPx * 0.9) best = cv;
      return best;
    }

    // Show the right-sized copy of the map in the base layer and move it into place.
    placeBase(iw, ih, s, tx, ty, dpr) {
      if (!this.img) {
        if (this.baseLevel) { this.base.textContent = ""; this.baseLevel = null; }
        return;
      }
      const lv = this.mapLevel(iw * s * dpr);
      if (lv !== this.baseLevel) {
        lv.style.width = iw + "px"; lv.style.height = ih + "px";
        this.base.textContent = "";
        this.base.appendChild(lv);
        this.baseLevel = lv;
      }
      this.base.style.transform = "translate(" + tx.toFixed(2) + "px," + ty.toFixed(2) + "px) scale(" + s.toFixed(5) + ")";
    }

    // Size the canvas to its box at the screen's pixel density (sharp on phones / the Duo).
    fitCanvas() {
      const c = this.canvas, box = this.stack.parentElement;
      if (!box) return false;
      // a square on phones; on the desktop dashboard the map fills its whole card
      const fill = document.documentElement.classList.contains("wide");
      let w = Math.floor(box.clientWidth), h = Math.floor(box.clientHeight);
      if (!fill) w = h = Math.min(w, h);
      if (w <= 0 || h <= 0) return false;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      if (w !== this.vw || h !== this.vh || dpr !== this.dpr) {
        this.vw = w; this.vh = h; this.dpr = dpr;
        this.stack.style.width = w + "px"; this.stack.style.height = h + "px";
        c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
        this.clamp();
        this.dirty = true;
      }
      return true;
    }

    frame(t) {
      const c = this.canvas;
      if (document.hidden || !c.offsetParent) { this.lastFrame = t; return; } // tab not shown: no work
      if (!this.fitCanvas()) return;
      const dt = Math.min(0.1, this.lastFrame ? (t - this.lastFrame) / 1000 : 0.016);
      this.lastFrame = t;
      const moving = this.step(dt);
      if (!moving && !this.dirty) return;
      this.dirty = false;
      try { this.renderInner(); } catch (e) {
        this.errCount = (this.errCount || 0) + 1;
        if (this.errCount <= 5) this.jserr("render #" + this.errCount + ": " + (e && e.stack ? e.stack : e));
      }
    }

    // Advance the player marker and the camera by dt seconds; true while still moving.
    step(dt) {
      let moving = false;
      const ease = (rate) => 1 - Math.exp(-dt * rate);
      if (this.target) {
        // Updates arrive every ~100 ms. Instead of chasing the newest one (fast-slow-fast),
        // replay them at a steady speed slightly in the past: smooth, constant movement.
        const S = this.samples, now = performance.now();
        const delay = Math.min(250, Math.max(60, this.interval * 1.15));
        const rt = now - delay;
        let x = this.target.x, y = this.target.y;
        if (S.length >= 2 && rt < S[S.length - 1].t) {
          let i = S.length - 1;
          while (i > 0 && S[i - 1].t > rt) i--;
          const a = S[Math.max(0, i - 1)], b = S[i];
          const f = b.t > a.t ? Math.min(1, Math.max(0, (rt - a.t) / (b.t - a.t))) : 1;
          x = a.x + (b.x - a.x) * f; y = a.y + (b.y - a.y) * f;
          moving = true;
        }
        if (!this.disp) this.disp = { x, y };
        else if (this.disp.x !== x || this.disp.y !== y) { this.disp.x = x; this.disp.y = y; moving = true; }
      } else this.disp = null;
      if (this.rot != null) {
        if (this.dispRot == null) this.dispRot = this.rot;
        let d = this.rot - this.dispRot;
        d = Math.atan2(Math.sin(d), Math.cos(d)); // shortest way round
        if (Math.abs(d) > 0.002) { this.dispRot += d * ease(14); moving = true; } else this.dispRot = this.rot;
      }

      if (this.cam != null) {
        if (this.dispCam == null) this.dispCam = this.cam;
        let d = this.cam - this.dispCam;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        if (Math.abs(d) > 0.002) { this.dispCam += d * ease(14); moving = true; } else this.dispCam = this.cam;
      } else this.dispCam = null;

      const p = this.disp;
      if (p) {
        if (this.autoFrame && this.buf.length >= 4) {
          let mx = 0, my = 0;
          for (const b of this.buf) { mx += b.x; my += b.y; }
          mx /= this.buf.length; my /= this.buf.length;
          let dev = 0;
          for (const b of this.buf) dev = Math.max(dev, Math.abs(b.x - mx) * (this.SF.x / 2), Math.abs(b.y - my) * (this.SF.y / 2));
          const target = Math.min(2.5, Math.max(ZOOM_MIN, 600 / Math.max(dev, 60)));
          // re-zoom only when the change is worth seeing, then settle (no endless tiny zooming)
          const gap = target - this.scale;
          if (!this.zooming && Math.abs(gap) > this.scale * 0.06) this.zooming = true;
          let ds = 0;
          if (this.zooming) {
            ds = gap * ease(1.2);
            if (Math.abs(gap) < this.scale * 0.004) { ds = gap; this.zooming = false; }
          }
          const dx = (mx - this.cx) * ease(0.8), dy = (my - this.cy) * ease(0.8);
          this.scale += ds; this.cx += dx; this.cy += dy;
          if (ds !== 0 || Math.abs(dx) + Math.abs(dy) > 0.001) moving = true;
        } else if (this.follow) {
          if (this.cx !== p.x || this.cy !== p.y) moving = true;
          this.cx = p.x; this.cy = p.y;
        } else if (this.manualAnchor) {
          // explore mode: the view moves with the player, keeping the same spot on screen
          this.cx += p.x - this.manualAnchor.x;
          this.cy += p.y - this.manualAnchor.y;
        }
        this.manualAnchor = { x: p.x, y: p.y };
        this.lastCoords = p;
      } else {
        this.manualAnchor = null;
        this.lastCoords = null;
      }
      this.clamp();
      return moving;
    }

    // Loads the zone's map (asynchronously). Fire and forget: the drawing shows
    // "loading…" until the picture is ready, and an "offline map" badge if it fails.
    async loadImage(zoneId) {
      if (zoneId == null) {
        this.zoneId = null;
        this.img = null;
        this.imgW = 100;
        this.imgH = 100;
        this.resolved = null;
        this.loading = false;
        this.pendingZoneId = null;
        this.pois = null;
        this.poiSource = null;
        return;
      }
      if (this.zoneId === zoneId) {
        if (this.img || this.resolved === false) return;   // already done (with a picture, or offline)
        if (this.loading) return;                          // already looking this zone up
      }
      // zone change: drop the old picture right away, never show the wrong map, not even for a frame,
      // and reset the view: zoom 1 (all visible) and follow on
      this.zoneId = zoneId;
      this.img = null;
      this.imgW = 100;
      this.imgH = 100;
      this.resolved = null;
      this.loading = true;
      this.pendingZoneId = zoneId;
      this.scale = ZOOM_MIN;
      this.follow = true;
      this.autoFrame = true;
      this.mode = "auto";
      this.buf = [];
      this.manualAnchor = null;
      this.lastPos = null;
      this.pois = null; // zone change: drop the old markers right away, never show another zone's markers
      this.poiSource = null;
      await this.resolveAndLoad(zoneId);
      this.loading = false;
      // the zone may have changed while waiting on the network
      if (this.pendingZoneId !== zoneId) return;
      // the zone's points of interest: one request per page, cached, fails quietly
      if (this.resolved && this.resolved.rowId) await this.loadPois(this.resolved.rowId);
    }

    async resolveAndLoad(zoneId) {
      let resolved;
      try {
        resolved = await this.resolveKey(zoneId);
      } catch (e) {
        resolved = null;
      }
      // the zone may have changed while waiting on the network
      if (this.pendingZoneId !== zoneId) return;
      if (!resolved) {
        this.resolved = false; // offline: keep the grid and a small badge, without retrying every frame
        return;
      }
      this.resolved = resolved;
      await this.loadAsset(resolved);
    }

    // zone.id -> {key,index} of the Map sheet. Checks the localStorage cache first,
    // otherwise asks XIVAPI v2 (6 s timeout). Returns null on any failure.
    async resolveKey(zoneId) {
      // 1) localStorage cache
      let cache = {};
      try {
        cache = JSON.parse(localStorage.getItem(MAP_CACHE_KEY) || "{}");
      } catch (e) { /* no localStorage: carry on without the cache */ }
      const hit = cache[zoneId];
      if (hit && hit.key && hit.sf && hit.sf.x && hit.sf.y && hit.rowId)
        return { key: hit.key, index: hit.index || "00", sf: hit.sf, rowId: hit.rowId };

      // 2) XIVAPI v2: find the Map row whose TerritoryType == zone.id
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), RESOLVE_TIMEOUT_MS);
      let data;
      try {
        const url =
          XIVAPI_BASE +
          "/api/search?sheets=Map&fields=Id,SizeFactor&query=" +
          encodeURIComponent("TerritoryType=" + zoneId);
        const r = await fetch(url, { signal: controller.signal });
        if (!r.ok) return null;
        data = await r.json();
      } catch (e) {
        return null;
      } finally {
        clearTimeout(timer);
      }

      const results = data.results || data.rows || [];
      // prefer the main "/00" row (the whole zone); /01+ are sub-areas
      let row = results.find((r) => { const idv = (r.fields || {}).Id; const t = idv && idv.value !== undefined ? idv.value : idv; return String(t || "").endsWith("/00"); }) || results[0];
      if (!row) return null;
      const rowId = row.row_id; // row_id of the Map row: the key for the marker lookup (DataKey)
      const fields = row.fields || {};
      const idv = fields.Id;
      const idStr = idv && idv.value !== undefined ? idv.value : idv;
      if (!idStr) return null;
      // SizeFactor: v2 returns the field as a number or as {value:N}; accept both
      let sfv = fields.SizeFactor;
      if (sfv && typeof sfv === "object" && sfv.value !== undefined) sfv = sfv.value;
      const sf = Number.isFinite(sfv) && sfv > 0 ? { x: sfv, y: sfv } : null;
      // Id looks like "s1d1/00" (sheetKey/index); index defaults to "00"
      const parts = String(idStr).split("/");
      const resolved = { key: parts[0], index: parts[1] || "00", sf, rowId };

      // save to the cache for the next zone change (rowId included)
      try {
        cache[zoneId] = resolved;
        localStorage.setItem(MAP_CACHE_KEY, JSON.stringify(cache));
      } catch (e) { /* no cache: carry on without saving */ }
      return resolved;
    }

    async loadAsset(resolved) {
      const url =
        XIVAPI_BASE + "/api/asset/map/" + resolved.key + "/" + resolved.index + "?format=jpg";
      const img = new Image();
      const ok = await new Promise((res) => {
        img.onload = () => res(true);
        img.onerror = () => res(false);
        img.src = url;
      });
      // drop it if the zone changed while the picture downloaded
      if (this.pendingZoneId === null) return;
      if (ok) {
        this.img = img;
        this.imgW = img.naturalWidth || 100;
        this.imgH = img.naturalHeight || 100;
        this.SF = (resolved && resolved.sf) ? resolved.sf : { x: 100, y: 100 };
        this.buf = []; this.manualAnchor = null; if (this.autoFrame) { this.scale = ZOOM_MIN; }
        this.dirty = true;
      }
    }

    // Fetches the MapMarker rows for the zone's map (rowId of the Map row).
    // xivapi FALLBACK: only used when the game doesn't send state.pois (outside the game).
    // One request per page, following the `next` cursor to the end. 8 s timeout, fails quietly.
    // Result: this.pois = [{x, y, icon, name}] in the API's raw values (X,Y ~0..1024),
    // cached in memory only (POI_MEM, keyed by mapRowId), not in localStorage.
    async loadPois(mapRowId) {
      if (this.pois != null) return; // already loaded for this zone (from the game or the API)
      const hit = POI_MEM.get(mapRowId);
      if (hit) { this.pois = hit; this.poiSource = "api"; return; }

      const pois = [];
      let cursor = null;
      for (let pages = 0; pages < 8; pages++) { // safety limit; normally ends with the `next` cursor
        let url =
          XIVAPI_BASE +
          "/api/search?sheets=MapMarker&fields=X,Y,Icon,PlaceNameSubtext.Name&query=" +
          encodeURIComponent("DataKey=" + mapRowId) +
          "&limit=" + POI_LIMIT;
        if (cursor) url += "&cursor=" + encodeURIComponent(cursor);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), POI_TIMEOUT_MS);
        let data;
        try {
          const r = await fetch(url, { signal: controller.signal });
          if (!r.ok) break;
          data = await r.json();
        } catch (e) {
          this.jserr("loadPois fetch page falhou: " + (e && e.message ? e.message : e));
          break; // fails quietly in the UI, but is logged for diagnosis
        } finally {
          clearTimeout(timer);
        }
        const results = data.results || data.rows || [];
        for (const res of results) {
          const f = res.fields || {};
          if (!f.Icon || !f.Icon.id) continue; // no icon: draw nothing
          const x = Number(f.X), y = Number(f.Y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          // xivapi raw px2048 -> game coords at ingestion (docs formula; renderer consumes coords)
          pois.push({
            x: x * 2 / this.SF.x + 1, y: y * 2 / this.SF.y + 1,
            icon: Number(f.Icon.id),
            name: (f.PlaceNameSubtext && f.PlaceNameSubtext.fields && f.PlaceNameSubtext.fields.Name) || ""
          });
        }
        cursor = data.next;
        if (!cursor || results.length < POI_LIMIT) break; // no more pages
      }

      this.pois = pois; // [] when there are no markers or the lookup failed
      this.poiSource = "api"; // fallback in use: a small badge in the drawing
      this.jserr("loadPois row=" + mapRowId + " -> " + pois.length + " markers (API)");
      POI_MEM.set(mapRowId, pois); // memory only, not localStorage
    }

    // Takes the points of interest from the game state (state.pois, already in px2048 matching the player marker).
    // Call it on every new state, after the zone's loadImage, so the game's markers replace
    // the API fallback and another zone's markers never show.
    setPois(pois) {
      const have = Array.isArray(pois) && pois.length > 0;
      this.pois = have ? pois : null; // null => no game data: the xivapi fallback can run again
      this.poiSource = have ? "game" : null;
    }

    // ---- view ----

    // Keeps the centre so the picture never leaves the screen: when the visible part is
    // smaller than the picture (zoom > 1), the centre can move up to the picture's edges;
    // when the whole picture fits (scale 1), the centre stays in the middle.
    // STANDARD (xivapi/ffxiv-datamining MapCoordinates.md): coord = px/SF*2 + 1 on the 2048 picture.
    // px = (coord-1)*SF/2; y inverted (north at the top). Scaled by imgW/2048 for other picture sizes.
    // Y_FLIP: if a test at a known landmark shows the marker mirrored vertically
    // (e.g. walking north moves the marker down), flip it here: the only place for that.
    xImg(x) { return (x - 1) * (this.SF.x / 2) * (this.imgW / 2048); }
    yImg(y) { return Y_FLIP ? (y - 1) * (this.SF.y / 2) * (this.imgH / 2048)
                            : this.imgH - (y - 1) * (this.SF.y / 2) * (this.imgH / 2048); }
    imgXToCoord(px) { return px * 2 / this.SF.x * (2048 / this.imgW) + 1; }
    imgYToCoord(py) { return (Y_FLIP ? py : this.imgH - py) * 2 / this.SF.y * (2048 / this.imgH) + 1; }

    clamp() {
      const c = this.canvas;
      const W = this.vw || c.width, H = this.vh || c.height;
      const iw = this.imgW, ih = this.imgH;
      const fit = Math.min(W / iw, H / ih);
      const s_eff = this.scale * fit;
      const vx = W / (2 * s_eff); // half the visible width, in picture px
      const vy = H / (2 * s_eff);
      let minX = vx, maxX = Math.max(vx, iw - vx);
      let minY = vy, maxY = Math.max(vy, ih - vy);
      const cx_img = Math.min(Math.max(this.xImg(this.cx), minX), maxX);
      const cy_img = Math.min(Math.max(this.yImg(this.cy), minY), maxY);
      this.cx = this.imgXToCoord(cx_img);
      this.cy = this.imgYToCoord(cy_img);
      // edges of the coord span (independent of Y_FLIP): take the bigger of the two origins
      this.cx = Math.min(Math.max(this.cx, 1), this.imgXToCoord(this.imgW));
      this.cy = Math.min(Math.max(this.cy, 1), Math.max(this.imgYToCoord(0), this.imgYToCoord(this.imgH)));
    }

    // Changes the zoom, optionally keeping the screen point (aboutX, aboutY) over the
    // same map point (zoom around the cursor / finger).
    setScale(next, aboutX, aboutY) {
      this.dirty = true;
      next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
      const c = this.canvas;
      const W = this.vw || c.width, H = this.vh || c.height;
      const iw = this.imgW, ih = this.imgH;
      const fit = this.img ? Math.min(W / iw, H / ih) : Math.min(W / iw, H / ih);
      if (aboutX == null) {
        this.scale = next;
        this.clamp();
        return;
      }
      const s_eff = this.scale * fit;
      const cx_img = this.xImg(this.cx);
      const cy_img = this.yImg(this.cy);
      // the map point under the screen point, before the change
      const ux = cx_img + (aboutX - W / 2) / s_eff;
      const uy = cy_img + (aboutY - H / 2) / s_eff;
      this.scale = next;
      const s2 = this.scale * fit;
      // new centre that keeps (ux, uy) at (aboutX, aboutY)
      this.cx = this.imgXToCoord(ux - (aboutX - W / 2) / s2);
      this.cy = this.imgYToCoord(uy - (aboutY - H / 2) / s2);
      this.clamp();
    }

    // +/− only change the zoom; the framing keeps following the player
    // (autoFrame on; if it was off, the manual anchor that moves with the player stays)
    zoomIn() {
      if (!this.autoFrame && !this.follow) this.mode = "explore";
      this.setScale(this.scale * ZOOM_STEP, this.vw / 2, this.vh / 2);
    }

    zoomOut() {
      if (!this.autoFrame && !this.follow) this.mode = "explore";
      this.setScale(this.scale / ZOOM_STEP, this.vw / 2, this.vh / 2);
    }

    // ◎ cycles the modes: AUTO (frames where you move) -> FOLLOW (you in the centre) -> EXPLORE.
    // dragging or ± also switch to EXPLORE.
    toggleFollow() {
      this.dirty = true;
      if (this.autoFrame) {
        this.autoFrame = false; this.follow = true; this.mode = "follow";
      } else if (this.follow) {
        this.follow = false; this.mode = "explore";
      } else {
        this.autoFrame = true; this.follow = false; this.buf = []; this.manualAnchor = null; this.mode = "auto";
      }
      this.syncFollowBtn();
    }

    modeLabel() { return this.autoFrame ? "auto" : (this.follow ? "follow" : "explore"); }

    syncFollowBtn() {
      const b = $("map-follow");
      if (!b) return;
      const label = this.modeLabel();
      b.textContent = label === "auto" ? "◎" : (label === "follow" ? "◉" : "◇");
      b.title = T("map.mode.title", { m: T("map.mode." + label) });
    }

    // Drags the view (dx, dy in screen px). Turns follow off: you took over the centre.
    pan(dx, dy) {
      this.dirty = true;
      this.follow = false; this.autoFrame = false; this.mode = "explore";
      const c = this.canvas;
      const iw = this.imgW, ih = this.imgH;
      const fit = Math.min(this.vw / iw, this.vh / ih);
      const s_eff = this.scale * fit;
      this.cx -= dx * (2 / this.SF.x) * (2048 / iw) / s_eff;
      // Y_FLIP: coords grow toward the south (down the screen). Dragging the finger down (dy > 0)
      // must slide the map down => the view moves north => the centre's coord gets smaller.
      this.cy += (Y_FLIP ? -dy : dy) * (2 / this.SF.y) * (2048 / ih) / s_eff;
      this.manualAnchor = this.lastCoords ? { x: this.lastCoords.x, y: this.lastCoords.y } : null;
      this.clamp();
      this.syncFollowBtn();
    }

    // Called for every game update: remember where the player is; frame() draws.
    render(mapCoords) {
      this.dirty = true;
      if (!mapCoords) { this.target = null; return; }
      const pt = { x: mapCoords.x, y: mapCoords.y };
      if (this.lastPos && Math.abs(pt.x - this.lastPos.x) + Math.abs(pt.y - this.lastPos.y) > 25) {
        // teleport: jump instead of gliding across the map
        this.buf = []; this.cx = pt.x; this.cy = pt.y; this.disp = { x: pt.x, y: pt.y }; this.samples = [];
      }
      this.lastPos = pt;
      this.target = pt;
      const now = performance.now();
      const S = this.samples;
      if (S.length) {
        const gap = now - S[S.length - 1].t;
        if (gap > 20 && gap < 1000) this.interval += (gap - this.interval) * 0.2; // measured update rate
        if (gap > 1000) S.length = 0;
      }
      S.push({ t: now, x: pt.x, y: pt.y });
      if (S.length > 12) S.shift();
      this.buf.push(pt);
      if (this.buf.length > 90) this.buf.shift();
    }

    jserr(m) {
      if (window.DuoNative && window.DuoNative.log) { try { window.DuoNative.log("MAP " + m); } catch (e2) { /* noop */ } }
      if (window.console && console.warn) console.warn("MAP " + m);
    }

    renderInner() {
      const c = this.canvas, ctx = this.ctx, W = this.vw, H = this.vh, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // draw in CSS pixels

      const iw = this.imgW, ih = this.imgH;
      const fit = Math.min(W / iw, H / ih);
      const s_eff = this.scale * fit;

      const cx_img = this.xImg(this.cx);
      const cy_img = this.yImg(this.cy);

      ctx.save();
      ctx.setTransform(dpr * s_eff, 0, 0, dpr * s_eff, dpr * (W / 2 - s_eff * cx_img), dpr * (H / 2 - s_eff * cy_img));


      // map picture: position the base layer (no pixels redrawn here)
      this.placeBase(iw, ih, s_eff, W / 2 - s_eff * cx_img, H / 2 - s_eff * cy_img, dpr);

      // grid: a line every 10 map coord units, clipped to the canvas
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1 / s_eff;
      const gridMax = Math.ceil(Math.max(this.imgXToCoord(iw), 100) / GRID_STEP) * GRID_STEP;
      for (let m = 0; m <= gridMax; m += GRID_STEP) {
        const x = this.xImg(m);
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ih); ctx.stroke();
        const y = this.yImg(m);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(iw, y); ctx.stroke();
      }
      ctx.restore();

      // labels 0/10/.../100 on the main lines, fixed size on screen, only those that fit
      ctx.fillStyle = C.label;
      ctx.font = "12px sans-serif";
      ctx.textBaseline = "middle";
      for (let m = 0; m <= gridMax; m += GRID_STEP) {
        const sx = W / 2 + (this.xImg(m) - cx_img) * s_eff; // vertical line x = m
        if (sx >= 0 && sx <= W) {
          ctx.textAlign = "center";
          ctx.fillText(String(m), sx, 16);
        }
        const sy = H / 2 + (this.yImg(m) - cy_img) * s_eff; // horizontal line y = m
        if (sy >= 0 && sy <= H) {
          ctx.textAlign = "start";
          ctx.fillText(String(m), 10, sy);
        }
      }
      ctx.textAlign = "start";

      // Markers: the zone's fixed points (pois) and the ones that change while you play (live:
      // quests, flag, gathering). Drawn with the game's own icon; a simple shape until it loads.
      const proj = (x, y) => [W / 2 + (this.xImg(x) - cx_img) * s_eff, H / 2 + (this.yImg(y) - cy_img) * s_eff];
      const redraw = () => { this.dirty = true; };
      // search area of a quest / duty objective: "it's somewhere in here"
      const drawArea = (p) => {
        const [sx, sy] = proj(p.x, p.y);
        const rad = Math.max(0, (this.xImg(p.x + p.r) - this.xImg(p.x)) * s_eff);
        if (rad < 4 || sx < -rad || sx > W + rad || sy < -rad || sy > H + rad) return;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fillStyle = C.questArea;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = C.questEdge;
        ctx.stroke();
        ctx.setLineDash([]);
      };
      const drawMarker = (p, isLive) => {
        if (!p.icon) return; // an area without an icon: the circle is all there is
        const [sx, sy] = proj(p.x, p.y);
        const kind = POI_AETHERYTE_ICONS.has(p.icon) ? "aetheryte"
          : POI_AETHERNET_ICONS.has(p.icon) ? "aethernet"
          : POI_DISTRICT_ICONS.has(p.icon) ? "district" : "default";
        // icon size grows a little with zoom, like the in-game map
        const size = Math.max(p.obj ? 22 : 16, Math.min(36, (p.obj ? 28 : isLive ? 24 : 20) * (0.9 + 0.22 * (this.scale - 1))));
        const r = size / 2;
        if (sx < -size || sx > W + size || sy < -size || sy > H + size) return;
        const img = markerIcon(p.icon, redraw);
        if (img) {
          ctx.drawImage(img, sx - r, sy - r, size, size);
        } else {
          const rr = r * 0.6;
          ctx.beginPath();
          if (kind === "aetheryte") {
            ctx.moveTo(sx, sy - rr); ctx.lineTo(sx + rr, sy); ctx.lineTo(sx, sy + rr); ctx.lineTo(sx - rr, sy); ctx.closePath();
          } else if (kind === "district") {
            ctx.moveTo(sx, sy + rr); ctx.lineTo(sx - rr, sy - rr); ctx.lineTo(sx + rr, sy - rr); ctx.closePath();
          } else {
            ctx.arc(sx, sy, rr * 0.8, 0, Math.PI * 2);
          }
          ctx.fillStyle = kind === "aetheryte" ? C.aetheryte : (kind === "default" ? C.def : C.commerce);
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = C.pinStroke;
          ctx.stroke();
        }
        // name under the marker, fading in as you zoom (keeps the overview clean)
        const nm = p.label || p.name ||
          (kind === "aetheryte" ? T("map.label.aetheryte") : kind === "aethernet" ? T("map.label.aethernet") : "");
        if (nm && !isLive) {
          const a = 0.38 + 0.62 * Math.min(1, Math.max(0, (this.scale - 1) / 1.4));
          ctx.save();
          ctx.globalAlpha = a;
          ctx.font = "600 " + Math.round(10 + 2.5 * (this.scale - 1)) + "px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.lineWidth = 3;
          ctx.lineJoin = "round";
          ctx.strokeStyle = C.halo;
          ctx.strokeText(nm, sx, sy + r + 2);
          ctx.fillStyle = C.ink;
          ctx.fillText(nm, sx, sy + r + 2);
          ctx.restore();
        }
      };
      // camera view cone first, so markers and party members stay on top of it
      if (this.lastCoords && this.dispCam != null) {
        const [sx, sy] = proj(this.lastCoords.x, this.lastCoords.y);
        if (this.dispCam != null) {
          const spr = this.coneSprite();
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(Math.PI - this.dispCam);
          ctx.drawImage(spr.canvas, -spr.len, -spr.len, spr.len * 2, spr.len * 2);
          ctx.restore();
        }
      }
      if (this.img) {
        this.drawFlagLine(ctx, proj);
        if (this.pois) for (const p of this.pois) drawMarker(p, false);
        for (const f of this.fates) this.drawFate(ctx, f, proj, s_eff, W, H, redraw);
        // the game also lists FATEs among its live markers: drawn above already, with progress
        const nearFate = (p) => this.fates.some((f) => Math.abs(f.x - p.x) < 0.8 && Math.abs(f.y - p.y) < 0.8);
        // a flag just removed here: its marker may still be in the game's list for a moment
        const gone = !this.flag && this.gameFlag ? this.gameFlag : null;
        const isGone = (p) => gone && Math.abs(p.x - gone.x) < 0.3 && Math.abs(p.y - gone.y) < 0.3;
        const live = this.live.filter((p) => (!this.fates.length || !nearFate(p)) && !isGone(p));
        for (const p of live) if (p.r > 0) drawArea(p);
        for (const p of live) drawMarker(p, true);
        // where to go next when it's off the edge: an arrow on the edge pointing at it, like the minimap's
        for (const p of live) if (p.obj) this.drawEdgeArrow(ctx, proj(p.x, p.y), W, H);
        this.drawFlagPulse(ctx, proj, W, H);
      }

      // party members: small blue dots, like the in-game minimap
      for (const m of this.party) {
        const [sx, sy] = proj(m.mapCoords.x, m.mapCoords.y);
        if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) continue;
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fillStyle = C.party;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = C.pinStroke;
        ctx.stroke();
      }

      // you: the game's marker, a cyan teardrop whose point shows where your character faces,
      // with the camera's view cone behind it (the cone follows the camera, not the character)
      if (this.lastCoords) {
        const [sx, sy] = proj(this.lastCoords.x, this.lastCoords.y);
        const R = 9, TIP = 17;               // round part radius, distance of the point
        const beta = Math.acos(R / TIP);     // where the sides meet the circle
        ctx.save();
        ctx.translate(sx, sy);
        if (this.dispRot != null) ctx.rotate(Math.PI - this.dispRot); // game 0 = south; drawn pointing up
        const HOLE = 3.4; // see-through centre, like the game's marker
        const outline = () => {
          ctx.beginPath();
          if (this.dispRot != null) {
            ctx.moveTo(0, -TIP);
            ctx.arc(0, 0, R, -Math.PI / 2 + beta, -Math.PI / 2 - beta + Math.PI * 2);
            ctx.closePath();
          } else {
            ctx.arc(0, 0, R, 0, Math.PI * 2);
          }
        };
        // body with a hole in the middle (even-odd fill leaves the centre empty)
        outline();
        ctx.moveTo(HOLE, 0);
        ctx.arc(0, 0, HOLE, 0, Math.PI * 2);
        ctx.shadowColor = C.youShadow; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
        const grad = ctx.createLinearGradient(0, -TIP, 0, R);
        grad.addColorStop(0, C.you); grad.addColorStop(1, C.youDeep);
        ctx.fillStyle = grad;
        ctx.fill("evenodd");
        ctx.shadowColor = "transparent";
        // thin grey edge around the teardrop and the hole
        ctx.lineWidth = 1;
        ctx.strokeStyle = C.youEdge;
        ctx.stroke();
        // bright cyan ring around the hole
        ctx.beginPath();
        ctx.arc(0, 0, HOLE + 1.6, 0, Math.PI * 2);
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = C.youRing;
        ctx.stroke();
        ctx.restore();
      }

      // online map status (a small badge in a corner, set once per zone)
      if (this.poiSource === "api") {
        // xivapi fallback (outside the game): a small notice above the status badge
        ctx.fillStyle = C.offline;
        ctx.font = "12px sans-serif";
        ctx.textAlign = "end";
        ctx.textBaseline = "bottom";
        ctx.fillText(T("map.apiPois"), W - 10, H - 26);
        ctx.textAlign = "start";
        ctx.textBaseline = "alphabetic";
      }
      if (this.resolved === false) {
        this.drawBadge(ctx, W, H, T("map.offline"));
      } else if (!this.img && this.loading) {
        this.drawBadge(ctx, W, H, T("map.loading"));
      }
    }

    // A FATE: its area as a soft gold circle, the game's icon, a progress ring around the icon,
    // and "Lv 50 · 45% · 12:30" under it (the name too once zoomed in).
    drawFate(ctx, f, proj, s_eff, W, H, redraw) {
      if (typeof f.x !== "number" || typeof f.y !== "number") return;
      const [sx, sy] = proj(f.x, f.y);
      const rad = Math.max(0, (this.xImg(f.x + (f.r || 0)) - this.xImg(f.x)) * s_eff);
      if (sx < -rad - 60 || sx > W + rad + 60 || sy < -rad - 60 || sy > H + rad + 60) return;
      ctx.save();
      if (rad > 12) {
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fillStyle = C.fateArea;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = C.fateEdge;
        ctx.stroke();
      }
      const size = Math.max(20, Math.min(34, 24 * (0.9 + 0.2 * (this.scale - 1))));
      const r = size / 2;
      // progress ring
      const pr = r + 4;
      ctx.beginPath();
      ctx.arc(sx, sy, pr, 0, Math.PI * 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = C.fateTrack;
      ctx.stroke();
      const p = Math.max(0, Math.min(100, f.p | 0));
      if (p > 0) {
        ctx.beginPath();
        ctx.arc(sx, sy, pr, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p) / 100);
        ctx.strokeStyle = C.fate;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      const img = markerIcon(f.ic, redraw);
      if (img) ctx.drawImage(img, sx - r, sy - r, size, size);
      else {
        ctx.beginPath();
        ctx.arc(sx, sy, r * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = C.fate;
        ctx.fill();
      }
      // label
      const t = Math.max(0, f.t | 0);
      const time = t > 0 ? Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0") : "";
      const parts = [f.lv ? T("ui.lv", { n: f.lv }) : "", p + "%", time].filter(Boolean);
      const lines = [parts.join(" · ")];
      if (this.scale >= 1.8 && f.n) lines.unshift(f.n);
      ctx.font = "700 " + Math.round(10.5 + 2 * Math.min(1.5, this.scale - 1)) + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      let y = sy + pr + 4;
      for (const ln of lines) {
        ctx.strokeStyle = C.halo;
        ctx.strokeText(ln, sx, y);
        ctx.fillStyle = C.ink;
        ctx.fillText(ln, sx, y);
        y += 14;
      }
      ctx.restore();
    }

    // A dashed line from you to the map flag, with the distance in yalms (one map unit = 50 yalms
    // on every map) in a pill half-way along.
    drawFlagLine(ctx, proj) {
      const f = this.flag, me = this.lastCoords;
      if (!f || !me) return;
      const [ax, ay] = proj(me.x, me.y), [bx, by] = proj(f.x, f.y);
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 18) return; // standing on it
      const yalms = Math.round(Math.hypot(f.x - me.x, f.y - me.y) * 50);
      ctx.save();
      ctx.lineCap = "round";
      ctx.setLineDash([2, 7]);
      ctx.lineWidth = 5;
      ctx.strokeStyle = C.halo;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = C.flag;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.setLineDash([]);
      if (len > 70) {
        const label = yalms.toLocaleString() + " y";
        ctx.font = "700 12px system-ui, sans-serif";
        const w = ctx.measureText(label).width + 14, h = 20;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        ctx.fillStyle = C.flag;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(mx - w / 2, my - h / 2, w, h, 10); else ctx.rect(mx - w / 2, my - h / 2, w, h);
        ctx.fill();
        ctx.fillStyle = "#1a1208";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, mx, my + 0.5);
      }
      ctx.restore();
    }

    // An arrow on the edge of the map pointing at an objective that's out of view.
    drawEdgeArrow(ctx, [px, py], W, H) {
      const m = 22;
      if (px >= m && px <= W - m && py >= m && py <= H - m) return;
      const cx = W / 2, cy = H / 2, dx = px - cx, dy = py - cy;
      const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-6), (H / 2 - m) / Math.abs(dy || 1e-6));
      const ax = cx + dx * k, ay = cy + dy * k, ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(11, 0); ctx.lineTo(-7, -9); ctx.lineTo(-3, 0); ctx.lineTo(-7, 9); ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 4;
      ctx.strokeStyle = C.halo;
      ctx.stroke();
      ctx.fillStyle = C.questEdge;
      ctx.fill();
      ctx.restore();
    }

    // Remove the game's map flag (the HUD button that shows while one is set).
    removeFlag() {
      this.flag = null;
      this.hold(null);
      $("map-unflag").classList.add("hidden");
      this.dirty = true;
      if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) { /* noop */ }
      if (window.__txDemo) { window.__demoFlag = { removed: true }; return; }
      window.apiFetch("/api/command", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "unflag" }) }).catch(() => { /* offline */ });
    }

    // Expanding rings where a flag was just placed (about a second).
    drawFlagPulse(ctx, proj, W, H) {
      const fp = this.flagPulse;
      if (!fp) return;
      const k = (performance.now() - fp.t0) / 900;
      if (k >= 1) { this.flagPulse = null; return; }
      const [sx, sy] = proj(fp.x, fp.y);
      ctx.save();
      for (const d of [0, 0.35]) {
        const kk = k - d;
        if (kk <= 0) continue;
        ctx.beginPath();
        ctx.arc(sx, sy, 6 + 30 * kk, 0, Math.PI * 2);
        ctx.lineWidth = 3;
        ctx.strokeStyle = C.flag;
        ctx.globalAlpha = 1 - kk;
        ctx.stroke();
      }
      ctx.restore();
      this.dirty = true; // keep animating
    }

    // Screen point (CSS px in the canvas) -> map coordinates, or null without a map picture.
    screenToCoord(px, py) {
      if (!this.img) return null;
      const c = this.canvas;
      const W = this.vw || c.width, H = this.vh || c.height;
      const fit = Math.min(W / this.imgW, H / this.imgH);
      const s_eff = this.scale * fit;
      const ix = this.xImg(this.cx) + (px - W / 2) / s_eff;
      const iy = this.yImg(this.cy) + (py - H / 2) / s_eff;
      if (ix < 0 || iy < 0 || ix > this.imgW || iy > this.imgH) return null;
      return { x: this.imgXToCoord(ix), y: this.imgYToCoord(iy) };
    }

    // Long-press (touch) or right-click (mouse): put the game's map flag there.
    placeFlag(px, py) {
      const at = this.screenToCoord(px, py);
      if (at) this.flagAt(at.x, at.y);
    }

    // Put the game's map flag on these map coordinates (also used by Up next and Nearby).
    flagAt(ax, ay) {
      const x = Math.round(ax * 10) / 10, y = Math.round(ay * 10) / 10;
      this.flagPulse = { x, y, t0: performance.now() };
      this.dirty = true;
      if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) { /* noop */ }
      this.flag = { x, y };
      this.hold({ x, y });
      $("map-unflag").classList.remove("hidden");
      if (window.__txDemo) { window.__demoFlag = { x, y }; return; }
      window.apiFetch("/api/command", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "flag", x, y }),
      }).catch(() => { /* offline: nothing to do */ });
    }

    drawBadge(ctx, W, H, text) {
      ctx.fillStyle = C.offline;
      ctx.font = "16px sans-serif";
      ctx.textAlign = "end";
      ctx.textBaseline = "bottom";
      ctx.fillText(text, W - 10, H - 10);
      ctx.textAlign = "start";
      ctx.textBaseline = "alphabetic";
    }

    // ---- HUD and input ----

    bindHUD() {
      const inB = $("map-zoom-in");
      const outB = $("map-zoom-out");
      const folB = $("map-follow");
      const unB = $("map-unflag");
      if (unB) unB.addEventListener("click", (e) => { e.preventDefault(); this.removeFlag(); });
      if (inB) inB.addEventListener("click", (e) => { e.preventDefault(); this.zoomIn(); });
      if (outB) outB.addEventListener("click", (e) => { e.preventDefault(); this.zoomOut(); });
      if (folB) folB.addEventListener("click", (e) => { e.preventDefault(); this.toggleFollow(); });
      if (window.I18N) window.I18N.onChange(() => this.syncFollowBtn());
      this.syncFollowBtn();
    }

    bindInput() {
      const c = this.canvas;
      let panX = null;
      let panY = null;
      let pinch = false;
      let pinchScale = 1;
      let pinchD0 = 0;
      let pinchMx = 0;
      let pinchMy = 0;

      // Leaving "follow" only once the map is really dragged or pinched: a tap or a long-press
      // (which places a flag) keeps it.
      const goExplore = () => {
        if (this.mode === "explore" && !this.follow) return;
        this.follow = false; this.autoFrame = false; this.mode = "explore";
        this.manualAnchor = this.lastCoords ? { x: this.lastCoords.x, y: this.lastCoords.y } : null;
        if (this.syncFollowBtn) this.syncFollowBtn();
      };
      let press = null; // pending long-press: {timer, x, y}
      const cancelPress = () => { if (press) { clearTimeout(press.timer); press = null; } };
      // Settings → Size zooms the page: pointer positions are in screen pixels, the map draws in page
      // pixels. Turn one into the other (z = 1 at 100 %).
      const zf = () => (window.TxZoom ? window.TxZoom(c) : 1);
      const at = (cx, cy) => { const rc = c.getBoundingClientRect(), z = zf(); return [(cx - rc.left) / z, (cy - rc.top) / z]; };

      c.addEventListener("touchstart", (e) => {
        cancelPress();
        if (e.touches.length === 2) {
          pinch = true;
          pinchD0 = dist(e.touches[0], e.touches[1]);
          pinchScale = this.scale;
          [pinchMx, pinchMy] = at((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
          goExplore();
        } else {
          panX = e.touches[0].clientX;
          panY = e.touches[0].clientY;
          const [px, py] = at(panX, panY);
          press = { x: panX, y: panY, timer: setTimeout(() => { press = null; panX = null; this.placeFlag(px, py); }, 550) };
        }
        e.preventDefault();
      }, { passive: false });

      c.addEventListener("touchmove", (e) => {
        if (pinch && e.touches.length === 2) {
          const d = dist(e.touches[0], e.touches[1]);
          this.setScale(pinchScale * (d / pinchD0), pinchMx, pinchMy);
        } else if (panX != null) {
          const t = e.touches[0];
          if (press && Math.hypot(t.clientX - press.x, t.clientY - press.y) < 10) { e.preventDefault(); return; }
          cancelPress();
          goExplore();
          const z = zf();
          this.pan((t.clientX - panX) / z, (t.clientY - panY) / z);
          panX = t.clientX;
          panY = t.clientY;
        }
        e.preventDefault();
      }, { passive: false });

      const endTouch = () => { cancelPress(); pinch = false; panX = null; };
      c.addEventListener("touchend", endTouch);
      c.addEventListener("touchcancel", endTouch);

      // right-click: flag, like the in-game map
      c.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const [x, y] = at(e.clientX, e.clientY);
        this.placeFlag(x, y);
      });

      c.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        panX = e.clientX;
        panY = e.clientY;
      });
      c.addEventListener("mousemove", (e) => {
        if (panX == null) return;
        if (e.clientX !== panX || e.clientY !== panY) goExplore();
        const z = zf();
        this.pan((e.clientX - panX) / z, (e.clientY - panY) / z);
        panX = e.clientX;
        panY = e.clientY;
      });
      c.addEventListener("mouseup", () => { panX = null; });
      c.addEventListener("mouseleave", () => { panX = null; });

      c.addEventListener("wheel", (e) => {
        e.preventDefault();
        const f = e.deltaY < 0 ? 1.25 : 1 / 1.25;
        const [x, y] = at(e.clientX, e.clientY);
        this.setScale(this.scale * f, x, y);
      }, { passive: false });
    }
  }

  window.Minimap = Minimap;
})();
