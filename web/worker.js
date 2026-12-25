// Inline Web Worker for the Borcaslicer Blood wasm backend.
// Runs from a Blob URL created by the loader shell. Receives the embedded wasm
// bytes, instantiates them with zero imports, exercises the exported ABI and
// the scratch-buffer protocol, and posts the result back to the page.
"use strict";

function decodeBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function runProbe(msg) {
  const t0 = performance.now();
  const bytes = msg.wasmBytes ? msg.wasmBytes : decodeBase64(msg.wasmBase64);
  const module = new WebAssembly.Module(bytes);
  const imports = WebAssembly.Module.imports(module);
  const instance = new WebAssembly.Instance(module, {});
  const exports = instance.exports;
  if (typeof exports.__wasm_call_ctors === "function") exports.__wasm_call_ctors();
  const t1 = performance.now();

  const abi = exports.orca_abi_version();
  const add = exports.orca_probe_add(19, 23);
  const checksum = exports.orca_probe_checksum(10) >>> 0;

  const scratchSize = 4096;
  const ptr = exports.blood_alloc(scratchSize, 16) >>> 0;
  if (ptr === 0) throw new Error("blood_alloc returned null");
  const needed = exports.orca_probe_report(5, ptr, scratchSize);
  if (needed < 0 || needed > scratchSize) throw new Error("probe report overflow: " + needed);
  const reportBytes = new Uint8Array(exports.memory.buffer, ptr, needed).slice();
  exports.blood_free(ptr, scratchSize);
  const report = new TextDecoder().decode(reportBytes);

  // Second pass reuses a fresh scratch allocation to prove the buffer-reuse
  // pattern the streaming slicer ABI relies on.
  const ptr2 = exports.blood_alloc(scratchSize, 16) >>> 0;
  if (ptr2 === 0) throw new Error("blood_alloc returned null on reuse pass");
  const needed2 = exports.orca_probe_report(2, ptr2, scratchSize);
  const report2 = new TextDecoder().decode(new Uint8Array(exports.memory.buffer, ptr2, needed2));
  exports.blood_free(ptr2, scratchSize);

  const t2 = performance.now();
  return {
    ok: true,
    abi: abi,
    add: add,
    checksum: checksum,
    imports: imports.length,
    importNames: imports.map(function (i) { return i.module + "." + i.name; }),
    exports: Object.keys(exports),
    wasmBytes: bytes.length,
    instantiateMs: +(t1 - t0).toFixed(3),
    roundtripMs: +(t2 - t0).toFixed(3),
    memoryBytes: exports.memory.buffer.byteLength,
    report: report,
    reportBytes: needed,
    report2Bytes: needed2,
    reusedScratch: report2.length > 0 && report2.indexOf("layers: 2") !== -1
  };
}

self.onmessage = function (ev) {
  const msg = ev.data || {};
  if (msg.type !== "probe") return;
  try {
    self.postMessage({ type: "probe-result", result: runProbe(msg) });
  } catch (err) {
    self.postMessage({ type: "probe-error", error: String((err && err.stack) || err) });
  }
};
