# AE Tools · 3.0.0

Canonical source: NasaatR/AE-Tools, main. Initial base 31800df, research milestone 26e367a, 2.8 integration 296ba70. Manifest com.nasaat.aetools.panel. Windows 11, AEFT 25–27, CEP 12 and ExtendScript. Command IDs remain stable. Settings include English and Russian labels. Full feature and acceptance priorities: docs/ROADMAP.md.

## 3.0.0 · W30 Astra R3

This local build extends the supplied 2.9.8 sources. No GitHub release. The compiled host and panel come from the same directory. Expression edits require fresh preview and explicit Apply. A CEP worker runs literal and regex search, and the host validates every change before opening Undo. Saved-library v2 clients keep their original response. The stack option includes bounded label and trim data. Existing schema-1 packs remain compatible. Native Windows installation, production signing and real AE testing remain separate. See the combined ASTRA_CHANGES.md for the evidence and smoke cases.

## 2.9.8 · Shared folders, portable packs and saved preset navigation

Built on `1034f3f` (v2.8 and 2.9.5/2.9.6/2.9.7 release packages remain immutable).

- **Configurable Global Saved Library & cross-PC pack exchange (`host/modules/saved-library.jsx`, `host/core.jsx`, `panel/ui/bridge.js`, `panel/ui/windows.js`, `panel/ui/icon-library.js`, `panel/ui/saved-library.js`, `panel/ui/panel.js`):**
  - Retains schema 1 (`library.json` + immutable `saved.<uuid>.json` payloads) while adding a separate per-machine local preference (`Folder.userData/Nasaat/AE Tools/saved-library-location.json`, excluded from packs and settings snapshots) for **Choose folder** (e.g., synced Yandex Disk / Dropbox subfolder) and **Reset to default**.
  - Adds **Export All Saved Buttons Pack** (exports every saved preset regardless of active filters, bounded to 64 MiB) and **Import Pack** (full pre-validation, identical-preset deduplication across UUID/legacy-receipt/`packSource`, ID conflict remapping, and atomic single-manifest commit with concurrent-edit detection and `.previous` recovery).
- **Monochrome metadata badges & RU/EN physical-key browsing (`panel/ui/saved-library.js`, `panel/ui/board.js`, `panel/ui/panel.css`, `host/modules/saved-scene.jsx`):**
  - Displays monochrome badges (`Text`, `Shape`, `Precomp`, `Null`, `Light`, `Camera`, `Solid`, `Footage`, layer count, `FX N`, `Keyframed`, `3D`) on saved button cards, dock tiles (`>= 44 px`), tooltips, and command search results; older manifests derive summaries on demand in memory without rewriting synced manifests.
  - Adds search (`Ctrl+F` / `/`), tag pills + favorites star filter (`Shift+F`), physical `KeyboardEvent.code` navigation (`Arrows`, `Home`/`End`, `Enter`/`Space`, `F2` rename, `F` favorite, `Esc` clear), and background-sync focus/filter preservation.
- **Host hardening (`host/modules/saved-properties.jsx`, `host/modules/saved-scene.jsx`, `host/modules/animation-manager.jsx`):**
  - Handles joined/separated Position defaults, preserves key labels on non-interpolated Source Text, guards temporal/spatial tangent writes, postpones mask locking until expressions are written, and strengthens animation ownership/ambiguous-marker/custom-reveal-expression checks.
