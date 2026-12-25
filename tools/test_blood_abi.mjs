#!/usr/bin/env node
// Node harness for the Borcaslicer Blood C ABI (`orca_session_*`).
// Instantiates build/orca.wasm directly (zero host imports) and exercises the
// full session lifecycle: scene descriptors, mesh chunks, paint blobs,
// prepare, TLV event stream, result blob, export G-code chunks, cancellation,
// support preview, memory stats and the NEED_SPACE scratch contract.
//
// Usage: node tools/test_blood_abi.mjs [wasmPath]
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const wasmPath = process.argv[2] ? resolve(process.argv[2]) : join(root, "build", "orca.wasm");
const bytes = readFileSync(wasmPath);

let checks = 0;
function assert(cond, msg) {
  checks++;
  if (!cond) {
    console.error("FAIL: " + msg);
    process.exit(1);
  }
}
function close(actual, expected, msg) {
  assert(Math.abs(actual - expected) < 1e-9, `${msg}: expected ~${expected}, got ${actual}`);
}
function eq(actual, expected, msg) {
  assert(actual === expected, `${msg}: expected ${expected}, got ${actual}`);
}

const module = new WebAssembly.Module(bytes);
const imports = WebAssembly.Module.imports(module);
assert(imports.length === 0, "expected zero host imports, got " + JSON.stringify(imports));
const instance = new WebAssembly.Instance(module, {});
const e = instance.exports;
if (typeof e.__wasm_call_ctors === "function") e.__wasm_call_ctors();

const REQUIRED = [
  "memory", "blood_alloc", "blood_free",
  "orca_abi_version", "orca_abi_sizeof",
  "orca_session_create", "orca_session_set_runtime", "orca_session_begin_object",
  "orca_session_begin_volume", "orca_session_volume_vertices", "orca_session_volume_indices",
  "orca_session_volume_paint", "orca_session_end_volume", "orca_session_add_instance",
  "orca_session_end_object", "orca_session_prepare", "orca_session_step",
  "orca_session_last_need", "orca_session_progress", "orca_session_cancel",
  "orca_session_destroy", "orca_session_result", "orca_session_export_begin",
  "orca_session_memory_stats", "orca_support_preview", "orca_support_preview_last_need",
  "orca_probe_add", "orca_probe_report", "orca_probe_checksum",
];
for (const name of REQUIRED) assert(name in e, "missing export " + name);

const NEED_SPACE = 0xFFFFFFFE;
const E = {
  INVALID_ARG: -1, OOM_BUDGET: -2, CANCELLED: -3, BAD_CONFIG: -4, BAD_MODEL: -5,
  BAD_STATE: -6, SLICE_FAILED: -8, EXPORT_FAILED: -9, UNSUPPORTED: -10, TRAP: -11,
};
const EVT = {
  STATUS: 1, STEP: 2, WARNING: 3, GCODE_CHUNK: 4, LAYER: 5, SUPPORT_LAYER: 6,
  WIPE_TOWER: 7, ERROR: 8, DONE: 9,
};
const SEC = {
  STATS: 1, OBJECTS: 2, FILAMENTS: 3, WIPE_TOWER: 4, EXPORT_STATS: 5, CONFLICT: 6,
  GCODE_CHECK: 7, WARNINGS: 8, SKIRT: 9, SUPPORT_LAYERS: 10, ERRORS: 11,
};
const STRUCT = {
  RUNTIME: 1, OBJECT_DESC: 2, LAYER_RANGE: 3, VOLUME_DESC: 4, INSTANCE_DESC: 5,
  PAINT_BLOB: 6, EXPORT_OPTIONS: 7, EVENT_HEADER: 8, STATUS_EVENT: 9, STEP_EVENT: 10,
  WARNING_EVENT: 11, GCODE_CHUNK: 12, LAYER_EVENT: 13, SUPPORT_LAYER_EVENT: 14,
  WIPE_TOWER_EVENT: 15, ERROR_EVENT: 16, ERROR_OBJECT: 17, RESULT_HEADER: 18,
  SECTION_HEADER: 19, STATS_SECTION: 20, EXPORT_STATS: 21, MEMORY_STATS: 22,
  WARNING_RECORD: 23,
};

const mem = () => new Uint8Array(e.memory.buffer);
const dv = () => new DataView(e.memory.buffer);

function alloc(size, align = 16) {
  const p = e.blood_alloc(size, align) >>> 0;
  assert(p !== 0, `blood_alloc(${size}) returned null`);
  return p;
}
function free(p, size) { if (p) e.blood_free(p, size); }
function writeBytes(data) {
  const p = alloc(data.length);
  mem().set(data, p);
  return p;
}
function readBytes(p, len) { return Buffer.from(new Uint8Array(e.memory.buffer, p, len)); }

