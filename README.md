# Borcaslicer

OrcaSlicer → Blood → WebAssembly. The deliverable is a single self-contained
`index.html` that hosts **OrcaSlicer's real desktop GUI** (nightly 2.6.0-dev, C++ wxWidgets +
OpenGL compiled with Emscripten) with the **libslic3r slicing backend ported to low-memory
Blood Wasm** and bridged over a C ABI (`orca_session_*`).

**Current deliverable (BORC-88/89 merge: BORC-87 build + tooltip/colour-scheme viewport fix
+ off-main-thread Blood RPC worker + yielding loader, 2026-12-26): single-threaded
`index.html` that works double-clicked from `file://`** — no launcher, no COOP/COEP headers,
no SharedArrayBuffer, no flags (stock Chromebook). This is the merged wave 2–7 build: all
RAM/gap-fix patches from BORC-53…79 integrated into one Blood wasm (v0.0.23, BORC-81), one
slim LTO GUI wasm and one lazy-data bundle, BORC-82 state persistence (printer/filament/
process, language, region, user presets, recent files and preferences survive reloads via
IndexedDB; see "State persistence across sessions" under Run), the BORC-84/85/86 audit fixes
(Cmd+S Save Project downloads, wizard Welcome/Back navigation + printer/nozzle selection,
offline messages for Online tab / Plugins / Check for Updates, ⌘ shortcut labels, Speed Dial
webview pre-touch, wizard logo and Device-tab console errors gone, Blood crosshatch/TPMS-D
infill fix), and the BORC-88/89 responsiveness fixes:

- **BORC-88 — black viewport after tooltip hover / colour-scheme switch / Preview re-click:**
  under `__EMSCRIPTEN__` the scene-cache capture texture is allocated `GL_RGB8`/`GL_RGB` when
  the default framebuffer has no alpha (WebGL2 RGB8 + MSAA), else `RGBA8` (GLTexture.cpp).
  Copying/blitting an RGB8 MSAA default framebuffer into an RGBA8 texture raised
  `INVALID_OPERATION`, so the cached scene texture stayed black and the next overlay-only
  frame drew black. Hovering toolbar buttons no longer blacks out the 3D viewport, and
  colour-scheme switches / Preview tab re-clicks render the recoloured model immediately.
- **BORC-89 — "Page unresponsive" on a low-end Chromebook:** the heavy Blood bridge calls
  (session create/upload/step/result/export, support preview, preset index, convex hull,
  G-code processing) now run in a Blob-URL Worker (`web/blood-rpc-worker.js`) through async
  RPCs; the GUI wasm's bridge imports are `WebAssembly.Suspending` functions so the wasm
  stack suspends while the worker computes and the page's main thread stays free (no
  "Page unresponsive" dialog during slicing/export). The worker compiles the Blood module
  off the main thread and hands the compiled `WebAssembly.Module` back for the synchronous
  probe/selftest instance. The loader decompresses boot/lazy chunks in yielding slices
  (`scheduler.yield`/MessageChannel), C++ adds `ORCA_YIELD()` points, the redundant
  `invalid_all_plate_thumbnails()` on Preview switch is gone, and the wx event loop waits
  1000 ms after 1.5 s idle instead of spinning at 60 fps (idle CPU ~3.3% → near zero at 1x).
  At 20x CPU throttle the longest main-thread task dropped from 12.3 s (boot) / 12.3 s
  (open 3MF) / 40.2 s (slice medium) to 2.4 s / 3.1 s / 2.6 s; at 10x every flow is ≤ 1.8 s.
  The worker costs ~48 MiB of idle renderer RSS (16 MB Blood wasm memory + isolate); the
  RAM goal continues in BORC-90.

Page renderer RSS (largest renderer, idleGc) at boot is **539.8 MiB mean** on the BORC-87
build (was 1.23–1.40 GB at BORC-62) and **~592 MiB** on the BORC-88/89 build with the RPC
worker (measured under host load; see Memory below). Blood 0.0.23 fixes the #4872 triangular
pair-loop miscompile in `thick_polyline_to_extrusion_paths` (variable-width/gap-fill/bridge
infill output changes; cube20 bridge infill now matches the golden coordinates 115/116, was
0/116; all parity metrics stay in tolerance).

- **Blood wasm** (`build/orca_slicer.wasm` = `build/orca_slicer_gui.wasm`, 3,257,039 B,
  `aadfcc36…`, built with Blood 0.0.23): vendor/preset index (`orca_preset_index_build`,
  BORC-55), G-code preview (`ORCA_EVT_PREVIEW_STATS`/`MOVES`, BORC-56), ironing + fuzzy skin
  (classic + Arachne, BORC-58), plate_origin / variable layer height / seam painting
  (BORC-59), the `CLIPPER_SAFETY_OFFSET` fix, the G-code processor cluster
  (`orca_gcode_process`, `orca_gcode_contains_reserved_tags`, `orca_gcode_thumbnail_list`,
  BORC-70), calibration / wipe-tower helpers (`orca_calib_call`, `orca_wipe_tower_call`,
  BORC-71), the convex hull (`orca_convex_hull`, BORC-72) and the BORC-86 infill fix
  (`fill_cross_hatch` / `fill_tpms_d` no longer emit the raw unclipped pattern alongside the
  clipped lines; `tpmsd_make_waves` extends to `wave.len()`). 33 ABI functions / 23 structs /
  94 constants.
- **GUI wasm** (`W/bgui-final/orcaslicer.wasm`, 36,220,370 B, `61669400…`): built with
  `ORCA_ST=ON`, `ORCA_SLIM=ON`, `ORCA_SLIM_LTO=full` + `-Wl,--lto-O1` (BORC-63 EH fix),
  `ORCA_BLOOD_ONLY=ON`, `ORCA_MALLOC=dlmalloc`, `ORCA_INITIAL_MEMORY=64MB`,
  `ORCA_STACK_SIZE=8MB`, `ORCA_MEMORY_GROWTH_GEOMETRIC_STEP=0`, `ORCA_MAXIMUM_MEMORY=4GB`,
  `-Oz` prebuilt deps (BORC-64), the BORC-66/70/71/72/77 code cuts (GCodeProcessor, Fill,
  Arachne, calibration, qhull, CLI/MCP lazy init), BORC-74/80 boot heap cuts (dlmalloc,
  ImGui atlas alpha8 + chunked RGBA32 upload, TTF free), BORC-76 lazy presets, BORC-75 wx
  canvas patch, BORC-65/76/78 loader/embed (brotli buffers, IndexedDB spill, JSPI async
  `FS.open`), BORC-70/71/72/76/77 orca patches, BORC-84/85/86 GUI patches (Plater save to
  Downloads, wizard Welcome/Back + nozzle selection, Online/Plugins/Updates messages, ⌘
  shortcut prefixes, WebViewHostDialog lazy pre-touch, webview logo preload, Device-tab
  probe gating), BORC-88 (GLTexture.cpp: RGB8 capture texture when the default framebuffer
  has no alpha, RGBA8 otherwise) and BORC-89 (Plater.cpp: no `invalid_all_plate_thumbnails()`
  on Preview switch; `ORCA_YIELD()` points in bbs_3mf.cpp, Preset.cpp, PresetBundle.cpp,
  Plater.cpp, SplashScreen.cpp, orca_yield.hpp; imstb_truetype.h; browser-port CMakeLists).
