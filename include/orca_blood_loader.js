// orca_blood_loader.js (--pre-js)
// Blood wasm loader for the OrcaSlicer Emscripten GUI. Runs in every realm (the page
// thread and each pthread worker). Decodes globalThis.__ORCA_BLOOD_WASM_B64 (set by the
// generated orca_blood_wasm_b64.js pre-js), compiles the WebAssembly.Module once per
// realm, instantiates it lazily with zero imports and exposes Module.__orcaBlood for
// orca_blood_bridge.js (--js-library) and PrintBlood.cpp.
//
// The slicing pthread (BackgroundSlicingProcess::m_thread) gets its own realm, so its
// first Print::process_blood call instantiates the Blood module inside that worker.
(function () {
  "use strict";
  var isPthread = (typeof ENVIRONMENT_IS_PTHREAD !== "undefined" && ENVIRONMENT_IS_PTHREAD);
  var state = {
    realm: isPthread ? "pthread" : "main",
    tried: false,
    module: null,
    instance: null,
    exports: null,
    bytes: 0,
    error: null,
    lastTrap: null,
    loads: 0
  };

  function b64() {
    if (typeof globalThis !== "undefined" && typeof globalThis.__ORCA_BLOOD_WASM_B64 === "string" && globalThis.__ORCA_BLOOD_WASM_B64.length)
      return globalThis.__ORCA_BLOOD_WASM_B64;
    if (typeof Module !== "undefined" && Module && typeof Module.__orcaBloodWasmB64 === "string" && Module.__orcaBloodWasmB64.length)
      return Module.__orcaBloodWasmB64;
    return null;
  }

  function decode(s) {
    if (typeof atob === "function") {
      var bin = atob(s);
      var n = bin.length;
      var out = new Uint8Array(n);
      for (var i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(s, "base64"));
    throw new Error("no base64 decoder available");
  }

  function load() {
    if (state.instance) return state.instance;
    if (state.tried) return null;
    state.tried = true;
    try {
      var s = b64();
      if (!s) {
        state.error = "no __ORCA_BLOOD_WASM_B64";
        console.warn("[orca-blood] " + state.error + " in " + state.realm + " realm");
        return null;
      }
      var bytes = decode(s);
      state.bytes = bytes.length;
      state.module = new WebAssembly.Module(bytes);
      var imports = WebAssembly.Module.imports(state.module);
      if (imports.length !== 0)
        throw new Error("Blood wasm must have zero imports, got " + imports.length + ": " +
          imports.map(function (i) { return i.module + "." + i.name; }).join(","));
      state.instance = new WebAssembly.Instance(state.module, {});
      state.exports = state.instance.exports;
      if (typeof state.exports.__wasm_call_ctors === "function") state.exports.__wasm_call_ctors();
      state.loads++;
      console.log("[orca-blood] loaded " + state.bytes + " bytes in " + state.realm + " realm (exports: " +
        Object.keys(state.exports).join(",") + ")");
      return state.instance;
    } catch (e) {
      state.error = String((e && e.stack) || e);
      console.error("[orca-blood] load failed in " + state.realm + " realm: " + state.error);
      return null;
    }
  }

  function instance() { return state.instance || load(); }
  function exports() { return instance() ? state.exports : null; }
  // Fresh view on the Blood linear memory; memory.grow detaches old views, so never cache this.
  function view() { var e = exports(); return e ? new Uint8Array(e.memory.buffer) : null; }

  function alloc(size, align) {
    var e = exports();
    if (!e) return 0;
    try { return e.blood_alloc(size >>> 0, (align || 16) >>> 0) >>> 0; }
    catch (err) { state.lastTrap = String((err && err.stack) || err); console.error("[orca-blood] trap in blood_alloc: " + state.lastTrap); return 0; }
  }

  function free(ptr, size) {
    var e = exports();
    if (!e || !ptr) return;
    try { e.blood_free(ptr >>> 0, size >>> 0); }
    catch (err) { state.lastTrap = String((err && err.stack) || err); console.error("[orca-blood] trap in blood_free: " + state.lastTrap); }
  }

  // Call a Blood export; missing exports return -10 (ORCA_E_UNSUPPORTED), traps -11 (ORCA_E_TRAP).
  function call(name, args) {
    var e = exports();
    if (!e) return -10;
    var fn = e[name];
    if (typeof fn !== "function") return -10;
    try { return fn.apply(null, args || []); }
    catch (err) {
      state.lastTrap = String((err && err.stack) || err);
      console.error("[orca-blood] trap in " + name + ": " + state.lastTrap);
      return -11;
    }
  }

  // Call a u64-returning Blood export (JS BigInt); returns 0n on missing export/trap.
  function callU64(name, args) {
    var e = exports();
    if (!e) return 0n;
    var fn = e[name];
    if (typeof fn !== "function") return 0n;
    try { return BigInt.asUintN(64, fn.apply(null, args || [])); }
    catch (err) {
      state.lastTrap = String((err && err.stack) || err);
      console.error("[orca-blood] trap in " + name + ": " + state.lastTrap);
      return 0n;
    }
  }

  function has(name) { var e = exports(); return !!(e && typeof e[name] === "function"); }

  // Copy a JS Uint8Array into a fresh Blood scratch allocation; returns { ptr, len } or null.
  function writeBytes(bytes) {
    var n = bytes.length >>> 0;
    var ptr = alloc(n || 1, 16);
    if (!ptr) return null;
    if (n) view().set(bytes, ptr);
    return { ptr: ptr, len: n };
  }

  // Copy len bytes out of Blood memory into a fresh Uint8Array (safe across later frees).
  function readBytes(ptr, len) {
    var e = exports();
    if (!e || !ptr || !len) return new Uint8Array(0);
    return new Uint8Array(e.memory.buffer, ptr >>> 0, len >>> 0).slice();
  }

  var api = {
    load: load,
    instance: instance,
    exports: exports,
    view: view,
    alloc: alloc,
    free: free,
    call: call,
    callU64: callU64,
    has: has,
    writeBytes: writeBytes,
    readBytes: readBytes,
    state: state,
    available: function () { return !!state.instance || !!b64(); }
  };
  if (typeof Module !== "undefined") Module.__orcaBlood = api;
  if (typeof globalThis !== "undefined") globalThis.__orcaBlood = api;
})();
