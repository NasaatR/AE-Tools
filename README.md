# AE Tools

## 3.0 · Expression review and saved stacks

Search the dock for **Expression Find & Replace**. Choose the active composition or the entire project. Plain text treats punctuation and dollars literally. Regex mode accepts a JavaScript pattern without delimiters, with replacement groups such as `$1`. Preview is read-only. Check before/after text, deselect unwanted properties and apply once. An empty result clears the expression. Locked matches are visible and excluded. Disabled expressions retain their state. The panel uses a cancellable local worker. Only validated, explicit changes reach the ES3 host. The host checks the same project, engine, scopes, expression texts and states again, then groups writes in one Undo. On failure check the report and inspect the scene before retrying. AE evaluates expressions during assignment. Review dependencies and use trusted replacements only.

Open **Settings → Icons** for the Global Saved Library. A type chip describes each front layer. Its adjacent bar represents the relative trim and standard AE label number. Four rows fit each card, with up to eight layers in the tooltip and search. Adjustment layers show Adj. Ctrl+F or / focuses search, F stars and F2 renames. Search accepts Russian type aliases and the opposite keyboard layout. Tag and folder hues follow their names consistently. Pack export includes all saved buttons, even filtered entries. Pack import validates and merges them through the existing native dialogs. Local button artwork, color overrides and storage paths stay local.

Choose English or Русский under Settings → Appearance. Inspect the live size sample and use Settings → Icons for neutral or accent ink. Existing shortcuts and custom colors remain available. Dock command IDs and the native AE labels are unchanged.