- **Lazy data is the ST default** (BORC-53 + BORC-78): `orcaslicer.data` is split into a
  2,095,123 B boot chunk (436,044 B br) and 211 brotli-compressed lazy chunks
  (154,544,172 B raw → 62,924,499 B br) materialized into MEMFS on demand via an `FS.open`
  hook; the compressed chunks are spilled to IndexedDB on first boot and read back on demand
  (V8 backing after GC 6.7 MB, was 90.5 MB).
- **GUI features:** Setup Wizard profile index via Blood (wizard-open heap 168.0 MiB, was
  531.0 MiB; Help → Setup Wizard opens the Welcome page, Back from filament → Printer → Back
  → Welcome; selecting an extra printer activates it with its default nozzle), preview legend
  from Blood stats, ironing/fuzzy/VLH/seam-paint gizmos, plate-local multi-plate G-code,
  language switch (Deutsch ↔ English) without crash, SVG `<polygon>` import, 4 bundled font
  families (HarmonyOS Sans SC, NanumGothic, Noto Sans, Sarabun; default emboss font resolves
  to Noto Sans), G-code viewer / G-code import via the Blood G-code processor, 9 calibration
  flows, wipe tower, state persistence across reloads (BORC-82: `OrcaSlicer.conf`, `user/`
  presets, `Uploads/` recent files in IndexedDB `borca-state-v1`, restored into MEMFS at
  boot; `?reset=1` resets), Cmd+S Save Project downloads the 3MF, full ImGui overlays
  pixel-identical to canonical (boot.png and the slice-export screenshot are byte-identical to
  BORC-81).

