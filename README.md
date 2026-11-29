# AE Tools

A dockable After Effects CEP toolbox for Windows 11 (`AEFT` 25.x–27.x). Move anchors, align layers, parent to centered nulls, trim spans, freeze last frames, reverse keyframes, wrap footage at source resolution, organize project bins, and animate text or fades with live markers.

---

## Key Features

### Timeline & Layer Operations
| Tool | What it does | Options |
|---|---|---|
| **Move anchor** | 3×3 visual anchor grid for static 2D layers with scale/rotation/PAR compensation (preserves keyed or separated Position). | 9-point inline pad |
| **Align layers** | Align visual bounds to **Comp** or **Sel** (selection union), including 2D parented chains. | Comp / Sel inline radio |
| **Parent to null** | Green native null centered on selection bounds, spanning the union of visible layer times. | One for selection / One per layer |
| **Trim to keys** | Trim layer edges to first/last keyed frames across Transform, Effects, Masks, and Shapes. | All / Selected props · Both / In / Out edges |
| **Trim to layer above / below** | Match timeline edges to the immediate neighbor layer. | Match both edges / Overlap only |
| **Set work area** | Fit comp work area to selected layer spans with readback verification. | — |
| **Sequence layers** | Place layers end-to-end in stack order with optional frame overlap. | Overlap (`0–3600 fr`, slider `0–120 fr`) |
| **Freeze last frame** | Sample the last visible comp frame via Time Remapping (avoiding the empty terminal key) and hold with `HOLD` keyframe. | Hold through Comp end / Work area end / Keep out |
| **Reverse keyframes** | Reverse keyframe timing, values, swapped temporal ease, roving, labels, and inverted spatial tangents. | Selected properties (or ≥2 selected keys) / All keyed properties |

### Compositions & Project Organization
| Tool | What it does | Options |
|---|---|---|
| **Source precomp** | Wrap footage/comps at source resolution and FPS while keeping outer Time Remap, effects, and trims; generated layers/3D scenes use native precompose into **02 COMPS → 03 PRE COMPS**. | Precomp label (`Composition default`, `Keep layer label`, `Slot 1–16`) |
| **Trim comp to work area** | Activate target viewer and run native AE work-area trim across interface locales. | — |
| **Create project folders** | Idempotently create `01 RENDER`, `02 COMPS` (`03 PRE COMPS`), and `07 BIN` (`04 VIDEO`, `05 AUDIO`, `06 STILLS`). | — |
| **Sort project root** | File loose comps by dependency depth, move root folders into `07 BIN`, and classify video, audio, and stills. | — |

### Motion, Text & Saved Buttons
- **Text move in / out / in + out:** Line or word motion presets with four directions, shared `AE Tools · Text Motion` effect controls, `Composition %` (`5%` default) or `Pixels` travel, and editable `In`/`Out` markers.
- **Auto Fader:** Procedural opacity + optional directional movement (`AE Tools · Auto Fader` FFX) preserving base keyframes, Z, and unrelated expressions; migrates eligible 1.4 fade rigs cleanly.
- **Reveal text by character:** Native text opacity animator driven by `In` / optional `Out` markers without touching Source Text styling.
- **Manage animations:** Selection-aware editor for **Text Move**, **Auto Fader**, and **Character Reveal** with per-phase repair and cleanup (`Remove animations` dock eraser).
- **Transition Shifter:** Frame-accurate **Shift**, **Stagger** (layers or transitions; Ascending, Descending, Random, Selection order), and playhead **Align** (`Shift-click` for `5×` step).
- **Save selected layers / effects:** Project-local template compositions in `07 BIN → AE Tools Buttons` with automatic 2D frame adaptation (`Adapt to composition` / `Keep original size`).

---

## Settings Snapshot, Controls & Shortcuts

### UI, Presets & Quick Workflows
- **Strict Neutral Monochrome (`R=G=B`):** Dark (`#191919` / `#212121`) and Light (`#f1f1f1` / `#fcfcfc`) palettes, CEP 12 / Chromium 99 safe (no `oklch()`), themed floating Listbox dropdowns, and an HSV Popover Color Picker supporting **HEX**, **RGB**, and **HSL** format switching, partial typing tolerance, `R=G=B` / `Tinted` indicators, and per-token reset.
- **Control Semantics & Slider Resets:** Segmented `radiogroup` controls for 2–5 mutually exclusive choices, themed `listbox` dropdowns for >5 options (**Precomp label**, **Align target**, **Workflow preset**), `switch` controls for instant toggles, and sliders with exact numeric inputs (`Extended` badge beyond rail bounds, double-click track or Reset button to restore factory or promoted defaults).
- **Quick Tool Options (`Alt + Click`):** `Alt + Click` any parameterized dock tile (or press `Alt + Enter` in Search) to open inline **Quick Options** and run immediately without switching tabs.
- **Workflow Presets & Command Mode (`>`):** Switch between built-in task views (**All tools**, **Text & Motion**, **Timeline & Cut**, **Layers & Comp**) or save custom presets in **Customize layout** and via **`Alt + Click` on the Star button**. Prefix Search with `>` for Command Mode (presets, panel views, and tools), or use multi-word search (`freeze frame`, `trim key`).