function u32le(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0, 0); return b; }
function u16le(v) { const b = Buffer.alloc(2); b.writeUInt16LE(v & 0xFFFF, 0); return b; }
function f64le(v) { const b = Buffer.alloc(8); b.writeDoubleLE(v, 0); return b; }

function buildRuntime() {
  const b = Buffer.alloc(80);
  b.writeUInt16LE(80, 0);
  b.writeUInt16LE(0, 2);
  b.writeUInt32LE(0, 4);
  b.writeDoubleLE(0, 8); b.writeDoubleLE(0, 16); b.writeDoubleLE(0, 24);
  return b;
}

function buildObjectDesc(objectId, name, configJson, volumeCount) {
  const nameB = Buffer.from(name, "utf8");
  const cfgB = Buffer.from(configJson, "utf8");
  const b = Buffer.alloc(44);
  b.writeUInt16LE(44, 0);
  b.writeUInt16LE(0, 2);
  b.writeUInt32LE(objectId, 4);
  b.writeUInt32LE(nameB.length, 8);
  b.writeUInt32LE(0, 12);
  b.writeUInt32LE(cfgB.length, 16);
  b.writeUInt32LE(0, 20);
  b.writeUInt32LE(0, 24);
  b.writeUInt32LE(volumeCount, 28);
  return Buffer.concat([b, nameB, cfgB]);
}

function buildVolumeDesc(volumeId, volumeType, name, configJson, vertexCount, triangleCount) {
  const nameB = Buffer.from(name, "utf8");
  const cfgB = Buffer.from(configJson, "utf8");
  const b = Buffer.alloc(168);
  b.writeUInt16LE(168, 0);
  b.writeUInt16LE(0, 2);
  b.writeUInt32LE(volumeId, 4);
  b.writeInt32LE(volumeType, 8);
  b.writeUInt32LE(nameB.length, 12);
  b.writeUInt32LE(cfgB.length, 16);
  b.writeUInt32LE(0, 20);
  b.writeUInt32LE(vertexCount, 24);
  b.writeUInt32LE(triangleCount, 28);
  for (let i = 0; i < 16; i++) b.writeDoubleLE(i % 5 === 0 ? 1 : 0, 32 + i * 8);
  return Buffer.concat([b, nameB, cfgB]);
}

function buildInstanceDesc(instanceId) {
  const b = Buffer.alloc(160);
  b.writeUInt16LE(160, 0);
  b.writeUInt16LE(0, 2);
  b.writeUInt32LE(instanceId, 4);
  for (let i = 0; i < 16; i++) b.writeDoubleLE(i % 5 === 0 ? 1 : 0, 24 + i * 8);
  return b;
}

function buildExportOptions(chunkHint, outputPath, thumbnails) {
  const outB = Buffer.from(outputPath, "utf8");
  const thB = Buffer.from(thumbnails, "utf8");
  const b = Buffer.alloc(24);
  b.writeUInt16LE(24, 0);
  b.writeUInt16LE(1, 2);
  b.writeUInt32LE(chunkHint, 4);
  b.writeUInt32LE(outB.length, 8);
  b.writeUInt32LE(thB.length, 12);
  return Buffer.concat([b, outB, thB]);
}

function parseEvents(buf) {
  const events = [];
  let off = 0;
  while (off + 8 <= buf.length) {
    const type = buf.readUInt16LE(off);
    const flags = buf.readUInt16LE(off + 2);
    const length = buf.readUInt32LE(off + 4);
    assert(off + 8 + length <= buf.length, `event length ${length} exceeds buffer at ${off}`);
    events.push({ type, flags, payload: buf.subarray(off + 8, off + 8 + length) });
    off += 8 + length;
  }
  eq(off, buf.length, "TLV stream consumed exactly");
  return events;
}

function parseResult(buf) {
  assert(buf.length >= 20, "result header present");
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt16LE(4);
  const phase = buf.readUInt16LE(6);
  const sectionCount = buf.readUInt32LE(8);
  const totalBytes = buf.readUInt32LE(12);
  eq(magic, 0x4143524F, "result magic");
  eq(version, 1, "result version");
  eq(totalBytes, buf.length, "result total_bytes");
  const sections = [];
  let off = 20;
  for (let i = 0; i < sectionCount; i++) {
    assert(off + 8 <= buf.length, "section header present");
    const id = buf.readUInt16LE(off);
    const flags = buf.readUInt16LE(off + 2);
    const length = buf.readUInt32LE(off + 4);
    assert(off + 8 + length <= buf.length, "section payload present");
    sections.push({ id, flags, payload: buf.subarray(off + 8, off + 8 + length) });
    off += 8 + length;
    while (off % 4 !== 0) off++;
  }
  return { phase, sectionCount, sections };
}

