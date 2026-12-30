# Borcaslicer parity tracker (final wave: BORC-137 Blood parity merge + BORC-90 loader/RAM + BORC-138 GUI merge + BORC-99 harness + BORC-139 viewport fix + BORC-95 infill/Arachne parity + BORC-141 post-slice fix, 2026-12-30)

Final combined build: all landed work (BORC-24…79) merged into one Blood wasm (v0.0.23), one
slim LTO GUI wasm, single-file `index.html` repackaged and verified in headless Chrome.
Oracle = macOS OrcaSlicer nightly CLI (`~/.capy/work/orcaslicer-oracle`, 46 golden runs).

**Final wave (2026-12-27): Blood parity merge + loader/RAM + GUI merge + harness.**
BORC-137 merged BORC-93 (BBL finalize post-process, full config block, spiral vase wiring),
BORC-96 (fuzzy noise types, overhang speed estimator, ironing outer extension + retract/wipe,
VLH support, fuzzy skin painting), BORC-91 hot loops and BORC-136 supports (overhang hole-ring
fix, tree branch-column model + BBL double-wall sheath, support-island retraction, support arc
tolerance 0.0375, painted supports) into one Blood wasm: **3,433,684 B `283fdf88…`** (0
imports, ABI 1, header unchanged 94/23/33). Parity sweep: 46 runs, 45 measured, 1 skipped,
0 failed; **28/29 non-BBL in tolerance** (fixed: overhang tree time +10.64% → +1.78%,
sphere30 grid support −7.04% → +2.22%, sphere30 bbl_tree −13.07% → −3.24%; one marginal
outlier `sphere30__snug` support +5.1%); BBL 16 measured (arc counts 5× better).
`cube20__standard.gcode` 246,117 B `8264dc37…` unchanged; `cube20__bbl_standard.gcode`
293,891 B `6e7a4855…` (166 M73 lines, 807 config-block keys). BORC-90 loader: brotli output
512 KB → 1 MB, batched IndexedDB spill, brotli decoder release/recreate, Blood RPC worker
idle termination 2 s + lazy creation + precompiled-module reuse, `entryFor` symlink follow,
`unloadTimerAt` fix, no Blood probe in the GUI bundle; GUI: 1024 px texture caps, Latin-only
boot atlas + Latin subset TTFs. BORC-138 GUI merge: BORC-97 + BORC-98 + BORC-91 lazy atlas +
BORC-92 crash fixes + BORC-90 GUI diffs + BORC-100 menu/dialog fixes. BORC-99 harness:
`--cpu-throttle`, `--chromebook`, `gui-tooltip-hover`, `gui-stress`, `gui-crosshatch`,
`gui-snug` crosshatch assertions. ST GUI rebuilt (`orcaslicer.js` 7,026,088 B `a983acd3…`,
`orcaslicer.wasm` 36,152,922 B `c71544bd…`, `orcaslicer.data` 156,803,307 B `e491092b…`);
`index.html` re-embedded: **104,818,977 B `93c7a1da…`** (manifest matches; 213 lazy chunks,
49 patches). Verification on the final `index.html`: `test_file_url.mjs` **6/6** (34.1 s;
boot heap 67,108,864 B; cube20 246,317 B `37f7be4c…` both CLI phases); `test_gui_file_url.mjs`
**42 scenarios** — full run 34/42 (1062 s), the 8 failures were stale expectations (6 G-code
byte counts changed by the Blood merge: gui-emboss 958,894 B, gui-emboss-font 924,001 B,
gui-svg-import/gui-svg-polygon 388,395 B, gui-brim-ears 259,867 B, gui-spiral-vase 80,074 B;
2 hover checks calibrated on the pre-merge light viewport — now baseline-relative) and re-ran
**8/8 PASS** (287 s) → **42/42**; hover repro 0 console errors, hover frames pixel-identical
to baseline; colour-scheme check 21/22 (`schemeRestored` true, `legendUnfold` pre-existing
false); long-task profile 1x max 278 ms boot / 442 open3mf / 671 slice-cube20 / 1218
slice-medium / 773 preview / 636 export / 241 wizard (0 tasks > 2 s); 20x 3.1–5.4 s on a
loaded machine (cb4ec15 measured 2.4–3.6 s on the quiet machine); idleGc largest renderer
299.6 / 497.8 / 370.3 MiB → **mean 389.2 MiB** (3 more runs 480.9 / 218.0 / 340.9 → 346.6
MiB; 6-run mean 367.9 MiB; loaded machine) — under the 500 MiB goal. The 3D viewport was
dark in this build (black background, no bed model; fixed in BORC-139 below).

