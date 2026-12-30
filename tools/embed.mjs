#!/usr/bin/env node
// Assemble the single-file index.html:
//   - Blood wasm (Wave 1 spine) as base64 (#orca-wasm + globalThis.__ORCA_BLOOD_WASM_B64); ST embeds it
//     brotli-compressed (BORC-95, build.wasmBrBytes) and the loader decompresses it at boot
//   - OrcaSlicer Emscripten GUI (orcaslicer.js / orcaslicer.wasm / orcaslicer.data),
//     brotli-compressed and base64-embedded, decompressed in the page with the vendored
//     brotli-dec-wasm decoder and handed to the Emscripten loader via Module.wasmBinary,
//     Module.getPreloadedPackage and Module.mainScriptUrlOrBlob
//   - the loader shell (web/) and the single-file wxWebView MEMFS fallback patch
//
// Usage: node tools/embed.mjs [bloodWasm] [outHtml] [--st|--mt] [--gui-dir=DIR] [--pkg-dir=DIR] [--out=FILE] [--no-gui]
//   default    single-threaded (file://) build when W/bgui-st/orcaslicer.wasm exists: reads
//              W/bgui-st/orcaslicer.{js,wasm,data}, writes index.html + build/bundle-manifest.json,
//              plus the file://-safe wxWebView MEMFS origin patches. Falls back to the mt build when
//              W/bgui-st is absent (and no --gui-dir / ORCA_GUI_DIR was given).
//   --st       force the single-threaded (file://) build (same as the default; index.html +
//              build/bundle-manifest.json).
//   --mt       multi-threaded (launcher-only) build: read W/bgui/orcaslicer.{js,wasm,data}, default
//              output index-mt.html, manifest build/bundle-manifest-mt.json.
//   --gui-dir  Emscripten GUI build dir (default ~/.capy/work/orcaslicer-gui-nightly/w/bgui-st in ST
//              mode, ~/.capy/work/orcaslicer-gui-nightly/w/bgui in mt mode)
//   --pkg-dir  packaged build with brotli orcaslicer.{js,wasm,data} to reuse (default
//              ~/.capy/work/orcaslicer-gui-nightly/w/pkg/orca/2.6.0-dev-1, or .../w/pkg-st/orca/2.6.0-dev-1-st
//              in ST mode); falls back to compressing the raw files with node zlib brotli q11 when
//              absent or mismatched
//   --out      output HTML path (same as the second positional argument)
//   --no-gui   build the Wave 1 spine-only page (Blood probe, no GUI)
//   --lazy     ST only (default for ST): split orcaslicer.data into a small boot chunk + brotli-compressed lazy
//              chunks embedded as #orca-chunk-<id> script tags (web/loader.js decompresses them
//              into MEMFS on demand via an FS.open hook); the JS loadPackage metadata is patched
//              to the boot chunk only. Pass --no-lazy to embed the full data preload instead.
import { readFileSync, writeFileSync, statSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { brotliCompressSync, brotliDecompressSync, constants as zc } from "node:zlib";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { parseDataMeta, partition, buildChunks, loadBootImages } from "./split_data.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const flags = {};
const positional = [];
for (const a of argv) {
  if (a === "--no-gui") flags.noGui = true;
  else if (a === "--st") flags.st = true;
  else if (a === "--mt") { flags.st = false; flags.mt = true; }
  else if (a.startsWith("--gui-dir=")) flags.guiDir = a.slice("--gui-dir=".length);
  else if (a.startsWith("--pkg-dir=")) flags.pkgDir = a.slice("--pkg-dir=".length);
  else if (a.startsWith("--out=")) flags.out = a.slice("--out=".length);
  else if (a.startsWith("--manifest=")) flags.manifest = a.slice("--manifest=".length);
  else if (a === "--no-manifest") flags.noManifest = true;
  else if (a === "--lazy") flags.lazy = true;
  else if (a === "--no-lazy") flags.noLazy = true;
  else if (a.startsWith("--quality=")) flags.quality = +a.slice("--quality=".length);
  else positional.push(a);
}
const defaultBloodWasm = existsSync(join(root, "build", "orca_slicer_gui.wasm"))
  ? join(root, "build", "orca_slicer_gui.wasm")
  : existsSync(join(root, "build", "orca_slicer.wasm"))
    ? join(root, "build", "orca_slicer.wasm")
    : join(root, "build", "orca.wasm");
const guiRoot = join(os.homedir(), ".capy/work/orcaslicer-gui-nightly/w");
const guiDirMt = join(guiRoot, "bgui");
const guiDirSt = join(guiRoot, "bgui-st");
let st = flags.st;
if (flags.mt) st = false;
else if (st === undefined && !flags.guiDir && !process.env.ORCA_GUI_DIR) {
  // ST (file://) is the deliverable: prefer W/bgui-st whenever it exists.
  st = existsSync(join(guiDirSt, "orcaslicer.wasm"));
}
st = !!st;
const wasmPath = positional[0] ? resolve(positional[0]) : defaultBloodWasm;
const outPath = positional[1] ? resolve(positional[1]) : resolve(flags.out || join(root, st ? "index.html" : "index-mt.html"));
const guiDir = resolve(flags.guiDir || process.env.ORCA_GUI_DIR || (st ? guiDirSt : guiDirMt));
const pkgDir = resolve(flags.pkgDir || process.env.ORCA_PKG_DIR || join(guiRoot, st ? "pkg-st/orca/2.6.0-dev-1-st" : "pkg/orca/2.6.0-dev-1"));
// In ST mode also try the mt package dir: payloads whose raw sha256 matches (orcaslicer.data is
// identical between the mt and ST builds) reuse its smaller brotli stream instead of the cache.
const pkgDirs = st ? [pkgDir, join(guiRoot, "pkg/orca/2.6.0-dev-1")] : [pkgDir];
const vendorDir = join(root, "tools", "vendor", "brotli-dec-wasm");

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

// ---------------------------------------------------------------------------
// Blood wasm (Wave 1 spine)
// ---------------------------------------------------------------------------
const bloodWasm = readFileSync(wasmPath);
// BORC-95: the Blood wasm grew to 3.78 MB (base64 5.04 MB), which pushed the ST bundle over
// GitHub's 100 MiB file limit. In ST mode it is embedded brotli-compressed (base64 ~1.1 MB) and
// the loader decompresses it with the vendored brotli decoder when build.wasmBrBytes is set.
let bloodB64 = bloodWasm.toString("base64");
const build = {
  abi: 1,
  module: "orca.wasm",
  target: "wasm32-unknown-unknown",
  wasmBytes: bloodWasm.length,
  sha256: sha256(bloodWasm),
  mode: st ? "st" : "mt",
  gui: null,
};

// ---------------------------------------------------------------------------
// OrcaSlicer Emscripten GUI
// ---------------------------------------------------------------------------
function patchOnce(src, oldText, newText, label) {
  const first = src.indexOf(oldText);
  if (first < 0) throw new Error("patch anchor not found: " + label);
  if (src.indexOf(oldText, first + 1) >= 0) throw new Error("patch anchor not unique: " + label);
  return src.slice(0, first) + newText + src.slice(first + oldText.length);
}

function patchGuiJs(src, opts = {}) {
  const isSt = !!opts.st;
  const patches = [];
  const apply = (label, oldText, newText) => {
    src = patchOnce(src, oldText, newText, label);
    patches.push(label);
  };
  const applyOptional = (label, oldText, newText, alreadyText) => {
    if (src.includes(oldText)) { apply(label, oldText, newText); return; }
    if (alreadyText && src.includes(alreadyText)) { patches.push(label + ":already"); return; }
    if (isSt) { patches.push(label + ":skipped"); return; }
    throw new Error("patch anchor not found: " + label);
  };

  // 1. pthread workers load the module script from a Blob URL (the page is one inline file).
  //    ST has no pthread workers; keep the patch when the anchor is there, skip it otherwise.
  applyOptional("scriptName",
    'var _scriptName=globalThis.document?.currentScript?.src;',
    'var _scriptName=(globalThis.document?.currentScript?.src)||Module["mainScriptUrlOrBlob"]||"";',
    'Module["mainScriptUrlOrBlob"]');

  // 2. Module.wasmBinary is not in this build's INCOMING_MODULE_JS_API: read it and return it
  //    from getWasmBinary before any fetch. Needed in both mt and ST (single-file bundle).
  //    mt declares "var wasmBinary;var wasmModule;", ST (no pthread) "var wasmBinary;var ABORT=false;".
  if (src.includes('var wasmBinary;var wasmModule;')) {
    apply("wasmBinary", 'var wasmBinary;var wasmModule;', 'var wasmBinary=Module["wasmBinary"];var wasmModule;');
  } else if (src.includes('var wasmBinary;var ABORT=false;')) {
    apply("wasmBinary", 'var wasmBinary;var ABORT=false;', 'var wasmBinary=Module["wasmBinary"];var ABORT=false;');
  } else if (src.includes('var wasmBinary=Module["wasmBinary"]')) {
    patches.push("wasmBinary:already");
  } else {
    throw new Error("patch anchor not found: wasmBinary");
  }
  applyOptional("getWasmBinary",
    'async function getWasmBinary(binaryFile){if(!wasmBinary){',
    'async function getWasmBinary(binaryFile){if(wasmBinary)return new Uint8Array(wasmBinary);if(!wasmBinary){',
    'if(wasmBinary)return new Uint8Array(wasmBinary)');

  // 3. No service worker in a single file: skip registration and load the program's own
  //    webview pages from MEMFS as blob URLs (bridge script injected before page scripts).
  apply("noServiceWorker",
    'Module.wxwvReady=Promise.resolve();if(navigator.serviceWorker&&window.isSecureContext){Module.wxwvReady=navigator.serviceWorker.register("wxwebview-sw.js",{scope:"./"})',
    'Module.wxwvReady=Promise.resolve();if(navigator.serviceWorker&&window.isSecureContext&&!Module.__orcaSingleFile){Module.wxwvReady=navigator.serviceWorker.register("wxwebview-sw.js",{scope:"./"})');

  let memfs = readFileSync(join(root, "tools", "patches", "webview-memfs.js"), "utf8").trim();
  if (isSt) {
    // file:// has location.origin === "null": build MEMFS page URLs against a synthetic file://
    // origin so relative CSS/JS/img references resolve to /orca/resources/... and map to blob URLs.
    const originHelper = 'Module.__wxwvOrigin=function(){return(location.origin&&location.origin!=="null")?location.origin:"file://"};';
    const fixes = [
      ["var base=location.origin+path;", "var base=Module.__wxwvOrigin()+path;"],
      ["var dir=(location.origin+path)", "var dir=(Module.__wxwvOrigin()+path)"],
      ["var base=location.origin+dir;", "var base=Module.__wxwvOrigin()+dir;"],
    ];
    for (const [oldText, newText] of fixes) {
      if (!memfs.includes(oldText)) throw new Error("ST webview memfs anchor not found: " + oldText);
      memfs = memfs.replace(oldText, newText);
    }
    memfs = originHelper + "\n" + memfs;
    // wxwvResolve turns file:///orca/resources/... into a same-origin URL; on file:// the origin is
    // "null" and new URL(path, "null") throws, so resolve against file:// instead.
    const resolveOld = 'return new URL(path+m[3],location.origin).href';
    const resolveNew = 'return new URL(path+m[3],(location.origin&&location.origin!=="null")?location.origin:"file://").href';
    if (src.includes(resolveOld)) {
      apply("wxwvResolveFileOrigin", resolveOld, resolveNew);
    } else {
      patches.push("wxwvResolveFileOrigin:skipped");
      console.warn("warning: wxwvResolve anchor not found; file:// webview pages may not resolve");
    }
  }
  apply("webviewMemfs",
    'Module.wxwvUnresolve=function(href){try{var u=new URL(href);if(u.origin===location.origin)return"file://"+decodeURIComponent(u.pathname)+u.search+u.hash}catch(e){}return href};',
    'Module.wxwvUnresolve=function(href){if(Module.__wxwvBlobMap&&Module.__wxwvBlobMap.has(href))return Module.__wxwvBlobMap.get(href);try{var u=new URL(href);if(u.origin===location.origin)return"file://"+decodeURIComponent(u.pathname)+u.search+u.hash}catch(e){}return href};\n' + memfs);

  apply("webviewLoad",
    'Module.wxwvReady.then(function(){return Module.wxwvLanLogin(href,login)}).then(function(){v.frame.src=href})}',
    'Module.wxwvReady.then(function(){return Module.wxwvLanLogin(href,login)}).then(function(){var html=Module.__wxwvSrcdoc?Module.__wxwvSrcdoc(href,v):null;if(html!==null){v.frame.srcdoc=html;return}var local=Module.__wxwvLocal?Module.__wxwvLocal(href,v):null;v.frame.src=local||href})}');

  apply("webviewSetHtml",
    'v.queue=[];v.frame.srcdoc=UTF8ToString(htmlPtr)}',
    'v.queue=[];var h=Module.__wxwvBridgeHtml?Module.__wxwvBridgeHtml(UTF8ToString(htmlPtr),v):UTF8ToString(htmlPtr);v.frame.srcdoc=h}');

  // 4. ST: free the decompressed wasm binary (69 MB ArrayBuffer) once the module is instantiated.
  if (isSt) {
    apply("freeWasmBinary",
      'var result=await instantiateAsync(wasmBinary,wasmBinaryFile,info);var exports=receiveInstantiationResult(result);return exports',
      'var result=await instantiateAsync(wasmBinary,wasmBinaryFile,info);wasmBinary=null;Module["wasmBinary"]=null;var exports=receiveInstantiationResult(result);return exports');
  }
  // 4b. ST: the page instantiates through Module.instantiateWasm (gl-no-context.js pre-js): free the wasm binary there too.
  if (isSt) {
    apply("freeWasmBinaryInstantiateWasm",
      'instantiateAsync(wasmBinary,wasmBinaryFile,info).then(r=>done(r.instance,r.module),e=>{err(`wasm instantiate failed: ${e}`);throw e});return{}};',
      'instantiateAsync(wasmBinary,wasmBinaryFile,info).then(r=>{wasmBinary=null;Module["wasmBinary"]=null;done(r.instance,r.module)},e=>{err(`wasm instantiate failed: ${e}`);throw e});return{}};');
  }

  // 4c. ST split module (wasm-split): the bundle embeds the secondary module(s) and loads them
  //     synchronously on first use (each <= 8 MB so Chrome allows main-thread
  //     WebAssembly.Module). The generated placeholder proxy awaits loadSplitModule and calls
  //     the secondary function directly from JS; if that function (or anything it calls) uses
  //     an async import (wxWasmWaitCanvas, poll, fd_pick, ...), JSPI cannot suspend across the
  //     JS proxy frame ("trying to suspend JS frames"). Run the secondary function under its
  //     own WebAssembly.promising wrapper instead: suspensions inside it stay within that
  //     wrapper, and the primary stack suspends at the Suspending placeholder import.
  //     The JS->wasm exports that can reach deferred code (void input/webview/lan/shim/debug
  //     entry points) are wrapped in WebAssembly.promising too (patch 4d) so the primary stack
  //     can suspend there as well.
  if (opts.split) {
    apply("splitModulePromising",
      'let ret=async(...args)=>{var imports={primary:wasmRawExports};await loadSplitModule(secondaryFile,imports,base);return wasmTable.get(base)(...args)};return new WebAssembly.Suspending(ret)',
      'let ret=(...args)=>{var imports={primary:wasmRawExports};loadSplitModule(secondaryFile,imports,base);var c=globalThis.__orcaSplitPromising||(globalThis.__orcaSplitPromising=new Map);var f=c.get(base);if(!f){f=WebAssembly.promising(wasmTable.get(base));c.set(base,f)}return f(...args)};return new WebAssembly.Suspending(ret)');
    apply("splitPromisingExports",
      'var exportPattern=/^(main|__main_argc_argv)$/;',
      'var exportPattern=/^(main|__main_argc_argv|wxWasmInMouse|wxWasmInWheel|wxWasmInKey|wxWasmInText|wxWasmInComp|wxWasmInTouchPoint|wxWasmInTouch|wxWasmInResize|wxWasmInFocus|wxWasmInDropFiles|wxwv_loaded|wxwv_focused|wxwv_message|orca_shim_on_event|b3d_lan_incoming|b3d_lan_camera_frame|b3d_lan_camera_size|orca_dump_windows|orca_relayout|orca_window_at)$/;');
  }

  // 5. ST lazy data: keep only the boot chunk in loadPackage metadata and install the lazy
  //    MEMFS placeholders/hooks right after processPackageData creates the boot files.
  if (opts.lazyBoot) {
    src = patchLoadPackage(src, opts.lazyBoot.files, opts.lazyBoot.rawSize);
    patches.push("lazyLoadPackage");
    apply("lazyInstall",
      'Module["FS_createDataFile"](name,null,data,true,true,true)}Module["removeRunDependency"]("datafile_orcaslicer.data")}',
      'Module["FS_createDataFile"](name,null,data,true,true,true)}Module.__orcaLazyInstall&&Module.__orcaLazyInstall();Module["removeRunDependency"]("datafile_orcaslicer.data")}');
  }

  // 6. ST lazy data: FS.open can return a Promise while a chunk is read back from IndexedDB;
  //    make __syscall_openat a JSPI suspending import, resolve the stream's fd, and wrap the
  //    static constructors (__wasm_call_ctors, which open preset files at boot) in a promising
  //    export so initRuntime() can suspend too.
  if (opts.lazyBoot) {
    apply("lazyAsyncOpenat",
      'return FS.open(path,flags,mode).fd}catch(e){if(typeof FS=="undefined"||!(e.name==="ErrnoError"))throw e;return-e.errno}}',
      'var st=FS.open(path,flags,mode);if(st&&st.then)return st.then(function(s){return s.fd});return st.fd}catch(e){if(typeof FS=="undefined"||!(e.name==="ErrnoError"))throw e;return-e.errno}}');
    apply("lazyAsyncOpenatImport",
      '__syscall_openat:___syscall_openat,',
      '__syscall_openat:(function(f){f.isAsync=true;return f})(function(){return ___syscall_openat.apply(this,arguments)}),');
    apply("lazyAsyncCtorsExport",
      'var exportPattern=/^(main|__main_argc_argv)$/;',
      'var exportPattern=/^(main|__main_argc_argv|__wasm_call_ctors)$/;');
    apply("lazyAsyncCtorsReturn",
      'wasmExports["__wasm_call_ctors"]();FS.ignorePermissions=false}',
      'FS.ignorePermissions=false;return wasmExports["__wasm_call_ctors"]()}');
    apply("lazyAsyncInitRuntimeAwait",
      'if(ABORT)return;initRuntime();Module["onRuntimeInitialized"]?.();',
      'if(ABORT)return;await initRuntime();Module["onRuntimeInitialized"]?.();');
  }

  // BORC-65: the generated pre-js may still carry the old __ORCA_BLOOD_WASM_BYTES name for the
  // pre-decoded Uint8Array (that global is the byte count in gen-blood-wasm-b64.mjs); rename it.
  if (src.includes('function predecoded(){if(typeof globalThis!=="undefined"&&globalThis.__ORCA_BLOOD_WASM_BYTES')) {
    src = src.replace('function predecoded(){if(typeof globalThis!=="undefined"&&globalThis.__ORCA_BLOOD_WASM_BYTES&&globalThis.__ORCA_BLOOD_WASM_BYTES.length)return globalThis.__ORCA_BLOOD_WASM_BYTES;return null}',
      'function predecoded(){if(typeof globalThis!=="undefined"&&globalThis.__ORCA_BLOOD_WASM_U8&&globalThis.__ORCA_BLOOD_WASM_U8.length)return globalThis.__ORCA_BLOOD_WASM_U8;return null}');
    src = src.replace('globalThis.__ORCA_BLOOD_WASM_BYTES=null', 'globalThis.__ORCA_BLOOD_WASM_U8=null');
    patches.push("bloodBytesU8");
  }
  // BORC-89: Blood RPC worker. The heavy Blood bridge imports become async functions that await
  // the worker (web/blood-rpc-worker.js) while JSPI suspends the GUI wasm stack, so slicing,
  // export, preset index build and G-code processing never block the page's main thread. The
  // synchronous probe/selftest instance reuses the module the worker compiled off the main
  // thread. BORC-139: the light render-path calls (convex hull, wipe tower, calibration, preset
  // index availability) stay synchronous — see patchBloodRpc.
  if (isSt) {
    patchBloodRpc(src, apply, patches);
    patchIdleWait(apply, patches);
  }
  return { src, patches };
}


// BORC-89: idle CPU. The wx event loop waits for an animation frame every pass (60 fps) even
// when nothing is happening; on a 20x-throttled Chromebook that spin is ~40% of a core. When
// no input arrived and the pass did no more work than the cheapest pass seen, wait 100 ms
// (input still wakes the loop immediately through wxFrameWaiter).
function patchIdleWait(apply, patches) {
  apply("idleWaitFrame",
    'var wxWaitFrame=function(){return new Promise(function(resolve){var done=false;var fin=function(frame){if(done)return;done=true;wxFrameWaiter=null;resolve(frame)};if(wxWakeOnInput)wxFrameWaiter=function(){fin(0)};requestAnimationFrame(function(){fin(1)})})};',
    'var wxIdle={last:0,ema:0,active:0,seen:false};var wxWaitFrame=function(){var now=performance.now();var pass=wxIdle.last?now-wxIdle.last:0;wxIdle.last=now;if(pass>0){wxIdle.ema=wxIdle.ema?wxIdle.ema+(pass-wxIdle.ema)*0.15:pass}var limit=wxIdle.ema*1.6+0.3;if(wxIdle.seen||pass>limit){wxIdle.active=now;wxIdle.seen=false}var idle=now-wxIdle.active>1500&&pass<=limit;return new Promise(function(resolve){var done=false;var timer=null;var fin=function(frame){if(done)return;done=true;wxFrameWaiter=null;if(timer!==null){clearTimeout(timer);timer=null}wxIdle.last=performance.now();resolve(frame)};if(wxWakeOnInput)wxFrameWaiter=function(){fin(0)};if(idle){timer=setTimeout(function(){fin(1)},1000)}else{requestAnimationFrame(function(){fin(1)})}})};');
  apply("idleWaitInput",
    'else if(d.wx==="in"){wxInputFromPage(d);if(wxFrameWaiter)wxFrameWaiter()}',
    'else if(d.wx==="in"){wxIdle.seen=true;wxIdle.active=performance.now();wxInputFromPage(d);if(wxFrameWaiter)wxFrameWaiter()}');
  // wx timers (emscripten_async_call) queue their callback as input; wake the idle wait so a
  // timer fires on time even while the loop sleeps between idle passes.
  apply("idleWaitTimers",
    'var wrapper=()=>getWasmTableEntry(func)(arg);if(millis>=0||ENVIRONMENT_IS_NODE){safeSetTimeout(wrapper,millis)}else{safeRequestAnimationFrame(wrapper)}',
    'var wrapper=()=>{getWasmTableEntry(func)(arg);if(typeof wxFrameWaiter!=="undefined"&&wxFrameWaiter)wxFrameWaiter()};if(millis>=0||ENVIRONMENT_IS_NODE){safeSetTimeout(wrapper,millis)}else{safeRequestAnimationFrame(wrapper)}');
  patches.push("idleWait");
}

function patchBloodRpc(src, apply, patches) {
  const helper = `var __borcaBloodRpc=(function(){
function client(){var r=globalThis.__BORCA_BLOOD_RPC__;if(!r)throw new Error("Blood RPC client missing");return r;}
function bytes(ptr,len){var n=len>>>0;if(!n)return new Uint8Array(0);return HEAPU8.slice(ptr>>>0,(ptr>>>0)+n);}
async function dispatch(ev){if(!ev||!ev.length)return;var off=0,res=ev.length;while(off+8<=res){var type=ev[off]|(ev[off+1]<<8);var len=(ev[off+4]|(ev[off+5]<<8)|(ev[off+6]<<16)|(ev[off+7]<<24))>>>0;var p=off+8;if(p+len>res)break;var gptr=_malloc(len||1)>>>0;if(gptr){if(len)HEAPU8.set(ev.subarray(p,p+len),gptr);if(typeof Module._orca_shim_on_event==="function")await Module._orca_shim_on_event(type,gptr,len);_free(gptr);}off=p+len;}}
async function call(op,args){try{return await client().call(op,args);}catch(err){console.error("[orca-blood] rpc "+op+" failed: "+((err&&err.stack)||err));return {res:-11};}}
function intOf(r){return (r&&typeof r.res==="number")?r.res|0:-11;}
return {
sessionCreate:async function(cp,cl,rp,rl){return intOf(await call("session_create",[bytes(cp,cl),bytes(rp,rl)]));},
payload:async function(op,sid,ptr,len){return intOf(await call(op,[sid,bytes(ptr,len)]));},
simple:async function(op,sid){return intOf(await call(op,[sid]));},
volumePaint:async function(sid,kind,ptr,len){return intOf(await call("volume_paint",[sid,kind>>>0,bytes(ptr,len)]));},
step:async function(sid){var r=await call("step",[sid]);if(!r)return -11;if(r.ev)await dispatch(r.ev);return r.res|0;},
result:async function(sid,outPtr,outCap){var r=await call("result",[sid,outCap>>>0]);if(!r)return -11;if(r.data&&r.data.length&&outPtr)HEAPU8.set(r.data,outPtr>>>0);return r.res|0;},
progress64:async function(sid){var r=await call("progress64",[sid]);try{return BigInt(r&&r.res!==undefined?r.res:"0");}catch(e){return 0n;}},
supportPreview:async function(cp,cl,rp,rl,dp,dl,vp,vc,ip,ic,pp,pl,outPtr,outCap){var r=await call("support_preview",[bytes(cp,cl),bytes(rp,rl),bytes(dp,dl),bytes(vp,(vc>>>0)*4),bytes(ip,(ic>>>0)*4),bytes(pp,pl),outCap>>>0]);if(!r)return -11;if(r.data&&r.data.length&&outPtr)HEAPU8.set(r.data,outPtr>>>0);return r.res|0;},
presetIndexBuild:async function(payloadPtr,payloadLen,outPtr,outCap){var r=await call("preset_index_build",[bytes(payloadPtr,payloadLen),outCap>>>0]);if(!r)return -11;if(r.data&&r.data.length&&outPtr)HEAPU8.set(r.data,outPtr>>>0);return r.res|0;},
gcodeProcess:async function(cp,cl,gp,gl,op,ol,outPtr,outCap){var r=await call("gcode_process",[bytes(cp,cl),bytes(gp,gl),bytes(op,ol),outCap>>>0]);if(!r)return -11;if(r.data&&r.data.length&&outPtr)HEAPU8.set(r.data,outPtr>>>0);return r.res|0;},
gcodeReserved:async function(gp,gl,maxCount,isBbl,outPtr,outCap){var r=await call("gcode_reserved",[bytes(gp,gl),maxCount>>>0,isBbl>>>0,outCap>>>0]);if(!r)return -11;if(r.data&&r.data.length&&outPtr)HEAPU8.set(r.data,outPtr>>>0);return r.res|0;},
gcodeThumbList:async function(sp,sl,ep,el,outPtr,outCap){var r=await call("gcode_thumb_list",[bytes(sp,sl),bytes(ep,el),outCap>>>0]);if(!r)return -11;if(r.data&&r.data.length&&outPtr)HEAPU8.set(r.data,outPtr>>>0);return r.res|0;}
};})();`;
  apply("bloodRpcHelper", "var wasmImports={", helper + "var wasmImports={");
  const wrap = (name, params, body) => {
    const oldText = `orca_blood_${name}:_orca_blood_${name},`;
    const newText = `orca_blood_${name}:(function(f){f.isAsync=true;return f})(async function(${params}){${body}}),`;
    apply("bloodRpc:" + name, oldText, newText);
  };
  wrap("session_create", "cp,cl,rp,rl", "return await __borcaBloodRpc.sessionCreate(cp,cl,rp,rl)");
  wrap("add_instance", "sid,ptr,len", 'return await __borcaBloodRpc.payload("add_instance",sid,ptr,len)');
  wrap("begin_object", "sid,ptr,len", 'return await __borcaBloodRpc.payload("begin_object",sid,ptr,len)');
  wrap("begin_volume", "sid,ptr,len", 'return await __borcaBloodRpc.payload("begin_volume",sid,ptr,len)');
  wrap("volume_vertices", "sid,ptr,floatCount", 'return await __borcaBloodRpc.payload("volume_vertices",sid,ptr,(floatCount>>>0)*4)');
  wrap("volume_indices", "sid,ptr,indexCount", 'return await __borcaBloodRpc.payload("volume_indices",sid,ptr,(indexCount>>>0)*4)');
  wrap("volume_paint", "sid,kind,ptr,len", "return await __borcaBloodRpc.volumePaint(sid,kind,ptr,len)");
  wrap("end_volume", "sid", 'return await __borcaBloodRpc.simple("end_volume",sid)');
  wrap("end_object", "sid", 'return await __borcaBloodRpc.simple("end_object",sid)');
  wrap("prepare", "sid", 'return await __borcaBloodRpc.simple("prepare",sid)');
  wrap("step", "sid", "return await __borcaBloodRpc.step(sid)");
  wrap("result", "sid,outPtr,outCap", "return await __borcaBloodRpc.result(sid,outPtr,outCap)");
  wrap("export_begin", "sid,ptr,len", 'return await __borcaBloodRpc.payload("export_begin",sid,ptr,len)');
  wrap("destroy", "sid", 'return await __borcaBloodRpc.simple("destroy",sid)');
  wrap("cancel", "sid", 'return await __borcaBloodRpc.simple("cancel",sid)');
  wrap("progress64", "sid", "return await __borcaBloodRpc.progress64(sid)");
  wrap("preset_index_build", "payloadPtr,payloadLen,outPtr,outCap", "return await __borcaBloodRpc.presetIndexBuild(payloadPtr,payloadLen,outPtr,outCap)");
  wrap("gcode_process", "configPtr,configLen,gcodePtr,gcodeLen,optsPtr,optsLen,outPtr,outCap", "return await __borcaBloodRpc.gcodeProcess(configPtr,configLen,gcodePtr,gcodeLen,optsPtr,optsLen,outPtr,outCap)");
  wrap("gcode_contains_reserved_tags", "gcodePtr,gcodeLen,maxCount,isBbl,outPtr,outCap", "return await __borcaBloodRpc.gcodeReserved(gcodePtr,gcodeLen,maxCount,isBbl,outPtr,outCap)");
  wrap("gcode_thumbnail_list", "sPtr,sLen,extPtr,extLen,outPtr,outCap", "return await __borcaBloodRpc.gcodeThumbList(sPtr,sLen,extPtr,extLen,outPtr,outCap)");
  // BORC-139: the light Blood bridge calls stay synchronous against the main-realm Blood instance
  // (orca_blood_convex_hull, orca_blood_wipe_tower_call, orca_blood_calib_call,
  // orca_blood_preset_index_available). They run in the render/UI path — wipe_tower_call once per
  // frame from reload_scene -> load_wipe_tower_preview, convex_hull on model load, calib_call on
  // calibration actions — and an async import suspends the wasm stack mid-frame. A JSPI suspension
  // ends the JS task, the browser composites the partial frame and clears the WebGL drawing buffer
  // (preserveDrawingBuffer:false), so the resumed draws land on black: the background and the bed
  // model were lost every frame. Only the heavy slicing/export/preset-index-build/G-code calls go
  // through the RPC worker (support preview stays synchronous, as before).
  // BORC-90: the RPC worker compiles the Blood module off the main thread and hands it back; the
  // main realm's synchronous loader (selftest, support preview) reuses it without keeping the 3.25 MB
  // bytes alive (the loader's predecoded()/base64 path is only the fallback when no module arrived).
  apply("bloodPrecompiledModule",
    'if(!pre&&!s){state.error="no __ORCA_BLOOD_WASM_B64";console.warn("[orca-blood] "+state.error+" in "+state.realm+" realm");return null}var bytes=pre||decode(s);state.bytes=bytes.length;state.module=new WebAssembly.Module(bytes);',
    'var pm=globalThis.__ORCA_BLOOD_PRECOMPILED_MODULE__;if(!pre&&!s&&!pm){state.error="no __ORCA_BLOOD_WASM_B64";console.warn("[orca-blood] "+state.error+" in "+state.realm+" realm");return null}var bytes=pre||(s?decode(s):null);state.bytes=bytes?bytes.length:0;state.module=pm||new WebAssembly.Module(bytes);');
  // The selftest calls the now-async session_create; wrap the export as promising so the wasm
  // stack can suspend (Module._orca_blood_selftest() returns a Promise of the rc).
  // BORC-141: wrap orca_shim_on_event the same way. It dispatches Blood progress/G-code-chunk
  // events from the RPC continuation; when a printer profile takes the chunked G-code path
  // (preview_config_supported() false, e.g. Bambu/BBL presets), process_buffer() calls the
  // suspending orca_blood_gcode_process import inside that event dispatch. On a non-promising
  // export that is an illegal suspension and the wasm aborts, leaving the UI dead after Slice.
  // The RPC dispatch() awaits the export so its suspensions run on this promising stack.
  const selftestOld = "var exportPattern=/^(main|__main_argc_argv|__wasm_call_ctors)$/;";
  if (src.includes(selftestOld)) {
    apply("bloodSelftestPromising", selftestOld, "var exportPattern=/^(main|__main_argc_argv|__wasm_call_ctors|orca_blood_selftest|orca_shim_on_event)$/;");
  } else {
    apply("bloodSelftestPromising", "var exportPattern=/^(main|__main_argc_argv)$/;", "var exportPattern=/^(main|__main_argc_argv|orca_blood_selftest|orca_shim_on_event)$/;");
  }
  patches.push("bloodRpc");
}

// Replace the generated loadPackage({files:[...],remote_package_size:N}) call with the boot
// chunk's file list (offsets into the boot chunk ArrayBuffer).
function patchLoadPackage(src, bootFiles, bootSize) {
  const i = src.indexOf("loadPackage({files:[");
  if (i < 0) throw new Error("loadPackage anchor not found");
  const j = src.indexOf("],remote_package_size:", i);
  if (j < 0) throw new Error("loadPackage end anchor not found");
  const k = src.indexOf("})", j);
  if (k < 0) throw new Error("loadPackage close anchor not found");
  const files = bootFiles.map(([filename, off, len]) => `{filename:${JSON.stringify(filename)},start:${off},end:${off + len}}`).join(",");
  return src.slice(0, i) + `loadPackage({files:[${files}],remote_package_size:${bootSize}})` + src.slice(k + 2);
}

const BROTLI_QUALITY = flags.quality || 11;
const CACHE_DIR = join(root, "build", BROTLI_QUALITY === 11 ? "brotli-cache" : "brotli-cache-q" + BROTLI_QUALITY);
function brotliQ11(buf) {
  return brotliCompressSync(buf, {
    params: {
      [zc.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
      [zc.BROTLI_PARAM_SIZE_HINT]: buf.length,
    },
  });
}

function brotliPayload(name, rawPath, pkgPaths) {
  const raw = readFileSync(rawPath);
  const rawSha = sha256(raw);
  for (const pkgPath of [].concat(pkgPaths || [])) {
    if (!pkgPath || !existsSync(pkgPath)) continue;
    const br = readFileSync(pkgPath);
    try {
      const dec = brotliDecompressSync(br);
      if (sha256(dec) === rawSha) {
        return { raw, br, source: "pkg:" + pkgPath };
      }
    } catch (e) { /* try next / recompress */ }
  }
  const cacheDir = CACHE_DIR;
  const cachePath = join(cacheDir, rawSha + ".br");
  if (existsSync(cachePath)) {
    const br = readFileSync(cachePath);
    try {
      if (sha256(brotliDecompressSync(br)) === rawSha) return { raw, br, source: "cache:" + cachePath };
    } catch (e) { /* recompress */ }
  }
  console.log(`brotli q11: compressing ${name} (${raw.length} bytes)…`);
  const t0 = Date.now();
  const br = brotliQ11(raw);
  if (sha256(brotliDecompressSync(br)) !== rawSha) throw new Error("brotli roundtrip mismatch for " + name);
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cachePath, br);
  console.log(`brotli q11: ${name} ${raw.length} -> ${br.length} bytes in ${Date.now() - t0} ms`);
  return { raw, br, source: "zlib-q11" };
}

// Brotli q11 with the shared build/brotli-cache (keyed by raw sha256), for payloads that
// have no packaged copy (wasm-split secondary modules).
function brotliCached(name, raw) {
  const rawSha = sha256(raw);
  const cacheDir = join(root, "build", "brotli-cache");
  const cachePath = join(cacheDir, rawSha + ".br");
  if (existsSync(cachePath)) {
    const br = readFileSync(cachePath);
    try {
      if (sha256(brotliDecompressSync(br)) === rawSha) return { raw, br, source: "cache:" + cachePath };
    } catch (e) { /* recompress */ }
  }
  console.log(`brotli q11: compressing ${name} (${raw.length} bytes)…`);
  const t0 = Date.now();
  const br = brotliQ11(raw);
  if (sha256(brotliDecompressSync(br)) !== rawSha) throw new Error("brotli roundtrip mismatch for " + name);
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cachePath, br);
  console.log(`brotli q11: ${name} ${raw.length} -> ${br.length} bytes in ${Date.now() - t0} ms`);
  return { raw, br, source: "zlib-q11" };
}

