#!/usr/bin/env node
// Headless Chrome verification harness for the single-file Borcaslicer bundle opened
// directly from file:// — no launcher, no COOP/COEP headers, no SharedArrayBuffer.
//
//   node tools/test_file_url.mjs [--file <path>] [--secs N] [--out DIR] [options]
//
// Phases (each one is a fresh navigation of the same file:// URL):
//   boot     plain double-click URL: document.title, canvas count, Module.wxRunning,
//            crossOriginIsolated === false, typeof SharedArrayBuffer === "undefined",
//            Wave 1 Blood probe, screenshot boot.png
//   selftest Module._orca_blood_selftest() (direct call, Module.wxCall fallback) and
//            _orca_blood_selftest_report()
//   gui3mf   GUI opens the preloaded cube20__standard.3mf, clicks Slice plate, waits for
//            the Blood slice log, captures prepare/sliced screenshots
//   guistl   same with cube20.stl injected into MEMFS
//   cli3mf   OrcaSlicer CLI slice+export of cube20__standard.3mf, reads plate_1.gcode
//            from MEMFS and saves it to the output dir
//   clistl   same with cube20.stl injected into MEMFS
//
// Options:
//   --file <path>     HTML file to open via file:// (default <repo>/index.html)
//   --url <url>       explicit URL instead of file:// (dev only, e.g. http://127.0.0.1:8791/)
//   --secs N          wait budget per phase in seconds (default 120)
//   --out DIR         output dir for screenshots, G-code, result.json and the run log
//                     (default ~/.capy/artifacts/captain-borcaslicer/renders/BORC-46)
//   --3mf <path>      local 3MF to inject into MEMFS instead of the preloaded
//                     /orca/resources/handy_models/cube20__standard.3mf
//   --stl <path>      local STL to inject into MEMFS
//                     (default ~/.capy/work/orcaslicer-oracle/models/cube20.stl)
//   --conf <path>     OrcaSlicer.conf injected for the GUI phases (default: built-in
//                     Creality Ender-3 V3 SE conf that skips the Setup Wizard)
//   --phases <list>   comma list of boot,selftest,gui3mf,guistl,cli3mf,clistl (default all)
//   --no-gui          skip gui3mf and guistl
//   --no-cli          skip cli3mf and clistl
//   --keep-profile    keep the temporary Chrome profile
//   --chrome <path>   Chrome binary (default $CHROME_BIN or macOS Google Chrome)
//   --verbose         stream every page console line to stderr
//   --help
//
// Progress goes to stderr and <out>/test_file_url.log; the final JSON result goes to
// stdout and <out>/result.json. Exit code 0 = pass, 1 = fail, 2 = usage error.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ALL_PHASES = ["boot", "selftest", "gui3mf", "guistl", "cli3mf", "clistl"];
const DEFAULT_CONF = {
  app: { log_severity_level: "info" },
  models: [{ vendor: "Creality", model: "Creality Ender-3 V3 SE", nozzle_diameter: "0.4" }],
};
const PRELOADED_3MF = "/orca/resources/handy_models/cube20__standard.3mf";
const MEMFS_STL = "/tmp/borc46/cube20.stl";
const MEMFS_3MF = "/tmp/borc46/model.3mf";
const MEMFS_OUT = "/tmp/orca-blood-out";
const SLICE_BUTTON = [975, 51];

const opts = {
  file: path.join(root, "index.html"),
  url: null,
  secs: 120,
  out: path.join(os.homedir(), ".capy/artifacts/captain-borcaslicer/renders/BORC-46"),
  stl: path.join(os.homedir(), ".capy/work/orcaslicer-oracle/models/cube20.stl"),
  mf3: null,
  conf: null,
  phases: ALL_PHASES.slice(),
  keepProfile: false,
  chrome: process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  verbose: false,
};

function usage(code = 0) {
  const text = fs.readFileSync(fileURLToPath(import.meta.url), "utf8");
  const header = text.split("\n").filter((l) => l.startsWith("//")).map((l) => l.replace(/^\/\/ ?/, "")).join("\n");
  (code === 0 ? process.stdout : process.stderr).write(header + "\n");
  process.exit(code);
}

