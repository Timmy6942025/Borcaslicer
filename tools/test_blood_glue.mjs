#!/usr/bin/env node
// Node harness for the JS glue (include/orca_blood_loader.js + include/orca_blood_bridge.js).
// Simulates the Emscripten realm: a GUI HEAPU8, _malloc/_free, and the C++ exports
// _orca_shim_on_event / _orca_shim_cancel_requested, then drives the C-callable
// _orca_blood_* functions exactly as PrintBlood.cpp does.
//
// Usage: node tools/test_blood_glue.mjs [wasmPath]
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const wasmPath = process.argv[2] ? resolve(process.argv[2]) : join(root, "build", "orca.wasm");
const wasmBytes = readFileSync(wasmPath);
const loaderSrc = readFileSync(join(root, "include", "orca_blood_loader.js"), "utf8");
const bridgeSrc = readFileSync(join(root, "include", "orca_blood_bridge.js"), "utf8");

let checks = 0;
function assert(cond, msg) {
  checks++;
  if (!cond) { console.error("FAIL: " + msg); process.exit(1); }
}
function eq(actual, expected, msg) {
  assert(actual === expected, `${msg}: expected ${expected}, got ${actual}`);
}

// --- simulated GUI module memory ------------------------------------------
const GUI_MEM_SIZE = 4 * 1024 * 1024;
const guiBuffer = new ArrayBuffer(GUI_MEM_SIZE);
const HEAPU8 = new Uint8Array(guiBuffer);
let heapTop = 1024;
const allocs = new Map();
function _malloc(size) {
  const n = Math.max(size >>> 0, 1);
  const p = (heapTop + 15) & ~15;
  heapTop = p + n;
  if (heapTop > GUI_MEM_SIZE) throw new Error("simulated GUI heap exhausted");
  allocs.set(p, n);
  return p;
}
function _free(p) { allocs.delete(p >>> 0); }
function guiWrite(bytes) {
  const p = _malloc(bytes.length);
  HEAPU8.set(bytes, p);
  return p;
}
function guiRead(p, len) { return Buffer.from(HEAPU8.subarray(p, p + len)); }

// --- C++ exports the bridge calls back into --------------------------------
const events = [];
let cancelRequested = 0;
const context = {
  console,
  atob,
  TextEncoder,
  TextDecoder,
  HEAPU8,
  _malloc,
  _free,
  Module: {},
  ENVIRONMENT_IS_PTHREAD: false,
  __ORCA_BLOOD_WASM_B64: wasmBytes.toString("base64"),
};
context.globalThis = context;
context.Module._orca_shim_on_event = (type, ptr, len) => {
  events.push({ type, payload: Buffer.from(HEAPU8.subarray(ptr, ptr + len)) });
};
context.Module._orca_shim_cancel_requested = () => cancelRequested;
const libFns = {};
context.addToLibrary = (lib) => {
  for (const [k, v] of Object.entries(lib)) {
    if (k.startsWith("$")) context[k.slice(1)] = v;
    else if (!k.endsWith("__deps")) libFns[k] = v;
  }
};
vm.createContext(context);
vm.runInContext(loaderSrc, context, { filename: "orca_blood_loader.js" });
vm.runInContext(bridgeSrc, context, { filename: "orca_blood_bridge.js" });

// --- descriptor builders (same layout as include/orca_slicer_abi.h) --------
function buildRuntime() {
  const b = Buffer.alloc(80);
  b.writeUInt16LE(80, 0);
  return b;
}
function buildObjectDesc(objectId, name, configJson, volumeCount) {
  const nameB = Buffer.from(name, "utf8");
  const cfgB = Buffer.from(configJson, "utf8");
  const b = Buffer.alloc(44);
  b.writeUInt16LE(44, 0);
  b.writeUInt32LE(objectId, 4);
  b.writeUInt32LE(nameB.length, 8);
  b.writeUInt32LE(cfgB.length, 16);
  b.writeUInt32LE(volumeCount, 28);
  return Buffer.concat([b, nameB, cfgB]);
}
function buildVolumeDesc(volumeId, volumeType, name, configJson, vertexCount, triangleCount) {
  const nameB = Buffer.from(name, "utf8");
  const cfgB = Buffer.from(configJson, "utf8");
  const b = Buffer.alloc(168);
  b.writeUInt16LE(168, 0);
  b.writeUInt32LE(volumeId, 4);
  b.writeInt32LE(volumeType, 8);
  b.writeUInt32LE(nameB.length, 12);
  b.writeUInt32LE(cfgB.length, 16);
  b.writeUInt32LE(vertexCount, 24);
  b.writeUInt32LE(triangleCount, 28);
  for (let i = 0; i < 16; i++) b.writeDoubleLE(i % 5 === 0 ? 1 : 0, 32 + i * 8);
  return Buffer.concat([b, nameB, cfgB]);
}
function buildInstanceDesc(instanceId) {
  const b = Buffer.alloc(160);
  b.writeUInt16LE(160, 0);
  b.writeUInt32LE(instanceId, 4);
  for (let i = 0; i < 16; i++) b.writeDoubleLE(i % 5 === 0 ? 1 : 0, 24 + i * 8);
  return b;
}
function buildExportOptions(chunkHint, outputPath) {
  const outB = Buffer.from(outputPath, "utf8");
  const b = Buffer.alloc(24);
  b.writeUInt16LE(24, 0);
  b.writeUInt16LE(1, 2);
  b.writeUInt32LE(chunkHint, 4);
  b.writeUInt32LE(outB.length, 8);
  return Buffer.concat([b, outB]);
}

