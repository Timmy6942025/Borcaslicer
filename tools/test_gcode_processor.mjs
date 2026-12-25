#!/usr/bin/env node
// Node harness for the Blood G-code processor bridge (orca_gcode_process).
// Usage: node tools/test_gcode_processor.mjs <wasm> <gcode> [flags] [golden-stats.json]
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const wasmPath = resolve(process.argv[2]);
const gcodePath = resolve(process.argv[3]);
const flags = process.argv[4] ? parseInt(process.argv[4], 10) : 2;
const goldenPath = process.argv[5] ? resolve(process.argv[5]) : null;

const bytes = readFileSync(wasmPath);
const module = new WebAssembly.Module(bytes);
const instance = new WebAssembly.Instance(module, {});
const e = instance.exports;
if (typeof e.__wasm_call_ctors === "function") e.__wasm_call_ctors();

const gcode = readFileSync(gcodePath);
const config = new TextEncoder().encode("{}");
const opts = new ArrayBuffer(24);
const odv = new DataView(opts);
odv.setFloat64(0, 0, true);
odv.setFloat64(8, 0, true);
odv.setUint32(16, flags, true);
const optsBytes = new Uint8Array(opts);

function upload(u8) {
  const p = e.blood_alloc(Math.max(u8.length, 1), 16) >>> 0;
  if (!p) throw new Error("oom upload");
  new Uint8Array(e.memory.buffer).set(u8, p);
  return p;
}
const cp = upload(config), gp = upload(gcode), op = upload(optsBytes);
let cap = Math.max(1024 * 1024, gcode.length * 8 + 4 * 1024 * 1024);
let outPtr = e.blood_alloc(cap, 16) >>> 0;
let res = e.orca_gcode_process(cp, config.length, gp, gcode.length, op, optsBytes.length, outPtr, cap) >>> 0;
if (res > cap) {
  e.blood_free(outPtr, cap);
  cap = res;
  outPtr = e.blood_alloc(cap, 16) >>> 0;
  res = e.orca_gcode_process(cp, config.length, gp, gcode.length, op, optsBytes.length, outPtr, cap) >>> 0;
}
if (res > cap) { console.error("NEED_SPACE", res, cap); process.exit(1); }
const blob = new Uint8Array(e.memory.buffer, outPtr, res).slice();
e.blood_free(outPtr, cap);
e.blood_free(cp, Math.max(config.length, 1));
e.blood_free(gp, Math.max(gcode.length, 1));
e.blood_free(op, optsBytes.length);

const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
let off = 0;
const u32 = () => { const v = dv.getUint32(off, true); off += 4; return v; };
const i32 = () => { const v = dv.getInt32(off, true); off += 4; return v; };
const u64 = () => { const v = dv.getBigUint64(off, true); off += 8; return v; };
const f64 = () => { const v = dv.getFloat64(off, true); off += 8; return v; };
const str = () => { const n = u32(); const s = new TextDecoder().decode(blob.subarray(off, off + n)); off += n; return s; };

