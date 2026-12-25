#!/usr/bin/env node
// Split the ST Emscripten data preload (orcaslicer.data + the loadPackage metadata in
// orcaslicer.js) into a small boot chunk and lazy chunks that web/loader.js decompresses
// into MEMFS on demand (FS.open hook).
//
// The partition is derived from the BORC-50 boot FS traces: the boot chunk holds every
// file the configured boot opens/reads (fonts, wx-fonts, en i18n, printers, shaders, the
// boot web pages, the boot icons, the configured vendor's root json + cover/buildplate
// assets, small top-level files). Everything else is grouped into lazy chunks:
//   i18n/<lang>            one chunk per language
//   profiles/<vendor>/<t>  one chunk per vendor + type (machine/filament/process/assets)
//   profiles/_vendors      the other vendors' root <Vendor>.json files
//   images/<group>         boot-excluded images packed into <=2 MB groups (+ texture_displacement)
//   web/<sub>              boot-excluded web files per subfolder
//   handy_models/<file>    one chunk per sample model
//   calib/<sub>            one chunk per calibration subfolder
//   tooltip                one chunk
//
// Usage: node tools/split_data.mjs [--gui-dir=DIR] [--cache=DIR] [--out=FILE] [--quality=11]
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { brotliCompressSync, brotliDecompressSync, constants as zc } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

// Files the configured boot opens/reads (BORC-50 fs-trace-boot-conf.json) plus the small
// directories that are always needed (all fonts/wx-fonts/shaders/printers, the guide pages
// the Setup Wizard loads, the tiny top-level config dirs, the SSL cert, and the profiles
// root helpers).
const BOOT_PROFILES = [
  "/orca/resources/profiles/Creality.json",
  "/orca/resources/profiles/Custom.json",
  "/orca/resources/profiles/OrcaFilamentLibrary.json",
  "/orca/resources/profiles/Creality/Creality Ender-3 V3 SE_cover.png",
  "/orca/resources/profiles/Creality/creality_ender3v3se_buildplate_texture.svg",
  "/orca/resources/profiles/Creality/creality_ender3v3se_buildplate_model.stl",
  "/orca/resources/profiles/blacklist.json",
  "/orca/resources/profiles/hotend.stl",
  "/orca/resources/profiles/check_unused_setting_id.py",
];
const BOOT_WEB = [
  "/orca/resources/web/homepage/css/home.css",
  "/orca/resources/web/homepage/img/i4.png",
  "/orca/resources/web/homepage/img/i5.png",
  "/orca/resources/web/homepage/img/open_folder.svg",
  "/orca/resources/web/homepage/img/open_folder2.svg",
  "/orca/resources/web/homepage/img/remove.svg",
  "/orca/resources/web/homepage/img/remove2.svg",
  "/orca/resources/web/homepage/index.html",
  "/orca/resources/web/homepage/js/home.js",
  "/orca/resources/web/include/global.css",
  "/orca/resources/web/include/globalapi.js",
  "/orca/resources/web/include/i18n.js",
  "/orca/resources/web/include/jquery-3.6.0.min.js",
  "/orca/resources/web/include/json2.js",
  "/orca/resources/web/include/swiper/swiper-bundle.min.css",
  "/orca/resources/web/include/swiper/swiper-bundle.min.js",
  "/orca/resources/web/include/viewer/viewer-jquery.min.js",
  "/orca/resources/web/include/viewer/viewer.min.css",
  "/orca/resources/web/model/img/by-nc-nd.png",
  "/orca/resources/web/model/img/default.png",
  "/orca/resources/web/model/img/edit.svg",
  "/orca/resources/web/model/img/excel.png",
  "/orca/resources/web/model/img/file_g.svg",
  "/orca/resources/web/model/img/file_h.svg",
  "/orca/resources/web/model/img/info_g.svg",
  "/orca/resources/web/model/img/info_h.svg",
  "/orca/resources/web/model/img/null.png",
  "/orca/resources/web/model/img/null2.png",
  "/orca/resources/web/model/img/pdf.png",
  "/orca/resources/web/model/img/profile_g.svg",
  "/orca/resources/web/model/img/profile_h.svg",
  "/orca/resources/web/model/img/s.svg",
  "/orca/resources/web/model/index.html",
  "/orca/resources/web/model/model.css",
  "/orca/resources/web/model/model.js",
];
const BOOT_IMAGE_LIST = join(root, "tools", "lazy-boot-images.json");

