// Borcaslicer single-file bundle loader shell.
// Two layers share this page:
//   1. Blood wasm probe (Wave 1 spine): the embedded Blood wasm is instantiated in an
//      inline Web Worker with zero imports and its ABI probe is rendered into the
//      hidden #orca-spine panel (window.__BORCA_RESULT__).
//   2. OrcaSlicer GUI (Wave 2): the Emscripten wxWidgets + OpenGL GUI (orcaslicer.js,
//      orcaslicer.wasm, orcaslicer.data) is embedded brotli-compressed as base64,
//      decompressed here with the vendored brotli-dec-wasm decoder, and handed to the
//      Emscripten loader through Module.wasmBinary / Module.getPreloadedPackage /
//      Module.mainScriptUrlOrBlob. No network, no external files.
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }

  // BORC-89: yield to the browser between chunks of long boot work (decompression, base64
  // decode, IDB spill) so no single main-thread task grows past ~10 ms at 1x (and Chrome never
  // shows the "Page unresponsive" dialog on a slow Chromebook).
  var __yieldChannel = null, __yieldQueue = [];
  function yieldToBrowser() {
    if (typeof scheduler !== "undefined" && typeof scheduler.yield === "function") return scheduler.yield();
    return new Promise(function (resolve) {
      if (!__yieldChannel) {
        __yieldChannel = new MessageChannel();
        __yieldChannel.port1.onmessage = function () { var r = __yieldQueue.shift(); if (r) r(); };
      }
      __yieldQueue.push(resolve);
      __yieldChannel.port2.postMessage(0);
    });
  }

  var build = JSON.parse($("orca-build").textContent);
  $("orca-build").textContent = "";
  var wasmBase64 = $("orca-wasm").textContent.trim();
  $("orca-wasm").textContent = "";
  var workerSrc = $("orca-worker-src").textContent;
  $("orca-worker-src").textContent = "";
  // BORC-65: decode the Blood wasm once and drop the base64 string (DOM text + closure var);
  // orca_blood_loader.js consumes __ORCA_BLOOD_WASM_U8 and clears it after compiling the module.
  // BORC-95: ST embeds the Blood wasm brotli-compressed (build.wasmBrBytes) to stay under GitHub's
  // 100 MiB file limit; bootGui decodes it asynchronously (chunked, yielding) before the GUI
  // script runs, and the non-GUI probe decodes it synchronously at the bottom of this file.
  var bloodBytes = null;
  function decodeBloodSync() {
    var raw = b64ToBytes(wasmBase64);
    wasmBase64 = "";
    return build.wasmBrBytes ? brotliDecompress(null, raw, build.wasmBytes) : raw;
  }
  async function decodeBloodAsync() {
    var raw = await b64ToBytesAsync(wasmBase64);
    wasmBase64 = "";
    return build.wasmBrBytes ? await brotliDecompressAsync(null, raw, build.wasmBytes) : raw;
  }
  globalThis.__ORCA_BLOOD_WASM_B64 = "";

  // BORC-89: Blood RPC worker. The heavy Blood calls (session create/upload/step/result/export,
  // support preview, preset index, convex hull, G-code processing) run in this worker; the
  // async bridge wrappers patched into orcaslicer.js await its replies while JSPI suspends the
  // GUI wasm stack, so the page's main thread stays responsive during slicing and export.
  // The worker also compiles the Blood module off the main thread and hands the compiled
  // WebAssembly.Module back for the synchronous probe/selftest instance.
  function createBloodRpc() {
    var worker = null, workerSrcText = null, initBytes = null, nextId = 1, pending = new Map(), initError = null;
    var liveSessions = new Set(), idleTimer = null;
    // BORC-90: the worker's Blood instance holds ~16 MB of wasm memory plus its own V8 isolate
    // (~48 MiB of renderer RSS) and is only needed while a session is open or a call is in
    // flight. Terminate it a couple of seconds after the last call once no session is live, and
    // recreate it on demand from the precompiled module (the worker's Blood memory never
    // shrinks, so this also releases the slicing high-water between slices).
    var IDLE_MS = 2000;
    function clearIdle() {
      if (idleTimer !== null) { clearTimeout(idleTimer); idleTimer = null; }
    }
    function scheduleIdle() {
      clearIdle();
      if (pending.size || liveSessions.size || !worker) return;
      idleTimer = setTimeout(function () {
        idleTimer = null;
        if (pending.size || liveSessions.size || !worker) return;
        var w = worker;
        worker = null;
        try { w.terminate(); } catch (e) {}
      }, IDLE_MS);
    }
    function ensure() {
      if (worker) return worker;
      if (workerSrcText === null) {
        var el = $("orca-blood-rpc-worker-src");
        workerSrcText = el ? el.textContent : "";
        if (el) el.textContent = "";
      }
      if (!workerSrcText) return null;
      initError = null;
      var url = URL.createObjectURL(new Blob([workerSrcText], { type: "text/javascript" }));
      var w = new Worker(url);
      URL.revokeObjectURL(url);
      worker = w;
      w.onmessage = function (ev) {
        if (worker !== w) return;
        var m = ev.data || {};
        if (m.type === "module") {
          globalThis.__ORCA_BLOOD_PRECOMPILED_MODULE__ = m.module;
          globalThis.__ORCA_BLOOD_WASM_U8 = null;
          initBytes = null;
          bloodBytes = null;
          return;
        }
        if (m.type === "init-error") { initError = m.error || "init failed"; return; }
        if (m.type === "ready") { scheduleIdle(); return; }
        if (m.type === "reply" && m.id && pending.has(m.id)) {
          var p = pending.get(m.id);
          pending.delete(m.id);
          if (m.error) p.reject(new Error(m.error));
          else {
            if (m.result && m.result.error) console.error("[borca] blood rpc error: " + m.result.error);
            p.resolve(m.result);
          }
          scheduleIdle();
        }
      };
      w.onerror = function (ev) {
        var err = new Error("blood rpc worker error: " + (ev.message || "unknown"));
        pending.forEach(function (p) { p.reject(err); });
        pending.clear();
        liveSessions.clear();
        if (worker === w) { worker = null; try { w.terminate(); } catch (e) {} }
      };
      var mod = globalThis.__ORCA_BLOOD_PRECOMPILED_MODULE__;
      if (mod) w.postMessage({ type: "init", module: mod });
      else if (initBytes || bloodBytes || globalThis.__ORCA_BLOOD_WASM_U8) {
        // BORC-95: the main-realm Blood loader clears __ORCA_BLOOD_WASM_U8 after compiling its
        // module, so keep the closure's bloodBytes (nulled once the worker posts the module).
        if (!initBytes) initBytes = bloodBytes || globalThis.__ORCA_BLOOD_WASM_U8;
        w.postMessage({ type: "init", bytes: initBytes });
      } else { worker = null; try { w.terminate(); } catch (e) {} return null; }
      return w;
    }
    function call(op, args, transfers) {
      return new Promise(function (resolve, reject) {
        try {
          clearIdle();
          var w = ensure();
          if (!w) { reject(new Error("blood rpc worker unavailable")); return; }
          var id = nextId++;
          var t0 = performance.now();
          pending.set(id, {
            resolve: function (r) {
              var ms = performance.now() - t0;
              if (ms > 20) console.log("[borca] blood rpc " + op + " " + ms.toFixed(1) + " ms");
              if (op === "session_create") { if (r && typeof r.res === "number" && r.res >= 0) liveSessions.add(r.res); }
              else if (op === "destroy" || op === "cancel") liveSessions.delete(args && args[0]);
              resolve(r);
            },
            reject: reject
          });
          w.postMessage({ type: "call", id: id, op: op, args: args || [] }, transfers || []);
        } catch (e) { reject(e); }
      });
    }
    return { call: call, ensure: ensure };
  }
  var bloodRpc = createBloodRpc();
  window.__BORCA_BLOOD_RPC__ = bloodRpc;

  $("build-meta").textContent = "abi " + build.abi + " · wasm " + build.wasmBytes + " B · sha256 " + build.sha256.slice(0, 12) +
    (build.gui ? " · gui " + build.gui.version : "");
  $("fact-wasm-bytes").textContent = build.wasmBytes.toLocaleString() + " B";
  $("fact-sha").textContent = build.sha256.slice(0, 16) + "…";

  function setStatus(state, text) {
    var el = $("status");
    el.className = "status status--" + state;
    el.dataset.state = state;
    $("status-text").textContent = text;
  }

  function fail(message) {
    setStatus("error", "WASM ROUNDTRIP FAILED");
    $("probe-output").textContent = message;
    window.__BORCA_RESULT__ = { ok: false, error: message };
  }

  function render(result) {
    $("fact-abi").textContent = String(result.abi);
    $("fact-add").textContent = String(result.add);
    $("fact-checksum").textContent = String(result.checksum);
    $("fact-imports").textContent = result.imports === 0
      ? "0 (zero host imports)"
      : String(result.imports) + " (" + result.importNames.join(", ") + ")";
    $("fact-instantiate").textContent = result.instantiateMs.toFixed(2) + " ms";
    $("fact-roundtrip").textContent = result.roundtripMs.toFixed(2) + " ms";
    $("fact-memory").textContent = (result.memoryBytes / 1048576).toFixed(2) + " MB (" + (result.memoryBytes / 65536) + " pages)";
    $("fact-exports").textContent = result.exports.join(", ");
    $("probe-output").textContent = result.report;

    var ok = result.abi === 1 &&
      result.add === 42 &&
      result.imports === 0 &&
      result.reusedScratch &&
      result.report.indexOf("G28") !== -1 &&
      result.report.indexOf("; layers: 5") !== -1;
    if (!ok) {
      fail("probe assertions failed: " + JSON.stringify(result));
      return;
    }
    setStatus("ok", "WASM ROUNDTRIP OK");
    window.__BORCA_RESULT__ = { ok: true, result: result };
  }

  function runBloodProbe() {
    try {
      var blob = new Blob([workerSrc], { type: "text/javascript" });
      var url = URL.createObjectURL(blob);
      var worker = new Worker(url);
      var timeout = setTimeout(function () {
        fail("worker timed out after 10s");
        worker.terminate();
      }, 10000);

      worker.onmessage = function (ev) {
        var msg = ev.data || {};
        if (msg.type === "probe-result") {
          clearTimeout(timeout);
          render(msg.result);
          worker.terminate();
          URL.revokeObjectURL(url);
        } else if (msg.type === "probe-error") {
          clearTimeout(timeout);
          fail(msg.error);
          worker.terminate();
          URL.revokeObjectURL(url);
        }
      };
      worker.onerror = function (ev) {
        clearTimeout(timeout);
        fail("worker error: " + (ev.message || "unknown"));
      };
      worker.postMessage({ type: "probe", wasmBytes: bloodBytes });
      bloodBytes = null;
    } catch (err) {
      fail(String((err && err.stack) || err));
    }
  }

  // ---------------------------------------------------------------------------
  // OrcaSlicer GUI boot
  // ---------------------------------------------------------------------------

  var gui = build.gui || null;
  var guiState = window.__BORCA_GUI__ = {
    present: !!gui,
    ready: false,
    error: null,
    timings: {},
    bytes: {}
  };

  function overlay(text, frac) {
    var t = $("progress-text");
    var b = $("progress-bar-position");
    if (t) t.textContent = text;
    if (b && typeof frac === "number") b.style.width = Math.max(0, Math.min(100, frac * 100)).toFixed(1) + "%";
  }

  function hideOverlay() {
    var c = $("progress-container");
    if (c) c.style.display = "none";
  }

  function b64ToBytes(b64) {
    if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(b64);
    if (b64.indexOf("\n") >= 0 || b64.indexOf("\r") >= 0 || b64.indexOf(" ") >= 0 || b64.indexOf("\t") >= 0) b64 = b64.replace(/\s+/g, "");
    var n = b64.length;
    var pad = b64.charCodeAt(n - 1) === 61 ? (b64.charCodeAt(n - 2) === 61 ? 2 : 1) : 0;
    var out = new Uint8Array((n / 4) * 3 - pad);
    var CHUNK = 4 * 1024 * 1024;
    var o = 0;
    for (var i = 0; i < n; i += CHUNK) {
      var s = atob(b64.slice(i, Math.min(n, i + CHUNK)));
      for (var j = 0, m = s.length; j < m; j++) out[o++] = s.charCodeAt(j);
    }
    return out;
  }

  function brotliDecompress(B, compressed, rawSize, onProgress) {
    if (!B) B = loadBrotliDecoder();
    brotliLastUse = performance.now();
    brotliActive++;
    scheduleBrotliRelease();
    try {
      var out = new Uint8Array(rawSize);
      var stream = new B.BrotliDecStream();
      // BORC-76: smaller decoder input buffer: the decoder's wasm memory never shrinks, so its high-water is
      // the ring buffer + the input and output buffers allocated inside it.
      var IN = 512 * 1024;
      var OUT = 1024 * 1024;
      var ip = 0, op = 0;
      try {
        while (true) {
          var chunk = ip < compressed.length
            ? compressed.subarray(ip, Math.min(compressed.length, ip + IN))
            : new Uint8Array(0);
          var r = stream.dec(chunk, OUT);
          var code = r.code;
          var buf = r.buf;
          var got = buf.length;
          var consumed = r.input_offset;
          if (got) { out.set(buf, op); op += got; }
          ip += consumed;
          r.free();
          if (onProgress) onProgress(op / rawSize);
          if (code === 1) break;
          if (code === 2 && chunk.length === 0) throw new Error("brotli: needs more input at end");
          if (code !== 2 && code !== 3) throw new Error("brotli: unexpected result code " + code);
          if (code === 3 && got === 0 && consumed === 0) throw new Error("brotli: stalled");
        }
      } finally {
        try { stream.free(); } catch (e) {}
      }
      if (op !== rawSize) throw new Error("brotli: decoded " + op + " bytes, expected " + rawSize);
      return out;
    } finally {
      brotliActive--;
    }
  }

  // BORC-89: chunked, yielding variants. The decode loop yields to the browser whenever a slice
  // has run for more than ~6 ms of wall time, so a 36 MB wasm or an 8 MB font never becomes one
  // long main-thread task (at 20x CPU throttle a 50 ms task would be a 1 s stall).
  async function b64ToBytesAsync(b64) {
    if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(b64);
    if (b64.indexOf("\n") >= 0 || b64.indexOf("\r") >= 0 || b64.indexOf(" ") >= 0 || b64.indexOf("\t") >= 0) b64 = b64.replace(/\s+/g, "");
    var n = b64.length;
    var pad = b64.charCodeAt(n - 1) === 61 ? (b64.charCodeAt(n - 2) === 61 ? 2 : 1) : 0;
    var out = new Uint8Array((n / 4) * 3 - pad);
    var CHUNK = 1024 * 1024;
    var o = 0, last = performance.now();
    for (var i = 0; i < n; i += CHUNK) {
      var s = atob(b64.slice(i, Math.min(n, i + CHUNK)));
      for (var j = 0, m = s.length; j < m; j++) out[o++] = s.charCodeAt(j);
      if (performance.now() - last > 6) { await yieldToBrowser(); last = performance.now(); }
    }
    return out;
  }

  async function brotliDecompressAsync(B, compressed, rawSize, onProgress, outChunk) {
    if (!B) B = loadBrotliDecoder();
    brotliLastUse = performance.now();
    brotliActive++;
    scheduleBrotliRelease();
    try {
      var out = new Uint8Array(rawSize);
      var stream = new B.BrotliDecStream();
      var IN = 512 * 1024;
      var OUT = outChunk || 1024 * 1024;
      var ip = 0, op = 0, last = performance.now();
      try {
        while (true) {
          var chunk = ip < compressed.length
            ? compressed.subarray(ip, Math.min(compressed.length, ip + IN))
            : new Uint8Array(0);
          var r = stream.dec(chunk, OUT);
          var code = r.code;
          var buf = r.buf;
          var got = buf.length;
          var consumed = r.input_offset;
          if (got) { out.set(buf, op); op += got; }
          ip += consumed;
          r.free();
          if (onProgress) onProgress(op / rawSize);
          if (code === 1) break;
          if (code === 2 && chunk.length === 0) throw new Error("brotli: needs more input at end");
          if (code !== 2 && code !== 3) throw new Error("brotli: unexpected result code " + code);
          if (code === 3 && got === 0 && consumed === 0) throw new Error("brotli: stalled");
          if (performance.now() - last > 6) { await yieldToBrowser(); last = performance.now(); }
        }
      } finally {
        try { stream.free(); } catch (e) {}
      }
      if (op !== rawSize) throw new Error("brotli: decoded " + op + " bytes, expected " + rawSize);
      return out;
    } finally {
      brotliActive--;
    }
  }

  // BORC-90: the decoder's wasm memory grows to ~10.5 MB while decompressing the GUI wasm and never
  // shrinks. Keep the small source/wasm/module and drop the decoder instance when no chunk has been
  // decompressed for a while; the next lazy chunk load recreates it (a fresh glue closure + instance).
  var brotliSrc = null, brotliWasmBytes = null, brotliModule = null, brotliLastUse = 0, brotliReleaseTimer = null, brotliActive = 0, brotliBootDone = false;
  function loadBrotliDecoder() {
    if (globalThis.__BrotliDecWasm) return globalThis.__BrotliDecWasm;
    if (brotliSrc === null) {
      brotliWasmBytes = b64ToBytes($("orca-brotli-dec-wasm").textContent);
      $("orca-brotli-dec-wasm").textContent = "";
      brotliSrc = $("orca-brotli-dec-js").textContent;
      $("orca-brotli-dec-js").textContent = "";
    }
    (new Function(brotliSrc))();
    var B = globalThis.__BrotliDecWasm;
    if (!B) throw new Error("brotli decoder did not initialize");
    if (!brotliModule) brotliModule = new WebAssembly.Module(brotliWasmBytes);
    B.initSync({ module: brotliModule });
    return B;
  }
  function scheduleBrotliRelease() {
    if (!brotliBootDone || brotliReleaseTimer !== null) return;
    brotliReleaseTimer = setTimeout(function () {
      brotliReleaseTimer = null;
      if (brotliActive > 0 || performance.now() - brotliLastUse < 500) { scheduleBrotliRelease(); return; }
      globalThis.__BrotliDecWasm = null;
    }, 600);
  }

  // ---------------------------------------------------------------------------
  // Lazy MEMFS data chunks (ST build): the Emscripten data preload is split into a
  // small boot chunk (passed to getPreloadedPackage) and brotli-compressed lazy chunks
  // embedded as #orca-chunk-<id> script tags. The compressed bytes are spilled to
  // IndexedDB once (keyed by the bundle's data sha256) and the ArrayBuffers are freed;
  // a chunk is read back from IndexedDB and decompressed into MEMFS the first time the
  // program opens one of its files (FS.open returns a Promise for that read; the
  // generated JS wraps __syscall_openat in WebAssembly.Suspending so the wasm stack
  // suspends under main()'s promising wrapper). If IndexedDB is unavailable the loader
  // falls back to keeping the compressed ArrayBuffers in memory as before.
  // ---------------------------------------------------------------------------
  function prepareLazy(cfg, onProgress) {
    var metaEl = $("orca-lazy-meta");
    var meta = JSON.parse(metaEl.textContent);
    metaEl.textContent = "";
    var chunks = meta.chunks;
    var totalRaw = 0, totalBr = 0;
    for (var i = 0; i < chunks.length; i++) {
      var ch = chunks[i];
      var el = $("orca-chunk-" + ch.id);
      if (!el) throw new Error("missing lazy chunk script #orca-chunk-" + ch.id);
      ch.el = el;
      ch.br = null;
      ch.raw = null;
      ch.entries = [];
      ch.openStreams = 0;
      ch.lastUse = 0;
      ch.loadedOnce = false;
      ch.loading = null;
      totalRaw += ch.rawSize;
      var n = el.textContent.length;
      var pad = n && el.textContent.charCodeAt(n - 1) === 61 ? (el.textContent.charCodeAt(n - 2) === 61 ? 2 : 1) : 0;
      totalBr += (n / 4) * 3 - pad;
    }
    if (build.gui && build.gui.lazy && build.gui.lazy.totalBrBytes) totalBr = build.gui.lazy.totalBrBytes;
    var byPath = new Map();
    var EMPTY = new Uint8Array(0);
    var stats = { chunks: chunks.length, loaded: 0, loads: [], unloads: 0, totalRaw: totalRaw, totalBr: totalBr, idb: "pending", idbReads: 0, idbErrors: 0, truncateMisses: 0, renameMisses: 0 };
    var unloadableChunks = [];
    for (var i = 0; i < chunks.length; i++) if (chunks[i].unloadable) unloadableChunks.push(chunks[i]);
    var IDLE_MS = 60;
    var unloadTimer = null;
    var fontsPosted = false;

    // --- IndexedDB spill -----------------------------------------------------
    var IDB_NAME = "borca-lazy-v1";
    var IDB_STORE = "chunks";
    var bundleId = ((build.gui && build.gui.dataSha256) ? String(build.gui.dataSha256).slice(0, 16) : "b") + ":" + totalBr;
    var idbState = { db: null, ok: false, error: null };
    for (var i = 0; i < chunks.length; i++) chunks[i].key = bundleId + ":" + chunks[i].id;

    function idbOpen() {
      return new Promise(function (resolve) {
        try {
          if (typeof indexedDB === "undefined") { resolve(null); return; }
          var req = indexedDB.open(IDB_NAME, 1);
          req.onupgradeneeded = function () { try { req.result.createObjectStore(IDB_STORE); } catch (e) {} };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { resolve(null); };
          req.onblocked = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }
    function idbGet(db, key) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, "readonly");
          var g = tx.objectStore(IDB_STORE).get(key);
          g.onsuccess = function () { resolve(g.result || null); };
          g.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }
    function idbPut(db, items, clearFirst) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, "readwrite");
          var st = tx.objectStore(IDB_STORE);
          if (clearFirst) st.clear();
          for (var i = 0; i < items.length; i++) st.put(items[i][1], items[i][0]);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    }

    function loadChunk(ch) {
      if (ch.raw) return;
      if (!ch.br) throw new Error("lazy chunk not resident: " + ch.name);
      var t0 = performance.now();
      var raw = brotliDecompress(null, ch.br, ch.rawSize);
      if (idbState.ok || !ch.unloadable) ch.br = null;
      ch.raw = raw;
      ch.loadedOnce = true;
      ch.lastUse = performance.now();
      for (var i = 0; i < ch.entries.length; i++) {
        var e = ch.entries[i];
        var node = e.node;
        if (node && node.usedBytes === e.len && node.contents.length === 0) {
          node.contents = raw.subarray(e.off, e.off + e.len);
          node.usedBytes = e.len;
        }
      }
      stats.loaded++;
      var ms = Math.round((performance.now() - t0) * 10) / 10;
      stats.loads.push({ name: ch.name, raw: ch.rawSize, ms: ms });
      console.log("[borca] lazy chunk " + ch.name + " loaded: " + ch.rawSize + " B in " + ms + " ms");
      if (ch.unloadable) scheduleUnload();
    }

    // BORC-89: chunked decompression for lazy chunks (fonts, profiles, images). Yields to the
    // browser between brotli slices so an 8 MB font is not one 50 ms main-thread task.
    async function loadChunkChunked(ch) {
      if (ch.raw) return;
      if (!ch.br) throw new Error("lazy chunk not resident: " + ch.name);
      var t0 = performance.now();
      var raw = await brotliDecompressAsync(null, ch.br, ch.rawSize);
      if (idbState.ok || !ch.unloadable) ch.br = null;
      ch.raw = raw;
      ch.loadedOnce = true;
      ch.lastUse = performance.now();
      for (var i = 0; i < ch.entries.length; i++) {
        var e = ch.entries[i];
        var node = e.node;
        if (node && node.usedBytes === e.len && node.contents.length === 0) {
          node.contents = raw.subarray(e.off, e.off + e.len);
          node.usedBytes = e.len;
        }
      }
      stats.loaded++;
      var ms = Math.round((performance.now() - t0) * 10) / 10;
      stats.loads.push({ name: ch.name, raw: ch.rawSize, ms: ms });
      console.log("[borca] lazy chunk " + ch.name + " loaded: " + ch.rawSize + " B in " + ms + " ms");
      if (ch.unloadable) scheduleUnload();
    }

    function loadChunkAsync(ch) {
      if (ch.raw) return Promise.resolve();
      if (ch.br) return loadChunkChunked(ch);
      if (ch.loading) return ch.loading;
      if (!idbState.ok || !idbState.db) return Promise.reject(new Error("lazy chunk not resident and no IndexedDB: " + ch.name));
      ch.loading = idbGet(idbState.db, ch.key).then(function (buf) {
        ch.loading = null;
        if (!buf) throw new Error("lazy chunk missing from IndexedDB: " + ch.name);
        if (!ch.raw && !ch.br) {
          stats.idbReads++;
          ch.br = new Uint8Array(buf);
          return loadChunkChunked(ch);
        }
      }, function (e) {
        ch.loading = null;
        stats.idbErrors++;
        throw e;
      });
      return ch.loading;
    }

    // BORC-89: decompress the font chunks asynchronously before the GUI script runs, so the
    // first paint's synchronous FS.open in app-fonts.js finds them already resident.
    async function preloadFonts() {
      var fonts = [];
      for (var i = 0; i < chunks.length; i++) if (chunks[i].name.indexOf("fonts/") === 0) fonts.push(chunks[i]);
      for (var i = 0; i < fonts.length; i++) {
        var ch = fonts[i];
        if (ch.raw) continue;
        try {
          if (!ch.br && idbState.ok && idbState.db) {
            var buf = await idbGet(idbState.db, ch.key);
            if (buf && !ch.raw && !ch.br) { ch.br = new Uint8Array(buf); stats.idbReads++; }
          }
          if (ch.br && !ch.raw) {
            var t0 = performance.now();
            var raw = await brotliDecompressAsync(null, ch.br, ch.rawSize);
            if (idbState.ok || !ch.unloadable) ch.br = null;
            ch.raw = raw;
            ch.loadedOnce = true;
            ch.lastUse = performance.now();
            stats.loaded++;
            var ms = Math.round((performance.now() - t0) * 10) / 10;
            stats.loads.push({ name: ch.name, raw: ch.rawSize, ms: ms });
            console.log("[borca] lazy chunk " + ch.name + " preloaded: " + ch.rawSize + " B in " + ms + " ms");
          }
        } catch (e) { console.warn("[borca] font preload failed for " + ch.name + ": " + e); }
      }
    }

    function unloadChunk(ch) {
      if (!ch.raw || !ch.unloadable || ch.openStreams > 0) return;
      var raw = ch.raw;
      ch.raw = null;
      for (var i = 0; i < ch.entries.length; i++) {
        var e = ch.entries[i];
        var node = e.node;
        if (node && node.contents.buffer === raw.buffer) {
          node.contents = EMPTY;
          node.usedBytes = e.len;
        }
      }
      if (idbState.ok) ch.br = null;
      stats.loaded--;
      stats.unloads++;
      console.log("[borca] lazy chunk " + ch.name + " unloaded (" + (idbState.ok ? "compressed in IndexedDB" : "kept compressed " + (ch.br ? ch.br.length : 0) + " B") + ")");
    }

    function maybeUnload() {
      if (!Module.wxFontFaces || Module.wxFontFaces.length) return;
      var now = performance.now();
      var pending = false;
      for (var i = 0; i < unloadableChunks.length; i++) {
        var ch = unloadableChunks[i];
        if (!ch.raw) continue;
        if (ch.openStreams > 0 || now - ch.lastUse < IDLE_MS) { pending = true; continue; }
        unloadChunk(ch);
      }
      if (pending) scheduleUnload();
    }

    var unloadTimerAt = 0;
    function scheduleUnload() {
      var now = performance.now();
      if (unloadTimer !== null) return;
      unloadTimerAt = now + IDLE_MS;
      unloadTimer = setTimeout(function () { unloadTimer = null; unloadTimerAt = 0; maybeUnload(); }, IDLE_MS);
    }

    function entryFor(FS, path) {
      var e = byPath.get(path);
      if (e !== undefined) return e;
      if (path.charCodeAt(0) !== 47 || path.indexOf("//") >= 0 || path.indexOf("/.") >= 0) {
        try {
          // BORC-90: follow symlinks (the system preset dir links to the lazy resource files)
          var lk = FS.lookupPath(path, { follow: true });
          if (lk && lk.node && lk.node.__orcaLazy) return lk.node.__orcaLazy;
        } catch (err) {}
      }
      return undefined;
    }

    function install() {
      var FS = Module.FS;
      if (!FS) throw new Error("Module.FS missing");
      var dirNodes = new Map();
      for (var ci = 0; ci < chunks.length; ci++) {
        var ch = chunks[ci];
        for (var i = 0; i < ch.files.length; i++) {
          var f = ch.files[i];
          var path = f[0], off = f[1], len = f[2];
          var slash = path.lastIndexOf("/");
          var dir = slash <= 0 ? "/" : path.slice(0, slash);
          var name = path.slice(slash + 1);
          var dirNode = dirNodes.get(dir);
          if (!dirNode) {
            try { dirNode = FS.lookupPath(dir, { follow: true }).node; }
            catch (err) { FS.mkdirTree(dir); dirNode = FS.lookupPath(dir, { follow: true }).node; }
            dirNodes.set(dir, dirNode);
          }
          var node = dirNode.node_ops.mknod(dirNode, name, 32768 | 511, 0);
          node.usedBytes = len;
          if (ch.raw) { node.contents = ch.raw.subarray(off, off + len); }
          var entry = { chunk: ch, off: off, len: len, node: node };
          node.__orcaLazy = entry;
          ch.entries.push(entry);
          byPath.set(path, entry);
        }
      }
      var origOpen = FS.open;
      FS.open = function (path, flags, mode) {
        var args = arguments;
        if (typeof path === "string") {
          var e = entryFor(FS, path);
          if (e !== undefined && !e.chunk.raw) {
            var ch = e.chunk;
            if (ch.br && ch.name.indexOf("fonts/") === 0 && !fontsPosted) {
              // app-fonts.js opens fonts synchronously before main(); preloadFonts() normally
              // makes them resident first, so this is only the no-IndexedDB fallback. After
              // wxPostFonts the font atlas build reopens them from C++, which can await the
              // chunked async load.
              loadChunk(ch);
            } else {
              return loadChunkAsync(ch).then(function () {
                var st = origOpen.apply(FS, args);
                if (st && st.node && st.node.__orcaLazy) {
                  var c2 = st.node.__orcaLazy.chunk;
                  c2.openStreams++;
                  c2.lastUse = performance.now();
                }
                return st;
              });
            }
          }
        }
        var st = origOpen.apply(this, arguments);
        if (st && st.node && st.node.__orcaLazy) {
          var ch2 = st.node.__orcaLazy.chunk;
          ch2.openStreams++;
          ch2.lastUse = performance.now();
        }
        return st;
      };
      var origClose = FS.close;
      FS.close = function (stream) {
        var r = origClose.apply(this, arguments);
        if (stream && stream.node && stream.node.__orcaLazy) {
          var ch = stream.node.__orcaLazy.chunk;
          if (ch.openStreams > 0) ch.openStreams--;
          ch.lastUse = performance.now();
          if (ch.unloadable) scheduleUnload();
        }
        return r;
      };
      var origTruncate = FS.truncate;
      FS.truncate = function (path, len) {
        if (typeof path === "string") {
          var e = entryFor(FS, path);
          if (e !== undefined && !e.chunk.raw) {
            if (e.chunk.br) loadChunk(e.chunk);
            else { stats.truncateMisses++; console.warn("[borca] lazy truncate on non-resident chunk " + e.chunk.name); }
          }
        }
        return origTruncate.apply(this, arguments);
      };
      var origRename = FS.rename;
      FS.rename = function (oldPath, newPath) {
        if (typeof oldPath === "string") {
          var e = entryFor(FS, oldPath);
          if (e !== undefined && !e.chunk.raw) {
            if (e.chunk.br) loadChunk(e.chunk);
            else { stats.renameMisses++; console.warn("[borca] lazy rename on non-resident chunk " + e.chunk.name); }
          }
        }
        return origRename.apply(this, arguments);
      };
      if (unloadableChunks.length && typeof Module.wxPostFonts === "function" && !globalThis.__BORCA_NO_UNLOAD__) {
        var origPost = Module.wxPostFonts;
        Module.wxPostFonts = function () {
          var r = origPost.apply(this, arguments);
          fontsPosted = true;
          try {
            if (!Module.wxFontFaces || Module.wxFontFaces.length === 0) maybeUnload();
          } catch (err) {}
          return r;
        };
      }
      console.log("[borca] lazy MEMFS installed: " + chunks.length + " chunks (" + unloadableChunks.length + " unloadable), " + byPath.size + " files, " + totalBr + " B compressed, " + totalRaw + " B on demand");
    }

    // Spill the compressed chunks to IndexedDB (first boot) or reuse the stored copy
    // (later boots: the DOM base64 is cleared without decoding and the font chunks
    // app-fonts.js reads synchronously are preloaded). Resolves to true when IDB holds
    // the bundle and the in-memory ArrayBuffers have been freed; if IndexedDB is
    // unavailable or the write fails the base64 is decoded into ArrayBuffers instead
    // (the pre-BORC-78 behavior: unloadable chunks keep their compressed bytes).
    async function decodeAll() {
      var items = [];
      var last = performance.now();
      for (var i = 0; i < chunks.length; i++) {
        var ch = chunks[i];
        var b64 = ch.el.textContent;
        ch.el.textContent = "";
        ch.br = b64ToBytes(b64);
        items.push([ch.key, ch.br.buffer]);
        if (onProgress) onProgress((i + 1) / chunks.length);
        if (performance.now() - last > 6) { await yieldToBrowser(); last = performance.now(); }
      }
      return items;
    }
    // BORC-90: spill the compressed chunks in small batches so the decoded ArrayBuffers of the
    // whole bundle (63 MB) are never alive at once; each batch is freed once the next batch's
    // transaction commits (the previous batch stays resident until then, so a failed put leaves
    // every chunk readable either from IndexedDB or from memory).
    async function spillAll(db) {
      var BATCH = 8;
      var last = performance.now();
      var first = true, committed = 0, prev = null;
      for (var i = 0; i < chunks.length; i += BATCH) {
        var batch = [];
        var end = Math.min(chunks.length, i + BATCH);
        for (var j = i; j < end; j++) {
          var ch = chunks[j];
          var b64 = ch.el.textContent;
          ch.el.textContent = "";
          ch.br = b64ToBytes(b64);
          batch.push([ch.key, ch.br.buffer]);
          if (onProgress) onProgress((j + 1) / chunks.length);
        }
        var ok = await idbPut(db, batch, first);
        first = false;
        if (!ok) {
          if (committed > 0) { idbState.ok = true; stats.idb = "partial"; }
          for (var m = i; m < chunks.length; m++) {
            var c = chunks[m];
            if (!c.br && !c.raw && c.el.textContent.length) { c.br = b64ToBytes(c.el.textContent); c.el.textContent = ""; }
          }
          return false;
        }
        committed++;
        if (prev) for (var k = 0; k < prev.length; k++) { if (!prev[k].raw) prev[k].br = null; }
        prev = [];
        for (var k2 = i; k2 < end; k2++) prev.push(chunks[k2]);
        batch = null;
        if (performance.now() - last > 6) { await yieldToBrowser(); last = performance.now(); }
      }
      if (prev) for (var k3 = 0; k3 < prev.length; k3++) { if (!prev[k3].raw) prev[k3].br = null; }
      return await idbPut(db, [[bundleId + ":meta", { count: chunks.length, totalBr: totalBr, at: Date.now() }]], false);
    }
    var ready = idbOpen().then(async function (db) {
      if (!db) { await decodeAll(); idbState.error = "indexedDB unavailable"; stats.idb = "unavailable"; return false; }
      idbState.db = db;
      var metaRec = await idbGet(db, bundleId + ":meta");
      if (metaRec && metaRec.count === chunks.length && metaRec.totalBr === totalBr) {
        for (var i = 0; i < chunks.length; i++) chunks[i].el.textContent = "";
        idbState.ok = true;
        stats.idb = "cached";
        var fonts = [];
        for (var i = 0; i < chunks.length; i++) if (chunks[i].name.indexOf("fonts/") === 0) fonts.push(chunks[i]);
        await Promise.all(fonts.map(function (c) {
          return idbGet(db, c.key).then(function (buf) {
            if (buf && !c.raw && !c.br) { c.br = new Uint8Array(buf); stats.idbReads++; }
          });
        }));
        return true;
      }
      var ok = await spillAll(db);
      if (!ok) { idbState.error = "idb put failed"; stats.idb = "put-failed"; return false; }
      idbState.ok = true;
      stats.idb = "spilled";
      for (var i = 0; i < chunks.length; i++) {
        var ch = chunks[i];
        if (ch.name.indexOf("fonts/") === 0 && !ch.loadedOnce) continue;
        if (!ch.raw) ch.br = null;
      }
      return true;
    }).catch(async function (e) {
      idbState.error = String(e);
      stats.idb = "error";
      for (var i = 0; i < chunks.length; i++) {
        var ch = chunks[i];
        if (!ch.br && !ch.raw && ch.el.textContent.length) { ch.br = await b64ToBytesAsync(ch.el.textContent); ch.el.textContent = ""; }
      }
      return false;
    });

    var api = { chunks: chunks, stats: stats, loadChunk: loadChunk, loadChunkAsync: loadChunkAsync, preloadFonts: preloadFonts, unloadChunk: unloadChunk, maybeUnload: maybeUnload, install: install, byPath: byPath, ready: ready, idbState: idbState, bundleId: bundleId };
    window.__BORCA_LAZY__ = api;
    return api;
  }

  // ---------------------------------------------------------------------------
  // Deferred wasm-split modules (ST build): non-boot code moved out of the primary
  // wasm by wasm-split into secondary modules (orcaslicer.<id>.wasm), embedded
  // brotli-compressed as #orca-gui-split-<id>-br script tags. The primary's
  // placeholder imports call Module.loadSplitModule(secondaryFile, imports, base)
  // on first use; we decompress and instantiate synchronously (each module is
  // <= 8 MB, Chrome's main-thread sync WebAssembly.Module limit) and cache it.
  // ---------------------------------------------------------------------------
  function prepareSplit(cfg) {
    var mods = [];
    var byId = {};
    var totalRaw = 0, totalBr = 0;
    for (var i = 0; i < cfg.modules.length; i++) {
      var m = cfg.modules[i];
      var el = $("orca-gui-split-" + m.id + "-br");
      if (!el) throw new Error("missing split module script #orca-gui-split-" + m.id + "-br");
      var b64 = el.textContent;
      el.textContent = "";
      var br = b64ToBytes(b64);
      var mod = { id: m.id, br: br, rawSize: m.rawBytes, loaded: false, instance: null };
      mods.push(mod);
      byId[m.id] = mod;
      totalRaw += m.rawBytes;
      totalBr += br.length;
    }
    var stats = { modules: mods.length, loaded: 0, loads: [], totalRaw: totalRaw, totalBr: totalBr };
    function load(secondaryFile, imports, base) {
      var id = "deferred";
      var mm = /\.([A-Za-z0-9_]+)\.wasm$/.exec(secondaryFile || "");
      if (mm) id = mm[1];
      var mod = byId[id];
      if (!mod) throw new Error("unknown split module " + secondaryFile);
      if (mod.loaded) return mod.instance;
      var t0 = performance.now();
      if (window.__BORCA_SPLIT_TRACE) console.log("[borca] split load stack: " + String(new Error().stack || "").split("\n").slice(1, 9).join(" | "));
      var raw = brotliDecompress(null, mod.br, mod.rawSize);
      var wasmMod = new WebAssembly.Module(raw);
      var inst = new WebAssembly.Instance(wasmMod, imports);
      mod.instance = inst;
      mod.loaded = true;
      mod.br = null;
      stats.loaded++;
      var ms = Math.round((performance.now() - t0) * 10) / 10;
      stats.loads.push({ id: id, raw: mod.rawSize, ms: ms, base: base });
      console.log("[borca] split module " + id + " loaded: " + mod.rawSize + " B in " + ms + " ms (table #" + base + ")");
      return inst;
    }
    var api = { modules: mods, stats: stats, load: load };
    window.__BORCA_SPLIT__ = api;
    console.log("[borca] split modules prepared: " + mods.length + " (" + totalBr + " B compressed, " + totalRaw + " B on demand)");
    return api;
  }

  // ---------------------------------------------------------------------------
  // Persistent user state (BORC-82): the GUI keeps OrcaSlicer.conf (printer,
  // filament and process selection, language, region, preferences, recent
  // files, wizard completion) and the user presets under
  // /home/web_user/.OrcaSlicer in MEMFS, which is per-tab. Mirror them to
  // IndexedDB (DB borca-state-v1, store state, key orca-state) and restore them
  // into MEMFS at boot before the GUI reads them and before start-up.js seeds
  // the default conf. The vendor preset cache (system/), printers/, cache/ and
  // log/ are rebuilt from the bundle at boot and are not persisted.
  // ---------------------------------------------------------------------------
  function preparePersist() {
    var IDB_NAME = "borca-state-v1";
    var IDB_STORE = "state";
    var STATE_KEY = "orca-state";
    var SCHEMA = 1;
    var CONF_PATH = "/home/web_user/.OrcaSlicer/OrcaSlicer.conf";
    var USER_DIR = "/home/web_user/.OrcaSlicer/user";
    var UPLOAD_DIR = "/home/web_user/Uploads";
    var MAX_BYTES = 16 * 1024 * 1024;
    var MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
    var MAX_UPLOADS_TOTAL = 8 * 1024 * 1024;
    var reset = false;
    try {
      var q = new URLSearchParams(location.search);
      reset = q.has("reset") && q.get("reset") !== "0" && q.get("reset") !== "false";
    } catch (e) {}
    var stats = { state: "pending", restoredFiles: 0, restoredBytes: 0, snapshots: 0, lastSnapshotAt: 0, lastBytes: 0, errors: 0, skipped: 0, reset: reset, dirty: false, pending: false };
    var db = null;
    var record = null;
    var dirty = false;
    var timer = null;
    var maxTimer = null;
    var flushing = null;
    var again = false;

    function isPersistedPath(p) {
      if (typeof p !== "string") return false;
      if (p === CONF_PATH) return true;
      if (p.indexOf(USER_DIR + "/") !== 0 && p.indexOf(UPLOAD_DIR + "/") !== 0) return false;
      if (/\.(lock|tmp)$/.test(p)) return false;
      return true;
    }

    function idbOpen() {
      return new Promise(function (resolve) {
        try {
          if (typeof indexedDB === "undefined") { resolve(null); return; }
          var req = indexedDB.open(IDB_NAME, 1);
          req.onupgradeneeded = function () { try { req.result.createObjectStore(IDB_STORE); } catch (e) {} };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { resolve(null); };
          req.onblocked = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }
    function idbGet(key) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, "readonly");
          var g = tx.objectStore(IDB_STORE).get(key);
          g.onsuccess = function () { resolve(g.result || null); };
          g.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }
    function idbPut(value) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).put(value, STATE_KEY);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    }
    function idbDelete(key) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).delete(key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    }

    function collectFiles() {
      var FS = Module.FS;
      var files = {};
      var count = 0, bytes = 0, uploadBytes = 0;
      function add(p) {
        try {
          var st = FS.stat(p);
          if (FS.isDir(st.mode)) return;
          var isUpload = p.indexOf(UPLOAD_DIR + "/") === 0;
          if (isUpload && (st.size > MAX_UPLOAD_BYTES || uploadBytes + st.size > MAX_UPLOADS_TOTAL)) { stats.skipped++; return; }
          if (bytes + st.size > MAX_BYTES) { stats.skipped++; return; }
          var data = FS.readFile(p);
          var copy = new Uint8Array(data.length);
          copy.set(data);
          files[p] = copy;
          count++;
          bytes += copy.length;
          if (isUpload) uploadBytes += copy.length;
        } catch (e) { stats.errors++; }
      }
      try { if (FS.analyzePath(CONF_PATH).exists) add(CONF_PATH); } catch (e) {}
      function walk(dir) {
        var ents;
        try { ents = FS.readdir(dir); } catch (e) { return; }
        for (var i = 0; i < ents.length; i++) {
          var n = ents[i];
          if (n === "." || n === "..") continue;
          var p = dir + "/" + n;
          var st;
          try { st = FS.stat(p); } catch (e) { continue; }
          if (FS.isDir(st.mode)) walk(p);
          else if (isPersistedPath(p)) add(p);
        }
      }
      walk(USER_DIR);
      walk(UPLOAD_DIR);
      return { files: files, count: count, bytes: bytes };
    }

    function snapshot() {
      if (!db) return Promise.resolve(false);
      if (flushing) { again = true; return flushing; }
      var snap;
      try { snap = collectFiles(); } catch (e) { stats.errors++; return Promise.resolve(false); }
      var rec = { v: SCHEMA, app: "borcaslicer", at: Date.now(), files: snap.files };
      dirty = false;
      stats.dirty = false;
      stats.pending = true;
      flushing = idbPut(rec).then(function (ok) {
        flushing = null;
        stats.pending = false;
        if (ok) {
          stats.snapshots++;
          stats.lastSnapshotAt = Date.now();
          stats.lastBytes = snap.bytes;
          if (stats.state !== "restored" && stats.state !== "reset") stats.state = "saved";
        } else {
          stats.errors++;
          dirty = true;
          stats.dirty = true;
        }
        if (again) { again = false; schedule(0); }
        return ok;
      });
      return flushing;
    }

    function schedule(ms) {
      if (timer === null) {
        timer = setTimeout(function () { timer = null; if (dirty) snapshot(); }, ms === undefined ? 120 : ms);
      }
      if (maxTimer === null) {
        maxTimer = setTimeout(function () { maxTimer = null; if (dirty) snapshot(); }, 2000);
      }
    }
    function markDirty() {
      dirty = true;
      stats.dirty = true;
      schedule();
    }
    function flush() {
      if (timer !== null) { clearTimeout(timer); timer = null; }
      if (maxTimer !== null) { clearTimeout(maxTimer); maxTimer = null; }
      if (dirty) return snapshot();
      return flushing || Promise.resolve(true);
    }

    function restoreInto(FS) {
      if (!record || !record.files) {
        if (stats.state === "loaded") stats.state = "fresh";
        return;
      }
      var n = 0, bytes = 0;
      for (var p in record.files) {
        if (!Object.prototype.hasOwnProperty.call(record.files, p)) continue;
        if (!isPersistedPath(p)) continue;
        var data = record.files[p];
        if (!(data instanceof Uint8Array)) {
          try { data = new Uint8Array(data); } catch (e) { continue; }
        }
        var slash = p.lastIndexOf("/");
        if (slash > 0) FS.mkdirTree(p.slice(0, slash));
        FS.writeFile(p, data);
        n++;
        bytes += data.length;
      }
      record = null;
      stats.restoredFiles = n;
      stats.restoredBytes = bytes;
      stats.state = n ? "restored" : "fresh";
    }

    function installHooks(FS) {
      if (!FS || FS.__borcaPersistHooked) return;
      FS.__borcaPersistHooked = true;
      var origWriteFile = FS.writeFile;
      FS.writeFile = function (path, data, opts) {
        var r = origWriteFile.apply(this, arguments);
        if (isPersistedPath(path)) markDirty();
        return r;
      };
      var origClose = FS.close;
      FS.close = function (stream) {
        var r = origClose.apply(this, arguments);
        try {
          if (stream && stream.path && (stream.flags & 3) !== 0 && isPersistedPath(stream.path)) markDirty();
        } catch (e) {}
        return r;
      };
      var origRename = FS.rename;
      FS.rename = function (oldPath, newPath) {
        var r = origRename.apply(this, arguments);
        if (isPersistedPath(oldPath) || isPersistedPath(newPath)) markDirty();
        return r;
      };
      var origUnlink = FS.unlink;
      FS.unlink = function (path) {
        var r = origUnlink.apply(this, arguments);
        if (isPersistedPath(path)) markDirty();
        return r;
      };
      var origRmdir = FS.rmdir;
      FS.rmdir = function (path) {
        var r = origRmdir.apply(this, arguments);
        if (isPersistedPath(path)) markDirty();
        return r;
      };
      var origTruncate = FS.truncate;
      FS.truncate = function (path, len) {
        var r = origTruncate.apply(this, arguments);
        if (typeof path === "string" && isPersistedPath(path)) markDirty();
        return r;
      };
    }

    function clear() {
      dirty = false;
      stats.dirty = false;
      record = null;
      if (timer !== null) { clearTimeout(timer); timer = null; }
      if (maxTimer !== null) { clearTimeout(maxTimer); maxTimer = null; }
      if (!db) return Promise.resolve(false);
      return idbDelete(STATE_KEY).then(function (ok) {
        if (ok) stats.state = "cleared";
        return ok;
      });
    }

    var ready = idbOpen().then(function (d) {
      if (!d) { stats.state = "unavailable"; return null; }
      db = d;
      if (reset) {
        return idbDelete(STATE_KEY).then(function () { stats.state = "reset"; return null; });
      }
      return idbGet(STATE_KEY).then(function (rec) {
        if (rec && rec.v === SCHEMA && rec.files) { record = rec; stats.state = "loaded"; return rec; }
        stats.state = "fresh";
        return null;
      });
    }).catch(function (e) {
      stats.errors++;
      stats.state = "error";
      return null;
    });

    try {
      document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });
      window.addEventListener("pagehide", function () { flush(); });
      window.addEventListener("beforeunload", function () { flush(); });
    } catch (e) {}

    var api = {
      stats: stats, ready: ready, snapshot: snapshot, flush: flush, clear: clear,
      restoreInto: restoreInto, installHooks: installHooks, isPersistedPath: isPersistedPath,
      roots: [CONF_PATH, USER_DIR + "/", UPLOAD_DIR + "/"], schema: SCHEMA, dbName: IDB_NAME, storeName: IDB_STORE, key: STATE_KEY
    };
    window.__BORCA_PERSIST__ = api;
    return api;
  }

  async function bootGui() {
    if (!gui) return;
    var T = guiState.timings;
    var t0 = performance.now();
    T.bootStart = 0;
    try {
      overlay("Decompressing OrcaSlicer GUI…", 0);
      var persist = preparePersist();
      var B = loadBrotliDecoder();
      T.decoderReady = Math.round(performance.now() - t0);
      bloodBytes = await decodeBloodAsync();
      globalThis.__ORCA_BLOOD_WASM_U8 = bloodBytes;
      T.bloodReady = Math.round(performance.now() - t0);

      var jsBr = await b64ToBytesAsync($("orca-gui-js-br").textContent);
      $("orca-gui-js-br").textContent = "";
      var jsRaw = await brotliDecompressAsync(B, jsBr, gui.jsRawBytes, function (f) { overlay("Decompressing OrcaSlicer GUI…", f * 0.02); });
      jsBr = null;
      var jsSrc = new TextDecoder("utf-8").decode(jsRaw);
      jsRaw = null;
      T.jsReady = Math.round(performance.now() - t0);

      var wasmBr = await b64ToBytesAsync($("orca-gui-wasm-br").textContent);
      $("orca-gui-wasm-br").textContent = "";
      var wasmBytes = await brotliDecompressAsync(B, wasmBr, gui.wasmRawBytes, function (f) { overlay("Decompressing OrcaSlicer GUI…", 0.02 + f * 0.16); });
      wasmBr = null;
      T.wasmReady = Math.round(performance.now() - t0);

      var dataBr = await b64ToBytesAsync($("orca-gui-data-br").textContent);
      $("orca-gui-data-br").textContent = "";
      var dataBytes = await brotliDecompressAsync(B, dataBr, gui.dataRawBytes, function (f) { overlay("Decompressing OrcaSlicer GUI…", 0.18 + f * 0.27); });
      dataBr = null;
      T.dataReady = Math.round(performance.now() - t0);
      guiState.bytes = { js: gui.jsRawBytes, wasm: gui.wasmRawBytes, data: gui.dataRawBytes, dataTotal: gui.dataTotalRawBytes || gui.dataRawBytes };

      var lazy = null;
      if (gui.lazy && gui.lazy.chunks && gui.lazy.chunks.length) {
        overlay("Preparing on-demand resources…", 0.45);
        lazy = prepareLazy(gui.lazy, function (f) { overlay("Preparing on-demand resources…", 0.45 + f * 0.5); });
        T.lazyReady = Math.round(performance.now() - t0);
        guiState.bytes.lazyBr = lazy.stats.totalBr;
        guiState.bytes.lazyRaw = lazy.stats.totalRaw;
        await lazy.ready;
        T.lazyIdbReady = Math.round(performance.now() - t0);
        guiState.lazyIdb = lazy.stats.idb;
        await lazy.preloadFonts();
        T.fontsPreloaded = Math.round(performance.now() - t0);
      }

      var split = null;
      if (gui.split && gui.split.modules && gui.split.modules.length) {
        split = prepareSplit(gui.split);
        T.splitReady = Math.round(performance.now() - t0);
        guiState.bytes.splitBr = split.stats.totalBr;
        guiState.bytes.splitRaw = split.stats.totalRaw;
        guiState.split = split.stats;
      }

      brotliBootDone = true;
      brotliLastUse = performance.now();
      scheduleBrotliRelease();

      await persist.ready;
      T.persistReady = Math.round(performance.now() - t0);
      guiState.persist = persist.stats;

      overlay("Starting OrcaSlicer…", 1);

      var mainWindow = $("main-window");
      var statusElement = $("progress-text");
      var progressElement = $("progress-bar-position");
      var showError = function (e) { console.error(e); };
      var createCanvas = function () {
        var e = document.createElement("canvas");
        e.id = "canvas";
        e.style.display = "none";
        e.style.width = window.innerWidth + "px";
        e.style.height = window.innerHeight + "px";
        e.oncontextmenu = function (ev) { ev.preventDefault(); };
        e.addEventListener("webglcontextlost", function (ev) {
          showError("WebGL context lost. You will need to reload the page.");
          ev.preventDefault();
        }, false);
        mainWindow.appendChild(e);
        Module.canvas = e;
      };
      var onRuntimeInitialized = function () {
        if (Module.canvas) Module.canvas.style.display = "block";
        hideOverlay();
        guiState.ready = true;
        T.runtimeInitialized = Math.round(performance.now() - t0);
        guiState.readyAt = Math.round(performance.now());
        console.log("[borca] OrcaSlicer GUI runtime initialized in " + T.runtimeInitialized + " ms (page t=" + guiState.readyAt + " ms)");
      };

      // BORC-65: the ST build has no pthread workers, so nothing ever loads the module script from a
      // Blob URL; skip the 4.2 MB Blob copy (and mainScriptUrlOrBlob) entirely. mt keeps it for workers.
      var scriptBlobUrl = build.mode === "st" ? "" : URL.createObjectURL(new Blob([jsSrc], { type: "text/javascript" }));
      window.Module = {
        preRun: [createCanvas],
        postRun: [],
        print: function (e) {
          if (arguments.length > 1) e = Array.prototype.slice.call(arguments).join(" ");
          console.log(e);
        },
        printErr: function (e) {
          if (arguments.length > 1) e = Array.prototype.slice.call(arguments).join(" ");
          console.error(e);
        },
        setStatus: function (e) {
          if (!Module.setStatus.last) Module.setStatus.last = { time: Date.now(), text: "" };
          if (e !== Module.setStatus.text) {
            var t = e.match(/([^(]+)\((\d+(\.\d+)?)\/(\d+)\)/);
            if (t) {
              e = t[1];
              progressElement.style.width = (t[2] / t[4]) + "%";
              progressElement.hidden = false;
            } else {
              progressElement.hidden = true;
            }
            statusElement.innerHTML = e;
          }
        },
        totalDependencies: 0,
        monitorRunDependencies: function (e) {
          Module.totalDependencies = Math.max(Module.totalDependencies, e);
          Module.setStatus(e
            ? "Preparing... (" + (Module.totalDependencies - e) + "/" + Module.totalDependencies + ")"
            : "All downloads complete.");
        },
        onRuntimeInitialized: onRuntimeInitialized,
        wasmBinary: wasmBytes.buffer,
        getPreloadedPackage: function (name, size) { var buf = dataBytes.buffer; dataBytes = null; return buf; },
        mainScriptUrlOrBlob: scriptBlobUrl,
        __orcaSingleFile: true,
        __orcaLazyInstall: lazy ? function () { lazy.install(); } : undefined,
        loadSplitModule: split ? function (secondaryFile, imports, base) { return split.load(secondaryFile, imports, base); } : undefined
      };
      wasmBytes = null;
      // BORC-82: restore the saved user state into MEMFS after any preRun pushed when Module was
      // assigned (the test harness injects files that way) and before start-up.js's preRuns (pushed
      // when the GUI script runs below) seed the default conf; then hook FS writes to mirror changes.
      Module.preRun.push(function () {
        try { persist.restoreInto(FS); } catch (e) { persist.stats.errors++; persist.stats.state = "error"; console.warn("[borca] persist restore failed: " + e); }
        try { persist.installHooks(FS); } catch (e) { persist.stats.errors++; console.warn("[borca] persist hook failed: " + e); }
        console.log("[borca] persist " + persist.stats.state + ": " + persist.stats.restoredFiles + " files, " + persist.stats.restoredBytes + " B restored");
      });
      Module.setStatus("Starting...");
      window.onerror = function () {
        showError("Exception thrown, see JavaScript console");
        Module.setStatus = function (e) { if (e) Module.printErr("[post-exception status] " + e); };
      };

      var s = document.createElement("script");
      s.textContent = jsSrc;
      document.head.appendChild(s);
      s.textContent = "";
      s.remove();
      s = null;
      jsSrc = null;
      T.scriptExecuted = Math.round(performance.now() - t0);
    } catch (err) {
      guiState.error = String((err && err.stack) || err);
      console.error("[borca] GUI boot failed: " + guiState.error);
      overlay("OrcaSlicer GUI failed to start: " + guiState.error, 0);
    }
  }

  // BORC-91: the GUI bundle does not need the Wave 1 Blood probe worker (a second 3.25 MB wasm compile
  // on the boot budget); its Blood is exercised by the selftest phase and by slicing. Non-GUI bundles
  // keep the probe.
  if (!gui) {
    bloodBytes = decodeBloodSync();
    globalThis.__ORCA_BLOOD_WASM_U8 = bloodBytes;
    runBloodProbe();
  }
  bootGui();
})();
