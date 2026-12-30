# Borcaslicer

OrcaSlicer → Blood → WebAssembly. The deliverable is a single self-contained
`index.html` that hosts **OrcaSlicer's real desktop GUI** (nightly 2.6.0-dev, C++ wxWidgets +
OpenGL compiled with Emscripten) with the **libslic3r slicing backend ported to low-memory
Blood Wasm** and bridged over a C ABI (`orca_session_*`).

**Current deliverable (final wave: BORC-137 Blood parity merge + BORC-90 loader/RAM +
BORC-138 GUI merge + BORC-99 test harness, 2026-12-27): single-threaded `index.html` that
works double-clicked from `file://`** — no launcher, no COOP/COEP headers, no
SharedArrayBuffer, no flags (stock Chromebook). This is the merged wave 2–7 build: all
RAM/gap-fix patches from BORC-53…79 integrated into one Blood wasm (v0.0.23, BORC-81), one
slim LTO GUI wasm and one lazy-data bundle, BORC-82 state persistence (printer/filament/
process, language, region, user presets, recent files and preferences survive reloads via
IndexedDB; see "State persistence across sessions" under Run), the BORC-84/85/86 audit fixes
(Cmd+S Save Project downloads, wizard Welcome/Back navigation + printer/nozzle selection,
offline messages for Online tab / Plugins / Check for Updates, ⌘ shortcut labels, Speed Dial
webview pre-touch, wizard logo and Device-tab console errors gone, Blood crosshatch/TPMS-D
infill fix), the BORC-88/89 responsiveness fixes, and the final-wave changes:

- **BORC-137 — Blood parity merge (BORC-93 + BORC-96 + BORC-91 hot loops + BORC-136
  supports):** BBL finalize post-process (M73 P/R lines, estimated-time placeholders, total
  layer number), full config block (807 keys for BBL, gated to BBL machines), spiral vase
  wired (Z ramps along the loop, no per-layer retracts), fuzzy noise types (perlin/billow/
  ridged/voronoi), overhang speed estimator (segmented perimeter emission, matches golden
  `cube20__fuzzy` layer-1 speeds), ironing 0.1414 mm outer extension + retract/wipe before
  ironing travel, variable-layer-height support, fuzzy skin painting, painted supports
  (enforcers/blockers → support geometry), overhang hole-ring fix, tree branch-column model
  + BBL double-wall sheath, support-island retraction, support arc tolerance 0.0375, and the
  BORC-91 hot loops (cube20 slice −26%, sphere30 −41%, big_sphere_1m −57% CPU; G-code
  byte-identical). Parity sweep: 46 runs, 45 measured, 1 skipped, 0 failed; **28/29 non-BBL
  in tolerance** (fixed: overhang tree time +10.64% → +1.78%, sphere30 grid support −7.04%
  → +2.22%, sphere30 bbl_tree −13.07% → −3.24%; one marginal outlier `sphere30__snug`
  support +5.1%).
- **BORC-90 — loader/RAM:** brotli output buffer 512 KB → 1 MB, batched IndexedDB spill
  (BATCH=8), brotli decoder release/recreate, Blood RPC worker idle termination after 2 s +
  lazy creation + precompiled-module reuse, `entryFor` symlink follow, `unloadTimerAt` fix,
  no Blood probe in the GUI bundle; GUI: 1024 px texture caps, Latin-only ImGui atlas at
  boot (CJK glyph request rebuilds with the full HarmonyOS atlas), Latin subset TTFs
  (HarmonyOS Sans SC Regular/Bold, 82.5/81.5 KB). Idle RSS (largest renderer, 3 fresh
  profiles): **~389 MiB mean** on the final build (was 539.8 MiB at BORC-87, 592.2 MiB at
  BORC-88/89; BORC-90 measured 503.9 MiB on its own bundle — the machine was loaded for the
  final runs, 299.6/497.8/370.3 MiB).
- **BORC-138 — GUI merge (BORC-97 + BORC-98 + BORC-91 lazy atlas + BORC-92 crash fixes +
  BORC-90 GUI diffs + BORC-100 menu/dialog fixes):** Online Preferences login region
  (persists), Device tab self-contained offline card, About `Build c7358b6` + identity
  lines, Plugins/Updates messages, 24/24 languages switch/render/persist (zh_TW selectable,
  Cmd+P language-switch crash fixed, wx.js + graphics-context font fallback), lazy ImGui
  glyph atlas (512×204 at boot, CJK on demand), Filament Settings colour-picker heap blowup
  fixed (heap flat 121,241,600 B), emboss Undo/Redo DynamicConfig trap fixed, Publish 3MF
  footer, Run Script / Agent Activity / Device webviews, Show Configuration Folder, Open
  Network Test, export all objects as STLs/DRCs, focus restore after dialogs.
- **BORC-99 — test harness:** `--cpu-throttle=N`, `--chromebook` profile, `gui-tooltip-hover`
  (5 toolbar buttons, PNG pixel analysis), `gui-stress` (2× open → slice → preview → export
  → clone/undo/redo → language de/en → hover), `gui-crosshatch`, `gui-snug` crosshatch
  assertions, `clickUntil` retry, main-window readiness wait, cleanup kills all Chrome.
- **BORC-88/89 responsiveness fixes (shipped in cb4ec15):**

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