const cliArgs = process.argv.slice(2);
for (let i = 0; i < cliArgs.length; i++) {
  const a = cliArgs[i];
  const val = () => {
    if (i + 1 >= cliArgs.length) { console.error("missing value for " + a); process.exit(2); }
    return cliArgs[++i];
  };
  if (a === "--help" || a === "-h") usage(0);
  else if (a === "--file") opts.file = path.resolve(val());
  else if (a.startsWith("--file=")) opts.file = path.resolve(a.slice(7));
  else if (a === "--url") opts.url = val();
  else if (a.startsWith("--url=")) opts.url = a.slice(6);
  else if (a === "--secs") opts.secs = Number(val());
  else if (a.startsWith("--secs=")) opts.secs = Number(a.slice(7));
  else if (a === "--out") opts.out = path.resolve(val());
  else if (a.startsWith("--out=")) opts.out = path.resolve(a.slice(6));
  else if (a === "--3mf") opts.mf3 = path.resolve(val());
  else if (a.startsWith("--3mf=")) opts.mf3 = path.resolve(a.slice(6));
  else if (a === "--stl") opts.stl = path.resolve(val());
  else if (a.startsWith("--stl=")) opts.stl = path.resolve(a.slice(6));
  else if (a === "--conf") opts.conf = path.resolve(val());
  else if (a.startsWith("--conf=")) opts.conf = path.resolve(a.slice(7));
  else if (a === "--phases") opts.phases = val().split(",").map((s) => s.trim()).filter(Boolean);
  else if (a.startsWith("--phases=")) opts.phases = a.slice(9).split(",").map((s) => s.trim()).filter(Boolean);
  else if (a === "--no-gui") opts.phases = opts.phases.filter((p) => !p.startsWith("gui"));
  else if (a === "--no-cli") opts.phases = opts.phases.filter((p) => !p.startsWith("cli"));
  else if (a === "--keep-profile") opts.keepProfile = true;
  else if (a === "--chrome") opts.chrome = val();
  else if (a.startsWith("--chrome=")) opts.chrome = a.slice(9);
  else if (a === "--verbose") opts.verbose = true;
  else { console.error("unknown option " + a); usage(2); }
}
for (const p of opts.phases) {
  if (!ALL_PHASES.includes(p)) { console.error("unknown phase " + p + " (expected " + ALL_PHASES.join(",") + ")"); process.exit(2); }
}
if (!Number.isFinite(opts.secs) || opts.secs <= 0) { console.error("invalid --secs"); process.exit(2); }

const isFileUrl = !opts.url;
const baseUrl = opts.url || pathToFileURL(opts.file).href;
if (isFileUrl && !fs.existsSync(opts.file)) { console.error("missing file " + opts.file); process.exit(2); }
const outDir = opts.out;
fs.mkdirSync(outDir, { recursive: true });
const logFile = path.join(outDir, "test_file_url.log");
const logLines = [];
const consoleAll = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function log(...args) {
  const line = "[" + new Date().toISOString().slice(11, 23) + "] " + args.join(" ");
  logLines.push(line);
  process.stderr.write(line + "\n");
}
function writeLogFile() {
  try { fs.writeFileSync(logFile, logLines.join("\n") + "\n\n--- page console ---\n" + consoleAll.join("\n") + "\n"); } catch {}
}

