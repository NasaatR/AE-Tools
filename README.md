# AE Tools

A dockable After Effects toolbox for Windows. Place anchors, build controllers, trim layers, wrap footage at source resolution, organize project items and retime a text reveal directly on the timeline.

## Install AE Tools 2.8 Preview

Download [AE-Tools-2.8-Setup.exe](https://github.com/NasaatR/AE-Tools/releases/download/v2.8/AE-Tools-2.8-Setup.exe). Close After Effects, run the installer, restart AE and open **Window → Extensions → AE Tools**. Dock the panel beside your timeline. Windows 11 and AE 25.x–27.x are the intended targets. The package is a signed CEP extension. The preview EXE is unsigned for Windows Authenticode. A Windows/AE in-host acceptance session is still required.

The installer installs for the current user, offline, without admin rights or a development environment. It stages the new signed files before switching the extension folder. For updates, close AE and use the next version's installer. The bundle ID and appearance storage key stay stable. To uninstall, close AE and remove only the marked folder at `%APPDATA%\Adobe\CEP\extensions\com.nasaat.aetools.panel`. An interrupted update may retain the previous copy at `%APPDATA%\Nasaat\AE Tools\install-work\previous`. Restore it while AE is closed if the target is missing. The optional ZXP uses the Adobe installation channel; avoid installing both routes simultaneously.

## Saved layer and effect buttons

Select timeline layers and click **Save selected layers**. The new dock button inserts editable copies into the active composition, with the first visible edge at the playhead. Relative timing, stacking and links to selected parents and track mattes are retained. Include those parents and mattes when saving. Expressions that refer to other layers or named compositions still need their referenced objects.

**Settings → Tool options → Save selected layers → Adapt to composition** is on by default. It maps 2D positions and extents to the new frame, including full-frame adjustment shapes. Different aspect ratios scale X and Y independently. Complex animated or rotated root transforms can use an editable frame-fit null. Choose **Keep original size** for a pixel-exact copy or for a 3D scene.

For an effect button, select one or more configured effects on a single layer and click **Save selected effects**. Select the destination layers and click the new button to append the effects to each. This action uses AE’s Copy and Paste commands and replaces the current clipboard contents. Locked or incompatible destination layers are reported before applying.

Templates are stored in the current project under **07 BIN → AE Tools Buttons**. Save the project to keep them. To remove a button, remove its template composition. Right-click a dock button to change its name, artwork, icon or background color. Appearance overrides are local preferences.

## Dock and alignment

The footer displays the active composition’s dimensions and frame rate. Details contains the AE and operating system information. Anchor points highlight only on hover or press. Each click moves the anchor to the point you selected.

Source precomp places the newly created project item under **02 COMPS → 03 PRE COMPS**, including when processing several selected layers.

Anchor and Align normally occupy a 2 × 2 square. At very small fixed sizes the pads reserve enough cells for their controls. Align offers left, horizontal center, right, top, vertical center, bottom and both-axis center. Use the Comp or Sel radio to choose the composition frame or the union of selected visual bounds. The target persists. A former explicit Selection setting migrates to Sel. The former Auto option starts on Comp. Operations support 2D visual layers and their 2D non-auto-oriented parents at the playhead. Animated Position and separated dimensions retain their keys. Bounds are computed from source geometry before effects.

Settings opens in a separate After Effects panel that can float or dock. Turn off **Open Settings in a separate window** under Appearance to use the main panel for everything. The Layout and Manage animations buttons open immediately inside the dock. Appearance previews update the dock as you edit. Use the four arrows on the dock to set the starting edge for new text entrances and the return edge for exits. The arrows indicate the entry movement. Change an existing rig using its own Side menu in Effect Controls.

## Auto Fader

Select a text, shape, solid, precomp or footage layer and click **Auto Fader**. The eight settings live inside one Effect Controls entry. The bundled FFX defines the custom controls. The command binds layer Opacity and Position, keeping underlying keys and Z. New faders keep movement off and default to 5% travel when enabled. Travel uses Position coordinates, in parent space for a parented layer. Pre-existing custom expressions on those channels are protected. The effect switch bypasses the fader. Removing the control returns its expressions to their underlying values. Reapplying a complete fader keeps its settings.

Click Auto Fader on a standard fade-only 1.4 instance to consolidate its controls. The migration checks driver signatures, static controls, base Transform values and effect order before editing. Animated controls, enabled legacy effect-space movement and edited renderers stay on the existing 1.4 rig. Existing projects retain their embedded 1.4 expressions until an explicit application.

In and Out are separate switches. Fade defaults to two seconds at each end, rounded to the composition frame rate and shortened to fit short layers. Drag **In** for the end of the entry and **Out** for the start of the exit. Existing unambiguous In/Out markers can be shared with text motion. The two seconds controls add a time offset relative to the original marker boundaries. For example, changing an initial two-second In to three seconds ends the fade one second after the In marker. Ease 100% uses the text movement curve, and 0% is linear. Switch on **Motion** and choose **Side** and **Travel (px)** to add directional travel. Set creation defaults in Settings → Animation → Auto Fader. The same tab stores independent defaults for Text In, Text Out and Text In + Out. Opacity only stores the travel preference for the next time movement is enabled.

## Line and word motion

New Text Move and Auto Fader settings use **Composition %**, initially **5%**. Horizontal motion uses composition width and vertical motion uses height. Creation writes the resulting distance, rounded to pixels, into the existing effect controls. Choose **Pixels** to enter a fixed distance. Existing rigs and explicitly saved pixel defaults retain their values.

Select a text layer and click **Text move in** or **Text move out**. Use a five-second layer to try both. Defaults are **Lines**, **5% travel**, **2 seconds (rounded to composition frames)**, and a **10% stagger** relative to one unit’s motion time. New text uses the left-to-right entry preset and the corresponding reversed exit. Options for each button autosave independently. **Words** uses AE’s native word segmentation. Travel of zero gives a fade; stagger of zero moves all units together.

| Preset | Text move in | Text move out |
|---|---|---|
| 01 | From below, first line first | Downward, last line first |
| 02 | From above, last line first | Upward, first line first |

Open **Effect Controls → AE Tools · Text Motion**. In and Out share one effect with separate travel, side and stagger controls. The effect switch previews the original text. Drag **In** to retime the entrance and **Out** to retime the exit. The exit ends on the last visible layer frame. Choose Lines or Words in Manage animations. See [motion design and reference findings](docs/TEXT_MOTION.md).

**Text move in + out** applies both phases with one Undo. The new horizontal variants enter from the left or right and exit back toward that edge. Automatic timing shortens both phases on short layers to leave separate cues. Duration 0 selects two seconds. A positive frame override stays in frames.

## Manage or remove applied animations

1. Select layers in the timeline and open **Manage animations**. The overview counts Text Move, Auto Fader and Character Reveal across the selection.
2. Choose a family to edit. For Text Move, choose In, Out or both, adjust values and click **Apply / replace**. For Auto Fader, **Apply changes** writes only the fields you touched. For Character Reveal, **Apply timing** retimes the selected phases. Drag a shared or annotated reveal cue directly on the timeline.
3. Choose **Remove In**, **Remove Out** or **Remove In + Out**. One remaining phase keeps the shared effect. Removing the last phase clears its identifiable effect controls, native text animators, owned transform expressions and unused tool markers.
4. To clean multiple selected layers at once, click the eraser **Remove animations** in the dock. Its factory action is All animations / In + Out. Set a different family or phase in **Settings → Tool options → Remove animations**. The open manager follows the timeline selection. If you edited a field, it keeps the draft and disables actions when the selection changes. **Refresh selection** discards that draft and reads the current layers. **Copy error report** copies the host message and location from the manager if a read or edit fails.

Artist expressions, transform keyframes, unrelated effects and annotated markers stay on the layer. The eraser also recognizes older AE Tools controls left on a layer after a previous removal. A compatible legacy text phase is consolidated when explicitly replaced. Unedited legacy phases continue using their existing controls until replaced or removed.

Edited text rigs are recognized from tool-owned names, selector signatures and surviving controls. Manage can remove or rebuild an incomplete phase. An unrelated animator can reference a motion slider without being removed. If all identifying names, expressions and ownership information were removed, the remaining components cannot be reliably associated with AE Tools.

## Transition Shifter

Select timeline layers and open **Transition Shifter**. Earlier and Later use the composition frame duration. The initial step is one frame. Hold Shift for five times the current step. Enter an exact step in frames or double-click the number to restore one frame.

| Action | What moves |
|---|---|
| Shift | The chosen layer edge and the In or Out cue move together. Choose a marker target to move only that cue and change the duration. |
| Stagger | The first ordered item stays in place. Each subsequent layer or transition starts one spacing interval after or before the previous item. Layer mode moves the complete layer and its keyframes, and works without markers. Ascending starts at the top of the layer stack. Selection order follows the order returned by AE. |
| Align | Place the chosen transition start, end or marker at the current playhead. Start and end move the complete phase. Marker alignment moves only its cue. The normal Out end is the last visible frame. |

The shifter recognizes In/Out, TR In/TR Out and the older named AE Tools cues. It preserves marker metadata and separate legacy exit-end markers. An adjusted static grouped Auto Fader duration is included in transition alignment. With conflicting timing, use explicit marker alignment. Duplicate or missing target markers and occupied destination frames are reported before applying the selection. Each action uses one Undo group.

## Original character reveal

Create and select a three-second text layer. Click **Reveal text by character**, then drag **In**. Characters appear from the layer's in point and finish at the marker. The default intro lasts 12 composition frames. In tool options choose **Reverse reveal** before applying to add **Out**. The exit finishes fully hidden on the last visible frame. The default end is the last visible layer frame. Source Text, formatting and layer Transform Opacity remain editable. Use Remove animations to clear the applied AE Tools text animations before reapplying.

All three text buttons are built in. A future FFX/AEP is reviewed per asset for styling, original easing and dependencies. Arbitrary presets are not automatically converted in this version.

## Tool reference

| Tool | How it works |
|---|---|
| Move anchor | Press one of nine points to reposition static 2D anchors with scale/rotation compensation. Position keys and separated dimensions are supported. |
| Parent to null | A green native null at the mean of the selected visual centers at the playhead. It sits immediately above the highest selected layer and spans the union of their times. Select one per layer in Settings if desired. A shared existing parent is retained above the null. Replacing different parent chains changes their inherited animation. |
| Trim to keys | Select the layers. Scans animation keys across all or selected properties (including Transform, Effects, Masks and shape contents), keeping the last keyed frame. Supports trimming both edges, In only or Out only in Tool options. |
| Trim to layer above | Matches both ends to the immediate upper neighbor. Tool options → Range → Overlap only restores crop-only behavior. |
| Trim to layer below | Matches both ends to each immediate lower neighbor’s original span. The stack edge is skipped in a mixed selection. AE source limits can prevent an extension. |
| Set work area | Covers the selected timeline spans, clipped to the comp and rounded outward for subframe edges. The panel verifies the start and duration that AE actually kept. |
| Sequence layers | Places layers end-to-end in timeline order, anchored to the first, with optional frame overlap in Tool options. Refuses an overlong sequence or an overlap that meets or exceeds a layer’s span. |
| Source precomp | Wraps selected footage and existing comp sources individually. Ordinary source wrappers retain the timeline layer, its Time Remap keys and expression, stretch, transforms, effects and trims. Proxies and offline links continue to use the same project item. Stills use the parent frame rate and audio-only files use the parent frame size. Text, shapes and sources outside composition limits use native Move All Attributes, so their editable properties move inside. Including a camera or light nests the entire selection together. Select the 3D scene it should affect, since unselected layers remain outside. |
| Trim comp to work area | Activates the target viewer and runs AE’s native work-area trim command across interface languages. |
| Create project folders | Creates 01 RENDER, 02 COMPS with 03 PRE COMPS, and 07 BIN with 04 VIDEO, 05 AUDIO and 06 STILLS. |
| Sort project root | Moves extra root folders such as Solids into 07 BIN with their subtree intact. A loose template subfolder can be adopted at its canonical location. Sorts loose root items by type. Final comps go to RENDER, their direct sources to COMPS, deeper sources to PRE COMPS. Shared comps use their shortest depth. Foldered comps still contribute references. Moving footage and image sequences go to VIDEO, audio-only footage to AUDIO, still images to STILLS and other items to BIN. |
| Text move in / Text move out | Position plus opacity by line or word, four directional variants, per-phase travel and endpoint markers. |
| Reveal text by character | Native opacity animator and range selector, ending on a named layer marker. Optional exit with independent endpoints. |

## Dock icons

Line is the factory style. Frosted offers 20 matte glass tool images. Existing Frosted preferences carry forward. The retired Smoked style falls back to Line. Select a pack in **Settings → Icons**. Right-click a dock button to open its icon editor directly. Anchor points, alignment actions, direction arrows and toolbar buttons have independent slots.

Open Settings → Icons to see every editable button, including hidden tools, individual anchor points, alignment and toolbar controls. Click a tile to select it. Click a suggested symbol or search the visible icon library. Drop an image directly on a tile to replace its artwork. The canvas edits button appearance without running a tool. Set Icon color and Button color independently with a swatch, picker or hex value. Auto restores inheritance for that color. Glass tint retains shading. Uploaded images take the exact selected ink using their alpha channel. Auto restores the original image colors. Choose a built-in image, select a file or drop it onto the preview. PNG, SVG, WebP and JPEG are supported. Images are fitted proportionally, rasterized once and stored with the current user’s preferences. The original file can be moved afterward. The editor shows actual-size previews at 16, 24 and 32 px. **Use pack default** clears just the selected override. Manual choices take precedence over pack changes. Copy settings includes built-in assignments and identifies custom slots without including local files or image bytes.

## Appearance, settings and guide

The factory button is 16 × 16 px with a 4 px grid gap, 6 px corners, 9 px icons and 9 px text. The default accent is green (#00FF4C). With **Fit tools to panel size** enabled, these are reference dimensions for the responsive dock. Turn it off for fixed-size tiles. Each appearance slider has values on both sides of its factory midpoint. Double-click a slider to reset that field. Use its adjacent number for exact entry. **Appearance → Copy settings** copies versioned JSON with your effective appearance, layout and tool defaults. Paste it directly into a message. If clipboard access fails, the same JSON is selected for Ctrl+C. **Import settings** restores a copied JSON profile with validation while keeping local uploaded custom images intact.

Open **Settings → Guide** to search tools and workflows, including Sequence layers, marker timing, removal and setup.

Dark and Light use neutral grayscale surfaces. Under Settings → Appearance → Colors, edit the background, buttons, hover state, borders, text and accent. Hex fields and swatches update the dock live. Hover respects Interface motion and system reduced motion. Dock tools use square cells in both orientations. The Button size control sets their baseline side length. Older width settings supply that baseline and previously wide tools become larger squares. Toggle Fit tools to panel size in Settings for fixed sizing. Source precomp uses the new composition label by default. Its options also support the prior layer label or an explicit AE label slot. Click an icon to run a tool. Hover for its name. Open **Settings → Tool options** to change command defaults. Search by action or category. Star a tool in its options and use the star beside search to see favorites. **Customize layout** provides drag/arrow reordering within categories, visibility and larger square tiles. Settings preview and autosave appearance changes. Diagnostics includes host/build, command parameters and bounded local error details, available as copy or TXT. An error after an edit begins can leave partial work; inspect the timeline before retrying and use the associated Undo entry.

## Development

Node 22+, npm, Chrome. Run `npm ci`, `npm test`, then `npm run test:ui`. Use CHROME_PATH to choose another Chromium executable. Open build/panel/index.html for the browser-only UI. For Windows packaging see installer/package.ps1. It requires Adobe ZXPSignCmd, a signing certificate, AETOOLS_CERT_PASSWORD and NSIS 3. Normal execution of the panel needs none of these. No runtime downloads or telemetry.

- [Current state and real-host acceptance](PROJECT_STATE.md)
- [Prioritized roadmap](docs/ROADMAP.md)
- [Research, limitations and preset intake](docs/RESEARCH.md)
- [Agent guide](AGENTS.md)

Icon geometry from Lucide. Its [license and notices](panel/icons/LICENSE.txt) are shipped in the package.

The two checked-in grouped effect presets are reproducible via `python tools/fader-preset.py`. Their parameter definitions, build-only generator and license travel with the source. Normal builds only need the included presets. See [generator provenance](tools/vendor/ffx-builder/NOTICE.md).
