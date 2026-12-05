// Static DOM checks for the web app (run as part of the smoke test):
// 1) duplicate ids (index.html + the JS templates)       — bug 0.5.4 (hb-config)
// 2) $("id") for an id that exists nowhere               — typos, forgotten renames
// 3) top-level $() for an id that isn't in index.html    — captures null
//    (bug 0.5.4: const grid = $("hotbar-grid") before build() created the element)
// 4) a tab panel given a display by id outside .active   — it would show under every tab
// Usage: node scripts/check-dom.mjs <companion-folder>
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] || "companion";
const fail = (msg) => { console.error("DOM-FAIL:", msg); process.exit(1); };

const html = readFileSync(join(dir, "index.html"), "utf8");
const jsFiles = readdirSync(join(dir, "js")).filter((f) => f.endsWith(".js"));
const js = jsFiles.map((f) => [f, readFileSync(join(dir, "js", f), "utf8")]);

const staticIds = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
const staticSet = new Set(staticIds);
for (const id of staticIds) {
  if (staticIds.filter((x) => x === id).length > 1) fail(`id "${id}" appears twice in index.html`);
}

// ids created by the JS templates (heuristic: id="..." and .id = "..." in the code)
const dynamicIds = new Set();
for (const [, src] of js) {
  for (const m of src.matchAll(/id="([^"]+)"/g)) {
    if (dynamicIds.has(m[1])) fail(`id "${m[1]}" is defined twice in JS templates`);
    dynamicIds.add(m[1]);
  }
  for (const m of src.matchAll(/\.id\s*=\s*["']([^"']+)["']/g)) {
    if (dynamicIds.has(m[1])) fail(`id "${m[1]}" is defined twice in JS templates`);
    dynamicIds.add(m[1]);
  }
}
for (const id of dynamicIds) if (staticIds.includes(id)) fail(`id "${id}" is in index.html and in a JS template`);

const definedIds = new Set([...staticSet, ...dynamicIds]);

// ids used through $("...") / getElementById("...")
const refs = []; // {file, line, id, topLevel}
for (const [f, src] of js) {
  const lines = src.split("\n");
  lines.forEach((l, i) => {
    for (const m of l.matchAll(/\$\(\s*["']([^"']+)["']\s*\)|getElementById\(\s*["']([^"']+)["']\s*\)/g)) {
      const id = m[1] || m[2];
      if (!id || /^[a-z]+-id\b|dataset/i.test(id)) return;
      // top-level = indented by 2 spaces or less (outside the IIFE's functions)
      const indent = l.match(/^\s*/)[0].length;
      refs.push({ file: f, line: i + 1, id, topLevel: indent <= 2 && !l.includes("function") });
    }
  });
}
for (const r of refs) {
  if (!definedIds.has(r.id)) fail(`${r.file}:${r.line} $("${r.id}") doesn't exist in the HTML or any template`);
  if (r.topLevel && !staticSet.has(r.id))
    fail(`${r.file}:${r.line} $("${r.id}") at top level, but the id isn't in index.html (captures null)`);
}
// 4) (bugs in 0.5.10 for #tab-chat and 0.5.13 for #tab-mapa)
{
  const css = readFileSync(join(dir, "css", "app.css"), "utf8");
  for (const m of css.matchAll(/#(tab-[a-z]+)((\.active)?)([^{,]*)\s*\{([^}]*)\}/g)) {
    const [, id, , active, rest, body] = m;
    if (rest.trim() === "" && !active && /display:\s*(?!none)/.test(body))
      fail(`css: #${id} sets display without .active: it would show under every tab`);
  }
}

console.log(`ok: check-dom: ${staticSet.size} static ids, ${dynamicIds.size} dynamic, ${refs.length} references, all consistent`);