function stepOnce(sid, cap = 4096) {
  const out = alloc(cap);
  let ret = e.orca_session_step(sid, out, cap) >>> 0;
  if (ret === NEED_SPACE) {
    const need = e.orca_session_last_need(sid) >>> 0;
    assert(need > cap, `last_need ${need} > cap ${cap}`);
    free(out, cap);
    const out2 = alloc(need);
    ret = e.orca_session_step(sid, out2, need) >>> 0;
    assert(ret !== NEED_SPACE, "retry after NEED_SPACE succeeds");
    const data = readBytes(out2, ret);
    free(out2, need);
    return { ret, data };
  }
  const data = readBytes(out, ret);
  free(out, cap);
  return { ret, data };
}

function runPhase(sid, label) {
  const all = [];
  let guard = 0;
  while (true) {
    const { ret, data } = stepOnce(sid, 64);
    if (ret === 0) break;
    assert(ret < 0x80000000, `${label}: step returned error ${ret}`);
    all.push(...parseEvents(data));
    guard++;
    assert(guard < 10000, `${label}: step loop bounded`);
  }
  return all;
}

// --- ABI version and struct sizes -----------------------------------------
eq(e.orca_abi_version() >>> 0, 1, "orca_abi_version");
const expectedSizes = {
  [STRUCT.RUNTIME]: 80, [STRUCT.OBJECT_DESC]: 44, [STRUCT.LAYER_RANGE]: 24,
  [STRUCT.VOLUME_DESC]: 168, [STRUCT.INSTANCE_DESC]: 160, [STRUCT.PAINT_BLOB]: 16,
  [STRUCT.EXPORT_OPTIONS]: 24, [STRUCT.EVENT_HEADER]: 8, [STRUCT.STATUS_EVENT]: 24,
  [STRUCT.STEP_EVENT]: 12, [STRUCT.WARNING_EVENT]: 20, [STRUCT.GCODE_CHUNK]: 16,
  [STRUCT.LAYER_EVENT]: 40, [STRUCT.SUPPORT_LAYER_EVENT]: 32, [STRUCT.WIPE_TOWER_EVENT]: 88,
  [STRUCT.ERROR_EVENT]: 16, [STRUCT.ERROR_OBJECT]: 24, [STRUCT.RESULT_HEADER]: 20,
  [STRUCT.SECTION_HEADER]: 8, [STRUCT.STATS_SECTION]: 8, [STRUCT.EXPORT_STATS]: 48,
  [STRUCT.MEMORY_STATS]: 32, [STRUCT.WARNING_RECORD]: 16,
};
for (const [kind, size] of Object.entries(expectedSizes)) {
  eq(e.orca_abi_sizeof(Number(kind)) >>> 0, size, `orca_abi_sizeof(${kind})`);
}
eq(e.orca_abi_sizeof(999) >>> 0, 0, "orca_abi_sizeof(unknown)");

// --- Probe exports stay intact --------------------------------------------
eq(e.orca_probe_add(19, 23), 42, "orca_probe_add");
eq(e.orca_probe_checksum(10) >>> 0, 797261938, "orca_probe_checksum");

// --- Error paths ----------------------------------------------------------
{
  const cfg = writeBytes(Buffer.from("{}"));
  const rt = writeBytes(buildRuntime());
  eq(e.orca_session_create(0, 0, rt, 80), E.BAD_CONFIG, "empty config rejected");
  const bad = writeBytes(Buffer.from("[]"));
  eq(e.orca_session_create(bad, 2, rt, 80), E.BAD_CONFIG, "non-object config rejected");
  const shortRt = writeBytes(Buffer.from([1, 2, 3]));
  eq(e.orca_session_create(cfg, 2, shortRt, 3), E.INVALID_ARG, "short runtime rejected");
  eq(e.orca_session_prepare(999999), E.INVALID_ARG, "prepare invalid sid");
  eq(e.orca_session_step(999999, 0, 0) >>> 0, 0xFFFFFFFF, "step invalid sid");
  eq(e.orca_session_last_need(999999) >>> 0, 0, "last_need invalid sid");
  free(cfg, 2); free(rt, 80); free(bad, 2); free(shortRt, 3);
}

// --- Full slice + export session ------------------------------------------
const configJson = JSON.stringify({ name: "print", layer_height: "0.2", wall_loops: "2", machine_start_gcode: "G28 ; home\n", machine_end_gcode: "M84 ; end\n" });
const runtimeBlob = buildRuntime();
const cfgPtr = writeBytes(Buffer.from(configJson));
const rtPtr = writeBytes(runtimeBlob);
const sid = e.orca_session_create(cfgPtr, Buffer.byteLength(configJson), rtPtr, runtimeBlob.length);
assert(sid > 0, "session_create returned positive sid, got " + sid);