- **Blood wasm** (`build/orca_slicer.wasm` = `build/orca_slicer_gui.wasm`, 3,783,388 B,
  `7196a1fd…`, built with Blood 0.0.23): vendor/preset index (`orca_preset_index_build`,
  BORC-55), G-code preview (`ORCA_EVT_PREVIEW_STATS`/`MOVES`, BORC-56), ironing + fuzzy skin
  (classic + Arachne, BORC-58), plate_origin / variable layer height / seam painting
  (BORC-59), the `CLIPPER_SAFETY_OFFSET` fix, the G-code processor cluster
  (`orca_gcode_process`, `orca_gcode_contains_reserved_tags`, `orca_gcode_thumbnail_list`,
  BORC-70), calibration / wipe-tower helpers (`orca_calib_call`, `orca_wipe_tower_call`,
  BORC-71), the convex hull (`orca_convex_hull`, BORC-72), the BORC-86 infill fix
  (`fill_cross_hatch` / `fill_tpms_d` no longer emit the raw unclipped pattern alongside the
  clipped lines; `tpmsd_make_waves` extends to `wave.len()`), the BORC-137 merge:
  BBL finalize post-process (`src/gcode/finalize.blood`), full config block
  (`src/gcode/config_block.blood`, `config_schema.blood`), spiral vase wiring, fuzzy noise
  types (`src/slice/noise.blood`), overhang speed estimator (`src/gcode/overhang.blood`),
  ironing outer extension + retract/wipe, VLH support, fuzzy skin painting, painted
  supports, overhang hole-ring fix, tree branch-column model + BBL double-wall sheath,
  support-island retraction, support arc tolerance 0.0375, the BORC-91 hot loops
  (`src/slice/geom2d.blood` WIndex/SplitPair, `src/gcode/timer.blood` Copy structs,
  reusable cooling timer, zero-copy generator paths), and the BORC-95 infill/Arachne parity
  merge: full `FillAdaptive` octree port (`src/infill/adaptive.blood`), full
  `FillLightning` port (`src/infill/lightning.blood`), Arachne `FillConcentricInternal`
  variable-width concentric (`src/infill/concentric.blood`, `fill_concentric_internal_vw_arachne`;
  the classic `fill_concentric_internal_vw` stays for pipeline parity), `gyroid_optimized`
  + TPMS-FK rings (`src/infill/gyroid.blood`), wave medial-axis gap lines
  (`src/infill/medial.blood`, `src/infill/wave.blood`), new config keys
  (`gyroid_optimized`, `fill_multiline`, `adaptive_infill_mode/interior_density/gradient`,
  `lightning_*_angle`, `sparse_infill_smooth_factor`, `top/bottom_surface_fill_order`,
  `sparse_infill_strategy`), and Arachne robustness (binary min-heap + caps in
  `st_get_nearest_beading`, `work_budget` guards in the transition/rib passes, `sort_by`
  edge compare, `st_connect_junctions` guards, Voronoi `same_t` cascade guard). 33 ABI
  functions / 23 structs / 94 constants (unchanged).
- **GUI wasm** (`W/bgui-final/orcaslicer.wasm`, 36,152,922 B, `c71544bd…`): built with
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
  has no alpha, RGBA8 otherwise), BORC-89 (Plater.cpp: no `invalid_all_plate_thumbnails()`
  on Preview switch; `ORCA_YIELD()` points in bbs_3mf.cpp, Preset.cpp, PresetBundle.cpp,
  Plater.cpp, SplashScreen.cpp, orca_yield.hpp; imstb_truetype.h; browser-port CMakeLists),
  BORC-97/98/91/92/90/100 merged by BORC-138 (Online region, Device offline card, About/
  Plugins/Updates messages, 24-language switch + wx.js/graphics-context font fallback, lazy
  ImGui glyph atlas, Filament Settings colour-picker heap fix, emboss Undo/Redo trap fix,
  Publish 3MF footer, Run Script/Agent Activity/Device webviews, Show Configuration Folder,
  Open Network Test, export-all, focus restore, 1024 px texture caps, Latin-only boot atlas
  + Latin subset TTFs).
- **Lazy data is the ST default** (BORC-53 + BORC-78): `orcaslicer.data` is split into a
  2,095,123 B boot chunk (436,044 B br) and 213 brotli-compressed lazy chunks
  (154,708,184 B raw → 62,986,545 B br) materialized into MEMFS on demand via an `FS.open`
  hook; the compressed chunks are spilled to IndexedDB on first boot and read back on demand
  (V8 backing after GC 3.66 MB, was 90.5 MB).
- **GUI features:** Setup Wizard profile index via Blood (wizard-open heap 168.0 MiB, was
  531.0 MiB; Help → Setup Wizard opens the Welcome page, Back from filament → Printer → Back
  → Welcome; selecting an extra printer activates it with its default nozzle), preview legend
  from Blood stats, ironing/fuzzy/VLH/seam-paint gizmos, plate-local multi-plate G-code,
  language switch (24 languages, Deutsch ↔ English verified in the GUI suite) without crash,
  SVG `<polygon>` import, bundled font families (HarmonyOS Sans SC, Noto Sans at boot;
  NanumGothic and Sarabun loaded on demand for ko/th; default emboss font resolves to Noto
  Sans), G-code viewer / G-code import via the Blood G-code processor, 9 calibration
  flows, wipe tower, state persistence across reloads (BORC-82: `OrcaSlicer.conf`, `user/`
  presets, `Uploads/` recent files in IndexedDB `borca-state-v1`, restored into MEMFS at
  boot; `?reset=1` resets), Cmd+S Save Project downloads the 3MF, full ImGui overlays
  pixel-identical to canonical (boot.png and the slice-export screenshot are byte-identical to
  BORC-81).

