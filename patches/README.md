# Patches — OrcaSlicer GUI build

The GUI compiled into `index.html` is **OrcaSlicer nightly 2.6.0-dev (commit `c7358b6`)**,
built with Emscripten (single-threaded, JSPI) after applying the patches in this folder to
the upstream tree (<https://github.com/OrcaSlicer/OrcaSlicer>, AGPL-3.0). Upstream OrcaSlicer
plus these patches is the corresponding source of the GUI binary embedded in `index.html`.

- `browser-port/` — the browser port patches applied to the OrcaSlicer tree and its build
  system: `orcaslicer-nightly.patch`, `orcaslicer-st.patch` (single-threaded build),
  `blood-shim-nightly.patch` (libslic3r → Blood C ABI shim), `orcaslicer-presets-blood.patch`,
  `orcaslicer-preview-blood.patch`, `tbb-serial-st.patch` (serial oneTBB shim),
  `borc61-language-switch.patch`, `engine-nightly.patch`, `muon3d-engine.patch`,
  `orcaslicer.patch`; and `wxwidgets.patch` (applies to wxWidgets 3.1.5 ST).
- `orca/` — the per-task patches applied on top for the final build: BORC-70
  (`borc70-browser-port.patch`), BORC-71 (`borc71-gui.patch`), BORC-72 (`borc72-orca.patch`,
  `borc72-browser-port.patch`), BORC-74 (`handoff-cmake-borc74-only.patch`), BORC-75
  (`handoff-wx-canvas.patch`), BORC-76 (`borc76-orca.patch`, `borc76-app-fonts.patch`,
  `borc76-loader.patch`), BORC-77 (`borc77-orca.patch`), BORC-81 (`borc81-blood.patch`, the
  `orca_geom` dep in `src/gcode/package.blood`, already applied in this repo's `src/`),
  BORC-84 (`borc84-orca.patch`, `borc84-browser-port.patch`), BORC-85 (`borc85-orca.patch`),
  BORC-86 (`borc86-orca.patch`, `borc86-browser-port.patch`, `borc86-blood.patch`),
  BORC-88 (`borc88-orca.patch`: GLTexture RGB8 scene-cache capture), BORC-89
  (`borc89-orca.patch`: ORCA_YIELD points, no `invalid_all_plate_thumbnails()` on Preview
  switch, imstb_truetype; `borc89-browser-port.patch`: CMakeLists yield points), BORC-90
  (`borc90-gui.patch`: 1024 px texture caps, Latin-only ImGui atlas + CJK rebuild, font
  path, emboss validation, idle scheduler logs), BORC-92 (`borc92-colourpicker.patch`,
  `borc92-undoredo-reduce-noisy.patch`: Filament Settings colour-picker heap blowup and
  emboss Undo/Redo trap), and the BORC-138 merge of BORC-97/98/91/92/90/100
  (`borc138-orca.patch`, `borc138-browser-port.patch`, `borc138-wx-js.patch`,
  `borc138-graphics-context.patch`: Online region, Device offline card, About/Plugins/
  Updates messages, 24-language switch + wx.js/graphics-context font fallback, lazy ImGui
  glyph atlas, crash fixes, menu/dialog fixes, Publish/Run Script/Agent Activity/Device
  webviews, export-all, focus restore). `borc79-*.patch` are the optional lazy-font
  patches, **not** included in the final build.

The Blood backend (the libslic3r port) lives in this repo under `src/`, with the C ABI header
in `include/orca_slicer_abi.h` and the build scripts in `tools/`. The single-file loader and
embedding code are in `web/` and `tools/embed.mjs`; the BORC-139 viewport fix (keep the light
render-path Blood bridge calls `convex_hull`, `preset_index_available`, `calib_call` and
`wipe_tower_call` synchronous instead of async `WebAssembly.Suspending` RPCs) is in
`tools/embed.mjs` (`patchBloodRpc`), not in a GUI patch; the BORC-141 fix (await
`Module._orca_shim_on_event` and wrap `orca_shim_on_event` in `WebAssembly.promising` so the
chunked G-code export path can suspend) is in the same `patchBloodRpc`.
