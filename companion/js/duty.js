// The duty you're in (header chip + a card at the top of the Party panel: name, time left and the
// objectives from the game's duty list) and the daily / weekly checklist.
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const mmss = (s) => {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0");
  };

  // ---- duty ----
  let objKey = "";
  function renderDuty(d) {
    const chip = $("duty-chip"), card = $("pty-duty");
    if (!d) { chip.classList.add("hidden"); card.classList.add("hidden"); objKey = ""; return; }
    const time = d.left > 0 ? mmss(d.left) : "";
    chip.classList.remove("hidden");
    chip.title = d.n;
    chip.querySelector(".dc-name").textContent = d.n;
    chip.querySelector(".dc-time").textContent = time;
    chip.classList.toggle("low", d.left > 0 && d.left < 300);
    card.classList.remove("hidden");
    card.querySelector(".duty-name").textContent = d.n;
    card.querySelector(".duty-time").textContent = time;
    card.querySelector(".duty-bar").classList.toggle("hidden", !(d.max > 0 && d.left > 0));
    card.querySelector(".duty-bar i").style.width = (d.max > 0 ? Math.min(100, (d.left / d.max) * 100) : 0) + "%";
    card.classList.toggle("low", d.left > 0 && d.left < 300);
    const obj = Array.isArray(d.obj) ? d.obj.filter((t) => t && t !== d.n) : [];
    const key = obj.join("\n");
    if (key !== objKey) {
      objKey = key;
      // "Defeat the boss: 0/1" -> done when the two numbers match
      card.querySelector(".duty-obj").innerHTML = obj.map((t) => {
        const m = /(\d+)\s*\/\s*(\d+)\s*$/.exec(t);
        const done = m && +m[1] >= +m[2] && +m[2] > 0;
        return `<li class="${done ? "done" : ""}">${esc(t)}</li>`;
      }).join("");
    }
  }

  // ---- checklist ----
  const HIDE_KEY = "check.hidden";
  let hidden = (() => { try { return JSON.parse(localStorage.getItem(HIDE_KEY) || "[]") || []; } catch (e) { return []; } })();
  let editing = false;
  let last = null;

  // the game's resets: daily 15:00 UTC, weekly Tuesday 08:00 UTC
  function nextDaily(now) {
    const d = new Date(now); d.setUTCHours(15, 0, 0, 0);
    if (d <= now) d.setUTCDate(d.getUTCDate() + 1);
    return d;
  }
  function nextWeekly(now) {
    const d = new Date(now); d.setUTCHours(8, 0, 0, 0);
    let add = (2 - d.getUTCDay() + 7) % 7;
    if (add === 0 && d <= now) add = 7;
    d.setUTCDate(d.getUTCDate() + add);
    return d;
  }
  function inTime(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    return d ? T("check.dh", { d: d, h: h }) : h ? T("check.hm", { h: h, m: mm }) : T("check.m", { m: mm });
  }

  function row(id, name, value, done, sub, info) {
    const off = hidden.indexOf(id) >= 0;
    if (off && !editing) return "";
    return `<div class="chk${done ? " done" : ""}${off ? " off" : ""}${info ? " info" : ""}" data-id="${esc(id)}">
      <span class="chk-box" aria-hidden="true"></span>
      <span class="chk-main"><span class="chk-name">${esc(name)}</span>${sub ? `<span class="chk-sub dim">${esc(sub)}</span>` : ""}</span>
      ${value != null ? `<span class="chk-val">${esc(value)}</span>` : ""}
      ${editing ? `<input type="checkbox" class="cf-switch" ${off ? "" : "checked"} aria-label="${esc(T("check.show"))}">` : ""}
    </div>`;
  }

  function renderChecklist(s) {
    last = s;
    const body = $("check-body");
    if (!body) return;
    const c = s && s.loggedIn ? s.checklist : null;
    $("check-edit").classList.toggle("hidden", !c);
    $("check-edit").textContent = T(editing ? "check.done" : "check.edit");
    if (!c) {
      const msg = s && s.loggedIn && s.checklist === undefined ? T("check.update") : T("cur.empty");
      const html = `<div class="pty-note dim">${esc(msg)}</div>`;
      if (body.innerHTML !== html) body.innerHTML = html;
      return;
    }
    const now = new Date();
    let daily = "", weekly = "";
    for (const r of c.rou || []) daily += row("rou" + r.id, r.n, null, r.done);
    if (typeof c.tribe === "number") daily += row("tribe", T("check.tribe"), T("check.left", { n: c.tribe }), c.tribe === 0);
    if (typeof c.leves === "number") daily += row("leves", T("check.leves"), String(c.leves), false, T("check.levesSub"), true);
    if (c.wt) {
      weekly += c.wt.has
        ? row("wt", T("check.wt"), c.wt.stickers + " / 9", c.wt.stickers >= 9, T(c.wt.stickers >= 9 ? "check.wtTurnIn" : "check.wtSub"))
        : row("wt", T("check.wt"), null, false, T("check.wtNone"));
    }
    if (typeof c.cd === "number") weekly += row("cd", T("check.cd"), (12 - c.cd) + " / 12", c.cd === 0, T("check.cdSub"));
    const tome = (s.currencies || []).find((x) => x.wkMax);
    if (tome) weekly += row("tome", tome.n.replace(/^Allagan Tomestone of (the )?/i, ""), tome.wk + " / " + tome.wkMax, tome.wk >= tome.wkMax, T("check.tomeSub"));
    const html = `
      <section class="chk-sec"><h4>${esc(T("check.daily"))}<span class="dim">${esc(T("check.resets", { t: inTime(nextDaily(now) - now) }))}</span></h4>${daily || `<div class="pty-note dim">${esc(T("check.allHidden"))}</div>`}</section>
      <section class="chk-sec"><h4>${esc(T("check.weekly"))}<span class="dim">${esc(T("check.resets", { t: inTime(nextWeekly(now) - now) }))}</span></h4>${weekly || `<div class="pty-note dim">${esc(T("check.allHidden"))}</div>`}</section>
      ${editing ? `<div class="pty-note dim">${esc(T("check.editHint"))}</div>` : ""}`;
    if (body.innerHTML !== html) body.innerHTML = html;
  }

  $("check-edit").onclick = () => { editing = !editing; renderChecklist(last); };
  $("check-body").addEventListener("change", (e) => {
    const r = e.target.closest(".chk");
    if (!r) return;
    const id = r.dataset.id;
    hidden = hidden.filter((x) => x !== id);
    if (!e.target.checked) hidden.push(id);
    try { localStorage.setItem(HIDE_KEY, JSON.stringify(hidden)); } catch (x) { /* noop */ }
    renderChecklist(last);
  });

  window.Duty = {
    update(s) {
      renderDuty(s && s.loggedIn ? s.duty : null);
      renderChecklist(s);
    },
  };
  if (window.I18N) window.I18N.onChange(() => { objKey = ""; if (last) window.Duty.update(last); });
})();
