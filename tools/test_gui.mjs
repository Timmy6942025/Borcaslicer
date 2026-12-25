#!/usr/bin/env node
// Headless Chrome check for the single-file Borcaslicer bundle.
//   node tools/test_gui.mjs <url> [wait-seconds] [screenshot.png]
// Verifies: crossOriginIsolated, Blood wasm probe (window.__BORCA_RESULT__),
// OrcaSlicer GUI boot timings (window.__BORCA_GUI__), visible canvases, title,
// and captures a screenshot. No dependencies (Node 22+ global WebSocket).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = process.argv[2];
const waitS = Number(process.argv[3] || 90);
const shot = process.argv[4] || "";
if (!url) { console.error("usage: node tools/test_gui.mjs <url> [wait-seconds] [screenshot.png]"); process.exit(2); }
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9333 + Math.floor(Math.random() * 200);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "orca-single-chrome-"));
const args = ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run",
  "--no-default-browser-check", "--window-size=1280,800", "--enable-unsafe-swiftshader", "--use-angle=swiftshader",
  "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "about:blank"];
const chrome = spawn(CHROME, args, { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = "";
chrome.stderr.on("data", d => { chromeErr += d.toString(); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getWs() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const page = list.find(t => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("Chrome DevTools endpoint not ready\n" + chromeErr.slice(-2000));
}

const wsUrl = await getWs();
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(); const logs = []; const errors = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === "Runtime.consoleAPICalled") {
    const text = m.params.args.map(a => a.value ?? a.description ?? "").join(" ");
    logs.push(`[${m.params.type}] ${text}`);
  } else if (m.method === "Runtime.exceptionThrown") {
    errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  } else if (m.method === "Log.entryAdded") {
    const e = m.params.entry;
    if (e.level === "error") errors.push(`[log] ${e.text} ${e.url || ""}`);
    else logs.push(`[log:${e.level}] ${e.text}`);
  }
};
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");
const navStart = Date.now();
await send("Page.navigate", { url });
const t0 = Date.now();
let lastLen = 0;
let finalState = null;
const probeExpr = `JSON.stringify({
  t: Math.round(performance.now()/1000),
  coi: crossOriginIsolated,
  canvases: document.querySelectorAll('canvas').length,
  visible: [...document.querySelectorAll('canvas')].filter(c => c.style.display !== 'none').length,
  title: document.title,
  status: (document.getElementById('progress-text') || {}).textContent || '',
  gui: window.__BORCA_GUI__ || null,
  blood: window.__BORCA_RESULT__ ? { ok: window.__BORCA_RESULT__.ok, abi: window.__BORCA_RESULT__.result && window.__BORCA_RESULT__.result.abi } : null,
  bloodLoader: (typeof Module !== 'undefined' && Module.__orcaBlood) ? { available: Module.__orcaBlood.available(), realm: Module.__orcaBlood.state && Module.__orcaBlood.state.realm, loaded: !!(Module.__orcaBlood.state && Module.__orcaBlood.state.instance) } : null,
  sw: !!navigator.serviceWorker.controller,
  heap: (typeof HEAPU8 !== 'undefined' ? HEAPU8.length : 0),
  mem: performance.memory ? performance.memory.usedJSHeapSize : 0,
  nav: performance.getEntriesByType('navigation').map(n => ({ dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), resp: Math.round(n.responseEnd) }))[0] || null,
  iframes: [...document.querySelectorAll('iframe')].map(f => ({ src: (f.src || '').slice(0, 48), title: (() => { try { return f.contentDocument.title; } catch (e) { return 'x'; } })(), text: (() => { try { return (f.contentDocument.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 90); } catch (e) { return ''; } })() }))
})`;
let readySeenAt = 0;
while ((Date.now() - t0) / 1000 < waitS) {
  await sleep(2000);
  const r = await send("Runtime.evaluate", { expression: probeExpr, returnByValue: true });
  const v = r.result?.result?.value || "";
  if (logs.length !== lastLen) { for (const l of logs.slice(lastLen)) console.log("CONSOLE", l.slice(0, 400)); lastLen = logs.length; }
  if (errors.length) { for (const e of errors.splice(0)) console.log("ERROR", e.slice(0, 600)); }
  let s = null;
  try { s = JSON.parse(v); } catch {}
  if (s) {
    console.log("STATE", JSON.stringify({ t: s.t, coi: s.coi, canvases: s.canvases, visible: s.visible, title: s.title, status: s.status.slice(0, 80), ready: s.gui && s.gui.ready, err: s.gui && s.gui.error, iframes: s.iframes && s.iframes.length }));
    finalState = s;
    if (s.gui && s.gui.error) break;
    if (s.gui && s.gui.ready && s.visible > 0 && s.title && s.title !== "Borcaslicer") {
      if (!readySeenAt) readySeenAt = Date.now();
      if (Date.now() - readySeenAt >= 12000) break;
    }
  }
}
const final = await send("Runtime.evaluate", { expression: probeExpr, returnByValue: true });
try { finalState = JSON.parse(final.result?.result?.value || "null"); } catch {}
console.log("FINAL", JSON.stringify(finalState));
if (shot) {
  const s = await send("Page.captureScreenshot", { format: "png" });
  if (s.result?.data) { fs.writeFileSync(shot, Buffer.from(s.result.data, "base64")); console.log("SCREENSHOT", shot, fs.statSync(shot).size); }
}
for (const l of logs.slice(lastLen)) console.log("CONSOLE", l.slice(0, 400));
for (const e of errors) console.log("ERROR", e.slice(0, 600));
ws.close(); chrome.kill("SIGKILL");
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
const ok = !!(finalState && finalState.coi && finalState.gui && finalState.gui.ready && finalState.visible > 0 && finalState.blood && finalState.blood.ok);
console.log("RESULT", ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