// BORC-95: ST embeds the Blood wasm brotli-compressed (see the bloodWasm block above); the
// loader decodes it asynchronously in bootGui (chunked, yielding) before the GUI script runs.
if (st) {
  const bloodBr = brotliCached("orca_slicer.wasm", bloodWasm).br;
  bloodB64 = bloodBr.toString("base64");
  build.wasmBrBytes = bloodBr.length;
}

function transformDecoderJs(src) {
  let out = src;
  out = out.replace(/\bexport class /g, "class ");
  out = out.replace(/\bexport const /g, "const ");
  out = out.replace(/\bexport function /g, "function ");
  out = out.replace("export{h as initSync,N as default};",
    "globalThis.__BrotliDecWasm={initSync:h,decompress:decompress,BrotliDecStream:BrotliDecStream};");
  out = out.replace(/\bimport\.meta\.url\b/g, "location.href");
  if (/\bexport\b/.test(out)) throw new Error("decoder JS still has an export statement");
  if (/\bimport\.meta\b/.test(out)) throw new Error("decoder JS still has import.meta");
  return out;
}

let guiPayloads = {
  jsBrB64: "", wasmBrB64: "", dataBrB64: "",
  decWasmB64: "", decJs: "",
  lazyMetaJson: '{"chunks":[]}', lazyChunksHtml: "",
  splitChunksHtml: "",
};