| Artifact | Size | sha256 |
|---|---:|---|
| `index.html` — single self-contained **ST (file://)** bundle (BORC-88/89 merge) | 104,516,163 B (99.7 MB) | `7781f17d444f8ae2deca13d1e203a0d8393c6093263397f71b59b66d667e0ff8` |
| `build/orca_slicer.wasm` = `build/orca_slicer_gui.wasm` | 3,257,039 B | `aadfcc36e8e8ed1829a73ac5f3611227c087d51eb28e5995e26d423329725fee` |
| ST GUI package `2.6.0-dev-1-st` (`orcaslicer.js` / `.wasm` / `.data`) | 7,023,196 / 36,220,370 / 156,639,295 B | `e3fe3efa…` / `61669400…` / `5871e057…` (raw files; the manifest records the patched JS `f3d38cb6…`) |

`index-mt.html` (the previous multi-threaded bundle, 127,504,196 B `b5d21db9…`, launcher-only,
needs COOP/COEP) is **not in this repo** — it exceeds GitHub's 100 MB file limit and was never
committed; `build/bundle-manifest-mt.json` is kept for reference. The ST `index.html` is the
deliverable.

The Blood wasm has **0 host imports**, 16 MB initial / 256 MB max memory, 38 exports (33
`orca_*` functions + `memory`, `__wasm_call_ctors`, `blood_alloc`, `blood_free`,
`__blood_last_trap_ptr`), 23 structs / 94 constants in `include/orca_slicer_abi.h`.
`build/bundle-manifest.json` describes `index.html` (`mode: "st"`, GUI `2.6.0-dev-1-st`,
`jsRawBytes` 568,183 = patched JS → `jsBrBytes` 105,785, `wasmRawBytes` 36,220,370 →
`wasmBrBytes` 10,109,402, `dataRawBytes` 2,095,123 boot chunk → `dataBrBytes` 436,044,
`dataTotalRawBytes` 156,639,295 → `dataTotalBrBytes` 63,360,543, `lazy.chunks` 211, 49
patches: `scriptName, wasmBinary, getWasmBinary, noServiceWorker, wxwvResolveFileOrigin,
webviewMemfs, webviewLoad, webviewSetHtml, freeWasmBinary, freeWasmBinaryInstantiateWasm,
lazyLoadPackage, lazyInstall, lazyAsyncOpenat, lazyAsyncOpenatImport, lazyAsyncCtorsExport,
lazyAsyncCtorsReturn, lazyAsyncInitRuntimeAwait`, the BORC-89 `bloodRpc*` wrappers
(`bloodRpcHelper`, `bloodRpc:session_create` … `bloodRpc:wipe_tower_call`, `bloodRpc`),
`bloodPrecompiledModule`, `bloodSelftestPromising`, and `idleWaitFrame`/`idleWaitInput`/
`idleWaitTimers`/`idleWait`).

## Run

**Double-click `index.html`** (or drag it into a browser tab). It opens from `file://` with
`crossOriginIsolated === false` and `typeof SharedArrayBuffer === "undefined"`: the GUI is a
single-threaded Emscripten build (no `-pthread`, serial oneTBB shim) and JSPI on the page
thread awaits the browser (file picker, downloads, frame loop). No network access, no
external files; the GUI's own webview pages (homepage, Setup Wizard/guide, dialogs) are
loaded from MEMFS as same-origin `srcdoc` frames on `file://` (a postMessage/MessageChannel
bridge takes over if a frame is cross-origin).

`serve.mjs` / `open.sh` are the COOP/COEP launcher for the old multi-threaded bundle
(`index-mt.html`, not in this repo; it needs `Cross-Origin-Opener-Policy: same-origin` +
`Cross-Origin-Embedder-Policy: require-corp` + `Cross-Origin-Resource-Policy: same-origin`
so `SharedArrayBuffer` works) and can also serve `index.html` over http if wanted — the ST
`index.html` does not need them.

**First run:** MEMFS is per-tab, so a fresh profile (no saved state in IndexedDB) has no
`OrcaSlicer.conf`. The ST build's `start-up.js` preRun seeds the default one when it is
missing —
`{"app":{"log_severity_level":"info"},"models":[{"vendor":"Creality","model":"Creality Ender-3 V3 SE","nozzle_diameter":"0.4"}]}`
— so the main window opens directly on the homepage with the Creality Ender-3 V3 SE
selected (heap 87.6 MiB, no blocking Setup Wizard modal). The Setup Wizard is still
available from the UI: Help → Setup Wizard (opens the Welcome page), or Prepare tab → printer
settings gear (Printer Selection page, all 72 vendors / 476 printers from the bundled presets,
select a printer → Confirm) or the filament settings gear (filament selection). `index.html?log=trace` merges the log level into the
conf. The mt build (`index-mt.html`, not in this repo) keeps its own first-run behaviour.

**State persistence across sessions (BORC-82):** the loader mirrors the user state to
IndexedDB (DB `borca-state-v1`, store `state`, key `orca-state`, schema `v:1`) and restores it
into MEMFS at boot before the GUI reads it and before `start-up.js` seeds the default conf.
Persisted: `/home/web_user/.OrcaSlicer/OrcaSlicer.conf` (selected printer/filament/process,
language, region, recent files, preferences) and everything under
`/home/web_user/.OrcaSlicer/user/` (saved user presets, `hints.cereal`) plus
`/home/web_user/Uploads/` (recent project/model files, so recent files reopen and the homepage
thumbnail loads; capped at 4 MB per file and 8 MB total; `.lock`/`.tmp` skipped; 16 MB total
cap). The vendor preset cache (`system/`), `printers/`, `cache/` and `log/` are rebuilt from
the bundle at boot and are not persisted. Writes are hooked (`FS.writeFile`/`close`/`rename`/
`unlink`/`rmdir`/`truncate`) and snapshotted 120 ms after the last change (2 s max wait), plus
flushed on tab hide / `pagehide` / `beforeunload`. A fresh profile (or a browser that blocks
IndexedDB) behaves exactly like before: first-run default conf, nothing restored.
`window.__BORCA_PERSIST__` exposes `stats`, `snapshot()`, `flush()`, `clear()`,
`restoreInto(FS)`, `installHooks(FS)`, `isPersistedPath(p)`, `roots`. Reset to first-run
defaults with `index.html?reset=1` (deletes the saved state before boot; the fresh default is
then persisted again) or `await window.__BORCA_PERSIST__.clear()` followed by a reload.
`guiState.persist` / `timings.persistReady` report the boot restore. The Online Preferences tab
shows a placeholder message under `__WXWASM__` (online features unavailable in the browser
build), so the region is set via Help → Setup Wizard (region page).

How files move in and out on `file://`:

- **Open / Import** (`File > Open Project`, `File > Import`, `Cmd/Ctrl+O` / `I`) open the
  browser's file picker (`wxpage_fd_pick`); picked files are copied into MEMFS `Uploads/`.
- **Drag-drop** a model onto the Prepare view: the page drop handler writes it to MEMFS
  `Uploads/` and calls `wxWasmInDropFiles` (the plater's `wxFileDropTarget` opens it).
- **Export G-code / Save Project** (`Export G-code file`, `Cmd/Ctrl+Shift+S`; `Cmd/Ctrl+S`
  Save Project on an already-saved project too) write into MEMFS `Downloads/` and the browser
  downloads the file (the wx save dialog is the browser's download folder).
- **CLI** (`?arg=--slice&arg=0&arg=...`) runs the same GUI binary headless in the page.

## Build

The build has four stages. All commands are local; no git repo, no commits, no PRs.

### 1. Blood wasm backend

```sh
cd /Users/Timothy/Borcasclier
sh tools/build_blood_abi.sh
```

This runs `blood check`/`blood test` on `src/bridge` + `src/wasm`, builds
`build/orca_slicer.wasm` (`blood build orca.wasm.main --target wasm32-unknown-unknown --emit
cdylib`, with `tools/wasm_ld_borc15.sh` enforcing 16 MB initial / 256 MB max), regenerates
`include/orca_slicer_abi.h` (94 constants, 23 structs, 33 functions), runs the C/C++ header
layout checks, the Node ABI harness, the JS glue harness and `tools/verify_wasm.mjs`.
The merged wasm is 3,257,039 B (`aadfcc36…`), built with Blood 0.0.23
(`tools/env.sh` defaults to `~/.blood/toolchains/v0.0.23/blood`; `src/gcode/package.blood`
carries the `orca_geom` dep that 0.0.23's scoped dot-call rule requires, BORC-81). Other Blood suites:
`blood test src/config/preset_index_tests.blood` (4/4), `node handoffs/BORC-59/test_features.mjs
build/orca_slicer.wasm` (12/12), `PARITY_CONFIGS=… PARITY_GOLDEN=… blood test src/borc58`
(12/12 ironing/fuzzy golden runs, 10/10 non-BBL in tolerance), `blood test src/slice src/gcode
src/pipeline src/bridge src/wasm src/config src/geom src/arachne` (332 passed, 17 env-blocked
— the vendor-index tests need the oracle config tree), `tools/parity_sweep.sh --include-slow
--big-sphere-timeout 600 --timeout 600` (46/46 measured, 0 failed; 28/30 non-BBL in tolerance,
2 tracked outliers; 16 BBL documented; 0.0.23 default sweep: 45 measured + 1 skipped,
27/29 non-BBL in tolerance, 0 failed).
Copy the wasm to the GUI build input:

```sh
cp build/orca_slicer.wasm build/orca_slicer_gui.wasm
```

### 2. Nightly GUI (Emscripten) — ST (default) and mt

```sh
W=/Users/Timothy/.capy/work/orcaslicer-gui-nightly/w
export EMSDK=$HOME/emsdk EM_CONFIG=$HOME/emsdk/.emscripten EMSDK_NODE=$EMSDK/node/24.19.0_64bit/bin/node
export PATH="/Users/Timothy/.capy/work/orcaslicer-gui-nightly/tools/cmake-3.31.6-macos-universal/CMake.app/Contents/bin:$EMSDK/upstream/emscripten:$EMSDK/node/24.19.0_64bit/bin:$PATH"

# wx ST prefix (rebuild after wx source edits; ~80 s)
cd $W && JOBS=12 sh browser-port/browser-build/build-wxwidgets-st.sh

# ST (file://) slim build (BORC-80 flags: -Oz deps, LTO O1, Blood-only, dlmalloc + 64MB
# initial + 8MB stack + linear growth, merged Blood wasm). Build into a scratch dir (e.g.
# $W/bgui-merge2) and copy orcaslicer.{js,wasm,data} into W/bgui-final, which keeps only
# those 3 artifacts (the BORC-87 merge did exactly that).
emcmake cmake -S $W/browser-port/browser-build -B $W/bgui-merge2 -G Ninja \
  -C $W/ow/prefix-st/share/orcawasm/initial-cache.cmake \
  -DORCA_ST=ON -DORCA_SLIM=ON -DORCA_SLIM_LTO=full -DORCA_SLIM_LTO_OPT=-Wl,--lto-O1 \
  -DORCA_BLOOD_ONLY=ON -DORCA_MALLOC=dlmalloc -DORCA_INITIAL_MEMORY=64MB \
  -DORCA_STACK_SIZE=8MB -DORCA_MEMORY_GROWTH_GEOMETRIC_STEP=0 -DORCA_MAXIMUM_MEMORY=4GB \
  -DORCA_BLOOD_WASM=/Users/Timothy/Borcasclier/build/orca_slicer_gui.wasm \
  -DCMAKE_PREFIX_PATH="$W/ow/prefix-st-oz;$W/ow/prefix-st" \
  -DCMAKE_FIND_ROOT_PATH="$W/ow/prefix-st-oz;$W/ow/prefix-st;$W/prefix6-st-oz;$W/occt/prefix-st-oz-7.6.0" \
  -DOPENSSL_ROOT_DIR=$W/ow/prefix-st-oz -DWX_PREFIX=$W/prefix6-st-oz \
  -DOCCT_PREFIX=$W/occt/prefix-st-oz-7.6.0
cd $W/bgui-merge2 && ninja -k 0 -j12 orca_app
cp $W/bgui-merge2/orcaslicer.{js,wasm,data} $W/bgui-final/

# mt (launcher-only) build -> W/bgui (not kept in this tree; index-mt.html is the previous
# bundle, not committed — over GitHub's 100 MB limit)
# mt bundle)
cd ~/.capy/work/orcaslicer-gui-nightly && bash build-native.sh slicer
```

The build tree is the real OrcaSlicer nightly `c7358b6` (2.6.0-dev) with the Blood shim
(`w/orca/src/libslic3r/PrintBlood.cpp` + `Print.hpp` guards at `Print::process`,
`Print::export_gcode`, `PrintObject::generate_support_preview`) and the browser port
(`w/browser-port`). The shim is patched for the final ABI: `ORCA_BLOOD_BAKE_VOLUME_TRANSFORM 0`
(session applies instance/volume transforms), unconditional support-preview bake, BORC-30
support-preview entity parsing (`parse_support_entities`, `SectionCursor::u8`,
`fills_bytes` validation), and the synced `include/orca_slicer_abi.h`. The patch is kept in
`w/browser-port/patches/blood-shim-nightly.patch` (8 files).

ST build specifics: `ORCA_ST=ON` in `W/browser-port/browser-build/CMakeLists.txt` (no
`-pthread`, no `PROXY_TO_PTHREAD`/`OFFSCREENCANVAS_SUPPORT`/`PTHREAD_POOL_SIZE`, serial TBB
shim `W/eng-orca/engine/shims/tbb-serial`, `W/prefix6-st-oz` wx 3.1.5 ST, `W/ow/prefix-st-oz`,
`W/occt/prefix-st-oz-7.6.0`, stand-in `stand-ins/emscripten_st_thread_stub.c`). 55 `W/orca/src`
files are patched for single-threaded execution (slicing/UI threads run inline, network/cloud
threads skipped or inline) in `W/browser-port/patches/orcaslicer-st.patch`; the serial TBB
shim is in `W/browser-port/patches/tbb-serial-st.patch`. The merged tree also carries the
BORC-70/71/72/74/76/77 orca patches in `W/orca/src` (GCodeProcessorBlood stand-in, calibration
/ wipe-tower Blood shims, convex hull, lazy presets, code diet), the BORC-84/85/86 audit-fix
patches in `W/orca/src` + `W/orca/resources` (Plater.cpp Cmd+S download, WebGuideDialog.cpp
Welcome/Back + nozzle selection, InstallOps.cpp default variant, guide/1 pages,
Preferences.cpp Online placeholder, GUI_App.cpp Plugins dialog, GUI.cpp ⌘/⌥ prefixes,
WebViewHostDialog.cpp lazy pre-touch) and `W/browser-port/shared` (page-bridge-web.js
`web/image` preload, net-worker.js probe gating, CMakeLists.txt update-check message), the
BORC-70/71/74/76/77 `orca_gui_patch` copies in `W/browser-port/browser-build/CMakeLists.txt`, the BORC-75 wx.js
canvas patch in `W/owx/build/wasm/wx.js`, the BORC-65/76/78 loader/embed patches in
`web/loader.js` + `tools/embed.mjs` + `web/worker.js`, and the BORC-65/76 app-fonts/loader
pre-js in `W/browser-port/shared/js/`. `w/bgui-final/orca_blood_wasm_b64.js` is regenerated
from `/Users/Timothy/Borcasclier/build/orca_slicer_gui.wasm`.

### 3. Package (optional)

`tools/embed.mjs` reads the raw `W/bgui-final` files (`orcaslicer.js`, `orcaslicer.wasm`,
`orcaslicer.data`) directly — no separate packaging step is needed for the ST bundle (the
`package.mjs` helper used in earlier waves is not kept in this tree; `W/bgui-st` and
`W/pkg-st` are not kept either).

### 4. Single-file bundle

```sh
cd /Users/Timothy/Borcasclier
# ST (file://) -> index.html + build/bundle-manifest.json (the deliverable; pass --gui-dir
# explicitly: W/bgui-st does not exist in this tree, so without it embed.mjs falls back to mt)
node tools/embed.mjs --st --lazy \
  --gui-dir=$HOME/.capy/work/orcaslicer-gui-nightly/w/bgui-final \
  --out=index.html --manifest=build/bundle-manifest.json
node tools/embed.mjs --mt     # mt (launcher-only) -> index-mt.html + build/bundle-manifest-mt.json (not committed)
```

`embed.mjs` defaults to the ST build whenever `W/bgui-st/orcaslicer.wasm` exists (falls back
to mt otherwise); `--st` forces ST, `--mt` forces mt, `--gui-dir=DIR` (or `ORCA_GUI_DIR`)
points it at the ST build dir (`W/bgui-final` here). It brotli-compresses (q11) and
base64-embeds `orcaslicer.js` (patched: Blob-URL workers, `Module.wasmBinary`, single-file
wxWebView MEMFS fallback, and in ST the file://-safe webview origin patches), `orcaslicer.wasm`
and `orcaslicer.data`, embeds the Blood wasm (overriding the `globalThis.__ORCA_BLOOD_WASM_B64`
literal baked into the GUI JS), and writes the HTML + manifest. **ST defaults to lazy data**
(`--lazy`; `--no-lazy` embeds the full data preload): `orcaslicer.data` is split into a boot
chunk + 211 brotli chunks embedded as `#orca-chunk-<id>` script tags, and the JS
`loadPackage` metadata is patched to the boot chunk only. `--no-gui` builds the Wave 1
spine-only probe page.

## Verification

**From `file://` (the deliverable, no flags):**

```sh
# 6-phase suite: boot/isolation, Blood selftest, GUI 3MF+STL load/slice, CLI 3MF+STL slice/export
node tools/test_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/merge/fileurl --secs 120

# 39-scenario full GUI suite: settings tabs, classic+Arachne, snug+tree supports, support preview,
# GUI export, drag-drop, project save/new/open, multi-instance clone + undo/redo, import,
# fresh-boot, wizard, STEP/SVG/polygon import, SVG emboss, text emboss + font dropdown,
# brim ears, spiral vase, preset edit, project settings, 9 calibration flows, view controls,
# multi-plate, language switch, persistence across reloads, ironing, fuzzy skin, variable layer
# height, seam painting
node tools/test_gui_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/merge/gui-all
# (BORC-88/89 merged build: 39/39 pass in one full run, 849 s, no reruns; BORC-87 needed 4 reruns
#  after updating fresh-boot heap 91095040 B, gui-snug 463,512 B and gui-step-import 230.939 /
#  106,765 B for the BORC-86 crosshatch infill fix, plus the pre-existing emboss Undo/Redo flake)
```

`test_file_url.mjs` and `test_gui_file_url.mjs` are headless-Chrome CDP harnesses; the GUI
suite drives the real wxWidgets UI with clicks/keys, intercepts the browser file chooser
(`Page.setInterceptFileChooserDialog` + `DOM.setFileInputFiles`) and captures downloads
(`Page.setDownloadBehavior`) plus MEMFS reads. Both write `result.json`, screenshots and
G-code to the output dir.

**mt bundle via launcher (historical, BORC-42):** `node serve.mjs --port=8791 --no-open` then
`~/.capy/work/orcaslicer-gui-nightly/tools/test-blood-borc23.mjs http://127.0.0.1:8791/ load|cli|gui ...`.

**Backend harnesses:**

```sh
node tools/verify_wasm.mjs build/orca_slicer.wasm
node tools/test_blood_abi.mjs build/orca_slicer.wasm
node tools/test_blood_glue.mjs build/orca_slicer.wasm
node tools/test_gui.mjs http://127.0.0.1:8791/ 90 shot.png     # mt GUI boot timings + screenshot
tools/parity_sweep.sh --include-slow --big-sphere-timeout 600 --out ~/.capy/work/merge/parity
node ~/.capy/artifacts/captain-borcaslicer/handoffs/BORC-69/measure-flags.mjs --file /Users/Timothy/Borcasclier/index.html --out mem-boot.json
```

## Parity summary

Full per-area status, oracle numbers, tolerances and tracked simplifications: **`PARITY.md`**.
Oracle = macOS OrcaSlicer nightly CLI (`~/.capy/work/orcaslicer-oracle`, 46 golden runs).

- **ST `index.html` from `file://` (BORC-88/89 merged build, 2026-12-26):** `index.html`
  104,516,163 B sha256 `7781f17d…`; Blood wasm 3,257,039 B `aadfcc36…` (unchanged); GUI wasm
  36,220,370 B `61669400…`. `test_file_url.mjs` **6/6 PASS** (38.5 s; selftest `rc=1 abi=1
  wasm_bytes=3257039`, boot heap 91,815,936 B = 87.56 MiB, title `Untitled - OrcaSlicer`).
  `test_gui_file_url.mjs` **39/39 scenarios PASS in one full run** (849 s, no reruns, 0
  errors; every slice/export is Blood, no C++ fallback, no page errors). `gui-persistence`
  (23 checks, 5 loads in one profile): load 1 fresh profile → default conf (en_GB, Creality
  Ender-3 V3 SE 0.4, nothing restored) → region wizard (Welcome → Get Started → Europe,
  `firstguide.finish=true`) → open `cube20__standard.3mf` (recent file + `Uploads/` copy);
  load 2 restored (2 files, 54,200 B: conf + Uploads; region, recent file and homepage
  thumbnail present) → printer wizard (Generic Belt Printer → `MyBeltPrinter 0.4 nozzle`) →
  filament Generic PETG → layer height 0.3 → Save Process as `BORC82 Test Preset` → language
  Deutsch; load 3 restored (5 files, 55,644 B: conf, user preset `.json` + `.info`,
  `hints.cereal`, `Uploads/cube20__standard.3mf` 46,300 B; German UI, Generic Belt Printer /
  Generic PETG / BORC82 Test Preset, recent file on the German homepage); load 4 stable (same
  5 files); `clear()` → load 5 first-run default conf, empty `user/` and `Uploads/`.
  Restored-boot heap: 91,815,936 B (load 2), 97,124,352 B (loads 3–4), 91,095,040 B after
  clear. `?reset=1` verified by probe: state `reset`, default conf, empty `user/`, next
  reload restores the re-persisted default. G-code unchanged from BORC-87: `gui-slice-export`
  246,317 B `37f7be4c…`, `gui-arachne` 245,848 B `625af433…`, `gui-snug` 463,512 B,
  `gui-tree` 1,296,658 B, `gui-brim-ears` 259,563 B, `gui-spiral-vase` 91,104 B,
  `gui-preset-edit` 181,956 B, `gui-language-switch` 246,317 B `37f7be4c…`, `gui-ironing`
  266,471 B, `gui-fuzzy` 612,269 B, `gui-variable-layer-height` 253,926 B, `gui-seam-paint`
  248,654 B, 9 calibration flows, `gui-view`, `gui-multi-plate`. BORC-88/89 checks: hover
  tooltip no longer blacks out the viewport (tooltip visible, plate/grid/view cube/toolbar
  intact); colour-scheme switches (Speed, Line Width, Line Type restore) render the
  recoloured model immediately (BORC-114 B1 fixed); long-task profile at 1x/4x/10x/20x CPU
  throttle (headless Chrome, `longtask.mjs`): 1x max long task 174 ms boot / 392 open3mf /
  603 slice-cube20 / 590 preview / 580 export / 393 wizard (one 4.4 s `render_thumbnail`
  glReadPixels stall on slice-medium — SwiftShader readback, also on the old build); 4x ≤
  2.3 s; 10x ≤ 1.8 s; 20x boot 2.4 s / open3mf 3.1 s / slice-cube20 3.4 s / slice-medium
  2.6 s / preview 3.4 s / export 3.6 s (old build: 12.3 s / 12.3 s / 4.7 s / 40.2 s / 1.5 s
  / 0.5 s). See `reports/borc88.md`, `reports/BORC-89.md`, `reports/BORC-87.md`,
  `reports/BORC-82.md`, `reports/BORC-84.md`, `reports/BORC-85.md`, `reports/BORC-86.md`.
- **ST G-code (merged build):** cube20 standard 246,317 B sha256 `37f7be4c…` (GUI export and
  CLI; unchanged), cube20 Arachne 245,848 B sha256 `625af433…` (GUI export and CLI,
  unchanged), big_sphere_1m CLI (Creality profile defaults, crosshatch) **5,279,088 B sha256
  `d99d0a78…`** (was 8,451,339 B `894de272…` before the BORC-86 crosshatch fix; sparse infill
  now X 20.6..79, Y 21..79 inside the sphere/bed; 230.25 MiB heap, 149.56 MiB Blood, 18.56 s
  wall), big_sphere_1m CLI grid+comments 5,678,214 B `e81181bd…` (grid infill, unchanged),
  Prusa MK4 (0.20mm Standard @MK4) **263,079 B `930e7f63…`** (was 804,535 B with the raw
  unclipped crosshatch pattern; sparse infill now inside the cube), gui-snug 463,512 B,
  gui-step-import 106,765 B, gui-brim-ears 259,563 B, gui-ironing 266,471 B, gui-fuzzy
  612,269 B, gui-emboss 747,131 B, gui-emboss-font 743,312 B, gui-multi-plate plate 0 257,900 B
  / plate 1 246,820 B, gui-variable-layer-height 253,926 B, gui-seam-paint 248,654 B.
- **Memory (BORC-87 merged build, headless Chrome, `measure-flags.mjs` / `measure.mjs`,
  idleGc):** boot wasm heap **91,815,936 B (87.56 MiB)** (was 463,994,880 B = 442.5 MiB at
  BORC-62); boot V8 backing after GC **6,662,571 B (6.35 MiB)** (was 90.5 MB); V8 used
  15.42 / 15.41 / 15.41 MB (3 runs); **page renderer RSS (largest renderer)
  564,969,472–567,459,840 B, mean 565,979,819 B (539.76 MiB)** over 3 fresh-profile runs
  (was 1.23–1.40 GB at BORC-62; 542.14 MiB at BORC-82) — under the 600 MB target; boot wall
  2.24–2.39 s. **BORC-88/89 build (with the Blood RPC worker):** idleGc largest renderer
  581.8–597.9 MiB (mean 592.2 MiB) over 3 fresh-profile runs measured while the host was
  loaded (load avg 20–26; the BORC-87 build measured 544.1 MiB in the same session) — the
  worker's 16 MB Blood wasm memory + isolate costs ~48 MiB; the RAM goal (under 500 MiB)
  continues in BORC-90. Wizard-open heap
  **176,160,768 B (168.0 MiB)** (was 531.0 MiB), Blood wasm memory 68,747,264 B (65.6 MiB),
  V8 used 16.9 MB, backing 56.3 MB. big_sphere_1m CLI heap **241,434,624 B (230.25 MiB)**
  (was 300,089,344 B / 286.19 MiB before the crosshatch fix), Blood wasm memory
  **156,827,648 B (149.56 MiB)** (was 184,680,448 B), V8 used 157.4 MB, backing 333.3 MB,
  wall 18.56 s, G-code 5,279,088 B sha `d99d0a78…`.
- **BORC-58 12-run golden suite (0.0.23):** `blood test src/borc58` 12/12 pass;
  `parity_report.mjs` 12 measured, 10/10 non-BBL in tolerance (ironing +0.03..+0.11% vol,
  fuzzy +0.05..+0.13% vol, time −8.9..+0.28%), 2 BBL rows documented. BORC-59
  `test_features.mjs` 12/12; `preset_index_tests.blood` 4/4; full `blood test` 428 passed,
  29 failed = 12 `orca.borc58.*` (need `PARITY_CONFIGS`; 12/12 with env) + 17 `orca.config.*`
  (env-blocked on 0.0.22 too).
- **ST `index.html` from `file://` (BORC-48/BORC-50/BORC-51):** the original 10 GUI
  scenarios and the 6-phase `test_file_url.mjs` suite still pass (now 39 scenarios total).
- **cube20 standard (ours vs golden):** total E 1393.4636 vs 1393.0938 (+0.027%), time 696.92
  vs 696.14 (+0.11%); feature E Inner 240.5782, Outer 333.4111, Internal Bridge 37.3652 vs
  37.3538 (+0.03%), Internal solid 142.1821, Sparse 553.2322, Top 26.9082, Bottom 27.7866,
  Custom 32.0; travel 532 vs 575; outer wall L1 bounds match golden.
- **cube20 arachne:** total E 1397.8369 vs 1397.4234 (+0.030%), time 697.19 vs 696.8 (+0.06%).
- **overhang snug:** support vol 708.966 vs 708.7 (+0.04%), total E 3114.6049 vs 3112.454
  (+0.07%), time 1223.9 vs 1211.0 (+1.06%).
- **overhang tree:** support vol 935.266 vs 928.55 (+0.72%), time 1586.5 vs 1434.0
  (+10.64%, tracked), total E 3214.7494.
- **multi-instance (2 cubes, 3MF with two items):** 100 layers, outer wall L1 X 20.23..69.77
  Y 20.23..39.77 (n=10), total volume 5599.99, G-code 443,371 B; GUI Clone (Cmd+K) slice
  STATS objects=2, 428,626 B, 20,342 moves.
- **Full 46-run sweep (re-run on the BORC-87 merged Blood wasm, 233 s, exit 0):** 46 runs
  (45 measured, 1 skipped `big_sphere_1m__arachne`, 0 timed out, 0 failed). Non-BBL 29: 27 in
  tolerance, 2 out (overhang_step_40x40x10__tree time +10.64%, sphere30__grid support
  −7.04% — same tracked outliers as BORC-48/50/58/62/80; the sphere30 −7.04% is in
  `generate_tree` (sphere30__bbl_tree uses tree support), not `grid_extract`). BBL 16 documented separately.
  Table rows identical to BORC-81's 0.0.23 sweep (the crosshatch/TPMS-D fix does not change
  the grid-infill parity configs; cube20__standard.gcode sha `8264dc37…` unchanged). Table:
  `~/.capy/work/borc87/parity-out/parity_table.md`.
- **big_sphere_1m (BORC-87 merged build):** CLI from `file://` with the Creality profile
  defaults (crosshatch): Blood slice applied + Blood G-code exported 5,279,088 B sha256
  `d99d0a78…` (sparse infill X 20.6..79, Y 21..79 inside the sphere/bed; was 8,451,339 B
  `894de272…` before the BORC-86 crosshatch fix); Blood wasm memory 156,827,648 B (149.56 MiB)
  < 256 MiB cap; GUI wasm heap 241,434,624 B (230.25 MiB); backing 333.3 MB; 18.56 s wall.

## Known gaps

- **ST (single-threaded) limitations:** cloud login / device manager / LAN printing / print
  host upload / network threads are skipped or run inline (may time out); the wx
  `utils.cpp` `emscripten_async_run_in_main_runtime_thread_` stand-in is still needed; slicing
  and G-code processing run in the Blood RPC worker (BORC-89) while the GUI wasm stack
  suspends via JSPI (single-threaded; big_sphere_1m ~18.6 s CLI
  wall, heap ~230 MiB for big_sphere_1m / ~88 MiB for cube20, max 4 GB). The wxWebView
  bridge works on `file://` (same-origin `srcdoc` frames + postMessage fallback): the
  homepage and Setup Wizard pages render, run their scripts and message the GUI. Network-
  dependent wizard steps (e.g. "Check for new printers", cloud login) still cannot reach the
  network from `file://`; `wxpage_wv_run` with `want=1` (synchronous return value) is only
  supported same-origin (no Orca caller uses it — `WebView::RunScript` is one-way).
- **Blood gaps (BORC-58/59):** fuzzy skin painting is not consumed (config-based fuzzy skin
  is complete; the paint blob is serialized/stored but the single-region pipeline does not
  decode the TriangleSelector bitstream or run `fuzzy_skin_segmentation_by_painting`);
  overhang speed estimator (`ExtrusionQualityEstimator`) not implemented (fuzzy time −4.4 to
  −8.9%); fuzzy RNG is the reference SplitMix64 (golden binary uses the old RNG, so fuzzy
  points are not byte-identical, statistics match); noise types classic + ripple only
  (perlin/billow/ridgedmulti/voronoi fall back to classic); ironing omits the 0.1414 mm outer
  extension and the retract/wipe before ironing travel; support generation with variable
  layer height untested; seam paint uses the simplified seam model (outer wall painted seam +
  inner alignment; Arachne variable-width walls keep the legacy seam). Calibration model
  generation (PA/temp/flow/retraction/cornering/input-shaping/VFA) and the WipeTower helpers
  are Blood code since BORC-71 (`orca_calib_call`, `orca_wipe_tower_call`); the 9 GUI
  calibration flows pass.
- **G-code processor / preview (BORC-56/70):** the G-code processor cluster runs in Blood
  (`orca_gcode_process`, `orca_gcode_contains_reserved_tags`, `orca_gcode_thumbnail_list`,
  BORC-70) and the preview path skips `GCodeProcessor::finalize(true)`: plate/object/body/
  support COG masses, `update_slice_warnings`, exclusion-volume check fields and start-gcode
  `layer_duration` are not populated. `finalize(post_process)` is not ported: the BBL
  per-layer `M73 P/R` progress lines, the `_GP_*` placeholder rewrite, ExportLines time
  blocks and the preheat `M104` are not emitted (BBL GUI exports have 1 `M73` line vs 65 in
  the golden; BBL rows are documented separately in the parity table). Unsupported configs
  (non-Marlin flavor, BBL printer, m73, arc fitting, multi-filament diameter, pre-heating,
  imex, firmware retraction) fall back to the chunked `process_buffer` path; travel time
  attribution on very long travel moves differs slightly from GCodeProcessor.
- **`reduce_crossing_wall` not implemented** (travel 532 vs 575 on cube20).
- **Supports:** sphere30 grid support −7.04% and bbl_tree −13.07% (both in `generate_tree` —
  sphere30__bbl_tree uses tree support); overhang tree time +10.64% and total E −8.46%
  (tree-support retraction frequency);
  BBL overhang tree arcs 444 vs 5378.
- **Infill:** gyroid_optimized, wave medial-axis gap lines, adaptive octree, lightning
  EdgeGrid/multi-layer, concentric outline squaring, Arachne variable-width concentric.
- **G-code:** seam linear fit, simplified pressure equalizer/cooling, no wipe-tower purge
  G-code, partial multi-nozzle tool ordering, no JPG thumbnails, no Wasm postprocessor
  execution, config block subset (151 vs 810 keys).
- **Memory accounting:** pipeline working `Vec` memory not counted in
  `session_memory_stats` (only `RawBuf`s budget-checked); big_sphere_1m uses 149.6 MiB of
  the 256 MiB cap.
- **GUI:** wx 3.3.2 pin not ported (guarded shims); Python plugins, WebRTC camera, native
  screen capture stubbed; LAN printer pages need the service worker (not in the single file);
  first run on `file://` seeds a default `OrcaSlicer.conf` (Creality Ender-3 V3 SE) so the
  Setup Wizard modal does not block the main window — the wizard is reachable from Help → Setup Wizard (opens the Welcome page) and the
  printer/filament settings gears. `ORCA_BLOOD_ONLY=ON` means a Blood failure throws
  `Slic3r::RuntimeError` instead of running the C++ slicing/export/support-preview fallback.
  LTO works since BORC-63 (`-Wl,-mllvm,-wasm-enable-eh`; the merged build uses full LTO with
  `-Wl,--lto-O1`). The ImGui font atlas is built as alpha8 (8.1 MB) and uploaded as RGBA32 in
  128-row chunks (BORC-80) so the SVG icons keep their colours without a 32.4 MB CPU RGBA32
  atlas; the RGBA32 texture (32.4 MB) lives in the GPU process, not the page renderer.
  BORC-79's lazy CJK/Korean/Thai fonts are **not** included: with BORC-76 lazy presets the
  merged build already reaches 539.8 MiB page renderer RSS, so HarmonyOS Sans SC stays loaded
  at boot for pixel-identical Latin UI (the BORC-79 patches remain in `handoffs/BORC-79/` if
  another ~23 MiB is ever needed; they change Latin label metrics to Noto Sans fallback).
  **Pre-existing flake:** `gui-emboss` / `gui-emboss-font` intermittently trap
  (`RuntimeError: memory access out of bounds`) in the Undo/Redo `DynamicConfig` snapshot
  code (`Plater::take_snapshot` → `UndoRedo::Stack::release_least_recently_used` →
  `__tree_deleter`); it reproduces on the canonical/BORC-62 build too (BORC-65/79 reports)
  and the scenarios pass standalone.
- **Persistence (BORC-82):** IndexedDB is per browser profile and per origin; on `file://`
  Chrome keys it by the file path's origin (`file://`), so a moved/renamed `index.html` or a
  different browser profile starts fresh. Persisted state is capped at 16 MB total, 4 MB per
  `Uploads/` file and 8 MB of `Uploads/` in total (larger uploads are skipped and counted in
  `stats.skipped`); `system/`, `printers/`, `cache/` and `log/` are rebuilt from the bundle
  and not persisted. Snapshots are debounced 120 ms (2 s max) and flushed on tab hide /
  `pagehide` / `beforeunload`, so a change made in the last few milliseconds before a hard
  kill can be lost. The Online Preferences tab shows a placeholder message under `__WXWASM__` (online
  features unavailable in the browser build), so the region is only settable via Help →
  Setup Wizard (region page). The restored state can raise the boot
  heap (e.g. 123.9 MiB for a Creality 0.2-nozzle + recent-file state) because the app loads
  the presets that state references — the same presets it loads when that project is opened
  in-session; a fresh profile is unchanged at 87.56 MiB.
- **Debug artifact:** `process_blood` writes the 29,158-byte config JSON to
  `/tmp/orca-blood-out/config.json` (MEMFS) for parity debugging.

## Layout

| Path | What it is |
|---|---|
| `index.html` | Generated single-file ST bundle (self-contained, works from `file://`) |
| `index-mt.html` | Previous multi-threaded bundle (launcher-only, needs COOP/COEP) — **not in this repo** (127.5 MB > GitHub's 100 MB limit); `build/bundle-manifest-mt.json` is kept |
| `serve.mjs`, `open.sh` | COOP/COEP launcher for the old mt bundle (or optional http serving; not needed for the ST `index.html`) |
| `PARITY.md` | Per-area parity tracker, oracle numbers, tolerances, tracked simplifications |
| `build/orca_slicer.wasm` = `build/orca_slicer_gui.wasm` | Blood wasm backend (merged BORC-80 + Blood 0.0.23 + BORC-86 infill fix, 3,257,039 B) |
| `build/bundle-manifest.json` | ST `index.html` manifest: Blood wasm sha256, GUI version, payload hashes, lazy chunk list |
| `build/bundle-manifest-mt.json` | mt bundle manifest (reference; `index-mt.html` is not committed) |
| `src/core`, `src/geom`, `src/config`, `src/slice`, `src/arachne`, `src/infill`, `src/support`, `src/gcode`, `src/bridge`, `src/pipeline`, `src/wasm`, `src/parity`, `src/borc58` | Blood packages: geometry kernel, config/profiles (+ preset index), slicing (+ fuzzy, VLH), Arachne, infill, supports, G-code (+ preview, seam paint), C ABI/session (+ paint decode), pipeline (+ ironing), wasm exports, parity sweep, ironing/fuzzy golden suite |
| `include/orca_slicer_abi.h` | Generated C ABI header (94 constants, 23 structs, 33 functions) |
| `tools/` | `env.sh`, `build.sh`, `build_blood_abi.sh`, `wasm_ld_borc15.sh`, `gen_abi_header.mjs`, `test_abi_header.c`, `test_blood_abi.mjs`, `test_blood_glue.mjs`, `verify_wasm.mjs`, `embed.mjs`, `split_data.mjs`, `lazy-boot-images.json`, `test_file_url.mjs`, `test_gui_file_url.mjs`, `test_gui.mjs`, `test_gcode_processor.mjs`, `verify_gcode_aux.mjs`, `verify_index.mjs`, `parity_sweep.sh`, `parity_report.mjs`, `patches/`, `vendor/` (`embed.mjs.orig`, `test_gui_file_url.mjs.orig` are pre-patch copies) |
| `parity/configs` | 46 golden run configs used by `tools/parity_sweep.sh` |
| `parity/fixtures` | `cube20__ironing.3mf`, `cube20__fuzzy.3mf` fixtures for the `gui-ironing` / `gui-fuzzy` scenarios |
| `web/` | Single-file loader shell (`index.template.html`, `loader.js`, `worker.js`, `styles.css`) |
| `~/.capy/work/orcaslicer-gui-nightly` | Nightly GUI build tree (`w/bgui-final` = merged ST build, 3 artifacts only; `w/pkg` = mt package; `w/orca/src` with the BORC-70/71/72/76/77 + BORC-84/85/86 patches; `w/browser-port` with the BORC-63/65/70/71/74/76/77/78 + BORC-84/86 patches; `w/owx/build/wasm/wx.js` with BORC-75; `w/browser-port/patches/{blood-shim-nightly,orcaslicer-st,tbb-serial-st}.patch`; `build-native.sh`; `tools/test-blood-borc23.mjs`) |
| `~/.capy/work/orcaslicer-oracle` | Oracle app, models, 46 golden runs + `manifest.json` |

Paths under `~/.capy/...` (the nightly GUI build tree, the oracle, and the per-task `handoffs/`
patches referenced in the Build section) are local build/handoff directories outside this
repository; the repository holds the Borcaslicer project folder itself (`src/`, `include/`,
`tools/`, `web/`, `parity/`, `build/` wasm + manifests, `index.html`, `README.md`,
`PARITY.md`).

## Toolchain

- Blood 0.0.23 at `~/.blood/toolchains/v0.0.23/blood` (default via `tools/env.sh`, BORC-81; 0.0.22 at `~/.blood/toolchains/v0.0.22/blood`);
  `BLOOD_CC=$HOME/.homebrew/opt/llvm@21/bin/clang`, `BLOOD_WASM_LD=$HOME/.homebrew/opt/lld@21/bin/wasm-ld`
  (see `tools/env.sh`).
- Emscripten 6.0.10 (`~/emsdk`), CMake 3.31.6, Node 24.
- Each crew thread should use its own store: `export BLOOD_DB="${TMPDIR:-/tmp}/blood-db-<code>"`
  before sourcing `tools/env.sh` (Blood 0.0.23 refuses a `BLOOD_DB` inside the checkout
  `/Users/Timothy`; `tools/env.sh` defaults to `${TMPDIR:-/tmp}/blood-db-borcaslicer`).
- Architecture spec: `~/.capy/drive/captain-borcaslicer/specs/orcaslicer-blood-architecture.md`;
  C ABI spec: `specs/gui-bloodslicer-c-abi.md`; nightly rebase spec:
  `specs/orcaslicer-gui-nightly-rebase.md`.

## License

AGPL-3.0 — see `LICENSE` and `NOTICE`. Borcaslicer bundles a compiled build of
[OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) (AGPL-3.0, nightly 2.6.0-dev `c7358b6`)
with the patches in `patches/`; the Blood backend sources are in `src/`.