// Scene: 1 object, 1 volume, 8 vertices in 2 chunks, 12 indices in 2 chunks, 1 paint blob, 1 instance.
{
  const obj = buildObjectDesc(7, "cube", JSON.stringify({}), 1);
  const p = writeBytes(obj);
  eq(e.orca_session_begin_object(sid, p, obj.length), 0, "begin_object");
  free(p, obj.length);

  const vol = buildVolumeDesc(11, 0, "part", JSON.stringify({}), 8, 12);
  const vp = writeBytes(vol);
  eq(e.orca_session_begin_volume(sid, vp, vol.length), 0, "begin_volume");
  free(vp, vol.length);

  const verts = new Float32Array([
    0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0,
    0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10,
  ]);
  const v1 = writeBytes(Buffer.from(verts.buffer, 0, 12 * 4));
  eq(e.orca_session_volume_vertices(sid, v1, 12), 0, "volume_vertices chunk 1");
  free(v1, 12 * 4);
  const v2 = writeBytes(Buffer.from(verts.buffer, 12 * 4, 12 * 4));
  eq(e.orca_session_volume_vertices(sid, v2, 12), 0, "volume_vertices chunk 2");
  free(v2, 12 * 4);

  const badVerts = writeBytes(Buffer.from(new Float32Array([1, 2]).buffer));
  eq(e.orca_session_volume_vertices(sid, badVerts, 2), E.BAD_MODEL, "non-multiple-of-3 vertices rejected");
  free(badVerts, 8);

  const idx = new Uint32Array([
    0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ]);
  const i1 = writeBytes(Buffer.from(idx.buffer, 0, 18 * 4));
  eq(e.orca_session_volume_indices(sid, i1, 18), 0, "volume_indices chunk 1");
  free(i1, 18 * 4);
  const i2 = writeBytes(Buffer.from(idx.buffer, 18 * 4, 18 * 4));
  eq(e.orca_session_volume_indices(sid, i2, 18), 0, "volume_indices chunk 2");
  free(i2, 18 * 4);

  const paint = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const pp = writeBytes(paint);
  eq(e.orca_session_volume_paint(sid, 0, pp, paint.length), 0, "volume_paint supports");
  eq(e.orca_session_volume_paint(sid, 99, pp, paint.length), E.INVALID_ARG, "volume_paint bad kind");
  free(pp, paint.length);

  eq(e.orca_session_end_volume(sid), 0, "end_volume");
  const inst = buildInstanceDesc(3);
  const ip = writeBytes(inst);
  eq(e.orca_session_add_instance(sid, ip, inst.length), 0, "add_instance");
  free(ip, inst.length);
  eq(e.orca_session_end_object(sid), 0, "end_object");
}

// set_runtime before prepare replaces the runtime blob.
{
  const rt2 = writeBytes(runtimeBlob);
  eq(e.orca_session_set_runtime(sid, rt2, runtimeBlob.length), 0, "set_runtime");
  free(rt2, runtimeBlob.length);
}

eq(e.orca_session_prepare(sid), 0, "prepare");
eq(e.orca_session_prepare(sid), E.BAD_STATE, "second prepare is BAD_STATE");
{
  const prog = BigInt.asUintN(64, e.orca_session_progress(sid));
  eq(Number(prog >> 48n), 1, "progress phase prepare");
  eq(Number((prog >> 24n) & 0xFFFFFFn), 0, "progress layer 0");
  eq(Number(prog & 0xFFFFFFn), 0, "progress layers 0 before slice");
}

// Slice phase: first step with a tiny buffer exercises NEED_SPACE.
{
  const tiny = alloc(8);
  const ret = e.orca_session_step(sid, tiny, 8) >>> 0;
  eq(ret, NEED_SPACE, "tiny step buffer returns NEED_SPACE");
  const need = e.orca_session_last_need(sid) >>> 0;
  assert(need > 8, "last_need > 8");
  free(tiny, 8);
}

const sliceEvents = runPhase(sid, "slice");
const statuses = sliceEvents.filter((ev) => ev.type === EVT.STATUS);
const steps = sliceEvents.filter((ev) => ev.type === EVT.STEP);
const dones = sliceEvents.filter((ev) => ev.type === EVT.DONE);
assert(statuses.length >= 5, "slice emitted status events");
eq(statuses[0].payload.readUInt16LE(0), 0, "first status percent 0");
eq(statuses[statuses.length - 1].payload.readUInt16LE(0), 100, "last status percent 100");
assert(statuses.some((ev) => ev.payload.readUInt16LE(0) === 40), "status percent 40 present");
assert(steps.some((ev) => ev.payload[0] === 0 && ev.payload[1] === 0 && ev.payload.readUInt32LE(4) === 0), "PrintStep psWipeTower started");
assert(steps.some((ev) => ev.payload[0] === 1 && ev.payload[1] === 0 && ev.payload.readUInt32LE(4) === 0), "PrintObjectStep posSlice started");
assert(steps.some((ev) => ev.payload[0] === 1 && ev.payload[1] === 1 && ev.payload.readUInt32LE(4) === 0), "PrintObjectStep posSlice done");
eq(dones.length, 1, "exactly one EVT_DONE in slice");
{
  const prog = BigInt.asUintN(64, e.orca_session_progress(sid));
  eq(Number(prog >> 48n), 2, "progress phase slice");
  eq(Number((prog >> 24n) & 0xFFFFFFn), 50, "progress layer 50");
  eq(Number(prog & 0xFFFFFFn), 50, "progress layers 50");
}