if (!flags.noGui && existsSync(join(guiDir, "orcaslicer.js"))) {
  const t0 = Date.now();
  const rawJs = readFileSync(join(guiDir, "orcaslicer.js"), "utf8");
  let lazyInfo = null;
  let lazyBoot = null;
  if (st && !flags.noLazy) {
    const meta = parseDataMeta(join(guiDir, "orcaslicer.js"));
    const chunks = partition(meta.files, { bootImages: loadBootImages() });
    const built = buildChunks(join(guiDir, "orcaslicer.data"), chunks, { cacheDir: CACHE_DIR, quality: BROTLI_QUALITY });
    lazyBoot = { files: built[0].files, rawSize: built[0].rawSize };
    lazyInfo = { bootChunk: built[0], lazyChunks: built.slice(1) };
    console.log(`lazy split: ${built.length} chunks; boot ${built[0].files.length} files ${built[0].rawSize} B -> ${built[0].brSize} B br; lazy ${built.length - 1} chunks ${built.slice(1).reduce((a, c) => a + c.rawSize, 0)} B raw -> ${built.slice(1).reduce((a, c) => a + c.brSize, 0)} B br`);
  }
  // wasm-split secondary modules (orcaslicer.<id>.wasm) produced by the split pipeline: embedded
  // brotli-compressed and loaded synchronously on first call of a deferred function.
  const splitModules = [];
  if (st) {
    for (const f of readdirSync(guiDir).sort()) {
      const m = /^orcaslicer\.([A-Za-z0-9_]+)\.wasm$/.exec(f);
      if (!m) continue;
      const raw = readFileSync(join(guiDir, f));
      const br = brotliCached(f, raw);
      splitModules.push({ id: m[1], file: f, raw, br });
    }
  }
  const patched = patchGuiJs(rawJs, { st, lazyBoot, split: splitModules.length > 0 });
  // Workers load the GUI JS from a Blob URL of this same source; give them the Blood wasm too
  // (builds with the orca_blood_wasm_b64.js pre-js already carry it). BORC-65: the ST loader
  // decodes the base64 from #orca-wasm into __ORCA_BLOOD_WASM_U8, so the ST bundle carries no
  // base64 literal in the JS (saves a 3.3 MB string at boot).
  const guiJs = st
    ? (patched.src.includes("__ORCA_BLOOD_WASM_B64=")
        ? patched.src.replace(/globalThis\.__ORCA_BLOOD_WASM_B64="[^"]*"/, () => 'globalThis.__ORCA_BLOOD_WASM_B64=""')
        : patched.src)
    : patched.src.includes("__ORCA_BLOOD_WASM_B64=")
      ? patched.src.replace(/globalThis\.__ORCA_BLOOD_WASM_B64="[^"]*"/, () => 'globalThis.__ORCA_BLOOD_WASM_B64="' + bloodB64 + '"')
      : 'globalThis.__ORCA_BLOOD_WASM_B64=globalThis.__ORCA_BLOOD_WASM_B64||"' + bloodB64 + '";\n' + patched.src;

  const jsBr = brotliQ11(Buffer.from(guiJs, "utf8"));
  const wasmP = brotliPayload("orcaslicer.wasm", join(guiDir, "orcaslicer.wasm"), pkgDirs.map((d) => join(d, "orcaslicer.wasm")));
  const dataP = lazyInfo
    ? { raw: lazyInfo.bootChunk.raw, br: lazyInfo.bootChunk.br, source: lazyInfo.bootChunk.source }
    : brotliPayload("orcaslicer.data", join(guiDir, "orcaslicer.data"), pkgDirs.map((d) => join(d, "orcaslicer.data")));

  const decWasm = readFileSync(join(vendorDir, "brotli_dec_wasm_bg.wasm"));
  const decJs = transformDecoderJs(readFileSync(join(vendorDir, "brotli_dec_wasm.js"), "utf8"));

  guiPayloads = {
    jsBrB64: jsBr.toString("base64"),
    wasmBrB64: wasmP.br.toString("base64"),
    dataBrB64: dataP.br.toString("base64"),
    decWasmB64: decWasm.toString("base64"),
    decJs,
    lazyMetaJson: '{"chunks":[]}',
    lazyChunksHtml: "",
    splitChunksHtml: splitModules.map((m) => `<script id="orca-gui-split-${m.id}-br" type="application/octet-stream">${m.br.br.toString("base64")}</script>`).join("\n"),
  };
  if (lazyInfo) {
    const lz = lazyInfo.lazyChunks;
    guiPayloads.lazyMetaJson = JSON.stringify({
      chunks: lz.map((c) => ({ id: c.id, name: c.name, rawSize: c.rawSize, unloadable: c.unloadable, files: c.files })),
    });
    guiPayloads.lazyChunksHtml = lz.map((c) => `<script id="orca-chunk-${c.id}" type="application/octet-stream">${c.br.toString("base64")}</script>`).join("\n");
  }

  const dataTotalRaw = lazyInfo ? lazyInfo.bootChunk.rawSize + lazyInfo.lazyChunks.reduce((a, c) => a + c.rawSize, 0) : dataP.raw.length;
  const dataTotalBr = lazyInfo ? lazyInfo.bootChunk.brSize + lazyInfo.lazyChunks.reduce((a, c) => a + c.brSize, 0) : dataP.br.length;
  build.gui = {
    version: basename(pkgDir),
    mode: st ? "st" : "mt",
    guiDir,
    jsRawBytes: Buffer.byteLength(guiJs, "utf8"),
    wasmRawBytes: wasmP.raw.length,
    dataRawBytes: dataP.raw.length,
    dataTotalRawBytes: dataTotalRaw,
    jsBrBytes: jsBr.length,
    wasmBrBytes: wasmP.br.length,
    dataBrBytes: dataP.br.length,
    dataTotalBrBytes: dataTotalBr,
    jsSha256: sha256(Buffer.from(guiJs, "utf8")),
    wasmSha256: sha256(wasmP.raw),
    dataSha256: lazyInfo ? sha256(readFileSync(join(guiDir, "orcaslicer.data"))) : sha256(dataP.raw),
    wasmBrSource: wasmP.source,
    dataBrSource: dataP.source,
    patches: patched.patches,
    decoder: "brotli-dec-wasm 2.3.2 (MIT OR Apache-2.0)",
  };
  if (lazyInfo) {
    build.gui.dataBootSha256 = lazyInfo.bootChunk.rawSha256;
    build.gui.lazy = {
      chunks: lazyInfo.lazyChunks.map((c) => ({ id: c.id, name: c.name, rawSize: c.rawSize, brSize: c.brSize, files: c.files.length, unloadable: c.unloadable })),
      totalRawBytes: lazyInfo.lazyChunks.reduce((a, c) => a + c.rawSize, 0),
      totalBrBytes: lazyInfo.lazyChunks.reduce((a, c) => a + c.brSize, 0),
    };
  }
  if (splitModules.length) {
    build.gui.split = {
      modules: splitModules.map((m) => ({ id: m.id, file: m.file, rawBytes: m.raw.length, brBytes: m.br.br.length, sha256: sha256(m.raw), brSource: m.br.source })),
      totalRawBytes: splitModules.reduce((a, m) => a + m.raw.length, 0),
      totalBrBytes: splitModules.reduce((a, m) => a + m.br.br.length, 0),
    };
  }
  console.log(`gui (${st ? "st" : "mt"}): js ${build.gui.jsRawBytes} B -> ${jsBr.length} B br; wasm ${wasmP.raw.length} B -> ${wasmP.br.length} B br (${wasmP.source}); data ${dataP.raw.length} B -> ${dataP.br.length} B br (${dataP.source})${lazyInfo ? ` [boot chunk; total ${dataTotalRaw} B raw / ${dataTotalBr} B br]` : ""}${splitModules.length ? `; split ${splitModules.length} modules ${build.gui.split.totalRawBytes} B raw -> ${build.gui.split.totalBrBytes} B br (${splitModules.map((m) => m.id + ":" + m.raw.length + "->" + m.br.br.length).join(", ")})` : ""}; patches ${patched.patches.join(",")}; ${Date.now() - t0} ms`);
}

