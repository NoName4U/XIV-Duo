// Party panel: the party list (role colours, HP / MP, buffs and debuffs), the enmity list while
// in combat, and your currencies. A tab on a phone, a card on the desktop dashboard.
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (c, m) => (m ? Math.max(0, Math.min(100, (c / m) * 100)) : 0);
  const stsOn = () => localStorage.getItem("statuses") !== "off";

  // tank / healer / dps from the job, for older plugins that don't send "role"
  const TANKS = ["GLA", "PLD", "MRD", "WAR", "DRK", "GNB"];
  const HEALERS = ["CNJ", "WHM", "SCH", "AST", "SGE"];
  const DPS = ["PGL", "MNK", "LNC", "DRG", "ROG", "NIN", "SAM", "RPR", "VPR", "ARC", "BRD", "MCH", "DNC", "THM", "BLM", "ACN", "SMN", "RDM", "PCT", "BLU"];
  function roleOf(m) {
    if (m.role) return m.role;
    if (TANKS.indexOf(m.job) >= 0) return "tank";
    if (HEALERS.indexOf(m.job) >= 0) return "healer";
    if (DPS.indexOf(m.job) >= 0) return "dps";
    return "";
  }

  // ---- party list ----
  let membersKey = "";
  function renderMembers(s) {
    let list = Array.isArray(s.party) ? s.party.filter(Boolean) : [];
    const solo = list.length === 0;
    if (solo && s.player) list = [Object.assign({ online: true }, s.player)];
    const box = $("pty-list");
    const key = solo + "|" + list.map((m) => m.name + ":" + m.job).join(",");
    if (key !== membersKey) {
      membersKey = key;
      box.innerHTML = list.map((m) => {
        const r = roleOf(m);
        return `<div class="pm${r ? " r-" + r : ""}">
          <span class="pm-job">${esc(m.job || "?")}</span>
          <div class="pm-main">
            <div class="pm-head"><span class="pm-name">${esc(m.name)}</span><span class="pm-lv dim"></span></div>
            <div class="pm-bar hp"><i></i><b></b></div>
            <div class="pm-bar mp"><i></i></div>
          </div>
          <div class="pm-sts"></div>
        </div>`;
      }).join("") + (solo ? `<div class="pty-note dim">${esc(T("party.solo"))}</div>` : "");
    }
    const rows = box.querySelectorAll(".pm");
    list.forEach((m, i) => {
      const row = rows[i];
      if (!row) return;
      const off = m.online === false || !m.maxHp;
      row.classList.toggle("off", off);
      row.classList.toggle("dead", !off && m.hp === 0);
      row.querySelector(".pm-lv").textContent = m.level ? T("ui.lv", { n: m.level }) : "";
      row.querySelector(".pm-bar.hp i").style.width = pct(m.hp, m.maxHp) + "%";
      const hpTxt = off ? "" : m.hp === 0 ? T("ui.dead") : m.hp.toLocaleString();
      const b = row.querySelector(".pm-bar.hp b");
      if (b.textContent !== hpTxt) b.textContent = hpTxt;
      const mp = row.querySelector(".pm-bar.mp");
      mp.classList.toggle("hidden", !m.maxMp);
      mp.querySelector("i").style.width = pct(m.mp, m.maxMp) + "%";
      renderSts(row.querySelector(".pm-sts"), m.statuses);
    });
  }

  // small status icons (debuffs first, then buffs; at most 8)
  function renderSts(el, list) {
    if (!stsOn() || !Array.isArray(list)) list = [];
    list = list.slice().sort((a, b) => (b.d | 0) - (a.d | 0)).slice(0, 8);
    const key = list.map((x) => x.id + ":" + x.ic).join(",");
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      el.innerHTML = list.map((x) =>
        `<span class="st${x.d ? " debuff" : ""}" title="${esc(x.n || "")}"><img src="${window.TxIcon.url(x.ic)}" alt="" draggable="false" onerror="TxIcon.retry(this)||(this.parentNode.style.display='none')"><em></em></span>`).join("");
    }
    const ems = el.getElementsByTagName("em");
    list.forEach((x, i) => {
      const em = ems[i];
      if (!em) return;
      const t = x.t > 0 ? (x.t >= 60 ? Math.floor(x.t / 60) + "m" : String(Math.ceil(x.t))) : "";
      if (em.textContent !== t) em.textContent = t;
    });
  }

  // ---- enmity: who is fighting you, and how close each is to turning on you ----
  let enmKey = "";
  function renderEnmity(list) {
    list = Array.isArray(list) ? list : [];
    $("pty-enmity").classList.toggle("hidden", list.length === 0);
    const box = $("pty-enm");
    const key = list.map((e) => e.n).join("|");
    if (key !== enmKey) {
      enmKey = key;
      box.innerHTML = list.map((e) => `<div class="en">
        <span class="en-name">${esc(e.n)}</span><span class="en-hp dim"></span>
        <div class="en-bar"><i></i></div></div>`).join("");
    }
    const rows = box.querySelectorAll(".en");
    list.forEach((e, i) => {
      const row = rows[i];
      if (!row) return;
      const v = Math.max(0, Math.min(100, e.e | 0));
      row.classList.toggle("top", v >= 100);
      row.classList.toggle("warm", v >= 70 && v < 100);
      row.querySelector(".en-bar i").style.width = v + "%";
      row.querySelector(".en-hp").textContent = e.maxHp ? Math.round(pct(e.hp, e.maxHp)) + "%" : "";
    });
  }

  // ---- currencies ----
  // "Allagan Tomestone of Poetics" -> "Poetics" (the full name is in the tooltip)
  const shortName = (n) => String(n).replace(/^Allagan Tomestone of (the )?/i, "").replace(/^Piedra de Allag(an)? (de la |del |de )?/i, "").replace(/^Tomo alagano (de |da |do )?/i, "");
  let curKey = "";
  function renderCurrencies(list) {
    const sec = $("pty-money");
    if (!Array.isArray(list)) { sec.classList.add("hidden"); return; } // older plugin
    sec.classList.toggle("hidden", list.length === 0);
    const box = $("pty-cur");
    const key = list.map((c) => c.k + ":" + c.n).join("|");
    if (key !== curKey) {
      curKey = key;
      box.innerHTML = list.map((c) => `<div class="cur" title="${esc(c.n)}">
        <img src="${window.TxIcon.url(c.ic)}" alt="" draggable="false" onerror="TxIcon.retry(this)||(this.style.visibility='hidden')">
        <div class="cur-main"><span class="cur-name">${esc(shortName(c.n))}</span><span class="cur-v"></span><span class="cur-wk dim"></span></div>
      </div>`).join("");
    }
    const rows = box.querySelectorAll(".cur");
    list.forEach((c, i) => {
      const row = rows[i];
      if (!row) return;
      const v = (c.v | 0).toLocaleString() + (c.max ? ' <span class="dim">/ ' + c.max.toLocaleString() + "</span>" : "");
      const vEl = row.querySelector(".cur-v");
      if (vEl.innerHTML !== v) vEl.innerHTML = v;
      row.classList.toggle("full", !!c.max && c.v >= c.max);
      const wk = c.wkMax ? T("party.weekly", { n: (c.wk | 0).toLocaleString(), max: c.wkMax.toLocaleString() }) : "";
      const wEl = row.querySelector(".cur-wk");
      if (wEl.textContent !== wk) wEl.textContent = wk;
      wEl.classList.toggle("capped", !!c.wkMax && c.wk >= c.wkMax);
    });
  }

  let last = null;
  window.Party = {
    update(s) {
      last = s;
      if (!s || !s.loggedIn) { $("pty-list").innerHTML = ""; membersKey = ""; renderEnmity([]); renderCurrencies([]); return; }
      renderMembers(s);
      renderEnmity(s.enmity);
      renderCurrencies(s.currencies);
    },
  };
  if (window.I18N) window.I18N.onChange(() => { membersKey = curKey = ""; if (last) window.Party.update(last); });
})();
