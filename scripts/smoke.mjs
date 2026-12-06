// Smoke test of the bridge: static files, the API and the WebSocket.
// Usage: node scripts/smoke.mjs [port] [pwa-dir] [pairing-key] — needs ServerHarness running
// (the harness uses the key "testkey" unless given a third argument).
// Also runs check-dom.mjs (DOM id checks).
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const port = process.argv[2] || "11436";
const pwaDir = process.argv[3] || "companion";
const here = dirname(fileURLToPath(import.meta.url));
const key = process.argv[4] || "testkey";
const base = `http://127.0.0.1:${port}`;
const H = { "X-Companion-Key": key };

// 0) DOM checks (static)
const dom = spawnSync("node", [join(here, "check-dom.mjs"), pwaDir], { encoding: "utf8" });
(dom.stdout || "").trim().split("\n").filter(Boolean).forEach((l) => console.log(l));
if (dom.status !== 0) process.exit(1);

const fail = (msg) => { console.error("FAIL:", msg); process.exit(1); };

// 1) static index
const html = await (await fetch(base + "/")).text();
if (!html.includes("XIV Duo")) fail("index.html not served");
console.log("ok: / serves the companion");

// 2) manifest + js
for (const p of ["/manifest.webmanifest", "/js/app.js", "/css/app.css", "/js/demo.js"]) {
  const r = await fetch(base + p);
  if (r.status !== 200) fail(p + " -> " + r.status);
  await r.arrayBuffer(); // read it all (an unread body can trip Node's HTTP client)
}
console.log("ok: static files");

// 3) pairing key: every API route and the WebSocket refuse a missing or wrong key
for (const [label, opts] of [["no key", {}], ["wrong key", { headers: { "X-Companion-Key": "nope" } }]]) {
  for (const p of ["/api/state", "/api/actions", "/api/macros", "/api/hotbars", "/api/mainmenu", "/api/chatlog", "/api/teleports", "/api/emotes"]) {
    const r = await fetch(base + p, opts);
    if (r.status !== 401) fail(`${p} with ${label} -> ${r.status} (expected 401)`);
  }
  const c = await fetch(base + "/api/command", { method: "POST", ...opts,
    headers: { ...(opts.headers || {}), "Content-Type": "text/plain" },
    body: JSON.stringify({ type: "command", cmd: "/say hi" }) });
  if (c.status !== 401) fail(`/api/command with ${label} -> ${c.status} (expected 401)`);
}
for (const url of [`ws://127.0.0.1:${port}/ws`, `ws://127.0.0.1:${port}/ws?key=nope`]) {
  const refused = await new Promise((res) => {
    const w = new WebSocket(url);
    const t = setTimeout(() => { w.close(); res(false); }, 3000);
    w.onopen = () => { clearTimeout(t); w.close(); res(false); };
    w.onerror = () => { clearTimeout(t); res(true); };
  });
  if (!refused) fail("WebSocket accepted without the right key: " + url);
}
const cors = (await fetch(base + "/", { headers: { Origin: "http://evil.example" } })).headers.get("access-control-allow-origin");
if (cors) fail("CORS header is back: " + cors);
console.log("ok: pairing key enforced (API, command, WebSocket); no CORS");

// 3b) api/state with the key (header and ?key=)
const state = await (await fetch(base + "/api/state", { headers: H })).json();
if ((await fetch(base + "/api/state?key=" + key)).status !== 200) fail("?key= not accepted");
if (state.type !== "state" || !state.player?.mapCoords) fail("/api/state payload invalid");
console.log("ok: /api/state ->", state.zone.name, state.player.mapCoords.x);