// ---------------------------------------------------------------------------
// Chrome + CDP
// ---------------------------------------------------------------------------
const port = 9400 + Math.floor(Math.random() * 300);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "orca-fileurl-chrome-"));
const chromeArgs = [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "--window-size=1280,800",
  "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist",
  "--autoplay-policy=no-user-gesture-required", "about:blank",
];
log("chrome", opts.chrome);
const chrome = spawn(opts.chrome, chromeArgs, { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = "";
chrome.stderr.on("data", (d) => { chromeErr += d.toString(); });

async function getWs() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("Chrome DevTools endpoint not ready\n" + chromeErr.slice(-2000));
}

let ws;
try {
  ws = new WebSocket(await getWs());
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
} catch (err) {
  console.error(String(err));
  try { chrome.kill("SIGKILL"); } catch {}
  process.exit(1);
}

let id = 0;
const pending = new Map();
const logs = [];
const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === "Target.attachedToTarget") {
    const sid = m.params.sessionId;
    if (sid) { send("Runtime.enable", {}, sid); send("Log.enable", {}, sid); }
    return;
  }
  if (m.method === "Page.javascriptDialogOpening") {
    send("Page.handleJavaScriptDialog", { accept: true });
    return;
  }
  if (m.method === "Runtime.consoleAPICalled") {
    const text = m.params.args.map((a) => a.value ?? a.description ?? "").join(" ");
    const line = `[${m.params.type}] ${text}`;
    logs.push(line);
    consoleAll.push(line);
    if (opts.verbose || /\[orca-blood\]|\[borca\]|\[test_file_url\]|ABORT|TERMINATE|WTHROW|Slicing|Exporting|slice|export/i.test(text)) {
      log("CONSOLE", line.slice(0, 400));
    }
  } else if (m.method === "Runtime.exceptionThrown") {
    const text = m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text;
    errors.push(text);
    consoleAll.push("EXCEPTION " + text);
    log("ERROR", text.slice(0, 800));
  } else if (m.method === "Log.entryAdded") {
    const e = m.params.entry;
    if (e.level === "error") {
      const text = `[log] ${e.text} ${e.url || ""}`;
      errors.push(text);
      consoleAll.push("ERROR " + text);
      log("ERROR", text.slice(0, 800));
    } else {
      const line = `[log:${e.level}] ${e.text}`;
      logs.push(line);
      consoleAll.push(line);
      if (opts.verbose) log("CONSOLE", line.slice(0, 400));
    }
  }
};
const send = (method, params = {}, sessionId) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify(sessionId ? { id: i, method, params, sessionId } : { id: i, method, params })); });
const sendTimeout = (method, params = {}, ms = 20000) => Promise.race([send(method, params), sleep(ms).then(() => ({ timeout: true }))]);
const evaluate = async (expression) => {
  const r = await sendTimeout("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, 30000);
  if (r.timeout) return { error: "evaluate timeout" };
  if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text };
  return { value: r.result?.result?.value };
};
async function navigate(url) {
  try { await sendTimeout("Runtime.evaluate", { expression: "try{Module.wxDirty=false}catch(e){}", returnByValue: true }, 3000); } catch {}
  const r = await sendTimeout("Page.navigate", { url }, 15000);
  if (r && r.timeout) log("navigate timeout (continuing)", url.slice(0, 120));
}
const logsSince = (mark) => logs.slice(mark);
const errorsSince = (mark) => errors.slice(mark);

async function screenshot(name) {
  const s = await send("Page.captureScreenshot", { format: "png" });
  if (!s.result?.data) return null;
  const buf = Buffer.from(s.result.data, "base64");
  const file = path.join(outDir, name);
  fs.writeFileSync(file, buf);
  const png = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  log("screenshot", name, buf.length, "bytes", png ? "PNG" : "NOT-PNG");
  return { file, bytes: buf.length, png };
}

async function click(x, y) {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await sleep(60);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}

let injectId = null;
function buildInjectScript(files) {
  const b64 = {};
  for (const [p, buf] of Object.entries(files)) b64[p] = buf.toString("base64");
  return `(function(){
    var FILES = ${JSON.stringify(b64)};
    var _M;
    function writeAll(FS) {
      for (var p in FILES) {
        var dir = p.slice(0, p.lastIndexOf('/'));
        if (dir) FS.mkdirTree(dir);
        var bin = atob(FILES[p]);
        var u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        FS.writeFile(p, u8);
      }
      console.log('[test_file_url] injected ' + Object.keys(FILES).join(', '));
    }
    Object.defineProperty(window, 'Module', {
      configurable: true,
      get: function(){ return _M; },
      set: function(v){
        _M = v;
        if (v && Array.isArray(v.preRun)) {
          v.preRun.push(function(){ try { writeAll(FS); } catch(e) { console.error('[test_file_url] inject failed: ' + e); } });
        }
      }
    });
  })();`;
}
async function setInjectScript(files) {
  if (injectId) {
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: injectId });
    injectId = null;
  }
  if (!files || !Object.keys(files).length) return;
  const r = await send("Page.addScriptToEvaluateOnNewDocument", { source: buildInjectScript(files) });
  injectId = r.result?.identifier || null;
}