export function parseDataMeta(jsPath) {
  const s = readFileSync(jsPath, "utf8");
  const i = s.indexOf("loadPackage({files:[");
  if (i < 0) throw new Error("loadPackage metadata not found in " + jsPath);
  const j = s.indexOf("],remote_package_size:", i);
  if (j < 0) throw new Error("loadPackage metadata end not found in " + jsPath);
  const arr = s.slice(i + "loadPackage({files:".length, j + 1);
  const files = [];
  // The generated metadata uses JS number literals, including exponent forms like 28396e3.
  const re = /\{filename:"((?:[^"\\]|\\.)*)",start:([0-9.e+]+),end:([0-9.e+]+)\}/g;
  let m;
  while ((m = re.exec(arr))) files.push({ filename: JSON.parse('"' + m[1] + '"'), start: Number(m[2]), end: Number(m[3]) });
  const sizeMatch = s.slice(j, j + 80).match(/remote_package_size:(\d+)/);
  return { files, remotePackageSize: sizeMatch ? +sizeMatch[1] : 0, metaStart: i, metaEnd: j };
}

function isBootFile(p, bootImages) {
  if (p.startsWith("/orca/resources/i18n/en/")) return true;
  if (p.startsWith("/orca/resources/printers/")) return true;
  if (p.startsWith("/orca/resources/shaders/")) return true;
  if (p.startsWith("/orca/resources/web/guide/")) return true;
  if (p.startsWith("/orca/resources/info/")) return true;
  if (p.startsWith("/orca/resources/data/")) return true;
  if (p.startsWith("/orca/resources/flush/")) return true;
  if (p.startsWith("/orca/resources/cert/")) return true;
  if (p.startsWith("/orca/resources/dailytip/")) return true;
  if (p.startsWith("/orca/resources/profiles_template/")) return true;
  if (p.startsWith("/Users/")) return true;
  if (BOOT_PROFILES.includes(p)) return true;
  if (BOOT_WEB.includes(p)) return true;
  if (bootImages.has(p)) return true;
  return false;
}