[![Validate panel](https://github.com/NasaatR/AE-Tools/actions/workflows/check.yml/badge.svg)](https://github.com/NasaatR/AE-Tools/actions/workflows/check.yml)
![Version](https://img.shields.io/badge/version-3.0.0-191919)
![After Effects](https://img.shields.io/badge/After%20Effects-25.x%E2%80%9327.x%20%7C%20CEP%2012-191919)
![License: MIT](https://img.shields.io/badge/license-MIT-191919)

**[Русская версия](README.ru.md)** · [Project state](PROJECT_STATE.md) · [Roadmap](docs/ROADMAP.md) · [Releases](https://github.com/NasaatR/AE-Tools/releases)

Dockable After Effects CEP 12 panel (`com.nasaat.aetools.panel`) for Windows 11 (`AEFT` 25.x–27.x). Move anchors, align bounds, parent to centered nulls, trim spans, freeze last frames, reverse keyframes, wrap footage at source FPS/size, sort bins, and drive text or fade animations with editable markers.

---

## Previews

- **Dock & Dialog Previews:** Running `npm run test:ui` renders live Chromium UI verification snapshots (`panel-dark`, `panel-horizontal`, `panel-vertical`, `panel-settings`, `icon-canvas`, `icon-editor`, `text-move-options`, `transition-shifter`, `animation-manager`, `saved-library`, `expressions`, `ru-settings`) in `build/*.png` and uploads them as the `panel-previews` GitHub Actions artifact.
- **Icon Packs:** Ships with **169 monochrome Line SVGs** (Lucide + custom AE symbols across 13 searchable RU/EN categories) and optional **Frosted** dock artwork across 47 customizable slots (24 tools, 9 anchor points, 6 align actions, 4 direction arrows, 4 toolbar buttons) plus unlimited global saved buttons.

<details>
<summary>Frosted 20-tool icon master sheet (<code>artwork/AE-Tools-Glass.png</code>)</summary>

<img src="artwork/AE-Tools-Glass.png" alt="AE Tools Frosted 20-tool icon master" width="420" />

</details>

---

## Features

### Timeline & Layer Operations
| Tool | Action | Options |
|---|---|---|
| **Move anchor** | 3×3 visual anchor grid for static 2D layers with scale, rotation, and PAR compensation (keeps keyed/separated Position). | 9-point inline pad |
| **Align layers** | Align visual bounds to **Comp** or **Sel** (selection union), including 2D parented chains. | Comp / Sel inline radio |
| **Parent to null** | Centered green native null spanning the union of visible layer times. | One for selection / One per layer |
| **Trim to keys** | Trim layer edges to first/last keyframe across Transform, Effects, Masks, and Shapes. | All / Selected props · Both / In / Out |
| **Trim to layer above / below** | Match timeline edges to the immediate neighbor layer. | Match both edges / Overlap only |
| **Set work area** | Fit comp work area to selected layer spans with AE readback verification. | — |
| **Sequence layers** | Place layers back-to-back in stack order with optional frame overlap. | Overlap (`0–3600 fr`, rail `0–120 fr`) |
| **Freeze last frame** | Sample the last visible comp frame via Time Remapping (skipping empty terminal keys) and hold with `HOLD`. | Comp end / Work area end / Keep out |
| **Reverse keyframes** | Reverse timing, values, swapped temporal ease, roving, labels, and inverted spatial tangents. | Selected props (or ≥2 keys) / All keyed |

### Compositions & Project Organization
| Tool | Action | Options |
|---|---|---|
| **Source precomp** | Wrap footage/comps at source size and FPS while retaining outer Time Remap, effects, and trims; generated/3D scenes use native precompose into `02 COMPS → 03 PRE COMPS`. | Label (`Composition default`, `Keep layer label`, `Slot 1–16`) |
| **Trim comp to work area** | Activate target viewer and run native AE work-area trim across interface locales. | — |
| **Create project folders** | Idempotently create `01 RENDER`, `02 COMPS` (`03 PRE COMPS`), and `07 BIN` (`04 VIDEO`, `05 AUDIO`, `06 STILLS`). | — |
| **Sort project root** | File loose comps by dependency depth, move root folders into `07 BIN`, and classify video, audio, and stills. | — |

### Motion, Text & Saved Buttons
- **Smart Move in / out / in + out (unified Text + Layer Motion):** Single set of smart buttons + direction arrows working on text layers (`AE Tools · Text Motion`, per line or word) AND visual non-text layers (`AE Tools · Layer Motion`, `Pseudo/NasaatAF-1600`) — including mixed selections in one atomic Undo step. **Out defaults to the inverted (pass-through) side** (`In` from Left → `Out` to Right; `In` from Bottom → `Out` to Top), with matching `movementCurve` cubic easing, `Composition %` (`5%` default) or `Pixels` travel, optional opacity-only mode, and editable `In`/`Out` markers on every layer.
- **Reveal text by character:** Native text opacity animator driven by `In` / optional `Out` markers without modifying Source Text styling.
- **Manage animations:** Selection-aware editor for **Text Move**, **Layer Motion** (including legacy `Auto Fader` 1.5/1.4 compatibility), and **Character Reveal** with independent `In`/`Out` sides & travel, per-phase repair, and cleanup (`Remove animations` eraser).
- **Transition Shifter:** Frame-accurate **Shift**, **Stagger** (layers or transitions; Ascending, Descending, Random, Selection order), and playhead **Align** (`Shift+Click` for `5×` step).
- **Global Saved Layers / Effects:** Persisted by default under `Folder.userData/Nasaat/AE Tools/saved-buttons/` (`library.json` + UUID payloads) so saved layer groups, rigs, precomps, and effect stacks recall across any AE project at the playhead (zero clipboard hijack, automatic 2D adaptation `Adapt to composition` / `Keep original size`, silent one-time migration from legacy v1 project template comps, right-click rename/tags/export/delete, and JSON import).

### Share a library between computers

Open **Settings → Icons → Global Saved Library**. Each PC stores its own folder path. **Choose folder** and **Reset to default** switch the active folder and leave the previous library intact.

1. On the first PC, click **Export All Saved Buttons Pack**. Save the JSON outside the library. It includes all saved buttons, even those hidden by a filter.
2. Create a dedicated, locally available Yandex Disk or Dropbox subfolder. Pick it with **Choose folder**, then use **Import Pack** once to bring over existing buttons.
3. Wait for every file to sync. On the second PC, choose that folder’s local copy. The desktop sync client transfers `library.json` and the button files. The visible dock refreshes automatically. Let one PC finish syncing before editing on another.

Names and tags travel with buttons. Favorites, layout and artwork stay in local settings. Packs have a 64 MiB limit and store references to footage. Make media paths, fonts and plugins available on each PC. Use trusted files because presets can contain AE expressions.

**Browse the cards.** Badges and tooltips show layer types, inserted layer count, FX count, keyframes and 3D. Search names, tags and types with `Ctrl+F` or `/`. Combine a tag with the star filter. Navigate with arrows or `Home`/`End`. Press `Enter` or `Space` to inspect, `F2` to rename, `F` to star, `Shift+F` to filter favorites and `Esc` to clear filters. Shortcuts use physical keys on RU and EN layouts.

---

## Controls, Presets & Accessibility

- **Neutral Monochrome & Contrast (`R=G=B`):** Dark (`#191919` / `#212121`) and Light (`#f1f1f1` / `#fcfcfc`) themes, CEP 12 / Chromium 99 safe (no `oklch()`), auto-contrasted `--accent-ui` in Light mode (`>= 4.5:1`), Windows High Contrast (`forced-colors`) support, themed `listbox` dropdowns, and an HSV Color Picker supporting **HEX**, **RGB**, and **HSL** with `R=G=B` / `Tinted` indicators.
- **WCAG 2.2 AA & Keyboard Ergonomics:** Full `radiogroup`, `switch`, `listbox`, and 2D color `slider` semantics; layout-independent `/`, `Ctrl+K`, `Alt+Shift+R`, and `?` shortcuts (`KeyboardEvent.code`); spatial dock & 3×3 anchor arrow navigation; in-place focus retention across settings redraws/tabs; sticky scroll clearance; wheel-safe numeric inputs; and `PageUp` / `PageDown` / `Home` / `End` slider keys.
- **Quick Tool Options (`Alt + Click` / `Alt + Enter`):** Open inline options for any parameterized dock tile (including from Search or Command Mode) without leaving the dock and execute immediately via **Run**.
- **Command Mode (`Ctrl + K` / `>`), Repeat Last & Recent Ranking:** Press `Ctrl+K` (or type `>`) to launch Command Mode with **Repeat · Last command** (`Alt+Shift+R`) pinned first, recently run tools ranked ahead of unused tools, live active-parameter badges, and `210 px` narrow-dock reflow.
- **Workflow Presets & Multi-Word Search:** Switch curated task views (**All tools**, **Text & Motion**, **Timeline & Cut**, **Layers & Comp**) or save custom presets (up to 16) in **Customize layout** and via **`Alt + Click` on the Star button**; search supports multi-word tokens (`freeze frame`, `trim key`).
- **Per-Slot Icon Customization & Rich Diagnostics:** **Right-click any dock button** (or toolbar/pad slot) to pick a Lucide glyph, Frosted artwork, uploaded SVG/PNG/WebP/JPEG silhouette, custom ink/fill colors, or jump to **Tool options…**. **Details / Diagnostics** exports a sanitized report with host, active comp, workspace state, non-default overrides, and recent command logs.

---

## Settings Snapshot Copy/Paste & Default Promotion

1. **Copy / Export:** In **Settings → Appearance**, click **Copy settings** (or **Export JSON**) to export a versioned, allowlisted JSON snapshot (`format: "AE Tools settings"`, `schema: 1`, `productVersion`, `appearance`, `layout`, `tools`, `buttonNames`, plus optional custom `presets`, built-in `icons`, and `buttonColors`), or click **Paste snapshot** to apply directly from clipboard. Local secrets, paths, and custom uploaded `data:` icon bytes (`"custom image"` placeholder) stay private and local.
2. **Paste, Choose Mode & Preview Diff:** Click **Import settings**, paste JSON (or click **Load file…**), and inspect the live per-category diff (`appearance`, `tools`, `presets`, `layout`, `icons`, `colors`):
   - **Replace all:** Replaces appearance, layout order/hidden/wide/favorites, tool defaults, custom presets, built-in icon overrides, and colors (retaining existing local uploaded `data:` icons on `"custom image"` placeholders).
   - **Merge into current:** Unions `favorites`, preserves existing `hidden`/`wide`/`order` and local uploaded `data:` icons, merges custom `presets` (up to 16), and updates only mentioned tool overrides and colors.
3. **Apply or Promote to Default:**
   - Click **Apply settings** to update your live workspace immediately.
   - Check **Also save as my default reset profile** before applying (or click **Save as default** anytime) to promote that snapshot as your personal reset baseline (**Reset to my default** / **Reset layout** / **Reset tool defaults** vs **Factory defaults** / **Clear saved default**).
4. **Slider Resets & LIFO Cancel:** Double-click any slider track or click its **Reset** button (`rotate-ccw`) to restore its baseline (`0`/`false` preserved cleanly; Reset remains clickable to clear invalid drafts, and `Escape` reverts uncommitted input drafts LIFO without closing Settings).

---

## Shortcuts

| Shortcut | Context | Action |
|---|---|---|
| `/` or `Ctrl + K` | Dock (EN or RU layout) | Focus tool search (`/`) or open Command Mode `>` (`Ctrl+K`) |
| `Alt + Shift + R` | Dock (EN or RU layout) | Repeat the last executed command with its exact parameters |
| `?` | Dock (EN or RU layout) | Open **Tool guide & shortcuts** |
| `Enter` / `Alt + Enter` | Search or Command Mode | Run top/focused command (`Enter`) or open Quick Options (`Alt+Enter`) |
| `Alt + Click` | Dock tile / Star button | Open Quick Options + Run (tile), Icon Editor (Anchor), or Workflow Presets (Star) |
| `Arrow` keys / `Home` / `End` | Dock grid / Anchor pad / Tabs / Radios | Navigate spatially across tiles, 3×3 anchor grid, Settings tabs, or options |
| `PageUp` / `PageDown` / `Home` / `End` | Sliders / 2D color area | Step by `10` or jump to bounds (`Shift + Arrow` also steps `10`) |
| `Escape` | Draft input / Popover / Sheet / Search | Revert invalid/uncommitted draft → close top popover → close sheet → clear search |
| `Shift + Click` | Transition Shifter arrows | Apply `5×` frame step |

---

## Install & Development

### End-User Install (Windows)
- **Signed installer (recommended for general use):** Download `AE-Tools-<version>-Setup.exe` from [GitHub Releases](https://github.com/NasaatR/AE-Tools/releases) (latest published pre-release: `v2.8`), close After Effects, run Setup, and open **Window → Extensions → AE Tools**. Installs per-user offline at `%APPDATA%\Adobe\CEP\extensions\com.nasaat.aetools.panel`.
- **Portable CEP ZIP (`3.0.0`):** Run `npm run pack` (or `npm run pack -- --mirror` to sync into `D:\YandexDisk\GitHub\AE-Tools`) and extract `com.nasaat.aetools.panel/` directly into `%APPDATA%\Adobe\CEP\extensions\` (unsigned CEP bundles require CEP `PlayerDebugMode = 1` in registry or local ZXP signing).

### Local Build & Verification
Requirements: **Node 22+**, **npm**, **Google Chrome / Chromium** (`CHROME_PATH` optional).

```bash
npm ci
npm test         # Builds build/panel/, emits host.jsx, checks Acorn ES3 AST, runs 167 host/state/pack/window tests
npm run test:ui  # Runs Playwright headless Chromium suite (210–925 px), enforces 0 console/page errors & updates build/*.png
npm run pack     # Builds & round-trip verifies build/AE-Tools-3.0.0-CEP.zip (+ .sha256)
```

Open `build/panel/index.html` in Chromium for offline UI inspection. Signed Windows installer packaging (`installer/package.ps1`) requires Adobe `ZXPSignCmd`, a signing certificate (`AETOOLS_CERT_PASSWORD`), and NSIS 3.

### Verified Checks (2.9.8)
- **Strict ES3 Host Gate:** `tools/build.js` validates all 15 `host/**/*.jsx` sources, expression drivers, and assembled `host.jsx` with Acorn `8.15.0` (`ecmaVersion: 3`, `allowReserved: "never"`, non-ES3 global/method/static-call AST checks).
- **Automated Tests:** 167 unit/contract/host/state/pack/window tests (`npm test`) covering shared folders, transactional pack imports, badge metadata and global Saved Buttons (`saved-library`, atomic writes/recovery, legacy migration receipts, Cyrillic/space export filenames, non-interpolated Marker/TextDocument guards, zero clipboard commands), 169-SVG categorized RU/EN icon search, `saved.*` persistence & `buttonNames` snapshots, smart unified **Move in / out / in + out**, `tools/pack.js` deterministic CEP ZIP round-trip + hash/ES3 checks, and multi-window `SettingsWindow` sync.
- **Browser UI & WCAG 2.2 AA Suite:** Playwright Chromium verification (`npm run test:ui`) across `210–925 px` with zero console/page/request errors, covering `Ctrl+K` Command Mode (`Repeat · Last`, recent ranking, `210 px` reflow), `Alt+Shift+R`, `Alt+Enter` Quick Options in Command Mode, `?` Shortcuts Guide under Cyrillic layout, enriched Diagnostic report (`Comp`, `State`, `Last command`), `Merge` vs `Replace` Import diff UI, plus Light-mode contrast (`>= 4.5:1`), `switch`/`radiogroup`/`listbox`/2D slider semantics, multi-format `HEX`/`RGB`/`HSL` color pickers, LIFO `Escape`, `badInput` recovery, and responsive reflow across all 6 Settings tabs, `Manage animations`, and `footer`.
- **Remaining Host Gate:** Real Windows 11 / After Effects 25–27 installation, signed ZXP/EXE packaging (`ZXPSignCmd` + NSIS 3 + owner cert), and in-host visual FFX reference checks remain tracked in [PROJECT_STATE.md](PROJECT_STATE.md).

---

## Documentation & Provenance
- [Project state & acceptance matrix](PROJECT_STATE.md) · [Roadmap](docs/ROADMAP.md) · [Research & boundaries](docs/RESEARCH.md) · [Extending AE Tools](AGENTS.md)
- Icon geometry from [Lucide](panel/icons/LICENSE.txt). Grouped FFX presets reproducible via `python tools/fader-preset.py` ([generator provenance](tools/vendor/ffx-builder/NOTICE.md)).