### Portable Settings & Default Promotion
- **Copy settings / Export JSON:** Exports a clean, versioned JSON snapshot (`appearance`, `layout`, `tools`, custom `presets`, built-in icon choices, and button colors — zero secrets, local paths, or uploaded image bytes).
- **Import settings:** Paste JSON or load a `.json` file with live validation summary. Check **Also save as my default reset profile** (or click **Save as default**) to promote your configuration to your local reset baseline (`Reset to my default` vs `Factory defaults`).
- **Right-click any dock tile** (or toolbar/pad button) to customize its Lucide icon, Frosted artwork, uploaded SVG/PNG/WebP/JPEG silhouette, colors, or jump directly to **Tool options**.

### Keyboard & Modifier Shortcuts
| Shortcut | Where | Action |
|---|---|---|
| `/` | Dock | Focus tool search (supports multi-word & `>` Command Mode) |
| `Enter` / `Alt + Enter` | Dock search | Run first matching tool (`Enter`) or open Quick Options (`Alt + Enter`) |
| `Alt + Click` | Dock tile / Star | Open Quick Options + Run (tile) or Workflow Presets menu (Star) |
| `Arrow` keys / `Home` / `End` | Dock grid / Search / Anchor pad | Navigate spatially across tiles, 3×3 anchor pad, or Settings tabs |
| `Escape` | Search / Input / Sheet / Popover | Revert invalid input, close popover/sheet returning focus, or clear search |
| `ArrowLeft` / `ArrowRight` | Segmented radio group | Move selection across options |
| `Shift + Click` | Transition Shifter arrows | Apply `5×` frame step |

---

## Install & Development

### End-User Install (Windows)
1. Download the release installer from [GitHub Releases](https://github.com/NasaatR/AE-Tools/releases) (latest published preview: `v2.8`).
2. Close After Effects, run `AE-Tools-<version>-Setup.exe`, then restart AE and open **Window → Extensions → AE Tools**.
3. Installs per-user offline at `%APPDATA%\Adobe\CEP\extensions\com.nasaat.aetools.panel` (remove that folder while AE is closed to uninstall).

### Local Build & Verification
Requirements: **Node 22+**, **npm**, **Google Chrome / Chromium** (`CHROME_PATH` optional).

```bash
npm ci
npm test      # Builds panel/, emits host.jsx, validates strict Acorn ES3 AST, runs 99 host/state/window tests
npm run test:ui  # Runs Playwright headless Chromium suite (210–925 px) & updates build/*.png
```

Open `build/panel/index.html` in any Chromium browser for offline UI inspection. Windows packaging (`installer/package.ps1`) requires Adobe `ZXPSignCmd`, a signing certificate (`AETOOLS_CERT_PASSWORD`), and NSIS 3.

### Verified Checks (2.9.2)
- **Strict ES3 Host Gate:** `tools/build.js` validates `host.jsx` and all expression drivers with Acorn `8.15.0` (`ecmaVersion: 3`, `allowReserved: "never"`, non-ES3 global/method AST checks).
- **Automated Tests:** 99 unit/contract/state/window tests (`npm test`) covering `freezeLastFrame`, `reverseKeys`, `trimKeys`, `sequence` overlap, `anchor` PAR/separated-dimensions, `parent`, `sourceComp`, `saved-buttons`, `text-move`, `auto-fader`, `transition-shifter`, workflow presets + falsy default promotion (`tests/state.test.js`), and multi-window `SettingsWindow` sync.
- **Browser UI Suite:** Playwright Chromium verification (`npm run test:ui`) across `210–925 px` covering control semantics (`switch`, `radiogroup`, `listbox`), `Alt+Click` Quick Options + inline `Run`, `>` Command Mode, Workflow Presets, multi-format `HEX`/`RGB`/`HSL` color pickers + `Tab`/`Escape` handling, extreme numeric inputs (`99999`, `256 px` font, `512 px` gap), slider `dblclick` race guard + `0`/`false` default promotion, Copy/Import/Export JSON, and narrow reflow across all 6 Settings tabs.
- **Remaining Host Gate:** Real Windows 11 / After Effects 25–27 installation, ZXP/EXE packaging, and in-host visual FFX reference checks remain tracked in [PROJECT_STATE.md](PROJECT_STATE.md).

---

## Documentation & Provenance
- [Project state & acceptance matrix](PROJECT_STATE.md) · [Roadmap](docs/ROADMAP.md) · [Research & boundaries](docs/RESEARCH.md) · [Extending AE Tools](AGENTS.md)
- Icon geometry from [Lucide](panel/icons/LICENSE.txt). Grouped FFX presets reproducible via `python tools/fader-preset.py` ([generator provenance](tools/vendor/ffx-builder/NOTICE.md)).