// Partition files into chunks. Returns [{name, files:[{filename,start,end}]}] with the boot
// chunk first. Files keep their original data-file order inside each chunk.
export function partition(files, opts = {}) {
  const bootImages = new Set(opts.bootImages || []);
  const boot = [];
  const groups = new Map();
  const add = (name, f) => {
    let g = groups.get(name);
    if (!g) { g = []; groups.set(name, g); }
    if (Array.isArray(f)) g.push(...f);
    else g.push(f);
  };
  const imageRest = [];
  const i18nRest = [];
  for (const f of files) {
    const p = f.filename;
    if (isBootFile(p, bootImages)) { boot.push(f); continue; }
    if (p.startsWith("/orca/resources/fonts/") || p.startsWith("/wx-fonts/")) {
      // One chunk per font file: the app reads the fonts in several startup waves
      // (app-fonts preRun, ImGui atlas, emboss default styles), so per-file chunks keep
      // the reloads after an idle unload small (only the file being read).
      if (/\.(ttf|otf)$/i.test(p)) add("fonts/" + p.slice(p.lastIndexOf("/") + 1), f);
      else boot.push(f);
    } else if (p.startsWith("/orca/resources/i18n/")) {
      i18nRest.push(f);
    } else if (p.startsWith("/orca/resources/profiles/")) {
      const rest = p.slice("/orca/resources/profiles/".length);
      const parts = rest.split("/");
      if (parts.length === 1) {
        if (parts[0].endsWith(".json")) add("profiles/_vendors", f);
        else add("profiles/_root", f);
      } else {
        const vendor = parts[0];
        const type = parts.length === 2 ? "assets" : parts[1];
        add("profiles/" + vendor + "/" + type, f);
      }
    } else if (p.startsWith("/orca/resources/images/")) {
      imageRest.push(f);
    } else if (p.startsWith("/orca/resources/web/")) {
      const rest = p.slice("/orca/resources/web/".length);
      const parts = rest.split("/");
      add("web/" + (parts.length > 1 ? parts[0] : "_root"), f);
    } else if (p.startsWith("/orca/resources/handy_models/")) {
      add("handy_models/" + p.slice("/orca/resources/handy_models/".length), f);
    } else if (p.startsWith("/orca/resources/calib/")) {
      const rest = p.slice("/orca/resources/calib/".length);
      const parts = rest.split("/");
      add("calib/" + (parts.length > 1 ? parts[0] : "_root"), f);
    } else if (p.startsWith("/orca/resources/tooltip/")) {
      add("tooltip", f);
    } else {
      add("misc", f);
    }
  }
  // Pack the remaining images into <=2 MB groups (sorted by name so related images stay
  // together; a single file larger than the limit gets its own chunk).
  imageRest.sort((a, b) => (a.filename < b.filename ? -1 : a.filename > b.filename ? 1 : 0));
  const LIMIT = opts.imageChunkLimit || 2 * 1024 * 1024;
  let cur = null, curBytes = 0, idx = 0;
  const flush = () => { if (cur) { add("images/" + idx, cur); idx++; cur = null; curBytes = 0; } };
  for (const f of imageRest) {
    const sz = f.end - f.start;
    if (f.filename.startsWith("/orca/resources/images/texture_displacement/")) {
      add("images/texture_displacement", f);
      continue;
    }
    if (cur && curBytes + sz > LIMIT) flush();
    if (!cur) cur = [];
    cur.push(f);
    curBytes += sz;
    if (curBytes >= LIMIT) flush();
  }
  flush();
  // i18n: the .mo files share their msgid tables across languages, so per-language brotli
  // streams lose ~4 MB; group the languages (sorted by name) into chunks of 4.
  i18nRest.sort((a, b) => (a.filename < b.filename ? -1 : a.filename > b.filename ? 1 : 0));
  const I18N_PER = opts.i18nPerChunk || 4;
  for (let i = 0; i < i18nRest.length; i += I18N_PER) {
    add("i18n/" + (i / I18N_PER), i18nRest.slice(i, i + I18N_PER));
  }
  // Merge tiny profile chunks (< 32 KB raw) into one chunk: fewer streams and the shared
  // fdm_*_common.json files compress together.
  const SMALL = opts.smallChunkLimit || 32 * 1024;
  const small = [];
  for (const name of [...groups.keys()]) {
    if (!name.startsWith("profiles/")) continue;
    const g = groups.get(name);
    let bytes = 0;
    for (const f of g) bytes += f.end - f.start;
    if (bytes < SMALL) {
      small.push(...g);
      groups.delete(name);
    }
  }
  if (small.length) {
    small.sort((a, b) => (a.filename < b.filename ? -1 : a.filename > b.filename ? 1 : 0));
    groups.set("profiles/_small", small);
  }
  const chunks = [{ name: "boot", files: boot }];
  const names = [...groups.keys()].sort();
  for (const name of names) chunks.push({ name, files: groups.get(name) });
  return chunks;
}

export function brotliQ11(buf, quality = 11) {
  return brotliCompressSync(buf, {
    params: {
      [zc.BROTLI_PARAM_QUALITY]: quality,
      [zc.BROTLI_PARAM_SIZE_HINT]: buf.length,
    },
  });
}

