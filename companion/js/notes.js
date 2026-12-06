// Notes: a free-text pad saved on this device (localStorage "notes.v1", so it's in the backup too).
// A More-menu tab on phones, a widget on computers. Saves as you type.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const T = (k, v) => (window.I18N ? window.I18N.t(k, v) : k);
  const KEY = "notes.v1";
  const box = $("notes-text"), st = $("notes-status");

  box.value = localStorage.getItem(KEY) || "";
  let timer = 0;
  function save() {
    clearTimeout(timer);
    try { localStorage.setItem(KEY, box.value); st.textContent = T("notes.saved"); } catch (e) { st.textContent = T("notes.failed"); }
    timer = setTimeout(() => { st.textContent = ""; }, 1500);
  }
  let pending = 0;
  box.addEventListener("input", () => { clearTimeout(pending); pending = setTimeout(save, 400); });
  box.addEventListener("blur", () => { if (pending) { clearTimeout(pending); pending = 0; save(); } });
  // another window of the companion on this device changed it
  window.addEventListener("storage", (e) => { if (e.key === KEY && document.activeElement !== box) box.value = e.newValue || ""; });
})();