// Slice result: NEED_SPACE then parse.
let sliceResult;
{
  const tiny = alloc(8);
  eq(e.orca_session_result(sid, tiny, 8) >>> 0, NEED_SPACE, "tiny result buffer returns NEED_SPACE");
  const need = e.orca_session_last_need(sid) >>> 0;
  assert(need > 8, "result last_need > 8");
  free(tiny, 8);
  const out = alloc(need);
  const n = e.orca_session_result(sid, out, need) >>> 0;
  eq(n, need, "result fills buffer");
  sliceResult = parseResult(readBytes(out, n));
  free(out, need);
}
eq(sliceResult.phase, 1, "slice result phase 1");
eq(sliceResult.sectionCount, 6, "slice result section count");
{
  const stats = sliceResult.sections.find((s) => s.id === SEC.STATS);
  assert(stats, "STATS section present");
  eq(stats.payload.readUInt32LE(0), 1, "STATS object_count");
  eq(stats.payload.readUInt32LE(4), 1, "STATS filament_count");
  eq(stats.payload.length, 184, "STATS section length (filament_count=1)");
  assert(stats.payload.readDoubleLE(8) > 0, "STATS total volume > 0");
  close(stats.payload.readDoubleLE(16), stats.payload.readDoubleLE(8), "STATS model volume == total volume without support");
  eq(stats.payload.readDoubleLE(32), 0, "STATS support volume 0");
  assert(stats.payload.readDoubleLE(64) > 0, "STATS normal mode time > 0");
  assert(stats.payload.readUInt32LE(160) > 0, "STATS travel moves > 0");
  const objs = sliceResult.sections.find((s) => s.id === SEC.OBJECTS);
  assert(objs, "OBJECTS section present");
  eq(objs.payload.readUInt32LE(0), 50, "OBJECTS layer_count");
  eq(objs.payload.readUInt32LE(4), 0, "OBJECTS support_layer_count");
  close(objs.payload.readDoubleLE(8), 0.2, "OBJECTS layer_height");
  close(objs.payload.readDoubleLE(16), 0.2, "OBJECTS first_layer_height");
  close(objs.payload.readDoubleLE(24), 10.0, "OBJECTS print_z_max");
  eq(objs.payload.readUInt32LE(32), 0, "OBJECTS raft_layers");
  eq(objs.payload.readUInt32LE(36), 50, "OBJECTS total_layer_count");
  close(objs.payload.readDoubleLE(40), 0.2, "layer 0 print_z");
  close(objs.payload.readDoubleLE(48), 0.1, "layer 0 slice_z");
  close(objs.payload.readDoubleLE(56), 0.2, "layer 0 height");
  assert(sliceResult.sections.find((s) => s.id === SEC.FILAMENTS), "FILAMENTS section present");
  {
    const p = sliceResult.sections.find((s) => s.id === SEC.FILAMENTS).payload;
    let o = 0;
    eq(p.readUInt32LE(o), 1, "FILAMENTS filament_map_count"); o += 4;
    eq(p.readInt32LE(o), 1, "FILAMENTS filament_maps[0]"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS limit_filament_maps"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS filament_map_mode"); o += 4;
    eq(p.readUInt32LE(o), 1, "FILAMENTS slice_used_filaments_count"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS slice_used_filaments[0]"); o += 4;
    eq(p.readUInt32LE(o), 1, "FILAMENTS slice_used_filaments_first_layer_count"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS slice_used_filaments_first_layer[0]"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS slice_used_mixed_filaments_count"); o += 4;
    eq(p.readUInt32LE(o), 50, "FILAMENTS layer_filaments_count"); o += 4;
    for (let i = 0; i < 50; i++) {
      eq(p.readUInt32LE(o), 1, `FILAMENTS layer ${i} extruder_count`); o += 4;
      eq(p.readUInt32LE(o), 0, `FILAMENTS layer ${i} extruder[0]`); o += 4;
    }
    eq(p.readUInt32LE(o), 0, "FILAMENTS filament_change_sequence_count"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS nozzle_change_sequence_count"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS optimal_assignment_count"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS used_mixed_filaments_count"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS filament_change_count_map_count"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS support_used"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS has_spiral_mode"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS spiral_vase_mode"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS precise_z_height_overridden"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS is_dynamic_group_reorder"); o += 4;
    eq(p.readUInt32LE(o), 0, "FILAMENTS sequential_dynamic_orderings_count"); o += 4;
    eq(o, p.length, "FILAMENTS section length matches layout");
  }
  assert(sliceResult.sections.find((s) => s.id === SEC.WARNINGS), "WARNINGS section present");
  {
    let off = 40 + 50 * 24;
    for (let i = 0; i < 50; i++) {
      const n = objs.payload.readUInt32LE(off);
      off += 4;
      assert(n > 0, `layer ${i} lslices_bytes > 0`);
      const polyCount = objs.payload.readUInt32LE(off);
      assert(polyCount >= 1, `layer ${i} lslices polygon_count >= 1`);
      let po = off + 4;
      for (let pi = 0; pi < polyCount; pi++) {
        const ptCount = objs.payload.readUInt32LE(po);
        assert(ptCount >= 3, `layer ${i} polygon ${pi} point_count >= 3`);
        po += 4 + ptCount * 16;
      }
      eq(po - off, n, `layer ${i} lslices_bytes matches packed polygons`);
      off += n;
    }
    eq(off, objs.payload.length, "OBJECTS section length matches header + tables + lslices");
  }
  {
    const conf = sliceResult.sections.find((s) => s.id === SEC.CONFLICT);
    assert(conf, "CONFLICT section present");
    eq(conf.payload.length, 4, "CONFLICT section length (no conflicts)");
    eq(conf.payload.readUInt32LE(0), 0, "CONFLICT count 0");
    const skirt = sliceResult.sections.find((s) => s.id === SEC.SKIRT);
    assert(skirt, "SKIRT section present");
    const p = skirt.payload;
    let o = 0;
    eq(p.readUInt32LE(o), 0, "SKIRT entity_count 0 without skirt/brim loops"); o += 4;
    const hullCount = p.readUInt32LE(o); o += 4;
    assert(hullCount >= 3, "SKIRT first_layer_convex_hull point_count >= 3");
    o += hullCount * 16;
    eq(o, p.length, "SKIRT section length matches layout");
  }
}

// Memory stats.
{
  const out = alloc(32);
  const n = e.orca_session_memory_stats(sid, out, 8) >>> 0;
  eq(n, 32, "memory_stats returns 32 bytes");
  const d = dv();
  const live = d.getBigUint64(out, true);
  const peak = d.getBigUint64(out + 8, true);
  const budget = d.getBigUint64(out + 16, true);
  assert(live > 0n, "live bytes > 0");
  assert(peak >= live, "peak >= live");
  eq(budget, 268435456n, "budget 256 MB");
  free(out, 32);
  const small = alloc(16);
  eq(e.orca_session_memory_stats(sid, small, 4) >>> 0, NEED_SPACE, "small memory_stats buffer NEED_SPACE");
  eq(e.orca_session_last_need(sid) >>> 0, 32, "memory_stats last_need 32");
  free(small, 16);
}

// Export phase with a 64-byte chunk hint so multiple EVT_GCODE_CHUNK records are emitted.
{
  const opts = buildExportOptions(64, "/tmp/out.gcode", "");
  const op = writeBytes(opts);
  eq(e.orca_session_export_begin(sid, op, opts.length), 0, "export_begin");
  eq(e.orca_session_export_begin(sid, op, opts.length), E.BAD_STATE, "second export_begin is BAD_STATE");
  free(op, opts.length);
}
const exportEvents = runPhase(sid, "export");
const chunks = exportEvents.filter((ev) => ev.type === EVT.GCODE_CHUNK);
assert(chunks.length > 1, `expected multiple gcode chunks, got ${chunks.length}`);
let gcode = "";
let expectedOffset = 0;
for (const c of chunks) {
  const offset = Number(c.payload.readBigUInt64LE(0));
  const n = c.payload.readUInt32LE(8);
  eq(offset, expectedOffset, "gcode chunk offset contiguous");
  eq(c.payload.length, 16 + n, "gcode chunk payload length");
  gcode += c.payload.subarray(16).toString("utf8");
  expectedOffset += n;
}
assert(gcode.includes("; total layer number: 50"), "gcode header mentions 50 layers");
assert(gcode.includes("; max_z_height: 10.00"), "gcode header mentions max z 10.00");
assert(gcode.includes("G28"), "gcode homes");
assert(gcode.includes("M84"), "gcode ends");
assert(exportEvents.some((ev) => ev.type === EVT.DONE), "export emits EVT_DONE");
assert(exportEvents.some((ev) => ev.type === EVT.STEP && ev.payload[0] === 0 && ev.payload[1] === 1 && ev.payload.readUInt32LE(4) === 2), "psGCodeExport done");

// Export result.
{
  const out = alloc(4096);
  const n = e.orca_session_result(sid, out, 4096) >>> 0;
  assert(n > 0 && n !== NEED_SPACE, "export result fits");
  const res = parseResult(readBytes(out, n));
  eq(res.phase, 2, "export result phase 2");
  eq(res.sectionCount, 4, "export result section count");
  const estats = res.sections.find((s) => s.id === SEC.EXPORT_STATS);
  assert(estats, "EXPORT_STATS section present");
  eq(estats.payload.length, 48, "EXPORT_STATS size 48");
  eq(estats.payload.readUInt32LE(36), 1, "EXPORT_STATS used_extruder_count");
  const gcheck = res.sections.find((s) => s.id === SEC.GCODE_CHECK);
  assert(gcheck, "GCODE_CHECK section present");
  eq(gcheck.payload.length, 16, "GCODE_CHECK size 16");
  assert(res.sections.find((s) => s.id === SEC.STATS).payload.length === 184, "export STATS matches slice STATS");
  free(out, 4096);
}

// Destroy and verify the handle is gone.
e.orca_session_destroy(sid);
eq(e.orca_session_last_need(sid) >>> 0, 0, "destroyed session last_need is 0");
e.orca_session_destroy(sid); // double destroy is a no-op (magic cleared)

// --- Cancellation ---------------------------------------------------------
{
  const cfg = writeBytes(Buffer.from("{}"));
  const rt = writeBytes(buildRuntime());
  const csid = e.orca_session_create(cfg, 2, rt, 80);
  assert(csid > 0, "cancel session created");
  const obj = buildObjectDesc(1, "o", "{}", 0);
  const op = writeBytes(obj);
  eq(e.orca_session_begin_object(csid, op, obj.length), 0, "cancel begin_object");
  free(op, obj.length);
  eq(e.orca_session_end_object(csid), 0, "cancel end_object");
  eq(e.orca_session_prepare(csid), 0, "cancel prepare");
  e.orca_session_cancel(csid);
  const out = alloc(4096);
  const ret = e.orca_session_step(csid, out, 4096) >>> 0;
  eq(ret, E.CANCELLED >>> 0, "cancelled step returns E_CANCELLED as u32");
  const evLen = dv().getUint32(out + 4, true);
  const evs = parseEvents(readBytes(out, 8 + evLen));
  const err = evs.find((ev) => ev.type === EVT.ERROR);
  assert(err, "cancel emits EVT_ERROR");
  eq(err.payload.readInt32LE(0), E.CANCELLED, "EVT_ERROR code -3");
  eq(err.payload.subarray(16).toString("utf8"), "cancelled", "EVT_ERROR message");
  free(out, 4096);
  const out2 = alloc(64);
  eq(e.orca_session_step(csid, out2, 64) >>> 0, 0, "step after cancel returns 0");
  free(out2, 64);
  e.orca_session_destroy(csid);
  free(cfg, 2); free(rt, 80);
}

// --- Support preview one-shot --------------------------------------------
{
  const cfg = writeBytes(Buffer.from("{}"));
  const rt = writeBytes(buildRuntime());
  const obj = buildObjectDesc(1, "o", "{}", 1);
  const op = writeBytes(obj);
  const verts = writeBytes(Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer));
  const idx = writeBytes(Buffer.from(new Uint32Array([0, 1, 2]).buffer));
  const paint = writeBytes(Buffer.from([9, 9]));
  const tiny = alloc(8);
  const ret = e.orca_support_preview(cfg, 2, rt, 80, op, obj.length, verts, 9, idx, 3, paint, 2, tiny, 8);
  eq(ret >>> 0, NEED_SPACE, "support_preview tiny buffer NEED_SPACE");
  const need = e.orca_support_preview_last_need() >>> 0;
  assert(need > 8, "support_preview last_need > 8");
  free(tiny, 8);
  const out = alloc(need);
  const n = e.orca_support_preview(cfg, 2, rt, 80, op, obj.length, verts, 9, idx, 3, paint, 2, out, need) >>> 0;
  eq(n, need, "support_preview fills buffer");
  const res = parseResult(readBytes(out, n));
  eq(res.phase, 3, "support preview result phase 3");
  eq(res.sectionCount, 2, "support preview section count");
  assert(res.sections.find((s) => s.id === SEC.SUPPORT_LAYERS), "SUPPORT_LAYERS section present");
  eq(e.orca_support_preview_last_need() >>> 0, 0, "support_preview last_need cleared");
  free(out, need);
  free(cfg, 2); free(rt, 80); free(op, obj.length); free(verts, 36); free(idx, 12); free(paint, 2);
}

// Support preview with an overhang mesh: SUPPORT_LAYERS packs extrusion entities.
{
  const cfgStr = JSON.stringify({ enable_support: "1", support_style: "grid", support_type: "normal(auto)", layer_height: "0.2" });
  const cfg = writeBytes(Buffer.from(cfgStr));
  const rt = writeBytes(buildRuntime());
  const obj = buildObjectDesc(1, "overhang", "{}", 1);
  const op = writeBytes(obj);
  const box = (x0, y0, z0, x1, y1, z1) => ({
    v: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1],
    i: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
  });
  const a = box(0, 0, 0, 10, 10, 5);
  const b = box(0, 0, 5, 20, 10, 10);
  const allV = a.v.concat(b.v);
  const allI = a.i.concat(b.i.map((x) => x + 8));
  const verts = writeBytes(Buffer.from(new Float32Array(allV).buffer));
  const idx = writeBytes(Buffer.from(new Uint32Array(allI).buffer));
  const paint = writeBytes(Buffer.from([0]));
  let outSize = 4096;
  let out = alloc(outSize);
  let rlen = e.orca_support_preview(cfg, Buffer.byteLength(cfgStr), rt, 80, op, obj.length, verts, allV.length, idx, allI.length, paint, 1, out, outSize) >>> 0;
  if (rlen === NEED_SPACE) {
    const need = e.orca_support_preview_last_need() >>> 0;
    free(out, outSize);
    outSize = need;
    out = alloc(outSize);
    rlen = e.orca_support_preview(cfg, Buffer.byteLength(cfgStr), rt, 80, op, obj.length, verts, allV.length, idx, allI.length, paint, 1, out, outSize) >>> 0;
    eq(rlen, need, "support_preview overhang fills buffer");
  }
  const res = parseResult(readBytes(out, rlen));
  eq(res.phase, 3, "support preview overhang phase 3");
  const sl = res.sections.find((s) => s.id === SEC.SUPPORT_LAYERS);
  assert(sl, "support preview overhang SUPPORT_LAYERS present");
  const p = sl.payload;
  let o = 0;
  const layerCount = p.readUInt32LE(o); o += 4;
  assert(layerCount > 0, `support preview overhang layer_count > 0, got ${layerCount}`);
  let totalEntities = 0;
  let rolesSeen = new Set();
  for (let li = 0; li < layerCount; li++) {
    const printZ = p.readDoubleLE(o); o += 8;
    const height = p.readDoubleLE(o); o += 8;
    p.readUInt32LE(o); o += 4;
    const fillsBytes = p.readUInt32LE(o); o += 4;
    assert(printZ > 0 && height > 0, `support layer ${li} z/height positive`);
    const fstart = o;
    const entCount = p.readUInt32LE(o); o += 4;
    for (let ei = 0; ei < entCount; ei++) {
      const etype = p[o];
      const role = p[o + 1];
      assert(etype === 0 || etype === 1, `support layer ${li} entity ${ei} type ${etype}`);
      assert(role === 14 || role === 15, `support layer ${li} entity ${ei} role ${role}`);
      rolesSeen.add(role);
      const width = p.readFloatLE(o + 4);
      const eh = p.readFloatLE(o + 8);
      const mm3 = p.readFloatLE(o + 12);
      assert(width > 0 && eh > 0 && mm3 > 0, `support layer ${li} entity ${ei} width/height/mm3 positive`);
      const ptCount = p.readUInt32LE(o + 16);
      assert(ptCount >= 2, `support layer ${li} entity ${ei} point_count >= 2`);
      o += 20 + ptCount * 8;
      const childCount = p.readUInt32LE(o);
      eq(childCount, 0, `support layer ${li} entity ${ei} child_count 0`);
      o += 4;
      totalEntities++;
    }
    eq(o - fstart, fillsBytes, `support layer ${li} fills_bytes matches entities`);
  }
  eq(o, p.length, "support preview SUPPORT_LAYERS length matches layout");
  assert(totalEntities > 0, "support preview overhang has extrusion entities");
  assert(rolesSeen.has(14), "support preview overhang has SupportMaterial entities");
  free(out, outSize);
  free(cfg, Buffer.byteLength(cfgStr)); free(rt, 80); free(op, obj.length);
  free(verts, allV.length * 4); free(idx, allI.length * 4); free(paint, 1);
}

free(cfgPtr, Buffer.byteLength(configJson));
free(rtPtr, runtimeBlob.length);

console.log(`ok: ${wasmPath} (${bytes.length} bytes, 0 imports, ${checks} checks passed)`);
console.log(`ok: exports = ${Object.keys(e).join(", ")}`);
