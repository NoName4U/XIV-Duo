// Modo demo: gera snapshots falsos para testar a UI sem o jogo/plugin.
(function () {
  "use strict";

  const ZONES = [
    { id: 128, name: "Limsa Lominsa Upper Decks", mapId: 139 },
    { id: 137, name: "Central Thanalan", mapId: 51 },
    { id: 399, name: "The Goblet", mapId: 184 },
  ];

  const NAMES = ["Aella Vane", "Brand Ironheart", "Ysilde", "Kororo Tomo", "Zwiebelmann", "Tule mahci"];
  const JOBS = ["WAR", "WHM", "MNK", "DRG", "SCH", "BLM"];

  // IDs reais do ClassJob.RowId: 19 = PLD (Paladin), 27 = SMN (Summoner).
  // O demo alterna entre os dois a cada ~45s p/ exercitar a troca de hotbar por job.
  const JOB_PAIRS = [
    { jobId: 19, job: "PLD", level: 90 },
    { jobId: 27, job: "SMN", level: 80 },
  ];

  let t0 = null;
  let chat = [];
  let chatSeed = 0;
  let zoneIdx = 0;

  const CHAT_LINES = [
    [14, "Aella Vane", "pull em 2"],
    [27, "Mentor Mogg", "Welcome! Ask here if you need help with anything."],
    [10, "Kororo Tomo", "alguem tem o atlas de Kholusia?"],
    [56, "", "You gain 250 experience points."],
    [47, "", "Brand Ironheart gains the effect of Freecure from Ysilde."],
    [13, "Zwiebelmann", "df fixado, bora??", "Zwiebelmann", "Gilgamesh"],
    [13, "Ysilde Moon", "thanks for the carry!", "Ysilde Moon", "Ultros"],
    [61, "F'lhami", "What brings you to the House of Ffamillar?"],
    [57, "", "The battle continues elsewhere. Please wait or leave the area."],
    [11, "Tule mahci", "WTS: Heaven's Thunder x12, cheap!!"],
  ];

  window.demoStep = function () {
    const now = Date.now();
    if (!t0) t0 = now;
    const t = (now - t0) / 1000;

    if (Math.floor(t / 8) !== zoneIdx % ZONES.length) zoneIdx++;
    const zone = ZONES[zoneIdx % ZONES.length];

    // movimento circular nas coords 1..41
    const cx = 21 + 10 * Math.cos(t / 3);
    const cy = 21 + 10 * Math.sin(t / 3);

    // chat: injeta uma linha a cada ~2.5s
    if (Math.floor(t / 2.5) > chatSeed) {
      chatSeed = Math.floor(t / 2.5);
      const src = CHAT_LINES[chatSeed % CHAT_LINES.length];
      chat.push(Object.assign({ channel: src[0], sender: src[1], text: src[2], stamp: Math.floor(now / 1000) }, src[3] ? { player: src[3], world: src[4] } : {}));
      if (chat.length > 60) chat.shift();
    }

    const hpPct = 0.62 + 0.3 * Math.abs(Math.sin(t / 2.7));
    // alterna o job do personagem a cada ~45s (19 PLD <-> 27 SMN) para exercitar a troca de hotbar
    const job = JOB_PAIRS[Math.floor(t / 45) % JOB_PAIRS.length];
    const state = {
      type: "state",
      ts: now,
      loggedIn: true,
      zone: { id: zone.id, name: zone.name },
      map: { id: zone.mapId, name: zone.name },
      pois: zone.id === 399
        ? [
          { x: 1390, y: 1150, icon: 60453, name: "Aetheryte — The Goblet" },
          { x: 1100, y: 900, icon: 60311, name: "Aethernet" },
          { x: 1700, y: 1400, icon: 60441, name: "District" },
        ]
        : [],
      player: {
        name: "Phyro Axelpin", jobId: job.jobId, job: job.job, level: job.level,
        hp: Math.floor(hpPct * 432100), maxHp: 432100,
        mp: 9500 + Math.floor(500 * Math.sin(t)), maxMp: 10000,
        world: { x: cx * 10, y: 12, z: cy * 10 },
        mapCoords: { x: cx, y: cy },
        rot: Math.atan2(-Math.sin(t / 3), Math.cos(t / 3)), // facing along the circle
        cam: Math.atan2(-Math.sin(t / 3), Math.cos(t / 3)) + Math.PI * 0.75 * Math.sin(t / 4), // camera swings around
      },
      live: [
        { x: 24.5, y: 18.2, icon: 71221, name: "Quest" },
        { x: 30.1, y: 26.4, icon: 60561, name: "" },
      ],
      target: { name: "Nael Ghangha", job: "", hp: Math.max(0, Math.floor((400000 - (t % 20) * 20000))), maxHp: 400000, dead: false },
      party: NAMES.map((n, i) => {
        const p = 0.55 + 0.4 * Math.abs(Math.sin(t / (2 + i * 0.3)));
        return {
          name: n, job: JOBS[i], level: 100,
          hp: Math.floor(p * 380000), maxHp: 380000,
          mp: 8000, maxMp: 10000, online: true,
          mapCoords: i < 3 ? { x: cx + 1.5 * Math.cos(t / 2 + i * 2), y: cy + 1.5 * Math.sin(t / 2 + i * 2) } : undefined,
        };
      }),
      chat: chat.slice(),
      // cross hotbar live state: set 1 active, WXHB = both halves of set 2, a GCD and a cooldown ticking
      xhb: {
        rev: 1, active: 10, wx: [[11, 1], [11, 0]], held: (t % 8) < 1.2 ? "L" : (t % 8) >= 4 && (t % 8) < 5.2 ? "WL" : "",
        cd: {
          "10:4": [Math.round(100 - ((t % 2.5) / 2.5) * 100), 0, 0, 1],
          "10:5": [Math.round(100 - ((t % 2.5) / 2.5) * 100), 0, 0, 1],
          "10:12": [Math.round(100 - ((t % 60) / 60) * 100), Math.ceil(60 - (t % 60)), 0, 1],
          "10:9": [0, 0, 1 + Math.floor(t / 20) % 2, 1],
          "10:15": [0, 0, 0, 0],
        },
      },
    };
    state.gauge = demoGauge(t);
    return state;
  };

  // A Black Mage gauge that cycles Astral Fire <-> Umbral Ice ("?demo&gauge=pld" shows Paladin's)
  function demoGauge(t) {
    if (/gauge=pld/.test(location.search)) return { job: "PLD", parts: [{ k: "bar", label: "Oath", c: "oath", v: Math.floor((t * 5) % 100), max: 100 }] };
    const fire = (t % 20) < 12;
    const step = Math.min(3, 1 + Math.floor((t % 10) / 2));
    return { job: "BLM", parts: [
      fire ? { k: "pips", label: "Astral Fire", c: "fire", n: step, max: 3 } : { k: "pips", label: "Umbral Ice", c: "ice", n: step, max: 3 },
      { k: "pips", label: "Umbral Hearts", c: "heart", n: fire ? 3 - Math.min(3, Math.floor((t % 12) / 4)) : step, max: 3 },
      { k: "pips", label: "Polyglot", c: "poly", n: Math.floor(t / 30) % 4, max: 3 },
      { k: "timer", label: "Next Polyglot", c: "poly", v: Math.round((30 - (t % 30)) * 10) / 10, max: 30 },
      { k: "flag", label: "Paradox", c: "paradox", on: (t % 20) > 11 && (t % 20) < 15 },
    ].concat(fire ? [{ k: "pips", label: "Astral Soul", c: "fire", n: Math.min(6, Math.floor((t % 12) / 2)), max: 6 }] : []) };
  }

  // Fake cross hotbar layout for demo mode (8 sets x 16 slots; null = empty slot).
  window.demoHotbars = function () {
    const A = (n, ic, c, mc) => ({ t: 1, id: 0, at: 1, a: 0, n, ic, c, ct: c ? 2 : 0, mc });
    const set1 = [
      A("Cure", 405, "400"), A("Cure II", 406, "1000"), A("Regen", 2628, "400"), A("Medica", 408, "900"),
      A("Glare III", 2645, "400"), A("Dia", 2641, "400"), A("Holy III", 2647, "400"), A("Afflatus Misery", 2644, "All"),
      A("Assize", 2634), A("Divine Benison", 2638, "", 2), A("Tetragrammaton", 2633), A("Asylum", 2632),
      A("Presence of Mind", 2626), A("Thin Air", 2636), A("Temperance", 2645), { t: 2, id: 0, at: 2, a: 0, n: "Grade 2 Gemdraught of Mind", ic: 20701, c: "12" },
    ];
    const set2 = [
      A("Sprint", 104), A("Swiftcast", 866), A("Lucid Dreaming", 865), A("Surecast", 869),
      A("Esuna", 410, "400"), A("Raise", 411, "2400"), A("Rescue", 2890), A("Aquaveil", 2649),
      A("Liturgy of the Bell", 2649), null, A("Plenary Indulgence", 2639), null,
      A("Medica II", 409, "1000"), A("Cure III", 407, "1500"), A("Afflatus Rapture", 2643), A("Afflatus Solace", 2640),
    ];
    const bars = { "10": set1, "11": set2 };
    for (let b = 12; b < 18; b++) bars[String(b)] = new Array(16).fill(null);
    return { type: "hotbars", rev: 1, job: 24, bars };
  };
})();