// ---------------------------------------------------------------------------
// Page probes
// ---------------------------------------------------------------------------
const PROBE = `JSON.stringify((function(){
  var M = (typeof Module !== 'undefined') ? Module : null;
  var g = window.__BORCA_GUI__ || null;
  var cs = document.querySelectorAll('canvas');
  var vis = 0;
  for (var i = 0; i < cs.length; i++) { var c = cs[i]; if (c.style.display !== 'none' && c.width > 0) vis++; }
  var heap = 0;
  try { heap = (typeof HEAPU8 !== 'undefined') ? HEAPU8.length : (M && M.HEAPU8 ? M.HEAPU8.length : 0); } catch (e) {}
  return {
    t: Math.round(performance.now()),
    title: document.title,
    canvases: cs.length,
    visible: vis,
    coi: (typeof crossOriginIsolated !== 'undefined') ? crossOriginIsolated : null,
    sab: (typeof SharedArrayBuffer !== 'undefined') ? 'defined' : 'undefined',
    wxRunning: !!(M && typeof M.wxRunning === 'function' && M.wxRunning()),
    hasSelftest: !!(M && typeof M._orca_blood_selftest === 'function'),
    hasWxCall: !!(M && typeof M.wxCall === 'function'),
    gui: g ? { present: g.present, ready: g.ready, error: g.error, readyAt: g.readyAt, timings: g.timings, bytes: g.bytes } : null,
    status: (document.getElementById('progress-text') || {}).textContent || '',
    blood: window.__BORCA_RESULT__ ? { ok: !!window.__BORCA_RESULT__.ok, abi: window.__BORCA_RESULT__.result && window.__BORCA_RESULT__.result.abi, error: window.__BORCA_RESULT__.error || null } : null,
    bloodLoader: (M && M.__orcaBlood) ? { available: M.__orcaBlood.available(), realm: M.__orcaBlood.state && M.__orcaBlood.state.realm, loaded: !!(M.__orcaBlood.state && M.__orcaBlood.state.instance), error: M.__orcaBlood.state && M.__orcaBlood.state.error } : null,
    iframes: document.querySelectorAll('iframe').length,
    heap: heap
  };
})())`;

async function probe() {
  const r = await evaluate(PROBE);
  if (r.error) return { probeError: r.error };
  try { return JSON.parse(r.value); } catch { return { probeError: "bad probe value" }; }
}

async function waitForGui(secs, mark) {
  const t0 = Date.now();
  let last = null;
  let readySince = 0;
  while ((Date.now() - t0) / 1000 < secs) {
    await sleep(1500);
    const s = await probe();
    if (s.probeError) { log("probe error:", s.probeError); continue; }
    last = s;
    log("state", JSON.stringify({ t: Math.round(s.t / 1000), title: s.title, canvases: s.canvases, visible: s.visible, wxRunning: s.wxRunning, ready: s.gui && s.gui.ready, err: s.gui && s.gui.error, status: (s.status || "").slice(0, 60) }));
    if (s.gui && s.gui.error) break;
    if (s.wxRunning && s.visible > 0 && s.title && s.title !== "Borcaslicer") break;
    if (s.visible > 0 && s.title && s.title !== "Borcaslicer" && (s.wxRunning || (s.gui && s.gui.ready))) {
      if (!readySince) readySince = Date.now();
      if (Date.now() - readySince > 8000) break;
    }
    const fatal = errorsSince(mark).some((e) => /DataCloneError|SharedArrayBuffer|Aborted|RuntimeError|out of memory|Cannot read/i.test(e));
    if (fatal && !s.wxRunning && Date.now() - t0 > 8000) break;
  }
  return last;
}

// ---------------------------------------------------------------------------
// Phases
// ---------------------------------------------------------------------------
const result = {
  harness: "tools/test_file_url.mjs",
  url: baseUrl,
  file: isFileUrl ? opts.file : null,
  fileUrl: isFileUrl,
  outDir,
  startedAt: new Date().toISOString(),
  secs: opts.secs,
  phases: {},
  checks: {},
  pass: false,
  failures: [],
  logFile,
};

const confBytes = opts.conf
  ? fs.readFileSync(opts.conf)
  : Buffer.from(JSON.stringify(DEFAULT_CONF, null, 2));
const confInject = {
  "/home/web_user/.OrcaSlicer/OrcaSlicer.conf": confBytes,
  "/home/web_user/.b3d-console-log": Buffer.from("info"),
};
let stlBytes = null;
if (fs.existsSync(opts.stl)) stlBytes = fs.readFileSync(opts.stl);
else log("warning: STL not found at", opts.stl, "- guistl/clistl will be skipped");
let mf3Bytes = null;
if (opts.mf3) {
  if (!fs.existsSync(opts.mf3)) { console.error("missing --3mf file " + opts.mf3); process.exit(2); }
  mf3Bytes = fs.readFileSync(opts.mf3);
}
const model3mfArg = mf3Bytes ? MEMFS_3MF : PRELOADED_3MF;
const inject3mf = mf3Bytes ? { [MEMFS_3MF]: mf3Bytes } : {};