const magic = u32(), version = u32();
if (magic !== 0x47435053) { console.error("bad magic", magic.toString(16)); process.exit(1); }
const moveCount = u32(), filamentsCount = u32(), roleCount = u32(), customCount = u32(), warningCount = u32(), objectCount = u32();
const flagsOut = u32();
const timelapseWarning = i32(), nozzleHrc = i32(), bedType = i32(), checkErr = u32();
const timeNormal = f64(), prepareTime = f64(), firstLayerTime = f64(), totalTravelDistance = f64();
const totalTravelMoves = u64(), zOffset = f64(), firstLayerHeight = f64(), printableHeight = f64();
const beltTilt = f64(), beltZOrigin = f64();
const totalFilamentChanges = u64(), totalExtruderChanges = u64();
const totalLoad = f64(), totalUnload = f64(), totalToolChange = f64(), seamGap = f64(), seamScarf = f64(), initialLayerTime = f64();
const renderFilCount = u32(), renderAreaCount = u32(), renderBelt = u32(), renderHighPrec = u32();
const renderBeltAngle = f64(), renderTiltAngle = f64(), renderTiltDecouple = u32(), reserved = u32();
const renderBeltRot = str(), remapX = str(), remapY = str(), remapZ = str();
const renderPrintableHeight = f64();
const filaments = [];
for (let i = 0; i < filamentsCount; i++) {
  filaments.push({
    diameter: f64(), density: f64(), cost: f64(), vitrification: f64(), requiredHrc: f64(),
    nozzleTemp: f64(), nozzleTempFirst: f64(),
    totalVolume: f64(), modelVolume: f64(), supportVolume: f64(), wipeVolume: f64(), flushVolume: f64(),
    loadTime: f64(), unloadTime: f64(), map: Number(u64()), color: u32(), nozzleType: u32(), extruderType: u32(),
    isSupport: u32(), type: str(), colour: str(),
  });
}
const roles = [];
for (let i = 0; i < roleCount; i++) roles.push({ role: u32(), first: f64(), second: f64() });
const customs = [];
for (let i = 0; i < customCount; i++) customs.push({ z: f64(), kind: i32(), extruder: u32(), color: str(), extra: str() });
const warnings = [];
for (let i = 0; i < warningCount; i++) {
  const level = i32(), msg = str(), code = str(), pc = u32();
  const params = [];
  for (let j = 0; j < pc; j++) params.push(str());
  warnings.push({ level, msg, code, params });
}
const objects = [];
for (let i = 0; i < objectCount; i++) {
  objects.push({
    name: str(), instance: u32(), volume: f64(), mass: f64(), mx: f64(), my: f64(), mz: f64(),
    sx: f64(), sy: f64(), sz: f64(), cx: f64(), cy: f64(), cz: f64(), supportVolume: f64(), supportMass: f64(),
  });
}
const renderColours = [];
for (let i = 0; i < renderFilCount; i++) renderColours.push(str());
const renderArea = [];
for (let i = 0; i < renderAreaCount; i++) renderArea.push([f64(), f64()]);
const movesOff = off;
const moves = [];
for (let i = 0; i < moveCount; i++) {
  const base = movesOff + i * 100;
  const f = new Float32Array(20);
  for (let k = 0; k < 20; k++) f[k] = dv.getFloat32(base + k * 4, true);
  moves.push({
    x: f[0], y: f[1], z: f[2], de: f[3], feedrate: f[4], actual: f[5], width: f[6], height: f[7], mm3: f[8],
    travel: f[9], fan: f[10], temp: f[11], pa: f[12], accel: f[13], jerk: f[14], time: f[15], timeStealth: f[16],
    printZ: f[17], overhang: f[18], owr: f[19],
    gcodeId: dv.getUint32(base + 80, true), layerId: dv.getUint32(base + 84, true), objectId: dv.getInt32(base + 88, true),
    type: blob[base + 92], role: blob[base + 93], extruder: blob[base + 94], cpColor: blob[base + 95], internalOnly: (blob[base + 96] & 1) !== 0,
  });
}

