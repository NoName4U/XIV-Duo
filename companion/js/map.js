// Minimap renderer: imagem online (XIVAPI v2) como fundo, grade de setores,
// viewport com zoom/pan e marcador do player alinhado à posição real.
// A resolução zone.id -> {sheetKey,index} é assíncrona e cacheada em localStorage ("txmap.v1").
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
    };
  }
  readColors();
  new MutationObserver(() => { readColors(); if (window.__txMap) window.__txMap.dirty = true; })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // Game marker icons (same icon server as the hotbar). Cached per icon id; null while loading.
  const ICONS = new Map();
  function markerIcon(id, onReady) {
    id = id | 0;
    if (id <= 0) return null;
    if (ICONS.has(id)) { const v = ICONS.get(id); return v && v.ok ? v.img : null; }
    const n = String(id).padStart(6, "0");
    const img = new Image();
    const v = { img, ok: false };
    ICONS.set(id, v);
    img.onload = () => { v.ok = true; onReady(); };
    img.onerror = () => { ICONS.set(id, { ok: false }); };
    img.src = "https://xivapi.com/i/" + n.slice(0, 3) + "000/" + n + ".png";
    return null;
  }

  const POI_TIMEOUT_MS = 8000;
  const POI_LIMIT = 100;

  // POIs do jogo vivem so por zona/sessao: cache em memoria (mapRowId -> lista),
  // sem persistir em localStorage (txpoi.v1 aposentado p/ essa fonte).
  const POI_MEM = new Map();

  const MAP_CACHE_KEY = "txmap.v1";
  // 60311 = aetheryte (confere: marca as pedras de invocação / aetherytes).
  // Nenhum ícone de comércio/lojista apareceu nos conjuntos coletados; a classe
  // fica definida para receber ids reais quando confirmados pelos dados.
  // classes por ícone REAL (inspecionados via xivapi):
  // 60453 = cristal (aetheryte) | 60311 = chocobinho dourado (aethernet) | 60441 = triângulo (aetheryte de distrito/emerald)
  // icon sets cover BOTH marker families the game draws: static sheet ids (60xxx) and
  // runtime event-layer ids (71xxx): 71001/60453 aetheryte, 71021/60311 aethernet, 71151 district
  const POI_AETHERYTE_ICONS = new Set([60453, 71001]);
  const POI_AETHERNET_ICONS = new Set([60311, 71021]);
  const POI_DISTRICT_ICONS = new Set([60441, 71151]);

  const RESOLVE_TIMEOUT_MS = 6000;
  const XIVAPI_BASE = "https://v2.xivapi.com";
  const Y_FLIP = true; // v. teste de marco: true se norte-sul espelhado na imagem do xivapi

  const ZOOM_STEP = 1.6;
  const ZOOM_MIN = 1;
  const ZOOM_MAX = 8;
  const GRID_STEP = 10; // unidades de coord de mapa entre linhas da grade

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
      this.zoneId = null;      // zona cuja imagem está (ou esteve) associada ao canvas
      this.img = null;         // imagem do mapa online, quando disponível
      this.imgW = 100;         // largura natural da textura (0..100 em coords de mapa enquanto sem imagem)
      this.imgH = 100;         // altura natural da textura
      this.resolved = null;    // {key,index} | false (offline apurado) | null (ainda não tentou)
      this.loading = false;    // resolução/carregamento em andamento para this.zoneId
      this.pendingZoneId = null; // zona da requisição de rede em voo (descarta se trocar no meio)

      // viewport: {scale, cx, cy}; cx/cy em coords de mapa 0..100 (x=leste, y=norte)
      this.scale = ZOOM_MIN;   // multiplicador sobre o "fit" (1 = textura inteira visível)
      this.cx = 50;            // centro do viewport
      this.cy = 50;
      this.follow = true;      // recentra no player a cada coords novo (desligado pelo ◎ ou arraste/zoom manual)
      this.SF = { x: 100, y: 100 }; // SizeFactor da linha Map: px de textura por unidade de coord via (imgW/2.54)/SF
      this.lastCoords = null;  // últimas coords vistas (projeção do pino mesmo em modo manual parado)
      this.mode = "auto";      // "auto" | "follow" | "explore" (◎ cicla; pan/± → explore)
      this.autoFrame = true;   // enquadra a área onde o player anda (média + spread do buffer); off em pan/zoom manual
      this.buf = [];           // últimas coords da zona
      this.lastPos = null;
      this.pois = null; // marcadores da zona atual (null = ainda não carregados; [] = nenhum)
      this.poiSource = null; // "game" | "api" | null — fonte dos this.pois (jogo ou fallback xivapi)

      // smooth drawing: the game sends ~5 updates/s; the map is drawn every animation frame
      // and the player glides between updates.
      this.target = null;      // newest player coords from the game
      this.samples = [];       // recent positions with arrival time, replayed smoothly
      this.interval = 120;     // measured time between game updates (ms)
      this.disp = null;        // drawn player coords (eases toward target)
      this.rot = null;         // player facing (radians, 0 = south)
      this.dispRot = null;
      this.live = [];          // quest / flag / gathering markers (state.live)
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
    setParty(list) { this.party = Array.isArray(list) ? list.filter((m) => m && m.mapCoords) : []; this.dirty = true; }
    setRotation(r) { this.rot = typeof r === "number" ? r : null; this.dirty = true; }
    setCamera(r) { this.cam = typeof r === "number" ? r : null; this.dirty = true; }

    // The camera's view cone, drawn once into its own small canvas (pointing up) and reused every
    // frame. Soft like the game's: it fades in away from the marker (nothing shows through the
    // marker's hole), fades out with distance, and fades at both sides.
    coneSprite() {
      const len = 150, dpr = this.dpr, key = C.cone + "|" + C.shade + "|" + dpr;
      if (this._cone && this._cone.key === key) return this._cone;
      const n = Math.ceil(len * 2 * dpr);
      const D = Math.PI / 180;
      // One layer: radial fade (from..to colour) kept only where the angular profile says.
      // profile: [degrees from "up" (negative = left), alpha 0..1], ascending.
      const layer = (from, to, radial, profile) => {
        const cv = document.createElement("canvas");
        cv.width = cv.height = n;
        const g = cv.getContext("2d");
        g.scale(dpr, dpr); g.translate(len, len);
        const rad = g.createRadialGradient(0, 0, 0, 0, 0, len);
        for (const [pos, col] of radial(from, to)) rad.addColorStop(pos, col);
        g.fillStyle = rad;
        g.beginPath(); g.arc(0, 0, len, 0, Math.PI * 2); g.fill();
        // Angular fade without conic gradients (not every Android WebView has them): a mask
        // computed per pixel, as opaque as the profile says at that pixel's angle.
        const alphaAt = (deg) => {
          if (deg <= profile[0][0] || deg >= profile[profile.length - 1][0]) return 0;
          for (let i = 1; i < profile.length; i++) {
            const [d1, a1] = profile[i];
            const [d0, a0] = profile[i - 1];
            if (deg <= d1) return a0 + (a1 - a0) * (deg - d0) / (d1 - d0);
          }
          return 0;
        };
        const m = document.createElement("canvas");
        m.width = m.height = n;
        const mg = m.getContext("2d");
        const img = mg.createImageData(n, n), px = img.data, c = n / 2;
        for (let y = 0; y < n; y++) {
          const dy = y + 0.5 - c;
          for (let x = 0; x < n; x++) {
            const dx = x + 0.5 - c;
            // degrees from "up", negative to the left
            const al = alphaAt(Math.atan2(dx, -dy) / D);
            if (al > 0) px[(y * n + x) * 4 + 3] = Math.round(al * 255);
          }
        }
        mg.putImageData(img, 0, 0);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = "destination-in";
        g.drawImage(m, 0, 0);
        return cv;
      };
      // light: strong near you, fading slowly with distance; ~90 degrees wide with soft sides
      // (both fade in only past the marker's edge, so the cone's tip never shows in its hole)
      const light = layer(C.cone, C.coneEnd, (a, z) => [[0, z], [0.06, z], [0.16, a], [0.45, a], [1, z]],
        [[-50, 0], [-38, 1], [38, 1], [50, 0]]);
      // shade: thin soft darker band just outside each side, fading with distance
      const shade = layer(C.shade, C.shadeEnd, (a, z) => [[0, z], [0.1, z], [0.2, a], [0.75, z], [1, z]],
        [[-64, 0], [-52, 1], [-42, 0], [42, 0], [52, 1], [64, 0]]);
      const cv = document.createElement("canvas");
      cv.width = cv.height = n;
      const g = cv.getContext("2d");
      g.drawImage(shade, 0, 0);
      g.drawImage(light, 0, 0);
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
      const side = Math.floor(Math.min(box.clientWidth, box.clientHeight));
      if (side <= 0) return false;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      if (side !== this.vw || dpr !== this.dpr) {
        this.vw = this.vh = side; this.dpr = dpr;
        this.stack.style.width = side + "px"; this.stack.style.height = side + "px";
        c.width = Math.round(side * dpr); c.height = Math.round(side * dpr);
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

    // Carrega (de forma assíncrona) o mapa da zona informada. Fire-and-forget: o render
    // exibe "carregando…" até a imagem ficar pronta e o badge "mapa offline" em falha.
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
        if (this.img || this.resolved === false) return;   // já resolvida (com imagem ou offline)
        if (this.loading) return;                          // já está resolvendo essa zona
      }
      // troca de zona: limpa a imagem antiga imediatamente — nunca mostra mapa errado, nem que por 1 frame
      // e reseta o viewport: zoom 1 (inteiro visível) e follow ligado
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
      this.pois = null; // troca de zona: limpa marcadores antigos imediatamente, nunca POI de zona errada
      this.poiSource = null;
      await this.resolveAndLoad(zoneId);
      this.loading = false;
      // a zona pode ter trocado enquanto a rede aguardava
      if (this.pendingZoneId !== zoneId) return;
      // pontos de interesse da zona: 1 HTTP por página, cache em localStorage, falha silenciosa
      if (this.resolved && this.resolved.rowId) await this.loadPois(this.resolved.rowId);
    }

    async resolveAndLoad(zoneId) {
      let resolved;
      try {
        resolved = await this.resolveKey(zoneId);
      } catch (e) {
        resolved = null;
      }
      // a zona pode ter trocado enquanto a rede aguardava
      if (this.pendingZoneId !== zoneId) return;
      if (!resolved) {
        this.resolved = false; // offline: mantem grade + badge discreto, sem refazer fetch por frame
        return;
      }
      this.resolved = resolved;
      await this.loadAsset(resolved);
    }

    // Resolve zone.id -> {key,index} da sheet Map. Cache em localStorage primeiro;
    // senão, consulta o XIVAPI v2 (timeout 6s). Retorna null em qualquer falha.
    async resolveKey(zoneId) {
      // 1) cache localStorage
      let cache = {};
      try {
        cache = JSON.parse(localStorage.getItem(MAP_CACHE_KEY) || "{}");
      } catch (e) { /* localStorage indisponível — segue sem cache */ }
      const hit = cache[zoneId];
      if (hit && hit.key && hit.sf && hit.sf.x && hit.sf.y && hit.rowId)
        return { key: hit.key, index: hit.index || "00", sf: hit.sf, rowId: hit.rowId };

      // 2) XIVAPI v2: busca a linha da sheet Map cujo TerritoryType == zone.id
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
      // preferir a linha principal "/00" (mapa completo da zona); sub-rotinas /01+ são recortes
      let row = results.find((r) => { const idv = (r.fields || {}).Id; const t = idv && idv.value !== undefined ? idv.value : idv; return String(t || "").endsWith("/00"); }) || results[0];
      if (!row) return null;
      const rowId = row.row_id; // row_id da linha Map: chave da busca de marcadores (DataKey)
      const fields = row.fields || {};
      const idv = fields.Id;
      const idStr = idv && idv.value !== undefined ? idv.value : idv;
      if (!idStr) return null;
      // SizeFactor: v2 devolve a coluna inteira (numero em muitos jobs, ou {value:N} — aceitar ambos)
      let sfv = fields.SizeFactor;
      if (sfv && typeof sfv === "object" && sfv.value !== undefined) sfv = sfv.value;
      const sf = Number.isFinite(sfv) && sfv > 0 ? { x: sfv, y: sfv } : null;
      // Id vem no formato "s1d1/00" (sheetKey/index); index "00" default
      const parts = String(idStr).split("/");
      const resolved = { key: parts[0], index: parts[1] || "00", sf, rowId };

      // grava no cache para a próxima troca de zona (rowId incluído)
      try {
        cache[zoneId] = resolved;
        localStorage.setItem(MAP_CACHE_KEY, JSON.stringify(cache));
      } catch (e) { /* sem cache — segue sem gravar */ }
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
      // descarta se a zona mudou enquanto a imagem baixava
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

    // Busca os marcadores da sheet MapMarker para o mapa da zona (rowId da linha Map).
    // FALLBACK do xivapi: so usado quando o jogo nao fornece state.pois (fora do jogo).
    // 1 HTTP por página; segue o cursor `next` até esgotar. Timeout 8s, falha silenciosa.
    // Resultado: this.pois = [{x, y, icon, name}] em valores brutos da API (X,Y ~0..1024),
    // cache apenas em memoria (POI_MEM, chaveado por mapRowId) — sem localStorage.
    async loadPois(mapRowId) {
      if (this.pois != null) return; // já carregado para esta zona (jogo ou API)
      const hit = POI_MEM.get(mapRowId);
      if (hit) { this.pois = hit; this.poiSource = "api"; return; }

      const pois = [];
      let cursor = null;
      for (let pages = 0; pages < 8; pages++) { // freio de segurança; esgota via cursor `next`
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
          break; // falha silenciosa na UI, mas logada p/ diagnóstico
        } finally {
          clearTimeout(timer);
        }
        const results = data.results || data.rows || [];
        for (const res of results) {
          const f = res.fields || {};
          if (!f.Icon || !f.Icon.id) continue; // sem ícone: não desenha nada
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
        if (!cursor || results.length < POI_LIMIT) break; // esgotou
      }

      this.pois = pois; // [] quando não há marcadores ou a busca falhou
      this.poiSource = "api"; // fallback ativo: badge discreto no render
      this.jserr("loadPois row=" + mapRowId + " -> " + pois.length + " marcadores (API)");
      POI_MEM.set(mapRowId, pois); // apenas memoria, nada de localStorage
    }

    // Recebe os POIs do estado do jogo (state.pois, ja em px2048 alinhados ao pino do player).
    // Chame a cada novo estado, apos loadImage da zona, para que os marcadores do jogo
    // sobrescrevam o fallback da API e nunca mostrem marcador de zona errada.
    setPois(pois) {
      const have = Array.isArray(pois) && pois.length > 0;
      this.pois = have ? pois : null; // null => sem dados do jogo: fallback xivapi rearma
      this.poiSource = have ? "game" : null;
    }

    // ---- viewport ----

    // Limita o centro para que a textura nunca saia da tela: quando o recorte é
    // menor que a textura (zoom > 1), o centro pode rodar até as bordas da imagem;
    // quando a imagem já cabe inteira (scale 1), o centro fica travado ao meio.
    // CANÔNICO (xivapi/ffxiv-datamining MapCoordinates.md): coord = px/SF*2 + 1 na textura 2048.
    // px = (coord-1)*SF/2 ; pino y-invertido (norte topo). Escala por imgW/2048 p/ variações de asset.
    // Y_FLIP: se um teste em marco conhecido mostrar o pino espelhado verticalmente
    // (ex.: virar ao norte e o pino descer), trocar para true — único ponto da inversão.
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
      const vx = W / (2 * s_eff); // metade da largura visível em px de textura
      const vy = H / (2 * s_eff);
      let minX = vx, maxX = Math.max(vx, iw - vx);
      let minY = vy, maxY = Math.max(vy, ih - vy);
      const cx_img = Math.min(Math.max(this.xImg(this.cx), minX), maxX);
      const cy_img = Math.min(Math.max(this.yImg(this.cy), minY), maxY);
      this.cx = this.imgXToCoord(cx_img);
      this.cy = this.imgYToCoord(cy_img);
      // bordas do span de coords (independentes de Y_FLIP): pega o MAIOR entre as duas origens
      this.cx = Math.min(Math.max(this.cx, 1), this.imgXToCoord(this.imgW));
      this.cy = Math.min(Math.max(this.cy, 1), Math.max(this.imgYToCoord(0), this.imgYToCoord(this.imgH)));
    }

    // Muda o zoom, opcionalmente fixando o ponto da tela (aboutX, aboutY) sobre o
    // mesmo ponto do mapa (zoom em torno do cursor/dedo).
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
      // ponto do mapa sob o ponto da tela, antes da mudança
      const ux = cx_img + (aboutX - W / 2) / s_eff;
      const uy = cy_img + (aboutY - H / 2) / s_eff;
      this.scale = next;
      const s2 = this.scale * fit;
      // novo centro de modo a manter (ux, uy) projetado em (aboutX, aboutY)
      this.cx = this.imgXToCoord(ux - (aboutX - W / 2) / s2);
      this.cy = this.imgYToCoord(uy - (aboutY - H / 2) / s2);
      this.clamp();
    }

    // +/− só mudam o fator de zoom; o enquadramento continua acompanhando o player
    // (autoFrame ligado; se desligado antes, mantém-se a ancora manual que anda com o player)
    zoomIn() {
      if (!this.autoFrame && !this.follow) this.mode = "explore";
      this.setScale(this.scale * ZOOM_STEP, this.vw / 2, this.vh / 2);
    }

    zoomOut() {
      if (!this.autoFrame && !this.follow) this.mode = "explore";
      this.setScale(this.scale / ZOOM_STEP, this.vw / 2, this.vh / 2);
    }

    // ◎ ciclo de modos: AUTO (enquadra onde você anda) -> SEGUIR (jogador centrado) -> EXPLORAR.
    // pan/zoom ± também caem em EXPLORAR.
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

    // Arrasta o viewport (dx,dy em px de tela). Desliga o follow: o usuário assumiu o centro.
    pan(dx, dy) {
      this.dirty = true;
      this.follow = false; this.autoFrame = false; this.mode = "explore";
      const c = this.canvas;
      const iw = this.imgW, ih = this.imgH;
      const fit = Math.min(this.vw / iw, this.vh / ih);
      const s_eff = this.scale * fit;
      this.cx -= dx * (2 / this.SF.x) * (2048 / iw) / s_eff;
      // Y_FLIP: coord cresce para o sul (baixo da tela). Arrastar o dedo p/ baixo (dy>0)
      // deve DESLIZAR o mapa p/ baixo => janela sobe p/ norte => coord do centro DIMINUI.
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

      // grade: linha a cada 10 unidades de coord de mapa, recortada pelos limites do canvas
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

      // rótulos 0/10/.../100 nas linhas maiores, tamanho fixo na tela, só o que couber no recorte
      ctx.fillStyle = C.label;
      ctx.font = "12px sans-serif";
      ctx.textBaseline = "middle";
      for (let m = 0; m <= gridMax; m += GRID_STEP) {
        const sx = W / 2 + (this.xImg(m) - cx_img) * s_eff; // linha vertical x = m
        if (sx >= 0 && sx <= W) {
          ctx.textAlign = "center";
          ctx.fillText(String(m), sx, 16);
        }
        const sy = H / 2 + (this.yImg(m) - cy_img) * s_eff; // linha horizontal y = m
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
      const drawMarker = (p, isLive) => {
        const [sx, sy] = proj(p.x, p.y);
        const kind = POI_AETHERYTE_ICONS.has(p.icon) ? "aetheryte"
          : POI_AETHERNET_ICONS.has(p.icon) ? "aethernet"
          : POI_DISTRICT_ICONS.has(p.icon) ? "district" : "default";
        // icon size grows a little with zoom, like the in-game map
        const size = Math.max(16, Math.min(36, (isLive ? 24 : 20) * (0.9 + 0.22 * (this.scale - 1))));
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
        if (this.pois) for (const p of this.pois) drawMarker(p, false);
        for (const p of this.live) drawMarker(p, true);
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

      // status do mapa online (badge discreto em um canto, definido uma única vez por zona)
      if (this.poiSource === "api") {
        // fallback do xivapi (fora do jogo): aviso discreto, acima do badge de status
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

    drawBadge(ctx, W, H, text) {
      ctx.fillStyle = C.offline;
      ctx.font = "16px sans-serif";
      ctx.textAlign = "end";
      ctx.textBaseline = "bottom";
      ctx.fillText(text, W - 10, H - 10);
      ctx.textAlign = "start";
      ctx.textBaseline = "alphabetic";
    }

    // ---- HUD e input ----

    bindHUD() {
      const inB = $("map-zoom-in");
      const outB = $("map-zoom-out");
      const folB = $("map-follow");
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

      c.addEventListener("touchstart", (e) => {
        if (e.touches.length === 2) {
          pinch = true;
          pinchD0 = dist(e.touches[0], e.touches[1]);
          pinchScale = this.scale;
          const rc = c.getBoundingClientRect();
          pinchMx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rc.left;
          pinchMy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rc.top;
        } else {
          panX = e.touches[0].clientX;
          panY = e.touches[0].clientY;
        }
        this.follow = false; this.autoFrame = false; this.mode = "explore"; this.manualAnchor = this.lastCoords ? { x: this.lastCoords.x, y: this.lastCoords.y } : null; this.autoFrame = false;
        e.preventDefault();
      }, { passive: false });

      c.addEventListener("touchmove", (e) => {
        if (pinch && e.touches.length === 2) {
          const d = dist(e.touches[0], e.touches[1]);
          this.setScale(pinchScale * (d / pinchD0), pinchMx, pinchMy);
        } else if (panX != null) {
          const t = e.touches[0];
          this.pan(t.clientX - panX, t.clientY - panY);
          panX = t.clientX;
          panY = t.clientY;
        }
        e.preventDefault();
      }, { passive: false });

      const endTouch = () => { pinch = false; panX = null; };
      c.addEventListener("touchend", endTouch);
      c.addEventListener("touchcancel", endTouch);

      c.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        panX = e.clientX;
        panY = e.clientY;
        this.follow = false; this.autoFrame = false; this.mode = "explore"; this.manualAnchor = this.lastCoords ? { x: this.lastCoords.x, y: this.lastCoords.y } : null; this.autoFrame = false;
      });
      c.addEventListener("mousemove", (e) => {
        if (panX == null) return;
        this.pan(e.clientX - panX, e.clientY - panY);
        panX = e.clientX;
        panY = e.clientY;
      });
      c.addEventListener("mouseup", () => { panX = null; });
      c.addEventListener("mouseleave", () => { panX = null; });

      c.addEventListener("wheel", (e) => {
        e.preventDefault();
        const f = e.deltaY < 0 ? 1.25 : 1 / 1.25;
        this.setScale(this.scale * f, e.offsetX, e.offsetY);
      }, { passive: false });
    }
  }

  window.Minimap = Minimap;
})();