await send("Runtime.enable");
await send("Log.enable");
await send("Page.enable");
try { await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }); } catch {}

// --- boot -------------------------------------------------------------------
let bootState = null;
if (opts.phases.includes("boot")) {
  log("[boot] navigate", baseUrl);
  await setInjectScript(null);
  const mark = logs.length;
  await navigate(baseUrl);
  bootState = await waitForGui(opts.secs, mark);
  const shot = await screenshot("boot.png");
  const s = bootState || {};
  const isolationOk = !isFileUrl || (s.coi === false && s.sab === "undefined");
  const boot = {
    ok: !!(s.wxRunning && s.visible > 0 && s.title && s.title !== "Borcaslicer" && isolationOk),
    title: s.title ?? null,
    canvases: s.canvases ?? 0,
    visibleCanvases: s.visible ?? 0,
    wxRunning: !!s.wxRunning,
    crossOriginIsolated: s.coi ?? null,
    sharedArrayBuffer: s.sab ?? null,
    isolationOk,
    gui: s.gui ?? null,
    bloodProbe: s.blood ?? null,
    bloodLoader: s.bloodLoader ?? null,
    iframes: s.iframes ?? 0,
    heap: s.heap ?? 0,
    screenshot: shot,
    errors: errorsSince(mark).slice(0, 10),
  };
  result.phases.boot = boot;
  result.checks.title = boot.title;
  result.checks.canvasCount = boot.canvases;
  result.checks.visibleCanvases = boot.visibleCanvases;
  result.checks.wxRunning = boot.wxRunning;
  result.checks.crossOriginIsolated = boot.crossOriginIsolated;
  result.checks.sharedArrayBuffer = boot.sharedArrayBuffer;
  result.checks.fileUrlIsolation = { applicable: isFileUrl, crossOriginIsolated: boot.crossOriginIsolated, sharedArrayBuffer: boot.sharedArrayBuffer, ok: isolationOk };
  if (!boot.ok) result.failures.push("boot: " + JSON.stringify({ title: boot.title, canvases: boot.canvases, visible: boot.visibleCanvases, wxRunning: boot.wxRunning, coi: boot.crossOriginIsolated, sab: boot.sharedArrayBuffer, guiError: boot.gui && boot.gui.error, errors: boot.errors.slice(0, 3) }));
}

// --- selftest ---------------------------------------------------------------
if (opts.phases.includes("selftest")) {
  const SELFTEST = `(async function(){
    try {
      var M = (typeof Module !== 'undefined') ? Module : null;
      if (!M) return JSON.stringify({ ok: false, error: 'Module missing' });
      var rc = null, how = null, errs = [];
      if (typeof M._orca_blood_selftest === 'function') {
        how = 'direct';
        try { rc = M._orca_blood_selftest(); if (rc && typeof rc.then === 'function') rc = await rc; } catch (e) { errs.push('direct: ' + String(e && e.stack || e)); }
      }
      if ((rc === null || rc === undefined) && typeof M.wxCall === 'function') {
        how = 'wxCall';
        try { var r = M.wxCall('_orca_blood_selftest', []); if (r && typeof r.then === 'function') r = await r; rc = r; } catch (e) { errs.push('wxCall: ' + String(e && e.stack || e)); }
      }
      var rep = '';
      try {
        if (typeof M._orca_blood_selftest_report === 'function') {
          var p = M._orca_blood_selftest_report() >>> 0;
          var h = M.HEAPU8 || (typeof HEAPU8 !== 'undefined' ? HEAPU8 : null);
          var bytes = [];
          for (var i = p; h && h[i] && bytes.length < 4000; i++) bytes.push(h[i]);
          rep = new TextDecoder().decode(new Uint8Array(bytes));
        }
      } catch (e) { errs.push('report: ' + String(e && e.stack || e)); }
      var bl = null;
      try { if (M.__orcaBlood) bl = { available: M.__orcaBlood.available(), realm: M.__orcaBlood.state && M.__orcaBlood.state.realm, loaded: !!(M.__orcaBlood.state && M.__orcaBlood.state.instance), bytes: M.__orcaBlood.state && M.__orcaBlood.state.bytes, error: M.__orcaBlood.state && M.__orcaBlood.state.error }; } catch (e) {}
      var ok = rc === 1 && rep.indexOf('abi=1') >= 0;
      return JSON.stringify({ ok: ok, rc: rc, how: how, report: rep, errors: errs, bloodLoader: bl });
    } catch (e) { return JSON.stringify({ ok: false, error: String(e && e.stack || e) }); }
  })()`;
  log("[selftest] calling Module._orca_blood_selftest()");
  const r = await evaluate(SELFTEST);
  let st = null;
  try { st = JSON.parse(r.value || "null"); } catch {}
  if (!st) st = { ok: false, error: r.error || "no selftest result" };
  result.phases.selftest = st;
  result.checks.bloodSelftest = { ok: !!st.ok, rc: st.rc ?? null, report: st.report || "", error: st.error || (st.errors && st.errors.join(" | ")) || null };
  if (!st.ok) result.failures.push("selftest: " + JSON.stringify({ rc: st.rc, error: st.error || st.errors, report: (st.report || "").slice(0, 200) }));
}