// Build chunk payloads: concatenate raw bytes, brotli-compress (cached by raw sha256 in
// cacheDir), return metadata with per-file offsets into the chunk.
export function buildChunks(dataPath, chunks, opts = {}) {
  const data = readFileSync(dataPath);
  const cacheDir = opts.cacheDir || join(root, "build", "brotli-cache");
  const quality = opts.quality ?? 11;
  mkdirSync(cacheDir, { recursive: true });
  const out = [];
  let id = 0;
  for (const ch of chunks) {
    let rawSize = 0;
    for (const f of ch.files) rawSize += f.end - f.start;
    const raw = Buffer.allocUnsafe(rawSize);
    const files = [];
    let off = 0;
    for (const f of ch.files) {
      const len = f.end - f.start;
      data.copy(raw, off, f.start, f.end);
      files.push([f.filename, off, len]);
      off += len;
    }
    const rawSha = sha256(raw);
    const cachePath = join(cacheDir, rawSha + ".br");
    let br, source;
    if (existsSync(cachePath)) {
      br = readFileSync(cachePath);
      try {
        if (sha256(brotliDecompressSync(br)) === rawSha) source = "cache";
        else br = null;
      } catch (e) { br = null; }
    }
    if (!br) {
      const t0 = Date.now();
      br = brotliQ11(raw, quality);
      if (sha256(brotliDecompressSync(br)) !== rawSha) throw new Error("brotli roundtrip mismatch for chunk " + ch.name);
      writeFileSync(cachePath, br);
      source = "zlib-q" + quality;
      if (opts.verbose) console.log(`  chunk ${ch.name}: ${rawSize} -> ${br.length} B in ${Date.now() - t0} ms`);
    }
    // Chunks whose compressed form is much smaller than the raw bytes are kept compressed
    // after an idle unload (fonts are always unloadable: they are read in startup waves and
    // only again for emboss). Incompressible chunks (images, models) free their compressed
    // bytes once loaded.
    const unloadable = ch.name.startsWith("fonts/") || br.length * 3 <= rawSize;
    out.push({
      id: id++,
      name: ch.name,
      rawSize,
      brSize: br.length,
      rawSha256: rawSha,
      brSha256: sha256(br),
      brPath: cachePath,
      source,
      files,
      unloadable,
      raw,
      br,
    });
  }
  return out;
}

export function loadBootImages() {
  if (!existsSync(BOOT_IMAGE_LIST)) return [];
  return JSON.parse(readFileSync(BOOT_IMAGE_LIST, "utf8"));
}

// CLI: report the partition + compressed sizes.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const flags = {};
  for (const a of argv) {
    if (a.startsWith("--gui-dir=")) flags.guiDir = a.slice(10);
    else if (a.startsWith("--cache=")) flags.cache = a.slice(8);
    else if (a.startsWith("--out=")) flags.out = a.slice(6);
    else if (a.startsWith("--quality=")) flags.quality = +a.slice(10);
    else if (a === "--verbose") flags.verbose = true;
  }
  const guiDir = resolve(flags.guiDir || join(os.homedir(), ".capy/work/orcaslicer-gui-nightly/w/bgui-st"));
  const meta = parseDataMeta(join(guiDir, "orcaslicer.js"));
  const bootImages = loadBootImages();
  const chunks = partition(meta.files, { bootImages });
  const t0 = Date.now();
  const built = buildChunks(join(guiDir, "orcaslicer.data"), chunks, {
    cacheDir: flags.cache ? resolve(flags.cache) : undefined,
    quality: flags.quality ?? 11,
    verbose: flags.verbose,
  });
  let rawTotal = 0, brTotal = 0;
  for (const c of built) { rawTotal += c.rawSize; brTotal += c.brSize; }
  console.log(`chunks ${built.length}: raw ${rawTotal} B -> br ${brTotal} B (${Date.now() - t0} ms)`);
  console.log(`  boot: ${built[0].files.length} files, raw ${built[0].rawSize} B -> br ${built[0].brSize} B (${built[0].source})`);
  const byGroup = {};
  for (const c of built.slice(1)) {
    const g = c.name.split("/")[0];
    byGroup[g] = byGroup[g] || { n: 0, raw: 0, br: 0 };
    byGroup[g].n++; byGroup[g].raw += c.rawSize; byGroup[g].br += c.brSize;
  }
  for (const [g, v] of Object.entries(byGroup).sort((a, b) => b[1].br - a[1].br)) {
    console.log(`  ${g.padEnd(14)} ${String(v.n).padStart(4)} chunks  raw ${String(v.raw).padStart(10)}  br ${String(v.br).padStart(9)}`);
  }
  const biggest = built.slice(1).sort((a, b) => b.rawSize - a.rawSize).slice(0, 12);
  console.log("  largest lazy chunks: " + biggest.map((c) => `${c.name} ${c.rawSize}/${c.brSize}`).join(", "));
  if (flags.out) {
    const slim = (c) => ({ id: c.id, name: c.name, rawSize: c.rawSize, brSize: c.brSize, unloadable: c.unloadable, rawSha256: c.rawSha256, brSha256: c.brSha256, brPath: c.brPath, files: c.files });
    writeFileSync(resolve(flags.out), JSON.stringify({ boot: slim(built[0]), chunks: built.slice(1).map(slim) }));
    console.log("wrote " + resolve(flags.out));
  }
}