// 4) websocket
const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?key=${key}`);
const msg = await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error("no WebSocket frame within 3 s")), 3000);
  ws.onmessage = (e) => { clearTimeout(t); res(e.data); };
  ws.onerror = () => clearTimeout(t);
});
const s = JSON.parse(msg);
if (s.type !== "state") fail("first WebSocket frame isn't a snapshot");
console.log("ok: WS handshake + frame #1 -> party", s.party.length, "members");

// 5) more frames follow (broadcast every 200 ms)
const msg2 = await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error("no second frame")), 3000);
  ws.onmessage = (e) => { clearTimeout(t); res(e.data); };
});
if (JSON.parse(msg2).type !== "state") fail("second frame invalid");
console.log("ok: continuous broadcast");

ws.close();

// 6) command with the key reaches the executor (harness queue)
const ok = await (await fetch(base + "/api/command", { method: "POST",
  headers: { ...H, "Content-Type": "application/json" },
  body: JSON.stringify({ type: "command", cmd: "/echo smoke" }) })).json();
if (!ok.ok) fail("command with key refused: " + JSON.stringify(ok));
console.log("ok: command with key accepted");

// 7) game hotbars: layout endpoint, live state in the snapshot, slot presses (cross bars only)
const hb = await (await fetch(base + "/api/hotbars", { headers: H })).json();
if (hb.type !== "hotbars" || !hb.bars || Object.keys(hb.bars).length !== 8 || hb.bars["10"].length !== 16)
  fail("/api/hotbars layout invalid");
if (!state.xhb || state.xhb.active !== 10 || !Array.isArray(state.xhb.wx)) fail("snapshot has no xhb live state");
const slotCmd = async (bar, slot) => (await fetch(base + "/api/command", { method: "POST",
  headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ type: "slot", bar, slot }) }));
if (!(await (await slotCmd(10, 3)).json()).ok) fail("slot press refused");
for (const [bar, slot] of [[9, 0], [18, 0], [10, 16], [10, -1]])
  if ((await slotCmd(bar, slot)).status !== 400) fail(`slot ${bar}:${slot} should be refused`);
console.log("ok: game hotbars (layout, live state, slot presses)");

// 8) main menu (Start): entry list and opening an entry
const mm = await (await fetch(base + "/api/mainmenu", { headers: H })).json();
if (!Array.isArray(mm.cats) || !mm.cats.length || !mm.cats[0].items.length) fail("/api/mainmenu invalid");
const menuCmd = async (id) => (await fetch(base + "/api/command", { method: "POST",
  headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ type: "maincommand", id }) }));
if (!(await (await menuCmd(2)).json()).ok) fail("main menu entry refused");
for (const id of [0, -3, 5000, "2", null]) if ((await menuCmd(id)).status !== 400) fail(`menu entry ${id} should be refused`);
console.log("ok: main menu (entries, open entry)");

// 9) chat history for the app's chat tabs
const cl = await (await fetch(base + "/api/chatlog", { headers: H })).json();
if (!Array.isArray(cl) || !cl.length || typeof cl[0].id !== "number") fail("/api/chatlog invalid");
console.log("ok: chat history");

// 10) map flag: map coordinates of the current zone, refused outside the map
const flagCmd = async (body) => (await fetch(base + "/api/command", { method: "POST",
  headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ type: "flag", ...body }) }));
if (!(await (await flagCmd({ x: 11.2, y: 9.8 })).json()).ok) fail("map flag refused");
for (const bad of [{ x: 0, y: 5 }, { x: 5, y: 60 }, { x: "a", y: 5 }, {}])
  if ((await flagCmd(bad)).status !== 400) fail("bad flag " + JSON.stringify(bad) + " should be refused");
console.log("ok: map flag (placed, bad positions refused)");

// 11) game icons as PNG, no key needed; cached by the browser; bad or missing ids are 404
const ico = await fetch(base + "/icon/062101.png");
const icoBytes = new Uint8Array(await ico.arrayBuffer());
if (ico.status !== 200 || ico.headers.get("content-type") !== "image/png") fail("/icon/062101.png should be a PNG");
if (!/max-age/.test(ico.headers.get("cache-control") || "")) fail("icons should be cacheable");
if (icoBytes[0] !== 0x89 || icoBytes[1] !== 0x50 || icoBytes[2] !== 0x4E || icoBytes[3] !== 0x47) fail("icon isn't a PNG");
const icoW = new DataView(icoBytes.buffer).getUint32(16);
if (icoW !== 80) fail("icon should be 80 px wide, got " + icoW);
for (const p of ["/icon/999999.png", "/icon/abc.png", "/icon/1234567.png", "/icon/.png", "/icon/-5.png"])
  if ((await fetch(base + p)).status !== 404) fail(p + " should be 404");
console.log("ok: game icons (PNG, 80 px, cacheable, 404 for bad ids)");

// 12) teleport list and the teleport command (id 1-10000, sub 0-255)
const tl = await (await fetch(base + "/api/teleports", { headers: H })).json();
if (!Array.isArray(tl) || !tl.length || !tl[0].id || !("region" in tl[0])) fail("/api/teleports should list aetherytes");
const tpCmd = async (body) => (await fetch(base + "/api/command", { method: "POST",
  headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ type: "teleport", ...body }) }));
if (!(await (await tpCmd({ id: 8, sub: 0 })).json()).ok) fail("teleport refused");
for (const bad of [{ id: 0 }, { id: 20000 }, { id: 8, sub: 300 }, { id: "8" }, {}])
  if ((await tpCmd(bad)).status !== 400) fail("bad teleport " + JSON.stringify(bad) + " should be refused");
console.log("ok: teleport list and command");

// 13) emotes: the unlocked list, and a tap is an ordinary command
const em = await (await fetch(base + "/api/emotes", { headers: H })).json();
if (!Array.isArray(em.emotes) || !em.emotes.length || !em.emotes[0].cmd || !Array.isArray(em.cats)) fail("/api/emotes should list emotes");
const emCmd = await fetch(base + "/api/command", { method: "POST", headers: { ...H, "Content-Type": "application/json" },
  body: JSON.stringify({ type: "command", cmd: em.emotes[0].cmd + " motion" }) });
if (!(await emCmd.json()).ok) fail("emote command refused");
console.log("ok: emote list and command");

console.log("\nSMOKE PASSED ✔");
