# AE Tools

Dockable After Effects CEP 12 panel for Windows 11 (`AEFT` 25.x–27.x). Move anchors, align bounds, parent to centered nulls, trim spans, freeze last frames, reverse keyframes, wrap footage at source FPS/size, sort bins, and drive text or fade animations with editable markers.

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
- **Text move in / out / in + out:** Line or word motion presets in four directions with shared `AE Tools · Text Motion` controls, `Composition %` (`5%` default) or `Pixels` travel, and editable `In`/`Out` markers.
- **Auto Fader:** Procedural opacity + optional directional movement (`AE Tools · Auto Fader` FFX) preserving base keys, Z, and unrelated expressions; migrates eligible 1.4 fade rigs.
- **Reveal text by character:** Native text opacity animator driven by `In` / optional `Out` markers without modifying Source Text styling.
- **Manage animations:** Selection-aware editor for **Text Move**, **Auto Fader**, and **Character Reveal** with per-phase repair and cleanup (`Remove animations` eraser).
- **Transition Shifter:** Frame-accurate **Shift**, **Stagger** (layers or transitions; Ascending, Descending, Random, Selection order), and playhead **Align** (`Shift+Click` for `5×` step).
- **Save selected layers / effects:** Project-local template comps in `07 BIN → AE Tools Buttons` with automatic 2D adaptation (`Adapt to composition` / `Keep original size`).

---

## Controls, Presets & Accessibility

- **Neutral Monochrome & Contrast (`R=G=B`):** Dark (`#191919` / `#212121`) and Light (`#f1f1f1` / `#fcfcfc`) themes, CEP 12 / Chromium 99 safe (no `oklch()`), auto-contrasted `--accent-ui` in Light mode (`>= 4.5:1`), Windows High Contrast (`forced-colors`) support, themed `listbox` dropdowns, and an HSV Color Picker supporting **HEX**, **RGB**, and **HSL** with `R=G=B` / `Tinted` indicators.
- **WCAG 2.2 AA & Keyboard Ergonomics:** Full `radiogroup`, `switch`, `listbox`, and 2D color `slider` semantics; layout-independent `/` Search shortcut (`KeyboardEvent.code`); spatial dock & 3×3 anchor arrow navigation; in-place focus retention across settings redraws/tabs; sticky scroll clearance; wheel-safe numeric inputs; and `PageUp` / `PageDown` / `Home` / `End` slider keys.
- **Quick Tool Options (`Alt + Click` / `Alt + Enter`):** Open inline options for any parameterized dock tile without leaving the dock and execute immediately via **Run**.
- **Workflow Presets & Command Mode (`>`):** Switch curated task views (**All tools**, **Text & Motion**, **Timeline & Cut**, **Layers & Comp**) or save custom presets (up to 16) in **Customize layout** and via **`Alt + Click` on the Star button**. Type `>` in Search for Command Mode or search with multi-word tokens (`freeze frame`, `trim key`).
- **Per-Slot Icon Customization:** **Right-click any dock button** (or toolbar/pad slot) to pick a Lucide glyph, Frosted artwork, uploaded SVG/PNG/WebP/JPEG silhouette, custom ink/fill colors, or jump to **Tool options…**.

---

## Settings Snapshot Copy/Paste & Default Promotion

1. **Copy:** In **Settings → Appearance**, click **Copy settings** (or **Export JSON**) to copy a versioned, allowlisted JSON snapshot (`appearance`, `layout`, `tools`, custom `presets`, built-in icon choices, and button colors — zero secrets, local paths, or uploaded image bytes).
2. **Paste & Preview:** Click **Import settings**, paste JSON (or click **Load file…**), and inspect the live validation summary (theme, tile size, appearance change count, and tool preset count).
3. **Apply or Promote to Default:**
   - Click **Apply settings** to update your live workspace immediately.
   - Check **Also save as my default reset profile** before applying (or click **Save as default** anytime) to promote that configuration as your personal reset baseline (**Reset to my default** / **Reset layout** / **Reset tool defaults** vs **Factory defaults**).
4. **Slider Resets:** Double-click any slider track or click its **Reset** button (`rotate-ccw`) to restore its baseline (`0`/`false` preserved cleanly; Reset remains clickable to clear invalid drafts, and `Escape` reverts uncommitted input drafts LIFO without closing Settings).

---

## Shortcuts

