#!/usr/bin/env node
// Verify build/orca.wasm in Node: zero host imports, exported ABI, scratch
// buffer protocol and deterministic probe output.
// Usage: node tools/verify_wasm.mjs [wasmPath]
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const wasmPath = process.argv[2] ? resolve(process.argv[2]) : join(root, "build", "orca.wasm");
const bytes = readFileSync(wasmPath);

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL: " + msg);
    process.exit(1);
  }
}

const module = new WebAssembly.Module(bytes);
const imports = WebAssembly.Module.imports(module);
assert(imports.length === 0, "expected zero host imports, got " + JSON.stringify(imports));

const instance = new WebAssembly.Instance(module, {});
const e = instance.exports;
if (typeof e.__wasm_call_ctors === "function") e.__wasm_call_ctors();

for (const name of ["memory", "blood_alloc", "blood_free", "orca_abi_version", "orca_probe_add", "orca_probe_report", "orca_probe_checksum"]) {
  assert(name in e, "missing export " + name);
}
assert(e.orca_abi_version() === 1, "orca_abi_version() === 1");
assert(e.orca_probe_add(19, 23) === 42, "orca_probe_add(19, 23) === 42");
const checksum = e.orca_probe_checksum(10) >>> 0;
assert(checksum === 797261938, "orca_probe_checksum(10) === 797261938, got " + checksum);

const scratch = 4096;
const ptr = e.blood_alloc(scratch, 16) >>> 0;
assert(ptr !== 0, "blood_alloc(4096, 16) returned null");
const need = e.orca_probe_report(5, ptr, scratch);
assert(need > 0 && need <= scratch, "orca_probe_report(5) length " + need);
const report = Buffer.from(e.memory.buffer, ptr, need).toString("utf8");
assert(report.includes("; layers: 5"), "report includes layer count");
assert(report.includes("G28"), "report includes G28");
assert(report.includes("G1 Z1250 F1200"), "report includes last layer move");
e.blood_free(ptr, scratch);

// Small buffer: the export reports the full required length and writes only
// the prefix that fits (the scratch-buffer retry contract).
const smallPtr = e.blood_alloc(16, 16) >>> 0;
assert(smallPtr !== 0, "blood_alloc(16, 16) returned null");
const needSmall = e.orca_probe_report(5, smallPtr, 16);
assert(needSmall === need, "small buffer reports full required length (" + needSmall + " vs " + need + ")");
const prefix = Buffer.from(e.memory.buffer, smallPtr, 16).toString("utf8");
assert(prefix.startsWith("; borcaslicer sp"), "small buffer prefix: " + JSON.stringify(prefix));
e.blood_free(smallPtr, 16);

console.log(`ok: ${wasmPath} (${bytes.length} bytes, 0 imports)`);
console.log(`ok: exports = ${Object.keys(e).join(", ")}`);
console.log(`ok: abi=1 probe_add=42 checksum=${checksum} report=${need} bytes memory=${e.memory.buffer.byteLength} bytes`);