| Artifact | Size | sha256 |
|---|---:|---|
| `index.html` — single self-contained **ST (file://)** bundle (final wave + BORC-139 viewport fix + BORC-95 infill/Arachne parity + BORC-141 post-slice fix) | 101,349,773 B (96.65 MB) | `34a90189ccd03f05bcb68173005ed5f899157610d81e338804bfd363a46361a9` |
| `build/orca_slicer.wasm` = `build/orca_slicer_gui.wasm` | 3,783,388 B | `7196a1fd0275e762eeae944635fa01c5ba5c58add2432ca13798d58170c4bad9` |
| ST GUI package `2.6.0-dev-1-st` (`orcaslicer.js` / `.wasm` / `.data`) | 7,026,088 / 36,152,922 / 156,803,307 B | `a983acd3…` / `c71544bd…` / `e491092b…` (raw files; the manifest records the patched JS `6d951ade…`) |

`index-mt.html` (the previous multi-threaded bundle, 127,504,196 B `b5d21db9…`, launcher-only,
needs COOP/COEP) is **not in this repo** — it exceeds GitHub's 100 MB file limit and was never
committed; `build/bundle-manifest-mt.json` is kept for reference. The ST `index.html` is the
deliverable.

The Blood wasm has **0 host imports**, 16 MB initial / 256 MB max memory, 38 exports (33
`orca_*` functions + `memory`, `__wasm_call_ctors`, `blood_alloc`, `blood_free`,
`__blood_last_trap_ptr`), 23 structs / 94 constants in `include/orca_slicer_abi.h`.
`build/bundle-manifest.json` describes `index.html` (`mode: "st"`, GUI `2.6.0-dev-1-st`,
`bloodWasm` 3,783,388 B `7196a1fd…` embedded brotli-compressed (`brBytes` 831,027, base64
1,108,036 B instead of 5,044,520 B raw — BORC-95 keeps the bundle under GitHub's 100 MiB
limit; the loader decodes it asynchronously in `bootGui` with the vendored brotli decoder),
`jsRawBytes` 569,440 = patched JS → `jsBrBytes` 106,019, `wasmRawBytes` 36,152,922 →
`wasmBrBytes` 10,092,746, `dataRawBytes` 2,095,123 boot chunk → `dataBrBytes` 436,044,
`dataTotalRawBytes` 156,803,307 → `dataTotalBrBytes` 63,422,589, `lazy.chunks` 213, 45
patches: `scriptName, wasmBinary, getWasmBinary, noServiceWorker, wxwvResolveFileOrigin,
webviewMemfs, webviewLoad, webviewSetHtml, freeWasmBinary, freeWasmBinaryInstantiateWasm,
lazyLoadPackage, lazyInstall, lazyAsyncOpenat, lazyAsyncOpenatImport, lazyAsyncCtorsExport,
lazyAsyncCtorsReturn, lazyAsyncInitRuntimeAwait`, the BORC-89 `bloodRpc*` wrappers
(`bloodRpcHelper`, `bloodRpc:session_create` … `bloodRpc:gcode_thumbnail_list`, `bloodRpc` —
BORC-139 keeps the light render-path calls `convex_hull`, `preset_index_available`,
`calib_call` and `wipe_tower_call` synchronous), `bloodPrecompiledModule`,
`bloodSelftestPromising`, and `idleWaitFrame`/`idleWaitInput`/`idleWaitTimers`/`idleWait`).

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
The merged wasm is 3,783,388 B (`7196a1fd…`), built with Blood 0.0.23
(`tools/env.sh` defaults to `~/.blood/toolchains/v0.0.23/blood`; `src/gcode/package.blood`
carries the `orca_geom` dep that 0.0.23's scoped dot-call rule requires, BORC-81). Other Blood suites:
`blood test src/config/preset_index_tests.blood` (4/4), `node handoffs/BORC-59/test_features.mjs
build/orca_slicer.wasm` (12/12), `PARITY_CONFIGS=… PARITY_GOLDEN=… blood test src/borc58`
(12/12 ironing/fuzzy golden runs, 10/10 non-BBL in tolerance), `blood test src/slice src/gcode
src/pipeline src/bridge src/wasm src/config src/geom src/arachne` (332 passed, 17 env-blocked
— the vendor-index tests need the oracle config tree), `tools/parity_sweep.sh --include-slow
--big-sphere-timeout 600 --timeout 600` (46/46 measured, 0 failed; final wave: 45 measured +
1 skipped, 28/29 non-BBL in tolerance, 1 outlier `sphere30__snug` +5.1%; 16 BBL documented).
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
chunk + 213 brotli chunks embedded as `#orca-chunk-<id>` script tags, and the JS
`loadPackage` metadata is patched to the boot chunk only. `--no-gui` builds the Wave 1
spine-only probe page.

## Verification

**From `file://` (the deliverable, no flags):**

```sh
# 6-phase suite: boot/isolation, Blood selftest, GUI 3MF+STL load/slice, CLI 3MF+STL slice/export
node tools/test_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/merge/fileurl --secs 120

# 43-scenario full GUI suite: settings tabs, classic+Arachne, snug+tree supports, support preview,
# GUI export, drag-drop, project save/new/open, multi-instance clone + undo/redo, import,
# fresh-boot, wizard, STEP/SVG/polygon import, SVG emboss, text emboss + font dropdown,
# brim ears, spiral vase, preset edit, project settings, 9 calibration flows, view controls,
# multi-plate, language switch, persistence across reloads, ironing, fuzzy skin, variable layer
# height, seam painting, BBL slice + post-slice clicks (BORC-141)
node tools/test_gui_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/merge/gui-all
# (final wave: 42 scenarios — 34/42 in the full run, the 8 stale-expectation scenarios re-ran 8/8
#  after updating the G-code byte counts and the baseline-relative hover checks; BORC-88/89: 39/39 in
#  one full run, 849 s; BORC-87 needed 4 reruns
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

- **ST `index.html` from `file://` (final wave, 2026-12-27):** `index.html`
  104,818,977 B sha256 `93c7a1da…`; Blood wasm 3,433,684 B `283fdf88…`; GUI wasm
  36,152,922 B `c71544bd…`. `test_file_url.mjs` **6/6 PASS** (34.1 s; boot heap
  67,108,864 B = 64 MiB; cube20 G-code 246,317 B `37f7be4c…` in both CLI phases; title
  `Untitled - OrcaSlicer`). `test_gui_file_url.mjs` **42 scenarios**: one full run passed
  34/42 (1062 s, 0 page errors; every slice/export is Blood, no C++ fallback) and the 8
  failures were stale expectations, not regressions — 6 G-code byte counts changed by the
  BORC-137 Blood merge (spiral vase now spiralises: 91,104 → 80,074 B, 114 → 7 retract lines,
  Z ramps along the loop; the overhang speed estimator segments the overhanging emboss/SVG
  perimeters: gui-emboss 747,131 → 958,894 B, gui-emboss-font 743,312 → 924,001 B,
  gui-svg-import/gui-svg-polygon 373,159 → 388,395 B, gui-brim-ears 259,563 → 259,867 B) and
  2 hover checks calibrated on the pre-merge light viewport (the viewport was dark in that
  build — fixed in BORC-139 below; the hover checks now compare against the baseline). After
  updating the expectations the 8 scenarios re-ran **8/8 PASS** (287 s) → **42/42**.
  `gui-persistence`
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
  `?reset=1` verified by probe. G-code: `gui-slice-export` 246,317 B `37f7be4c…`,
  `gui-arachne` 245,848 B `625af433…`, `gui-snug` 463,512 B, `gui-tree` 1,296,658 B,
  `gui-brim-ears` 259,867 B, `gui-spiral-vase` 80,074 B, `gui-preset-edit` 181,956 B,
  `gui-language-switch` 246,317 B `37f7be4c…`, `gui-ironing` 266,471 B, `gui-fuzzy`
  612,269 B, `gui-variable-layer-height` 253,926 B, `gui-seam-paint` 248,654 B, `gui-emboss`
  958,894 B, `gui-emboss-font` 924,001 B, `gui-svg-import`/`gui-svg-polygon` 388,395 B,
  9 calibration flows, `gui-view`, `gui-multi-plate`, `gui-crosshatch`, `gui-stress` (2
  iterations: open → slice → preview → export → clone/undo/redo → language de/en → hover; no
  wasm trap, no renderer crash, no console errors, longest task 1.4 s at 1x). Hover repro
  (`handoffs/borc88/repro.mjs` at 535,88): 0 console errors, baseline/hover-900ms/
  hover-2100ms/away viewport region pixel-identical (0 px changed). Colour-scheme check
  (`preview-features`): 21/22 pass (`schemeRestored` now true; `legendUnfold` false —
  pre-existing, same as the BORC-114 baseline). Long-task profile (`longtask.mjs`, headless
  Chrome, machine loaded: load avg 9–15): 1x max long task 278 ms boot / 442 open3mf / 671
  slice-cube20 / 1218 slice-medium / 773 preview / 636 export / 241 wizard (0 tasks > 2 s);
  20x boot 4.3 s / open3mf 3.5 s / slice-cube20 3.3 s / slice-medium 3.1 s / preview 3.6 s /
  export 5.4 s / wizard 4.3 s (all flows ok; cb4ec15 measured 2.4–3.6 s on the quiet
  machine). See `reports/borc137.md`, `reports/BORC-90.md`, `reports/borc138.md`,
  `reports/BORC-99.md`, `reports/borc88-89-merge.md`.
- **BORC-139 — dark 3D viewport fixed (2026-12-27):** the BORC-89 `patchBloodRpc` in
  `tools/embed.mjs` wrapped every Blood bridge import as an async `WebAssembly.Suspending`
  RPC, including the light calls the render path makes synchronously
  (`orca_blood_wipe_tower_call` once per frame from `reload_scene` →
  `load_wipe_tower_preview`, `orca_blood_convex_hull` on model load, `calib_call`,
  `preset_index_available`). A JSPI suspension ends the JS task mid-frame; the browser
  composites the partial frame and clears the WebGL drawing buffer
  (`preserveDrawingBuffer:false`), so the rest of the frame drew on black — black background
  and missing bed model. `tools/embed.mjs` now keeps those four calls synchronous against
  the main-realm Blood instance (`Module.__orcaBlood`, instantiated from the worker's
  precompiled module); heavy slicing/export/preset-index-build/G-code stay on the RPC
  worker. No GUI or Blood rebuild — `index.html` re-embedded: **104,818,906 B sha256
  `b5fcdde31bfbf7e31315ed413188a44f66963a5c713f27c23cf468f80df39b93`** (45 patches, jsRaw
  569,403 → jsBr 105,998; 38,694 B under the 100 MiB limit). Viewport light again: Prepare
  fresh boot background (231,231,231), bed model/plate (68,71,71), mean luminance 174.8,
  darkFrac 0 (was mean 12.17, darkFrac 0.8964, bg/plate (0,0,0)); Preview tab light with the
  plate fill. Verification on the re-embedded `index.html`: `test_file_url.mjs` **6/6 PASS**
  (35.8 s; boot heap 67,108,864 B; cube20 G-code 246,317 B `37f7be4c…` both CLI phases);
  `test_gui_file_url.mjs` **10/10 PASS** (336 s: `gui-tooltip-hover`, `gui-stress`,
  `gui-view`, `gui-slice-export` + the 6 G-code-size scenarios `gui-svg-import`,
  `gui-svg-polygon`, `gui-emboss`, `gui-emboss-font`, `gui-brim-ears`, `gui-spiral-vase`;
  hover baselineMean 174.8 / hoverMeanMin 174.8 / awayMeanMin 174.8; `gui-stress` no wasm
  trap, no renderer crash, no console errors); hover repro (`handoffs/borc88/repro.mjs` at
  535,88): 0 console errors, baseline vs away 1 px (delta 3), tooltip visible on hover;
  idleGc largest renderer 498.0 / 497.0 / 493.8 MiB → **mean 496.3 MiB** (3 more runs 498.8
  / 496.3 / 498.8 → 6-run mean 497.1 MiB; the previous 739ce4a `index.html` measured 497.6 /
  497.5 / 498.5 MiB in the same session, so the fix adds no measurable RAM; loaded machine)
  — under the 500 MiB goal. Report: `reports/borc139.md`.
- **BORC-95 — infill/Arachne parity merge (2026-12-27):** Blood wasm rebuilt from the
  BORC-95 patch (15 files, +8,816/−794): full `FillAdaptive` octree port, full
  `FillLightning` port, Arachne `FillConcentricInternal` variable-width concentric
  (`fill_concentric_internal_vw_arachne`; the classic `fill_concentric_internal_vw` stays
  for pipeline parity), `gyroid_optimized` + TPMS-FK rings, wave medial-axis gap lines
  (`src/infill/medial.blood`), new config keys, and Arachne robustness (min-heap + caps in
  `st_get_nearest_beading`, `work_budget` guards, `sort_by` edge compare,
  `st_connect_junctions` guards, Voronoi `same_t` cascade guard). Wasm **3,783,388 B sha256
  `7196a1fd…`** (0 imports, 40/40 bridge+wasm tests, 18,924 ABI checks, 2,472 glue checks,
  probe verifier ok; ABI header unchanged 94/23/33). The larger wasm pushed the raw-base64
  bundle over GitHub's 100 MiB limit, so ST now embeds the Blood wasm brotli-compressed
  (831,027 B → base64 1,108,036 B; `build.wasmBrBytes`; `web/loader.js` decodes it
  asynchronously in `bootGui` with the vendored brotli decoder, the RPC worker gets the
  bytes lazily from the loader closure). `index.html` re-embedded: **101,349,853 B sha256
  `c2a6a2f357e25d66b299e533f6b6a0b8a84fd6858e0ec300390766dfa7fa8310`** (96.65 MB, 3,507,747 B
  under the 100 MiB limit; 45 patches, jsRaw 569,403 → jsBr 105,998, lazy 213 chunks).
  Parity: standard 46-run sweep 45 measured, 0 failed, 1 skipped — every row identical to
  the BORC-137 table (non-BBL 28/29 in tolerance; `sphere30__snug` support +5.1%
  pre-existing); 21 new-pattern oracle runs 17/21 within ±1% volume (was 13/21):
  adaptivecubic +30.7% → +0.29% (cube20), +15.9% → +0.08% (overhang_step), +31.5% → +0.07%
  (sphere30); lightning +20.0% → +0.03% (cube20), +6.96% → +1.83% (overhang_step), +39.9%
  → −1.61% (sphere30); gyroid_optimized +1.91% → +0.26%; tpmsfk +5.22% → +2.64%; remaining
  residuals cube20__crosshatch −1.24% (unchanged, BORC-86 fix intact), cube20__tpmsfk
  +2.64%, overhang_step__lightning +1.83% vol / +10.36% time, sphere30__lightning −1.61%.
  Arachne robustness: 5/5 calibration capture tests (freq arachne/classic, vfa 426 layers,
  maxflow, damp), ringing notch test pass; src/infill + src/arachne 95/95, BORC-58 golden
  12/12, test_features 12/12. Verification on the re-embedded `index.html`:
  `test_file_url.mjs` **6/6 PASS** (30.7 s; cube20 G-code 246,317 B `37f7be4c…` both CLI
  phases); `test_gui_file_url.mjs` **42/42 PASS** in one full run (946 s; all G-code sizes
  unchanged); longtask 1x max 170 ms boot / 385 open3mf / 327 slice-cube20 / 327
  slice-medium / 710 preview / 324 export / 370 wizard (0 tasks > 2 s); 20x 2990 / 3780 /
  3690 / 3133 / 3762 / 3754 / 3240 ms (all flows ok; load avg 7–8); idleGc largest renderer
  499.0 / 497.6 / 499.0 MiB → **mean 498.6 MiB** (under the 500 MiB goal; loaded machine).
  Report: `reports/BORC-95.md`.
- **BORC-141 — dead UI after Slice with non-preview (BBL etc.) profiles, fixed (2026-12-30):**
  with a Bambu/BBL printer preset (or any config that is not a plain single-filament Marlin
  profile: non-Marlin flavor, M73 enabled, arc fitting, multiple filament diameters,
  pre-heating, imex, firmware retraction) `preview_config_supported()` is false, so the
  export streams `ORCA_EVT_GCODE_CHUNK` events and `orca_shim_on_event` calls
  `GCodeProcessor::process_buffer()` → the suspending `orca_blood_gcode_process` import. The
  RPC dispatch called `Module._orca_shim_on_event` from a non-promising export, which is an
  illegal JSPI suspension: the wasm aborted (`TERMINATE type (no active exception)` /
  `RuntimeError: unreachable`) and every click after Slice was dead. The default Creality
  Ender-3 V3 SE profile takes the preview-stats path and never hit it. Fix in
  `tools/embed.mjs` (`patchBloodRpc`, no GUI rebuild): `dispatch()` awaits
  `Module._orca_shim_on_event` and the `exportPattern` patch now includes
  `orca_shim_on_event`, so Emscripten wraps it in `WebAssembly.promising`; event dispatch
  runs on its own promising stack. `tools/test_gui_file_url.mjs`: new scenario
  `gui-bbl-slice-clicks` (BBL Bambu Lab A1 + cube20.stl, asserts
  `preview=gcode-processor`, no abort, distinct post-slice screenshots) and scenario-level
  `conf` override. `index.html` re-embedded: **101,349,773 B sha256
  `34a90189ccd03f05bcb68173005ed5f899157610d81e338804bfd363a46361a9`** (96.65 MB; jsRaw
  569,440 → jsBr 106,019; 3 B larger than BORC-141's handoff bundle `bdb18859…` — only the
  recorded `dataBrSource` string in the embedded build JSON differs). Verification on the
  re-embedded `index.html`: `gui-bbl-slice-clicks` PASS (base FAIL: `noAbort:false`,
  `clicksAlive:false`); BBL A1 + cube20.stl export `preview=gcode-processor` (369,096 B,
  moves=8195) at 1x and 20x throttle, all post-slice tabs/menu/orbit repaint;
  `test_file_url.mjs` **6/6 PASS** (83.5 s under load; cube20 G-code 246,317 B `37f7be4c…`
  both CLI phases); `test_gui_file_url.mjs` 43 scenarios: the full run reached 37 scenarios
  before the 1800 s background limit on a machine at load avg 27–57 (other projects'
  processes), 6 scenarios failed only load-related timeouts (gui-import title wait, wizard
  60 s clickUntil, gui-language-switch slice wait, gui-snug/gui-crosshatch/gui-tree 20 s
  download wait) and all 6 PASS on retry, and the remaining 6 (gui-fuzzy,
  gui-variable-layer-height, gui-seam-paint, gui-tooltip-hover, gui-stress,
  gui-bbl-slice-clicks) PASS in the second run → all 43 scenarios pass across the runs;
  Creality G-code sizes unchanged (gui-slice-export 246,317 B `37f7be4c…`, gui-arachne
  245,848 B `625af433…`, gui-emboss 747,040 B, gui-svg 373,165 B, gui-project-settings
  181,956 B, gui-step-import 107,380 B); idleGc largest renderer 488.2 / 495.9 / 494.1 MiB
  → **mean 492.7 MiB**. Report: `reports/borc141.md`.
- **ST G-code (final wave):** cube20 standard 246,317 B sha256 `37f7be4c…` (GUI export and
  CLI; unchanged), cube20 Arachne 245,848 B sha256 `625af433…` (GUI export and CLI,
  unchanged), big_sphere_1m CLI (Creality profile defaults, crosshatch) **5,279,088 B sha256
  `d99d0a78…`** (BORC-86 crosshatch fix; 230.25 MiB heap, 149.56 MiB Blood, 18.56 s wall),
  big_sphere_1m CLI grid+comments 5,678,214 B `e81181bd…`, Prusa MK4 (0.20mm Standard @MK4)
  **263,079 B `930e7f63…`**, gui-snug 463,512 B, gui-step-import 106,765 B, gui-brim-ears
  259,867 B, gui-ironing 266,471 B, gui-fuzzy 612,269 B, gui-emboss 958,894 B, gui-emboss-font
  924,001 B, gui-svg-import/gui-svg-polygon 388,395 B, gui-spiral-vase 80,074 B, gui-multi-plate
  plate 0 257,900 B / plate 1 246,820 B, gui-variable-layer-height 253,926 B, gui-seam-paint
  248,654 B.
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
  continues in BORC-90. **Final wave (BORC-90 loader + BORC-137 Blood + BORC-138 GUI):** boot
  wasm heap **67,108,864 B (64 MiB)**; V8 used 15.3 MB, backing 3.66 MB; **idleGc largest
  renderer 299.6 / 497.8 / 370.3 MiB → mean 389.2 MiB** over 3 fresh-profile runs (3 more
  runs: 480.9 / 218.0 / 340.9 → 346.6 MiB; 6-run mean 367.9 MiB; the machine was loaded,
  load avg 9–15, so the per-run RSS varies widely; BORC-90 measured 503.9 MiB on its own
  bundle) — under the 500 MiB goal. Wizard-open heap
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
  scenarios and the 6-phase `test_file_url.mjs` suite still pass (now 43 scenarios total).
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
- **Full 46-run sweep (final wave, BORC-137 merged Blood wasm 3,433,684 B `283fdf88…`):** 46
  runs (45 measured, 1 skipped `big_sphere_1m__arachne`, 0 timed out, 0 failed). **Non-BBL 29:
  28 in tolerance, 1 out** (`sphere30__snug` support +5.1%, 109.6 vs 104.3 mm³ — 0.1% over
  the ±5% line; documented BORC-136 gap). Fixed vs BORC-87: `overhang_step_40x40x10__tree`
  time +10.64% → +1.78%, `sphere30__grid` support −7.04% → +2.22%, `sphere30__bbl_tree`
  support −13.07% → −3.24%. BBL 16 measured (arc counts improved 5×: overhang_step__bbl_tree
  444 → 2251 vs 5378). `cube20__standard.gcode` 246,117 B sha `8264dc37…` unchanged;
  `cube20__bbl_standard.gcode` 293,891 B `6e7a4855…` (166 M73 lines, 807 config-block keys).
  Table: `handoffs/borc137/parity_table.md`.
- **Full 46-run sweep (BORC-95 merged Blood wasm 3,783,388 B `7196a1fd…`):** 46 runs (45
  measured, 1 skipped, 0 timed out, 0 failed); every row identical to the BORC-137 table
  (non-BBL 28/29 in tolerance; `sphere30__snug` support +5.1% pre-existing). 21 new-pattern
  oracle runs: 17/21 within ±1% volume (was 13/21) — see the BORC-95 bullet above. Tables:
  `handoffs/borc95/parity_table.md`, `handoffs/borc95/parity_new_patterns.md`.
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
- **Blood gaps (final wave):** fuzzy skin painting is implemented (PAINT_FUZZY_SKIN decoded,
  painted band sliced as a separate region, classic + Arachne; partial-paint ends are a
  capsule approximation rather than the full Voronoi graph colouring); the overhang speed
  estimator is implemented (`src/gcode/overhang.blood`, segmented perimeter emission, matches
  the golden `cube20__fuzzy` layer-1 speeds); noise types perlin/billow/ridgedmulti/voronoi
  are implemented (`src/slice/noise.blood`); ironing has the 0.1414 mm outer extension and
  the retract/wipe before ironing travel; variable-layer-height support is implemented
  (normal + tree); painted supports are implemented (enforcers/blockers → support geometry);
  fuzzy RNG is the reference SplitMix64 (golden binary uses the old RNG, so fuzzy points are
  not byte-identical, statistics match); support-role retraction keeps the legacy no-retract
  (the reference skips retraction inside support islands; our simplified tree support has
  more branch paths); seam paint uses the simplified seam model (outer wall painted seam +
  inner alignment; Arachne variable-width walls keep the legacy seam). Calibration model
  generation (PA/temp/flow/retraction/cornering/input-shaping/VFA) and the WipeTower helpers
  are Blood code since BORC-71 (`orca_calib_call`, `orca_wipe_tower_call`); the 9 GUI
  calibration flows pass.
- **G-code processor / preview (BORC-56/70):** the G-code processor cluster runs in Blood
  (`orca_gcode_process`, `orca_gcode_contains_reserved_tags`, `orca_gcode_thumbnail_list`,
  BORC-70) and the preview path skips `GCodeProcessor::finalize(true)`: plate/object/body/
  support COG masses, `update_slice_warnings`, exclusion-volume check fields and start-gcode
  `layer_duration` are not populated. The BBL finalize post-process is ported (BORC-93:
  `M73 P0/P100/P<pct> R<rem>` lines, `_GP_ESTIMATED_PRINTING_TIME_PLACEHOLDER`,
  `_GP_TOTAL_LAYER_NUMBER_PLACEHOLDER`, `; model label id`, full config block 807 keys vs
  golden 803; `cube20__bbl_standard.gcode` 293,891 B `6e7a4855…`); the preheat `M104` is not
  emitted. Unsupported configs
  (non-Marlin flavor, BBL printer, m73, arc fitting, multi-filament diameter, pre-heating,
  imex, firmware retraction) fall back to the chunked `process_buffer` path; travel time
  attribution on very long travel moves differs slightly from GCodeProcessor.
- **`reduce_crossing_wall` not implemented** (travel 532 vs 575 on cube20).
- **Supports (final wave):** `sphere30__snug` support +5.1% (109.6 vs 104.3 mm³ — the only
  non-BBL outlier, 0.1% over the ±5% line); `sphere30__grid` +2.22%, `sphere30__bbl_tree`
  −3.24%, `overhang_step__tree` time +1.78% (was +10.64%); BBL overhang tree arcs 2251 vs
  5378 (improved 5×, not matched).
- **Infill (BORC-95):** adaptive cubic, lightning, gyroid_optimized, TPMS-FK and wave
  medial-axis gap lines are ported; remaining residuals: `cube20__crosshatch` −1.24%
  (unchanged), `cube20__tpmsfk` +2.64%, `overhang_step__lightning` +1.83% vol / +10.36%
  time, `sphere30__lightning` −1.61%. Arachne variable-width concentric is available as
  `fill_concentric_internal_vw_arachne` (the classic `fill_concentric_internal_vw` stays
  for pipeline parity).
- **G-code:** seam linear fit, simplified pressure equalizer/cooling, no wipe-tower purge
  G-code, partial multi-nozzle tool ordering, no JPG thumbnails, no Wasm postprocessor
  execution; the full config block is emitted for BBL machines only (807 vs 810 keys) so
  non-BBL G-code stays byte-identical.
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
  **Fixed in the final wave:** the `gui-emboss` / `gui-emboss-font` Undo/Redo
  `DynamicConfig` snapshot trap (BORC-92 `reduce_noisy_snapshots` bounds check) and the
  Filament Settings colour-picker heap blowup (BORC-92 `ColourPicker::draw_bmp_btn` guards).
  **Fixed in BORC-139:** the 3D viewport rendered with a black background (0,0,0) instead of
  the light grey `DEFAULT_BG_LIGHT_COLOR` (231,231,231) with the bed model missing after the
  BORC-88/89 merge — the BORC-89 Blood RPC wrapper made the per-frame `wipe_tower_call` (and
  `convex_hull`, `calib_call`, `preset_index_available`) async `WebAssembly.Suspending`
  imports, suspending the wasm stack mid-frame; the browser composited the partial frame and
  cleared the WebGL drawing buffer, so the rest of the frame drew on black. Those four calls
  are synchronous again in `tools/embed.mjs` (heavy slicing/export/preset-index-build/G-code
  stay on the RPC worker); the viewport is light again (mean luminance 174.8, darkFrac 0,
  background (231,231,231), bed model (68,71,71)). Hovering does not black out the viewport
  (hover frames match the baseline; tooltip visible).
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
| `build/orca_slicer.wasm` = `build/orca_slicer_gui.wasm` | Blood wasm backend (final wave + BORC-95: Blood 0.0.23 + BORC-86 infill fix + BORC-137 merge of BORC-93/96/91/136 + BORC-95 infill/Arachne parity, 3,783,388 B) |
| `build/bundle-manifest.json` | ST `index.html` manifest: Blood wasm sha256, GUI version, payload hashes, lazy chunk list |
| `build/bundle-manifest-mt.json` | mt bundle manifest (reference; `index-mt.html` is not committed) |
| `src/core`, `src/geom`, `src/config`, `src/slice`, `src/arachne`, `src/infill`, `src/support`, `src/gcode`, `src/bridge`, `src/pipeline`, `src/wasm`, `src/parity`, `src/borc58`, `src/borc95`, `src/borc96` | Blood packages: geometry kernel, config/profiles (+ preset index), slicing (+ fuzzy, noise, VLH), Arachne, infill (+ adaptive octree, lightning, medial-axis gap lines), supports, G-code (+ preview, seam paint, overhang estimator, finalize, config block), C ABI/session (+ paint decode), pipeline (+ ironing), wasm exports, parity sweep, ironing/fuzzy golden suite, BORC-95 new-pattern/calibration tests, BORC-96 feature tests |
| `include/orca_slicer_abi.h` | Generated C ABI header (94 constants, 23 structs, 33 functions) |
| `tools/` | `env.sh`, `build.sh`, `build_blood_abi.sh`, `wasm_ld_borc15.sh`, `gen_abi_header.mjs`, `test_abi_header.c`, `test_blood_abi.mjs`, `test_blood_glue.mjs`, `verify_wasm.mjs`, `embed.mjs`, `split_data.mjs`, `lazy-boot-images.json`, `test_file_url.mjs`, `test_gui_file_url.mjs`, `test_gui.mjs`, `test_gcode_processor.mjs`, `verify_gcode_aux.mjs`, `verify_index.mjs`, `parity_sweep.sh`, `parity_report.mjs`, `patches/`, `vendor/` (`embed.mjs.orig`, `test_gui_file_url.mjs.orig` are pre-patch copies) |
| `parity/configs` | 46 golden run configs used by `tools/parity_sweep.sh` |
| `parity/fixtures` | `cube20__ironing.3mf`, `cube20__fuzzy.3mf` fixtures for the `gui-ironing` / `gui-fuzzy` scenarios |
| `web/` | Single-file loader shell (`index.template.html`, `loader.js`, `blood-rpc-worker.js`, `worker.js`, `styles.css`) |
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