// --- GUI phases -------------------------------------------------------------
async function runGuiPhase(name, modelArg, injectFiles, titleRe) {
  const phase = { name, ok: false, model: modelArg, loaded: false, sliced: false, bloodSliceApplied: false, cppFallback: false, screenshots: [], errors: [] };
  const mark = logs.length;
  const errMark = errors.length;
  await setInjectScript(injectFiles);
  const target = baseUrl + "?arg=" + encodeURIComponent(modelArg);
  log(`[${name}] navigate`, target);
  await navigate(target);
  const state = await waitForGui(opts.secs, mark);
  phase.bootState = state ? { title: state.title, canvases: state.canvases, visible: state.visible, wxRunning: state.wxRunning, guiReady: state.gui && state.gui.ready, guiError: state.gui && state.gui.error } : null;
  if (!state || !state.wxRunning) {
    phase.errors.push("GUI not running");
    phase.errors.push(...errorsSince(errMark).slice(0, 5));
    return phase;
  }
  // Wait for the model to load: title carries the file name or the console mentions it.
  const tLoad = Date.now();
  let loaded = false;
  while ((Date.now() - tLoad) / 1000 < Math.min(30, opts.secs)) {
    await sleep(1000);
    const s = await probe();
    const recent = logsSince(mark).join("\n");
    if ((s.title && titleRe.test(s.title)) || /cube20__standard\.3mf|cube20\.stl|Loading file|load_model|loaded the model/i.test(recent)) { loaded = true; break; }
    if (s.gui && s.gui.error) break;
  }
  phase.loaded = loaded;
  phase.titleAfterLoad = (await probe()).title || null;
  await sleep(1500);
  const prep = await screenshot(name + "-prepare.png");
  if (prep) phase.screenshots.push(prep);
  // Click Slice plate.
  log(`[${name}] click Slice plate at`, SLICE_BUTTON.join(","));
  await click(SLICE_BUTTON[0], SLICE_BUTTON[1]);
  const tSlice = Date.now();
  let sliceHit = false;
  while ((Date.now() - tSlice) / 1000 < Math.min(90, opts.secs)) {
    await sleep(1500);
    const recent = logsSince(mark);
    if (recent.some((l) => /Blood slice applied|Slicing process finished|C\+\+ slicing fallback|found slicing or export error|run found error|Slicing result exported/.test(l))) { sliceHit = true; break; }
    const s = await probe();
    if (s.gui && s.gui.error) break;
  }
  await sleep(4000);
  const slicedShot = await screenshot(name + "-sliced.png");
  if (slicedShot) phase.screenshots.push(slicedShot);
  const recent = logsSince(mark);
  phase.bloodSliceApplied = recent.some((l) => /Blood slice applied/.test(l));
  phase.cppFallback = recent.some((l) => /C\+\+ slicing fallback/.test(l));
  phase.sliced = phase.bloodSliceApplied || recent.some((l) => /Slicing process finished/.test(l));
  phase.sliceHit = sliceHit;
  phase.errors.push(...errorsSince(errMark).slice(0, 5));
  const shotsOk = phase.screenshots.length >= 2 && phase.screenshots.every((s) => s && s.png && s.bytes > 1000);
  phase.ok = !!(phase.loaded && phase.sliced && phase.bloodSliceApplied && !phase.cppFallback && shotsOk);
  return phase;
}

