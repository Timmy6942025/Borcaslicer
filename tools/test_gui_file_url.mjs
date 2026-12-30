#!/usr/bin/env node
// Full GUI verification of the single-file Borcaslicer bundle opened directly from file://
// (no launcher, no COOP/COEP, no SharedArrayBuffer) in headless Chrome.
//
//   node tools/test_gui_file_url.mjs [--file <path>] [--out DIR] [--secs N] [--only a,b] [--verbose]
//
// Each scenario is a fresh navigation of the same file:// URL (fresh Chrome profile):
//   boot-settings    boot, isolation flags, Blood selftest rc=1, Prepare/Strength/Support/Others
//                    settings tabs + Filament dropdown screenshots
//   gui-slice-export cube20__standard.3mf: Slice plate -> Blood slice + Blood G-code (no C++
//                    fallback), Preview tab + layer slider, Export G-code file -> download
//                    (246,317 B, sha256 37f7be4c… = Blood preview path, clean stream; 0.0.22 was 246,406 B d9da6112…)
//   gui-arachne      Quality -> Wall generator -> Arachne, slice + export (245,848 B,
//                    sha256 625af433… = mt build output)
//   gui-support-preview  overhang_step.stl: Support tab -> Enable support -> Support Painting
//                    gizmo (support preview rendered)
//   gui-snug         overhang_step.stl: default Creality profile (grid support style + crosshatch
//                    sparse infill) -> Enable support -> slice + export; asserts crosshatch infill
//                    (config comment + bounded sparse infill) and support volume
//   gui-crosshatch   cube20__standard.3mf: default profile crosshatch sparse infill -> slice +
//                    export; asserts sparse_infill_pattern=crosshatch, sparse infill present and
//                    bounded inside the 20x20 cube (BORC-86 unclipped-pattern regression)
//   gui-tree         overhang_step.stl: Enable support -> Type Tree (auto) -> slice + export
//   gui-dragdrop     drop cube20.stl onto the Prepare view (page drop handler -> wx drop target)
//   gui-project      Save Project as (Cmd+Shift+S) -> New Project (Cmd+N, Discard) -> Open
//                    Project (Cmd+O, file picker) -> slice the reopened project
//   gui-multi-undo   select cube -> Clone (Cmd+K) -> OK -> Undo (Cmd+Z) -> Redo (Cmd+Y) ->
//                    slice 2 instances (STATS objects=2, no fallback)
//   gui-import       File > Import (Cmd+I) -> file picker -> cube20.stl loaded
//   fresh-boot       no OrcaSlicer.conf injected: the ST build seeds the default conf (Creality
//                    Ender-3 V3 SE) -> main window opens directly (heap 144.2 MiB, no Setup Wizard
//                    modal); homepage webview renders with the bridge (window.wx, BBL-Slicer UA,
//                    ORCA_UI_STRINGS, HandleStudio); Prepare tab + File menu respond
//   wizard           fresh boot -> Prepare -> printer settings gear -> Setup Wizard Printer
//                    Selection page loads (72 vendors / 476 printers from the bundled presets,
//                    default Creality Ender-3 V3 SE selected, covers loaded, localized strings),
//                    select a printer (Generic Belt Printer) -> Confirm -> wizard closes and the
//                    main window switches to the selected printer
//   gui-step-import  File > Import (Cmd+I) -> named_single_body.step -> STEP import parameters
//                    dialog OK -> slice (STATS objects=1 total_volume=230.939, 50 layers,
//                    G-code 106,765 B; BORC-86 crosshatch fix: was 240.731 / 107,382 B)
//   gui-svg-import   File > Import (Cmd+I) -> star20.svg -> loaded as a solid (Orca Format/svg.cpp,
//                    not the engine stub) -> slice (STATS objects=2 total_volume=3483.28,
//                    G-code 373,159 B)
//   gui-svg-polygon  same star as an SVG <polygon> element -> identical solid (STATS objects=2
//                    total_volume=3483.81, G-code 373,159 B)
//   gui-svg-emboss   drop star20.svg onto the cube -> "Add Emboss text Volume" + "Enter SVG gizmo"
//   gui-emboss       select cube -> context menu Center -> Emboss (T) -> text volume created
//                    (default NORMAL style resolves to bundled Noto Sans: 1444 verts / 2860 tris,
//                    font list enumerated from document.fonts, no invalid-font asserts) -> Apply ->
//                    Esc -> slice (STATS objects=1 total_volume=2942.55, 120 layers, G-code 747,131 B)
//   gui-emboss-font  Emboss -> Font dropdown lists the 4 bundled families (HarmonyOS Sans SC,
//                    NanumGothic, Noto Sans, Sarabun) -> pick HarmonyOS Sans SC -> mesh regenerates
//                    (1644 verts / 3260 tris) -> Done -> slice (G-code 743,312 B)
//   gui-brim-ears    select cube -> Brim Ears gizmo -> painted brim type -> Auto-generate -> Done
//                    -> slice (G-code 259,563 B)
//   gui-spiral-vase  Others tab -> Spiral vase checkbox -> auto-change wall loops -> slice
//                    (GCODE_CHECK spiral_vase=true, G-code 91,104 B)
//   gui-preset-edit  Quality tab -> Layer height 0.3 -> slice (67 layers, layer_height=0.3,
//                    G-code 181,956 B)
//   gui-project-settings  Layer height 0.3 -> Save Project as -> New Project (Discard) -> Open
//                    Project -> 0.3 restored -> slice (67 layers, G-code 181,956 B)
//   gui-calibration-temp  Calibration > Temperature -> OK -> Discard -> temperature_tower.drc
//                    project loaded
//   gui-calibration-maxflow  Calibration > Max flowrate -> OK -> Discard -> SpeedTestStructure.drc
//   gui-calibration-pa  Calibration > Pressure advance (PA Tower) -> OK -> Discard -> tower_with_seam.drc
//   gui-calibration-flow  Calibration > Flow ratio (YOLO Recommended) -> OK -> Discard ->
//                    Orca-LinearFlow.3mf
//   gui-calibration-retraction  Calibration > Retraction -> OK -> Discard -> retraction_tower.drc
//   gui-calibration-cornering  Calibration > Cornering (Ringing Tower) -> OK -> Discard ->
//                    ringing_tower.drc
//   gui-calibration-input-shaping-freq  Calibration > Input Shaping > Frequency -> OK -> Discard ->
//                    ringing_tower.drc
//   gui-calibration-input-shaping-damp  Calibration > Input Shaping > Damping/zeta -> OK -> Discard ->
//                    ringing_tower.drc
//   gui-calibration-vfa  Calibration > VFA -> OK -> speed warning OK -> Discard -> vfa.drc
//   gui-view         orbit drag, wheel zoom, right-drag pan, view menu (545,680), Perspective
//                    toggle, Section view toggle
//   gui-multi-plate  add plate -> drag cube to plate 2 -> drop cube20.stl on plate 1 ->
//                    Slice all (both plates sliced: 257,900 B and 246,820 B; plate 2 G-code is
//                    plate-local: first perimeter point within the 220 mm bed)
//   gui-language-switch  Preferences -> Language -> Deutsch -> OK -> confirm OK -> recreate_GUI
//                    completes (no crash), UI labels switch to German (canvas fillText log),
//                    conf language de_DE; switch back to English; reopen cube20__standard.3mf
//                    (recreate_GUI starts a fresh project) -> slice + export G-code
//                    (246,317 B, sha256 37f7be4c… = Blood preview path, clean stream)
//   gui-ironing      cube20__ironing.3mf (parity/fixtures): slice + export -> ;TYPE:Ironing,
//                    ;WIDTH:0.40161, ;HEIGHT:0.0075, ; ironing
//   gui-fuzzy        cube20__fuzzy.3mf (parity/fixtures): slice + export -> outer wall coords
//                    reach outside the 20x20 cube (19.91..40.09), no ironing
//   gui-variable-layer-height  VLH gizmo drag paints an adaptive region -> layer count changes
//                    (101 layers, was 100), exported G-code differs from standard
//   gui-seam-paint   seam painting gizmo drag paints a stripe -> outer wall seam moves on the
//                    painted layers, exported G-code differs from standard
//   gui-tooltip-hover  Prepare view: hover toolbar buttons (Auto orient 535,88; Add plate 500,88;
//                    Arrange 568,88; Add instance 602,88; Emboss 1100,88), wait 900 ms -> the 3D
//                    viewport must NOT go black (pixel brightness vs baseline) and the tooltip
//                    must be visible; move away -> viewport recovers and tooltip disappears.
//                    (BORC-88: the current build fails this - tooltip overlay frame renders black.)
//   gui-stress       short loop (open 3MF -> slice -> preview -> export -> clone/undo/redo x2 ->
//                    language switch de/en -> hover) x2; fails on any wasm trap / renderer crash /
//                    browser console error; reports wasm heap, JS heap, Blood memory and Chrome
//                    RSS growth per iteration
//   gui-persistence  state survives reloads via IndexedDB (borca-state-v1): load 1 fresh default
//                    conf -> region wizard (Europe) -> open cube20__standard.3mf (recent file +
//                    Uploads copy); load 2 restored (region, recent file + homepage thumbnail) ->
//                    printer wizard (Generic Belt Printer -> MyBeltPrinter 0.4 nozzle) -> filament
//                    Generic PETG -> layer height 0.3 -> Save Process as "BORC82 Test Preset" ->
//                    language Deutsch; load 3 restored (conf, user preset json+info, Uploads,
//                    German UI, recent on homepage); load 4 stable; clear() -> load 5 first-run
//                    default conf, empty user/ and Uploads/
//
// Chromebook profile flows (run by --chromebook at 20x CPU throttle, or with --only <flow>):
//   boot             fresh boot (no injected conf) -> ready; records time-to-interactive
//                    (__BORCA_GUI__.readyAt) and per-phase loader timings (decoderReady, jsReady,
//                    wasmReady, dataReady, lazyReady, lazyIdbReady, persistReady,
//                    runtimeInitialized) + long tasks during boot
//   open3mf          boot -> Prepare -> drop cube20__standard.3mf -> loaded (open phase)
//   slice            cube20__standard.3mf -> Slice plate -> Blood slice + Blood G-code (slice phase)
//   preview          cube20__standard.3mf -> slice -> Preview tab + layer slider (preview phase)
//   export           cube20__standard.3mf -> slice -> Export G-code file -> download (export phase)
// Every scenario/flow also records main-thread long tasks (PerformanceObserver('longtask')
// injected via Page.addScriptToEvaluateOnNewDocument) and reports the longest task, total
// long-task time and total blocking time (sum of duration-50 ms) in result.json.
//
// Options:
//   --file <path>   HTML file to open via file:// (default <repo>/index.html)
//   --out DIR       output dir for screenshots, exported G-code, result.json, per-scenario logs
//                   (default ~/.capy/work/borc48/gui-verify)
//   --secs N        boot wait budget in seconds (default 120)
//   --scenario-timeout N  per-scenario watchdog in seconds (default 300; kills Chrome and marks
//                   the scenario failed with failedWait=watchdog, so a page trap cannot hang the suite)
//   --only <list>   comma-separated scenario/flow names to run (default all scenarios)
//   --cpu-throttle N  Emulation.setCPUThrottlingRate applied to every scenario/flow (default 1;
//                   the Chromebook bar is 20)
//   --chromebook    run the key flows (boot at 1x and 20x; open3mf, slice, preview, export at 20x
//                   unless --cpu-throttle overrides) and print a long-task + boot-timing table
//   --verbose       stream every page console line to stderr
//   --chrome <path> Chrome binary (default $CHROME_BIN or macOS Google Chrome)
//   --help
//
// Exit code 0 = all selected scenarios passed, 1 = failure, 2 = usage error.
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOME = os.homedir();
const ORACLE_MODELS = path.join(HOME, ".capy/work/orcaslicer-oracle/models");
const PRELOADED_3MF = "/orca/resources/handy_models/cube20__standard.3mf";
const DEFAULT_CONF = {
  app: { log_severity_level: "info" },
  models: [{ vendor: "Creality", model: "Creality Ender-3 V3 SE", nozzle_diameter: "0.4" }],
};
const BBL_CONF = {
  app: { log_severity_level: "info" },
  models: [{ vendor: "BBL", model: "Bambu Lab A1", nozzle_diameter: "0.4" }],
};
const EXPECT = {
  standardSha: "37f7be4c5b755ae2e4d8aefabeeb56560be4e6aadd30223a7b754c1f6bcc3860",
  standardBytes: 246317,
  arachneSha: "625af4338015807e1422a97f972d254fdf0b413c96a99b26aef96396c6d9afab",
  arachneBytes: 245848,
};

// 20 mm five-point star used by the SVG import / SVG emboss scenarios.
const SVG_FIXTURE = path.join(os.tmpdir(), "borc49-star20.svg");
if (!fs.existsSync(SVG_FIXTURE)) {
  fs.writeFileSync(SVG_FIXTURE, `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="20mm" height="20mm" viewBox="0 0 20 20">
  <path d="M 10 1 L 12.5 7.5 L 19 8 L 14 12.5 L 15.5 19 L 10 15.5 L 4.5 19 L 6 12.5 L 1 8 L 7.5 7.5 Z" fill="#000000" stroke="none"/>
</svg>
`);
}

// Same 20 mm five-point star expressed as an SVG <polygon> (BORC-60: polygon import).
const SVG_POLYGON_FIXTURE = path.join(os.tmpdir(), "borc60-star20-polygon.svg");
fs.writeFileSync(SVG_POLYGON_FIXTURE, `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="20mm" height="20mm" viewBox="0 0 20 20">
  <polygon points="10,1 12.5,7.5 19,8 14,12.5 15.5,19 10,15.5 4.5,19 6,12.5 1,8 7.5,7.5" fill="#000000" stroke="none"/>
</svg>
`);

const opts = {
  file: path.join(root, "index.html"),
  out: path.join(HOME, ".capy/work/borc48/gui-verify"),
  secs: 120,
  only: null,
  verbose: false,
  scenarioTimeout: 300,
  cpuThrottle: 1,
  throttleExplicit: false,
  secsExplicit: false,
  scenarioTimeoutExplicit: false,
  chromebook: false,
  chrome: process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const val = () => { if (i + 1 >= argv.length) { console.error("missing value for " + a); process.exit(2); } return argv[++i]; };
  if (a === "--help" || a === "-h") { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).map((l) => l.replace(/^\/\/ ?/, "")).join("\n")); process.exit(0); }
  else if (a === "--file") opts.file = path.resolve(val());
  else if (a === "--out") opts.out = path.resolve(val());
  else if (a === "--secs") { opts.secs = Number(val()); opts.secsExplicit = true; }
  else if (a === "--scenario-timeout") { opts.scenarioTimeout = Number(val()); opts.scenarioTimeoutExplicit = true; }
  else if (a === "--only") opts.only = val().split(",").map((s) => s.trim()).filter(Boolean);
  else if (a === "--cpu-throttle") { opts.cpuThrottle = Math.max(1, Number(val()) || 1); opts.throttleExplicit = true; }
  else if (a.startsWith("--cpu-throttle=")) { opts.cpuThrottle = Math.max(1, Number(a.slice("--cpu-throttle=".length)) || 1); opts.throttleExplicit = true; }
  else if (a === "--chromebook") opts.chromebook = true;
  else if (a === "--verbose") opts.verbose = true;
  else if (a === "--chrome") opts.chrome = val();
  else { console.error("unknown option " + a); process.exit(2); }
}
if (!fs.existsSync(opts.file)) { console.error("missing file " + opts.file); process.exit(2); }
fs.mkdirSync(opts.out, { recursive: true });
const baseUrl = pathToFileURL(opts.file).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

// ---------------------------------------------------------------------------
// Pixel analysis (screenshots are 8-bit RGB/RGBA non-interlaced PNGs from CDP)
// ---------------------------------------------------------------------------
function decodePng(buf) {
  if (buf[0] !== 0x89 || buf[1] !== 0x50) throw new Error("not a PNG");
  let pos = 8, w = 0, h = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; interlace = data[12]; }
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) throw new Error("unsupported PNG " + bitDepth + "/" + colorType + "/" + interlace);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (ft === 1) v = (v + a) & 255;
      else if (ft === 2) v = (v + b) & 255;
      else if (ft === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (ft === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255; }
      cur[x] = v;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      out[o] = cur[x * bpp]; out[o + 1] = cur[x * bpp + 1]; out[o + 2] = cur[x * bpp + 2]; out[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255;
    }
    prev = cur;
  }
  return { width: w, height: h, data: out };
}
function regionStats(img, x0, y0, x1, y1) {
  let sum = 0, n = 0, dark = 0, bright = 0;
  const xa = Math.max(0, x0), ya = Math.max(0, y0), xb = Math.min(img.width, x1), yb = Math.min(img.height, y1);
  for (let y = ya; y < yb; y++) {
    for (let x = xa; x < xb; x++) {
      const o = (y * img.width + x) * 4;
      const l = 0.2126 * img.data[o] + 0.7152 * img.data[o + 1] + 0.0722 * img.data[o + 2];
      sum += l; n++;
      if (l < 32) dark++;
      if (l > 180) bright++;
    }
  }
  if (!n) return { mean: 0, darkFrac: 0, brightFrac: 0, n: 0 };
  return { mean: +(sum / n).toFixed(2), darkFrac: +(dark / n).toFixed(4), brightFrac: +(bright / n).toFixed(4), n };
}
const VIEWPORT = [420, 160, 1260, 700];
const shotStats = (file) => {
  const img = decodePng(fs.readFileSync(file));
  return { width: img.width, height: img.height, viewport: regionStats(img, ...VIEWPORT) };
};
const tooltipBand = (x, y) => [Math.max(0, x - 80), y + 20, Math.min(1280, x + 420), y + 80];
// A wxTipWindow tooltip is a dark box with bright text: count dark pixels (l<100) in the band
// below the hovered button and bright pixels (l>170) inside their bounding box. This works both
// when the viewport stays light (tooltip box on light background) and when it goes black.
function tooltipDetect(img, x, y) {
  const [x0, y0, x1, y1] = tooltipBand(x, y);
  let dark = 0, minx = Infinity, maxx = -1, miny = Infinity, maxy = -1;
  for (let yy = Math.max(0, y0); yy < Math.min(img.height, y1); yy++) {
    for (let xx = Math.max(0, x0); xx < Math.min(img.width, x1); xx++) {
      const o = (yy * img.width + xx) * 4;
      const l = 0.2126 * img.data[o] + 0.7152 * img.data[o + 1] + 0.0722 * img.data[o + 2];
      if (l < 100) { dark++; if (xx < minx) minx = xx; if (xx > maxx) maxx = xx; if (yy < miny) miny = yy; if (yy > maxy) maxy = yy; }
    }
  }
  let bright = 0;
  if (dark) {
    for (let yy = miny; yy <= maxy; yy++) {
      for (let xx = minx; xx <= maxx; xx++) {
        const o = (yy * img.width + xx) * 4;
        const l = 0.2126 * img.data[o] + 0.7152 * img.data[o + 1] + 0.0722 * img.data[o + 2];
        if (l > 170) bright++;
      }
    }
  }
  const w = dark ? maxx - minx + 1 : 0, h = dark ? maxy - miny + 1 : 0;
  return { dark, bright, w, h, visible: dark >= 400 && w >= 40 && h >= 12 && bright >= 20 };
}