- **Validation:** 167 automated unit/contract/host/state/pack/window tests passed (`npm test`, including Acorn 8.15.0 strict ES3 checks across all 15 JSX sources, expressions, and compiled `host.jsx`), Playwright Chromium UI suite passed (`npm run test:ui`, zero console/page/request errors across `210–925 px`, 10 screenshots including `saved-library.png`), and verified portable CEP ZIP (`215` files, 169 SVGs + 24 Frosted WebPs) mirrored to `D:\YandexDisk\GitHub\AE-Tools\`. Native Windows AEFT 25–27 dialogs, live sync-client replication, and owner-signed ZXP/EXE packaging remain pending live AE acceptance.
- `host.jsx` SHA-256 `57bb680da69735175ed04249e36c5af68f526dd987c64dcfafd2f2ee8edd80ac`
- `AE-Tools-2.9.8-CEP.zip` SHA-256 `c366d3f57f2bb7ece31dbcffd4c397b052c25a1c0eff86483acbe766a2c96098`

## 2.9.7 Global Cross-Project Saved Library, Monochrome Settings Redesign & 169-Icon Picker

Built on `51068e7` (v2.8 and 2.9.5/2.9.6 release packages remain immutable).

- **Global cross-project Saved Layers & Effects library (`host/modules/saved-json.jsx`, `saved-library.jsx`, `saved-properties.jsx`, `saved-scene.jsx`, `saved-buttons.jsx`, `host/core.jsx`):**
  - Persists saved layer groups and effect presets externally under `Folder.userData/Nasaat/AE Tools/saved-buttons/` (`library.json` manifest + immutable `saved.<uuid>.json` payloads) instead of project-local `comp.id` template comps, using atomic write/verify/rename with `.previous` recovery and pure ES3 non-`eval` JSON parsing.
  - Reconstructs text (including box text and mixed character ranges), vector shapes, masks, solids, nulls, adjustment layers, cameras, lights, linked footage, nested precomps (up to 24 levels), recursive property trees, keyframe interpolation/ease/spatial tangents/roving, separated Position axes, expressions, parent/matte graphs, Layer Control references, and native Layer Styles without touching AE clipboard copy/paste.
  - Silently migrates legacy v1 project template comps (`07 BIN/AE Tools Buttons`) once via persistent marker receipts (preventing duplicates on subproject renumbering or resurrection after delete); supports right-click rename/tags/export/delete and **Settings → Icons → Import button**, plus `File.decode(f.name)` Cyrillic/space filename safety and non-interpolated Marker/TextDocument keyframe guards.
- **Monochrome Settings redesign & 169-SVG categorized RU/EN Icon Picker (`panel/ui/panel.css`, `panel/ui/panel.js`, `panel/ui/state.js`, `panel/ui/windows.js`, `panel/ui/icon-library.js`, `panel/icon-keywords.json`, `panel/icons/*.svg`):**
  - Redesigned **Settings → Appearance** with neutral pure `R=G=B` monochrome cards (`#dedede` accent, `12 px` readable font baseline, 2-column bounded card grid, **Dock icon style**, **Paste snapshot**, `buttonNames` included in full snapshots, zero colored accent borders, and color-accurate HSV `.color-popover` / swatch rendering without `grayscale` filter distortion).
  - Expanded built-in monochrome SVG library from 61 to **169 SVGs** (+108 uniform 24×24 `stroke-width="1.75"` `currentColor` icons) across 13 categories with RU/EN alias search (`ё → е`), hover/focus live previews, and in-place saved-target patching that preserves search focus, filters, and scroll across background polls.
  - Fixed all forensic state/layout/host edge cases: `saved.*` IDs preserved across startup, `layout()` drag/reorder, favorites/hidden/wide, and custom presets; `buttonNames` synced across snapshots & detached windows; LIFO `Escape` on tag drafts; `animation-manager` preflights locked/keyed/expression controls even when playhead value equals the edit.
- **Validation:** 135 automated unit/contract/host/state/pack/window tests passed (`npm test`, including Acorn 8.15.0 strict ES3 checks across all 15 JSX sources, expressions, and compiled `host.jsx`), Playwright Chromium UI suite passed (`npm run test:ui`, zero console/page/request errors across `210–925 px`), and verified portable CEP ZIP (`214` files) mirrored to `D:\YandexDisk\GitHub\AE-Tools\`.
- `host.jsx` SHA-256 `1d622f4046ffa3cacb21665f7bf8bf8f4b8b67cfb82cd57fa54508f9bb20c7d9`
- `AE-Tools-2.9.7-CEP.zip` SHA-256 `a0a98f8481bbede18b5e3c4fde3273ba8e22e3451e79897a3287d496e950cbea`

## 2.9.6 Smart Unified Move In / Out / In + Out & Inverted Pass-Through Out

Built on `ca7d1fe` (v2.8 remains immutable on GitHub Releases).

- **Inverted pass-through Out by default (`host/modules/text-move.jsx`, `panel/catalog.json`, `panel/ui/panel.js`):**
  - `textMoveBoth` (`Move in + out`) now sets `Out side = oppositeSide(In side)` (`side ^ 1`: Bottom ↔ Top, Left ↔ Right) so entry and exit flow continuously in the same direction (e.g. `In` from Left `→`, `Out` to Right `→`; `In` from Bottom `↑`, `Out` to Top `↑`).
  - `textMoveOut` (`Move out`) now defaults to `variant: 3` (`To right`, inverted from `textMoveIn`'s `2` = `From left`), and clicking any arrow on the dock direction strip sets `textMoveIn` + `textMoveBoth` to `i` and `textMoveOut` to `i ^ 1`.
  - `Manage animations → Text Move` normalizes paired `Out side` when inspecting `In + Out` so inverted pairs display cleanly instead of `"mixed"`.
- **Smart unified Text + Non-Text Layer Motion (`panel/presets/Layer-Motion.ffx`, `tools/fader-preset.py`, `host/expressions/auto-fader.js`, `host/modules/auto-fader.jsx`, `host/modules/animation-manager.jsx`):**
  - Merged the separate `Auto Fader` dock tile into smart **Move in** (`textMoveIn`), **Move out** (`textMoveOut`), and **Move in + out** (`textMoveBoth`) buttons that work on text layers, non-text visual layers (shapes, footage, solids, precomps), and **mixed selections** in one atomic Undo step.
  - Added bundled `panel/presets/Layer-Motion.ffx` (`Pseudo/NasaatAF-1600`, 10 controls including independent `In side`, `Out side`, `In travel (px)`, `Out travel (px)`, `Ease (%)`, `Motion`, `In/Out seconds`, `Enable In/Out`) with exact `movementCurve` cubic easing and live `In`/`Out` marker retiming matching `Text Motion`, while retaining full backward compatibility with `Pseudo/NasaatAF-1500` and legacy 1.4 Auto Fader in `Manage animations`, `Remove animations`, `Transition Shifter`, and `autoFader`.
  - Supports incremental `Move in` → `Move out` application on non-text layers, opacity-only mode (`travel = 0` → `Motion = Off`), and upgraded `editFader` + `Manage animations → Layer Motion` to inspect and edit independent `In/Out` sides and travel distances.
- **Validation:** 108 automated unit/contract/host/state/pack/window tests passed (`npm test`, including new mixed-selection, incremental In→Out, opacity-only, marker retiming, and atomic preflight tests + strict Acorn ES3 AST check), Playwright Chromium UI tests passed (`npm run test:ui`, zero console/page/request errors across `210–925 px`), and verified portable CEP ZIP synced to `D:\YandexDisk\GitHub\AE-Tools\`.
- `host.jsx` SHA-256 `25f094e8b59d8ffaad26b244a3815c0e203f72a1cc9d18763c751216d3445d95`
- `AE-Tools-2.9.6-CEP.zip` SHA-256 `81e8f82c5dd70dc84e67681e2cdd8af35f57cc60356c1a2f2d401869a328531d`

## 2.9.5 Wave 4 Power Workflows, Import Merge Diff, Enriched Diagnostics & Artifact Sync

Built on `dde4f78` (v2.8 remains immutable on GitHub Releases).

- **Power Command Mode, Repeat Last & Cyrillic-Safe Shortcuts (`panel/index.html`, `panel/ui/panel.js`, `panel/ui/panel.css`):**
  - Added layout-independent **`Ctrl/Cmd + K`** (`e.code === "KeyK"`) to launch Command Mode (`>`), **`Alt + Shift + R`** (`e.code === "KeyR"`) to repeat the last completed command (`lastCommand`) with its exact parameters (including `anchor` point and `align` target), and **`?`** (`Shift + Slash`) to open **Tool guide & shortcuts** (respecting `detachedSettings`).
  - Pinned **`Repeat · <Last command>`** at the top of Command Mode, ranked recently executed tools ahead of unused tools, added concise active-parameter badges (`.command-meta`), added `Alt + Enter` Quick Options support directly inside Command Mode Search and `.command-list`, and fixed narrow `210 px` Command Mode grid clamping (`#groups.is-commands` + `minmax(0, 1fr)`).
- **Import Snapshot `Merge` vs `Replace` Pre-Flight Diff & Enriched Diagnostics (`panel/ui/state.js`, `panel/ui/panel.js`):**
  - Added **`Replace all`** / **`Merge into current`** mode support to `ToolState.parseSettingsSnapshot()` and `ToolState.importSettings()`: Merge preserves existing `hidden`/`wide`/`order` layout, unions `favorites`, merges custom `presets` (capped at 16), merges per-tool parameters and `buttonColors`, preserves existing uploaded `data:` icons, and surfaces live per-category diff counts (`appearance`, `tools`, `presets`, `layout`, `icons`, `colors`) in `.import-preview`.
  - Upgraded **Details / Diagnostics** (`diagnosticReportText()`) with sanitized host, active composition (`dom.compositionInfo`), workspace theme/density/preset/default state, non-default tool parameter overrides, last command summary, and `navigator.clipboard` fallback alongside `Save TXT`.
- **Docs, Portable CEP ZIP Packager & Wave 5 Polish (`README.md`, `README.ru.md`, `tools/pack.js`, `tests/pack.test.js`, `tests/browser.js`):**
  - Added Russian user documentation [README.ru.md](README.ru.md) cross-linked with [README.md](README.md), added CI/version/host/license badges, Frosted icon preview disclosure, exact settings snapshot JSON/local-boundary docs, and updated `installer/NOTES.md`.
  - Added zero-dependency reproducible packager `tools/pack.js` (`npm run pack`) creating `build/AE-Tools-2.9.5-CEP.zip` + `.sha256` (`com.nasaat.aetools.panel/`, 103 files) with full inflate/CRC-32/SHA-256 round-trip, manifest version parity, and `host.jsx` ES3 verification, and synced the verified ZIP + `.sha256` to `D:\YandexDisk\GitHub\AE-Tools\`.
  - Fixed detached popup close race in `tests/browser.js` (`keyboard.down("Escape")` catch guard), enforced zero Chromium `console` errors/warnings across all pages/popups via shared `trackPage()`, restored standard `380 × 560` viewport for `build/animation-manager.png`, exported portfolio previews to `D:\YandexDisk\Antigravity-Projects\Portfolio-Previews\AE-Tools\`, and added unit + Playwright UI coverage (`tests/state.test.js`, `tests/pack.test.js`, `tests/browser.js`).
- **Validation:** 104 automated unit/contract/host/state/pack/window tests passed (`npm test`) including strict Acorn ES3 AST checks and ZIP round-trip verification (also independently checked via Python `zipfile.testzip()`), and Playwright Chromium UI tests passed (`npm run test:ui`, zero console/page/request errors) across `210–925 px`. Real Windows/AE 27 installation, signed ZXP/EXE packaging (`ZXPSignCmd` + NSIS 3 + owner cert), and the four-FFX playback comparison remain pending.
- `host.jsx` SHA-256 `ed69110019c0bd296089767524ceb0bc49c490d452cbf8574008d55b99dc4b9b`
- `AE-Tools-2.9.5-CEP.zip` SHA-256 `a5b6ba6f2c0d3d7b51ca64ba78e2959078f00ba12b30cd71e85f110a94d9a6a2`

## 2.9.4 AE Host Safety, Strict ES3 AST & Edge-Case Verification (Wave 4)

Built on `29bef3b` (v2.8 remains immutable on GitHub Releases).

- **Adobe After Effects host safety & correctness fixes:**
  - `reverseKeys` (`host/modules/timeline.jsx`): fixed spatial Bezier tangent reversal to swap `inTan`/`outTan` without negating (preserving identical path geometry), inverted non-spatial `KeyframeEase` speeds while preserving spatial speed magnitude along the curve, updated key slots in place so `ADBE Time Remapping` never drops to `0` keys during reversal, sequenced `setRovingAtKey` safely around ease/tangent writes, and deduplicated properties across COM wrappers via canonical `parentProperty` path.
  - `freezeLastFrame` (`host/modules/timeline.jsx`): guarded `layer.stretch <= 0` and changed both `apply()` and `restore()` to write the target/saved Time Remap keyframes *before* pruning extra keys so `ADBE Time Remapping` `numKeys` never hits `0` (including on 1-frame layers at `startTime`).
  - `ordinary2D` / `anchor` (`host/core.jsx`, `host/modules/layers.jsx`): guarded missing `ADBE Transform Group` and missing/null `sourceRectAtTime`, and rejected `p.numKeys > 0` on Anchor Point, Scale, and Rotation so 1-keyframe properties (`isTimeVarying === false`) never crash `anchor.setValue()` in AE.
  - `trimBelow` / `trimAbove` (`host/modules/timeline.jsx`): rejected subframe / floating-point boundary touches (`hi - lo < fd - 0.000001`) in `Overlap only` mode before opening an Undo group.
  - `align` (`host/modules/align.jsx`), `sourceComp` (`host/modules/project.jsx`), `fitSavedLayers` (`host/modules/saved-buttons.jsx`), `autoFader` (`host/modules/auto-fader.jsx`), and `transitionShifter` (`host/modules/transition-shifter.jsx`): guarded missing Scale/Rotation properties in `basis()`, zero `layer.stretch` in `sourceWrapperSpec()`, expression-driven Scale/Rotation in `fitSavedLayers()`, and unified marker lookup via `findKeyAtTime()`.
- **ES3 AST gate & panel/snapshot edge-case hardening:**
  - `tools/build.js`: expanded Acorn `ecmaVersion: 3` + `allowReserved: "never"` gate with `Intl`, TypedArrays/DataView/ArrayBuffer, `BigInt`, `globalThis`, `console`, `fetch`, `URL`, `TextEncoder`/`TextDecoder`, `AbortController`, `queueMicrotask`, ES6 static methods (`Date.now()`, `Number.isFinite()`, `Number.isNaN()`, `Object.is()`, etc.), and tests validating generated `textReveal` / `parent` / scoped `AEBridge` expressions.
  - `panel/ui/state.js`: materialized `scope: "appearance"` user-default promotions against `exportSnapshot()` so promoted defaults stay self-contained across future layout/tool edits.
  - `panel/ui/panel.js` & `panel/ui/panel.css`: marked HTML5 `badInput` (`"e"`) invalid on numeric spinbuttons, flushed debounced `appearanceDirty` immediately on color picker `pointerup` and `Copy settings`, routed `Alt+Click` on `anchor` directly to Icon Editor (matching its tooltip), closed `openPresetMenu` on workspace scroll, and added narrow `210 px` wrapping/truncation fixes for `Manage animations` rows and dock `footer`.
- **Version, docs & packaging audit:**
  - Bumped patch cleanly to `2.9.4` across `package.json`, `package-lock.json`, `panel/CSXS/manifest.xml`, `installer/setup.nsi`, `installer/NOTES.md`, `panel/ui/panel.js`, `tests/state.test.js`, `docs/CONTINUE.md`, `README.md`, and `PROJECT_STATE.md`.
  - Audited `installer/package.ps1`, `installer/setup.nsi`, `.github/workflows/check.yml`, `gh release list` (`v2.8` latest preview), and `D:\YandexDisk\GitHub\AE-Tools` (absent; `ZXPSignCmd`, NSIS 3 `makensis.exe`, and `AETOOLS_CERT_PASSWORD` are not present locally, so signed `.zxp`/`.exe` packaging remains blocked on signing tooling while `build/panel` builds cleanly).
- **Validation:** 102 automated unit/contract/host/state/window tests passed (`npm test`) including strict Acorn ES3 AST checks, and Playwright Chromium UI stress tests passed (`npm run test:ui`) across `210–925 px`. Real Windows/AE 27 installation, ZXP/EXE packaging/signing, and the four-FFX playback comparison remain pending.
- `host.jsx` SHA-256 `ed69110019c0bd296089767524ceb0bc49c490d452cbf8574008d55b99dc4b9b`

## 2.9.3 Final Performance, WCAG 2.2 AA Accessibility & Docs Sync (Wave 3)

Built on `88c22aff8a0ef35abd334eb1aa1d5d610f6d597e` (v2.8 remains immutable on GitHub Releases).

- **WCAG 2.2 AA accessibility, contrast & focus lifecycle:**
  - Computed contrast-safe `--accent-ui` (`contrastSafeAccent` with memoized 1-entry cache, `>= 4.5:1` against Light `raised`/`bg`) in `panel.js` while leaving `--accent` unchanged on `:root`; applied `--accent-ui` across `.opt-dot`, busy `#dot`, and `.anchor-block` indicators; darkened Light `--success` (`#146c34`), removed `0.85` placeholder opacity, added `[tabindex]:focus-visible` outlines, and added complete `@media (forced-colors: active)` support in `panel.css`.
  - Preserved keyboard focus across in-place redraws in `settings()`, `animationDefaults()`, `options()`, `layout()`, and `#prefNav` tab switches; restored focus on **Import settings** LIFO `Escape` and **Cancel**, restored listbox `Tab` focus to the invoking trigger (`openPresetMenu`, `dropdown`), guarded `#sheet` `Tab` trapping even when focus leaves `#sheet`, updated `.command-list` to `role="group"` (`aria-label="Commands"`), upgraded modal `Tab` trap visibility to `getClientRects().length > 0 && !n.closest("[hidden]")`; added `scroll-padding-top`/`scroll-padding-bottom`/`scroll-margin-block` for sticky search/action bars (WCAG 2.4.11).
  - Added `aria-valuemin`/`aria-valuemax`/`aria-valuenow` + `Home`/`End`/`PageUp`/`PageDown` to `.cp-sv`, `pointercancel` + overlay-close drag cleanup on `.cp-sv`, `PageUp`/`PageDown`/`Home`/`End` to `slider()` ranges (including split centered rails), `{ passive: false }` wheel-hijack prevention + `inputMode` + `-0` normalization + clickable Reset during invalid drafts on sliders and color inputs, LIFO `Escape` for uncommitted color drafts, `touch-action` (`manipulation` / `none` on `.cp-sv`), `24×24` min targets on color format toggles & compact Shifter resets, and physical `e.code === "Slash"` dock search support across EN/RU keyboard layouts.
- **Performance & lifecycle cleanup:**
  - Cleared `gridTemplateColumns`/`gridTemplateRows` in `board.js` when `!nodes.length` so empty states don't inherit fixed tile row tracks.
  - Added `closeOverlays(false)` on `pagehide` in `panel.js`, unified dock + child `pagehide` timer/closed cleanup in `windows.js`, guarded unchanged `compositionInfo` text writes during 1.8 s polling, and replaced `Math.random()` listbox IDs with deterministic sequence IDs.
- **Version, docs & artifact check:**
  - Bumped patch cleanly to `2.9.3` across `package.json`, `package-lock.json`, `panel/CSXS/manifest.xml`, `installer/setup.nsi`, `installer/NOTES.md`, `panel/ui/panel.js`, `tests/state.test.js`, `docs/CONTINUE.md`, `PROJECT_STATE.md`, and refreshed `README.md`.
  - Checked `D:\YandexDisk\GitHub\AE-Tools`: directory does not exist and signed `.zxp`/NSIS `.exe` packaging (`installer/package.ps1`) requires `ZXPSignCmd`, NSIS 3 (`makensis.exe`), and the owner signing certificate (`AETOOLS_CERT_PASSWORD`), none of which are present locally; rebuilt verified CEP payload (`build/panel`) cleanly via `tools/build.js`.
- **Validation:** 99 automated unit/contract/host/state/window tests passed (`npm test`) including strict Acorn ES3 AST check, and the Wave 3 Playwright Chromium UI suite passed (`npm run test:ui`) across 210–925 px (Light-mode contrast, focus retention, invalid-draft Reset, `-0`, slider keyboard, LIFO color `Escape`, Cyrillic `Slash`, empty-search grid cleanup, and 441/480/320/210 px extreme-font reflow). Real Windows/AE 27 installation, ZXP/EXE packaging/signing, and the four-FFX playback comparison remain pending.
- `host.jsx` SHA-256 `fe2e5ec3593e8decfe0dc9f3d28d5752041bb2f9cc48f27caa62a3381ff46b87`

## 2.9.2 Workflow presets, Quick Options & UX stress-test hardening (Wave 2)

Built on `a37c2e7bcbbde71baadfec1f1d41d46a5e86307d` (v2.8 remains immutable on GitHub Releases).

- **High-value workflow upgrades (informed by KBar, Motion Tools Pro & FX Console UX patterns):**
  - **Quick Tool Options & Inline Run (`Alt + Click` / `Alt + Enter`):** `Alt + Click` on any parameterized dock tile (or `Alt + Enter` in Search) opens inline Quick Options directly in the dock (even when detached Settings is enabled) with an immediate **Run** primary button that executes and closes on success.
  - **Workflow Presets (built-in + custom):** Added curated non-destructive task views (**All tools**, **Text & Motion**, **Timeline & Cut**, **Layers & Comp**) plus user-saved custom presets (up to 16) in **Customize layout** and quick-switch via **`Alt + Click` on the Star button** (`Workflow presets` themed `listbox`) or Command Mode.
  - **Command Mode (`>`) & Spatial Dock Navigation:** Prefixing Search with `>` switches the dock into Command Mode (presets, panel views, and tools); normal search now supports multi-word token matching (`"freeze frame"`, `"trim key"`). Added spatial `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End` navigation across dock tiles and the 3×3 anchor grid, plus Arrow/Home/End navigation across Settings tabs.
- **Multi-format color picker & extreme edge-case hardening:**
  - Upgraded row color inputs (`maxLength = 32`) and the HSV Color Picker popover to accept and switch cleanly between **HEX**, **RGB**, and **HSL** formats (`Escape` reverts invalid draft text without closing Settings), added non-blocking `R=G=B` / `Tinted` monochrome cues, trapped `Tab` focus inside open color dialogs, and clamped `.color-popover` width + wrapped `.color-row` cleanly at `210 px`.
  - Fixed slider `dblclick` race when click #1 lands directly on the baseline while `appearanceDirty` is active; wired per-slider reset baselines to promoted personal defaults (`ToolState.defaultAppearanceValue`); added `aria-invalid` + `Escape`/`blur` revert on out-of-`hardBounds` numeric input; clamped `#sheet` typography (`clamp(9px, var(--font), 16px)`) so extreme dock font sizes (`256 px`) keep Settings usable; guarded `board.js` `initial` floor at `gap = 512` and tightened `925 × 235` compact Transition Shifter layout; synced `activePreset` / `presets` dock rebuilds in `windows.js`.
- **Validation:** 99 automated unit/contract/host/state/window tests passed (`npm test`) and Playwright Chromium Wave 2 stress tests passed (`npm run test:ui`) across 210–925 px (multi-format colors, extreme inputs, `0`/`false` persistence, slider races, keyboard navigation, and all 6 tabs at 210/320 px). Real Windows/AE 27 installation, ZXP/EXE packaging/signing, and the four-FFX playback comparison remain pending.
- `host.jsx` SHA-256 `fe2e5ec3593e8decfe0dc9f3d28d5752041bb2f9cc48f27caa62a3381ff46b87`

## 2.9.1 UX, controls & timeline upgrades (Wave 1)

Built on `58e7de37d2d22d1209258b36933ff5d4c21c6673` (v2.8 remains immutable on GitHub Releases).

- **Control semantics & theme-matched overlays:**
  - Replaced instant checkboxes and binary On/Off choice groups (`detachedSettings`, `autoFit`, `motion`, `Favorite`, `autoFader.motion`) with accessible `role="switch"` controls.
  - Upgraded 2–5 option choice groups (including `Transition Shifter` Shift target / Stagger target / Layer order) to `role="radiogroup"` / `role="radio"` with full WAI-ARIA APG arrow/Home/End keyboard navigation and hover-safe `--accent` border specificity.
  - Replaced native `<select>` and oversized >5-item button grids (`sourceComp.label` 18 items, `transitionShifter.alignTarget` 6 items) with a body-mounted, pure `R=G=B` themed custom `listbox` with flip/shift collision positioning and typeahead.
  - Replaced native `<input type="color">` with compact `hex + clickable swatch + per-color reset` rows and a Chromium-99-safe (`no oklch`) HSV Popover Color Picker (`Escape` returns focus to swatch).
  - Fixed `#sheet` open transition opacity bleed-through, search placeholder truncation at 210 px, and `.pref-nav` wrapping at 320–480 px.
- **Sliders, extended numeric inputs & portable defaults:**
  - Added per-slider accessible Reset buttons (`rotate-ccw`), explicit unit suffixes (`px`, `fr`, `s`, `%`), `Extended` indicator when typing past everyday rail bounds (`ToolState.hardBounds` + extended catalog limits), live Density preset state (`Compact` / `Comfortable` / `Custom`), and double-click `pointerup`/debounce race guards preserving numeric input double-click selection.
  - Enhanced **Copy settings** / **Import settings** with `.json` file load/export, live validation diff preview, **Save as default** / `"Also save as my default reset profile"` promotion (`Reset to my default` vs `Factory defaults`), and **Reset layout** in `Customize layout`.
- **New Timeline tools & keyboard shortcuts:**
  - `freezeLastFrame`: samples the last visible frame (`outPoint - frameDuration`), avoids the empty terminal keyframe, sets `HOLD` keyframe interpolation, and extends to `Composition end`, `Work area end`, or `Keep out point` with full rollback.
  - `reverseKeys`: reverses values, swapped temporal ease, swapped interpolation, roving/labels, and inverted spatial tangents across selected properties (honoring ≥2 `selectedKeys`) or all keyed properties via shared `scanLayerProperties()`.
  - Dock search supports `Enter` (run first matching tool) and `ArrowDown` (focus grid); Icon Editor links directly to **Tool options…** for parameterized tools.
  - Updated `.github/workflows/check.yml` to Node 24-native `v7` GitHub Actions.
- **Validation:** 95 automated unit/contract/host/window tests passed (`npm test`) including strict Acorn ES3 AST check, and the Playwright Chromium UI suite passed (`npm run test:ui`) across 210–925 px. Real Windows/AE 27 installation, ZXP/EXE packaging/signing, and the four-FFX playback comparison remain pending.
- `host.jsx` SHA-256 `fe2e5ec3593e8decfe0dc9f3d28d5752041bb2f9cc48f27caa62a3381ff46b87`

## 2.9.0 hardening and workflow updates (Antigravity)

Built on `296ba70a343756d64c7336e83e596cb3b2258bf5` (v2.8 remains immutable on GitHub Releases).

- **Host ExtendScript fixes & P1 timeline depth:**
  - `anchor`: added source/parent pixel aspect ratio (`pixelAspect`) compensation under rotation matching `align.jsx`.
  - `parent`: computed the shared external parent only across top-level (non-descendant) selected layers so selecting a parent and its child under an unselected root preserves the root hierarchy.
  - `sourceComp`: preflights ambiguous `02 COMPS` / `03 PRE COMPS` folders before opening an Undo group; restores layer `inPoint`/`outPoint` via grow-before-shrink to avoid AE clamping on disjoint or reversed ranges.
  - `saved-buttons`: strengthened `savedButtonRows` cache invalidation (`revision` type check, `numItems`, project `file`) and `lastViewedComp` project-file guard; `saveButton` uses `1/frameDuration`; `fitSavedLayers` safely skips audio-only layers lacking transform properties and routes single-keyframe (`numKeys > 0`) / separated-dimension layers through the frame-fit null without calling `setValue()` or reading separated `Position`.
  - `text-move` / `animation-manager` / `auto-fader` / `transition-shifter`: grouped `Text Motion` now marks extra artist-added selectors as edited; shifted keyed travel clamps to `[0, 32000]`; `editFader` rejects colliding restored In/Out boundaries before mutating controls; `editReveal` allows full-layer single-phase reveals, clamps out-of-range marker frames to `[1, 600]`, and skips queued moves during collision checks; `autoFader` error cleanup checks nearest-key match before deleting markers; `shifterBoundary` reads controls defensively; removed unused `host/modules/controls.jsx`.
  - `trimKeys` (P1): added `All properties` / `Selected properties` scope and `Both edges` / `In point only` / `Out point only` modes, fallback scan for Effect/Mask parades, and `try/catch` around unreadable custom properties.
  - `sequence` (P1): added frame `overlap` (`0–600` frames) with preflight span validation.
- **CEP panel, build & installer hardening:**
  - `tools/build.js`: emits `PRODUCT_VERSION` and discovered `GLASS_ICONS` from source; extends strict Acorn ES3 gate with an AST guard rejecting non-ES3 globals (`JSON`, `Promise`, `Set`, `Map`, etc.) and ES5+ stdlib calls (`.forEach()`, `.map()`, `.trim()`, `Object.keys()`, etc.).
  - `Settings → Appearance`: added **Import settings** alongside **Copy settings** (validates schema/bounds/colors, updates dock & detached window live, preserves local custom uploaded icon bytes on `"custom image"` placeholders).
  - Multi-window & UX fixes: `SettingsWindow` clears pending `edits` on `reject`, raises chunk cap to 128, and syncs live saved-button changes to open detached Settings; fixed modal sheet Tab focus trap (skips hidden/disabled elements, includes `select`/`summary`), preserved scroll position across in-place redraws, added `layout` keyboard edge focus fallback, normalized hex inputs, scoped `cursor: wait` strictly to `body.busy`, centered Transition Shifter mode tabs, reused cached host info in manager error reports, and fixed `installer/setup.nsi` staging cleanup CWD (`SetOutPath "$TEMP"`) + mutex handle cleanup and `installer/package.ps1` dynamic versioning / entry-count verification.
- **Validation:** 93 automated unit/contract/host/window tests passed (`npm test`) and the Chromium interaction suite passed (`npm run test:ui`), covering all new host regressions, ES5+ AST rejections, Settings import/export, focus trap, and detached window recovery. Real Windows/AE 27 installation, packaging/signing for 2.9, and the four-FFX playback comparison remain pending.
- `host.jsx` SHA-256 `09c33f7283a44ed5ff6934a4a1a8294591b010001de57512b5b0082733ec14fa`

## GitHub integration

Imported the full 2.8 source tree from the account B handoff. Its supplied 1.1 baseline matched the public commit byte-for-byte and was still the head of main at integration. The product source reproduces all 95 files in the original signed ZXP. The release workflow verifies the original installer and ZXP hashes before publication. The reference assets used for private comparisons remain in the handoff archive.

## Account B 2.8 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 2.7 source archive SHA-256 `8b40dd507a2332ee3993e19acb4bd340ffce0a06938f2c7207b4184dd5724816`.

The dock packs square tool footprints in either orientation. Auto-fit uses one side length for rows and columns. Fixed sizes wrap and scroll when needed. The former full-width flag promotes ordinary tools to larger squares. Oversized spatial controls keep the Comp/Sel text readable at small fixed sizes. The text direction pad is a square with four square actions. Align reference names remain visible with custom icons, fixed sizing and narrow docks. Existing settings and command IDs carry forward.

Pending host commands release the current dock controls even after search, preferences or layout rebuilt the buttons. Align reuses transforms within the current operation across selected descendants. Root sorting evaluates composition dependencies only if loose compositions need classification. Whole-layer stagger checks the written start time and attempts batch recovery if AE rejects a write.

83 automated tests passed and Chromium exercised 210–1000 px viewports, square hit areas, legacy wide tools, unequal saved dimensions, fixed and automatic sizing, custom reference overrides, pending-command recovery and detached settings. The 97 unpacked installer files matched the signed ZXP. The packaged JSX passed strict ES3 and the archived source rebuilt the payload. Actual AE 27/Windows installation and four-FFX playback remain pending.

- `AE-Tools-2.8-Setup.exe` SHA-256 `76b3af67c38d6d062af5f956c1857dc17bd10023e5a0a7e4977dc790d886c7b8`
- `AE-Tools-2.8.zxp` SHA-256 `e9a2764cfefbca2937bd0eeedcd75ddaba740bde1a90e87928b878232ae17f8d`
- `host.jsx` SHA-256 `0cbb634bc374a1b3d09f1d94c82884aa86a5f156a98f8a20ec4ce912217a1a42`

## Account B 2.7 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 2.6 source archive SHA-256 `cb53dda6627d3523e92fc6b8050bfa6f19f4b5c39d7ad1ee7b2ce1ab29834062`.

The composition footer now reads an independent host command. A project-template listing or tile rendering error cannot mask a successful composition read. It uses comp frame duration, with a same-project / same-viewer fallback for temporary focus changes. Anchor no longer presents any of its nine actions as a selected toggle.

Saved-button recalls adapt 2D root transforms to the destination dimensions by default, including previously saved buttons. Static items remain editable without a controller. A complex root can use a shared frame-fit null to preserve animation and internal relationships. Unrotated adjustment shapes compare path extents across both comps to avoid scaling a comp-responsive shape twice. Effects remain native copies. Different aspect ratios map X and Y independently. Set Save selected layers to Keep original size for pixel-exact insertion or for a 3D scene.

New Text Move and Auto Fader creation defaults use 5% of the active comp width for horizontal travel or height for vertical travel. The host resolves the value on creation, keeping the existing FFX and editable pixel controls. An explicitly stored earlier pixel choice is preserved. Rebuilding from source reproduces the signed payload.

81 automated checks passed. Chromium tests cover anchor action state, default/migrated units, saved buttons and independent metadata when listing templates fails. Simulated AE checks include UHD/portrait adjustment coverage, group placement, complex root parenting, viewer focus and four directions in four frame sizes. All 97 unpacked installer entries match the signed ZXP. ES3 gate passed on packaged host.jsx.

Real Windows AE 27 acceptance remains open: switch compositions and viewer focus, paste a saved full-frame adjustment shape with a production effect at 720p and UHD, test both insert modes and Undo, then check Text In/Out and Auto Fader distance. Inherited four-FFX playback remains open.

- `AE-Tools-2.7-Setup.exe` SHA-256 `70d548dd562618ce2ebc29793313714777d1cfa5ddca2b0d68cfbc83bbd73ec4`
- `AE-Tools-2.7.zxp` SHA-256 `dbfc581d797d995d3a2f8341ca2e88451d118f64486807fd910b77fe4cd24d9d`
- `host.jsx` SHA-256 `2f0b03d0438e55c8b2e3d116388a8dd298efd9dd4272631393bcd6514fe187e2`

## Account B 2.6 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 2.5 source archive SHA-256 `83cfd1b014c09a1011d16f562bf35344638bfe6bc4b75c14b958ce93abca472e`.

The footer follows the active composition. Anchor clears its visual choice after execution. New line icons cover Work Area, Source precomp and Transition Shifter. Source precomp stores its outputs in 02 COMPS/03 PRE COMPS. Anchor and Align preserve snapshots across a multi-layer write. Saved layers and effect sets use project-local template compositions in 07 BIN/AE Tools Buttons. Saved buttons use the existing icon editor. Native effect application uses the clipboard, preflights all destination layers and checks the appended effects. Project sorting excludes template references when calculating production composition depth.

75 automated tests passed, including checks for internal parenting and mattes, multi-target effects, stale buttons, failure recovery, precomp folder placement and anchor rollback. Chromium checks passed, including composition metadata, anchor dispatch and reset, and editing a saved button in detached Settings. The signed payload and all 97 files unpacked from the Windows installer matched. Strict ES3 parsing used the extracted JSX. Installation and native AE 27 playback remain pending.

Host acceptance: use a saved text/shape pair with parenting and a matte in a second composition at a nonzero playhead. Select two configured effects on one layer and apply the saved button to multiple target layers. Verify parameters and Undo with native and third-party effects. Reopen the project, verify button visibility, then switch projects. Check multi-layer Anchor and Align on animated separated dimensions. The previous AE 27 timing matrix and four-FFX playback comparison remain outstanding.

- `AE-Tools-2.6-Setup.exe` SHA-256 `d5d1c43ac9602b9164ee8a0a65997ce02534c1d0211abee0b5ce5de8b32ef4bd`
- `AE-Tools-2.6.zxp` SHA-256 `bfc1f5d2df7e974c76378a0103136952fc0cbd3c26b96bd1abe4b4c00886aed7`
- `host.jsx` SHA-256 `4b0c57b1d86630d71cedcff48abf6d49e2f760595c81bcada8229d17da328f75`

## Account B 2.5 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 2.4 archive SHA-256 `9038c42faaffbf1aff2aa243588c1ea5c097fa4c89d0ef9f9785675a64ff75c2`. The AE 27.0x78 report came from 2.3.0. Keep the Source precomp fix from 2.4.

Parent creates the null with its intended duration, positions it above the selection and checks both timeline edges after positioning and parenting. Selected descendants keep a selected ancestor in grouped mode. Neighbor trim defaults to matching both original edges and offers the previous crop-only behavior in Tool options. No source-time sliding or automatic remap. An unavailable outside neighbor is reported in a mixed selection. Range writes read back the result; on failure the trim batch attempts to restore the prior edges. Work Area covers the visible selection in comp-local frames, stages legal start/duration writes, checks both properties and attempts recovery on mismatch. The time code now handles reversed edges in Parent, Trim to Keys, neighbor trims, Sequence, Work Area and whole-layer stagger. Anchor and Align accept reversed timing independently of their spatial limitations.

71 automated tests passed, including six additional timing regressions that failed against the 2.4 build. Chromium panel checks passed at 210–925 px. Strict ES3 passed for the shipped JSX; the ZXP signature and its entries were checked and all 92 entries matched the unpacked EXE. The source archive was rebuilt and compared to the signed extension. Native Windows and AE 27 testing is pending. The supplied action log has no actual edge values, so it cannot confirm a specific native setter issue.

Real-host acceptance: On a duplicate of the reported shot, compare both visible edges of a trimmed remapped layer with its controller at a nonzero playhead; repeat for a group and reverse stretch. Match a short layer to a longer neighbor, then switch to Overlap only. Set a single-frame work area near the end of a 23.976 or 29.97 composition, repeat the action and Undo. Check a source that cannot be extended. Four-reference FFX playback remains open.

Research: AE scripting references for Layer, LayerCollection.addNull and CompItem.workAreaStart/workAreaDuration at ae-scripting.docsforadobe.dev. Adobe community reports describe start/duration setter interactions: https://community.adobe.com/bug-reports-528/workarea-start-point-1216493 and https://community.adobe.com/questions-529/workareastart-and-workareaduration-behaviour-in-extendscript-71626.

- `AE-Tools-2.5-Setup.exe` SHA-256 `b3fd63da50d61543007fb1d8dc3c3c3954ba86f628165fbd7ce9f6f42826a3c4`
- `AE-Tools-2.5.zxp` SHA-256 `892aeba0708758d13ac257cb199a05441ce74f61c05e4bf4ceee04240587686f`
- `host.jsx` SHA-256 `d6f68ecd6ef94c985840ac76f853ef548acb5f3956b5f3239e518886ad983a93`

## Account B 2.4 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 2.3 archive SHA-256 `48f4001d6e988973278d65b7fe5aea36fe21de03da2037c8ad896d5cc468a088`.

The 2.3 preflight explicitly rejected Time Remap. Version 2.4 wraps the existing AV source without rebuilding the timeline layer or its remap property. The nested item uses the source clock. The outer layer keeps its original trims and start when replacing the source. Native precompose handles generated layers and values outside wrapper limits. Selecting a camera or light nests the entire selection in one composition. Cameras and lights no longer affect unselected outer layers. As with native precompose, expressions referencing a composition or neighboring layers can change context after moving attributes inside. Do not relink missing footage or disable a proxy during wrapping.

The remap regression returned error on the released 2.3 source and passed on 2.4. All 65 automated tests and the Chromium interaction suite passed. Tests used a simulated AE object model. Source metadata, label modes, reverse stretch, retained remap keys/expression, still/audio sizing, native group selection and a simulated replacement failure were checked. The ZXP signature and entry digests passed. All 92 signed entries matched the extracted installer. The installed JSX passed strict ES3. A fresh build from the handoff reproduced the extension payload.

Next real-host check on AE 27.0x78: duplicate a composition containing the reported retimed source. Compare the outer layer's Time Remap keys, interpolation and expression, layer bounds and rendered frames at the keys and between them before and after wrapping. Undo once. Also check a reversed source, a generated layer and a multi-layer selection. Native installation, this project and the four original FFX visual comparisons remain unverified here.

- `AE-Tools-2.4-Setup.exe` SHA-256 `c0e1ca291dfd9c6baf45a207cba3c6339242d429849fba809b82f9fe6bd1248d`
- `AE-Tools-2.4.zxp` SHA-256 `63b18f8f203eb5161a474ae39ed74b0b44eba83babf938deca3cbd806065e6c7`
- `host.jsx` SHA-256 `32bf3bd7d63fa4191d0d5c59af4ea1c4cb80a7d694b6d4e0bdaf956f479a0959`

## Account B 2.3 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 2.2 archive SHA-256 `d1da08207b51d264565ffa7c2fd4ced86bea2edc6c697bc1eb6882ea95afe944`.

Settings → Icons displays all 20 tools and 25 individual controls as a visual canvas. Tile selection, suggestions, artwork search, drop-to-tile and independent ink/fill editing share stable preference IDs. The navigation uses square 16 px glyphs throughout. Default detached geometry is 780 × 650; narrower docks adapt without horizontal scrolling.

61 automated tests and Chromium UI interactions passed, including canvas selection, tile drop, preserved settings and dimensions at 210, 340, 480 and 780 px. All 92 signed entries matched the extracted installer. ES3, ZXP signature and payload digests passed. A clean build from the archive reproduced the signed panel contents. Native AE 27 installation and earlier four-FFX comparisons remain open.

- `AE-Tools-2.3-Setup.exe` SHA-256 `fc060d7f813e445de32f0ba84833d2dad3b3b0c7f182a10cab140ad07e7fa7f8`
- `AE-Tools-2.3.zxp` SHA-256 `2cbc21da7b69706f49e45171448c364661d4d6203241f1f6e0aa872d24371c14`
- `host.jsx` SHA-256 `1ad4fd7c09ce8e2651ba079522baee1ad8ca8bfe0fdbf251857f6c65e0243d0c`

## Account B 2.2 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 2.1 archive SHA-256 `c0c084ac1257d76d33f5bbbe4d0154772e513ad04575daa58e07973a64501c3f`.

Line is the factory style. Legacy Smoked falls back to Line and saved Frosted stays selected. The same settings key, extension IDs, imported art and action IDs carry forward. Each slot accepts a curated line variant, searchable built-in glyph/artwork or local image. Icon and button colors are independent and reset individually. Right-click honors the detached-settings preference. No After Effects scene or expression payload changed.

61 automated tests and the Chromium interaction suite passed, including per-slot colors, the detached shortcut, migration, upload, recolor and restart. All 92 signed entries matched the extracted installer. Strict ES3 and the ZXP signature and digests passed. The archived source was rebuilt and compared to the signed payload. Native AE 27 installation and the earlier four-FFX comparison remain open.

- `AE-Tools-2.2-Setup.exe` SHA-256 `f43a233f1939def0721b4745b847afcad57a920b44af6ab1cad05777703a8b4b`
- `AE-Tools-2.2.zxp` SHA-256 `3b4a4ac39d74e67f838ada537af8a618a382a5f3517bf4581f7e6b7f542271f5`
- `host.jsx` SHA-256 `1ad4fd7c09ce8e2651ba079522baee1ad8ca8bfe0fdbf251857f6c65e0243d0c`

## Account B 2.1 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 2.0 archive SHA-256 `bbc581ea3ffe05a5231244455b10ed9e38694911430ead9d2e8a55a2011f2c64`.

The dock now defaults to Frosted. Smoked and the original Line style are available in Settings → Icons. All twenty tools have dedicated generated artwork. Individual anchor positions, align commands and references, direction buttons and dock toolbar controls can be customized. Right-click opens the current slot. Images are normalized once and persist in the same versioned user preferences. Built-in choices and custom slot indicators are included in Copy settings. Image bytes and filenames stay local. Both artwork masters are in artwork/.

61 automated tests and the Chromium interaction suite passed. Tests covered SVG upload, replacing a single button in an independent window, restart persistence, switching packs, isolated reset and chunked native event reconstruction. All 92 signed entries matched the extracted installer. The strict ES3 gate, package signature and digests passed. Rebuilding the full source archive reproduced the extension payload. Native AE 27 installation, Windows close timing and the four-reference FFX comparison remain open.

- `AE-Tools-2.1-Setup.exe` SHA-256 `636ec8bb0a6c3cd1434682a63ccb2ae031c57d18bc93dfb62dc58c702df59f83`
- `AE-Tools-2.1.zxp` SHA-256 `5d940f764f8b6142c8a595af0539c12f68fca86d5f15ee61d0b2bb65794033ba`
- `host.jsx` SHA-256 `1ad4fd7c09ce8e2651ba079522baee1ad8ca8bfe0fdbf251857f6c65e0243d0c`

## Account B 2.0 handoff

Original account A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 1.9 source SHA-256 `924432965a6b144784a36c3f3581a6e54ab901e3584d2483fcbb28e2cf23dc94`. The supplied 1.9 settings export is the 2.0 factory profile. Its exact reference is in tests/fixtures/factory-profile-2.0.json. The extension IDs and the preferences storage schema remain stable. Existing saved appearance, layout and explicit tool settings take precedence. Fresh installs and scoped resets read the new defaults. Width and height can go down to 12 px so 16 px can be adjusted in both directions.

The release passed 60 automated tests and the Chromium interaction suite. On a clean profile, Copy settings reproduced the reference with the new product version. Browser checks also covered update retention, scoped resets, Auto Fader travel and the three text presets. The ZXP signature and entry digests were verified. All 67 signed entries matched the extracted Windows installer. The final installed host passed the strict ES3 gate. Native Windows installation, the 1.9 Settings-close latency and four-reference visual comparison are still pending.

- `AE-Tools-2.0-Setup.exe` SHA-256 `36c51c8f1242076846fff588002f0c79cb0aa661f97de80fca2ca617c6db37f3`
- `AE-Tools-2.0.zxp` SHA-256 `673b4ba713062f5f6011a721d67a399e66ea961ea557da37b25994d17c95c8b7`
- `host.jsx` SHA-256 `1ad4fd7c09ce8e2651ba079522baee1ad8ca8bfe0fdbf251857f6c65e0243d0c`

## Account B 1.9 handoff

Original Account A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 1.8 source archive SHA-256 `f4d5f4289b92af71831d7e772d9748e715cfe2cfe933fa70f3fc353aff9cc29b`.

The owner observed intermittent delays on closing the native Windows dialog, a flash on the internal close and a delayed Layout launch. Layout, Manage and Transition Shifter now run as in-dock views. Detached Settings uses its existing extension ID with CEP Panel presentation, loads no JSX and can float or dock. Appearance can also open Settings inside the dock. Closed windows stop receiving preference broadcasts after one unacknowledged update. Tab and choice selection uses a filled surface. Animation defaults group timing and movement and hide irrelevant motion settings.

Transition Shifter implements frame-based Shift, Stagger and Align. See README for marker names, active layer edges, fractional FPS and ordering. The suite covers legacy paired exit markers, metadata, current Auto Fader offsets, mixed layer types, descending, random and selection order, collision preflight, single Undo and recovery after a failed write. The tool was implemented independently using the owner's screenshots and the public feature descriptions at https://misterhorse.com/transition-shifter.

Checks: 60 automated tests and the Chromium UI suite passed. The release's strict ES3 parse, package XML signature, entry digests and all 67 installer entries were verified. Rebuilding the archived sources reproduced the unsigned panel payload. Windows installation, native Settings closing latency/flicker, click order on an actual AE selection and playback with third-party presets still need AE 27. The four original FFX reference renders remain pending.

- `AE-Tools-1.9-Setup.exe` SHA-256 `3d92d468c53c45d43a188fd661179a45b7bb85dc90f0fce306b0d4fe900dc4e1`
- `AE-Tools-1.9.zxp` SHA-256 `b53bfe61b5ba1d5b6c8dd7c0eae9fae8f4e2e44e51d4d591b927f5cd1d612ed0`
- `host.jsx` SHA-256 `b9c21a345222c6a8a36843eeadaa62c79656a759d1a962b34949b37289c4f877`

## Account B 1.8 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Direct B parent 1.7 source SHA-256 `924bc55666dcaf7d4245978200948e800699d61bd1861944084ab5edf150f5fc`.

The AE 27.0x78 report points to the settings decoder at line 1010 of the issued 1.7 host. The dock eraser now inventories text animator and effect ownership independently of editable parameter values. Manage reads each phase defensively and offers cleanup when settings are unavailable. Legacy recognition includes numbered copies and controls referenced by an identified animator even when an original-named effect still exists. Unidentified effects and artist markers with annotations are preserved.

The native settings window has a themed entry page. Only the dock requests a native window launch. A ready message and a launch identifier resolve first-click delivery for cold and warm windows. Close avoids synchronous unload messaging and gives pending preference saves time to finish. The manager opens with one host inspection and avoids work on the hidden dock. Icons use inline SVG and keep fixed geometry during hover.

53 automated tests and browser interactions passed. Two eraser regressions also ran against the released 1.7 host: it attempted six obsolete value reads and left two identifiable legacy effects behind in the respective fixtures. 1.8 passed both. The browser check covered single-click Details, the manager, and SVG bounds through hover at 125% scale. The native message exchange was simulated. All 67 signed entries matched the extracted NSIS payload. The XML signature, content digests and strict ES3 grammar of the extracted host were checked.

Next in Windows AE: install over 1.7 with AE closed. On the reported text layer open Manage, close it, then remove both phases. Repeat with a mixed selection and an older project with individual effect controls. Verify one-click Settings/Manage, the native title-bar close button and hover on the user's display. The four-reference rendered comparison in docs/TEXT_MOTION.md remains open.

- `AE-Tools-1.8-Setup.exe` SHA-256 `4ae9d1ec8ba6a9995600e677e3f937506cba41aa4e0b74aabac5a96088f62cc5`
- `AE-Tools-1.8.zxp` SHA-256 `d0b0595216a4ebdbb2936d04ccfbdb7bc6151e5669c29fcfab7d1dd6eb85648f`
- `host.jsx` SHA-256 `c8e69a230fc545b52e75cf5a5fb1b1dcad7cb48b1f095abf537b43c3f97759b0`

## Account B 1.7 handoff

Original A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. The direct parent is the B 1.6 source archive, SHA-256 `dd7d39a33510643bd878dcb30c4e54f334707f15d0b1052957735a9305eb06dc`.

The 1.6 report cited a null reference at line 1160 of the shipped host while reading a Text Move phase. The manager now captures numeric parameter values during inspection and labels unreadable rigs as edited. Missing grouped controls and markers without parameters can be inspected and cleaned up. The modeless manager checks selection IDs between user actions. It follows new selections automatically when the form is clean and holds pending edits if the artist changes layers. Refresh discards the old draft. Copy error report includes a bounded error excerpt and the host environment when available.

50 automated tests and the browser suite passed. Two regression scenarios failed with the released 1.6 host and passed with 1.7. The browser suite exercised actual UI interaction with a simulated host, selection changes, pending edits, recovery after an error and the copy fallback. The signed extension and the installer payload were compared. The shipped host passed the strict ES3 parse. The specific project in the screenshot and the original four-FFX comparison still require real AE verification.

- `AE-Tools-1.7-Setup.exe` SHA-256 `079acad15e5382bd558747f9e54988d133d33b85663adfc1480e394338cdc9c5`
- `AE-Tools-1.7.zxp` SHA-256 `86b82a1b165c7eaee41236b36ed06e325961ce7c6f112d1a20de0e846ee7139e`
- `host.jsx` SHA-256 `a149aafef6840e399513530ab767f12466760d5ee4842243ead4eb1279cb9d0a`

## Account B 1.6 handoff

Original account A commit `4158dc545c714d654a8ff7360e23343f19845ca3`. Continued from the issued B 1.5 archive, SHA-256 `00976868bfa6098bb377eb9c0b7d9cec6531d1488c813ea254de9151b80d133a`. GitHub publication remains with account A.

**Appearance and guide.** Factory controls measure 30 × 30 px with 3 px spacing, radius 6 px, icons 14 px and type 11 px. Both palettes keep neutral surfaces with green accent #67C887. Previous factory values migrate individually. Custom values, including zero and false, survive. The versioned JSON export includes effective appearance, stable tool-layout keys and tool defaults. Sliders support individual factory reset. The detached Guide covers installation, animation workflows and searchable tool descriptions.

**Animation management.** The manager opens on all selected layers with independent filters for family and phase. Text Move now uses one six-control FFX per layer for both animators. Auto Fader keeps its existing schema. The eraser defaults to both phases across all families. The remover plans per layer before opening one Undo group and accounts for shared cues, legacy parameterized menus, renamed or orphaned identifiers, separated Position and pre-existing artist keyframes. Fully unidentifiable edits stay in place. Legacy keyed text controls can be removed explicitly or edited in Effect Controls. Scope-checked fader edits write only changed fields. Reveal timing respects annotated or shared markers.

**Convention for new animation tools.** Group a family's parameters inside one identifiable effect per layer. Give each new family a manager entry and a phase-aware cleanup path. Verify partial removal, full removal and reapplication alongside artist keys and shared markers.

**Validation.** 47 automated tests passed, including generated expressions, real FFX structure and simulated AE object-model operations. Browser checks include native clipboard copy/paste and fallback, individual slider resets, update migration, manager edits, separate settings and 210–925 px docks. The CEP manifest passed the v7 XSD. The signed ZXP was verified and all 66 signed tree entries matched the extracted Windows installer. Strict ES3 ran on the final installed JSX bytes. The installer is a real NSIS executable with no Authenticode signature. The ZXP uses a preview certificate.

**Next real-host acceptance.** Install over 1.5 on Windows with AE closed. On a duplicate of the reported layer, use the eraser, then reapply paired Text Move. Check the legacy menu and expressions are gone, the two animators share the single Text Motion effect, and the effect and cues survive save/reopen and Undo. Test a mixed text/shape/footage selection with Auto Fader and numbered or annotated markers. Compare the four private FFX according to docs/TEXT_MOTION.md. These checks require After Effects.

- `AE-Tools-1.6-Setup.exe` SHA-256 `855b9f76830d004166f50bb463e0bf9a107aa402e177363040b4a4c6d435eb6f`
- `AE-Tools-1.6.zxp` SHA-256 `13692705e42e47db27da809b2a968835a1e581982dd3f90c82057fec1e168933`
- `host.jsx` SHA-256 `c3aca07f124f8c446a5d100a9fd62f7192be8ab7002f1de006f596d7497c9799`

## Account B 1.5 handoff

Base on account A: `4158dc545c714d654a8ff7360e23343f19845ca3`. Continued locally from B 1.4 source SHA-256 `bbd318a26a5da6697bb5dee79de5b89dd03096268afbc4f31ee7c1fb338b2c4b`. The owner reported that 1.4 Anchor was satisfactory and Auto Fader seemed to work. Removing or managing an edited Move In failed. No GitHub writes.

1.5 inventories tool-owned text components independently from rig completeness. Manage can read an incomplete phase, rebuild it or remove it. The main Remove button also clears owned marker orphans when possible. Exact ownership cannot be reconstructed if an artist removed every identifier. The new grouped fader is one checked-in reproducible FFX with eight controls. Its driver uses layer Opacity and Position with base keys and separated dimensions supported. The button preserves custom expressions on those channels and can consolidate eligible static, fade-only 1.4 rigs. The old renderer remains when the existing behavior cannot safely be reproduced.

The Align pad has seven spatial actions and two explicit targets. Native radio controls support keyboard navigation. Neutral RGB channel values are the default for both themes. Each theme has editable surface, hover, border and text colors. The accent is shared. Animation defaults are directly accessible in modeless preferences. Sort project root moves extra root folders intact into BIN; existing folder contents stay together. Parent to Null uses an outlined AE-style null with a marked anchor.

40 automated tests passed. They cover the existing commands, incomplete and renamed text rigs, scoped repair and cleanup, all seven alignments, subtree routing, the structured FFX, selection isolation, migration and expression output. The browser suite passed with live edits across two windows, independent animation defaults, exact neutral RGB values, exclusive radios, compact layout and orientation changes. The CEP manifest passed Adobe's v7 schema. The signed ZXP and the 65 files extracted from the Windows installer matched. Compiled host JSX passed strict ES3. Real Windows installation of 1.5, native rendering and the original four-FFX comparison remain pending. On AE 27, first check first-time grouped FFX registration and save/reopen, then use Manage and Remove on a copy of the reported edited 1.4 text layer.

- `AE-Tools-1.5-Setup.exe` SHA-256 `37e5e5c0ae48b58b72f7bb129eaabf7b255ec15954194c4304aa784e1e527c89`
- `AE-Tools-1.5.zxp` SHA-256 `a0080bc876df4c46340469229b0fb5e448a21a1e8c08f13b31a0b8158a424af7`
- `host.jsx` SHA-256 `fb02e0d32a66ea05c5d069a559dd37b19210e1a0147df1e18b82aa3ea99be41a`

## Account B 1.4 handoff

Original Account A base commit `4158dc545c714d654a8ff7360e23343f19845ca3`. This is a local continuation of the issued B 1.3 source archive, SHA-256 `33257c792e38e67eac513498803bf137d6c059a642c378e26770950b44abb6ae`. Keep the original A/B handoff and its four private comparison presets separately. No GitHub publication was performed.

The 19-tool panel includes a dock that repacks in either orientation, two-cell-by-two-cell Anchor and Center widgets, one-click text cleanup and a four-direction picker. Modeless preferences and the motion editor share a second stable CEP extension in the same bundle. The dock owns preference persistence and acknowledges modeless edits by revision. The project sorter reads the entire nesting graph and moves only direct children of project root. Native Auto Fader controls configure both phase durations, switches, ease, motion, travel and side. Fader and text can share the same In and Out markers. README covers timing and folder rules.

Validation: 32 automated host/contract/expression tests. Browser interactions passed at 210–925 px, including live two-window appearance, persisted controls, text editing, direction routing and 2×2 tool footprints in portrait and landscape. Adobe ExtensionManifest v7 schema validated both extension descriptors. The final JSX and authored expressions passed the ES3 script/reserved-identifier gate. The NSIS installer was built and unpacked; its 57-file staged payload matched the signed ZXP byte-for-byte. The ZXP signature, manifest and file digests were independently verified.

Windows installation of 1.4, the AE 27 modeless window and native effects still need host acceptance. In AE, try a 2D parented selection, a text layer plus an Auto Fader sharing its cues, and a loose comp referenced by a manually filed comp. Move the markers, change the fader duration and side, then save/reopen. Compare the four original FFX at the frames listed in docs/TEXT_MOTION.md. The host, expression and browser tests do not establish rendered FFX parity.

- `AE-Tools-1.4-Setup.exe` SHA-256 `ab2ba1d79e9b60f4bcf3760d612579cad85ad64174be1230db6ad12e0040cfee`
- `AE-Tools-1.4.zxp` SHA-256 `7476e6acd463430892ed1caba6ace0c270553b30c46a9868b0769acfd473356f`
- `host.jsx` SHA-256 `4f25f86dbe4ee043fb2c747558f0931eb57239a79fa41324504d9aadc27a166c`

## Account B 1.3 handoff

The origin remains `4158dc545c714d654a8ff7360e23343f19845ca3`. The 1.2 source ZIP SHA-256 is `655187288d867e8367bf44a84d01b12f6d6293476ababca1f2edae589b492bb0`. The owner confirmed the 1.2 anchor command, parenting, trims and source precomp in AE. For 1.3, check the new null placement and range with nonadjacent selected layers, two-second timing at 24 and 50 fps, horizontal paired motion, and editor removal on a real 1.2 rig in AE 27. The four-preset render comparison remains open.

The responsive workspace fits the dock by default. The new motion editor reads the selection and applies explicit phase-scoped edits or removal. The selection and motion snapshot are checked before a write. Both-phase automatic duration fits short layers. Preserved positive frame overrides continue to use frames. The new null sits above the selected stack and spans its time range. Trim above uses the same intersection rules as trim below. The default source-precomp label comes from the new comp.

26 automated tests passed. Browser interactions and relative glyph sizes were checked at 210, 380 and 700 px with a simulated bridge for the motion editor. The 1.3 Windows EXE was built with NSIS 3.11. Its extracted tree matched the signed ZXP. The signature and payload digests were independently verified. The extracted host passed Acorn 8.15.0 ES3 script with allowReserved=never. Windows installation and 1.3 execution in real After Effects remain unverified.

- `AE-Tools-1.3-Setup.exe` SHA-256 `b370f79f64ec6e99dd42af4710178d18a433510b76e7a186938d571cc8f2d97a`
- `AE-Tools-1.3.zxp` SHA-256 `9ac26dc2d06630e1bbe7ef52fe87a30113be1b65211b1970fb4ff8c199a7ee7d`

## Account B 1.2 handoff

Origin release commit `4158dc545c714d654a8ff7360e23343f19845ca3`. The prior B source checkpoint hash is `2317892846e442ac60a262f02fa52989dc7cd0c580b84494551d2eecd6b36220`. The owner confirmed that 1.1 installed and opened in AE 27.0x78 on Windows. The reported failures affected ordinary shape layers, parenting, unselected keys and composition trimming.

1.2 presents tool icons, a 3×3 anchor pad and a global Settings → Tool options list. It scans the whole layer for key trimming, uses native trim command 2360, handles static 2D anchor placement with keyed or separated Position, and creates a green native null at the selection's visual center. New text rigs add In and/or Out. The exit endpoint follows the last visible frame and existing 1.1 rigs retain their embedded expressions.

20 automated tests passed, including shape objects independent of AVLayer inheritance, translated position keys, grouped parenting, nested shape keys, localized command dispatch and marker retiming. The browser suite passed at 210 and 380 px using Chrome for Testing headless shell 142.0.7444.59. Windows 1.2 installation and real-host behavior still require verification. Inspect the same shape with visible geometry, grouped layers at different positions, unselected opacity/shape keys, a nonzero work area and a trimmed text layer in the reported AE build. The four-FFX render comparison is still open.

B built the Windows EXE with NSIS 3.11 and a preview-signed CEP payload. Linux ZXP signer source `fzlee/adobe-zxpsigncmd-linux` at `131aea81dceaa68f7e2f3187b5a8cbe0266f8763`. The certificate was created for this preview. An independent XMLDSig check verified the signature, manifest digest and every signed file. Every file extracted from the EXE matched the signed tree. Acorn 8.15.0 ES3 script / allowReserved=never passed on the packaged host.jsx. Use the supplied 1.2 artifacts for this version. The archived GitHub publication workflow remains scoped to the historical 1.1 release.

- `AE-Tools-1.2-Setup.exe` SHA-256 `b83df4d7ee0301aff716db13536c35d2f8ad5e3cd1c54a2e8656bc5173be3325`
- `AE-Tools-1.2.zxp` SHA-256 `f5c5fc522867b21bed80e8c5882bc2152ca0de0c3b786bd09f6794f9421968a5`
- Packaged host JSX SHA-256 `1b839fe85aa43e0a62a2c02312c91ff28002140a09916806fdbc84b90b85ed73`

## Current implementation

19 registered tools in 1.4, including Text move in and Text move out. panel/catalog.json owns the metadata, host/core.jsx owns dispatch/preflight/Undo, host/modules contains isolated commands, host/expressions contains the authorable timing driver. tools/build.js emits a complete panel into build/panel, including host.jsx. The browser calls only fixed command IDs with integer parameters. Settings use a versioned local namespace; control previews and saved parameters make no scene edits. In a partial failure, stop and inspect the scope before Undo/retry.

## Evidence and pending work

npm test checks the actual emitted host ES3 with Acorn 8.15.0, script, allowReserved=never and negative controls. Contract tests exercise preflight, late invalid targets, Undo errors, source matching, endpoint timing and reruns. Browser tests cover narrow settings, search, favorites, layout and persisted zero/false. The Windows package workflow verifies the ZXP and matches installed bytes after both fresh install and same-version reinstall. Check the exact commit's Actions jobs for execution status. Browser evidence is separate from AE behavior.

Account B resumed from `4158dc545c714d654a8ff7360e23343f19845ca3` on 2026-11-21. The incoming handoff ZIP SHA-256 is `04ab42f87ec662b9580ee932c33ed931ea1f34dce27d4720fdc4dac672a7821e`. All 16 automated tests passed. The emitted host JSX passed the strict ES3 gate and matches the supplied ZXP byte for byte (`bcdc90dbb1bfe119ce15a8a2c51c06cfb2ed6a39abee5797b240630457f150a7`). Local Chromium could not start under the Linux executor's socket restrictions. The offline four-preset comparison and exact Windows inspection frames are recorded in [TEXT_MOTION.md](docs/TEXT_MOTION.md). Real AE was unavailable. The B checkpoint updates these two documents only and uses the incoming 1.1 build.

## Previous verified foundation release

The [1.0 prerelease](https://github.com/NasaatR/AE-Tools/releases/tag/v1.0) was built from [aa1ae76](https://github.com/NasaatR/AE-Tools/commit/aa1ae76c35b3ec54b2af29c17d091839e7b8ff54). [Windows validation](https://github.com/NasaatR/AE-Tools/actions/runs/44944547909) passed 13 automated checks and browser interactions. [Packaging](https://github.com/NasaatR/AE-Tools/actions/runs/44944547905) signed and verified the ZXP, built the EXE and exercised fresh install and reinstall on a Windows runner. The published ZXP payload matched the tested panel file-by-file. Release assets carry SHA256SUMS.txt. Host JSX SHA-256: `9357ed2909f6af94ca4d3589c214ae1decc1168d487fd69858f3c0bc49c2f2a7`.

The first browser pass exposed missing external SVG masks under local-file loading. Glyphs are now embedded from the editable SVGs during build. Keep the offline browser test with failed-resource assertions. The one-time preview certificate is self-signed and specific to this preview. Provide a retained publisher signing identity through a secure signing environment for future production distribution.

## First Windows / AE acceptance session

Use an unsaved disposable project, then save/reopen your fixture as a new file. Record AE build, language, project expression engine, scaling, and command. Start with a cold installation, docking and resizing at 100/150/200%. Look for clipped settings, stale selection, keyboard focus and restart persistence.

1. At 23.976, 25, 29.97 and 60 fps create a 3 s mixed-style Cyrillic/Latin layer, including emoji and a line break. Apply Marker text reveal. Check hidden at layer start, fully visible exactly at IN END and unchanged Source Text/style. Move end to twice its time, check midpoint and endpoint. Repeat with an exit and compare its final visible frame. Delete/move/cross markers. Missing cues use frame-count defaults; clamped collapsed spans step at the boundary. Duplicate or colliding cues at application must stop before mutation. Test both AE expression engines.
2. On rotated, negatively scaled, static 2D footage/shape/text layers compare anchor outcomes at all nine points. Inspect current image and children; test a keyed/separated transform and a locked late target. A rejected batch leaves every layer intact.
3. Parent group/individually; verify the picture and one Undo. Trim adjacent layers, one-key properties, subframes, bottommost targets and sequences extending beyond the comp. Trim a nonzero work area in an English build; verify retained frame and displayed start in nested consumers.
4. Wrap a trimmed 1080×1920 23.976 clip inside a 1920×1080 25 fps comp. Verify native PAR/duration, source frame zero, final frame, timing, outer effects, alpha/audio and one Undo. Include footage with nonzero start timecode; reject or document any unsupported case.
5. Run folder template twice, mime/interpretation sort with image sequence, and a folder-name collision. Check the Project panel and Undo. Test failed/partial action reporting in a disposable project. Confirm output survives close/reopen.
6. Install the next version over a customized layout. Verify preference identity, prior project rigs and manual recovery. Repeat on the second AE version. Record passes/failures by actual host build before claiming compatibility.

Next engineering slice: compare the new motion against the four reference FFX inside AE, then continue the prioritized roadmap. See docs/TEXT_MOTION.md for the test matrix and independent motion implementation. For offline work on B, see docs/CONTINUE.md. Unprecomp, arbitrary asset conversion, effect/layer-set libraries, folder-template authoring, batch rename and user macros remain on the roadmap.
