#!/usr/bin/env node
// Verify index.html in headless Chrome: the inline Web Worker must instantiate
// the embedded Blood wasm with zero imports and report success in the DOM.
// Usage: node tools/verify_index.mjs [htmlPath]
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import net from "node:net";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const htmlPath = process.argv[2] ? resolve(process.argv[2]) : join(root, "index.html");
const chromePath = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

if (!existsSync(chromePath)) {
  console.error("FAIL: Chrome not found at " + chromePath);
  process.exit(1);
}
if (!existsSync(htmlPath)) {
  console.error("FAIL: index.html not found at " + htmlPath);
  process.exit(1);
}

function freePort() {
  return new Promise((res, rej) => {
    const srv = net.createServer();
    srv.on("error", rej);
    srv.listen(0, "127.0.0.1", () => {
      const p = srv.address().port;
      srv.close(() => res(p));
    });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const port = await freePort();
const profile = mkdtempSync(join(tmpdir(), "borca-chrome-"));
const url = pathToFileURL(htmlPath).href;
const chrome = spawn(chromePath, [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--metrics-recording-only",
  "--mute-audio",
  "--hide-scrollbars",
  "--user-data-dir=" + profile,
  "--remote-debugging-port=" + port,
  "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });

let chromeErr = "";
chrome.stderr.on("data", (d) => { chromeErr += d.toString(); });

async function getTarget() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === "page");
      if (page && page.webSocketDebuggerUrl) return page;
    } catch {}
    await sleep(100);
  }
  throw new Error("Chrome DevTools endpoint did not come up\n" + chromeErr.slice(-500));
}

let ws;
let nextId = 1;
const pending = new Map();
const consoleLines = [];
const exceptions = [];

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => pending.set(id, { res, rej }));
}

try {
  const target = await getTarget();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error("DevTools websocket connect failed"));
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    } else if (msg.method === "Runtime.consoleAPICalled") {
      consoleLines.push(msg.params.type + ": " + msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      exceptions.push(d.text + " " + ((d.exception && d.exception.description) || ""));
    }
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url });

  let result = null;
  let dom = null;
  for (let i = 0; i < 150; i++) {
    await sleep(100);
    const evalRes = await send("Runtime.evaluate", {
      expression: `JSON.stringify({
        result: window.__BORCA_RESULT__ || null,
        status: (document.getElementById("status-text") || {}).textContent || "",
        state: (document.getElementById("status") || { dataset: {} }).dataset.state || "",
        probe: (document.getElementById("probe-output") || {}).textContent || "",
        title: document.title
      })`,
      returnByValue: true,
    });
    const val = evalRes.result && evalRes.result.value;
    if (val) {
      const parsed = JSON.parse(val);
      if (parsed.result) {
        result = parsed.result;
        dom = parsed;
        break;
      }
    }
  }

  if (!result) {
    throw new Error("timed out waiting for window.__BORCA_RESULT__; console=" + consoleLines.join(" | ") + " exceptions=" + exceptions.join(" | "));
  }
  if (!result.ok) throw new Error("page reported failure: " + JSON.stringify(result));
  if (dom.state !== "ok" || !dom.status.includes("WASM ROUNDTRIP OK")) {
    throw new Error("DOM status not ok: " + JSON.stringify({ state: dom.state, status: dom.status }));
  }
  if (!dom.probe.includes("G28") || !dom.probe.includes("; layers: 5")) {
    throw new Error("probe output missing from DOM");
  }
  if (result.result.imports !== 0) throw new Error("expected zero host imports, got " + result.result.imports);
  if (exceptions.length) throw new Error("page exceptions: " + exceptions.join(" | "));

  console.log("ok: headless Chrome ran the inline-worker wasm roundtrip");
  console.log(`ok: DOM status = ${JSON.stringify(dom.status)} (state=${dom.state})`);
  console.log(`ok: abi=${result.result.abi} add=${result.result.add} imports=${result.result.imports} memory=${result.result.memoryBytes} bytes instantiate=${result.result.instantiateMs}ms roundtrip=${result.result.roundtripMs}ms`);
  console.log(`ok: probe report ${result.result.reportBytes} bytes, scratch reused=${result.result.reusedScratch}`);
} catch (err) {
  console.error("FAIL: " + ((err && err.message) || err));
  if (consoleLines.length) console.error("console: " + consoleLines.join(" | "));
  if (exceptions.length) console.error("exceptions: " + exceptions.join(" | "));
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch {}
  try { chrome.kill("SIGKILL"); } catch {}
  await sleep(150);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