| Shortcut | Context | Action |
|---|---|---|
| `/` | Dock (EN or RU layout) | Focus tool search (`>` prefix enters Command Mode) |
| `Enter` / `Alt + Enter` | Dock search | Run top matching tool (`Enter`) or open Quick Options (`Alt + Enter`) |
| `Alt + Click` | Dock tile / Star button | Open Quick Options + Run (tile) or Workflow Presets menu (Star) |
| `Arrow` keys / `Home` / `End` | Dock grid / Anchor pad / Tabs / Radios | Navigate spatially across tiles, 3×3 anchor grid, Settings tabs, or options |
| `PageUp` / `PageDown` / `Home` / `End` | Sliders / 2D color area | Step by `10` or jump to bounds (`Shift + Arrow` also steps `10`) |
| `Escape` | Draft input / Popover / Sheet / Search | Revert invalid/uncommitted draft → close top popover → close sheet → clear search |
| `Shift + Click` | Transition Shifter arrows | Apply `5×` frame step |

---

## Install & Development

### End-User Install (Windows)
1. Download the release installer from [GitHub Releases](https://github.com/NasaatR/AE-Tools/releases) (latest published preview: `v2.8`).
2. Close After Effects, run `AE-Tools-<version>-Setup.exe`, then restart AE and open **Window → Extensions → AE Tools**.
3. Installs per-user offline at `%APPDATA%\Adobe\CEP\extensions\com.nasaat.aetools.panel` (delete that folder while AE is closed to uninstall).

### Local Build & Verification
Requirements: **Node 22+**, **npm**, **Google Chrome / Chromium** (`CHROME_PATH` optional).

```bash
npm ci
npm test         # Builds panel/, emits host.jsx, checks Acorn ES3 AST, runs 102 host/state/window tests
npm run test:ui  # Runs Playwright headless Chromium suite (210–925 px) & updates build/*.png
```

Open `build/panel/index.html` in Chromium for offline UI inspection. Windows installer packaging (`installer/package.ps1`) requires Adobe `ZXPSignCmd`, a signing certificate (`AETOOLS_CERT_PASSWORD`), and NSIS 3.

### Verified Checks (2.9.4)
- **Strict ES3 Host Gate:** `tools/build.js` validates `host.jsx` and all expression drivers with Acorn `8.15.0` (`ecmaVersion: 3`, `allowReserved: "never"`, non-ES3 global/method/static-call AST checks).
- **Automated Tests:** 102 unit/contract/host/state/window tests (`npm test`) covering Wave 4 AE host safety (empty comp/selection/locked-layer preflights, 1-keyframe Anchor guard, `trimBelow`/`trimAbove` overlap-sliver guard, `freezeLastFrame` and `reverseKeys` Time Remap minimum-key invariants, Bezier spatial tangent curve preservation, non-spatial `KeyframeEase` speed inversion, `fitSavedLayers` expression-driven Scale/Rotation routing, generated expression ES3 checks), plus `trimKeys`, `sequence` overlap, `anchor`, `parent`, `sourceComp`, `saved-buttons`, `text-move`, `auto-fader`, `transition-shifter`, workflow presets + falsy/out-of-range/prototype-pollution snapshot guards (`tests/state.test.js`), and multi-window `SettingsWindow` sync.
- **Browser UI & WCAG 2.2 AA Suite:** Playwright Chromium verification (`npm run test:ui`) across `210–925 px` covering Light-mode `--accent-ui` / `--success` contrast (`>= 4.5:1`), `switch`/`radiogroup`/`listbox`/2D slider semantics, in-place focus retention across theme/animation redraws and `#prefNav` tab activation, `Alt+Click` Quick Options (`anchor` opens Icon Editor matching tooltip), `>` Command Mode, Workflow Presets, multi-format `HEX`/`RGB`/`HSL` color pickers + `pointerup` flush + blur retention + LIFO `Escape`, `badInput` + invalid-draft Reset recovery + `-0` normalization + slider `PageUp`/`Home`/`End`, Cyrillic `Slash` shortcut, empty-search grid cleanup, and responsive reflow across all 6 Settings tabs, `Manage animations`, and `footer` at `210 px`.
- **Remaining Host Gate:** Real Windows 11 / After Effects 25–27 installation, ZXP/EXE packaging (`ZXPSignCmd` + NSIS 3 + owner cert), and in-host visual FFX reference checks remain tracked in [PROJECT_STATE.md](PROJECT_STATE.md).

---

## Documentation & Provenance
- [Project state & acceptance matrix](PROJECT_STATE.md) · [Roadmap](docs/ROADMAP.md) · [Research & boundaries](docs/RESEARCH.md) · [Extending AE Tools](AGENTS.md)
- Icon geometry from [Lucide](panel/icons/LICENSE.txt). Grouped FFX presets reproducible via `python tools/fader-preset.py` ([generator provenance](tools/vendor/ffx-builder/NOTICE.md)).