// --- 1. availability + probe ----------------------------------------------
eq(libFns._orca_blood_available(), 1, "loader available");
{
  const out = _malloc(1024);
  const rc = libFns._orca_blood_probe_run(out, 1024);
  const text = Buffer.from(HEAPU8.subarray(out, out + 1024)).toString("utf8").replace(/\0.*$/, "");
  assert(rc === 1, "probe returns 1 (session ABI present), got " + rc + " (" + text + ")");
  assert(text.includes("has_session_create=true"), "probe report mentions session ABI: " + text);
  _free(out);
}
eq(libFns._orca_blood_abi_version(), 1, "glue abi version");
eq(libFns._orca_blood_abi_sizeof(1), 80, "glue abi sizeof runtime");

// --- 2. full slice + export through the C-callable glue --------------------
const cfg = Buffer.from(JSON.stringify({ name: "print", layer_height: "0.2", machine_start_gcode: "G28 ; home\n", machine_end_gcode: "M84 ; end\n" }));
const cfgPtr = guiWrite(cfg);
const rt = buildRuntime();
const rtPtr = guiWrite(rt);
const sid = libFns._orca_blood_session_create(cfgPtr, cfg.length, rtPtr, rt.length);
assert(sid > 0, "session_create via glue returned " + sid);

{
  const obj = buildObjectDesc(7, "cube", "{}", 1);
  const op = guiWrite(obj);
  eq(libFns._orca_blood_begin_object(sid, op, obj.length), 0, "glue begin_object");
  const vol = buildVolumeDesc(11, 0, "part", "{}", 8, 12);
  const vp = guiWrite(vol);
  eq(libFns._orca_blood_begin_volume(sid, vp, vol.length), 0, "glue begin_volume");
  const verts = new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10]);
  const vptr = guiWrite(Buffer.from(verts.buffer));
  eq(libFns._orca_blood_volume_vertices(sid, vptr, verts.length), 0, "glue volume_vertices");
  const idx = new Uint32Array([
    0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ]);
  const iptr = guiWrite(Buffer.from(idx.buffer));
  eq(libFns._orca_blood_volume_indices(sid, iptr, idx.length), 0, "glue volume_indices");
  const paint = Buffer.from([1, 2, 3, 4]);
  const pptr = guiWrite(paint);
  eq(libFns._orca_blood_volume_paint(sid, 0, pptr, paint.length), 0, "glue volume_paint");
  eq(libFns._orca_blood_end_volume(sid), 0, "glue end_volume");
  const inst = buildInstanceDesc(3);
  const ip = guiWrite(inst);
  eq(libFns._orca_blood_add_instance(sid, ip, inst.length), 0, "glue add_instance");
  eq(libFns._orca_blood_end_object(sid), 0, "glue end_object");
}
eq(libFns._orca_blood_prepare(sid), 0, "glue prepare");