// ---------------------------------------------------------------------------
// Long-task / perf instrumentation injected before any page script runs
// ---------------------------------------------------------------------------
const PERF_INSTRUMENT = `(function(){
  var P = window.__PERF__ = { longtasks: [], marks: [], logs: [], t0: performance.now() };
  try {
    new PerformanceObserver(function(list){
      var es = list.getEntries();
      for (var i = 0; i < es.length; i++) P.longtasks.push({ start: Math.round(es[i].startTime), dur: Math.round(es[i].duration), name: es[i].name });
    }).observe({ entryTypes: ['longtask'] });
  } catch (e) { P.err = String(e); }
  window.__PERF_MARK__ = function(name){ P.marks.push({ name: name, t: Math.round(performance.now()) }); };
  try {
    var wrap = function(orig, kind){
      return function(){
        try {
          if (P.logs.length < 4000) {
            var s = Array.prototype.map.call(arguments, function(a){ return typeof a === 'string' ? a : (a && a.message) || String(a); }).join(' ');
            P.logs.push({ t: Math.round(performance.now()), kind: kind, text: s.slice(0, 240) });
          }
        } catch (e) {}
        return orig.apply(console, arguments);
      };
    };
    console.log = wrap(console.log, 'log'); console.warn = wrap(console.warn, 'warn'); console.error = wrap(console.error, 'err');
  } catch (e) {}
})();`;
function summarizePerf(perf) {
  const lt = (perf && perf.longtasks) || [];
  const marks = ((perf && perf.marks) || []).slice().sort((a, b) => a.t - b.t);
  const stat = (list) => ({
    count: list.length,
    longestMs: list.reduce((m, e) => Math.max(m, e.dur), 0),
    totalMs: list.reduce((s, e) => s + e.dur, 0),
    blockedMs: list.reduce((s, e) => s + Math.max(0, e.dur - 50), 0),
    over2s: list.filter((e) => e.dur > 2000).length,
  });
  const phases = {};
  if (marks.length) {
    const first = marks[0].t;
    phases.boot = stat(lt.filter((e) => e.start < first));
    for (let i = 0; i + 1 < marks.length; i++) {
      const a = marks[i], b = marks[i + 1];
      phases[a.name.replace(/-start$/, "")] = stat(lt.filter((e) => e.start >= a.t && e.start < b.t));
    }
  }
  const logs = (perf && perf.logs) || [];
  const top = lt.slice().sort((a, b) => b.dur - a.dur).slice(0, 8).map((e) => {
    const during = [];
    for (const l of logs) {
      if (l.t < e.start - 20 || l.t > e.start + e.dur + 20) continue;
      const txt = l.text.replace(/\s+/g, " ").trim().slice(0, 90);
      if (txt && !during.includes(txt)) during.push(txt);
      if (during.length >= 3) break;
    }
    const note = during.some((t) => /render_thumbnail|glReadPixels|ReadPixels|glCopyTexSubImage2D/i.test(t)) ? "render_thumbnail/glReadPixels readback" : "";
    return { start: e.start, dur: e.dur, during, note };
  });
  return { overall: stat(lt), phases, marks, top, longtasks: lt.slice(0, 200) };
}
const FATAL_RE = /RuntimeError|unreachable|wasm trap|memory access out of bounds|Aborted\(|Cannot enlarge memory|out of memory|\bOOM\b|WebGL context lost|renderer crash|Maximum call stack|Assertion failed/i;
function chromeRss(profile) {
  try {
    const out = execSync("ps -axo rss=,command=", { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    let rss = 0, procs = 0;
    for (const line of out.split("\n")) {
      if (!line.includes(profile)) continue;
      const m = line.trim().match(/^(\d+)\s/);
      if (m) { rss += Number(m[1]) * 1024; procs++; }
    }
    return { rssBytes: rss, procs };
  } catch { return { rssBytes: 0, procs: 0 }; }
}

const MODS = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
const PROBE = `JSON.stringify((function(){
  var M = (typeof Module !== 'undefined') ? Module : null;
  var cs = document.querySelectorAll('canvas'); var vis = 0;
  for (var i = 0; i < cs.length; i++) { var c = cs[i]; if (c.style.display !== 'none' && c.width > 0) vis++; }
  var heap = 0; try { heap = (typeof HEAPU8 !== 'undefined') ? HEAPU8.length : (M && M.HEAPU8 ? M.HEAPU8.length : 0); } catch (e) {}
  var blood = null;
  try { if (M && M.__orcaBlood && M.__orcaBlood.state) { var st = M.__orcaBlood.state; blood = { realm: st.realm, loaded: !!st.instance, bytes: st.bytes, error: st.error || null }; if (st.exports && st.exports.memory) blood.memoryBytes = st.exports.memory.buffer.byteLength; } } catch (e) { blood = { err: String(e) }; }
  return { t: Math.round(performance.now()), title: document.title, canvases: cs.length, visible: vis,
    coi: (typeof crossOriginIsolated !== 'undefined') ? crossOriginIsolated : null,
    sab: (typeof SharedArrayBuffer !== 'undefined') ? 'defined' : 'undefined',
    wxRunning: !!(M && typeof M.wxRunning === 'function' && M.wxRunning()),
    gui: window.__BORCA_GUI__ ? { ready: window.__BORCA_GUI__.ready, error: window.__BORCA_GUI__.error, readyAt: window.__BORCA_GUI__.readyAt, timings: window.__BORCA_GUI__.timings, persist: window.__BORCA_GUI__.persist || null } : null,
    persist: window.__BORCA_PERSIST__ ? window.__BORCA_PERSIST__.stats : null,
    heap: heap, blood: blood, inputs: document.querySelectorAll('input[type=file]').length };
})())`;

function buildInjectScript(files) {
  const b64 = {};
  for (const [p, buf] of Object.entries(files)) b64[p] = buf.toString("base64");
  return `(function(){
    var FILES = ${JSON.stringify(b64)}; var _M;
    function writeAll(FS) {
      for (var p in FILES) {
        var dir = p.slice(0, p.lastIndexOf('/')); if (dir) FS.mkdirTree(dir);
        var bin = atob(FILES[p]); var u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        FS.writeFile(p, u8);
      }
      console.log('[test_gui_file_url] injected ' + Object.keys(FILES).join(', '));
    }
    Object.defineProperty(window, 'Module', { configurable: true, get: function(){ return _M; }, set: function(v){
      _M = v;
      if (v && Array.isArray(v.preRun)) v.preRun.push(function(){ try { writeAll(FS); } catch(e) { console.error('[test_gui_file_url] inject failed: ' + e); } });
    }});
    // record the text the wx wasm port draws (2D canvas fillText) so scenarios can check localized labels
    try {
      var _ft = CanvasRenderingContext2D.prototype.fillText;
      window.__WX_TEXT__ = [];
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y) {
        if (window.__WX_TEXT__.length < 100000) window.__WX_TEXT__.push(String(text));
        return _ft.apply(this, arguments);
      };
    } catch (e) {}
  })();`;
}

// ---------------------------------------------------------------------------
// One scenario = one fresh Chrome + one navigation + scripted actions
// ---------------------------------------------------------------------------
let activeCleanup = null;
async function runScenarioWithWatchdog(sc, outDir, runOpts = {}) {
  let timer = null;
  const timeoutSecs = runOpts.timeoutSecs || opts.scenarioTimeout;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ name: sc.name, ok: false, checks: {}, errors: ["scenario watchdog: no completion after " + timeoutSecs + " s"], failedWait: "watchdog" }), timeoutSecs * 1000);
  });
  try {
    return await Promise.race([runScenario(sc, outDir, runOpts), timeout]);
  } finally {
    clearTimeout(timer);
    if (activeCleanup) { try { activeCleanup(); } catch {} activeCleanup = null; }
  }
}
async function runScenario(sc, outDir, runOpts = {}) {
  const throttle = runOpts.throttle || opts.cpuThrottle || 1;
  const bootSecs = runOpts.secs || opts.secs;
  const scOut = path.join(outDir, runOpts.outSubdir || sc.name);
  fs.rmSync(scOut, { recursive: true, force: true });
  fs.mkdirSync(scOut, { recursive: true });
  const dlDir = path.join(scOut, "downloads");
  fs.mkdirSync(dlDir, { recursive: true });
  const logLines = [];
  const consoleAll = [];
  const log = (...args) => {
    const line = "[" + new Date().toISOString().slice(11, 23) + "] " + args.join(" ");
    logLines.push(line);
    if (opts.verbose) process.stderr.write("  " + line + "\n");
  };
  const port = 9700 + Math.floor(Math.random() * 200);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "orca-gui-verify-"));
  const chrome = spawn(opts.chrome, [
    "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--window-size=1280,800",
    "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist",
    "--autoplay-policy=no-user-gesture-required", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let chromeErr = "";
  chrome.stderr.on("data", (d) => { chromeErr += d.toString(); });
  const cleanup = () => {
    try { chrome.kill("SIGKILL"); } catch {}
    // Chrome helper processes (renderer/GPU/utility) survive a kill of the browser process and
    // can hold the stderr pipe open; kill every process started with this profile dir.
    try {
      const out = execSync("ps -axo pid=,command=", { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
      for (const line of out.split("\n")) {
        if (!line.includes(profile)) continue;
        const m = line.trim().match(/^(\d+)\s/);
        if (m) { try { process.kill(Number(m[1]), "SIGKILL"); } catch {} }
      }
    } catch {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  };
  activeCleanup = cleanup;
  let ws;
  try {
    let wsUrl = null;
    for (let i = 0; i < 100 && !wsUrl; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/json/list`); const list = await r.json(); const page = list.find((t) => t.type === "page"); if (page) wsUrl = page.webSocketDebuggerUrl; } catch {}
      if (!wsUrl) await sleep(250);
    }
    if (!wsUrl) throw new Error("Chrome DevTools endpoint not ready\n" + chromeErr.slice(-1000));
    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  } catch (e) { cleanup(); return { name: sc.name, ok: false, error: String(e), checks: {}, errors: [String(e)] }; }

  let id = 0, fileChooser = null, crashed = false;
  const pending = new Map(), logs = [], errors = [];
  const strictConsole = !!sc.strictConsole;
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Page.javascriptDialogOpening") { send("Page.handleJavaScriptDialog", { accept: true }); return; }
    if (m.method === "Page.fileChooserOpened") { fileChooser = { backendNodeId: m.params.backendNodeId, mode: m.params.mode }; log("file chooser opened", JSON.stringify(fileChooser)); return; }
    if (m.method === "Inspector.targetCrashed") { crashed = true; errors.push("renderer crashed (Inspector.targetCrashed)"); consoleAll.push("CRASH renderer"); log("CRASH renderer"); return; }
    if (m.method === "Runtime.consoleAPICalled") {
      const text = m.params.args.map((a) => a.value ?? a.description ?? "").join(" ");
      const line = `[${m.params.type}] ${text}`;
      logs.push(line); consoleAll.push(line);
      if (strictConsole && m.params.type === "error" && FATAL_RE.test(text)) { errors.push("console error: " + text.slice(0, 400)); log("FATAL console", text.slice(0, 300)); }
      if (opts.verbose) log("console", line.slice(0, 300));
    } else if (m.method === "Runtime.exceptionThrown") {
      const text = m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text;
      errors.push(text); consoleAll.push("EXCEPTION " + text); log("EXCEPTION", text.slice(0, 500));
    } else if (m.method === "Log.entryAdded") {
      const e = m.params.entry;
      if (e.level === "error") { const text = `[log] ${e.text} ${e.url || ""}`; errors.push(text); consoleAll.push("ERROR " + text); log("ERROR", text.slice(0, 500)); }
      else { const line = `[log:${e.level}] ${e.text}`; logs.push(line); consoleAll.push(line); }
    }
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const sendTimeout = (method, params = {}, ms = 20000) => Promise.race([send(method, params), sleep(ms).then(() => ({ timeout: true }))]);
  const evaluate = async (expression, timeoutMs = 30000) => {
    const r = await Promise.race([send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }), sleep(timeoutMs).then(() => ({ timeout: true }))]);
    if (r.timeout) return { error: "evaluate timeout" };
    if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text };
    return { value: r.result?.result?.value };
  };
  const probe = async () => { const r = await evaluate(PROBE); try { return JSON.parse(r.value); } catch { return { probeError: r.error || "bad probe" }; } };
  const screenshot = async (name) => {
    const s = await send("Page.captureScreenshot", { format: "png" });
    if (!s.result?.data) return null;
    const buf = Buffer.from(s.result.data, "base64");
    fs.writeFileSync(path.join(scOut, name), buf);
    return { file: name, bytes: buf.length, png: buf[0] === 0x89 && buf[1] === 0x50, sha256: sha256(buf).slice(0, 16) };
  };
  const click = async (x, y, button = "left") => {
    const buttons = button === "left" ? 1 : button === "right" ? 2 : 4;
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
    await sleep(50);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, buttons, clickCount: 1 });
    await sleep(60);
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, buttons: 0, clickCount: 1 });
  };
  const key = async (a) => {
    const mods = (a.mods || []).reduce((m, k) => m | (MODS[k] || 0), 0);
    const k = a.key;
    const code = a.code || (k.length === 1 ? "Key" + k.toUpperCase() : k);
    const keyCode = a.keyCode || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : ({ Enter: 13, Escape: 27, Tab: 9 }[k] || 0));
    const base = { key: k, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers: mods };
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  };
  const readMemfs = async (p) => {
    const r = await evaluate(`(function(){ try { var M=Module; var b=M.FS.readFile(${JSON.stringify(p)}); var s=''; for (var i=0;i<b.length;i+=8192) s+=String.fromCharCode.apply(null,b.subarray(i,i+8192)); return JSON.stringify({bytes:b.length,b64:btoa(s)}); } catch(e){ return JSON.stringify({error:String(e)}); } })()`, 120000);
    try { const j = JSON.parse(r.value); return j.b64 ? { bytes: j.bytes, buf: Buffer.from(j.b64, "base64") } : { error: j.error || r.error }; } catch { return { error: r.error || "bad read" }; }
  };

  await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");
  try { await send("DOM.enable"); } catch {}
  try { await send("Inspector.enable"); } catch {}
  try { await send("Page.setInterceptFileChooserDialog", { enabled: true }); } catch {}
  try { await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: dlDir }); } catch {}
  try { await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dlDir }); } catch {}
  if (throttle > 1) { try { await send("Emulation.setCPUThrottlingRate", { rate: throttle }); log("cpu throttle", throttle + "x"); } catch (e) { log("cpu throttle failed", String(e)); } }

  const injectFiles = { "/home/web_user/.b3d-console-log": Buffer.from("info") };
  if (sc.conf !== false) injectFiles["/home/web_user/.OrcaSlicer/OrcaSlicer.conf"] = Buffer.from(JSON.stringify(sc.conf || DEFAULT_CONF, null, 2));
  for (const [memfs, local] of Object.entries(sc.inject || {})) injectFiles[memfs] = fs.readFileSync(local);
  await send("Page.addScriptToEvaluateOnNewDocument", { source: PERF_INSTRUMENT });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: buildInjectScript(injectFiles) });

  const qs = [];
  if (sc.logQuery) qs.push("log=info");
  for (const a of sc.args || []) qs.push("arg=" + encodeURIComponent(a));
  const target = baseUrl + (qs.length ? "?" + qs.join("&") : "");
  log("navigate", target.slice(0, 220));
  const navT0 = Date.now();
  await send("Page.navigate", { url: target });

  const ctx = { logs, errors, probe, evaluate, readMemfs, scOut, dlDir, shots: [], evals: {}, memfs: {}, throttle, profile, crashed: () => crashed };
  let boot = null;
  if (!sc.cli) {
    const t0 = Date.now();
    const pollMs = sc.bootPollMs || 1000;
    while ((Date.now() - t0) / 1000 < bootSecs) {
      await sleep(pollMs);
      const s = await probe();
      if (s.probeError) continue;
      boot = s;
      if (s.gui && s.gui.error) break;
      if (s.wxRunning && s.visible > 0 && s.title && s.title !== "Borcaslicer") break;
    }
  } else { await sleep(1500); boot = await probe(); }
  ctx.boot = boot;
  ctx.bootTiming = {
    wallMs: Date.now() - navT0,
    readyAt: boot && boot.gui ? boot.gui.readyAt ?? null : null,
    timings: boot && boot.gui ? boot.gui.timings || {} : {},
  };
  log("boot", JSON.stringify({ wallMs: ctx.bootTiming.wallMs, readyAt: ctx.bootTiming.readyAt, throttle }));
  let failed = false;
  for (const act of sc.actions || []) {
    try {
      if (act.sleep) await sleep(act.sleep);
      if (act.click) await click(act.click[0], act.click[1]);
      if (act.clickEval) {
        const r = await evaluate(act.clickEval, 15000);
        let p = null; try { p = JSON.parse(r.value); } catch {}
        if (p && typeof p.x === "number" && typeof p.y === "number") { await click(p.x, p.y); log("clickEval", Math.round(p.x), Math.round(p.y)); }
        else { log("clickEval failed", r.value ?? r.error); failed = true; }
      }
      if (act.rclick) await click(act.rclick[0], act.rclick[1], "right");
      if (act.move) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: act.move[0], y: act.move[1], button: "none", buttons: 0 });
      if (act.mousedown) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: act.mousedown[0], y: act.mousedown[1], button: "none", buttons: 0 }); await sleep(60); await send("Input.dispatchMouseEvent", { type: "mousePressed", x: act.mousedown[0], y: act.mousedown[1], button: "left", buttons: 1, clickCount: 1 }); }
      if (act.mouseup) await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: act.mouseup[0], y: act.mouseup[1], button: "left", buttons: 0, clickCount: 1 });
      if (act.drag) {
        const [x1, y1] = act.drag.from, [x2, y2] = act.drag.to, steps = act.drag.steps || 12;
        const btn = act.drag.button || "left";
        const bmask = btn === "right" ? 2 : btn === "middle" ? 4 : 1;
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x1, y: y1, button: "none", buttons: 0 });
        await sleep(180);
        await send("Input.dispatchMouseEvent", { type: "mousePressed", x: x1, y: y1, button: btn, buttons: bmask, clickCount: 1 });
        await sleep(120);
        for (let i = 1; i <= steps; i++) {
          const x = x1 + ((x2 - x1) * i) / steps, y = y1 + ((y2 - y1) * i) / steps;
          await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: btn, buttons: bmask });
          await sleep(act.drag.stepMs || 30);
        }
        await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x2, y: y2, button: btn, buttons: 0, clickCount: 1 });
      }
      if (act.wheel) await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: act.wheel.x, y: act.wheel.y, deltaX: 0, deltaY: act.wheel.dy, button: "none", buttons: 0 });
      if (act.key) await key(act.key);
      if (act.type) await send("Input.insertText", { text: act.type });
      if (act.shot) { const s = await screenshot(act.shot); if (s) ctx.shots.push(s); }
      if (act.probe) { ctx.lastProbe = await probe(); }
      if (act.eval) { const r = await evaluate(act.eval, act.timeoutMs || 30000); ctx.evals[act.evalName || "eval"] = r.value ?? r.error; }
      if (act.mark) { await evaluate(`window.__PERF_MARK__ && window.__PERF_MARK__(${JSON.stringify(act.mark)})`, 10000); log("mark", act.mark); }
      if (act.clickIfText) {
        const r = await evaluate(`(function(){ var a = (window.__WX_TEXT__||[]).slice(-400); return a.some(function(t){ return new RegExp(${JSON.stringify(act.clickIfText.re)}).test(t); }); })()`, 10000);
        if (r.value === true) { log("clickIfText", act.clickIfText.re, "HIT -> click", act.clickIfText.click.join(",")); await click(act.clickIfText.click[0], act.clickIfText.click[1]); }
        else log("clickIfText", act.clickIfText.re, "no match");
      }
      if (act.waitText) {
        const re = new RegExp(act.waitText.re); const t1 = Date.now(); let hit = false;
        while ((Date.now() - t1) / 1000 < (act.waitText.timeout || 5)) {
          const r = await evaluate(`(function(){ var a = (window.__WX_TEXT__||[]).slice(-400); return a.some(function(t){ return new RegExp(${JSON.stringify(act.waitText.re)}).test(t); }); })()`, 10000);
          if (r.value === true) { hit = true; break; }
          await sleep(300);
        }
        log("waitText", act.waitText.re, hit ? "HIT" : "absent");
        if (hit && act.waitText.click) { await click(act.waitText.click[0], act.waitText.click[1]); }
      }
      if (act.markLog) { ctx.logMark = logs.length; log("markLog", ctx.logMark); }
      if (act.waitLogAfter) {
        const re = new RegExp(act.waitLogAfter); const t1 = Date.now(); let hit = false;
        const from = ctx.logMark || 0;
        while ((Date.now() - t1) / 1000 < (act.timeout || 60)) { if (logs.slice(from).some((l) => re.test(l))) { hit = true; break; } await sleep(400); }
        log("waitLogAfter", act.waitLogAfter.slice(0, 70), hit ? "HIT" : "TIMEOUT");
        if (!hit) { failed = true; ctx.failedWait = act.waitLogAfter; }
      }
      if (act.clickUntil) {
        const cu = act.clickUntil;
        const t1 = Date.now(); let hit = false;
        while ((Date.now() - t1) / 1000 < (cu.timeout || 15)) {
          await click(cu.click[0], cu.click[1]);
          await sleep(cu.interval || 800);
          const r = await evaluate(cu.state, 10000);
          if (r.value === true) { hit = true; break; }
        }
        log("clickUntil", cu.state.slice(0, 60), hit ? "HIT" : "TIMEOUT");
        if (!hit) { failed = true; ctx.failedWait = "clickUntil " + cu.state.slice(0, 60); }
      }
      if (act.rss) {
        const mem = await evaluate(`JSON.stringify((function(){ var M = (typeof Module !== 'undefined') ? Module : null; var blood = 0; try { if (M && M.__orcaBlood && M.__orcaBlood.state && M.__orcaBlood.state.exports && M.__orcaBlood.state.exports.memory) blood = M.__orcaBlood.state.exports.memory.buffer.byteLength; } catch(e) {} return { heap: (typeof HEAPU8 !== 'undefined') ? HEAPU8.length : 0, jsHeap: (performance.memory ? performance.memory.usedJSHeapSize : 0), blood: blood, t: Math.round(performance.now()) }; })())`, 15000);
        let m = {}; try { m = JSON.parse(mem.value || "{}"); } catch {}
        const r = chromeRss(profile);
        ctx.evals[act.rss] = { ...m, rssBytes: r.rssBytes, procs: r.procs };
        log("rss", act.rss, JSON.stringify(ctx.evals[act.rss]));
      }
      if (act.perf) {
        const r = await evaluate("JSON.stringify(window.__PERF__ || null)", 15000);
        let p = null; try { p = JSON.parse(r.value || "null"); } catch {}
        ctx.evals[act.perf] = summarizePerf(p);
      }
      if (act.waitLog) {
        const re = new RegExp(act.waitLog); const t1 = Date.now(); let hit = false;
        while ((Date.now() - t1) / 1000 < (act.timeout || 60)) { if (logs.some((l) => re.test(l))) { hit = true; break; } await sleep(400); }
        log("waitLog", act.waitLog.slice(0, 70), hit ? "HIT" : "TIMEOUT");
        if (!hit) { failed = true; ctx.failedWait = act.waitLog; }
      }
      if (act.waitState) {
        const t1 = Date.now(); let hit = false;
        while ((Date.now() - t1) / 1000 < (act.timeout || 60)) { const r = await evaluate(act.waitState); if (r.value) { hit = true; break; } await sleep(400); }
        log("waitState", act.waitState.slice(0, 70), hit ? "HIT" : "TIMEOUT");
        if (!hit) { failed = true; ctx.failedWait = act.waitState; }
      }
      if (act.reload) {
        log("reload", target.slice(0, 160));
        // The page vetoes unload (page-extras.js) while the program reports unsaved changes; a
        // scripted reload has no user gesture, so Chrome would log a blocked beforeunload prompt.
        await evaluate("(function(){ try { Module.wxDirty = false; } catch (e) {} return true; })()", 5000);
        await send("Page.navigate", { url: target });
        const t1 = Date.now(); let b = null;
        while ((Date.now() - t1) / 1000 < opts.secs) {
          await sleep(1000);
          const s = await probe();
          if (s.probeError) continue;
          b = s;
          if (s.gui && s.gui.error) break;
          if (s.wxRunning && s.visible > 0 && s.title && s.title !== "Borcaslicer") break;
        }
        ctx.boots = ctx.boots || [ctx.boot];
        ctx.boots.push(b);
        ctx.boot = b;
        log("reload boot", JSON.stringify({ title: b && b.title, heap: b && b.heap, persist: b && b.persist }));
      }
      if (act.waitDownload) {
        const t1 = Date.now(); let hit = false;
        while ((Date.now() - t1) / 1000 < (act.timeout || 30)) { const p = path.join(dlDir, act.waitDownload); if (fs.existsSync(p) && fs.statSync(p).size > 0 && !fs.existsSync(p + ".crdownload")) { hit = true; break; } await sleep(300); }
        log("waitDownload", act.waitDownload, hit ? "HIT" : "TIMEOUT");
        if (!hit) { failed = true; ctx.failedWait = act.waitDownload; }
      }
      if (act.drop) {
        const b64 = fs.readFileSync(act.drop.file).toString("base64");
        const x = act.drop.x ?? 640, y = act.drop.y ?? 400;
        const r = await evaluate(`(function(){ var bin=atob(${JSON.stringify(b64)}); var u8=new Uint8Array(bin.length); for (var i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i); var file=new File([u8], ${JSON.stringify(act.drop.name)}, {type:'application/octet-stream'}); var dt=new DataTransfer(); dt.items.add(file); window.dispatchEvent(new DragEvent('dragover',{dataTransfer:dt,clientX:${x},clientY:${y},bubbles:true,cancelable:true})); window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,clientX:${x},clientY:${y},bubbles:true,cancelable:true})); return 'dropped ' + file.name + ' ' + u8.length; })()`, 60000);
        log("drop", r.value ?? r.error);
      }
      if (act.pickFile) {
        const t1 = Date.now(); let nodeId = 0, backendNodeId = 0;
        while ((Date.now() - t1) / 1000 < (act.timeout || 15)) {
          if (fileChooser && fileChooser.backendNodeId) { backendNodeId = fileChooser.backendNodeId; break; }
          const doc = await send("DOM.getDocument", { depth: 0 });
          const rootId = doc.result?.root?.nodeId;
          if (rootId) { const q = await send("DOM.querySelector", { nodeId: rootId, selector: "input[type=file]" }); if (q.result?.nodeId) { nodeId = q.result.nodeId; break; } }
          await sleep(250);
        }
        if (backendNodeId) { const r = await send("DOM.setFileInputFiles", { files: [path.resolve(act.pickFile)], backendNodeId }); log("pickFile", act.pickFile, r.error ? JSON.stringify(r.error) : "set (chooser)"); if (r.error) failed = true; fileChooser = null; }
        else if (nodeId) { const r = await send("DOM.setFileInputFiles", { files: [path.resolve(act.pickFile)], nodeId }); log("pickFile", act.pickFile, r.error ? JSON.stringify(r.error) : "set (input)"); if (r.error) failed = true; }
        else { log("pickFile", act.pickFile, "NO INPUT"); failed = true; }
      }
      if (act.readMemfsDir) {
        const dir = act.readMemfsDir.dir;
        const ls = await evaluate(`(function(){ try { var M=Module; var out=[]; var ents=M.FS.readdir(${JSON.stringify(dir)}); for (var i=0;i<ents.length;i++){ if(ents[i]==='.'||ents[i]==='..') continue; var st=M.FS.stat(${JSON.stringify(dir)}+'/'+ents[i]); if(!M.FS.isDir(st.mode)) out.push({name:ents[i], size:st.size}); } return JSON.stringify(out); } catch(e){ return JSON.stringify({error:String(e)}); } })()`);
        let list = []; try { list = JSON.parse(ls.value || "[]"); } catch {}
        if (Array.isArray(list) && list.length) {
          const name = act.readMemfsDir.name || list[0].name;
          const r = await readMemfs(dir + "/" + name);
          if (r.buf) {
            const outPath = path.join(scOut, act.readMemfsDir.out || name);
            fs.writeFileSync(outPath, r.buf);
            ctx.memfs[act.readMemfsDir.out || name] = { name, bytes: r.bytes, sha256: sha256(r.buf), file: outPath };
            log("readMemfsDir", name, r.bytes, "bytes sha256", sha256(r.buf).slice(0, 16));
          } else { log("readMemfsDir read failed", JSON.stringify(r).slice(0, 200)); failed = true; }
        } else { log("readMemfsDir empty", ls.value ?? ls.error); failed = true; }
      }
    } catch (e) { log("action error", JSON.stringify(act).slice(0, 120), String(e)); failed = true; }
  }
  const perfRaw = await evaluate("JSON.stringify(window.__PERF__ || null)", 15000);
  let perfObj = null; try { perfObj = JSON.parse(perfRaw.value || "null"); } catch {}
  ctx.perf = summarizePerf(perfObj);
  const memRaw = await evaluate(`JSON.stringify((function(){ var M = (typeof Module !== 'undefined') ? Module : null; var blood = 0; try { if (M && M.__orcaBlood && M.__orcaBlood.state && M.__orcaBlood.state.exports && M.__orcaBlood.state.exports.memory) blood = M.__orcaBlood.state.exports.memory.buffer.byteLength; } catch(e) {} return { heap: (typeof HEAPU8 !== 'undefined') ? HEAPU8.length : 0, jsHeap: (performance.memory ? performance.memory.usedJSHeapSize : 0), blood: blood }; })())`, 15000);
  let memObj = {}; try { memObj = JSON.parse(memRaw.value || "{}"); } catch {}
  const rss = chromeRss(profile);
  ctx.memory = { ...memObj, rssBytes: rss.rssBytes, procs: rss.procs };
  const checks = sc.check ? sc.check(ctx) : {};
  const ok = !failed && errors.length === 0 && !crashed && Object.values(checks).every((v) => v !== false);
  try { fs.writeFileSync(path.join(scOut, "gui.log"), logLines.join("\n") + "\n\n--- page console ---\n" + consoleAll.join("\n") + "\n"); } catch {}
  try { ws.close(); } catch {}
  cleanup();
  return { name: sc.name, ok, throttle, checks, errors: errors.slice(0, 10), failedWait: ctx.failedWait || null, boot: boot ? { title: boot.title, canvases: boot.canvases, visible: boot.visible, wxRunning: boot.wxRunning, coi: boot.coi, sab: boot.sab, heap: boot.heap, blood: boot.blood } : null, bootTiming: ctx.bootTiming, perf: ctx.perf, memory: ctx.memory, shots: ctx.shots.map((s) => s.file), memfs: ctx.memfs, evals: ctx.evals, lastProbe: ctx.lastProbe || null };
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------
const hasLog = (ctx, re) => ctx.logs.some((l) => re.test(l));
const noFallback = (ctx) => !hasLog(ctx, /C\+\+ slicing fallback|C\+\+ export fallback|C\+\+ support preview fallback/);
const bloodSlice = (ctx) => hasLog(ctx, /process_blood: Blood slice applied .*error=0\) -> no C\+\+ fallback/);
const bloodExport = (ctx) => hasLog(ctx, /export_gcode_blood: Blood G-code exported .*-> no C\+\+ fallback/);
const selftestEval = `(async function(){ try { var rc = Module._orca_blood_selftest(); if (rc && typeof rc.then === 'function') rc = await rc; var p = Module._orca_blood_selftest_report() >>> 0; var h = Module.HEAPU8; var b = []; for (var i = p; h[i] && b.length < 400; i++) b.push(h[i]); return JSON.stringify({ rc: rc, report: new TextDecoder().decode(new Uint8Array(b)) }); } catch (e) { return JSON.stringify({ error: String(e) }); } })()`;

const fontProbeEval = `(function(){ try { var fams = []; document.fonts.forEach(function(f){ fams.push(f.family + ':' + f.weight + ':' + f.style + ':' + f.status); }); return JSON.stringify({ count: document.fonts.size, fams: fams, wxFontFaces: (Module.wxFontFaces||[]).length }); } catch(e) { return JSON.stringify({error:String(e)}); } })()`;

// BORC-82 persistence scenario helpers.
const confEval = `(function(){ try { return Module.FS.readFile('/home/web_user/.OrcaSlicer/OrcaSlicer.conf', { encoding: 'utf8' }); } catch (e) { return 'ERR ' + e; } })()`;
const persistEval = `JSON.stringify(window.__BORCA_PERSIST__ ? { stats: window.__BORCA_PERSIST__.stats, roots: window.__BORCA_PERSIST__.roots } : null)`;
const userFilesEval = `(function(){ var M = Module; var out = []; function walk(d, base, pre){ var e; try { e = M.FS.readdir(d); } catch (x) { return; } for (var i = 0; i < e.length; i++) { if (e[i] === '.' || e[i] === '..') continue; var p = d + '/' + e[i]; var st; try { st = M.FS.stat(p); } catch (x) { continue; } if (M.FS.isDir(st.mode)) walk(p, base, pre); else out.push(pre + p.slice(base.length) + ':' + st.size); } } walk('/home/web_user/.OrcaSlicer/user', '/home/web_user/.OrcaSlicer/user/', ''); walk('/home/web_user/Uploads', '/home/web_user/Uploads/', 'Uploads/'); return JSON.stringify(out.sort()); })()`;
const homeEval = `JSON.stringify((function(){ var f = Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv === '1'; }); if (!f) return { err: 'no homepage iframe' }; var d = f.contentDocument; return { display: f.style.display, text: (d.body ? d.body.innerText : '').replace(/\\s+/g, ' ').slice(0, 800) }; })())`;
const wizardClickEval = (sel) => `(function(){ var f = Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv === '4'; }); if (!f) return JSON.stringify({ err: 'no wizard iframe' }); var e = f.contentDocument.querySelector(${JSON.stringify(sel)}); if (!e) return JSON.stringify({ err: 'no element' }); var b = e.getBoundingClientRect(); var fr = f.getBoundingClientRect(); return JSON.stringify({ x: fr.x + b.x + b.width / 2, y: fr.y + b.y + b.height / 2 }); })()`;
const wizardWait = (sel) => `(function(){ var f = Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv === '4'; }); if (!f || f.style.display === 'none') return false; try { return f.contentDocument && f.contentDocument.querySelectorAll(${JSON.stringify(sel)}).length > 0; } catch (e) { return false; } })()`;
const wizardGone = `!Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv === '4'; })`;
const persistIdle = `(function(){ var p = window.__BORCA_PERSIST__; return !!(p && p.stats.snapshots >= 1 && !p.stats.dirty && !p.stats.pending); })()`;
const parseConf = (s) => { try { return JSON.parse(s || "{}"); } catch { return {}; } };
const parseJson = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

// Sparse-infill G-code analysis: config comment, section count and XY bounds of sparse infill
// moves (BORC-86 regression: the raw unclipped crosshatch pattern emitted lines far outside the
// model footprint, e.g. X 90..119 on a 20x20 cube).
const analyzeSparseInfill = (text) => {
  let feat = "", minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity, moves = 0, sections = 0;
  for (const line of text.split("\n")) {
    if (line.startsWith(";TYPE:")) { feat = line.slice(6).trim(); if (feat === "Sparse infill") sections++; continue; }
    if (feat !== "Sparse infill" || !line.startsWith("G1 ")) continue;
    const mx = /(?:^|\s)X(-?[\d.]+)/.exec(line), my = /(?:^|\s)Y(-?[\d.]+)/.exec(line);
    if (mx) { const v = parseFloat(mx[1]); if (v < minx) minx = v; if (v > maxx) maxx = v; moves++; }
    if (my) { const v = parseFloat(my[1]); if (v < miny) miny = v; if (v > maxy) maxy = v; }
  }
  return { pattern: (text.match(/; sparse_infill_pattern = (\S+)/) || [])[1] || "", sections, moves, minx, maxx, miny, maxy };
};

// gui-tooltip-hover toolbar buttons (1280x800 window): Auto orient, Add plate, Arrange all,
// Add instance, Emboss. Each shows a wxTipWindow tooltip over the 3D viewport.
const HOVER_BUTTONS = [[535, 88], [500, 88], [568, 88], [602, 88], [1100, 88]];

// The Support tab is active when the canvas text log (fillText) shows "Enable support"
// (the tab click can be lost while the app is busy under load, so retry until it sticks).
const supportTabState = `(function(){ var a = (window.__WX_TEXT__||[]).slice(-600); return a.indexOf('Enable support') >= 0; })()`;

const SCENARIOS = [
  {
    name: "boot-settings",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { eval: selftestEval, evalName: "selftest" },
      { shot: "prepare.png" },
      { click: [120, 370] }, { sleep: 1000 }, { shot: "settings-strength.png" },
      { click: [205, 370] }, { sleep: 1000 }, { shot: "settings-support.png" },
      { click: [290, 370] }, { sleep: 1000 }, { shot: "settings-others.png" },
      { click: [150, 255] }, { sleep: 1000 }, { shot: "filament-dropdown.png" },
      { key: { key: "Escape" } }, { sleep: 500 }, { probe: true },
    ],
    check: (ctx) => {
      let st = {}; try { st = JSON.parse(ctx.evals.selftest || "{}"); } catch {}
      const p = ctx.lastProbe || ctx.boot || {};
      return {
        title: /cube20__standard/.test(p.title || ""),
        wxRunning: !!p.wxRunning,
        crossOriginIsolatedFalse: p.coi === false,
        sharedArrayBufferUndefined: p.sab === "undefined",
        selftestRc1: st.rc === 1 && /abi=1/.test(st.report || ""),
        screenshots: ctx.shots.length >= 5 && ctx.shots.every((s) => s.png && s.bytes > 5000),
        noFallback: noFallback(ctx),
      };
    },
  },
  {
    name: "gui-slice-export",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [250, 51] }, { sleep: 2000 }, { shot: "preview-tab.png" },
      { click: [700, 692] }, { sleep: 1500 }, { shot: "preview-layer37.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported.gcode" } },
      { probe: true },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported.gcode"] || {};
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        exportedBytes: g.bytes === EXPECT.standardBytes,
        exportedShaMatchesMt: g.sha256 === EXPECT.standardSha,
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-arachne",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [290, 295] }, { sleep: 1500 },
      ...Array.from({ length: 16 }, () => [{ move: [100, 500] }, { sleep: 120 }, { wheel: { x: 100, y: 500, dy: 120 } }, { sleep: 380 }]).flat(),
      { sleep: 400 }, { click: [305, 471] }, { sleep: 900 }, { click: [305, 532] }, { sleep: 1200 },
      { shot: "wall-generator-arachne.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [250, 51] }, { sleep: 2000 }, { shot: "preview-tab.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-arachne.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-arachne.gcode"] || {};
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        exportedBytes: g.bytes === EXPECT.arachneBytes,
        exportedShaMatchesMt: g.sha256 === EXPECT.arachneSha,
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-support-preview",
    inject: { "/tmp/borc48/overhang_step.stl": path.join(ORACLE_MODELS, "overhang_step_40x40x10.stl") },
    args: ["/tmp/borc48/overhang_step.stl"],
    actions: [
      { waitLog: "Load File: overhang_step.stl", timeout: 30 }, { sleep: 1500 },
      { clickUntil: { click: [205, 370], state: supportTabState, timeout: 20, interval: 800 } },
      { sleep: 500 }, { click: [255, 435] }, { sleep: 1200 },
      { shot: "support-enabled.png" },
      { click: [940, 86] }, { sleep: 2500 }, { shot: "support-preview.png" },
    ],
    check: (ctx) => ({
      loaded: hasLog(ctx, /Load File: overhang_step\.stl/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      noFallback: noFallback(ctx),
    }),
  },
  {
    // Default Creality Ender-3 V3 SE profile: support_style=grid (not snug) and
    // sparse_infill_pattern=crosshatch. This scenario enables support on overhang_step.stl and
    // asserts the crosshatch sparse infill (config comment + bounded coordinates) as well as the
    // support volume; the dedicated gui-crosshatch scenario covers cube20__standard.3mf.
    name: "gui-snug",
    inject: { "/tmp/borc48/overhang_step.stl": path.join(ORACLE_MODELS, "overhang_step_40x40x10.stl") },
    args: ["/tmp/borc48/overhang_step.stl"],
    actions: [
      { waitLog: "Load File: overhang_step.stl", timeout: 30 }, { sleep: 1500 },
      { clickUntil: { click: [205, 370], state: supportTabState, timeout: 20, interval: 800 } },
      { sleep: 500 }, { click: [255, 435] }, { sleep: 1200 },
      { shot: "snug-enabled.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [250, 51] }, { sleep: 2000 }, { shot: "preview-tab.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-snug.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-snug.gcode"] || {};
      let text = ""; try { text = fs.readFileSync(g.file, "utf8"); } catch {}
      const si = analyzeSparseInfill(text);
      const stats = (ctx.logs.find((l) => /STATS objects=1 .*support_volume=/.test(l)) || "");
      const sv = parseFloat((stats.match(/support_volume=([\d.]+)/) || [])[1] || "0");
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        supportVolumePositive: sv > 100,
        // BORC-86 crosshatch fix: the raw unclipped pattern is no longer emitted (was 998,958 B; now 463,512 B).
        exportedBytes: g.bytes > 400000 && g.bytes < 600000,
        crosshatchConfig: si.pattern === "crosshatch",
        sparseInfillPresent: si.sections > 0 && si.moves > 0,
        // overhang_step_40x40x10.stl is 60x40 mm placed at X 80..140, Y 90..130
        sparseInfillBounded: si.minx >= 75 && si.maxx <= 145 && si.miny >= 85 && si.maxy <= 135,
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    // Explicit crosshatch infill scenario: cube20.stl loaded as a model (not the project 3mf,
    // whose embedded settings use grid) with the default Creality Ender-3 V3 SE profile
    // (sparse_infill_pattern=crosshatch). Asserts the G-code config comment, sparse infill
    // sections and that every sparse infill coordinate stays inside the 20x20 cube footprint
    // (BORC-86 unclipped-pattern regression).
    name: "gui-crosshatch",
    inject: { "/tmp/borc99/cube20.stl": path.join(ORACLE_MODELS, "cube20.stl") },
    args: ["/tmp/borc99/cube20.stl"],
    actions: [
      { waitLog: "Load File: cube20.stl", timeout: 30 }, { sleep: 1500 },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [250, 51] }, { sleep: 2000 }, { shot: "preview-tab.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-crosshatch.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-crosshatch.gcode"] || {};
      let text = ""; try { text = fs.readFileSync(g.file, "utf8"); } catch {}
      const si = analyzeSparseInfill(text);
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        crosshatchConfig: si.pattern === "crosshatch",
        sparseInfillPresent: si.sections > 0 && si.moves > 0,
        // cube20.stl loaded as a model is centred on the 220x220 bed: X 100..120, Y 100..120
        sparseInfillBounded: si.minx >= 99.5 && si.maxx <= 121.5 && si.miny >= 99.5 && si.maxy <= 121.5,
        exportedBytes: g.bytes > 100000 && g.bytes < 400000,
        screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    // BORC-141: a Bambu/BBL printer preset takes the chunked G-code export path
    // (preview_config_supported() false): the Blood GCODE_CHUNK events call
    // GCodeProcessor::process_buffer -> the suspending orca_blood_gcode_process import from the
    // RPC event dispatch. Before the fix that illegal suspension aborted the wasm (TERMINATE /
    // RuntimeError: unreachable) and every click after Slice was dead. Asserts the export
    // completes with preview=gcode-processor, no abort in the log, and the tabs/menus/orbit
    // still respond after slicing.
    name: "gui-bbl-slice-clicks",
    conf: BBL_CONF,
    inject: { "/tmp/borc141/cube20.stl": path.join(ORACLE_MODELS, "cube20.stl") },
    actions: [
      { waitState: "document.title.indexOf(' - OrcaSlicer')>=0", timeout: 60 }, { sleep: 2500 },
      { click: [110, 51] }, { sleep: 2000 }, { shot: "prepare.png" },
      { drop: { name: "cube20.stl", file: path.join(ORACLE_MODELS, "cube20.stl"), x: 640, y: 400 } },
      { waitLog: "Load File: cube20.stl", timeout: 40 }, { sleep: 2500 },
      { shot: "loaded.png" },
      { click: [1035, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported .*preview=gcode-processor", timeout: 40 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [110, 51] }, { sleep: 2000 }, { shot: "prepare-after.png" },
      { click: [250, 51] }, { sleep: 4000 }, { shot: "preview-after.png" },
      { click: [365, 51] }, { sleep: 2000 }, { shot: "device-after.png" },
      { click: [110, 51] }, { sleep: 1500 },
      { click: [20, 18] }, { sleep: 1200 }, { shot: "filemenu.png" },
      { key: { key: "Escape", code: "Escape", keyCode: 27 } }, { sleep: 800 },
      { drag: { from: [800, 400], to: [900, 450], steps: 12 } }, { sleep: 1500 }, { shot: "orbit.png" },
      { probe: true },
    ],
    check: (ctx) => {
      const shas = Object.fromEntries(ctx.shots.map((s) => [s.file, s.sha256]));
      const after = ["sliced.png", "prepare-after.png", "preview-after.png", "device-after.png", "orbit.png"].map((n) => shas[n]);
      return {
        bloodSlice: bloodSlice(ctx),
        bblExportGcodeProcessor: hasLog(ctx, /export_gcode_blood: Blood G-code exported .*preview=gcode-processor/),
        noAbort: !hasLog(ctx, /TERMINATE type|RuntimeError: unreachable/),
        noFallback: noFallback(ctx),
        clicksAlive: after.every((s) => s) && new Set(after).size === after.length,
        screenshots: ctx.shots.length >= 7 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-tree",
    inject: { "/tmp/borc48/overhang_step.stl": path.join(ORACLE_MODELS, "overhang_step_40x40x10.stl") },
    args: ["/tmp/borc48/overhang_step.stl"],
    actions: [
      { waitLog: "Load File: overhang_step.stl", timeout: 30 }, { sleep: 1500 },
      { clickUntil: { click: [205, 370], state: supportTabState, timeout: 20, interval: 800 } },
      { sleep: 500 }, { click: [255, 435] }, { sleep: 1200 },
      { click: [305, 467] }, { sleep: 900 }, { click: [305, 526] }, { sleep: 1200 },
      { shot: "tree-selected.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [250, 51] }, { sleep: 2000 }, { shot: "preview-tab.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-tree.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-tree.gcode"] || {};
      const stats = (ctx.logs.find((l) => /STATS objects=1 .*support_volume=/.test(l)) || "");
      const sv = parseFloat((stats.match(/support_volume=([\d.]+)/) || [])[1] || "0");
      const obj = (ctx.logs.find((l) => /OBJECTS object\[0\]: layers=50 support_layers=/.test(l)) || "");
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        supportVolumePositive: sv > 100, supportLayers19: /support_layers=19/.test(obj),
        exportedBytes: g.bytes > 1000000,
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-dragdrop",
    actions: [
      { sleep: 2500 }, { click: [110, 51] }, { sleep: 2000 }, { shot: "prepare-empty.png" },
      { drop: { name: "cube20.stl", file: path.join(ORACLE_MODELS, "cube20.stl"), x: 640, y: 400 } },
      { waitLog: "Load File: cube20\\.stl", timeout: 20 }, { sleep: 2000 }, { shot: "dropped.png" }, { probe: true },
    ],
    check: (ctx) => ({
      droppedLoaded: hasLog(ctx, /Load File: cube20\.stl/),
      titleDirty: /\*Untitled/.test((ctx.lastProbe || {}).title || ""),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-project",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { key: { key: "S", code: "KeyS", keyCode: 83, mods: ["meta", "shift"] } },
      { waitLog: "wx download cube20__standard\\.3mf", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "saved-project.3mf" } },
      { key: { key: "N", code: "KeyN", keyCode: 78, mods: ["meta"] } }, { sleep: 1800 },
      { shot: "new-project-dialog.png" }, { click: [735, 605] }, { sleep: 2500 },
      { shot: "new-project.png" }, { probe: true },
      { key: { key: "O", code: "KeyO", keyCode: 79, mods: ["meta"] } }, { sleep: 1500 },
      { pickFile: path.join(opts.out, "gui-project", "saved-project.3mf"), timeout: 15 }, { sleep: 4000 },
      { shot: "reopened.png" }, { probe: true },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "reopened-sliced.png" },
    ],
    check: (ctx) => {
      const g = ctx.memfs["saved-project.3mf"] || {};
      return {
        saved3mf: g.bytes > 10000 && g.name === "cube20__standard.3mf",
        newProjectTitle: /Untitled/.test((ctx.lastProbe || {}).title || "") || hasLog(ctx, /Reset Project/),
        reopenedTitle: /saved-project/.test((ctx.lastProbe || {}).title || ""),
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 4 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-multi-undo",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [570, 530] }, { sleep: 800 },
      { key: { key: "K", code: "KeyK", keyCode: 75, mods: ["meta"] } }, { sleep: 1200 },
      { shot: "clone-dialog.png" }, { click: [635, 287] }, { sleep: 2500 },
      { move: [700, 400] }, { sleep: 800 }, { shot: "cloned.png" },
      { key: { key: "Z", code: "KeyZ", keyCode: 90, mods: ["meta"] } }, { sleep: 2000 },
      { move: [700, 400] }, { sleep: 800 }, { shot: "undone.png" },
      { key: { key: "Y", code: "KeyY", keyCode: 89, mods: ["meta"] } }, { sleep: 2000 },
      { move: [700, 400] }, { sleep: 800 }, { shot: "redone.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
    ],
    check: (ctx) => {
      const stats = (ctx.logs.find((l) => /STATS objects=\d+ /.test(l)) || "");
      return {
        cloneSnapshot: hasLog(ctx, /snapshot taken: Selection-clone/),
        undoSnapshot: hasLog(ctx, /snapshot taken: Remove selected from list/),
        redoSnapshot: hasLog(ctx, /snapshot taken: Add selected to list/),
        twoObjects: /objects=2 /.test(stats),
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 5 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-import",
    actions: [
      { sleep: 2500 }, { click: [110, 51] }, { sleep: 1500 },
      { key: { key: "I", code: "KeyI", keyCode: 73, mods: ["meta"] } }, { sleep: 1500 },
      { pickFile: path.join(ORACLE_MODELS, "cube20.stl"), timeout: 10 },
      { waitLog: "Import Objects: cube20\\.stl", timeout: 20 }, { sleep: 2000 },
      { shot: "imported.png" }, { probe: true },
    ],
    check: (ctx) => ({
      imported: hasLog(ctx, /Import Objects: cube20\.stl/),
      titleCube20: /\*?cube20/.test((ctx.lastProbe || {}).title || ""),
      screenshots: ctx.shots.length >= 1 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "fresh-boot",
    conf: false,
    actions: [
      { waitState: "document.title.indexOf('Untitled - OrcaSlicer')>=0", timeout: 40 },
      { waitState: "(function(){ var a=window.__WX_TEXT__||[]; return a.indexOf('Prepare')>=0 && a.indexOf('Preview')>=0; })()", timeout: 120 },
      { sleep: 2500 },
      { probe: true },
      { eval: `JSON.stringify((function(){
          var f=Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='1'; });
          if(!f) return {err:'no homepage iframe'};
          var w=f.contentWindow, d=w.document;
          var imgs=Array.prototype.slice.call(d.images);
          var wiz=Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='4'; });
          return { display:f.style.display, w:f.style.width, h:f.style.height, title:d.title,
            hasWx:!!(w.wx&&w.wx.postMessage), hasWebkit:!!(w.webkit&&w.webkit.messageHandlers&&w.webkit.messageHandlers.wx),
            ua:w.navigator.userAgent, strings:typeof w.ORCA_UI_STRINGS, handleStudio:typeof w.HandleStudio,
            text:(d.body?d.body.innerText:'').replace(/\\s+/g,' ').slice(0,200),
            imgs:imgs.length, loaded:imgs.filter(function(i){return i.naturalWidth>0;}).length,
            wiz: wiz ? wiz.style.display : null };
        })())`, evalName: "home" },
      { shot: "home.png" },
      { click: [110, 51] }, { sleep: 2000 }, { shot: "prepare.png" },
      { click: [20, 15] }, { sleep: 1200 }, { shot: "file-menu.png" },
      { key: { key: "Escape" } }, { sleep: 800 },
      { eval: `JSON.stringify({ title: document.title, heap: (typeof HEAPU8!=='undefined')?HEAPU8.length:0,
          frames: Array.prototype.map.call(document.querySelectorAll('iframe'), function(f){ return {wxwv:f.dataset.wxwv, display:f.style.display, w:f.style.width, h:f.style.height}; }) })`, evalName: "state" },
    ],
    check: (ctx) => {
      let h = {}, st = {};
      try { h = JSON.parse(ctx.evals.home || "{}"); } catch {}
      try { st = JSON.parse(ctx.evals.state || "{}"); } catch {}
      const p = ctx.lastProbe || ctx.boot || {};
      return {
        title: /^Untitled - OrcaSlicer$/.test(p.title || ""),
        wxRunning: !!p.wxRunning,
        crossOriginIsolatedFalse: p.coi === false,
        sharedArrayBufferUndefined: p.sab === "undefined",
        // BORC-80: was 463994880 (442.5 MiB, mimalloc 256MB initial); now dlmalloc + 64MB initial + 8MB stack
        // + linear growth (geo 0), the ImGui font atlas freed after upload (BORC-74) and lazy presets
        // (BORC-76) -> 91160576 B (86.94 MiB) on the fresh-boot path (test_file_url's boot phase reads
        // 91815936 B after its selftest). BORC-87 merged GUI build: 91095040 B (86.88 MiB).
        heapConfigured: p.heap === 67108864,
        homepageVisible: h.display === "block" && h.title === "homepage",
        homepageBridge: h.hasWx === true && h.hasWebkit === true && /BBL-Slicer/.test(h.ua || "") && h.strings === "object" && h.handleStudio === "function",
        homepageRendered: /New Project/.test(h.text || "") && /Open Project/.test(h.text || "") && h.loaded >= 2,
        noWizardModal: h.wiz === null || h.wiz === "none",
        mainWindowInteractive: st.title === "Untitled - OrcaSlicer" && (st.frames || []).every((f) => f.display === "none"),
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
        noFallback: noFallback(ctx),
      };
    },
  },
  {
    name: "wizard",
    conf: false,
    actions: [
      { waitState: "document.title.indexOf('Untitled - OrcaSlicer')>=0", timeout: 40 },
      // wait for the main window to be drawn (at 20x the images load ~30 s after boot ready)
      { waitState: "(function(){ var a=window.__WX_TEXT__||[]; return a.indexOf('Prepare')>=0 && a.indexOf('Preview')>=0; })()", timeout: 120 },
      { sleep: 1500 },
      { click: [110, 51] },
      { waitState: "(function(){ var a=window.__WX_TEXT__||[]; return a.indexOf('Layer height')>=0 || a.indexOf('Quality')>=0; })()", timeout: 60 },
      { sleep: 1000 },
      { clickUntil: { click: [370, 100], state: "(function(){ var f=Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='4'; }); if(!f||f.style.display==='none') return false; try { return f.contentDocument && f.contentDocument.querySelectorAll('.PrinterBlock').length > 0; } catch(e){ return false; } })()", timeout: 60, interval: 1500 } },
      { sleep: 1500 }, { shot: "wizard-printers.png" },
      { eval: `JSON.stringify((function(){
          var f=Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='4'; });
          if(!f) return {err:'no wizard iframe'};
          var w=f.contentWindow, d=w.document;
          var sel=Array.prototype.map.call(d.querySelectorAll('.ModelCheckBoxSelected'), function(e){ return e.getAttribute('vendor')+'/'+e.getAttribute('model'); });
          var imgs=Array.prototype.slice.call(d.images);
          return { display:f.style.display, w:f.style.width, h:f.style.height, title:d.title,
            text:(d.body?d.body.innerText:'').replace(/\\s+/g,' ').slice(0,160),
            vendors:d.querySelectorAll('.OneVendorBlock').length, printers:d.querySelectorAll('.PrinterBlock').length,
            selected:sel, handleStudio:typeof w.HandleStudio, hasWx:!!(w.wx&&w.wx.postMessage),
            ua:w.navigator.userAgent, strings:typeof w.ORCA_UI_STRINGS,
            imgs:imgs.length, broken:imgs.filter(function(i){return i.complete&&i.naturalWidth===0;}).length };
        })())`, evalName: "wizard1" },
      { clickEval: `(function(){ var f=Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='4'; }); var b=f.contentDocument.querySelector('.PrinterBlock'); var r=b.getBoundingClientRect(); var fr=f.getBoundingClientRect(); return JSON.stringify({x:fr.x+r.x+r.width/2, y:fr.y+r.y+r.height/2}); })()` },
      { sleep: 1200 }, { shot: "wizard-selected.png" },
      { eval: `JSON.stringify(Array.prototype.map.call(Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='4'; }).contentDocument.querySelectorAll('.ModelCheckBoxSelected'), function(e){ return e.getAttribute('vendor')+'/'+e.getAttribute('model'); }))`, evalName: "selected2" },
      { clickEval: `(function(){ var f=Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='4'; }); var a=f.contentDocument.getElementById('AcceptBtn'); var r=a.getBoundingClientRect(); var fr=f.getBoundingClientRect(); return JSON.stringify({x:fr.x+r.x+r.width/2, y:fr.y+r.y+r.height/2}); })()` },
      { waitState: "!Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='4'; })", timeout: 30 },
      { sleep: 2500 }, { shot: "wizard-closed.png" },
      { eval: `JSON.stringify({ title: document.title, wiz: !!Array.prototype.find.call(document.querySelectorAll('iframe'), function(x){ return x.dataset.wxwv==='4'; }), frames: Array.prototype.map.call(document.querySelectorAll('iframe'), function(f){ return {wxwv:f.dataset.wxwv, display:f.style.display}; }) })`, evalName: "after" },
      { probe: true },
    ],
    check: (ctx) => {
      let w1 = {}, sel2 = [], after = {};
      try { w1 = JSON.parse(ctx.evals.wizard1 || "{}"); } catch {}
      try { sel2 = JSON.parse(ctx.evals.selected2 || "[]"); } catch {}
      try { after = JSON.parse(ctx.evals.after || "{}"); } catch {}
      const p = ctx.lastProbe || ctx.boot || {};
      return {
        wizardVisible: w1.display === "block" && w1.w === "820px" && w1.h === "630px",
        guidePageLoaded: /Printer Selection/.test(w1.text || "") && w1.title === "引导_P21",
        printerListFromPresets: w1.vendors >= 50 && w1.printers >= 400,
        defaultPrinterSelected: Array.isArray(w1.selected) && w1.selected.includes("Creality/Creality Ender-3 V3 SE"),
        bridgeWorks: w1.handleStudio === "function" && w1.hasWx === true && /BBL-Slicer/.test(w1.ua || "") && w1.strings === "object",
        coversLoaded: w1.imgs >= 100 && w1.broken === 0,
        selectionChanged: Array.isArray(sel2) && sel2.length === 2 && sel2.includes("Custom/Generic Belt Printer"),
        wizardClosed: after.wiz === false && /^\*?Untitled - OrcaSlicer$/.test(after.title || ""),
        mainWindowBack: !!p.wxRunning && /Untitled/.test(p.title || ""),
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
        noFallback: noFallback(ctx),
      };
    },
  },
  {
    name: "gui-step-import",
    actions: [
      { sleep: 2500 }, { click: [110, 51] }, { sleep: 2000 },
      { key: { key: "I", code: "KeyI", keyCode: 73, mods: ["meta"] } }, { sleep: 1500 },
      { pickFile: path.join(HOME, ".capy/work/orcaslicer-ref/tests/data/named_single_body.step"), timeout: 15 }, { sleep: 3500 },
      { shot: "step-dialog.png" },
      { click: [715, 646] }, { sleep: 4000 },
      { shot: "step-loaded.png" }, { probe: true },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "step-sliced.png" },
    ],
    check: (ctx) => {
      const stats = (ctx.logs.find((l) => /STATS objects=1 .*total_volume=/.test(l)) || "");
      const obj = (ctx.logs.find((l) => /OBJECTS object\[0\]: layers=50 /.test(l)) || "");
      const exp = (ctx.logs.find((l) => /export_gcode_blood: Blood G-code exported .*\(106765 bytes/.test(l)) || "");
      return {
        stepLoaded: hasLog(ctx, /named_single_body/) && !hasLog(ctx, /STEP import is not supported|failed to import/i),
        volume: /total_volume=230\.939 /.test(stats),
        layers50: /layers=50 /.test(obj),
        gcode107380: !!exp,
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-svg-import",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { key: { key: "I", code: "KeyI", keyCode: 73, mods: ["meta"] } }, { sleep: 1500 },
      { pickFile: SVG_FIXTURE, timeout: 15 }, { sleep: 6000 },
      { shot: "svg-loaded.png" }, { probe: true },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "svg-sliced.png" },
    ],
    check: (ctx) => {
      const stats = (ctx.logs.find((l) => /STATS objects=2 .*total_volume=/.test(l)) || "");
      const exp = (ctx.logs.find((l) => /export_gcode_blood: Blood G-code exported .*\(388395 bytes/.test(l)) || "");
      return {
        svgLoaded: hasLog(ctx, /star20\.svg/) && !hasLog(ctx, /SVG import is not supported/),
        twoObjects: /objects=2 /.test(stats),
        volume: /total_volume=3483\.81 /.test(stats),
        gcode373165: !!exp,
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-svg-polygon",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { key: { key: "I", code: "KeyI", keyCode: 73, mods: ["meta"] } }, { sleep: 1500 },
      { pickFile: SVG_POLYGON_FIXTURE, timeout: 15 }, { sleep: 6000 },
      { shot: "svg-polygon-loaded.png" }, { probe: true },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "svg-polygon-sliced.png" },
    ],
    check: (ctx) => {
      const stats = (ctx.logs.find((l) => /STATS objects=2 .*total_volume=/.test(l)) || "");
      const exp = (ctx.logs.find((l) => /export_gcode_blood: Blood G-code exported .*\(388395 bytes/.test(l)) || "");
      return {
        svgLoaded: hasLog(ctx, /Import Objects: borc60-star20-polygon\.svg/) && !hasLog(ctx, /SVG import is not supported/),
        twoObjects: /objects=2 /.test(stats),
        volume: /total_volume=3483\.81 /.test(stats),
        gcode373165: !!exp,
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-svg-emboss",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [570, 530] }, { sleep: 800 },
      { drop: { name: "star20.svg", file: SVG_FIXTURE, x: 640, y: 400 } }, { sleep: 3000 },
      { move: [900, 300] }, { sleep: 500 }, { shot: "svg-emboss.png" },
    ],
    check: (ctx) => ({
      svgGizmo: hasLog(ctx, /snapshot taken: Enter SVG gizmo/),
      svgVolume: hasLog(ctx, /snapshot taken: Add Emboss text Volume/),
      screenshots: ctx.shots.length >= 1 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-emboss",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [570, 530] }, { sleep: 800 },
      { rclick: [570, 530] }, { sleep: 1000 },
      { click: [640, 170] }, { sleep: 2000 },
      { click: [1106, 88] }, { sleep: 5000 },
      { move: [900, 300] }, { sleep: 1000 }, { shot: "emboss-gizmo.png" },
      { click: [1215, 250] }, { sleep: 2500 }, { shot: "emboss-applied.png" },
      { key: { key: "Escape", code: "Escape", keyCode: 27 } }, { sleep: 2500 }, { shot: "emboss-done.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "emboss-sliced.png" },
    ],
    check: (ctx) => {
      const stats = (ctx.logs.find((l) => /STATS objects=1 .*total_volume=/.test(l)) || "");
      const obj = (ctx.logs.find((l) => /OBJECTS object\[0\]: layers=120 /.test(l)) || "");
      const exp = (ctx.logs.find((l) => /export_gcode_blood: Blood G-code exported .*\(958894 bytes/.test(l)) || "");
      return {
        embossVolume: hasLog(ctx, /snapshot taken: Add Emboss text Volume/),
        textMesh: hasLog(ctx, /upload_volume_mesh: vertices=1444 triangles=2860/),
        volume: /total_volume=2942\.55 /.test(stats),
        layers120: /layers=120 /.test(obj),
        gcode747040: !!exp,
        fontEnum: hasLog(ctx, /OS enumerate 2 fonts/),
        noFontAsserts: !hasLog(ctx, /invalid font|EnumerateFacenames is not implemented/),
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 4 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-emboss-font",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { eval: fontProbeEval, evalName: "fontprobe" },
      { click: [570, 530] }, { sleep: 800 },
      { rclick: [570, 530] }, { sleep: 1000 },
      { click: [640, 170] }, { sleep: 2000 },
      { click: [1106, 88] }, { sleep: 5000 },
      { move: [900, 300] }, { sleep: 1000 }, { shot: "emboss-gizmo.png" },
      { click: [1010, 248] }, { sleep: 1500 }, { shot: "font-dropdown.png" },
      { click: [950, 313] }, { sleep: 3000 }, { shot: "font-selected.png" },
      { click: [1235, 497] }, { sleep: 2500 }, { shot: "font-done.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "font-sliced.png" },
    ],
    check: (ctx) => {
      let fp = {}; try { fp = JSON.parse(ctx.evals.fontprobe || "{}"); } catch {}
      const fams = (fp.fams || []).map((x) => x.split(":")[0]);
      const exp = (ctx.logs.find((l) => /export_gcode_blood: Blood G-code exported .*\(\d+ bytes/.test(l)) || "");
      const bytes = Number((exp.match(/\((\d+) bytes/) || [])[1] || 0);
      return {
        families: ["HarmonyOS Sans SC", "Noto Sans"].every((f) => fams.includes(f)),
        fontEnum: hasLog(ctx, /OS enumerate 2 fonts/),
        embossVolume: hasLog(ctx, /snapshot taken: Add Emboss text Volume/),
        noFontAsserts: !hasLog(ctx, /invalid font|EnumerateFacenames is not implemented/),
        harmonyMesh: hasLog(ctx, /upload_volume_mesh: vertices=1644 triangles=3260/),
        harmonyGcode: bytes === 924001,
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 5 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-brim-ears",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [570, 530] }, { sleep: 800 },
      { click: [1202, 88] }, { sleep: 1500 },
      { click: [1090, 402] }, { sleep: 1500 }, { shot: "brim-painted.png" },
      { click: [1090, 245] }, { sleep: 2000 }, { shot: "brim-autogen.png" },
      { click: [1230, 322] }, { sleep: 1200 }, { shot: "brim-done.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "brim-sliced.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-brimears.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-brimears.gcode"] || {};
      return {
        brimGizmo: hasLog(ctx, /Entering Brim Ears/),
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        exportedBytes: g.bytes === 259867,
        screenshots: ctx.shots.length >= 4 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-spiral-vase",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [290, 370] }, { sleep: 800 },
      ...Array.from({ length: 8 }, () => [{ move: [100, 500] }, { sleep: 120 }, { wheel: { x: 100, y: 500, dy: 120 } }, { sleep: 380 }]).flat(),
      { sleep: 400 }, { click: [255, 618] }, { sleep: 1200 }, { shot: "spiral-dialog.png" },
      { click: [870, 478] }, { sleep: 1500 }, { shot: "spiral-enabled.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "spiral-sliced.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-spiral.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-spiral.gcode"] || {};
      return {
        spiralCheck: hasLog(ctx, /GCODE_CHECK .*spiral_vase=true/),
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        exportedBytes: g.bytes === 80074,
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-preset-edit",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 435] }, { sleep: 800 },
      { key: { key: "a", mods: ["meta"] } }, { sleep: 300 },
      { type: "0.3" }, { sleep: 500 },
      { key: { key: "Enter" } }, { sleep: 1200 }, { shot: "layerheight-03.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "lh03-sliced.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-lh03.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-lh03.gcode"] || {};
      const obj = (ctx.logs.find((l) => /OBJECTS object\[0\]: layers=67 /.test(l)) || "");
      return {
        layers67: /layers=67 .*layer_height=0\.3 /.test(obj),
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        exportedBytes: g.bytes === 181956,
        screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-project-settings",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 435] }, { sleep: 800 },
      { key: { key: "a", mods: ["meta"] } }, { sleep: 300 },
      { type: "0.3" }, { sleep: 500 },
      { key: { key: "Enter" } }, { sleep: 1200 }, { shot: "layerheight-03.png" },
      { key: { key: "S", code: "KeyS", keyCode: 83, mods: ["meta", "shift"] } },
      { waitLog: "wx download cube20__standard\\.3mf", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "saved-project.3mf" } },
      { key: { key: "N", code: "KeyN", keyCode: 78, mods: ["meta"] } }, { sleep: 1800 },
      { click: [735, 605] }, { sleep: 2500 },
      { key: { key: "O", code: "KeyO", keyCode: 79, mods: ["meta"] } }, { sleep: 1500 },
      { pickFile: path.join(opts.out, "gui-project-settings", "saved-project.3mf"), timeout: 15 }, { sleep: 4000 },
      { shot: "reopened.png" }, { probe: true },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "reopened-sliced.png" },
    ],
    check: (ctx) => {
      const g = ctx.memfs["saved-project.3mf"] || {};
      const obj = (ctx.logs.find((l) => /OBJECTS object\[0\]: layers=67 /.test(l)) || "");
      const exp = (ctx.logs.find((l) => /export_gcode_blood: Blood G-code exported .*\(181956 bytes/.test(l)) || "");
      return {
        saved3mf: g.bytes > 10000 && g.name === "cube20__standard.3mf",
        reopenedTitle: /saved-project/.test((ctx.lastProbe || {}).title || ""),
        layers67: /layers=67 .*layer_height=0\.3 /.test(obj),
        gcode181956: !!exp,
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-calibration-temp",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 }, { click: [300, 44] }, { sleep: 1500 },
      { shot: "temp-dialog.png" },
      { click: [620, 332] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4000 },
      { shot: "temp-loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      tempProject: hasLog(ctx, /Import Object: temperature_tower\.drc/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-calibration-maxflow",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 },
      { click: [300, 70] }, { sleep: 1500 },
      { shot: "dialog.png" },
      { click: [698, 302] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4500 },
      { shot: "loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      model: hasLog(ctx, /Import Object: SpeedTestStructure\.drc/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-calibration-pa",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 },
      { click: [300, 96] }, { sleep: 1500 },
      { shot: "dialog.png" },
      { click: [698, 523] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4500 },
      { shot: "loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      model: hasLog(ctx, /Import Object: tower_with_seam\.drc/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-calibration-flow",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 },
      { click: [300, 122] }, { sleep: 1500 },
      { shot: "dialog.png" },
      { click: [670, 495] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4500 },
      { shot: "loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      model: hasLog(ctx, /Import Object: Orca-LinearFlow\.3mf/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-calibration-retraction",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 },
      { click: [300, 148] }, { sleep: 1500 },
      { shot: "dialog.png" },
      { click: [698, 307] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4500 },
      { shot: "loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      model: hasLog(ctx, /Import Object: retraction_tower\.drc/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-calibration-cornering",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 },
      { click: [300, 174] }, { sleep: 1500 },
      { shot: "dialog.png" },
      { click: [670, 515] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4500 },
      { shot: "loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      model: hasLog(ctx, /Import Object: ringing_tower\.drc/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-calibration-input-shaping-freq",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 },
      { move: [300, 200] }, { sleep: 1000 },
      { click: [500, 204] }, { sleep: 1500 },
      { shot: "dialog.png" },
      { click: [758, 563] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4500 },
      { shot: "loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      model: hasLog(ctx, /Import Object: ringing_tower\.drc/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-calibration-input-shaping-damp",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 },
      { move: [300, 200] }, { sleep: 1000 },
      { click: [500, 230] }, { sleep: 1500 },
      { shot: "dialog.png" },
      { click: [798, 517] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4500 },
      { shot: "loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      model: hasLog(ctx, /Import Object: ringing_tower\.drc/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-calibration-vfa",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [300, 18] }, { sleep: 800 },
      { click: [300, 226] }, { sleep: 1500 },
      { shot: "dialog.png" },
      { click: [678, 357] }, { sleep: 2500 },
      { shot: "speed-warning.png" },
      { click: [982, 425] }, { sleep: 2500 },
      { click: [735, 606] }, { sleep: 4500 },
      { shot: "loaded.png" }, { probe: true },
    ],
    check: (ctx) => ({
      model: hasLog(ctx, /Import Object: vfa\.drc/),
      screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
    }),
  },
  {
    name: "gui-view",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { shot: "initial.png" },
      { drag: { from: [750, 300], to: [900, 360], steps: 15, stepMs: 40 } }, { sleep: 800 }, { shot: "orbit.png" },
      { wheel: { x: 750, y: 300, dy: -360 } }, { sleep: 300 }, { wheel: { x: 750, y: 300, dy: -360 } }, { sleep: 800 }, { shot: "zoom.png" },
      { drag: { from: [750, 300], to: [650, 250], steps: 15, stepMs: 40, button: "right" } }, { sleep: 800 }, { shot: "pan.png" },
      { click: [545, 680] }, { sleep: 1000 }, { shot: "view-menu.png" },
      { click: [640, 597] }, { sleep: 1200 }, { shot: "perspective-off.png" },
      { click: [545, 600] }, { sleep: 1500 }, { shot: "section-view.png" },
      { click: [545, 600] }, { sleep: 1200 },
    ],
    check: (ctx) => {
      const by = Object.fromEntries(ctx.shots.map((s) => [s.file, s]));
      const ok = (n) => by[n] && by[n].png && by[n].bytes > 5000;
      return {
        orbitChanged: ok("orbit.png") && by["orbit.png"].sha256 !== by["initial.png"].sha256,
        zoomChanged: ok("zoom.png") && by["zoom.png"].sha256 !== by["orbit.png"].sha256,
        panChanged: ok("pan.png") && by["pan.png"].sha256 !== by["zoom.png"].sha256,
        viewMenu: ok("view-menu.png") && by["view-menu.png"].sha256 !== by["pan.png"].sha256,
        perspectiveToggled: ok("perspective-off.png") && by["perspective-off.png"].sha256 !== by["view-menu.png"].sha256,
        sectionView: ok("section-view.png") && by["section-view.png"].sha256 !== by["perspective-off.png"].sha256,
        screenshots: ctx.shots.length >= 7 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-multi-plate",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [498, 88] }, { sleep: 2000 }, { shot: "two-plates.png" },
      { drag: { from: [512, 460], to: [1000, 420], steps: 25, stepMs: 40 } }, { sleep: 1500 }, { shot: "moved-to-plate2.png" },
      { click: [600, 430] }, { sleep: 1500 },
      { drop: { name: "cube20.stl", file: path.join(ORACLE_MODELS, "cube20.stl"), x: 600, y: 430 } }, { sleep: 3000 },
      { shot: "plate1-dropped.png" },
      { click: [913, 51] }, { sleep: 1000 }, { shot: "slice-menu.png" },
      { click: [975, 85] }, { sleep: 1200 }, { shot: "slice-all-selected.png" },
      { click: [975, 51] }, { sleep: 15000 }, { shot: "slice-all-done.png" },
      { click: [250, 51] }, { sleep: 2500 }, { shot: "preview-after-slice-all.png" },
      { eval: `(function(){ try { var M=Module; var out=null; function walk(d){ var es=M.FS.readdir(d); for (var i=0;i<es.length;i++){ if(es[i]==='.'||es[i]==='..') continue; var p=d+'/'+es[i]; var st=M.FS.stat(p); if(M.FS.isDir(st.mode)) walk(p); else if(/\\.42\\.1\\.gcode$/.test(es[i])) out=p; } } walk('/tmp'); if(!out) return 'none'; var b=M.FS.readFile(out); var s=''; for (var i=0;i<Math.min(b.length, 200000);i+=8192) s+=String.fromCharCode.apply(null,b.subarray(i,i+8192)); var m=s.match(/G1 X([\\d.]+) Y([\\d.]+)[^\\n]*; move to first perimeter point/); return JSON.stringify({path:out, bytes:b.length, first:m?m[1]+','+m[2]:''}); } catch(e){ return 'err '+e; } })()`, evalName: "plate1" },
    ],
    check: (ctx) => {
      let p1 = {}; try { p1 = JSON.parse(ctx.evals.plate1 || "{}"); } catch {}
      return {
        twoPlates: hasLog(ctx, /add_instance: plate 1 /) && hasLog(ctx, /add_instance: plate 0 /),
        sliceAll: hasLog(ctx, /slicing all, plate 0 finished, start next slice/) && hasLog(ctx, /on_process_completed:finished, reload print soon/),
        plate0Gcode: hasLog(ctx, /Blood G-code exported .*\.42\.0\.gcode \(257900 bytes/),
        plate1Gcode: hasLog(ctx, /Blood G-code exported .*\.42\.1\.gcode \(246820 bytes/),
        plate1Local: (() => { const m = (p1.first || "").match(/^([\d.]+),([\d.]+)$/); if (!m) return false; const x = Number(m[1]), y = Number(m[2]); return x > 0 && x < 220 && y > 0 && y < 220; })(),
        bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        screenshots: ctx.shots.length >= 5 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-language-switch",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { shot: "before-en.png" },
      { eval: "JSON.stringify((window.__WX_TEXT__||[]).slice(-600))", evalName: "textBefore" },
      // hamburger menu -> Preferences -> Language -> Deutsch -> OK -> confirm OK
      { click: [110, 51] }, { sleep: 1200 },
      { click: [85, 18] }, { sleep: 800 },
      { click: [110, 96] }, { sleep: 2500 },
      { shot: "prefs-en.png" },
      { click: [690, 148] }, { sleep: 1200 },
      { click: [680, 433] }, { sleep: 1500 },
      { shot: "confirm-de.png" },
      { click: [710, 413] },
      { waitState: "(function(){var a=window.__WX_TEXT__||[];return a.lastIndexOf('Vorschau')>a.lastIndexOf('Prepare');})()", timeout: 60 },
      { sleep: 3000 },
      { shot: "after-de.png" },
      { eval: "JSON.stringify((window.__WX_TEXT__||[]).slice(-1500))", evalName: "textAfterDe" },
      { eval: "JSON.stringify({lang: (function(){try{return Module.FS.readFile('/home/web_user/.OrcaSlicer/OrcaSlicer.conf',{encoding:'utf8'}).match(/\"language\": \"([^\"]*)\"/)[1];}catch(e){return 'ERR '+e;}})()})", evalName: "confAfterDe" },
      { probe: true },
      // switch back to English: Preferences -> Language -> English -> OK -> confirm OK
      { click: [110, 51] }, { sleep: 1200 },
      { click: [85, 18] }, { sleep: 800 },
      { click: [110, 96] }, { sleep: 2500 },
      { shot: "prefs-de.png" },
      { click: [690, 148] }, { sleep: 1200 },
      { click: [680, 349] }, { sleep: 1500 },
      { shot: "confirm-en.png" },
      { click: [710, 413] },
      { waitState: "(function(){var a=window.__WX_TEXT__||[];return a.lastIndexOf('Prepare')>a.lastIndexOf('Vorschau');})()", timeout: 60 },
      { sleep: 3000 },
      { shot: "after-en.png" },
      { eval: "JSON.stringify((window.__WX_TEXT__||[]).slice(-1500))", evalName: "textAfterEn" },
      { eval: "JSON.stringify({lang: (function(){try{return Module.FS.readFile('/home/web_user/.OrcaSlicer/OrcaSlicer.conf',{encoding:'utf8'}).match(/\"language\": \"([^\"]*)\"/)[1];}catch(e){return 'ERR '+e;}})()})", evalName: "confAfterEn" },
      // recreate_GUI starts a fresh project (the ST build has no backup worker thread, so the restore
      // finds no backup): reopen cube20__standard.3mf, then slice + export, G-code identical to mt.
      // The rebuilt frame's preset apply leaves one pending preset diff (sparse infill pattern), so
      // Cmd+O asks "Load project: unsaved changes" first: Discard, then the file picker opens.
      { key: { key: "O", code: "KeyO", keyCode: 79, mods: ["meta"] } }, { sleep: 1500 },
      { shot: "unsaved.png" },
      { click: [735, 598] }, { sleep: 1500 },
      { pickFile: path.join(HOME, ".capy/work/orcaslicer-oracle/golden/cube20__standard.3mf"), timeout: 15 }, { sleep: 4000 },
      { shot: "reopened.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported.gcode" } },
      { probe: true },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported.gcode"] || {};
      const tBefore = ctx.evals.textBefore || "";
      const tDe = ctx.evals.textAfterDe || "";
      const tEn = ctx.evals.textAfterEn || "";
      const confDe = ctx.evals.confAfterDe || "";
      const confEn = ctx.evals.confAfterEn || "";
      return {
        recreateDone: hasLog(ctx, /recreate_GUI exit/),
        germanLabels: /Vorschau|Einstellungen|Druckbett|Datei/.test(tDe),
        englishBefore: /Prepare|Preview|File/.test(tBefore),
        confDe: /de_DE/.test(confDe),
        backToEnglish: tEn.lastIndexOf('Prepare') > tEn.lastIndexOf('Vorschau') && /en_GB|en_US/.test(confEn),
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        exportedBytes: g.bytes === EXPECT.standardBytes,
        exportedShaMatchesMt: g.sha256 === EXPECT.standardSha,
        screenshots: ctx.shots.length >= 6 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    // BORC-82: OrcaSlicer.conf + user presets persist across page loads via IndexedDB
    // (borca-state-v1). One persistent Chrome profile, five loads:
    //   load 1  fresh profile, no saved state -> start-up.js seeds the default conf (Creality
    //           Ender-3 V3 SE 0.4, en_GB, no region, no user presets); region set via
    //           Help -> Setup Wizard (Europe, firstguide.finish=true)
    //   load 2  restored (region Europe, wizard completed); printer via printer-gear wizard
    //           (Generic Belt Printer -> MyBeltPrinter 0.4 nozzle), filament Generic PETG,
    //           process edited to 0.3 and saved as user preset "BORC82 Test Preset",
    //           language Deutsch (recreate_GUI), cube20__standard.3mf opened (recent files)
    //   load 3  all choices restored (conf + user preset files + German UI + recent list)
    //   load 4  reload again: stable
    //   load 5  __BORCA_PERSIST__.clear() + reload: back to the first-run default
    name: "gui-persistence",
    conf: false,
    actions: [
      // ---- load 1: fresh profile -> default conf seeded by start-up.js ----
      { waitState: "document.title.indexOf('Untitled - OrcaSlicer')>=0", timeout: 40 }, { sleep: 2500 },
      { eval: confEval, evalName: "conf1" },
      { eval: persistEval, evalName: "persist1" },
      { shot: "load1-default.png" },
      // region: hamburger -> Help -> Setup Wizard (Welcome page 1) -> Get Started -> Europe -> Next -> Next -> Finish
      { click: [85, 18] }, { sleep: 1200 },
      { click: [110, 231] }, { sleep: 1200 },
      { click: [300, 258] },
      { waitState: wizardWait("#StartBtn"), timeout: 45 },
      { sleep: 1200 }, { shot: "wizard-welcome.png" },
      { clickEval: wizardClickEval("#StartBtn") }, { sleep: 2500 },
      { waitState: wizardWait(".RegionItem"), timeout: 45 },
      { sleep: 1200 }, { shot: "wizard-region.png" },
      { clickEval: wizardClickEval(".RegionItem[region='Europe']") }, { sleep: 1000 },
      { clickEval: wizardClickEval("#AcceptBtn") }, { sleep: 2500 },
      { clickEval: wizardClickEval("#AcceptBtn") }, { sleep: 2500 },
      { clickEval: wizardClickEval("#AcceptBtn") },
      { waitState: wizardGone, timeout: 30 },
      { sleep: 2500 }, { shot: "after-region.png" },
      { eval: confEval, evalName: "conf1b" },
      { waitState: persistIdle, timeout: 15 },
      { eval: persistEval, evalName: "persist1b" },
      // recent files: Prepare tab (leave the homepage frame) -> Cmd+O -> pick cube20__standard.3mf
      // (no unsaved changes yet) -> the project loads and is added to recent_projects; its
      // Uploads/ copy is persisted too
      { click: [110, 51] }, { sleep: 1500 },
      { key: { key: "O", code: "KeyO", keyCode: 79, mods: ["meta"] } }, { sleep: 1500 },
      { pickFile: path.join(HOME, ".capy/work/orcaslicer-oracle/golden/cube20__standard.3mf"), timeout: 15 }, { sleep: 4500 },
      { shot: "opened.png" },
      { eval: confEval, evalName: "conf1c" },
      { waitState: persistIdle, timeout: 15 },
      { eval: persistEval, evalName: "persist1c" },
      // ---- load 2: region + wizard completion + recent file restored ----
      { reload: true },
      { waitState: "document.title.indexOf(' - OrcaSlicer')>=0", timeout: 40 }, { sleep: 2500 },
      { eval: confEval, evalName: "conf2" },
      { eval: persistEval, evalName: "persist2" },
      { eval: homeEval, evalName: "home2" },
      { shot: "load2-restored.png" },
      // printer: Prepare -> printer settings gear -> Setup Wizard printer selection -> first
      // PrinterBlock (Custom/Generic Belt Printer) -> Confirm
      { click: [110, 51] }, { sleep: 2000 },
      { click: [370, 100] },
      { waitState: wizardWait(".PrinterBlock"), timeout: 45 },
      { sleep: 1500 }, { shot: "wizard-printers.png" },
      { clickEval: wizardClickEval(".PrinterBlock") }, { sleep: 1200 },
      { clickEval: wizardClickEval("#AcceptBtn") },
      { waitState: wizardGone, timeout: 30 },
      // the wizard's apply_config reloads the presets and selects the new printer's defaults
      { waitState: "(window.__WX_TEXT__||[]).some(function(t){return /@MyBeltPrinter/.test(t);})", timeout: 30 },
      { sleep: 2000 }, { shot: "after-printer.png" },
      // filament: dropdown -> Generic submenu -> Generic PETG (the Generic Belt Printer panel has
      // an extra Nozzle row, so the Filament combo sits at y=296; the submenu lists Generic PLA,
      // Generic PLA High Speed, Generic PLA Matte, Generic PLA Silk, Generic PETG at y=479, ...)
      { click: [100, 296] }, { sleep: 1500 },
      { move: [100, 359] }, { sleep: 1200 }, { shot: "filament-sub.png" },
      { click: [420, 479] }, { sleep: 2000 }, { shot: "after-filament.png" },
      // process: Layer height 0.3 -> save-preset icon -> name "BORC82 Test Preset" -> OK
      // (the Save preset dialog opens below the Process combo: name field y=500, OK y=625)
      { click: [300, 477] }, { sleep: 800 },
      { key: { key: "a", mods: ["meta"] } }, { sleep: 300 },
      { type: "0.3" }, { sleep: 500 },
      { key: { key: "Enter" } }, { sleep: 1200 },
      { click: [332, 373] },
      { waitState: "(window.__WX_TEXT__||[]).some(function(t){return /Save Process as/.test(t);})", timeout: 20 },
      { sleep: 600 }, { shot: "preset-dialog.png" },
      { click: [200, 500] }, { sleep: 500 },
      { key: { key: "a", mods: ["meta"] } }, { sleep: 300 },
      { type: "BORC82 Test Preset" }, { sleep: 800 },
      { click: [230, 625] }, { sleep: 3000 }, { shot: "after-preset.png" },
      // language: Prepare -> hamburger -> Preferences -> Language -> Deutsch -> confirm OK
      { click: [110, 51] }, { sleep: 1200 },
      { click: [85, 18] }, { sleep: 800 },
      { click: [110, 96] }, { sleep: 2500 },
      { click: [690, 148] }, { sleep: 1200 },
      { click: [680, 433] },
      // the open project has unsaved changes: "Would you like to save before continuing?" -> No
      { waitState: "(window.__WX_TEXT__||[]).some(function(t){return /unsaved changes/.test(t);})", timeout: 20 },
      { sleep: 500 }, { shot: "save-prompt.png" },
      { click: [795, 413] },
      { waitState: "(window.__WX_TEXT__||[]).some(function(t){return /Switching languages/.test(t);})", timeout: 20 },
      { sleep: 500 }, { shot: "confirm-de.png" },
      { click: [710, 413] },
      { waitState: "(function(){var a=window.__WX_TEXT__||[];return a.lastIndexOf('Vorschau')>a.lastIndexOf('Prepare');})()", timeout: 60 },
      { sleep: 3000 }, { shot: "after-language.png" },
      { eval: confEval, evalName: "conf2b" },
      { eval: userFilesEval, evalName: "userFiles2b" },
      { waitState: persistIdle, timeout: 15 },
      { eval: persistEval, evalName: "persist2b" },
      // ---- load 3: all choices restored ----
      { reload: true },
      { waitState: "document.title.indexOf(' - OrcaSlicer')>=0", timeout: 40 }, { sleep: 2500 },
      { eval: confEval, evalName: "conf3" },
      { eval: userFilesEval, evalName: "userFiles3" },
      { eval: persistEval, evalName: "persist3" },
      { eval: homeEval, evalName: "home3" },
      { shot: "load3-restored.png" },
      { click: [110, 51] }, { sleep: 2000 }, { shot: "load3-prepare.png" },
      { eval: "JSON.stringify((window.__WX_TEXT__||[]).slice(-700))", evalName: "text3" },
      // ---- load 4: reload again, stable ----
      { reload: true },
      { waitState: "document.title.indexOf(' - OrcaSlicer')>=0", timeout: 40 }, { sleep: 2500 },
      { eval: confEval, evalName: "conf4" },
      { eval: persistEval, evalName: "persist4" },
      // ---- load 5: clear the saved state -> reload -> first-run default ----
      { eval: "window.__BORCA_PERSIST__.clear().then(function(ok){ return JSON.stringify({ ok: ok, stats: window.__BORCA_PERSIST__.stats }); })", evalName: "clear" },
      { sleep: 500 },
      { reload: true },
      { waitState: "document.title.indexOf('Untitled - OrcaSlicer')>=0", timeout: 40 }, { sleep: 2500 },
      { eval: confEval, evalName: "conf5" },
      { eval: userFilesEval, evalName: "userFiles5" },
      { eval: persistEval, evalName: "persist5" },
      { shot: "load5-reset.png" },
    ],
    check: (ctx) => {
      const c1 = parseConf(ctx.evals.conf1), c1b = parseConf(ctx.evals.conf1b), c1c = parseConf(ctx.evals.conf1c);
      const c2 = parseConf(ctx.evals.conf2), c2b = parseConf(ctx.evals.conf2b), c3 = parseConf(ctx.evals.conf3);
      const c4 = parseConf(ctx.evals.conf4), c5 = parseConf(ctx.evals.conf5);
      const p1 = parseJson(ctx.evals.persist1, {}), p1b = parseJson(ctx.evals.persist1b, {});
      const p1c = parseJson(ctx.evals.persist1c, {}), p2 = parseJson(ctx.evals.persist2, {});
      const p2b = parseJson(ctx.evals.persist2b, {}), p3 = parseJson(ctx.evals.persist3, {});
      const p4 = parseJson(ctx.evals.persist4, {}), p5 = parseJson(ctx.evals.persist5, {});
      const u2b = parseJson(ctx.evals.userFiles2b, []), u3 = parseJson(ctx.evals.userFiles3, []), u5 = parseJson(ctx.evals.userFiles5, []);
      const home2 = parseJson(ctx.evals.home2, {}), home3 = parseJson(ctx.evals.home3, {});
      const text3 = ctx.evals.text3 || "";
      const clearRes = parseJson(ctx.evals.clear, {});
      const st = (p) => (p && p.stats) || {};
      // the selected printer's entry in orca_presets (the per-printer selection snapshot)
      const sel = (c) => ((c.orca_presets || []).find((x) => x.machine === (c.presets && c.presets.machine)) || {});
      const hasPreset = (u) => u.some((x) => x.indexOf("default/process/BORC82 Test Preset.json:") === 0) && u.some((x) => x.indexOf("default/process/BORC82 Test Preset.info:") === 0);
      const hasUpload = (u) => u.some((x) => x.indexOf("Uploads/cube20__standard.3mf:") === 0);
      const recent = (c) => JSON.stringify(c.recent_projects || {});
      const isDefault = (c) => c.app && c.app.language === "en_GB" && !c.app.region && c.presets && c.presets.machine === "Creality Ender-3 V3 SE 0.4 nozzle" && sel(c).process === "0.20mm Standard @Creality Ender3V3SE 0.4" && !c.recent_projects && !c.firstguide;
      return {
        // load 1: fresh profile -> default conf, nothing restored
        freshDefaultConf: isDefault(c1) && st(p1).restoredFiles === 0,
        regionWizardApplied: c1b.app && c1b.app.region === "Europe" && c1b.firstguide && c1b.firstguide.finish === true,
        snapshotSaved: st(p1b).state === "saved" && st(p1b).snapshots >= 1 && st(p1b).errors === 0,
        recentRecorded: /cube20__standard\.3mf/.test(recent(c1c)) && st(p1c).state === "saved" && st(p1c).errors === 0,
        // load 2: region + wizard completion + recent file restored
        restoredRegion: st(p2).state === "restored" && st(p2).restoredFiles >= 2 && st(p2).restoredBytes > 0 && st(p2).errors === 0,
        conf2Region: c2.app && c2.app.region === "Europe" && c2.firstguide && c2.firstguide.finish === true && c2.app.language === "en_GB" && /cube20__standard\.3mf/.test(recent(c2)),
        recentOnHome2: /cube20__standard\.3mf/.test(home2.text || "") && !/File is missing/.test(home2.text || ""),
        // load 2 changes
        printerChanged: c2b.presets && c2b.presets.machine === "MyBeltPrinter 0.4 nozzle" && sel(c2b).machine === "MyBeltPrinter 0.4 nozzle",
        filamentChanged: /Generic PETG/.test(sel(c2b).filament || "") && (c2b.filaments || []).some((f) => /Generic PETG/.test(f)),
        processPresetSaved: sel(c2b).process === "BORC82 Test Preset" && hasPreset(u2b),
        languageChanged: c2b.app && c2b.app.language === "de_DE",
        regionKept: c2b.app && c2b.app.region === "Europe",
        snapshotAfterChanges: st(p2b).state === "restored" && st(p2b).snapshots >= 1 && st(p2b).errors === 0,
        // load 3: everything restored
        restoredAll: st(p3).state === "restored" && st(p3).restoredFiles >= 4 && st(p3).errors === 0,
        conf3All: c3.presets && c3.presets.machine === "MyBeltPrinter 0.4 nozzle" && /Generic PETG/.test(sel(c3).filament || "") && sel(c3).process === "BORC82 Test Preset" && c3.app.language === "de_DE" && c3.app.region === "Europe" && /cube20__standard\.3mf/.test(recent(c3)),
        userPresetRestored: hasPreset(u3) && hasUpload(u3),
        uiRestored: /Vorschau|Vorbereiten/.test(text3) && /Generic Belt Printer/.test(text3) && /Generic PETG/.test(text3) && /BORC82 Test Preset/.test(text3),
        recentOnHome: /cube20__standard\.3mf/.test(home3.text || "") && !/File is missing/.test(home3.text || ""),
        // load 4: stable
        stableReload: st(p4).state === "restored" && st(p4).restoredFiles >= 4 && c4.presets && c4.presets.machine === "MyBeltPrinter 0.4 nozzle" && sel(c4).process === "BORC82 Test Preset" && c4.app.language === "de_DE" && c4.app.region === "Europe",
        // load 5: cleared -> first-run default
        clearOk: clearRes.ok === true,
        resetToDefault: st(p5).restoredFiles === 0 && isDefault(c5) && u5.length === 0,
        screenshots: ctx.shots.length >= 8 && ctx.shots.every((s) => s.png && s.bytes > 5000),
        noFallback: noFallback(ctx),
      };
    },
  },
  {
    name: "gui-ironing",
    args: ["/orca/resources/handy_models/cube20__ironing.3mf"],
    inject: { "/orca/resources/handy_models/cube20__ironing.3mf": path.join(root, "parity/fixtures/cube20__ironing.3mf") },
    actions: [
      { waitState: "document.title.indexOf('cube20__ironing')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "ironing-sliced.png" },
      { click: [250, 51] }, { sleep: 2000 }, { shot: "ironing-preview.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-ironing.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-ironing.gcode"] || {};
      let text = "";
      try { text = fs.readFileSync(g.file, "utf8"); } catch {}
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        hasIroningType: text.includes(";TYPE:Ironing"),
        hasIroningWidth: text.includes(";WIDTH:0.40161"),
        hasIroningHeight: text.includes(";HEIGHT:0.0075"),
        hasIroningComment: /; ironing\n/.test(text),
        screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-fuzzy",
    args: ["/orca/resources/handy_models/cube20__fuzzy.3mf"],
    inject: { "/orca/resources/handy_models/cube20__fuzzy.3mf": path.join(root, "parity/fixtures/cube20__fuzzy.3mf") },
    actions: [
      { waitState: "document.title.indexOf('cube20__fuzzy')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 60 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "fuzzy-sliced.png" },
      { click: [250, 51] }, { sleep: 2000 }, { shot: "fuzzy-preview.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-fuzzy.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-fuzzy.gcode"] || {};
      let text = "";
      try { text = fs.readFileSync(g.file, "utf8"); } catch {}
      let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, feat = "";
      for (const line of text.split("\n")) {
        if (line.startsWith(";TYPE:")) { feat = line.slice(6).trim(); continue; }
        if (feat !== "Outer wall" || !line.startsWith("G1 ")) continue;
        const mx = /(?:^|\s)X(-?[\d.]+)/.exec(line), my = /(?:^|\s)Y(-?[\d.]+)/.exec(line);
        if (mx) { const v = parseFloat(mx[1]); if (v < minx) minx = v; if (v > maxx) maxx = v; }
        if (my) { const v = parseFloat(my[1]); if (v < miny) miny = v; if (v > maxy) maxy = v; }
      }
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        fuzzyOuterWall: minx < 20.0 && maxx > 40.0 && miny < 20.0 && maxy > 40.0,
        noIroning: !text.includes(";TYPE:Ironing"),
        screenshots: ctx.shots.length >= 2 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-variable-layer-height",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [570, 530] }, { sleep: 1000 },
      { click: [722, 88] }, { sleep: 2000 },
      { move: [900, 300] }, { sleep: 800 },
      { shot: "vlh-open.png" },
      { drag: { from: [570, 530], to: [570, 560], steps: 10, stepMs: 40 } }, { sleep: 1500 },
      { shot: "vlh-painted.png" },
      { click: [1035, 236] }, { sleep: 1500 },
      { shot: "vlh-done.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-vlh.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-vlh.gcode"] || {};
      let text = "";
      try { text = fs.readFileSync(g.file, "utf8"); } catch {}
      const m = text.match(/; total layer number: (\d+)/);
      const layers = m ? Number(m[1]) : 0;
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        exportedBytesDiffer: g.bytes > 0 && g.bytes !== EXPECT.standardBytes,
        layerCountChanged: layers > 0 && layers !== 100,
        screenshots: ctx.shots.length >= 4 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    name: "gui-seam-paint",
    args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 30 }, { sleep: 1500 },
      { click: [570, 530] }, { sleep: 1000 },
      { click: [978, 88] }, { sleep: 2000 },
      { move: [900, 300] }, { sleep: 600 },
      { shot: "seam-open.png" },
      { drag: { from: [560, 520], to: [590, 545], steps: 12, stepMs: 40 } }, { sleep: 1500 },
      { shot: "seam-painted.png" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 45 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 30 }, { sleep: 2500 },
      { shot: "sliced.png" },
      { click: [1140, 51] }, { waitLog: "wx download", timeout: 20 }, { sleep: 1200 },
      { readMemfsDir: { dir: "/home/web_user/Downloads", out: "exported-seam.gcode" } },
    ],
    check: (ctx) => {
      const g = ctx.memfs["exported-seam.gcode"] || {};
      let text = "";
      try { text = fs.readFileSync(g.file, "utf8"); } catch {}
      const outerCount = (text.match(/;TYPE:Outer wall/g) || []).length;
      const legacyCount = (text.match(/G1 X20\.23 Y20\.23[^\n]*\n;TYPE:Outer wall/g) || []).length;
      return {
        bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx),
        exportedBytesDiffer: g.bytes > 0 && g.bytes !== EXPECT.standardBytes,
        seamMoved: outerCount > 0 && legacyCount < outerCount,
        screenshots: ctx.shots.length >= 3 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    // BORC-88 hover bug: hovering a toolbar button in Prepare shows the wxTipWindow tooltip and
    // the 3D viewport goes black (the overlay-only frame reuses the cached scene texture, which
    // is black in WebGL2). For each toolbar button: hover 900 ms -> viewport must stay bright
    // (mean luminance vs baseline) and the tooltip must be visible (dark box + bright text in
    // the band below the button); move away -> viewport recovers and the tooltip disappears.
    name: "gui-tooltip-hover",
    actions: [
      { sleep: 2500 }, { click: [110, 51] }, { sleep: 3500 },
      { shot: "baseline.png" },
      ...HOVER_BUTTONS.flatMap(([x, y]) => [
        { move: [x, y] }, { sleep: 900 }, { shot: `hover-${x}-${y}.png` },
        { move: [200, 500] }, { sleep: 1200 }, { shot: `away-${x}-${y}.png` },
      ]),
    ],
    check: (ctx) => {
      const img = (name) => { try { return decodePng(fs.readFileSync(path.join(ctx.scOut, name))); } catch { return null; } };
      const baseImg = img("baseline.png");
      const baseVp = baseImg ? regionStats(baseImg, ...VIEWPORT) : null;
      const details = {};
      // The 3D viewport is dark in this build (black background, mean ~12; the grid, labels and icons give brightFrac ~0.026),
      // so the hover bug is checked relative to the baseline: the viewport must keep its brightness and bright content.
      const baseOk = !!baseVp && baseVp.brightFrac > 0.01;
      let hoverNotBlack = baseOk;
      let tooltipVisible = true, recovered = true, tooltipGone = true;
      for (const [x, y] of HOVER_BUTTONS) {
        const hImg = img(`hover-${x}-${y}.png`), aImg = img(`away-${x}-${y}.png`);
        const band = tooltipBand(x, y);
        const hVp = hImg ? regionStats(hImg, ...VIEWPORT) : null;
        const aVp = aImg ? regionStats(aImg, ...VIEWPORT) : null;
        const hTip = hImg ? tooltipDetect(hImg, x, y) : null;
        const aTip = aImg ? tooltipDetect(aImg, x, y) : null;
        const notBlack = !!hVp && !!baseVp && hVp.mean >= 0.9 * baseVp.mean && hVp.brightFrac >= 0.8 * baseVp.brightFrac;
        const tip = !!hTip && hTip.visible;
        const rec = !!aVp && !!baseVp && aVp.mean >= 0.9 * baseVp.mean && aVp.brightFrac >= 0.8 * baseVp.brightFrac;
        const gone = !!aTip && !aTip.visible;
        details[`${x},${y}`] = { hoverVpMean: hVp && hVp.mean, hoverVpDark: hVp && hVp.darkFrac, tooltipDark: hTip && hTip.dark, tooltipBright: hTip && hTip.bright, tooltipBox: hTip ? hTip.w + "x" + hTip.h : "", awayVpMean: aVp && aVp.mean, awayTooltipBright: aTip && aTip.bright, notBlack, tip, rec, gone };
        hoverNotBlack = hoverNotBlack && notBlack;
        tooltipVisible = tooltipVisible && tip;
        recovered = recovered && rec;
        tooltipGone = tooltipGone && gone;
      }
      ctx.evals.hoverDetails = JSON.stringify(details);
      const hMeans = HOVER_BUTTONS.map(([x, y]) => details[`${x},${y}`].hoverVpMean).filter((v) => typeof v === "number");
      const aMeans = HOVER_BUTTONS.map(([x, y]) => details[`${x},${y}`].awayVpMean).filter((v) => typeof v === "number");
      return {
        baselineViewport: baseOk,
        hoverNotBlack,
        tooltipVisible,
        recovered,
        tooltipGone,
        baselineMean: baseVp ? baseVp.mean : 0,
        hoverMeanMin: hMeans.length ? Math.min(...hMeans) : 0,
        awayMeanMin: aMeans.length ? Math.min(...aMeans) : 0,
        screenshots: ctx.shots.length >= 11 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
  {
    // Short stress loop: open 3MF -> slice -> preview -> export -> clone/undo/redo x2 ->
    // language switch de/en -> hover, repeated twice. Fails on any wasm trap, renderer crash or
    // browser console error; reports wasm heap, JS heap, Blood memory and Chrome RSS growth.
    name: "gui-stress",
    strictConsole: true,
    actions: [
      { sleep: 2500 },
      ...Array.from({ length: 2 }, (_, i) => [
        { click: [110, 51] }, { sleep: 1200 },
        { drop: { name: "cube20__standard.3mf", file: path.join(HOME, ".capy/work/orcaslicer-oracle/golden/cube20__standard.3mf"), x: 640, y: 400 } },
        { waitText: { re: "unsaved changes", timeout: 4, click: [735, 598] } },
        { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 60 }, { sleep: 2000 },
        { shot: `iter${i}-opened.png` },
        { rss: `mem${i}-open` },
        { markLog: true },
        { click: [975, 51] },
        { waitLogAfter: "process_blood: Blood slice applied", timeout: 90 },
        { waitLogAfter: "export_gcode_blood: Blood G-code exported", timeout: 60 }, { sleep: 2000 },
        { shot: `iter${i}-sliced.png` },
        { click: [250, 51] }, { sleep: 2000 }, { click: [700, 692] }, { sleep: 1200 }, { shot: `iter${i}-preview.png` },
        { click: [110, 51] }, { sleep: 1500 },
        { markLog: true },
        { click: [1140, 51] }, { waitLogAfter: "wx download", timeout: 30 }, { sleep: 1200 },
        { rss: `mem${i}-export` },
        // undo/redo x2: select cube -> Clone (Cmd+K) -> OK -> Undo -> Redo -> Undo -> Redo
        { click: [570, 530] }, { sleep: 800 },
        { key: { key: "K", code: "KeyK", keyCode: 75, mods: ["meta"] } }, { sleep: 1200 },
        { click: [635, 287] }, { sleep: 2200 },
        { key: { key: "Z", code: "KeyZ", keyCode: 90, mods: ["meta"] } }, { sleep: 1200 },
        { key: { key: "Y", code: "KeyY", keyCode: 89, mods: ["meta"] } }, { sleep: 1200 },
        { key: { key: "Z", code: "KeyZ", keyCode: 90, mods: ["meta"] } }, { sleep: 1200 },
        { key: { key: "Y", code: "KeyY", keyCode: 89, mods: ["meta"] } }, { sleep: 1200 },
        { shot: `iter${i}-undoredo.png` },
        // language switch de -> en (recreate_GUI starts a fresh project)
        { click: [110, 51] }, { sleep: 1000 },
        { click: [85, 18] }, { sleep: 800 },
        { click: [110, 96] }, { sleep: 2500 },
        { click: [690, 148] }, { sleep: 1200 },
        { click: [680, 433] }, { sleep: 1500 },
        { clickIfText: { re: "unsaved changes", click: [795, 413] } }, { sleep: 800 },
        { click: [710, 413] },
        { waitState: "(function(){var a=window.__WX_TEXT__||[];return a.lastIndexOf('Vorschau')>a.lastIndexOf('Prepare');})()", timeout: 90 },
        { sleep: 2500 }, { shot: `iter${i}-de.png` },
        { eval: "JSON.stringify((window.__WX_TEXT__||[]).slice(-1200))", evalName: `deText${i}` },
        { click: [110, 51] }, { sleep: 1200 },
        { click: [85, 18] }, { sleep: 800 },
        { click: [110, 96] }, { sleep: 2500 },
        { click: [690, 148] }, { sleep: 1200 },
        { click: [680, 349] }, { sleep: 1500 },
        { click: [710, 413] },
        { waitState: "(function(){var a=window.__WX_TEXT__||[];return a.lastIndexOf('Prepare')>a.lastIndexOf('Vorschau');})()", timeout: 90 },
        { sleep: 2500 }, { shot: `iter${i}-en.png` },
        { eval: "JSON.stringify((window.__WX_TEXT__||[]).slice(-1200))", evalName: `enText${i}` },
        // hover toolbar button -> tooltip; viewport must not go black
        { click: [110, 51] }, { sleep: 1200 },
        { move: [535, 88] }, { sleep: 900 }, { shot: `iter${i}-hover.png` },
        { move: [200, 500] }, { sleep: 1200 }, { shot: `iter${i}-away.png` },
        { rss: `mem${i}-end` },
      ]).flat(),
    ],
    check: (ctx) => {
      const img = (name) => { try { return decodePng(fs.readFileSync(path.join(ctx.scOut, name))); } catch { return null; } };
      let hoverNotBlack = true;
      for (let i = 0; i < 2; i++) {
        const h = img(`iter${i}-hover.png`), a = img(`iter${i}-away.png`);
        const hv = h ? regionStats(h, ...VIEWPORT) : null, av = a ? regionStats(a, ...VIEWPORT) : null;
        if (!hv || !av || hv.mean < 0.9 * av.mean || hv.brightFrac < 0.8 * av.brightFrac) hoverNotBlack = false;
      }
      const m0 = ctx.evals["mem0-open"] || {}, m0e = ctx.evals["mem0-end"] || {};
      const m1 = ctx.evals["mem1-open"] || {}, m1e = ctx.evals["mem1-end"] || {};
      const mb = (v) => Math.round((v || 0) / 1048576 * 10) / 10;
      const growth = (k) => mb((m1e[k] || 0) - (m0[k] || 0));
      const growth0 = (k) => mb((m0e[k] || 0) - (m0[k] || 0));
      const growth1 = (k) => mb((m1e[k] || 0) - (m1[k] || 0));
      const de0 = ctx.evals.deText0 || "", en0 = ctx.evals.enText0 || "";
      const de1 = ctx.evals.deText1 || "", en1 = ctx.evals.enText1 || "";
      const trapLog = ctx.logs.filter((l) => FATAL_RE.test(l));
      return {
        slices: ctx.logs.filter((l) => /process_blood: Blood slice applied .*error=0\) -> no C\+\+ fallback/.test(l)).length >= 2,
        exports: ctx.logs.filter((l) => /wx download/.test(l)).length >= 2,
        undoRedo: hasLog(ctx, /snapshot taken: Selection-clone/) && hasLog(ctx, /snapshot taken: Remove selected from list/) && hasLog(ctx, /snapshot taken: Add selected to list/),
        languageSwitched: hasLog(ctx, /recreate_GUI exit/) && /Vorschau|Einstellungen|Druckbett|Datei/.test(de0) && /Prepare|Preview/.test(en0) && /Vorschau|Einstellungen|Druckbett|Datei/.test(de1) && /Prepare|Preview/.test(en1),
        hoverViewportNotBlack: hoverNotBlack,
        noWasmTrap: trapLog.length === 0 && !ctx.errors.some((e) => FATAL_RE.test(e)),
        noRendererCrash: !ctx.crashed(),
        noConsoleErrors: ctx.errors.length === 0,
        memoryReported: !!(m0.rssBytes && m1e.rssBytes),
        rssGrowthMB: growth("rssBytes"),
        rssGrowthIter0MB: growth0("rssBytes"),
        rssGrowthIter1MB: growth1("rssBytes"),
        wasmHeapGrowthMB: growth("heap"),
        jsHeapGrowthMB: growth("jsHeap"),
        bloodGrowthMB: growth("blood"),
        screenshots: ctx.shots.length >= 12 && ctx.shots.every((s) => s.png && s.bytes > 5000),
      };
    },
  },
];

// ---------------------------------------------------------------------------
// Chromebook profile flows (--chromebook / --only <flow>)
// ---------------------------------------------------------------------------
const FLOWS = [
  {
    name: "boot", flow: true, conf: false, bootPollMs: 250,
    actions: [
      { sleep: 2500 },
      { probe: true },
      { eval: "JSON.stringify({ readyAt: (window.__BORCA_GUI__||{}).readyAt, timings: (window.__BORCA_GUI__||{}).timings, title: document.title })", evalName: "bootTiming" },
    ],
    check: (ctx) => {
      const p = ctx.lastProbe || ctx.boot || {};
      const t = ctx.bootTiming || {};
      const tm = t.timings || {};
      return {
        title: /^Untitled - OrcaSlicer$/.test(p.title || ""),
        wxRunning: !!p.wxRunning,
        ready: !!(p.gui && p.gui.ready),
        ttiMs: t.readyAt || 0,
        runtimeInitializedMs: tm.runtimeInitialized || 0,
        phases: Object.keys(tm).length,
        noFallback: noFallback(ctx),
      };
    },
  },
  {
    name: "open3mf", flow: true,
    actions: [
      { sleep: 2500 }, { click: [110, 51] }, { sleep: 2000 },
      { mark: "open-start" },
      { drop: { name: "cube20__standard.3mf", file: path.join(HOME, ".capy/work/orcaslicer-oracle/golden/cube20__standard.3mf"), x: 640, y: 400 } },
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 120 },
      { sleep: 2500 },
      { mark: "open-end" },
      { probe: true },
    ],
    check: (ctx) => ({
      opened: /cube20__standard/.test((ctx.lastProbe || ctx.boot || {}).title || ""),
      noFallback: noFallback(ctx),
    }),
  },
  {
    name: "slice", flow: true, args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 120 }, { sleep: 1500 },
      { mark: "slice-start" },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 240 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 240 },
      { sleep: 2500 },
      { mark: "slice-end" },
      { probe: true },
    ],
    check: (ctx) => ({ bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx) }),
  },
  {
    name: "preview", flow: true, args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 120 }, { sleep: 1500 },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 240 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 240 },
      { sleep: 2500 },
      { mark: "preview-start" },
      { click: [250, 51] }, { sleep: 2000 },
      { click: [700, 692] }, { sleep: 1500 },
      { mark: "preview-end" },
      { probe: true },
    ],
    check: (ctx) => ({ bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx) }),
  },
  {
    name: "export", flow: true, args: [PRELOADED_3MF],
    actions: [
      { waitState: "document.title.indexOf('cube20__standard')>=0", timeout: 120 }, { sleep: 1500 },
      { click: [975, 51] },
      { waitLog: "process_blood: Blood slice applied", timeout: 240 },
      { waitLog: "export_gcode_blood: Blood G-code exported", timeout: 240 },
      { sleep: 2500 },
      { mark: "export-start" },
      { click: [1140, 51] },
      { waitLog: "wx download", timeout: 120 },
      { sleep: 1500 },
      { mark: "export-end" },
      { probe: true },
    ],
    check: (ctx) => ({ bloodSlice: bloodSlice(ctx), bloodExport: bloodExport(ctx), noFallback: noFallback(ctx) }),
  },
];

function printChromebookTable(rows) {
  const pad = (s, n) => String(s).padEnd(n);
  const padL = (s, n) => String(s).padStart(n);
  const lines = [];
  lines.push("");
  lines.push("CHROMEBOOK PROFILE — main-thread long tasks (CPU throttle; boot at 1x and 20x)");
  lines.push(pad("flow", 10) + padL("thr", 5) + padL("TTI ms", 9) + padL("longest", 9) + padL("blocked", 9) + padL("longtask", 9) + padL(">2s", 5) + padL("errs", 6) + "  status");
  for (const { flow, throttle, r } of rows) {
    const o = (r.perf && r.perf.overall) || {};
    lines.push(pad(flow, 10) + padL(throttle + "x", 5) + padL(r.bootTiming && r.bootTiming.readyAt != null ? r.bootTiming.readyAt : "-", 9) + padL(o.longestMs ?? "-", 9) + padL(o.blockedMs ?? "-", 9) + padL(o.totalMs ?? "-", 9) + padL(o.over2s ?? "-", 5) + padL((r.errors || []).length, 6) + "  " + (r.ok ? "PASS" : "FAIL" + (r.failedWait ? " (" + r.failedWait + ")" : "")));
  }
  const phaseRows = [];
  for (const { flow, throttle, r } of rows) {
    const ph = (r.perf && r.perf.phases) || {};
    for (const [name, st] of Object.entries(ph)) phaseRows.push({ flow: flow + ":" + name, throttle, st });
  }
  if (phaseRows.length) {
    lines.push("");
    lines.push("PHASES — longest task / blocked time per phase");
    lines.push(pad("phase", 22) + padL("thr", 5) + padL("longest", 9) + padL("blocked", 9) + padL("longtask", 9) + padL(">2s", 5));
    for (const { flow, throttle, st } of phaseRows) lines.push(pad(flow, 22) + padL(throttle + "x", 5) + padL(st.longestMs, 9) + padL(st.blockedMs, 9) + padL(st.totalMs, 9) + padL(st.over2s, 5));
  }
  const topRows = [];
  for (const { flow, throttle, r } of rows) {
    for (const t of (r.perf && r.perf.top) || []) {
      if (t.dur < 500) continue;
      topRows.push({ flow, throttle, t });
    }
  }
  if (topRows.length) {
    lines.push("");
    lines.push("TOP LONG TASKS — attribution from console lines logged during the task");
    lines.push(pad("flow", 10) + padL("thr", 5) + padL("start", 8) + padL("dur", 8) + "  during");
    for (const { flow, throttle, t } of topRows.slice(0, 24)) {
      lines.push(pad(flow, 10) + padL(throttle + "x", 5) + padL(t.start, 8) + padL(t.dur, 8) + "  " + (t.during.join(" | ") || "-") + (t.note ? " [" + t.note + "]" : ""));
    }
  }
  const bootRows = rows.filter(({ flow }) => flow === "boot");
  if (bootRows.length) {
    const phases = ["decoderReady", "jsReady", "wasmReady", "dataReady", "lazyReady", "lazyIdbReady", "splitReady", "persistReady", "runtimeInitialized"];
    lines.push("");
    lines.push("BOOT TIMING — time-to-interactive (__BORCA_GUI__.readyAt) and loader phases");
    lines.push(pad("phase", 22) + bootRows.map(({ throttle }) => padL(throttle + "x ms", 10)).join(""));
    for (const p of phases) {
      const vals = bootRows.map(({ r }) => (r.bootTiming && r.bootTiming.timings && r.bootTiming.timings[p] != null) ? r.bootTiming.timings[p] : "-");
      if (vals.every((v) => v === "-")) continue;
      lines.push(pad(p, 22) + vals.map((v) => padL(v, 10)).join(""));
    }
    lines.push(pad("readyAt (TTI)", 22) + bootRows.map(({ r }) => padL(r.bootTiming && r.bootTiming.readyAt != null ? r.bootTiming.readyAt : "-", 10)).join(""));
    lines.push(pad("boot wall (detected)", 22) + bootRows.map(({ r }) => padL(r.bootTiming ? r.bootTiming.wallMs : "-", 10)).join(""));
  }
  console.log(lines.join("\n"));
}

const ALL = [...SCENARIOS, ...FLOWS];
const result = { harness: "tools/test_gui_file_url.mjs", file: opts.file, url: baseUrl, outDir: opts.out, startedAt: new Date().toISOString(), cpuThrottle: opts.cpuThrottle, chromebook: opts.chromebook, scenarios: {}, pass: false };
if (opts.chromebook) {
  const cbRate = opts.throttleExplicit ? opts.cpuThrottle : 20;
  const flowNames = FLOWS.map((f) => f.name);
  const onlyFlows = opts.only ? opts.only.filter((n) => flowNames.includes(n)) : null;
  const onlyScenarios = opts.only ? opts.only.filter((n) => !flowNames.includes(n)) : null;
  const rows = [];
  if (onlyScenarios && onlyScenarios.length) {
    for (const sc of SCENARIOS.filter((s) => onlyScenarios.includes(s.name))) {
      process.stderr.write(`[chromebook] ${sc.name} @${cbRate}x running…\n`);
      const runOpts = { throttle: cbRate, outSubdir: path.join(`t${cbRate}`, sc.name), secs: opts.secsExplicit ? opts.secs : Math.max(opts.secs, 300), timeoutSecs: opts.scenarioTimeoutExplicit ? opts.scenarioTimeout : Math.max(opts.scenarioTimeout, 600) };
      const r = await runScenarioWithWatchdog(sc, opts.out, runOpts);
      result.scenarios[`${sc.name}@${cbRate}x`] = r;
      process.stderr.write(`[chromebook] ${sc.name} @${cbRate}x ${r.ok ? "PASS" : "FAIL"} longest=${r.perf?.overall.longestMs ?? "?"}ms blocked=${r.perf?.overall.blockedMs ?? "?"}ms\n`);
    }
  } else {
    const flows = onlyFlows ? FLOWS.filter((f) => onlyFlows.includes(f.name)) : FLOWS;
    if (!flows.length) { console.error("no flows selected (available: " + flowNames.join(",") + ")"); process.exit(2); }
    const runs = [];
    for (const f of flows) {
      if (f.name === "boot") {
        runs.push({ flow: f, throttle: 1 });
        if (cbRate !== 1) runs.push({ flow: f, throttle: cbRate });
      } else runs.push({ flow: f, throttle: cbRate });
    }
    for (const { flow, throttle } of runs) {
      process.stderr.write(`[chromebook] ${flow.name} @${throttle}x running…\n`);
      const runOpts = { throttle, outSubdir: path.join(`t${throttle}`, flow.name), secs: opts.secsExplicit ? opts.secs : Math.max(opts.secs, 300), timeoutSecs: opts.scenarioTimeoutExplicit ? opts.scenarioTimeout : Math.max(opts.scenarioTimeout, 600) };
      const r = await runScenarioWithWatchdog(flow, opts.out, runOpts);
      result.scenarios[`${flow.name}@${throttle}x`] = r;
      rows.push({ flow: flow.name, throttle, r });
      process.stderr.write(`[chromebook] ${flow.name} @${throttle}x ${r.ok ? "PASS" : "FAIL"} longest=${r.perf?.overall.longestMs ?? "?"}ms blocked=${r.perf?.overall.blockedMs ?? "?"}ms\n`);
    }
    printChromebookTable(rows);
  }
  result.pass = Object.values(result.scenarios).every((r) => r.ok);
  result.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(opts.out, "result.json"), JSON.stringify(result, null, 2) + "\n");
  process.stderr.write(`RESULT ${result.pass ? "PASS" : "FAIL"} (${Object.values(result.scenarios).filter((r) => r.ok).length}/${Object.keys(result.scenarios).length} runs)\n`);
  process.exit(result.pass ? 0 : 1);
}
const selected = opts.only ? ALL.filter((s) => opts.only.includes(s.name)) : SCENARIOS;
if (!selected.length) { console.error("no scenarios selected (available: " + ALL.map((s) => s.name).join(",") + ")"); process.exit(2); }
for (const sc of selected) {
  process.stderr.write(`[${sc.name}] running…\n`);
  const r = await runScenarioWithWatchdog(sc, opts.out);
  result.scenarios[sc.name] = r;
  process.stderr.write(`[${sc.name}] ${r.ok ? "PASS" : "FAIL"} ${JSON.stringify(r.checks)}${r.failedWait ? " failedWait=" + r.failedWait : ""}${r.errors && r.errors.length ? " errors=" + r.errors.length : ""}${r.perf ? " longest=" + r.perf.overall.longestMs + "ms blocked=" + r.perf.overall.blockedMs + "ms" : ""}\n`);
}
result.pass = Object.values(result.scenarios).every((r) => r.ok);
result.finishedAt = new Date().toISOString();
fs.writeFileSync(path.join(opts.out, "result.json"), JSON.stringify(result, null, 2) + "\n");
process.stderr.write(`RESULT ${result.pass ? "PASS" : "FAIL"} (${Object.values(result.scenarios).filter((r) => r.ok).length}/${selected.length} scenarios)\n`);
process.exit(result.pass ? 0 : 1);
