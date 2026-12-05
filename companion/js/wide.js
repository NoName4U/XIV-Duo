// Big-screen layout (a PC monitor, a tablet in landscape): the hotbar, map and chat are shown
// side by side as panels instead of one tab at a time; Settings opens over them from the header.
// The layout itself is CSS (html.wide); this file switches it on and off with the window size.
(function () {
  "use strict";
  const mq = window.matchMedia("(min-width: 1100px) and (min-height: 640px)");
  const $ = (id) => document.getElementById(id);
  const tabBtn = (id) => document.querySelector('#tabs button[data-tab="' + id + '"]');

  // the HP / MP / target bars sit in the header row on a big screen, under it otherwise
  const statusBar = $("status-bar"), statusHome = statusBar.parentNode, statusNext = statusBar.nextSibling;
  function placeStatus(wide) {
    if (wide) $("topbar").insertBefore(statusBar, $("et-clock"));
    else if (statusBar.parentNode !== statusHome) statusHome.insertBefore(statusBar, statusNext);
  }

  function apply() {
    const wide = mq.matches;
    document.documentElement.classList.toggle("wide", wide);
    placeStatus(wide);
    // the phone's "hotbar + map side by side" mode isn't needed here: undo it (not saved), and
    // bring it back when the window gets small again
    if (window.__txSplit) {
      if (wide) window.__txSplit.view(false);
      else window.__txSplit.view(localStorage.getItem("split.v1") === "1");
    }
    // in the big layout the Settings tab is an overlay: don't start with it open
    if (wide && $("tab-settings").classList.contains("active") && !(window.TxAuth && window.TxAuth.unauthorized)) {
      tabBtn("hotbar").click();
    }
    // panels changed size: let the hotbar and map re-measure
    window.dispatchEvent(new Event("resize"));
  }

  $("wide-settings").onclick = () => {
    const open = $("tab-settings").classList.contains("active");
    tabBtn(open ? "hotbar" : "settings").click();
  };
  // click outside the settings card closes it
  $("tab-settings").addEventListener("click", (e) => {
    if (document.documentElement.classList.contains("wide") && e.target.id === "tab-settings") tabBtn("hotbar").click();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.documentElement.classList.contains("wide") && $("tab-settings").classList.contains("active")) tabBtn("hotbar").click();
  });

  if (mq.addEventListener) mq.addEventListener("change", apply); else mq.addListener(apply);
  apply();
})();
