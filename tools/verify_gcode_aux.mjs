#!/usr/bin/env node
// Node verification of the Blood G-code auxiliary bridges used by the GUI shim:
//   orca_gcode_contains_reserved_tags (GCodeProcessor::contains_reserved_tags)
//   orca_gcode_thumbnail_list          (GCodeThumbnails::make_and_check_thumbnail_list)
// Usage: node tools/verify_gcode_aux.mjs <wasm>
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const wasmPath = resolve(process.argv[2]);
const bytes = readFileSync(wasmPath);
const module = new WebAssembly.Module(bytes);
const instance = new WebAssembly.Instance(module, {});
const e = instance.exports;
if (typeof e.__wasm_call_ctors === "function") e.__wasm_call_ctors();

const enc = new TextEncoder();
const dec = new TextDecoder();
function upload(u8) {
  const p = e.blood_alloc(Math.max(u8.length, 1), 16) >>> 0;
  if (!p) throw new Error("oom");
  new Uint8Array(e.memory.buffer).set(u8, p);
  return p;
}
function call(fn, args, outCap = 4096) {
  const ptrs = args.map((a) => upload(a));
  const outPtr = e.blood_alloc(outCap, 16) >>> 0;
  const res = e[fn](...ptrs.flatMap((p, i) => [p, args[i].length]), outPtr, outCap) >>> 0;
  if (res > outCap) throw new Error(fn + " needs " + res + " bytes");
  const blob = new Uint8Array(e.memory.buffer, outPtr, res).slice();
  for (let i = 0; i < ptrs.length; i++) e.blood_free(ptrs[i], Math.max(args[i].length, 1));
  e.blood_free(outPtr, outCap);
  return blob;
}

let checks = 0, failed = 0;
function eq(name, got, want) {
  checks++;
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { failed++; console.error("FAIL " + name + ": got " + g + " want " + w); }
}

// --- contains_reserved_tags -------------------------------------------------
function tags(gcode, maxCount, isBbl) {
  const g = enc.encode(gcode);
  const gp = upload(g);
  const outCap = 4096;
  const outPtr = e.blood_alloc(outCap, 16) >>> 0;
  const res = e.orca_gcode_contains_reserved_tags(gp, g.length, maxCount >>> 0, isBbl >>> 0, outPtr, outCap) >>> 0;
  if (res > outCap) throw new Error("tags needs " + res);
  const blob = new Uint8Array(e.memory.buffer, outPtr, res).slice();
  e.blood_free(gp, Math.max(g.length, 1));
  e.blood_free(outPtr, outCap);
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const n = dv.getUint32(0, true);
  let off = 4;
  const out = [];
  for (let i = 0; i < n; i++) {
    const len = dv.getUint32(off, true); off += 4;
    out.push(dec.decode(blob.subarray(off, off + len))); off += len;
  }
  return out;
}

const sample = "; FEATURE: Inner wall\n; WIPE_START\n; LAYER_HEIGHT: 0.2\n; TYPE:Outer wall\n";
eq("bbl tags", tags(sample, 5, 1), [" FEATURE: Inner wall", " WIPE_START", " LAYER_HEIGHT: 0.2"]);
eq("compatible tags do not match spaced comments", tags(sample, 5, 0), []);
const compat = ";TYPE:Outer wall\n;WIPE_START\n;HEIGHT:0.2\n; FEATURE: x\n";
eq("compatible tags", tags(compat, 5, 0), ["TYPE:Outer wall", "WIPE_START", "HEIGHT:0.2"]);
eq("bbl tags on compat sample", tags(compat, 5, 1), [" FEATURE: x"]);
eq("max_count 0 -> 1", tags(sample, 0, 1), [" FEATURE: Inner wall"]);
eq("max_count 2", tags(sample, 2, 1), [" FEATURE: Inner wall", " WIPE_START"]);
eq("indented tag", tags("   ; WIPE_START\n\t; WIPE_END\n", 5, 1), [" WIPE_START", " WIPE_END"]);
eq("short comments", tags(";\n; a\n; ab\n; WIPE_START\n", 5, 1), [" WIPE_START"]);
eq("crlf", tags("; WIPE_START\r\n; WIPE_END\r\n", 5, 1), [" WIPE_START", " WIPE_END"]);
eq("no tags", tags("G1 X1 Y1\n; hello\n", 5, 1), []);
eq("bbl placeholder", tags(";_GP_FIRST_LINE_M73_PLACEHOLDER\n", 5, 1), ["_GP_FIRST_LINE_M73_PLACEHOLDER"]);
eq("bbl placeholder spaced does not match", tags("; _GP_FIRST_LINE_M73_PLACEHOLDER\n", 5, 1), []);
eq("compatible TYPE:", tags(";TYPE:Top surface\n", 5, 0), ["TYPE:Top surface"]);
eq("bbl does not match TYPE:", tags(";TYPE:Top surface\n", 5, 1), []);