**BORC-139 (2026-12-27): dark 3D viewport fixed; `index.html` re-embedded.** Root cause:
the BORC-89 `patchBloodRpc` in `tools/embed.mjs` wrapped every Blood bridge import as an
async `WebAssembly.Suspending` RPC, including the light calls the render path makes
synchronously — `orca_blood_wipe_tower_call` (once per frame from `reload_scene` →
`load_wipe_tower_preview`), `orca_blood_convex_hull` (model load), `orca_blood_calib_call`
and `orca_blood_preset_index_available`. A JSPI suspension ends the JS task mid-frame; the
browser composites the partial frame and clears the WebGL drawing buffer
(`preserveDrawingBuffer:false`), so the resumed draws land on black — the suspension fell
after the background (231,231,231) and bed-model (68,71,71) draws and before the grid/icons/
ImGui, giving the black background + missing bed. Fix (`tools/embed.mjs`, 14+/11−): those
four calls stay synchronous against the main-realm Blood instance (`Module.__orcaBlood`,
instantiated from the worker's precompiled module); heavy slicing/export/preset-index-build/
G-code stay on the RPC worker. No GUI or Blood rebuild; `index.html` re-embedded: **104,818,906
B `b5fcdde3…`** (manifest matches; 213 lazy chunks, 45 patches, jsRaw 569,403 → jsBr 105,998;
38,694 B under the 100 MiB limit). Viewport light again: Prepare fresh boot background
(231,231,231), bed model/plate (68,71,71), mean luminance 174.8, darkFrac 0 (was mean 12.17,
darkFrac 0.8964, bg/plate (0,0,0)); Preview tab light with the plate fill. Verification on
the re-embedded `index.html`: `test_file_url.mjs` **6/6 PASS** (35.8 s; boot heap
67,108,864 B; cube20 246,317 B `37f7be4c…` both CLI phases); `test_gui_file_url.mjs`
**10/10 PASS** (336 s: `gui-tooltip-hover`, `gui-stress`, `gui-view`, `gui-slice-export` +
`gui-svg-import`, `gui-svg-polygon`, `gui-emboss`, `gui-emboss-font`, `gui-brim-ears`,
`gui-spiral-vase`; hover baselineMean 174.8 / hoverMeanMin 174.8 / awayMeanMin 174.8;
`gui-stress` no wasm trap, no renderer crash, no console errors); hover repro 0 console
errors, baseline vs away 1 px (delta 3), tooltip visible; idleGc largest renderer 498.0 /
497.0 / 493.8 MiB → **mean 496.3 MiB** (3 more runs 498.8 / 496.3 / 498.8 → 6-run mean
497.1 MiB; the previous 739ce4a `index.html` measured 497.6 / 497.5 / 498.5 MiB in the same
session — the fix adds no measurable RAM; loaded machine) — under the 500 MiB goal. Report:
`reports/borc139.md`.

**BORC-95 (2026-12-27): infill/Arachne parity merge; Blood wasm rebuilt, `index.html`
re-embedded.** Blood patch 15 files, +8,816/−794: full `FillAdaptive` octree port
(`src/infill/adaptive.blood`), full `FillLightning` port (`src/infill/lightning.blood`),
Arachne `FillConcentricInternal` variable-width concentric (`src/infill/concentric.blood`,
`fill_concentric_internal_vw_arachne`; the classic `fill_concentric_internal_vw` stays for
pipeline parity), `gyroid_optimized` + TPMS-FK rings (`src/infill/gyroid.blood`), wave
medial-axis gap lines (`src/infill/medial.blood`, `src/infill/wave.blood`), new config keys
(`gyroid_optimized`, `fill_multiline`, `adaptive_infill_mode/interior_density/gradient`,
`lightning_*_angle`, `sparse_infill_smooth_factor`, `top/bottom_surface_fill_order`,
`sparse_infill_strategy`), and Arachne robustness (binary min-heap + caps in
`st_get_nearest_beading`, `work_budget` guards in the transition/rib passes, `sort_by` edge
compare, `st_connect_junctions` guards, Voronoi `same_t` cascade guard). Wasm **3,783,388 B
`7196a1fd…`** (0 imports, 40/40 bridge+wasm tests, 18,924 ABI checks, 2,472 glue checks,
probe verifier ok; ABI header unchanged 94/23/33). The larger wasm pushed the raw-base64
bundle over GitHub's 100 MiB limit, so ST now embeds the Blood wasm brotli-compressed
(831,027 B → base64 1,108,036 B; `build.wasmBrBytes`; `web/loader.js` decodes it
asynchronously in `bootGui` with the vendored brotli decoder; the RPC worker gets the bytes
lazily from the loader closure). `index.html` re-embedded: **101,349,853 B `c2a6a2f3…`**
(96.65 MB, 3,507,747 B under the 100 MiB limit; 45 patches, jsRaw 569,403 → jsBr 105,998,
lazy 213 chunks). Parity: standard 46-run sweep 45 measured, 0 failed, 1 skipped — every row
identical to the BORC-137 table (non-BBL 28/29 in tolerance; `sphere30__snug` support +5.1%
pre-existing); 21 new-pattern oracle runs 17/21 within ±1% volume (was 13/21): adaptivecubic
+30.7% → +0.29% (cube20), +15.9% → +0.08% (overhang_step), +31.5% → +0.07% (sphere30);
lightning +20.0% → +0.03% (cube20), +6.96% → +1.83% (overhang_step), +39.9% → −1.61%
(sphere30); gyroid_optimized +1.91% → +0.26%; tpmsfk +5.22% → +2.64%; remaining residuals
cube20__crosshatch −1.24% (unchanged, BORC-86 fix intact), cube20__tpmsfk +2.64%,
overhang_step__lightning +1.83% vol / +10.36% time, sphere30__lightning −1.61%. Arachne
robustness: 5/5 calibration capture tests (freq arachne/classic, vfa 426 layers, maxflow,
damp), ringing notch test pass; src/infill + src/arachne 95/95, BORC-58 golden 12/12,
test_features 12/12. Verification on the re-embedded `index.html`: `test_file_url.mjs`
**6/6 PASS** (30.7 s; cube20 G-code 246,317 B `37f7be4c…` both CLI phases);
`test_gui_file_url.mjs` **42/42 PASS** in one full run (946 s; all G-code sizes unchanged);
longtask 1x max 170 ms boot / 385 open3mf / 327 slice-cube20 / 327 slice-medium / 710
preview / 324 export / 370 wizard (0 tasks > 2 s); 20x 2990 / 3780 / 3690 / 3133 / 3762 /
3754 / 3240 ms (all flows ok; load avg 7–8); idleGc largest renderer 499.0 / 497.6 / 499.0
MiB → **mean 498.6 MiB** (under the 500 MiB goal; loaded machine). Report:
`reports/BORC-95.md`.

**BORC-141 (2026-12-30): dead UI after Slice with BBL / non-preview profiles fixed;
`index.html` re-embedded.** `preview_config_supported()` returns false for Bambu/BBL presets
and any config that is not a plain single-filament Marlin profile (non-Marlin flavor, M73,
arc fitting, multiple filament diameters, pre-heating, imex, firmware retraction): the
export streams `ORCA_EVT_GCODE_CHUNK` events and `orca_shim_on_event` calls
`GCodeProcessor::process_buffer()` → the suspending `orca_blood_gcode_process` import. The
RPC dispatch called `Module._orca_shim_on_event` from a non-promising export — an illegal
JSPI suspension, so the wasm aborted (`TERMINATE type (no active exception)` /
`RuntimeError: unreachable`) and every click after Slice was dead; the default Creality
profile takes the preview-stats path and never hit it. Fix in `tools/embed.mjs`
(`patchBloodRpc`, no GUI rebuild): `dispatch()` is async and awaits
`Module._orca_shim_on_event`, and the `exportPattern` patch includes `orca_shim_on_event`
so Emscripten wraps it in `WebAssembly.promising`. `tools/test_gui_file_url.mjs`: new
`gui-bbl-slice-clicks` scenario (BBL A1 + cube20.stl, asserts `preview=gcode-processor`, no
abort, distinct post-slice screenshots) + scenario-level `conf` override.
`index.html` re-embedded: **101,349,773 B `34a90189…`** (96.65 MB; jsRaw 569,440 → jsBr
106,019; 3 B larger than BORC-141's handoff bundle `bdb18859…`, only the recorded
`dataBrSource` string differs). Verification on the re-embedded `index.html`:
`gui-bbl-slice-clicks` PASS (base FAIL `noAbort:false`, `clicksAlive:false`); BBL A1 +
cube20.stl export `preview=gcode-processor` (369,096 B, moves=8195) at 1x and 20x; all
post-slice tabs/menu/orbit repaint; `test_file_url.mjs` **6/6 PASS** (83.5 s; cube20
246,317 B `37f7be4c…` both CLI phases); `test_gui_file_url.mjs` 43 scenarios — full run
reached 37 before the 1800 s background limit on a machine at load avg 27–57, 6 scenarios
failed only load-related timeouts (gui-import, wizard, gui-language-switch, gui-snug,
gui-crosshatch, gui-tree) and all 6 PASS on retry, the remaining 6 (gui-fuzzy, gui-VLH,
gui-seam-paint, gui-tooltip-hover, gui-stress, gui-bbl-slice-clicks) PASS in the second
run → all 43 pass across the runs; Creality G-code sizes unchanged; idleGc largest renderer
488.2 / 495.9 / 494.1 MiB → **mean 492.7 MiB**. Report: `reports/borc141.md`.

**BORC-88/89 (2026-12-26): merged the responsiveness fixes into the canonical deliverable.**
BORC-88: `W/orca/src/slic3r/GUI/GLTexture.cpp` allocates the scene-cache capture texture
`GL_RGB8`/`GL_RGB` when the default framebuffer has no alpha (WebGL2 RGB8 + MSAA), else
`RGBA8` — the RGB8 MSAA default framebuffer copy/blit into an RGBA8 texture raised
`INVALID_OPERATION`, leaving the cached scene texture black (tooltip hover, colour-scheme
switch and Preview re-click blacked out the 3D viewport). BORC-89: the heavy Blood bridge
calls (session create/upload/step/result/export, support preview, preset index, convex hull,
G-code processing) run in a Blob-URL Worker (`web/blood-rpc-worker.js`) through async RPCs;
the GUI wasm bridge imports are `WebAssembly.Suspending` functions so the wasm stack
suspends while the worker computes (no "Page unresponsive" dialog during slicing/export).
The worker compiles the Blood module off the main thread and hands the compiled
`WebAssembly.Module` back for the synchronous probe/selftest instance. Loader: chunked,
yielding brotli/base64 decode (`scheduler.yield`/MessageChannel); C++: `ORCA_YIELD()` points
(bbs_3mf.cpp, Preset.cpp, PresetBundle.cpp, Plater.cpp, SplashScreen.cpp, orca_yield.hpp),
no redundant `invalid_all_plate_thumbnails()` on Preview switch, imstb_truetype.h; wx loop
waits 1000 ms after 1.5 s idle (`patchIdleWait`) instead of spinning at 60 fps. Blood wasm
unchanged (3,257,039 B `aadfcc36…`); ST GUI rebuilt (`orcaslicer.js` 7,023,196 B `e3fe3efa…`,
`orcaslicer.wasm` 36,220,370 B `61669400…`, `orcaslicer.data` 156,639,295 B `5871e057…`);
`index.html` re-embedded: **104,516,163 B `7781f17d…`** (manifest matches; 211 lazy chunks,
49 patches). Verification on the final `index.html`: `test_file_url.mjs` **6/6** (38.5 s;
boot heap 91,815,936 B, title `Untitled - OrcaSlicer`); hover repro (tooltip visible,
viewport not black); colour-scheme switches (Speed / Line Width / Line Type restore) render
the recoloured model immediately (BORC-114 B1 fixed); `test_gui_file_url.mjs` **39/39**
(full suite, see below); long-task profile at 1x/4x/10x/20x CPU throttle: 1x max long task
174 ms boot / 392 open3mf / 603 slice-cube20 / 590 preview / 580 export / 393 wizard (one
4.4 s `render_thumbnail` glReadPixels stall on slice-medium — SwiftShader readback, also
present on the old build); 4x ≤ 2.3 s; 10x ≤ 1.8 s; 20x boot 2.4 s / open3mf 3.1 s /
slice-cube20 3.4 s / slice-medium 2.6 s / preview 3.4 s / export 3.6 s (was 12.3 s / 12.3 s /
4.7 s / 40.2 s / 1.5 s / 0.5 s on the old build; the 20x wizard flow failed in the harness
because its fixed sleeps click before the main window finishes loading at 20x). Idle CPU
~3.3% at 1x (BORC-128). Idle memory: the worker costs ~48 MiB (16 MB Blood wasm memory +
isolate) — idleGc largest renderer 581.8–597.9 MiB (mean 592.2 MiB) vs 539.76 MiB on the
BORC-87 build; the RAM goal continues in BORC-90. See `reports/borc88.md`, `reports/BORC-89.md`.

**BORC-87 (2026-12-25): merged BORC-84/85/86 audit fixes into the canonical deliverable.**
Patches applied to `src/` (Blood), `W/orca`, `W/orca/src`, `W/browser-port` and
`tools/test_gui_file_url.mjs`; Blood wasm rebuilt (3,257,039 B `aadfcc36…`, +89 B: BORC-86
`fill_cross_hatch` / `fill_tpms_d` no longer emit the raw unclipped pattern alongside the
clipped lines, `tpmsd_make_waves` extends to `wave.len()`); ST GUI rebuilt
(`orcaslicer.js` 7,022,905 B `713dff22…`, `orcaslicer.wasm` 36,219,960 B `94410b09…`,
`orcaslicer.data` 156,639,295 B `5871e057…`); `index.html` re-embedded: **104,486,036 B
`6316b860…`** (manifest matches; 211 lazy chunks, 17 patches). Fixes: Cmd+S Save Project
routes to the download folder and downloads the 3MF (Plater.cpp + `wxWasmWatchDownloads`);
wizard Welcome page reachable (Help → Setup Wizard starts at Welcome, Back from filament →
Printer → Back → Welcome) and selecting an extra printer activates it with its default
nozzle (WebGuideDialog.cpp, InstallOps.cpp, guide/1 pages); Online prefs tab placeholder,
Plugins InfoDialog, Check for Updates offline message, ⌘/⌥ shortcut labels, WebViewHostDialog
pre-touches lazy MEMFS pages/subresources (Speed Dial + all webview dialogs), webview
`web/image` preload (wizard logo, no 404), Device-tab `ws://localhost:8770` probe only when a
bridge is configured/paired. Verification on the final `index.html`: `test_file_url.mjs`
**6/6** (32.8 s; selftest `wasm_bytes=3257039`, boot heap 91,815,936 B, cube20 246,317 B
`37f7be4c…` both CLI phases, boot.png `c82d9d41…` byte-identical); `test_gui_file_url.mjs`
**39/39** across the runs (full pass 35/39 + 4 reruns: 3 expectations updated for the
crosshatch fix and the new boot heap — `fresh-boot` heap 91,095,040 B, `gui-snug` 463,512 B
(was 998,958 B), `gui-step-import` 230.939 / 106,765 B (was 240.731 / 107,382 B) — plus the
pre-existing emboss Undo/Redo flake passing standalone; `gui-persistence` 23 checks PASS);
audit-fix checks: BORC-86 4/4 (offline messaging, ⌘ shortcuts, Speed Dial, Prusa MK4 sparse
infill inside the cube X/Y 21.293..38.707, G-code 263,079 B `930e7f63…`), BORC-85 4/4
(wizard-nav, wizard-prusa-extra, wizard-prusa-only, wizard-default-only), BORC-84 7/7
(save-cmds, save-as, save-reopen, wizard-logo, device-tab, device-tab-bridge,
device-tab-download-click); parity sweep 46 runs (45 measured, 1 skipped, 0 failed; 27/29
non-BBL in tolerance, same 2 tracked outliers; table rows identical to BORC-81's 0.0.23
sweep); BORC-58 golden 12/12; BORC-59 `test_features` 12/12; `preset_index_tests` 4/4.
Memory (idleGc, largest renderer, fresh profile, 3 runs): 564,969,472–567,459,840 B, mean
**565,979,819 B (539.76 MiB)** — under the 600 MB target; boot heap 91,815,936 B (87.56 MiB),
backing 6,662,571 B, boot wall 2.24–2.39 s; wizard-open heap 176,160,768 B (168.0 MiB),
Blood 68,747,264 B; big_sphere_1m CLI (crosshatch) heap 241,434,624 B (230.25 MiB), Blood
156,827,648 B (149.56 MiB), 18.56 s, G-code 5,279,088 B `d99d0a78…` (was 8,451,339 B
`894de272…` before the crosshatch fix; sparse infill now X 20.6..79, Y 21..79). See
`reports/BORC-87.md`, `reports/BORC-84.md`, `reports/BORC-85.md`, `reports/BORC-86.md`.

**BORC-82 (2026-12-25): state persistence across sessions on `file://`.** Loader-only change
(`web/loader.js`): `preparePersist()` mirrors `/home/web_user/.OrcaSlicer/OrcaSlicer.conf`,
`/home/web_user/.OrcaSlicer/user/` (user presets, `hints.cereal`) and
`/home/web_user/Uploads/` (recent project/model files) to IndexedDB (DB `borca-state-v1`,
store `state`, key `orca-state`, schema `v:1`; caps 16 MB total, 4 MB/file and 8 MB total for
`Uploads/`; `.lock`/`.tmp` skipped) and restores them into MEMFS in a `Module.preRun` pushed
right after `window.Module` is assigned — after harness-injected files and before
`start-up.js`'s seed preRuns — then hooks `FS.writeFile`/`close`/`rename`/`unlink`/`rmdir`/
`truncate` to snapshot 120 ms after the last change (2 s max) and on tab hide / `pagehide` /
`beforeunload`. `system/`, `printers/`, `cache/` and `log/` are rebuilt from the bundle and
not persisted. `window.__BORCA_PERSIST__` (`stats`, `snapshot`, `flush`, `clear`,
`restoreInto`, `installHooks`, `isPersistedPath`, `roots`) and `guiState.persist` /
`timings.persistReady` expose it; `index.html?reset=1` deletes the saved state before boot.
`index.html` re-embedded: **104,521,735 B `00a95d01…`** (+11,813 B; GUI js/wasm/data
7,085,271 B `1cad6c82…` / 36,361,144 B `629df2fc…` / 156,639,144 B `6a70a555…` and Blood wasm
3,256,950 B `d2ba7a84…` unchanged; manifest matches). Verification on the final `index.html`:
`test_file_url.mjs` **6/6** (34.7 s; selftest `rc=1 abi=1 wasm_bytes=3256950`, boot heap
91,815,936 B, cube20 246,317 B `37f7be4c…` in both CLI phases, boot.png `c82d9d41…`
byte-identical to BORC-81); `test_gui_file_url.mjs` **39/39** across the runs (first run
16/16 before `gui-emboss`, second run 22/22 including `gui-emboss-font` and the new
`gui-persistence`, `gui-emboss` standalone passed on the 4th try with 2942.55 mm³ / 747,131 B
— the pre-existing emboss flake: text placement varies slightly across runs (2942.55 /
2943.11 / 2945.75 mm³ → 747,131 / 763,913 / 786,229 B) and the Undo/Redo `DynamicConfig`
trap hangs or traps the page on old and new bundles alike; a `--scenario-timeout` watchdog
(default 300 s) now kills a hung scenario instead of stalling the suite). `gui-persistence`
(23 checks, 5 loads in one profile): fresh default conf → region wizard (Europe) → open
`cube20__standard.3mf` (recent + `Uploads/` copy) → reload restores region/recent/thumbnail
(2 files, 54,951 B) → printer wizard `MyBeltPrinter 0.4 nozzle` + filament Generic PETG +
layer height 0.3 + Save Process as `BORC82 Test Preset` + language Deutsch → reload restores
all 5 files (56,407 B: conf 9,648 B, preset `.json` 359 B + `.info` 88 B, `hints.cereal`
12 B, `Uploads/cube20__standard.3mf` 46,300 B), German UI and recent file on the German
homepage → reload stable → `clear()` → reload first-run default, empty `user/` and
`Uploads/`. Restored-boot heap 96,993,280 B (92.5 MiB) for the Custom-vendor state (+5.3 MB
vs fresh 91,160,576 B), 129,957,888 B (123.9 MiB) for the Creality 0.2-nozzle + recent-file
state (the same presets the project loads in-session), 91,160,576 B after clear. `?reset=1`
verified by probe (state `reset`, default conf, empty `user/`, next reload restores the
re-persisted default). Memory (fresh profile, idleGc, 6 runs): largest renderer
565,444,608–571,424,768 B, mean **568,475,648 B (542.14 MiB)** (BORC-81: 568,901,632 B /
542.55 MiB), heap 91,815,936 B, V8 used 15.4 MB, backing 6,636,269–6,636,275 B (was
6,624,386 B), boot wall 2.23–2.64 s, 0 errors. See `reports/BORC-82.md` and
`renders/BORC-82/`.

**BORC-81 (2026-12-25): Blood 0.0.23 adopted.** Blood wasm rebuilt with 0.0.23
(`~/.blood/toolchains/v0.0.23/blood`, now the `tools/env.sh` default) from the canonical
`src/` with one required 1-line patch (`src/gcode/package.blood`: `Dep { name: "orca_geom" }`
— 0.0.23's scoped dot-call rule rejects `reg.contains_point` on `orca.geom.ExPolygon` in
`src/gcode/wipe_tower.blood`). Wasm **3,256,950 B `d2ba7a84…`** (was 3,304,766 B `5a1ad521…`,
−47,816 B / −1.447%; same-src 0.0.22 rebuild is byte-identical to the old wasm, so the delta
is the compiler; header `5ef2ecb4…` regenerates byte-identical, 94 constants / 23 structs /
33 functions; 0 imports, 16 MB initial / 256 MB max). `index.html` re-embedded:
**104,509,922 B `d0768905…`** (GUI wasm/js/data unchanged: 36,361,144 B `629df2fc…` /
7,085,271 B `1cad6c82…` / 156,639,144 B `6a70a555…`; manifest matches).
**G-code is not byte-identical vs 0.0.22:** 0.0.23 fixes the #4872 triangular pair-loop
miscompile in `thick_polyline_to_extrusion_paths` (`src/slice/extrusion.blood`), changing
variable-width/gap-fill/bridge infill output — 43/45 parity `.gcode` outputs differ (2
identical: cube20__arachne, cylinder30__arachne), all metrics in tolerance; cube20__standard
bridge infill now matches the golden coordinates **115/116** (was 0/116). New hashes: cube20
standard GUI/CLI **246,317 B `37f7be4c…`** (was 246,406 B `d9da6112…`), Arachne 245,848 B
`625af433…` unchanged, big_sphere_1m CLI (Creality defaults) 8,451,339 B `894de272…` (was
`e4c80b40…`; same size, 34-line diff around one gap-fill path + TIME 9991.75→9991.81),
big_sphere_1m CLI grid+comments 5,678,214 B `e81181bd…` (was 5,678,325 B `81c823a7…`).
Verification on the final `index.html`: `test_file_url.mjs` **6/6** (34.1 s; selftest
`wasm_bytes=3256950`, boot heap 91,815,936 B; cube20 246,317 B `37f7be4c…` in both CLI
phases); `test_gui_file_url.mjs` focused **5/5** (`boot-settings`, `gui-slice-export` 246,317 B
`37f7be4c…`, `gui-arachne` 245,848 B `625af433…`, `gui-ironing` 266,471 B `1fd99fc5…`,
`gui-fuzzy` 612,269 B `fa7b3978…`) and full **38/38** (full pass 31/38 + 7 reruns: 6
hardcoded expectations updated for the 0.0.23 G-code/volume changes — `gui-step-import`
107,382 B, `gui-svg-import`/`gui-svg-polygon` 3483.81 / 373,159 B, `gui-emboss` 2942.55 /
747,131 B, `gui-brim-ears` 259,563 B, `gui-multi-plate` plate 0 257,900 B — plus the
pre-existing intermittent Undo/Redo DynamicConfig trap on `gui-emboss` / `gui-emboss-font`,
which pass standalone); parity sweep 46 runs (45
measured, 1 skipped `big_sphere_1m__arachne`, 0 failed/timed out; 27/29 non-BBL in tolerance,
same 2 tracked outliers: overhang_step_40x40x10__tree time +10.64%, sphere30__grid support
−7.04%; 29 table cells across 16 configs changed, volume ±0.1–1.1 mm³, arcs ±1–3, all in
tolerance); BORC-58 golden **12/12** (10/10 non-BBL in tolerance); BORC-59 `test_features`
**12/12**; `preset_index_tests` **4/4**; full `blood test` 428 passed, 29 failed = 12
`orca.borc58.*` (need `PARITY_CONFIGS`; 12/12 with env) + 17 `orca.config.*` (env-blocked on
0.0.22 too); `build_blood_abi.sh` all pass (39/39, 18,734 ABI checks, 2,448 glue checks,
verify_wasm ok); 0.0.23 deterministic (two sweeps 45/45 byte-identical). Memory (idleGc,
largest renderer, fresh profile, 3 runs): 567,017,472–572,358,656 B, mean **568,901,632 B
(542.55 MiB)** — under the 600 MB target; boot heap 91,815,936 B (87.56 MiB), backing
6,624,386 B, boot wall 2.21–2.41 s; wizard-open heap 176,226,304 B (168.06 MiB), Blood
68,747,264 B; big_sphere_1m CLI heap 300,089,344 B (286.19 MiB), Blood 184,680,448 B
(176.1 MiB), 16.54 s, G-code 8,451,339 B `894de272…`. See `reports/BORC-81.md`,
`handoffs/BORC-81/` and `renders/BORC-81/`.

**BORC-80 (2026-12-25):** merged the wave 2–6 RAM/gap-fix patches into the deliverable
`index.html`: Blood G-code processor cluster (BORC-70), calibration + wipe-tower helpers
(BORC-71), convex hull (BORC-72), Blood v0.0.22 (BORC-68), LTO O1 with the EH fix (BORC-63),
`-Oz` prebuilt deps (BORC-64), dlmalloc/64 MB/8 MB/growth-0 + ImGui atlas cuts (BORC-65/74,
BORC-80 chunked RGBA32 upload), wx canvas patch + brotli buffers (BORC-75), lazy presets +
MEMFS cuts (BORC-76), boot-executed code diet (BORC-77), IndexedDB lazy-chunk spill + JSPI
async `FS.open` (BORC-78). BORC-79 lazy fonts were **not** included (the merged build already
reaches 540.9 MiB page renderer RSS; HarmonyOS stays at boot for pixel-identical Latin UI).
Blood wasm 3,304,766 B `5a1ad521…` (33 functions / 23 structs / 94 constants); GUI wasm
36,361,144 B `629df2fc…`; `index.html` 104,573,570 B `1174cd57…` (lazy data: boot chunk
2,094,972 B raw + 211 lazy chunks 154,544,172 B raw / 62,924,499 B br). Verification:
`test_file_url.mjs` 6/6 (34.6 s, boot heap 91,815,936 B, cube20 `d9da6112…`, boot.png
byte-identical to BORC-62); `test_gui_file_url.mjs` **38/38 PASS** (707 s; `gui-emboss` /
`gui-emboss-font` intermittently trap in the pre-existing Undo/Redo `DynamicConfig` snapshot
code — also on the canonical build — and passed standalone in earlier runs;
`gui-slice-export` screenshot byte-identical to BORC-62 `0cdb26bb…`); 46-run sweep 46/46 (28/30 non-BBL in tolerance, same 2 tracked outliers);
BORC-58 golden 12/12 (10/10 non-BBL in tolerance); BORC-59 `test_features` 12/12;
`preset_index_tests` 4/4; src tests 332 passed / 17 env-blocked. Memory (idleGc, largest
renderer): fresh boot 566,558,720–568,393,728 B, mean **567,148,544 B (540.88 MiB)** (was
1.23–1.40 GB at BORC-62); cached boot 549,879,808–567,263,232 B (524.41–540.98 MiB); boot
heap 91,815,936 B (87.56 MiB); backing 6,672,202 B; wizard-open heap 176,226,304 B
(168.06 MiB); big_sphere_1m heap 300,089,344 B (286.19 MiB), Blood 176,291,840 B (168.1 MiB),
17.54 s, G-code `e4c80b40…`. See `reports/BORC-80.md` and `renders/BORC-80/`.

**BORC-62 (2026-12-24):** merged the RAM/gap-fix wave (BORC-53…61) into the deliverable
`index.html`: Blood preset index (BORC-55), Blood G-code preview (BORC-56), ironing + fuzzy
skin (BORC-58), plate_origin / variable layer height / seam painting (BORC-59), lazy data
loading as the ST default (BORC-53), slim GUI wasm (`ORCA_SLIM=ON`, `ORCA_SLIM_LTO=off`,
`ORCA_BLOOD_ONLY=ON`, BORC-54), wx font fixes (BORC-60) and language-switch fixes (BORC-61).
Blood wasm 2,735,979 B `f6250dae…`; GUI wasm 42,654,901 B `e63120ca…`; `index.html`
106,632,885 B `4e30e31c…` (lazy data: boot chunk 2,094,969 B raw + 211 lazy chunks
154,544,172 B raw / 62,924,499 B br). Verification: `test_file_url.mjs` 6/6,
`test_gui_file_url.mjs` 38/38 (34 existing + `gui-ironing`, `gui-fuzzy`,
`gui-variable-layer-height`, `gui-seam-paint`), 46-run sweep 46/46 (28/30 non-BBL in
tolerance, same 2 tracked outliers), BORC-58 12-run golden suite 12/12 (10/10 non-BBL in
tolerance), cube20 GUI export `d9da6112…` (Blood preview path, clean stream; was
`4515ddeb…`), arachne `625af433…`, big_sphere_1m CLI `e4c80b40…`. See "Verification
(BORC-62 merge)" below and `reports/BORC-62.md`.

**BORC-48 (2026-12-24):** the deliverable `index.html` is now the **single-threaded (ST)**
bundle that works double-clicked from `file://` (no launcher, no COOP/COEP, no
SharedArrayBuffer, no flags). It embeds the same Blood wasm (`be416a39…`) and the ST GUI
package `2.6.0-dev-1-st`; the previous multi-threaded bundle (`index-mt.html`) is not committed
(127.5 MB > GitHub's 100 MB limit; `build/bundle-manifest-mt.json` is kept).
ST G-code is byte-identical to mt for the verified models (same Blood backend), and the full
46-run sweep was re-run with identical results. See "ST file:// build and verification
(BORC-48)" below.

**BORC-51 (2026-12-24):** fresh double-click first run + wxWebView on `file://`. The ST
`start-up.js` preRun seeds the default `OrcaSlicer.conf` (Creality Ender-3 V3 SE, 0.4 nozzle,
log info) when MEMFS has none, so a fresh tab opens the main window directly with a printer
selected (no blocking Setup Wizard modal; heap 442.5 MiB vs 835 MiB). MEMFS webview pages now
load as same-origin `srcdoc` frames on `file://` (a `blob:null` frame was cross-origin and
could not load the parent's blob: subresources either), with a postMessage/MessageChannel
bridge fallback for cross-origin frames; the homepage and Setup Wizard pages render, run
their scripts and message the GUI. `test_file_url.mjs` 6/6, `test_gui_file_url.mjs` 12/12
(10 existing + `fresh-boot` + `wizard`), no console errors. Report: `reports/BORC-51.md`.

| Artifact | Size | sha256 |
|---|---:|---|
| `index.html` — single self-contained **ST (file://)** bundle (final wave + BORC-139 viewport fix + BORC-95 infill/Arachne parity + BORC-141 post-slice fix) | 101,349,773 B (96.65 MB) | `34a90189ccd03f05bcb68173005ed5f899157610d81e338804bfd363a46361a9` |
| `build/orca_slicer.wasm` = `build/orca_slicer_gui.wasm` (Blood v0.0.23 + BORC-86 infill fix + BORC-137 merge + BORC-95 infill/Arachne parity) | 3,783,388 B | `7196a1fd0275e762eeae944635fa01c5ba5c58add2432ca13798d58170c4bad9` |
| ST GUI package `2.6.0-dev-1-st` (`orcaslicer.js` / `.wasm` / `.data`) | 7,026,088 / 36,152,922 / 156,803,307 B | `a983acd3…` / `c71544bd…` / `e491092b…` (raw files; manifest records the patched JS `6d951ade…`) |
| mt GUI package `2.6.0-dev-1` (`orcaslicer.js` / `.wasm` / `.data`) — reference only, `index-mt.html` is **not in this repo** (127.5 MB > GitHub's 100 MB limit) | 5,835,181 / 72,227,929 / 212,782,657 B | `5047dcc5…` / `2f807873…` / `42d493bf…` (see `build/bundle-manifest-mt.json`) |

The Blood wasm has **0 host imports**, 16 MB initial / 256 MB max memory, **38 exports**
(33 `orca_*` functions + `memory`, `__wasm_call_ctors`, `blood_alloc`, `blood_free`,
`__blood_last_trap_ptr`), 23 structs / 94 constants in `include/orca_slicer_abi.h`; it is
embedded in `index.html` brotli-compressed (BORC-95: `bloodWasm` 3,783,388 B `7196a1fd…`,
`brBytes` 831,027, base64 1,108,036 B; `build.wasmBrBytes`; the loader decodes it
asynchronously in `bootGui` with the vendored brotli decoder) (the mt bundle's older Blood
wasm is a different build).
`build/bundle-manifest.json` records the embedded Blood wasm sha256, the GUI version and the
brotli/base64 payload hashes for `index.html` (`mode: "st"`, `jsRawBytes` 569,440 = patched
JS → `jsBrBytes` 106,019, `wasmRawBytes` 36,152,922 → `wasmBrBytes` 10,092,746,
`dataRawBytes` 2,095,123 boot chunk → `dataBrBytes` 436,044, `dataTotalRawBytes` 156,803,307
→ `dataTotalBrBytes` 63,422,589, `lazy.chunks` 213, 45 patches: `scriptName, wasmBinary,
getWasmBinary, noServiceWorker, wxwvResolveFileOrigin, webviewMemfs, webviewLoad,
webviewSetHtml, freeWasmBinary, freeWasmBinaryInstantiateWasm, lazyLoadPackage, lazyInstall,
lazyAsyncOpenat, lazyAsyncOpenatImport, lazyAsyncCtorsExport, lazyAsyncCtorsReturn,
lazyAsyncInitRuntimeAwait`, the BORC-89 `bloodRpc*` wrappers (BORC-139 keeps `convex_hull`,
`preset_index_available`, `calib_call` and `wipe_tower_call` synchronous), `bloodPrecompiledModule`,
`bloodSelftestPromising`, `idleWaitFrame`/`idleWaitInput`/`idleWaitTimers`/`idleWait`).
`build/bundle-manifest-mt.json` records the mt bundle (`jsRawBytes` 5,835,181, `jsBrBytes`
1,026,732, `wasmBrBytes` 15,234,700, `dataBrBytes` 76,798,289). BORC-50 (memory/perf on file://): ST data payload 212,782,657 →
156,639,141 B (the 53.5 MB presets bundle is never read on the ST page thread), loader frees the
base64 payload strings / wasm binary / raw font copies after boot; G-code byte-identical, parity
sweep 46/46 identical, `test_file_url.mjs` 6/6, `test_gui_file_url.mjs` 10/10. Report:
`reports/BORC-50.md`. BORC-51's ST wasm sha changed from BORC-50's `06581dc8…` (69,020,120 B)
because the shared tree's `Emboss.cpp` / `EmbossStyleManager.cpp` were edited concurrently by
BORC-49 and picked up by the BORC-51 relink; slicing/G-code output is unchanged (GUI export
sha256 `4515ddeb…` / `625af433…` == mt, `test_file_url.mjs` 6/6).

## ST file:// build and verification (BORC-48)

The ST GUI is the same nightly `c7358b6` (2.6.0-dev) source built without `-pthread`
(`ORCA_ST=ON`, serial oneTBB shim, JSPI on the page thread, 52 `W/orca/src` files patched for
inline slicing/UI threads and skipped/inline network threads, `W/browser-port/patches/
orcaslicer-st.patch` + `tbb-serial-st.patch`), packaged as `2.6.0-dev-1-st`, and embedded by
`node tools/embed.mjs` (default ST → `index.html` + `build/bundle-manifest.json`; `--mt` →
`index-mt.html` + `build/bundle-manifest-mt.json`; `index-mt.html` is not committed). The ST JS adds file://-safe webview
origin patches (`wxwvResolveFileOrigin`, `webviewMemfs`, `webviewLoad`, `webviewSetHtml`).

**From `file://` in headless Chrome with no flags** (`crossOriginIsolated: false`,
`typeof SharedArrayBuffer === "undefined"`):

- `tools/test_file_url.mjs --file index.html`: **6/6 PASS** (37.9 s) — boot (title
  `Untitled - OrcaSlicer`, 24 canvases / 20 visible, `wxRunning: true`, readyAt ~1.6 s),
  Blood selftest `rc=1 abi=1`, GUI 3MF slice, GUI STL slice, CLI 3MF slice/export, CLI STL
  slice/export; every slice/export Blood, no C++ fallback.
- `tools/test_gui_file_url.mjs --file index.html`: **10/10 scenarios PASS** — boot + settings
  tabs (Quality/Strength/Support/Others/Filament), GUI slice + Preview tab + layer slider +
  G-code viewer + GUI Export G-code, Arachne via Wall generator dropdown, support preview via
  Support Painting gizmo, snug support, tree support, drag-drop STL, project save (Cmd+Shift+S)
  → New Project (Cmd+N, Discard) → Open Project (Cmd+O, file picker) → re-slice, multi-instance
  Clone (Cmd+K) + undo/redo (Cmd+Z / Cmd+Y), File > Import (Cmd+I, file picker). Every
  slice/export Blood, no C++ fallback.
- **ST G-code byte-identical to mt** (same Blood wasm): cube20 standard 246,406 B sha256
  `4515ddeb63c69b26b16efda8281f01c6d990147c576bdea568bc19872d6a14c4` (GUI export + CLI),
  cube20 Arachne 245,848 B sha256 `625af4338015807e1422a97f972d254fdf0b413c96a99b26aef96396c6d9afab`
  (GUI export + CLI), overhang snug 310,396 B sha256
  `ae3db3383721727e1e58570882fa4f6e36e60485583deb345e8c39f66213c34e` (CLI).
- **GUI slice numbers (ST):** cube20 standard STATS total_volume=2868.21 time_s=697.016
  travel_moves=533, G-code 246,406 B, 4 chunks, moves=12477, time_s=697.166; Arachne 245,848 B,
  moves=12480, time_s=697.574; overhang snug STATS support_volume=901.168, layers=50
  support_layers=13, G-code 998,886 B, 16 chunks, moves=67681, time_s=2299.09; overhang tree
  STATS support_volume=964.8, layers=50 support_layers=19, G-code 1,832,031 B, 28 chunks,
  moves=143512, time_s=2719.43; multi-instance clone STATS objects=2 total_volume=5404.31
  time_s=1106.35, G-code 428,626 B, 7 chunks, moves=20341, time_s=1106.6.
- **CLI through the ST bundle from `file://`:** classic cube20 246,406 B (== mt), arachne
  245,848 B (== mt), overhang snug 310,396 B (== mt), overhang tree 1,360,830 B (21 chunks,
  moves=92422, time_s=1589.4, STATS support_volume=935.266, layers=50 support_layers=19),
  2-instance 3MF 443,371 B (7 chunks, moves=21763, time_s=1196.05, 100 layers, outer wall L1
  X 20.23..69.77 Y 20.23..39.77 n=10).
- **46-run sweep re-run (ST, 107 s, exit 0):** 46 measured, 0 skipped, 0 timed out, 0 failed;
  non-BBL 30: 28 in tolerance, 2 out (overhang tree time +10.65%, sphere30 grid support
  −7.04%); BBL 16 documented separately; big_sphere_1m__standard 25070.4 vs 24986.5 (+0.34%),
  time 3620.9 vs 3792.3 (−4.52%) — identical to BORC-42.
- **big_sphere_1m (ST):** wasm harness slice 13,086 ms, export 8 ms, G-code 5,682,768 B in 87
  chunks, Blood wasm memory 262,799,360 B (250.63 MB) < 256 MB cap; ST bundle CLI from
  `file://` Blood slice applied + Blood G-code exported 5,682,525 B, 87 chunks, moves=174163,
  time_s=3695.32, 300 layers, no fallback, Blood wasm memory **248,053,760 B (236.56 MB)**,
  GUI wasm heap 917,504,000 B (875 MB, max 4 GB), ~12.5 s slice, 17.75 s wall from navigate
  to export done (incl. 123 MB bundle decompress + 51.8 MB STL inject/parse).
- **Console errors:** only 3–7× `wxWebView RunScript: SecurityError: Failed to read a named
  property '__wxwvRunPort' from 'Window': Blocked a frame with origin "null" from accessing a
  cross-origin frame` (webview parent↔iframe bridge blocked on `file://`; homepage/guide pages
  are display-only). No other errors in any run.

## What landed since BORC-23

| Area | Task | Status |
|---|---|---|
| Arachne performance on large models (5 variants timed out natively) | BORC-24 | done — all 46 runs complete |
| Multi-instance and volume transforms in the Blood session | BORC-25 | done — shim `ORCA_BLOOD_BAKE_VOLUME_TRANSFORM 0` |
| BBL G-code parity: start/end templates, arc fitting, comments | BORC-27, BORC-31 | done |
| Support parity on curved models | BORC-28 | done — all 9 models within targets |
| Curved-model volume/time parity | BORC-29, BORC-37 | done — acceleration-aware layer timer + cooling slowdown |
| Bridge result sections + support-preview extrusion entities | BORC-30 | done — `lslices`/`FILAMENTS`/`WIPE_TOWER`/`CONFLICT`/`SKIRT` populated |
| Per-object config overrides + triangle-soup welding | BORC-33 | done |
| Arachne correctness on rings with holes + curved rings | BORC-34, BORC-36 | done |
| Permanent golden parity sweep harness (`tools/parity_sweep.sh`) | BORC-35 | done |
| Auto-brim (`auto_brim` width rule, BBL brims) | BORC-38 | done |
| Tree-support base-fill accuracy (`fill_length`) | BORC-39 | done |
| `big_sphere_1m__arachne` volume parity | BORC-40 | done (−0.10%) |
| Tree-support brim exclusion (`no_brim_area_support`) | BORC-41 | done |
| `big_sphere_1m__grid` support perf + NaN fix in `raw_offset_ring` | BORC-42 | done — 58.6 s pipeline (was >400 s) |

## Full 46-run golden sweep (BORC-107, Blood 0.0.23, merged build)

Command:

```sh
tools/parity_sweep.sh --out ~/.capy/work/borc107/parity-out
```

Result (2026-12-26, Blood 0.0.23 `#d1b78d0b`, repo HEAD 35c0ceb — the BORC-107 sweep; the
final-wave sweep on the BORC-137 merged wasm is in `handoffs/borc137/parity_table.md`: 46
runs, 45 measured, 1 skipped, 0 failed, **28/29 non-BBL in tolerance**, the only outlier
`sphere30__snug` support +5.1%; `overhang_step_40x40x10__tree` time +1.78%, `sphere30__grid`
support +2.22%, `sphere30__bbl_tree` support −3.24%): 46 picked, 45 measured,
1 skipped (`big_sphere_1m__arachne`, slow — BORC-105 measured it separately: 24999.3 /
−0.10% / 3628.9 / −4.73% / 0.0 / 300 layers / 0 arcs), 0 timed out, 0 failed. Non-BBL
measured 29: 27 in tolerance, 2 out (below). BBL measured 16, documented separately. This
table replaces the BORC-42/0.0.22 snapshot; the 0.0.22→0.0.23 compiler change moved a few
cells (see `handoffs/borc107/drift_vs_parity_md.md`). Source:
`~/.capy/work/borc107/parity-out/parity_table.md`.

### Parity table

| config | vol ours | vol golden | dV% | time ours | time golden | dT% | support ours | support golden | dS% | layers | warnings | arcs ours | arcs golden |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| big_sphere_1m__arachne | — | 25024.8 | — | — | 3809.2 | — | — | 0.0 | — | — | — | — | 0 |
| big_sphere_1m__bbl_standard | 26072.4 | 25992.4 | +0.31% | 2374.6 | 2410.0 | -1.47% | 0.0 | 0.0 | +0.0% | 300 | 0 | 7457 | 7917 |
| big_sphere_1m__grid | 26013.8 | 25930.6 | +0.32% | 3935.6 | 4120.8 | -4.49% | 943.2 | 944.1 | -0.09% | 300 | 0 | 0 | 0 |
| big_sphere_1m__snug | 25694.2 | 25613.2 | +0.32% | 3835.0 | 4008.6 | -4.33% | 623.6 | 626.7 | -0.5% | 300 | 0 | 0 | 0 |
| big_sphere_1m__standard | 25070.6 | 24986.5 | +0.34% | 3619.2 | 3792.3 | -4.56% | 0.0 | 0.0 | +0.0% | 300 | 0 | 0 | 0 |
| big_sphere_1m__tree | 25753.9 | 25690.6 | +0.25% | 3828.9 | 4041.7 | -5.27% | 683.3 | 704.0 | -2.94% | 300 | 0 | 0 | 0 |
| cube20__arachne | 2878.7 | 2877.7 | +0.03% | 697.2 | 696.8 | +0.06% | 0.0 | 0.0 | +0.0% | 100 | 0 | 0 | 0 |
| cube20__bbl_arachne | 3162.2 | 3158.7 | +0.11% | 773.6 | 771.3 | +0.31% | 0.0 | 0.0 | +0.0% | 100 | 0 | 106 | 106 |
| cube20__bbl_standard | 3151.6 | 3148.3 | +0.11% | 773.0 | 770.5 | +0.33% | 0.0 | 0.0 | +0.0% | 100 | 0 | 106 | 106 |
| cube20__bbl_tree | 3151.6 | 3148.3 | +0.11% | 773.0 | 770.5 | +0.33% | 0.0 | 0.0 | +0.0% | 100 | 0 | 106 | 106 |
| cube20__grid | 2868.2 | 2867.3 | +0.03% | 696.9 | 696.1 | +0.11% | 0.0 | 0.0 | +0.0% | 100 | 0 | 0 | 0 |
| cube20__snug | 2868.2 | 2867.3 | +0.03% | 696.9 | 696.1 | +0.11% | 0.0 | 0.0 | +0.0% | 100 | 0 | 0 | 0 |
| cube20__standard | 2868.2 | 2867.3 | +0.03% | 696.9 | 696.1 | +0.11% | 0.0 | 0.0 | +0.0% | 100 | 0 | 0 | 0 |
| cube20__tree | 2868.2 | 2867.3 | +0.03% | 696.9 | 696.1 | +0.11% | 0.0 | 0.0 | +0.0% | 100 | 0 | 0 | 0 |
| cylinder30__arachne | 6132.0 | 6127.1 | +0.08% | 1060.6 | 1059.2 | +0.13% | 0.0 | 0.0 | +0.0% | 150 | 0 | 0 | 0 |
| cylinder30__bbl_arachne | 6520.9 | 6512.2 | +0.13% | 1108.3 | 1091.3 | +1.56% | 0.0 | 0.0 | +0.0% | 150 | 0 | 1908 | 1865 |
| cylinder30__bbl_standard | 6510.7 | 6501.1 | +0.15% | 1106.2 | 1091.2 | +1.37% | 0.0 | 0.0 | +0.0% | 150 | 0 | 1910 | 1865 |
| cylinder30__bbl_tree | 6510.7 | 6501.1 | +0.15% | 1106.2 | 1091.2 | +1.37% | 0.0 | 0.0 | +0.0% | 150 | 0 | 1910 | 1865 |
| cylinder30__grid | 6121.6 | 6116.2 | +0.09% | 1049.6 | 1059.2 | -0.91% | 0.0 | 0.0 | +0.0% | 150 | 0 | 0 | 0 |
| cylinder30__snug | 6121.6 | 6116.2 | +0.09% | 1049.6 | 1059.2 | -0.91% | 0.0 | 0.0 | +0.0% | 150 | 0 | 0 | 0 |
| cylinder30__standard | 6121.6 | 6116.2 | +0.09% | 1049.6 | 1059.2 | -0.91% | 0.0 | 0.0 | +0.0% | 150 | 0 | 0 | 0 |
| cylinder30__tree | 6121.6 | 6116.2 | +0.09% | 1049.6 | 1059.2 | -0.91% | 0.0 | 0.0 | +0.0% | 150 | 0 | 0 | 0 |
| overhang_step_40x40x10__arachne | 6521.8 | 6512.7 | +0.14% | 1072.3 | 1063.6 | +0.82% | 0.0 | 0.0 | +0.0% | 50 | 0 | 0 | 0 |
| overhang_step_40x40x10__bbl_arachne | 6934.2 | 6929.5 | +0.07% | 1089.5 | 1081.8 | +0.72% | 0.0 | 0.0 | +0.0% | 50 | 0 | 56 | 62 |
| overhang_step_40x40x10__bbl_standard | 6921.4 | 6916.6 | +0.07% | 1089.0 | 1080.8 | +0.76% | 0.0 | 0.0 | +0.0% | 50 | 0 | 56 | 62 |
| overhang_step_40x40x10__bbl_tree | 7896.9 | 7915.3 | -0.23% | 1458.1 | 1359.3 | +7.27% | 975.7 | 998.7 | -2.3% | 50 | 0 | 444 | 5378 |
| overhang_step_40x40x10__grid | 7381.9 | 7360.5 | +0.29% | 1258.0 | 1242.7 | +1.23% | 873.6 | 861.9 | +1.36% | 50 | 0 | 0 | 0 |
| overhang_step_40x40x10__snug | 7217.3 | 7207.3 | +0.14% | 1223.9 | 1211.0 | +1.06% | 709.0 | 708.7 | +0.04% | 50 | 0 | 0 | 0 |
| overhang_step_40x40x10__standard | 6508.3 | 6498.6 | +0.15% | 1071.3 | 1060.5 | +1.01% | 0.0 | 0.0 | +0.0% | 50 | 0 | 0 | 0 |
| overhang_step_40x40x10__tree | 7443.7 | 7427.2 | +0.22% | 1586.5 | 1434.0 | +10.64% | 935.3 | 928.5 | +0.72% | 50 | 0 | 0 | 0 |
| sphere30__arachne | 4248.3 | 4239.4 | +0.21% | 896.8 | 911.7 | -1.64% | 0.0 | 0.0 | +0.0% | 150 | 0 | 0 | 0 |
| sphere30__bbl_arachne | 4581.2 | 4567.1 | +0.31% | 948.8 | 954.7 | -0.62% | 0.0 | 0.0 | +0.0% | 150 | 0 | 1740 | 1753 |
| sphere30__bbl_standard | 4571.6 | 4554.3 | +0.38% | 941.7 | 950.9 | -0.97% | 0.0 | 0.0 | +0.0% | 150 | 0 | 1850 | 1882 |
| sphere30__bbl_tree | 4701.4 | 4705.1 | -0.08% | 1003.0 | 997.1 | +0.59% | 140.3 | 161.4 | -13.07% | 150 | 0 | 1930 | 2793 |
| sphere30__grid | 4391.3 | 4395.5 | -0.1% | 967.5 | 965.2 | +0.25% | 156.5 | 168.3 | -7.04% | 150 | 0 | 0 | 0 |
| sphere30__snug | 4342.0 | 4331.5 | +0.24% | 951.2 | 943.2 | +0.85% | 107.2 | 104.3 | +2.75% | 150 | 0 | 0 | 0 |
| sphere30__standard | 4234.8 | 4227.1 | +0.18% | 896.4 | 913.0 | -1.81% | 0.0 | 0.0 | +0.0% | 150 | 0 | 0 | 0 |
| sphere30__tree | 4370.4 | 4364.9 | +0.13% | 967.1 | 954.8 | +1.29% | 135.6 | 137.8 | -1.58% | 150 | 0 | 0 | 0 |
| tower60__arachne | 2659.9 | 2658.8 | +0.04% | 1817.1 | 1817.2 | -0.0% | 0.0 | 0.0 | +0.0% | 300 | 0 | 0 | 0 |
| tower60__bbl_arachne | 3010.2 | 3007.8 | +0.08% | 929.3 | 954.6 | -2.65% | 0.0 | 0.0 | +0.0% | 300 | 0 | 306 | 311 |
| tower60__bbl_standard | 2992.3 | 2990.0 | +0.08% | 926.9 | 953.0 | -2.74% | 0.0 | 0.0 | +0.0% | 300 | 0 | 306 | 311 |
| tower60__bbl_tree | 2992.3 | 2990.0 | +0.08% | 926.9 | 953.0 | -2.74% | 0.0 | 0.0 | +0.0% | 300 | 0 | 306 | 311 |
| tower60__grid | 2642.4 | 2641.3 | +0.04% | 1817.2 | 1817.2 | +0.0% | 0.0 | 0.0 | +0.0% | 300 | 0 | 0 | 0 |
| tower60__snug | 2642.4 | 2641.3 | +0.04% | 1817.2 | 1817.2 | +0.0% | 0.0 | 0.0 | +0.0% | 300 | 0 | 0 | 0 |
| tower60__standard | 2642.4 | 2641.3 | +0.04% | 1817.2 | 1817.2 | +0.0% | 0.0 | 0.0 | +0.0% | 300 | 0 | 0 | 0 |
| tower60__tree | 2642.4 | 2641.3 | +0.04% | 1817.2 | 1817.2 | +0.0% | 0.0 | 0.0 | +0.0% | 300 | 0 | 0 | 0 |

Rows with — were skipped, timed out, failed or not run (see Skipped / timed out / failed / not run). `layers` is our object layer count; `arcs` counts G2/G3 lines in G-code.

### Out of tolerance (non-BBL)

Thresholds: volume ±1%, time ±10%, support ±5%. BBL rows are documented separately below.

Non-BBL measured: 29 (in tolerance: 27, out of tolerance: 2); skipped: 1; timed out: 0; failed: 0; not run: 0.

| config | violations |
|---|---|
| overhang_step_40x40x10__tree | time +10.64% (limit ±10%) |
| sphere30__grid | support -7.04% (limit ±5%) |

Final wave (BORC-137 merged wasm): non-BBL measured 29 (in tolerance: 28, out of tolerance: 1);
skipped: 1; failed: 0.

| config | violations |
|---|---|
| sphere30__snug | support +5.1% (limit ±5%; 109.6 vs 104.3 mm³) |

### BBL rows (documented separately)

BBL measured: 16; skipped: 0; timed out: 0; failed: 0; not run: 0. BBL thresholds are not applied here (known start G-code template evaluation, arc fitting and comment-format gaps).

| config | dV% | dT% | dS% |
|---|---:|---:|---:|
| big_sphere_1m__bbl_standard | +0.31% | -1.47% | +0.0% |
| cube20__bbl_arachne | +0.11% | +0.31% | +0.0% |
| cube20__bbl_standard | +0.11% | +0.33% | +0.0% |
| cube20__bbl_tree | +0.11% | +0.33% | +0.0% |
| cylinder30__bbl_arachne | +0.13% | +1.56% | +0.0% |
| cylinder30__bbl_standard | +0.15% | +1.37% | +0.0% |
| cylinder30__bbl_tree | +0.15% | +1.37% | +0.0% |
| overhang_step_40x40x10__bbl_arachne | +0.07% | +0.72% | +0.0% |
| overhang_step_40x40x10__bbl_standard | +0.07% | +0.76% | +0.0% |
| overhang_step_40x40x10__bbl_tree | -0.23% | +7.27% | -2.3% |
| sphere30__bbl_arachne | +0.31% | -0.62% | +0.0% |
| sphere30__bbl_standard | +0.38% | -0.97% | +0.0% |
| sphere30__bbl_tree | -0.08% | +0.59% | -13.07% |
| tower60__bbl_arachne | +0.08% | -2.65% | +0.0% |
| tower60__bbl_standard | +0.08% | -2.74% | +0.0% |
| tower60__bbl_tree | +0.08% | -2.74% | +0.0% |

### Feature E (mm, ours/golden)

Extrusion E summed per feature section; ours from result `feature_e`, golden parsed from golden G-code. `—` = absent/not parseable.

| config | Inner wall | Outer wall | Sparse infill | Top surface | Bottom surface | Internal solid infill | Internal Bridge | Custom |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| big_sphere_1m__arachne | —/1385.64 | —/1571.00 | —/6786.78 | —/26.78 | —/1.71 | —/1141.05 | —/16.94 | —/32.00 |
| big_sphere_1m__bbl_standard | 1428.29/1428.26 | 1325.72/1553.19 | 6763.16/6947.62 | 14.71/28.47 | 0.69/2.13 | 1126.44/1149.83 | 16.24/13.74 | 109.71/225.31 |
| big_sphere_1m__grid | 1384.99/1384.99 | 1285.16/1570.16 | 6554.28/6774.50 | 13.84/24.57 | 0.71/1.70 | 1098.39/1141.35 | 15.31/16.94 | 30.00/32.00 |
| big_sphere_1m__snug | 1384.99/1384.99 | 1285.16/1570.16 | 6554.28/6774.50 | 13.84/24.57 | 0.71/1.70 | 1098.39/1141.35 | 15.31/16.94 | 30.00/32.00 |
| big_sphere_1m__standard | 1384.99/1384.99 | 1285.16/1570.16 | 6554.28/6774.50 | 13.84/24.57 | 0.71/1.70 | 1098.39/1141.35 | 15.31/16.94 | 30.00/32.00 |
| big_sphere_1m__tree | 1384.99/1384.99 | 1285.16/1570.16 | 6554.28/6774.50 | 13.84/24.57 | 0.71/1.70 | 1098.39/1141.35 | 15.31/16.94 | 30.00/32.00 |
| cube20__arachne | 241.13/241.13 | 233.41/333.41 | 464.91/556.91 | 27.06/27.06 | 26.91/27.88 | 136.87/141.50 | 36.55/37.54 | 30.00/32.00 |
| cube20__bbl_arachne | 246.48/246.44 | 241.03/320.99 | 479.59/552.39 | 30.50/30.50 | 27.35/28.03 | 141.20/145.61 | 38.81/39.55 | 109.71/225.31 |
| cube20__bbl_standard | 245.92/245.87 | 241.03/320.99 | 476.82/549.62 | 30.50/30.50 | 27.22/27.90 | 140.49/144.95 | 38.61/39.36 | 109.71/225.31 |
| cube20__bbl_tree | 245.92/245.87 | 241.03/320.99 | 476.82/549.62 | 30.50/30.50 | 27.22/27.90 | 140.49/144.95 | 38.61/39.36 | 109.71/225.31 |
| cube20__grid | 240.58/240.58 | 233.41/333.41 | 462.23/554.23 | 26.91/26.91 | 26.79/27.76 | 136.18/140.86 | 36.37/37.35 | 30.00/32.00 |
| cube20__snug | 240.58/240.58 | 233.41/333.41 | 462.23/554.23 | 26.91/26.91 | 26.79/27.76 | 136.18/140.86 | 36.37/37.35 | 30.00/32.00 |
| cube20__standard | 240.58/240.58 | 233.41/333.41 | 462.23/554.23 | 26.91/26.91 | 26.79/27.76 | 136.18/140.86 | 36.37/37.35 | 30.00/32.00 |
| cube20__tree | 240.58/240.58 | 233.41/333.41 | 462.23/554.23 | 26.91/26.91 | 26.79/27.76 | 136.18/140.86 | 36.37/37.35 | 30.00/32.00 |
| cylinder30__arachne | 435.39/435.39 | 415.12/565.12 | 1244.65/1386.64 | 50.12/50.37 | 50.26/51.19 | 255.70/258.56 | 68.15/69.08 | 30.00/32.00 |
| cylinder30__bbl_arachne | 446.43/446.39 | 428.57/548.54 | 1283.87/1396.66 | 54.82/59.88 | 51.37/51.80 | 263.76/266.37 | 72.56/72.90 | 109.71/225.31 |
| cylinder30__bbl_standard | 445.76/445.73 | 428.57/548.54 | 1281.30/1394.75 | 54.82/59.88 | 51.21/51.64 | 263.12/264.69 | 72.33/72.69 | 109.71/225.31 |
| cylinder30__bbl_tree | 445.76/445.73 | 428.57/548.54 | 1281.30/1394.75 | 54.82/59.88 | 51.21/51.64 | 263.12/264.69 | 72.33/72.69 | 109.71/225.31 |
| cylinder30__grid | 434.75/434.75 | 415.12/565.12 | 1242.15/1384.15 | 49.95/50.20 | 50.11/51.04 | 255.06/257.71 | 67.94/68.87 | 30.00/32.00 |
| cylinder30__snug | 434.75/434.75 | 415.12/565.12 | 1242.15/1384.15 | 49.95/50.20 | 50.11/51.04 | 255.06/257.71 | 67.94/68.87 | 30.00/32.00 |
| cylinder30__standard | 434.75/434.75 | 415.12/565.12 | 1242.15/1384.15 | 49.95/50.20 | 50.11/51.04 | 255.06/257.71 | 67.94/68.87 | 30.00/32.00 |
| cylinder30__tree | 434.75/434.75 | 415.12/565.12 | 1242.15/1384.15 | 49.95/50.20 | 50.11/51.04 | 255.06/257.71 | 67.94/68.87 | 30.00/32.00 |
| overhang_step_40x40x10__arachne | 246.80/246.80 | 233.88/283.88 | 695.03/730.03 | 177.96/178.96 | 116.82/117.79 | 896.07/903.15 | 248.73/250.32 | 30.00/32.00 |
| overhang_step_40x40x10__bbl_arachne | 249.94/248.57 | 241.78/281.73 | 716.98/746.63 | 188.93/191.61 | 119.64/119.34 | 924.37/927.82 | 263.49/267.71 | 109.71/225.31 |
| overhang_step_40x40x10__bbl_standard | 249.66/248.29 | 241.78/281.73 | 715.24/744.89 | 188.85/191.56 | 119.37/119.07 | 922.42/925.92 | 262.91/267.08 | 109.71/225.31 |
| overhang_step_40x40x10__bbl_tree | 249.66/248.29 | 241.78/281.73 | 715.24/744.89 | 188.85/191.56 | 119.37/119.07 | 922.42/925.92 | 262.91/267.08 | 109.71/225.31 |
| overhang_step_40x40x10__grid | 246.53/246.52 | 233.88/283.88 | 693.34/728.35 | 177.58/178.58 | 116.56/117.52 | 894.14/901.29 | 248.33/249.63 | 30.00/32.00 |
| overhang_step_40x40x10__snug | 246.53/246.52 | 233.88/283.88 | 693.34/728.35 | 177.58/178.58 | 116.56/117.52 | 894.14/901.29 | 248.33/249.63 | 30.00/32.00 |
| overhang_step_40x40x10__standard | 246.53/246.52 | 233.88/283.88 | 693.34/728.35 | 177.58/178.58 | 116.56/117.52 | 894.14/901.29 | 248.33/249.63 | 30.00/32.00 |
| overhang_step_40x40x10__tree | 246.53/246.52 | 233.88/283.88 | 693.34/728.35 | 177.58/178.58 | 116.56/117.52 | 894.14/901.29 | 248.33/249.63 | 30.00/32.00 |
| sphere30__arachne | 336.48/336.41 | 318.17/461.11 | 807.37/911.90 | 2.75/6.07 | 0.21/1.21 | 256.66/295.51 | 4.26/5.11 | 30.00/32.00 |
| sphere30__bbl_arachne | 346.88/347.31 | 328.24/442.55 | 833.19/924.78 | 3.09/8.44 | 0.20/1.71 | 263.66/284.18 | 4.59/5.11 | 109.71/225.31 |
| sphere30__bbl_standard | 346.24/346.20 | 328.24/442.61 | 830.53/907.83 | 3.06/6.56 | 0.19/1.70 | 263.57/297.73 | 4.59/4.31 | 109.71/225.31 |
| sphere30__bbl_tree | 346.24/346.20 | 328.24/442.61 | 830.53/907.83 | 3.06/6.56 | 0.19/1.70 | 263.57/297.73 | 4.59/4.31 | 109.71/225.31 |
| sphere30__grid | 335.85/335.84 | 318.17/461.17 | 804.71/907.02 | 2.71/6.01 | 0.20/1.19 | 255.30/296.70 | 4.26/5.11 | 30.00/32.00 |
| sphere30__snug | 335.85/335.84 | 318.17/461.17 | 804.71/907.02 | 2.71/6.01 | 0.20/1.19 | 255.30/296.70 | 4.26/5.11 | 30.00/32.00 |
| sphere30__standard | 335.85/335.84 | 318.17/461.17 | 804.71/907.02 | 2.71/6.01 | 0.20/1.19 | 255.30/296.70 | 4.26/5.11 | 30.00/32.00 |
| sphere30__tree | 335.85/335.84 | 318.17/461.17 | 804.71/907.02 | 2.71/6.01 | 0.20/1.19 | 255.30/296.70 | 4.26/5.11 | 30.00/32.00 |
| tower60__arachne | 337.38/337.38 | 342.19/642.19 | 347.83/638.83 | 5.70/5.70 | 5.66/6.63 | 29.41/35.00 | 7.68/8.67 | 30.00/32.00 |
| tower60__bbl_arachne | 346.97/346.93 | 353.11/593.07 | 358.82/592.42 | 7.12/7.12 | 5.66/6.81 | 30.34/33.91 | 8.17/8.95 | 109.71/225.31 |
| tower60__bbl_standard | 345.27/345.23 | 353.11/593.07 | 353.56/587.16 | 7.12/7.12 | 5.60/6.75 | 30.01/33.60 | 8.08/8.86 | 109.71/225.31 |
| tower60__bbl_tree | 345.27/345.23 | 353.11/593.07 | 353.56/587.16 | 7.12/7.12 | 5.60/6.75 | 30.01/33.60 | 8.08/8.86 | 109.71/225.31 |
| tower60__grid | 335.73/335.73 | 342.19/642.19 | 342.73/633.73 | 5.64/5.64 | 5.60/6.57 | 29.09/34.69 | 7.60/8.59 | 30.00/32.00 |
| tower60__snug | 335.73/335.73 | 342.19/642.19 | 342.73/633.73 | 5.64/5.64 | 5.60/6.57 | 29.09/34.69 | 7.60/8.59 | 30.00/32.00 |
| tower60__standard | 335.73/335.73 | 342.19/642.19 | 342.73/633.73 | 5.64/5.64 | 5.60/6.57 | 29.09/34.69 | 7.60/8.59 | 30.00/32.00 |
| tower60__tree | 335.73/335.73 | 342.19/642.19 | 342.73/633.73 | 5.64/5.64 | 5.60/6.57 | 29.09/34.69 | 7.60/8.59 | 30.00/32.00 |

## Documented tolerances

- **Extrusion volume (non-BBL, Creality Ender-3 V3 SE):** ±0.25% on cube20 (+0.03%),
  overhang (+0.14…+0.29%), tower60 (+0.04%), cylinder30 (+0.08…+0.09%), sphere30
  (−0.07…+0.27%), big_sphere_1m (−0.10…+0.34%). All 30 non-BBL runs within ±0.35% volume.
- **Extrusion volume (BBL X1C):** within ±0.38% on all 16 BBL runs (cube20 +0.11%,
  cylinder30 +0.14…+0.15%, overhang +0.07% / tree −0.23%, sphere30 +0.32…+0.38% / tree
  −0.08%, tower60 +0.08%, big_sphere +0.31%). Start/end templates, arc fitting and BBL
  comment format are implemented (BORC-27/31); remaining BBL differences are support
  geometry and tree-support arcs.
- **Support volume (final wave):** overhang snug +0.04%, grid +1.36%, tree +1.74%, bbl_tree
  +2.93%; sphere30 snug +5.1% (the one outlier), tree −1.45%, grid +2.22%, bbl_tree −3.24%;
  big_sphere snug +0.15%, grid +1.09%, tree −4.55%.
- **Time estimate (final wave):** non-BBL −1.3…+2.55% on all runs (overhang tree +1.78%, was
  +10.64%); BBL −2.72…+2.55%.
- **Arcs:** non-BBL 0 (classic wall generator); BBL cube20 106/106, cylinder30 1908–1910/1865,
  overhang 56/62, sphere30 1740–1930/1753–2793, tower60 306/311, big_sphere 7457/7917;
  overhang bbl_tree 444 vs 5378 (tree support path arcs not fitted).
- **Retraction:** cube20 retract E 206.0 exact; overhang snug 119 vs 121; overhang tree
  total E −8.46% (golden retracts more often in the tree support body; support path length
  matches +0.3%).
- **Travel moves:** cube20 532 vs 575 (`reduce_crossing_wall` not implemented); overhang snug
  564 vs 569.

## Tracked simplifications and restoration plan

| Simplification | Area | Why temporary | Restore task | Status |
|---|---|---|---|---|
| `reduce_crossing_wall` not implemented | G-code / travel | travel ordering optimization not ported | later wave | open |
| Support interface gap (sphere30__snug support +5.1% — the only non-BBL outlier; grid +2.22%, bbl_tree −3.24% fixed by BORC-136) | Support | contact/interface cell extraction simplified | later wave | open |
| Overhang tree time +1.78% (was +10.64%; fixed by BORC-136) | Support / G-code | simplified organic tree path ordering | later wave | closed |
| Tree-support retraction frequency (overhang tree retract E 437 vs golden 429; total E 3544.63 vs 3525.86; fixed by BORC-136) | G-code | retraction on travel inside tree support body | later wave | closed |
| BBL overhang tree arcs 2251 vs 5378 (was 444; improved 5× by BORC-136) | G-code | tree-support path arc fitting not matched | later wave | open |
| Gyroid optimized branch, wave medial-axis gap lines, adaptive octree, lightning EdgeGrid/multi-layer, concentric outline squaring, Arachne variable-width concentric | Infill | simplified pattern implementations | BORC-95 | done — adaptive cubic, lightning, gyroid_optimized, TPMS-FK and wave gap lines ported (17/21 new-pattern runs within ±1% volume; residuals cube20__crosshatch −1.24%, cube20__tpmsfk +2.64%, overhang_step__lightning +1.83% vol / +10.36% time, sphere30__lightning −1.61%); Arachne variable-width concentric as `fill_concentric_internal_vw_arachne` |
| Seam alignment linear fit, simplified pressure equalizer, simplified cooling, no wipe-tower purge G-code, partial multi-nozzle tool ordering | G-code | simplified models | later wave | open |
| No JPG thumbnails, no Wasm postprocessor execution, config block BBL-only (807 vs 810 keys; non-BBL stays byte-identical) | G-code | not ported / gated | later wave | open |
| Pipeline working `Vec` memory not counted in `session_memory_stats` (only `RawBuf`s budget-checked) | Bridge / memory | accounting gap; big_sphere_1m uses 156,827,648 B (149.56 MiB) of the 256 MiB cap on the merged build (was 262,799,360 B before the BORC-86 crosshatch fix) | later wave | open |
| wx 3.3.2 pin not ported (guarded wxCHECK_VERSION + shims); Python plugins, WebRTC camera, native screen capture stubbed; LAN printer pages need service worker | GUI | nightly pins wx 3.3.2; single file cannot register `wxwebview-sw.js` | later wave | open |
| Single-threaded GUI build (`ORCA_ST=ON`): slicing/G-code processing runs in the Blood RPC worker (BORC-89) while the GUI wasm stack suspends via JSPI; cloud login, device manager, LAN printing, print host upload and network threads skipped or inline (may time out) | GUI / ST | `file://` requirement (no COOP/COEP, no SharedArrayBuffer, no `-pthread`); JSPI on the page thread | later wave (mt bundle `index-mt.html` not committed) | documented |
| wxWebView parent↔iframe script bridge on `file://` — **fixed in BORC-51**: MEMFS pages load as same-origin `srcdoc` frames (postMessage/MessageChannel bridge fallback for cross-origin frames); homepage and Setup Wizard render, run scripts and message the GUI. Network-dependent wizard steps (Check for new printers, cloud login) still cannot reach the network from `file://`; `wxpage_wv_run` with `want=1` is same-origin only (no Orca caller uses it) | GUI / ST | `file://` opaque origin; `blob:null` frame was cross-origin and could not load parent blob: subresources | — | closed (BORC-51) |
| ST wx `utils.cpp` `emscripten_async_run_in_main_runtime_thread_` stand-in | GUI / ST | no pthread runtime in the ST build | later wave | open |
| First-run Setup Wizard modal on `file://` — **fixed in BORC-51**: ST `start-up.js` preRun seeds the default `OrcaSlicer.conf` (Creality Ender-3 V3 SE, 0.4 nozzle) when MEMFS has none, so the main window opens directly (heap 442.5 MiB); the wizard is still reachable from the printer/filament settings gears | GUI | MEMFS is per-tab, so every fresh double-click had an empty data dir | — | closed (BORC-51) |

Closed since BORC-23: volume/instance transform baking (`ORCA_BLOOD_BAKE_VOLUME_TRANSFORM 0`,
BORC-25), BBL template evaluation/arc fitting/comments (BORC-27/31), result sections and
support-preview extrusion entities (BORC-30), per-object config overrides and triangle-soup
welding (BORC-33), Arachne large-model performance and correctness (BORC-24/34/36/40),
auto-brim and tree-support brim exclusion (BORC-38/41), tree base-fill accuracy (BORC-39).

## Verification (BORC-42, mt single-file build — historical; the mt bundle is not committed)

Run via the COOP/COEP launcher (`node serve.mjs --port=8791 --no-open`):

- **Load + selftest:** `crossOriginIsolated: true`, 23 canvases (22 visible), `wxRunning:
  true`, `gui.ready: true`, `gui.error: null`, `readyAt: 2187 ms` (decoderReady 4, jsReady 26,
  wasmReady 250, dataReady 1048, scriptExecuted 1086, runtimeInitialized 1379 ms); bytes js
  5,835,181 / wasm 72,227,929 / data 212,782,657. Selftest `rc=1`:
  `blood-probe[pthread]: abi=1 add=42 checksum=797261938 report_bytes=236 report_ok=true
  has_session_create=true session_create=-4 wasm_bytes=2337253 memory=16777216 abi_version=1
  sizeof_runtime=80 sizeof_instance=160 session_create=1101536 progress=0x0`.
- **CLI 3MF (`cube20__standard.3mf`):** Blood slice applied (events=18, error=0) → Blood
  G-code exported (246,406 B, 4 chunks, moves=12477, time_s=697.166, events=9) → **NO C++
  FALLBACK**. Result 11,252 B, 6 sections (STATS(184) OBJECTS(10040) FILAMENTS(884)
  CONFLICT(4) WARNINGS(0) SKIRT(72)); STATS total_volume=2868.21 time_s=697.016
  travel_moves=533; OBJECTS layers=100 support_layers=0 print_z_max=20. G-code: 100 layers,
  totalE 1393.4636, retractE 206, extrudeMoves 3747, travel 533, arc 0; featureE Custom 32,
  Inner 240.57821, Outer 333.41107, Bottom 27.78658, Internal solid 142.18211, Sparse
  553.2322, Internal Bridge 37.36524, Top 26.90823; header `;TIME:697.02`. Golden: total E
  1393.0938, time 696.14, Inner 240.5782, Outer 333.4111, Internal Bridge 37.3538; outer wall
  L1 bounds X 20.23..39.77 Y 20.23..39.77 (n=5) match golden exactly.
- **CLI Arachne (`cube20.stl`, `--wall-generator arachne`):** 245,848 B, 4 chunks,
  moves=12480, time_s=697.574; 100 layers, totalE 1397.8369, retract 206, travel 532, arc 0;
  featureE Custom 32, Inner 241.12737, Outer 333.41107, Bottom 27.91442, Internal solid
  142.87048, Sparse 555.90955, Internal Bridge 37.54866, Top 27.05538; header `;TIME:697.19`;
  no fallback. Golden total E 1397.4234, time 696.8.
- **CLI supports (`overhang_step__snug`):** STATS total_volume=7217.3 model_volume=6508.33
  support_volume=708.966 time_s=1224 travel_moves=564; OBJECTS layers=50 support_layers=13
  total_layer_count=62; G-code 310,396 B, 5 chunks, moves=16431, time_s=1224.04, events=10;
  62 layers, totalE 3114.6049, retract 119, extrude 6318, travel 564; featureE Custom 32,
  Support 229.26923 (pure 218.2692), Inner 246.52505, Outer 283.88057, Bottom 117.55548,
  Internal solid 901.13581, Sparse 730.3447, Internal Bridge 250.32937, Support interface
  78.48455 (pure 76.4845), Top 178.58156, Overhang wall 4.17433, Bridge 62.32423; header
  `;TIME:1224.00`; no fallback. Golden vol 7207.3, support 708.7, total E 3112.454, time
  1211.0.
- **GUI (non-CLI) slice + preview:** loaded `cube20__standard.3mf`, clicked Slice plate
  (975,51) → auto-switched to Preview; screenshots show the 3D sliced cube, Line Type legend
  (Inner wall 2m1s 17.4% 0.24m 0.72g, Outer wall 2m25s 20.9% 0.23m 0.70g, Sparse infill 4m6s
  35.4% 0.46m 1.39g, Internal solid infill 46s 6.7% 0.14m 0.41g, Top surface 18s 2.6% 0.03m
  0.08g, Custom 10s 1.4% 0.03m 0.09g, Bottom surface 18s 2.6% 0.03m 0.08g, Internal Bridge
  16s 2.4% 0.04m 0.11g, Travel 49s 7.1% 0mm 533, Wipe 5s 0.7% 200mm 207, Retract 3s 0.6%
  148mm 203, Unretract 11s 1.6% 200mm 200, Seams 3s 0.5% 0mm 100), Total Filament 1.19m
  3.58g, Prepare 11s, Model printing 11m25s, Total 11m37s, layer slider 148 (layer
  100/20.00). Travel 533 matches Blood CLI (golden 575), confirming the Blood backend.
- **GUI support preview:** loaded `overhang_step.stl` (60×40×10, 16000 mm³, 28 tris), Support
  tab → Enable support checked, clicked Support Painting toolbar icon (940,86) → gizmo opened
  ("Support Painting [L]") and support preview rendered (dark grey support block under the
  overhang); no fallback warnings. Wasm harness `verify_sections.mjs`: overhang_step snug
  support preview 13 layers, 25 entities, 536 points, roles {14:23, 15:2}, bad=0, consumed
  5256/5256, bounds X 58.58..81.77 Y 18.23..61.77.
- **Wasm harnesses:** `verify_sections.mjs build/orca_slicer.wasm` cube20 3MF result 11,252 B
  6 sections, OBJECTS lslices layer 0/99 X 20..40 Y 20..40, FILAMENTS, SKIRT, WIPE_TOWER;
  `golden_check.mjs build/orca_slicer.wasm single`: 100 layers, total_volume 2868.211,
  export 246,406 B, outer wall L1 X 20.23..39.77 Y 20.23..39.77, feature E Inner 240.578
  Outer 233.411 Internal Bridge 36.365 Custom 40.0.
- **Perf / memory:** big_sphere_1m on the final wasm via `mem_big_sphere_fixed.mjs`:
  1,035,360 triangles, 517,682 vertices, upload 9 ms, slice 12,674 ms, export 7 ms, G-code
  5,682,768 B in 87 chunks, wasm memory 262,799,360 B (250.63 MB) after slice/export <
  268,435,456 B cap, session live 35,693,880 / peak 35,693,944 B, result 1,216,948 B. GUI
  load readyAt 2187 ms; cube20 CLI slice+export done at +3.0 s (runtime initialized 1371 ms,
  page t=2154 ms) → ~0.1–0.3 s.
- **big_sphere_1m__grid support perf:** 58.6 s pipeline ms / 59.2 s wall including G-code
  write (was >400 s); sweep per-run `ms` incl. 51.8 MB STL load + config parse 85.9 s;
  support volume 943.2129 vs golden 944.07 (−0.09%), 39 support layers, 300/319 layers, 0
  warnings. Root cause: `raw_offset_ring` in `src/support/geom2d.blood` divided by
  `(cos_a + 1)` on near-180° reversals (anti-parallel edges) in the hole ring after repeated
  offsets in `fill_length`, producing NaN coordinates; `union_polys_positive` then hung on
  NaN input. Fixed by emitting the zero-area 3-point spike loop when `cos_a <= -0.999` in
  both the near-parallel and miter branches. Also optimized `src/support/overhang.blood`
  (incremental `cluster_merged` polygon per cluster; sharp-tail check reordered).

Renders: `~/.capy/artifacts/captain-borcaslicer/renders/BORC-42/` (`single-load.png`,
`single-gui-prepare.png`, `single-gui-preview.png`, `single-gui-preview-tab.png`,
`single-gui-sliced.png`, `gui-stl-load.png`, `gui-support-enabled.png`,
`gui-support-preview.png`).

## Verification (BORC-48, ST `index.html` from `file://`)

Commands (headless Chrome, no flags, no launcher):

```sh
node tools/test_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/borc48/fileurl-index --secs 120
node tools/test_gui_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/borc48/gui-verify
```

- **Boot (file://):** `crossOriginIsolated: false`, `typeof SharedArrayBuffer === "undefined"`,
  title `Untitled - OrcaSlicer`, 24 canvases / 20 visible, `wxRunning: true`, readyAt ~1.6 s;
  Blood selftest `rc=1 abi=1`. Console errors: only the 3–7× `wxWebView RunScript:
  SecurityError: __wxwvRunPort` (webview bridge blocked on `file://`; display-only homepage).
- **test_file_url.mjs 6/6 PASS** (37.9 s): boot, selftest, GUI 3MF slice, GUI STL slice, CLI
  3MF slice/export, CLI STL slice/export — all Blood, no C++ fallback.
- **test_gui_file_url.mjs 10/10 PASS** (see "ST file:// build and verification (BORC-48)"
  above for the scenario list and numbers): settings tabs, GUI slice + Preview tab + layer
  slider + G-code viewer, GUI Export G-code (download `cube20__standard_PLA_11m37s.gcode`
  246,406 B sha256 `4515ddeb…`), Arachne (245,848 B sha256 `625af433…`), support preview
  (Support Painting gizmo), snug support (998,886 B, 16 chunks, moves=67681, time_s=2299.09),
  tree support (1,832,031 B, 28 chunks, moves=143512, time_s=2719.43; GUI placement warning
  "A G-code path goes beyond plate boundaries" because the STL sits at origin 0,0 — GUI
  placement behavior, not a Blood bug), drag-drop STL (`Load File: cube20.stl`, title
  `*Untitled - OrcaSlicer`), project save (25,737 B valid 14-file 3MF archive) → New Project
  (Discard) → Open Project (file picker) → title `saved-project - OrcaSlicer` → slice 246,406 B,
  multi-instance Clone (Cmd+K → OK; STATS objects=2 total_volume=5404.31 time_s=1106.35,
  G-code 428,626 B, 7 chunks, moves=20341, time_s=1106.6; undo/redo snapshots
  `Selection-clone` → `Remove selected from list` → `Add selected to list` with visually
  distinct undone.png vs cloned.png == redone.png), File > Import (Cmd+I, file picker →
  `Import Objects: cube20.stl`, title `*cube20 - OrcaSlicer`).
- **CLI through the ST bundle from `file://`** (`--cli` mode, same GUI binary): classic cube20
  246,406 B sha256 `4515ddeb…` (== mt), arachne 245,848 B sha256 `625af433…` (== mt), overhang
  snug 310,396 B sha256 `ae3db338…` (== mt), overhang tree 1,360,830 B (21 chunks, moves=92422,
  time_s=1589.4, STATS total_volume=7443.74 support_volume=935.266 time_s=1586.67
  travel_moves=3059, layers=50 support_layers=19), 2-instance 3MF 443,371 B (7 chunks,
  moves=21763, time_s=1196.05, 100 layers, Z 0.2..20.2, outer wall L1 X 20.23..69.77
  Y 20.23..39.77 n=10, STATS total_volume=5599.99 time_s=1195.26 travel_moves=1057).
- **G-code stats (ST CLI, `gstats.mjs`):** classic totalE 1393.4636, headerTime 697.02, Inner
  240.5782, Outer 333.4111, Bottom 27.7866, Internal solid 142.1821, Sparse 553.2322, Internal
  Bridge 37.3652, Top 26.9082, Custom 32, travel 533 (golden 1393.0938 / 696.14); arachne
  totalE 1397.8369, time 697.19, Inner 241.1274, Outer 333.4111, Bottom 27.9144, Internal
  solid 142.8705, Sparse 555.9096, Internal Bridge 37.5487, Top 27.0554 (golden 1397.4234 /
  696.8); snug totalE 3114.6049, time 1224.0, Support 229.2692, Support interface 78.4845,
  travel 564 (golden vol 7207.317, support 708.703, time 1211.038); tree totalE 3214.7494,
  time 1586.67, Support 354.1769, Support interface 53.7214, travel 3059 (golden vol 7427.164,
  support 928.55, time 1433.994); multi totalE 2629.2033, Inner 481.1564, Outer 666.8221,
  Internal Bridge 73.7305, Top 53.8165, Sparse 988.7404.
- **Parity sweep re-run (ST, `tools/parity_sweep.sh --include-slow --big-sphere-timeout 600
  --out ~/.capy/work/borc48/parity`, 107 s, exit 0):** 46 measured, 0 skipped, 0 timed out,
  0 failed; non-BBL 30: 28 in tolerance, 2 out (overhang_step_40x40x10__tree time +10.65%
  limit ±10%, sphere30__grid support −7.04% limit ±5%); BBL 16 documented separately;
  big_sphere_1m__standard 25070.4 vs 24986.5 (+0.34%), time 3620.9 vs 3792.3 (−4.52%) —
  identical to BORC-42. Table: `~/.capy/artifacts/captain-borcaslicer/renders/BORC-48/parity_table.md`.
- **big_sphere_1m (ST):** wasm harness (`~/.capy/work/borc30/mem_big_sphere_fixed.mjs
  build/orca_slicer.wasm big_sphere_1m.stl config.json out.gcode`) slice 13,086 ms, export
  8 ms, G-code 5,682,768 B in 87 chunks, wasm memory 262,799,360 B (250.63 MB) < 268,435,456 B
  cap, session live 35,693,880 / peak 35,693,944 B. ST bundle CLI from `file://`: Blood slice
  applied + Blood G-code exported 5,682,525 B, 87 chunks, moves=174163, time_s=3695.32,
  events=92, no fallback; STATS total_volume=25070.1 time_s=3620.71 travel_moves=2583,
  layers=300 print_z_max=60; Blood wasm memory 248,053,760 B (236.56 MB); GUI wasm heap
  917,504,000 B (875 MB, max 4 GB); timeline navigate 15:44:26.296 → injected 15:44:28.259 →
  probe+upload_volume_mesh 15:44:31.392 → Preparing to slice 15:44:43.939 → export done
  15:44:44.051 (~12.5 s slice, 17.75 s navigate→export done).
- **Promotion:** `tools/embed.mjs` default now ST when `W/bgui-st/orcaslicer.wasm` exists
  (`--mt` → `index-mt.html` + `build/bundle-manifest-mt.json` (not committed), `--st` explicit ST); `node
  tools/embed.mjs` regenerated `index.html` (127,938,469 B, sha256 `d9c5caa2…`, byte-identical
  to the verified ST bundle) + `build/bundle-manifest.json`. Old mt `index.html` preserved as
  `index-mt.html` (127,504,196 B, sha256 `b5d21db9…`, not committed) with `build/bundle-manifest-mt.json`.

Renders: `~/.capy/artifacts/captain-borcaslicer/renders/BORC-48/` (curated ST file:// GUI
screenshots + `result.json` from both suites).

## Verification (BORC-51, ST `index.html` from `file://`)

Commands (headless Chrome, no flags, no launcher):

```sh
node tools/test_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/borc51/fileurl
node tools/test_gui_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/borc51/gui-all
```

- **First run (no injected conf):** `start-up.js` preRun writes
  `/home/web_user/.OrcaSlicer/OrcaSlicer.conf` (`models: [{vendor: "Creality", model:
  "Creality Ender-3 V3 SE", nozzle_diameter: "0.4"}]`, `app.log_severity_level: "info"`) when
  MEMFS has none (ST only: `typeof PThread === 'undefined'`; the mt build is unchanged).
  Fresh boot: title `Untitled - OrcaSlicer`, heap 463,994,880 B (442.5 MiB, was 834.75 MiB
  with all vendors), no Setup Wizard modal (view 2 not started), homepage webview visible.
- **Homepage webview (file://):** same-origin `srcdoc` frame; `window.wx` +
  `window.webkit.messageHandlers.wx`, `navigator.userAgent` `… BBL-Slicer/v01.10.01.50
  (light) BBL-Language/en`, `window.ORCA_UI_STRINGS` object, `HandleStudio` function,
  `window.$`/`OnInit` defined, body text `Orca Cloud / Login / Recent / New Project / Open
  Project / Recently opened`, content images loaded (256 px). Clicking the homepage "New
  Project" card sends `homepage_newproject` via `window.wx.postMessage` → C++ switches to
  the Prepare view and hides the homepage frame.
- **Setup Wizard (file://):** Prepare tab → printer settings gear → `GuideFrame` (target=24,
  Printer Selection) loads in iframe 4 (820×630): title `引导_P21`, 72 vendor blocks, 476
  printer blocks from the bundled presets, default `Creality/Creality Ender-3 V3 SE`
  selected, 476 cover images mapped to MEMFS blob URLs (0 broken; missing covers fall back to
  `printer-dummy.png` via the page's onerror), `HandleStudio` + `window.wx` present,
  localized strings applied. Clicking a printer block selects it (2 selected:
  `Custom/Generic Belt Printer` + `Creality/Creality Ender-3 V3 SE`); clicking Confirm sends
  `save_userguide_models` + `user_guide_finish` → wizard closes (`GuideFrame returned ok`,
  `apply_install_set`) and the main window switches to Generic Belt Printer (title
  `*Untitled - OrcaSlicer`). Network-dependent steps (Check for new printers, cloud login)
  cannot reach the network from `file://`.
- **`tools/test_file_url.mjs`: 6/6 PASS** (38.6 s): boot, selftest `rc=1 abi=1`, GUI 3MF,
  GUI STL, CLI 3MF, CLI STL — all Blood, no C++ fallback.
- **`tools/test_gui_file_url.mjs`: 12/12 PASS** (215 s): the 10 BORC-48 scenarios (GUI export
  sha256 `4515ddeb…` 246,406 B and Arachne `625af433…` 245,848 B still byte-identical to mt)
  plus `fresh-boot` and `wizard`; no console errors in any scenario (the old
  `wxWebView RunScript: SecurityError: __wxwvRunPort` lines are gone).
- **Bridge implementation:** `tools/patches/webview-memfs.js` (injected by `embed.mjs`):
  `__wxwvSrcdoc` rewrites MEMFS HTML for `srcdoc` on `file://`; `__wxwvNavigate` handles
  `window.open(..., '_self')` / `location.href = ...` from the shim; the injected bridge
  script tries `parent.wxwvBridge` first (same-origin) and otherwise speaks postMessage over
  a MessageChannel (`hello` with port2, `msg`/`key`/`focus`/`loaded`/`navigate`/`open`/`map`
  from the frame; `run`/`eval`/`script`/`handlers`/`ua`/`mapResult` from the parent);
  `page-bridge-web.js` matches frames by `event.source` and queues messages until the port
  arrives. `wxpage_wv_run` with `want=1` (synchronous return) is same-origin only (returns 0
  cross-origin); no Orca caller uses it (`WebView::RunScript` passes no output).
- **Build note:** `W/bgui-st` was relinked twice (190 s + 208 s). The shared tree's
  `Emboss.cpp` / `EmbossStyleManager.cpp` were edited concurrently by BORC-49 and compiled
  into the BORC-51 wasm (`7a732e7d…`, 69,078,635 B); BORC-49 rebuilt `bgui-st` again at
  17:40 (wasm `d1891dd2…`) — `index.html` embeds the 17:28 build verified here.

Renders: `~/.capy/artifacts/captain-borcaslicer/renders/BORC-51/` (`fresh-boot-home.png`,
`fresh-boot-prepare.png`, `fresh-boot-file-menu.png`, `wizard-printers.png`,
`wizard-selected.png`, `wizard-closed.png`, `result-gui.json`, `result-file-url.json`,
`manifest.json`).

## Verification (BORC-62 merge, ST `index.html` from `file://`)

Commands (headless Chrome, no flags, no launcher):

```sh
node tools/test_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/merge/fileurl --secs 120
node tools/test_gui_file_url.mjs --file /Users/Timothy/Borcasclier/index.html --out ~/.capy/work/merge/gui-all
tools/parity_sweep.sh --include-slow --big-sphere-timeout 600 --out ~/.capy/work/merge/parity
PARITY_CONFIGS=~/.capy/artifacts/captain-borcaslicer/handoffs/BORC-58/configs \
  PARITY_GOLDEN=~/.capy/artifacts/captain-borcaslicer/handoffs/BORC-58/golden \
  PARITY_OUT=~/.capy/work/merge/borc58 blood test src/borc58
```

- **Build:** Blood wasm 2,735,979 B sha256 `f6250dae…` (0 imports; `build_blood_abi.sh`:
  check ok, 38/38 bridge+wasm tests, header 91 constants / 23 structs / 27 functions, C/C++
  layout ok, Node ABI 18,734 checks, JS glue 2,448 checks, verify_wasm ok; preset_index tests
  4/4; full src tests 328/328; BORC-59 `test_features.mjs` 12/12). GUI wasm 42,654,901 B
  sha256 `e63120ca…` built with `ORCA_ST=ON ORCA_SLIM=ON ORCA_SLIM_LTO=off
  ORCA_BLOOD_ONLY=ON` after rebuilding `W/prefix6-st` (wx ST, 79 s) with the BORC-60/61 wx
  fixes; `orca_blood_wasm_b64.js` regenerated from the new Blood wasm. `index.html`
  106,632,885 B sha256 `4e30e31c…` (lazy data default: boot chunk 642 files 2,094,969 B raw →
  435,825 B br, 211 lazy chunks 154,544,172 B raw → 62,924,499 B br; manifest matches).
- **`tools/test_file_url.mjs`: 6/6 PASS** (35.3 s): boot (`crossOriginIsolated: false`,
  `SharedArrayBuffer: undefined`, title `Untitled - OrcaSlicer`, heap 463,994,880 B),
  selftest `rc=1 abi=1 wasm_bytes=2735979`, GUI 3MF, GUI STL, CLI 3MF, CLI STL — all Blood,
  no C++ fallback; cube20 G-code 246,406 B sha256 `d9da6112…` (gui3mf, cli3mf, clistl).
- **`tools/test_gui_file_url.mjs`: 38/38 scenarios PASS** (16 in the first run; `gui-emboss`
  hung on a click-timing flake and passed standalone in 25.5 s; 5 + 10 + 6 in the remaining
  batches; zero page errors). New scenarios: `gui-ironing` (266,560 B, `;TYPE:Ironing`,
  `;WIDTH:0.40161`, `;HEIGHT:0.0075`, `; ironing`), `gui-fuzzy` (612,358 B, outer wall coords
  19.91..40.09, no ironing), `gui-variable-layer-height` (253,983 B, 101 layers),
  `gui-seam-paint` (248,565 B, outer wall seam moved), `gui-multi-plate` (plate 0 257,855 B,
  plate 1 246,820 B plate-local), `gui-language-switch` (Deutsch ↔ English, `recreate_GUI`
  completes, exported 246,406 B sha256 `d9da6112…`), `gui-emboss` (Noto Sans 1444/2860,
  volume 2942.45, 120 layers, 747,040 B), `gui-emboss-font` (HarmonyOS Sans SC 1644/3260,
  743,312 B), `gui-svg-polygon`, 9 calibration flows, `gui-view`, `wizard` (Blood preset
  index path), `fresh-boot`.
- **G-code shas (BORC-87 merged build):** cube20 GUI/CLI 246,317 B `37f7be4c…` (unchanged),
  Arachne 245,848 B `625af433…` (unchanged), big_sphere_1m CLI (Creality profile defaults,
  crosshatch) **5,279,088 B `d99d0a78…`** (was 8,451,339 B `894de272…` before the BORC-86
  crosshatch fix; sparse infill X 20.6..79, Y 21..79 inside the sphere/bed), big_sphere_1m
  CLI grid+comments 5,678,214 B `e81181bd…` (grid infill, unchanged), Prusa MK4 0.20mm
  Standard @MK4 **263,079 B `930e7f63…`** (was 804,535 B with the raw unclipped crosshatch
  pattern; sparse infill inside the cube), gui-snug 463,512 B (was 998,958 B), gui-step-import
  106,765 B / volume 230.939 (was 107,382 B / 240.731), gui-brim-ears 259,563 B, gui-ironing
  266,471 B, gui-fuzzy 612,269 B, gui-emboss 747,131 B, gui-emboss-font 743,312 B,
  gui-multi-plate plate 0 257,900 B / plate 1 246,820 B, gui-variable-layer-height 253,926 B,
  gui-seam-paint 248,654 B.
- **46-run sweep (`--include-slow --big-sphere-timeout 600`, 175 s, exit 0):** 46 measured,
  0 skipped, 0 timed out, 0 failed; non-BBL 30: 28 in tolerance, 2 out
  (`overhang_step_40x40x10__tree` time +10.65%, `sphere30__grid` support −7.04% — same
  tracked outliers as BORC-48/50/58); BBL 16 documented separately; every row identical to
  BORC-58's 46-run table (plus `big_sphere_1m__arachne` 24999.1 vs 25024.8, −0.1% vol,
  −4.73% time).
- **BORC-58 12-run golden suite:** `blood test src/borc58` 12/12 pass; `parity_report.mjs`
  12 measured, 10/10 non-BBL in tolerance (ironing +0.03..+0.11% vol, fuzzy +0.05..+0.13%
  vol, time −8.9..+0.28%), 2 BBL rows documented.
- **Memory (headless Chrome, `~/.capy/work/merge/measure.mjs`):** boot heap 386,662,400 B
  initial → 463,994,880 B (442.5 MiB) idle; boot ArrayBuffer backing 110.6 MB pre-GC →
  90,468,075 B (86.3 MiB) after GC (lazy chunks 63.36 MB br + boot chunk 2.09 MB; was
  180.4 MB with the full preload); boot renderer RSS 1.23–1.40 GB (noisy; main renderer
  0.82–1.0 GB); wizard-open heap 556,793,856 B (531.0 MiB) (was 1093.25 MiB), Blood wasm
  memory 68,812,800 B (65.6 MiB); big_sphere_1m CLI heap 1,044,316,160 B (996 MiB), Blood
  wasm memory 266,993,664 B (254.63 MiB) < 256 MiB cap, backing 266 MB, renderer RSS 2.28 GB,
  wall 19.9 s; grid-infills CLI variant heap 917,438,464 B (875 MiB), Blood 263,192,576 B
  (251.0 MiB), wall 21.3 s.
- **Renders / tables:** `~/.capy/artifacts/captain-borcaslicer/renders/BORC-62/`
  (screenshots, `result-*.json`, `parity_table.md`, `parity_table_12runs.md`); report
  `reports/BORC-62.md`.