if (opts.phases.includes("gui3mf")) {
  if (!bootState || !bootState.wxRunning) {
    result.phases.gui3mf = { name: "gui3mf", ok: false, skipped: true, reason: "GUI did not start in boot phase" };
    result.failures.push("gui3mf: skipped (GUI did not start)");
  } else {
    const p = await runGuiPhase("gui3mf", model3mfArg, { ...confInject, ...inject3mf }, /cube20__standard\.3mf/i);
    result.phases.gui3mf = p;
    if (!p.ok) result.failures.push("gui3mf: " + JSON.stringify({ loaded: p.loaded, sliced: p.sliced, bloodSliceApplied: p.bloodSliceApplied, cppFallback: p.cppFallback, title: p.titleAfterLoad, errors: p.errors.slice(0, 3) }));
  }
}

if (opts.phases.includes("guistl")) {
  if (!stlBytes) {
    result.phases.guistl = { name: "guistl", ok: false, skipped: true, reason: "STL not found at " + opts.stl };
  } else if (!bootState || !bootState.wxRunning) {
    result.phases.guistl = { name: "guistl", ok: false, skipped: true, reason: "GUI did not start in boot phase" };
    result.failures.push("guistl: skipped (GUI did not start)");
  } else {
    const p = await runGuiPhase("guistl", MEMFS_STL, { ...confInject, [MEMFS_STL]: stlBytes }, /cube20\.stl/i);
    result.phases.guistl = p;
    if (!p.ok) result.failures.push("guistl: " + JSON.stringify({ loaded: p.loaded, sliced: p.sliced, bloodSliceApplied: p.bloodSliceApplied, cppFallback: p.cppFallback, title: p.titleAfterLoad, errors: p.errors.slice(0, 3) }));
  }
}

// --- CLI phases -------------------------------------------------------------
async function runCliPhase(name, modelArg, injectFiles, gcodeName, extraArgs = []) {
  const phase = { name, ok: false, model: modelArg, gcodeBytes: 0, gcodeFile: null, layers: 0, bloodSliceApplied: false, bloodExport: false, cppFallback: false, errors: [] };
  const mark = logs.length;
  const errMark = errors.length;
  await setInjectScript(injectFiles);
  const args = ["--debug", "5", "--slice", "0", "--arrange", "0", "--orient", "0", ...extraArgs, "--outputdir", MEMFS_OUT, modelArg];
  const qs = ["log=info", ...args.map((a) => "arg=" + encodeURIComponent(a))].join("&");
  const target = baseUrl + "?" + qs;
  log(`[${name}] navigate`, target.slice(0, 320));
  await navigate(target);
  const t0 = Date.now();
  let done = false;
  while ((Date.now() - t0) / 1000 < opts.secs) {
    await sleep(1500);
    const recent = logsSince(mark);
    if (recent.some((l) => /Blood G-code exported|Slicing result exported|Exporting G-code finished|run found error|found slicing or export error|C\+\+ export fallback|C\+\+ slicing fallback/.test(l))) { done = true; break; }
    const fatal = errorsSince(errMark).some((e) => /DataCloneError|SharedArrayBuffer|Aborted|RuntimeError|out of memory/i.test(e));
    if (fatal && Date.now() - t0 > 8000) break;
    const s = await probe();
    if (s.gui && s.gui.error) break;
  }
  await sleep(1500);
  const recent = logsSince(mark);
  phase.done = done;
  phase.bloodSliceApplied = recent.some((l) => /Blood slice applied/.test(l));
  phase.bloodExport = recent.some((l) => /Blood G-code exported/.test(l));
  phase.cppFallback = recent.some((l) => /C\+\+ slicing fallback|C\+\+ export fallback/.test(l));
  phase.errors.push(...errorsSince(errMark).slice(0, 5));
  const readExpr = `(function(){ try {
    var M = (typeof Module !== 'undefined') ? Module : null;
    if (!M || !M.FS) return JSON.stringify({ error: 'Module.FS missing' });
    var p = '${MEMFS_OUT}/plate_1.gcode';
    try {
      var b = M.FS.readFile(p);
      var s = ''; for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
      return JSON.stringify({ path: p, bytes: b.length, b64: btoa(s) });
    } catch (e) { return JSON.stringify({ path: p, error: String(e) }); }
  } catch (e) { return JSON.stringify({ error: String(e && e.stack || e) }); } })()`;
  const rr = await evaluate(readExpr);
  let g = null;
  try { g = JSON.parse(rr.value || "null"); } catch {}
  if (g && g.b64) {
    const buf = Buffer.from(g.b64, "base64");
    const file = path.join(outDir, gcodeName);
    fs.writeFileSync(file, buf);
    const text = buf.toString("utf8");
    phase.gcodeBytes = buf.length;
    phase.gcodeFile = file;
    phase.layers = (text.match(/^;LAYER_CHANGE/gm) || []).length;
    phase.gcodeHead = text.slice(0, 240);
    phase.hasHeader = /generated by OrcaSlicer/.test(text);
    phase.hasMoves = /^G1 /m.test(text);
    log(`[${name}] gcode`, buf.length, "bytes,", phase.layers, "layers ->", file);
  } else {
    phase.errors.push("gcode read failed: " + JSON.stringify(g || rr).slice(0, 300));
  }
  phase.ok = !!(phase.gcodeBytes > 50000 && phase.layers >= 50 && phase.hasHeader && phase.hasMoves && phase.bloodSliceApplied && phase.bloodExport && !phase.cppFallback);
  return phase;
}