// ---------------------------------------------------------------------------
// Template assembly
// ---------------------------------------------------------------------------
const template = readFileSync(join(root, "web", "index.template.html"), "utf8");
const styles = readFileSync(join(root, "web", "styles.css"), "utf8");
const loader = readFileSync(join(root, "web", "loader.js"), "utf8");
const worker = readFileSync(join(root, "web", "worker.js"), "utf8");
const bloodRpcWorker = readFileSync(join(root, "web", "blood-rpc-worker.js"), "utf8");

for (const [name, src] of [["worker.js", worker], ["loader.js", loader], ["blood-rpc-worker.js", bloodRpcWorker], ["brotli decoder js", guiPayloads.decJs]]) {
  if (/<\/script/i.test(src)) throw new Error(name + " must not contain a closing script tag");
}
if (/https?:\/\//.test(loader.replace(/https?:\/\/www\.w3\.org/g, ""))) {
  const hits = loader.match(/https?:\/\/[^\s"'<>]+/g) || [];
  throw new Error("loader.js contains external URLs: " + hits.join(", "));
}

const replacements = {
  "{{STYLES}}": styles,
  "{{BUILD_JSON}}": JSON.stringify(build),
  "{{WASM_BASE64}}": bloodB64,
  "{{WORKER_JS}}": worker,
  "{{BLOOD_RPC_WORKER_JS}}": bloodRpcWorker,
  "{{LOADER_JS}}": loader,
  "{{BROTLI_DEC_WASM_B64}}": guiPayloads.decWasmB64,
  "{{BROTLI_DEC_JS}}": guiPayloads.decJs,
  "{{GUI_JS_BR_B64}}": guiPayloads.jsBrB64,
  "{{GUI_WASM_BR_B64}}": guiPayloads.wasmBrB64,
  "{{GUI_DATA_BR_B64}}": guiPayloads.dataBrB64,
  "{{GUI_SPLIT_CHUNKS}}": guiPayloads.splitChunksHtml,
  "{{LAZY_META_JSON}}": guiPayloads.lazyMetaJson,
  "{{LAZY_CHUNKS}}": guiPayloads.lazyChunksHtml,
};

let html = template;
for (const [token, value] of Object.entries(replacements)) {
  if (!html.includes(token)) throw new Error("template missing token " + token);
  html = html.replace(token, () => value);
}
if (/\{\{[A-Z0-9_]+\}\}/.test(html)) throw new Error("unreplaced template token remains");

writeFileSync(outPath, html);
const outSize = statSync(outPath).size;
console.log(`embedded blood wasm ${bloodWasm.length} bytes (sha256 ${build.sha256.slice(0, 16)}…${build.wasmBrBytes ? `, brotli ${build.wasmBrBytes} B` : ""}) -> ${outPath} (${outSize} bytes, ${(outSize / 1048576).toFixed(1)} MB)`);

const manifestPath = flags.manifest ? resolve(flags.manifest) : join(root, "build", st ? "bundle-manifest.json" : "bundle-manifest-mt.json");
if (!flags.noManifest) {
mkdirSync(dirname(manifestPath), { recursive: true });
writeFileSync(manifestPath, JSON.stringify({
  out: outPath,
  mode: st ? "st" : "mt",
  bytes: outSize,
  sha256: sha256(readFileSync(outPath)),
  bloodWasm: { bytes: bloodWasm.length, sha256: build.sha256, ...(build.wasmBrBytes ? { brBytes: build.wasmBrBytes } : {}) },
  gui: build.gui,
}, null, 2) + "\n");
console.log(`manifest -> ${manifestPath}`);
}
