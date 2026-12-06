// Demo mode: fake snapshots to try the UI without the game or the plugin.
(function () {
  "use strict";

  const ZONES = [
    { id: 128, name: "Limsa Lominsa Upper Decks", mapId: 139 },
    { id: 137, name: "Central Thanalan", mapId: 51 },
    { id: 399, name: "The Goblet", mapId: 184 },
  ];

  const NAMES = ["Aella Vane", "Brand Ironheart", "Ysilde", "Kororo Tomo", "Zwiebelmann", "Tule mahci"];
  const JOBS = ["WAR", "WHM", "MNK", "DRG", "SCH", "BLM"];
  const ROLES = ["tank", "healer", "dps", "dps", "healer", "dps"];
  // a few buffs / debuffs on party members (Regen, Galvanize, Vulnerability Up, Weakness)
  const PARTY_STS = [
    [{ id: 158, ic: 212628, n: "Regen", t: 18, s: 0, d: 0 }],
    [],
    [{ id: 297, ic: 212629, n: "Galvanize", t: 24, s: 0, d: 0 }, { id: 202, ic: 215003, n: "Vulnerability Up", t: 9, s: 0, d: 1 }],
    [],
    [{ id: 43, ic: 215010, n: "Weakness", t: 92, s: 0, d: 1 }],
    [],
  ];

  // real ClassJob.RowId values: 19 = PLD (Paladin), 27 = SMN (Summoner).
  // The demo switches between the two every ~45 s to exercise per-job hotbars.
  const JOB_PAIRS = [
    { jobId: 19, job: "PLD", level: 90 },
    { jobId: 27, job: "SMN", level: 80 },
  ];

  let t0 = null;
  let chat = [];
  let chatSeed = 0;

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

    const zone = ZONES[Math.floor(t / 90) % ZONES.length]; // a new zone every 90 s

    // walk in a circle within coords 1..41
    const cx = 21 + 10 * Math.cos(t / 3);
    const cy = 21 + 10 * Math.sin(t / 3);

    // chat: add a line every ~2.5 s
    if (Math.floor(t / 2.5) > chatSeed) {
      chatSeed = Math.floor(t / 2.5);
      const src = CHAT_LINES[chatSeed % CHAT_LINES.length];
      chat.push(Object.assign({ channel: src[0], sender: src[1], text: src[2], stamp: Math.floor(now / 1000) }, src[3] ? { player: src[3], world: src[4] } : {}));
      if (chat.length > 60) chat.shift();
    }

    const hpPct = 0.62 + 0.3 * Math.abs(Math.sin(t / 2.7));
    // switch the character's job every ~45 s (19 PLD <-> 27 SMN) to exercise per-job hotbars
    const job = JOB_PAIRS[Math.floor(t / 45) % JOB_PAIRS.length];
    const state = {
      type: "state",
      ts: now,
      loggedIn: true,
      zone: { id: zone.id, name: zone.name },
      map: { id: zone.mapId, name: zone.name },
      pois: zone.id === 128 // map coordinates, like the plugin sends them
        ? [
          { x: 11.2, y: 11.6, icon: 60453, name: "Limsa Lominsa Lower Decks" },
          { x: 9.6, y: 7.8, icon: 60311, name: "The Aftcastle" },
          { x: 12.9, y: 13.4, icon: 60311, name: "Culinarians' Guild" },
          { x: 16.5, y: 14.8, icon: 60441, name: "Marauders' Guild" },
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
        statuses: demoStatuses(t),
      },
      live: [
        // quests on offer: a side quest and the next main scenario quest
        { x: 24.5, y: 18.2, icon: 71221, name: "Lost in Limsa", q: 66001, lv: 30, offer: 1 },
        { x: 18.4, y: 26.0, icon: 71201, name: "The Next Chapter", q: 70001, lv: 90, msq: 1, offer: 1 },
        // the current objective with its search area ("somewhere in here"), and one far away
        { x: 34.5, y: 31.5, icon: 60490, name: "Into the Unknown", r: 2.2, obj: 1, q: 70000, lv: 90, msq: 1 },
        { x: 4.5, y: 38.2, icon: 71203, name: "Ship Shape", obj: 1, q: 66010, lv: 52 },
        // the map flag: long-press / right-click the demo map to move it
        ...(window.__demoFlag && window.__demoFlag.removed ? [] : [Object.assign({ x: 30.1, y: 26.4 }, window.__demoFlag || {}, { icon: 60561, name: "" })]),
        // the game also lists FATEs here; the map draws them from "fates" instead
        { x: 14.2, y: 12.6, icon: 60501, name: "" },
      ],
      flag: window.__demoFlag && window.__demoFlag.removed ? null : Object.assign({ x: 30.1, y: 26.4 }, window.__demoFlag || {}),
      fates: [
        { id: 1, n: "Pirates of the Upper Decks", x: 14.2, y: 12.6, r: 1.6, p: Math.floor((t * 2) % 100), t: 900 - Math.floor(t % 900), lv: 50, ic: 60501, st: "Running" },
        { id: 2, n: "Crab Season", x: 28.5, y: 31.2, r: 1.1, p: 0, t: 600 - Math.floor(t % 600), lv: 48, ic: 60502, st: "Preparation" },
      ],
      target: Object.assign({ name: "Nael Ghangha", job: "", hp: Math.max(0, Math.floor((400000 - (t % 20) * 20000))), maxHp: 400000, dead: false,
        statuses: [{ id: 3871, ic: 212661, n: "High Thunder", t: 30 - (t % 30), s: 0, d: 1 }] },
        // a cast every 10 s: a long one, then a short interruptible one
        (t % 10) < 4 ? { cast: { n: "Megaflare", cur: Math.round((t % 10) * 100) / 100, tot: 4, int: false } }
          : (t % 10) >= 6 && (t % 10) < 8.5 ? { cast: { n: "Thermionic Beam", cur: Math.round(((t % 10) - 6) * 100) / 100, tot: 2.5, int: true } } : {}),
      // in combat: you hold the boss; an add is turning on you
      enmity: [
        { n: "Nael Ghangha", e: 100, hp: Math.max(0, Math.floor((400000 - (t % 20) * 20000))), maxHp: 400000 },
        { n: "Dragon Wyvern", e: Math.round(60 + 35 * Math.abs(Math.sin(t / 5))), hp: 52000, maxHp: 90000 },
        { n: "Ghost of Meracydia", e: 28, hp: 90000, maxHp: 90000 },
      ],
      // a duty for the first 30 s of every minute (header chip and the Party panel's duty card)
      duty: (t % 60) < 30 ? { n: "The Aetherfont", left: 5400 - Math.floor(t % 5400), max: 5400,
        obj: ["The Aetherfont", "Arrive at the Lifebound Grotto: 1/1", "Defeat Lyngbakr: 0/1", "Arrive at the Lockstone Clearing: 0/1"] } : null,
      checklist: {
        rou: [["Leveling", true], ["High-level Dungeons", false], ["Main Scenario", false], ["Guildhests", true], ["Expert", false],
          ["Trials", false], ["Level Cap Dungeons", true], ["Mentor", false], ["Alliance Raids", false], ["Normal Raids", false], ["Frontline", false]]
          .map((r, i) => ({ id: i + 1, n: r[0], done: r[1] })),
        wt: { has: true, stickers: 6, exp: 0 }, cd: 4, tribe: 9, leves: 87,
      },
      currencies: [
        { k: "gil", n: "Gil", ic: 65002, v: 4823190 },
        { k: "mgp", n: "MGP", ic: 65025, v: 182400 },
        { k: "seals", n: "Storm Seals", ic: 65004, v: 52340, max: 90000 },
        { k: "tome1", n: "Allagan Tomestone of Poetics", ic: 65023, v: 1460, max: 2000 },
        { k: "tome2", n: "Allagan Tomestone of Aesthetics", ic: 65105, v: 920, max: 2000 },
        { k: "tome3", n: "Allagan Tomestone of Heliometry", ic: 65106, v: 1210, max: 2000, wk: 360, wkMax: 450 },
      ],
      party: NAMES.map((n, i) => {
        const p = 0.55 + 0.4 * Math.abs(Math.sin(t / (2 + i * 0.3)));
        return {
          name: n, job: JOBS[i], role: ROLES[i], level: 100, statuses: PARTY_STS[i],
          hp: Math.floor(p * 380000), maxHp: 380000,
          mp: 8000, maxMp: 10000, online: true,
          mapCoords: i < 3 ? { x: cx + 1.5 * Math.cos(t / 2 + i * 2), y: cy + 1.5 * Math.sin(t / 2 + i * 2) } : undefined,
        };
      }),
      chat: chat.slice(),
      // cross hotbar live state: set 1 active, WXHB = both halves of set 2, a GCD and a cooldown ticking
      xhb: {
        rev: 1, active: 10, wx: [[11, 1], [11, 0]], held: (t % 8) < 1.2 ? "L" : (t % 8) >= 4 && (t % 8) < 5.2 ? "WL" : "",
        // LT then RT held (Expanded Hold Controls): the left half of set 3
        ...((t % 8) >= 2 && (t % 8) < 3.2 ? { ex: [12, 1, "LR"] } : {}),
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

  // Buffs on you: food, Ley Lines / Circle of Power on a loop, Triplecast counting down its stacks
  function demoStatuses(t) {
    const list = [
      { id: 48, ic: 216202, n: "Well Fed", t: 1800 - (t % 1800), s: 0, d: 0 },
      { id: 50, ic: 210101, n: "Sprint", t: 0, s: 0, d: 0 },
    ];
    if (t % 40 < 20) {
      list.push({ id: 737, ic: 212653, n: "Ley Lines", t: 20 - (t % 40), s: 0, d: 0 });
      list.push({ id: 738, ic: 212654, n: "Circle of Power", t: 0, s: 0, d: 0 });
    }
    const tc = 3 - Math.floor((t % 15) / 5); // 3, 2, 1 stacks
    list.push({ id: 1211, ic: 219621 + tc - 1, n: "Triplecast", t: 15 - (t % 15), s: tc, d: 0 });
    list.push({ id: 3870, ic: 212660, n: "Thunderhead", t: 30 - (t % 30), s: 0, d: 0 });
    return list;
  }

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
