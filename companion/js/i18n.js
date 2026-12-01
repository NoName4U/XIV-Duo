// UI strings (en / es / pt-BR). No build step: window.I18N.t(key, vars).
(function () {
  "use strict";

  const DICT = {
    en: {
      "ui.disconnected": "disconnected",
      "ui.noCharacter": "no character (not logged in)",
      "ui.you": "(you)",
      "ui.dead": "DEAD",
      "ui.lv": "Lv {n}",
      "ui.chat.type": "type a message",
      "ui.chat.loginFirst": "log in to the game first",
      "ui.chat.sent": "sent",
      "ui.chat.sentDemo": "sent (demo)",
      "ui.chat.error": "error: {msg}",
      "ui.chat.noBridge": "no connection to the bridge",
      "ui.chat.send": "Send",
      "ui.chat.placeholder": "message",
      "chat.say": "Say",
      "chat.party": "Party",

      "tab.hotbar": "Hotbar",
      "tab.map": "Map",
      "tab.chat": "Chat",
      "tab.settings": "Settings",

      "set.ws.label": "WebSocket endpoint (leave empty to use the bridge's origin)",
      "set.ws.placeholder": "ws://192.168.15.x:11436/ws",
      "set.demo": "Demo mode (simulated data, no game)",
      "set.lang": "Language",
      "set.save": "Save & reconnect",
      "set.current": "current: {v}",
      "set.demoMode": "demo",

      "map.zoomIn": "Zoom in (+)",
      "map.zoomOut": "Zoom out (−)",
      "map.follow": "Follow player (on)",
      "map.mode.auto": "auto",
      "map.mode.follow": "follow",
      "map.mode.explore": "explore",
      "map.mode.title": "Mode {m} — tap: auto → follow → explore",
      "map.label.aetheryte": "Aetheryte",
      "map.label.aethernet": "Aethernet Node",
      "map.apiPois": "Approximate POIs (API)",
      "map.offline": "offline map",
      "map.loading": "loading map…",

      "hb.tools.aria": "Hotbar tools",
      "hb.split.aria": "Join/separate map",
      "hb.slot": "slot",
      "hb.status.enableEdit": "enable Edit to configure",
      "hb.status.loginFirst": "log in to the game first",
      "hb.status.cooldown": "recharges in {s}s",
      "hb.confirm.title": "Execute {name}?",
      "hb.yes": "Yes",
      "hb.cancel": "Cancel",
      "hb.editor.close": "Close",
      "hb.editor.title": "Edit slot {n}",
      "hb.editor.save": "Save",
      "hb.editor.type": "Type",
      "hb.kind.command": "Single command",
      "hb.kind.skill": "Skill",
      "hb.kind.sequence": "Sequence",
      "hb.editor.name": "Name",
      "hb.editor.icon": "Icon (fallback, emoji/text)",
      "hb.editor.command": "Command",
      "hb.editor.command.ph": "/p alert <target>",
      "hb.editor.skill": "Skill",
      "hb.editor.skill.ph": "type to filter…",
      "hb.editor.target": "Target",
      "hb.target.auto": "auto (current target)",
      "hb.target.target": "fixed target",
      "hb.target.self": "me",
      "hb.target.party": "party {n}",
      "hb.editor.nothing": "nothing selected",
      "hb.editor.lines": "Lines (one /command per line; // comment)",
      "hb.editor.delay": "Delay between lines (ms)",
      "hb.editor.confirm": "ask for confirmation before executing",
      "hb.editor.clear": "Clear slot",
      "hb.editor.saveSlot": "Save slot",
      "hb.status.pickSkill": "tap a skill in the list to select",
      "hb.status.seqLines": "1-16 command lines",
      "hb.status.eachSlash": "every line must start with /",
      "hb.status.cmdSlash": "command must start with /",
      "hb.status.slotSaved": "slot {n} saved",
      "hb.status.slotCleared": "slot cleared",
      "hb.tools.title": "Tools",
      "hb.tools.done": "Done",
      "hb.tools.edit": "Edit",
      "hb.tools.grid": "Grid",
      "hb.tools.export": "Export",
      "hb.tools.import": "Import",
      "hb.tools.noJob": "no job",
      "hb.slots": "{n} slots",
      "hb.status.grid": "grid {label} ({n} slots)",
      "hb.status.jsonCopied": "JSON copied (v2, all jobs)",
      "hb.prompt.copy": "Copy:",
      "hb.prompt.paste": "Paste the hotbar JSON:",
      "hb.status.imported": "imported",
      "hb.status.jsonInvalid": "invalid JSON",
      "hb.status.loadingSkills": "loading job skills…",
      "hb.status.catalogEmpty": "empty catalog — reopen the editor with the game in world",
      "hb.status.noMatch": "nothing with that name",
      "hb.status.loading": "loading…",
      "hb.status.demo": "(demo) {name}",
      "hb.status.ok": "ok",
      "hb.status.error": "error: {msg}",
      "hb.status.noBridge": "no connection to the bridge",
      "hb.status.hotbar": "hotbar: {job}",
      "hb.split.hint": "hint: a 3x3 grid fits better next to the map",
      "hb.tooltip.actionId": "Action ID"
    },
    es: {
      "ui.disconnected": "desconectado",
      "ui.noCharacter": "sin personaje (no conectado)",
      "ui.you": "(tú)",
      "ui.dead": "MUERTO",
      "ui.lv": "Nv {n}",
      "ui.chat.type": "escribe un mensaje",
      "ui.chat.loginFirst": "entra al juego primero",
      "ui.chat.sent": "enviado",
      "ui.chat.sentDemo": "enviado (demo)",
      "ui.chat.error": "error: {msg}",
      "ui.chat.noBridge": "sin conexión con el bridge",
      "ui.chat.send": "Enviar",
      "ui.chat.placeholder": "mensaje",
      "chat.say": "Decir",
      "chat.party": "Grupo",

      "tab.hotbar": "Hotbar",
      "tab.map": "Mapa",
      "tab.chat": "Chat",
      "tab.settings": "Ajustes",

      "set.ws.label": "Endpoint WebSocket (vacío = mismo origen del bridge)",
      "set.ws.placeholder": "ws://192.168.15.x:11436/ws",
      "set.demo": "Modo demo (datos simulados, sin juego)",
      "set.lang": "Idioma",
      "set.save": "Guardar y reconectar",
      "set.current": "actual: {v}",
      "set.demoMode": "demo",

      "map.zoomIn": "Acercar (+)",
      "map.zoomOut": "Alejar (−)",
      "map.follow": "Seguir al jugador (activado)",
      "map.mode.auto": "auto",
      "map.mode.follow": "seguir",
      "map.mode.explore": "explorar",
      "map.mode.title": "Modo {m} — toca: auto → seguir → explorar",
      "map.label.aetheryte": "Eterito",
      "map.label.aethernet": "Nodo de eterred",
      "map.apiPois": "POIs aproximados (API)",
      "map.offline": "mapa sin conexión",
      "map.loading": "cargando mapa…",

      "hb.tools.aria": "Herramientas de la hotbar",
      "hb.split.aria": "Unir/separar mapa",
      "hb.slot": "ranura",
      "hb.status.enableEdit": "activa Editar para configurar",
      "hb.status.loginFirst": "entra al juego primero",
      "hb.status.cooldown": "recarga en {s}s",
      "hb.confirm.title": "¿Ejecutar {name}?",
      "hb.yes": "Sí",
      "hb.cancel": "Cancelar",
      "hb.editor.close": "Cerrar",
      "hb.editor.title": "Editar ranura {n}",
      "hb.editor.save": "Guardar",
      "hb.editor.type": "Tipo",
      "hb.kind.command": "Comando único",
      "hb.kind.skill": "Habilidad",
      "hb.kind.sequence": "Secuencia",
      "hb.editor.name": "Nombre",
      "hb.editor.icon": "Icono (respaldo, emoji/texto)",
      "hb.editor.command": "Comando",
      "hb.editor.command.ph": "/p alerta <objetivo>",
      "hb.editor.skill": "Habilidad",
      "hb.editor.skill.ph": "escribe para filtrar…",
      "hb.editor.target": "Objetivo",
      "hb.target.auto": "auto (objetivo actual)",
      "hb.target.target": "objetivo fijo",
      "hb.target.self": "yo",
      "hb.target.party": "grupo {n}",
      "hb.editor.nothing": "nada seleccionado",
      "hb.editor.lines": "Líneas (un /comando por línea; // comentario)",
      "hb.editor.delay": "Retardo entre líneas (ms)",
      "hb.editor.confirm": "pedir confirmación antes de ejecutar",
      "hb.editor.clear": "Limpiar ranura",
      "hb.editor.saveSlot": "Guardar ranura",
      "hb.status.pickSkill": "toca una habilidad de la lista para seleccionar",
      "hb.status.seqLines": "1-16 líneas de comando",
      "hb.status.eachSlash": "cada línea debe empezar con /",
      "hb.status.cmdSlash": "el comando debe empezar con /",
      "hb.status.slotSaved": "ranura {n} guardada",
      "hb.status.slotCleared": "ranura vaciada",
      "hb.tools.title": "Herramientas",
      "hb.tools.done": "Listo",
      "hb.tools.edit": "Editar",
      "hb.tools.grid": "Cuadrícula",
      "hb.tools.export": "Exportar",
      "hb.tools.import": "Importar",
      "hb.tools.noJob": "sin clase",
      "hb.slots": "{n} ranuras",
      "hb.status.grid": "cuadrícula {label} ({n} ranuras)",
      "hb.status.jsonCopied": "JSON copiado (v2, todas las clases)",
      "hb.prompt.copy": "Copia:",
      "hb.prompt.paste": "Pega el JSON de la hotbar:",
      "hb.status.imported": "importado",
      "hb.status.jsonInvalid": "JSON inválido",
      "hb.status.loadingSkills": "cargando habilidades de la clase…",
      "hb.status.catalogEmpty": "catálogo vacío — abre el editor de nuevo con el juego en el mundo",
      "hb.status.noMatch": "nada con ese nombre",
      "hb.status.loading": "cargando…",
      "hb.status.demo": "(demo) {name}",
      "hb.status.ok": "ok",
      "hb.status.error": "error: {msg}",
      "hb.status.noBridge": "sin conexión con el bridge",
      "hb.status.hotbar": "hotbar: {job}",
      "hb.split.hint": "pista: una cuadrícula 3x3 queda mejor junto al mapa",
      "hb.tooltip.actionId": "ID de acción"
    },
    pt: {
      "ui.disconnected": "desconectado",
      "ui.noCharacter": "sem personagem (não logado)",
      "ui.you": "(você)",
      "ui.dead": "MORTO",
      "ui.lv": "Nv {n}",
      "ui.chat.type": "digite uma mensagem",
      "ui.chat.loginFirst": "entre no jogo primeiro",
      "ui.chat.sent": "enviado",
      "ui.chat.sentDemo": "enviado (demo)",
      "ui.chat.error": "erro: {msg}",
      "ui.chat.noBridge": "sem conexão com o bridge",
      "ui.chat.send": "Enviar",
      "ui.chat.placeholder": "mensagem",
      "chat.say": "Dizer",
      "chat.party": "Grupo",

      "tab.hotbar": "Hotbar",
      "tab.map": "Mapa",
      "tab.chat": "Chat",
      "tab.settings": "Ajustes",

      "set.ws.label": "Endpoint WebSocket (deixe vazio p/ mesma origem do bridge)",
      "set.ws.placeholder": "ws://192.168.15.x:11436/ws",
      "set.demo": "Modo demo (dados simulados, sem jogo)",
      "set.lang": "Idioma",
      "set.save": "Salvar & reconectar",
      "set.current": "atual: {v}",
      "set.demoMode": "demo",

      "map.zoomIn": "Aproximar (+)",
      "map.zoomOut": "Afastar (−)",
      "map.follow": "Seguir jogador (ligado)",
      "map.mode.auto": "auto",
      "map.mode.follow": "seguir",
      "map.mode.explore": "explorar",
      "map.mode.title": "Modo {m} — toque: auto → seguir → explorar",
      "map.label.aetheryte": "Eterito",
      "map.label.aethernet": "Nó de eter-rede",
      "map.apiPois": "POI aproximado (API)",
      "map.offline": "mapa offline",
      "map.loading": "carregando mapa…",

      "hb.tools.aria": "Ferramentas da hotbar",
      "hb.split.aria": "Unir/separar mapa",
      "hb.slot": "slot",
      "hb.status.enableEdit": "ative Editar p/ configurar",
      "hb.status.loginFirst": "entre no jogo primeiro",
      "hb.status.cooldown": "recarrega em {s}s",
      "hb.confirm.title": "Executar {name}?",
      "hb.yes": "Sim",
      "hb.cancel": "Cancelar",
      "hb.editor.close": "Fechar",
      "hb.editor.title": "Editar slot {n}",
      "hb.editor.save": "Salvar",
      "hb.editor.type": "Tipo",
      "hb.kind.command": "Comando único",
      "hb.kind.skill": "Skill",
      "hb.kind.sequence": "Sequência",
      "hb.editor.name": "Nome",
      "hb.editor.icon": "Ícone (fallback, emoji/texto)",
      "hb.editor.command": "Comando",
      "hb.editor.command.ph": "/p alerta no <alvo>",
      "hb.editor.skill": "Skill",
      "hb.editor.skill.ph": "digite p/ filtrar…",
      "hb.editor.target": "Alvo",
      "hb.target.auto": "auto (alvo atual)",
      "hb.target.target": "alvo fixo",
      "hb.target.self": "eu",
      "hb.target.party": "party {n}",
      "hb.editor.nothing": "nada selecionado",
      "hb.editor.lines": "Linhas (um /comando por linha; // comentário)",
      "hb.editor.delay": "Delay entre linhas (ms)",
      "hb.editor.confirm": "pedir confirmação antes de executar",
      "hb.editor.clear": "Limpar slot",
      "hb.editor.saveSlot": "Salvar slot",
      "hb.status.pickSkill": "toque numa skill da lista p/ selecionar",
      "hb.status.seqLines": "1-16 linhas de comando",
      "hb.status.eachSlash": "cada linha precisa começar com /",
      "hb.status.cmdSlash": "comando precisa começar com /",
      "hb.status.slotSaved": "slot {n} salvo",
      "hb.status.slotCleared": "slot limpo",
      "hb.tools.title": "Ferramentas",
      "hb.tools.done": "Pronto",
      "hb.tools.edit": "Editar",
      "hb.tools.grid": "Grade",
      "hb.tools.export": "Exportar",
      "hb.tools.import": "Importar",
      "hb.tools.noJob": "sem job",
      "hb.slots": "{n} slots",
      "hb.status.grid": "grade {label} ({n} slots)",
      "hb.status.jsonCopied": "JSON copiado (v2, todos os jobs)",
      "hb.prompt.copy": "Copie:",
      "hb.prompt.paste": "Cole o JSON da hotbar:",
      "hb.status.imported": "importado",
      "hb.status.jsonInvalid": "JSON inválido",
      "hb.status.loadingSkills": "carregando skills do job…",
      "hb.status.catalogEmpty": "catálogo vazio — abra o editor novamente com o jogo em mundo",
      "hb.status.noMatch": "nada com esse nome",
      "hb.status.loading": "carregando…",
      "hb.status.demo": "(demo) {name}",
      "hb.status.ok": "ok",
      "hb.status.error": "erro: {msg}",
      "hb.status.noBridge": "sem conexão com o bridge",
      "hb.status.hotbar": "hotbar: {job}",
      "hb.split.hint": "dica: grade 3x3 fica melhor junto",
      "hb.tooltip.actionId": "Action ID"
    }
  };

  const SUPPORTED = ["en", "es", "pt"];
  const KEY = "lang.v1";

  function detect() {
    const n = String((navigator && navigator.language) || "en").toLowerCase();
    if (n.indexOf("pt") === 0) return "pt";
    if (n.indexOf("es") === 0) return "es";
    return "en";
  }

  let lang = null;
  try { lang = localStorage.getItem(KEY); } catch (e) { /* noop */ }
  if (SUPPORTED.indexOf(lang) < 0) lang = detect();

  const listeners = [];

  function htmlLang(l) { return l === "pt" ? "pt-BR" : l; }

  function t(key, vars) {
    const table = DICT[lang] || DICT.en;
    let s = table[key];
    if (s == null) s = DICT.en[key];
    if (s == null) return key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
    return s;
  }

  function applyStatic(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.getAttribute("data-i18n")); });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach((el) => { el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder"))); });
    scope.querySelectorAll("[data-i18n-title]").forEach((el) => { el.setAttribute("title", t(el.getAttribute("data-i18n-title"))); });
    scope.querySelectorAll("[data-i18n-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria"))); });
  }

  function setLang(l, silent) {
    if (SUPPORTED.indexOf(l) < 0) return;
    lang = l;
    try { localStorage.setItem(KEY, l); } catch (e) { /* noop */ }
    if (document && document.documentElement) document.documentElement.lang = htmlLang(l);
    if (!silent) {
      applyStatic();
      listeners.forEach((f) => { try { f(l); } catch (e) { /* noop */ } });
    }
  }

  if (document && document.documentElement) document.documentElement.lang = htmlLang(lang);

  window.I18N = {
    t: t,
    applyStatic: applyStatic,
    setLang: setLang,
    onChange: (f) => { if (typeof f === "function") listeners.push(f); },
    get lang() { return lang; },
    langs: SUPPORTED,
    htmlLang: htmlLang
  };
})();