// --- thumbnail list ---------------------------------------------------------
const FMT = ["PNG", "JPG", "QOI", "BTT_TFT", "ColPic"];
function thumbs(s, defExt) {
  const blob = call("orca_gcode_thumbnail_list", [enc.encode(s), enc.encode(defExt)]);
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const bits = dv.getUint32(0, true);
  const n = dv.getUint32(4, true);
  let off = 8;
  const defs = [];
  for (let i = 0; i < n; i++) {
    const f = dv.getUint32(off, true); off += 4;
    const w = dv.getFloat64(off, true); off += 8;
    const h = dv.getFloat64(off, true); off += 8;
    defs.push([FMT[f], w, h]);
  }
  return { errors: { invalidVal: (bits & 1) !== 0, outOfRange: (bits & 2) !== 0, invalidExt: (bits & 4) !== 0 }, defs };
}
const E0 = { invalidVal: false, outOfRange: false, invalidExt: false };
eq("empty", thumbs("", "PNG"), { errors: E0, defs: [] });
eq("default ext", thumbs("48x48", "PNG"), { errors: E0, defs: [["PNG", 48, 48]] });
eq("explicit ext", thumbs("48x48/PNG, 300x300/JPG", "PNG"), { errors: E0, defs: [["PNG", 48, 48], ["JPG", 300, 300]] });
eq("all formats", thumbs("48x48/QOI, 100x100/BTT_TFT, 200x200/ColPic", "PNG"), { errors: E0, defs: [["QOI", 48, 48], ["BTT_TFT", 100, 100], ["ColPic", 200, 200]] });
eq("lowercase ext", thumbs("48x48/png", "PNG"), { errors: E0, defs: [["PNG", 48, 48]] });
eq("empty ext uses default", thumbs("48x48/", "JPG"), { errors: E0, defs: [["JPG", 48, 48]] });
eq("empty default -> PNG", thumbs("48x48/", ""), { errors: E0, defs: [["PNG", 48, 48]] });
eq("invalid ext", thumbs("48x48/GIF", "PNG"), { errors: { ...E0, invalidExt: true }, defs: [["PNG", 48, 48]] });
eq("JPEG invalid ext", thumbs("48x48/JPEG", "PNG"), { errors: { ...E0, invalidExt: true }, defs: [["PNG", 48, 48]] });
eq("ext with trailing slash", thumbs("48x48/PNG/extra", "PNG"), { errors: E0, defs: [["PNG", 48, 48]] });
eq("out of range zero", thumbs("0x48/PNG", "PNG"), { errors: { ...E0, outOfRange: true }, defs: [] });
eq("out of range 1000", thumbs("1000x48/PNG", "PNG"), { errors: { ...E0, outOfRange: true }, defs: [] });
eq("out of range height", thumbs("48x1000/PNG", "PNG"), { errors: { ...E0, outOfRange: true }, defs: [] });
eq("invalid val", thumbs("abc", "PNG"), { errors: { ...E0, invalidVal: true }, defs: [] });
eq("mixed", thumbs("48x48/PNG, bad", "PNG"), { errors: { ...E0, invalidVal: true }, defs: [["PNG", 48, 48]] });
eq("mixed ext+range", thumbs("48x48/BMP, 2000x10/PNG", "PNG"), { errors: { ...E0, invalidExt: true, outOfRange: true }, defs: [["PNG", 48, 48]] });

console.log(`ok: gcode aux bridge (${checks} checks, ${failed} failed)`);
process.exit(failed ? 1 : 0);