if (opts.phases.includes("cli3mf")) {
  const p = await runCliPhase("cli3mf", model3mfArg, inject3mf, "cube20__standard.gcode");
  result.phases.cli3mf = p;
  if (!p.ok) result.failures.push("cli3mf: " + JSON.stringify({ done: p.done, gcodeBytes: p.gcodeBytes, layers: p.layers, bloodSliceApplied: p.bloodSliceApplied, bloodExport: p.bloodExport, cppFallback: p.cppFallback, errors: p.errors.slice(0, 3) }));
}

if (opts.phases.includes("clistl")) {
  if (!stlBytes) {
    result.phases.clistl = { name: "clistl", ok: false, skipped: true, reason: "STL not found at " + opts.stl };
  } else {
    const R = "/orca/resources/profiles/Creality";
    const stlArgs = [
      "--load-settings", `${R}/machine/Creality Ender-3 V3 SE 0.4 nozzle.json;${R}/process/0.20mm Standard @Creality Ender3V3SE 0.4.json`,
      "--load-filaments", `${R}/filament/CR-PLA @Ender-3 V3 SE-all.json`,
      "--wall-generator", "classic", "--wall-loops", "2",
      "--sparse-infill-density", "15%", "--sparse-infill-pattern", "grid",
      "--enable-support=0", "--gcode-comments=1",
    ];
    const p = await runCliPhase("clistl", MEMFS_STL, { [MEMFS_STL]: stlBytes }, "cube20.stl.gcode", stlArgs);
    result.phases.clistl = p;
    if (!p.ok) result.failures.push("clistl: " + JSON.stringify({ done: p.done, gcodeBytes: p.gcodeBytes, layers: p.layers, bloodSliceApplied: p.bloodSliceApplied, bloodExport: p.bloodExport, cppFallback: p.cppFallback, errors: p.errors.slice(0, 3) }));
  }
}

// --- finish -----------------------------------------------------------------
const executed = Object.values(result.phases).filter((p) => !p.skipped);
result.pass = executed.length > 0 && executed.every((p) => p.ok) && result.failures.length === 0;
result.durationMs = Date.now() - Date.parse(result.startedAt);
result.finishedAt = new Date().toISOString();
writeLogFile();
try { fs.writeFileSync(path.join(outDir, "result.json"), JSON.stringify(result, null, 2) + "\n"); } catch {}
log("RESULT", result.pass ? "PASS" : "FAIL", "in", (result.durationMs / 1000).toFixed(1) + "s");
if (result.failures.length) for (const f of result.failures) log("FAILURE", f.slice(0, 500));

try { ws.close(); } catch {}
try { chrome.kill("SIGKILL"); } catch {}
if (!opts.keepProfile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
process.stdout.write(JSON.stringify(result, null, 2) + "\n");
process.exit(result.pass ? 0 : 1);