events.length = 0;
let steps = 0;
while (true) {
  const r = libFns._orca_blood_step(sid);
  if (r === 0) break;
  assert(r === 1, "glue step returned " + r);
  steps++;
  assert(steps < 100, "glue step loop bounded");
}
assert(events.some((e) => e.type === 1), "glue dispatched EVT_STATUS");
assert(events.some((e) => e.type === 2), "glue dispatched EVT_STEP");
assert(events.some((e) => e.type === 9), "glue dispatched EVT_DONE");
{
  const prog = libFns._orca_blood_progress64(sid);
  eq(Number(prog >> 48n), 2, "glue progress64 phase slice");
  eq(Number((prog >> 24n) & 0xFFFFFFn), 50, "glue progress64 layer 50");
  eq(Number(prog & 0xFFFFFFn), 50, "glue progress64 layers 50");
  eq(libFns._orca_blood_progress(sid), ((50 << 24) | 50) | 0, "glue progress low 32 bits = layer/layers");
}
{
  let cap = 4096;
  let out = _malloc(cap);
  let n = libFns._orca_blood_result(sid, out, cap);
  if (n > cap) {
    _free(out);
    cap = n;
    out = _malloc(cap);
    n = libFns._orca_blood_result(sid, out, cap);
  }
  assert(n > 0 && n <= cap, "glue result size " + n);
  const hdr = guiRead(out, 20);
  eq(hdr.readUInt32LE(0), 0x4143524F, "glue result magic");
  eq(hdr.readUInt16LE(6), 1, "glue result phase slice");
  eq(hdr.readUInt32LE(8), 6, "glue result section count");
  _free(out);
}
{
  const out = _malloc(32);
  const n = libFns._orca_blood_memory_stats(sid, out, 8);
  eq(n, 32, "glue memory_stats bytes");
  const d = new DataView(guiBuffer, out, 32);
  assert(d.getBigUint64(0, true) > 0n, "glue memory_stats live > 0");
  eq(d.getBigUint64(16, true), 268435456n, "glue memory_stats budget");
  _free(out);
}

// Export phase.
{
  const opts = buildExportOptions(48, "/tmp/out.gcode");
  const op = guiWrite(opts);
  eq(libFns._orca_blood_export_begin(sid, op, opts.length), 0, "glue export_begin");
}
events.length = 0;
while (true) {
  const r = libFns._orca_blood_step(sid);
  if (r === 0) break;
  assert(r === 1, "glue export step returned " + r);
}
const chunks = events.filter((e) => e.type === 4);
assert(chunks.length > 1, "glue dispatched multiple GCODE_CHUNK events");
let gcode = "";
for (const c of chunks) gcode += c.payload.subarray(16).toString("utf8");
assert(gcode.includes("G28") && gcode.includes("M84"), "glue reassembled real G-code");
assert(gcode.includes("; total layer number: 50"), "glue G-code has 50 layers");
assert(events.some((e) => e.type === 9), "glue export dispatched EVT_DONE");
{
  const out = _malloc(4096);
  const n = libFns._orca_blood_result(sid, out, 4096);
  assert(n > 0, "glue export result size " + n);
  eq(guiRead(out, 20).readUInt16LE(6), 2, "glue export result phase 2");
  _free(out);
}
libFns._orca_blood_destroy(sid);

// --- 3. cancellation through the glue -------------------------------------
{
  const csid = libFns._orca_blood_session_create(cfgPtr, cfg.length, rtPtr, rt.length);
  assert(csid > 0, "cancel session created");
  const obj = buildObjectDesc(1, "o", "{}", 0);
  const op = guiWrite(obj);
  eq(libFns._orca_blood_begin_object(csid, op, obj.length), 0, "cancel begin_object");
  eq(libFns._orca_blood_end_object(csid), 0, "cancel end_object");
  eq(libFns._orca_blood_prepare(csid), 0, "cancel prepare");
  events.length = 0;
  cancelRequested = 1;
  const r = libFns._orca_blood_step(csid);
  eq(r, -3, "glue step returns E_CANCELLED (-3)");
  assert(events.some((e) => e.type === 8), "glue dispatched EVT_ERROR on cancel");
  cancelRequested = 0;
  libFns._orca_blood_destroy(csid);
}

// --- 4. support preview through the glue ----------------------------------
{
  const obj = buildObjectDesc(1, "o", "{}", 1);
  const op = guiWrite(obj);
  const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const vptr = guiWrite(Buffer.from(verts.buffer));
  const idx = new Uint32Array([0, 1, 2]);
  const iptr = guiWrite(Buffer.from(idx.buffer));
  const paint = Buffer.from([9, 9]);
  const pptr = guiWrite(paint);
  const out = _malloc(4096);
  const n = libFns._orca_blood_support_preview(cfgPtr, cfg.length, rtPtr, rt.length, op, obj.length,
    vptr, verts.length, iptr, idx.length, pptr, paint.length, out, 4096);
  assert(n > 0 && n < 4096, "glue support_preview size " + n);
  eq(guiRead(out, 20).readUInt16LE(6), 3, "glue support preview phase 3");
  _free(out);
}

console.log(`ok: JS glue (${wasmBytes.length} byte wasm, ${checks} checks passed)`);