const out = {
  moveCount, filamentsCount, roleCount, customCount, warningCount, objectCount, flags: flagsOut,
  timelapseWarning, nozzleHrc, bedType, checkErr,
  timeNormal, prepareTime, firstLayerTime, totalTravelDistance, totalTravelMoves: Number(totalTravelMoves),
  zOffset, firstLayerHeight, printableHeight, beltTilt, beltZOrigin,
  totalFilamentChanges: Number(totalFilamentChanges), totalExtruderChanges: Number(totalExtruderChanges),
  totalLoad, totalUnload, totalToolChange, seamGap, seamScarf, initialLayerTime,
  filaments, roles, customs, warnings, objects, renderColours, renderArea, renderBelt, renderHighPrec,
  renderBeltAngle, renderTiltAngle, renderTiltDecouple, renderBeltRot, remapX, remapY, remapZ, renderPrintableHeight,
  moves,
};
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
}
console.log(`moves=${moveCount} filaments=${filamentsCount} roles=${roleCount} custom=${customCount} warnings=${warningCount} objects=${objectCount}`);
console.log(`time=${timeNormal.toFixed(3)} prepare=${prepareTime.toFixed(3)} firstLayer=${firstLayerTime.toFixed(3)} initialLayerTime=${initialLayerTime.toFixed(3)} travelDist=${totalTravelDistance.toFixed(2)} travelMoves=${totalTravelMoves}`);
console.log(`bedType=${bedType} flags=${flagsOut} beltTilt=${beltTilt} zOffset=${zOffset} printableHeight=${printableHeight} checkErr=${checkErr}`);
console.log(`filamentChanges=${totalFilamentChanges} extruderChanges=${totalExtruderChanges} load=${totalLoad} unload=${totalUnload} tool=${totalToolChange}`);
for (const f of filaments) console.log(`filament: dia=${f.diameter} den=${f.density} cost=${f.cost} total=${f.totalVolume.toFixed(3)} model=${f.modelVolume.toFixed(3)} support=${f.supportVolume.toFixed(3)} wipe=${f.wipeVolume.toFixed(3)} flush=${f.flushVolume.toFixed(3)} type=${f.type} colour=${f.colour} map=${f.map} nozzleType=${f.nozzleType} extruderType=${f.extruderType}`);
for (const r of roles) console.log(`role ${r.role}: first=${r.first.toFixed(3)} second=${r.second.toFixed(4)}`);
for (const w of warnings) console.log(`warning level=${w.level} msg=${w.msg} code=${w.code} params=${w.params.join(",")}`);
for (const o of objects) console.log(`object name=${o.name} instance=${o.instance} volume=${o.volume.toFixed(3)} mass=${o.mass.toFixed(4)} support=${o.supportVolume.toFixed(3)}`);
for (const c of customs) console.log(`custom z=${c.z} kind=${c.kind} extruder=${c.extruder} color=${c.color}`);
console.log(`render colours=${renderColours.join(",")} area=${JSON.stringify(renderArea)} belt=${renderBelt} highPrec=${renderHighPrec} rot=${renderBeltRot} remap=${remapX}/${remapY}/${remapZ} tilt=${renderTiltAngle} decouple=${renderTiltDecouple} printableHeight=${renderPrintableHeight}`);
// layer summary
const layers = new Map();
for (const m of moves) {
  const l = layers.get(m.layerId) || { z: 0, time: 0, travelTime: 0, volume: 0, weight: 0, features: {} };
  l.time += m.time;
  if (m.type === 8) { l.travelTime += m.time; }
  if (m.type === 10 && !m.internalOnly) {
    if (m.role !== 18) l.z = m.z;
    const vol = m.de * Math.PI * Math.pow(0.5 * filaments[m.extruder]?.diameter ?? 1.75, 2);
    const w = 0.001 * vol * (filaments[m.extruder]?.density ?? 1.245);
    l.volume += vol; l.weight += w;
    const f = l.features[m.role] || { time: 0, volume: 0, weight: 0 };
    f.time += m.time; f.volume += vol; f.weight += w;
    l.features[m.role] = f;
  }
  layers.set(m.layerId, l);
}
const layerArr = [...layers.entries()].sort((a, b) => a[0] - b[0]);
console.log(`layers=${layerArr.length} first=${JSON.stringify(layerArr[0]?.[1])} lastZ=${layerArr[layerArr.length - 1]?.[1].z}`);
if (goldenPath) {
  const g = JSON.parse(readFileSync(goldenPath, "utf8"));
  const gs = g.summary;
  console.log(`golden: time=${gs.time} volume=${gs.volume} weight=${gs.weight} layers=${gs.layer_count} filaments=${JSON.stringify(gs.filaments.map(f => ({ length: f.length, volume: f.volume, weight: f.weight, cost: f.cost })))}`);
  console.log(`golden features=${JSON.stringify(Object.keys(gs.features))}`);
  console.log(`golden objects=${JSON.stringify(g.objects)}`);
  const totalVol = filaments.reduce((a, f) => a + f.totalVolume, 0);
  const totalW = filaments.reduce((a, f) => a + f.totalVolume * f.density * 0.001, 0);
  console.log(`ours: volume=${totalVol.toFixed(3)} weight=${totalW.toFixed(4)} layers=${layerArr.length}`);
  const gLayer0 = g.layers[0];
  console.log(`golden layer0=${JSON.stringify(gLayer0)}`);
  const ourLayer0 = layerArr[0]?.[1];
  console.log(`our layer0 z=${ourLayer0?.z} time=${ourLayer0?.time.toFixed(3)} travel=${ourLayer0?.travelTime.toFixed(3)} volume=${ourLayer0?.volume.toFixed(3)} weight=${ourLayer0?.weight.toFixed(4)}`);
}
