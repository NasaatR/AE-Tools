# Text motion

**1.6** shares one Text Motion effect across both native animators. Each phase has its own travel, direction and stagger. Manage animations also handles Auto Fader and Character Reveal. The curve and reference comparison below still apply. When comparing, set travel and stagger in the grouped effect. Validate all four pairs in After Effects before recording visual acceptance.

**1.5** permits inspection, removal or explicit rebuild of edited text animators. Repair identifies surviving phase information independently from expression integrity. The default Motion switch under Settings → Animation creates either opacity-only motion or the selected travel. The four reference variants and cubic remain unchanged.

**1.4** adds a per-phase Side menu. All four entry and exit directions retain the same per-unit cubic and stagger. The four main-panel direction arrows set defaults for all three Move buttons. For a legacy rig, use Apply / replace to add a native dropdown. Remove text animation also removes an owned Marker Reveal and respects marker annotations and Auto Fader dependencies. Auto Fader uses the exact same authored cubic for whole-layer fades. The visual comparison against all four original FFX in AE remains pending.

**1.3** defaults to two seconds measured from each layer edge, rounded by comp FPS. The Out selector reaches full influence on the last visible frame. A combined In + Out command fits automatic durations on short layers and can be managed from the main panel. New horizontal pairings mirror their travel on exit. In and Out remain independently editable, including vertical rigs from 1.1 and 1.2.

In 1.2, new rigs use **In** at the end of the entry and **Out** at the start of the exit. The exit finishes on the last visible layer frame. Moving the layer out point retimes that endpoint. Existing 1.1 rigs keep their embedded expressions and marker names. The 1.1 comparison below remains the baseline. For a new rig, use the same frame numbers with the short marker names and set the OUT layer length before applying.

## Version 1.1 baseline

## Reference intake

Static inspection of four RIFX/FaFX presets identified one active expression selector per phase, a numbered custom control effect, and expression-driven animator properties including Position, Scale, Rotation, Opacity and Tracking. The saved selector unit is 4 (Lines), Animation Type is 3, Delay is 10. The two IN controls have opposite vertical offsets and opposite unit order. The OUT variants keep their corresponding offset signs and invert unit order. All use the same cubic curve; exit mirrors it in time. The FFX contain the motion data needed here. The accompanying JSXBIN is a compiled ExtendScript component. The ATOM is a separate container with embedded PNG data. Its full catalog/loader behavior has not been established. Neither is required by this implementation.

| Source family | Variant | Y offset during hidden state | First unit to move |
|---|---|---|---|
| IN | 01 / 02 | positive / negative | first / last |
| OUT | 01 / 02 | positive / negative | last / first |

Curve 3 has control points (0.23, 0.69) and (0.16, 1.00). Sample the cubic by **inverting x** at normalized time. If a unit's eased entry progress is E(u), its remaining hidden influence is 1−E(u); exit uses 1−E(1−u). As an independent interior check, at the parametric midpoint the normalized time is 0.27125 and eased progress is 0.75875. The 10% delay separates adjacent unit starts by one tenth of one unit’s duration, not one tenth of the entire layer. For N units a motion window spans 1 + (N−1) × delay unit durations.

## Implementation choices

Build a native opacity/vertical-position animator from scratch. The stored defaults of the references provide the curve, offset signs and ordering. AE Tools uses a shorter configurable pixel offset and a longer editable creation interval. It implements the selected reference look; the original tool's optional alternate curve, rotation, tracking, scale, randomization and other style modes are outside this release. Easing runs per native rendered line or word with constant-time rank lookup. The selector limits progress before curve evaluation; edits to Source Text, formatting and paragraph layout remain independent. Each phase uses one independent native Slider Control. Slider value can be keyed and remains editable after the panel closes. Keep its assigned name while the position expression uses it.

IN samples the live in point and its named end. The supplied OUT expressions used an OUT marker as a start and the layer out point as their ending. The new native rig supplies both an editable OUT start and an OUT end on the final visible frame by default. Missing markers fall back to creation frame counts at the current FPS. A collapsed span is a step. Scripting refuses collisions, an already-owned phase, locked layers, reversed/stretched layers and new overlapping entry/exit intervals. Moving existing markers into overlap deliberately superimposes the two animators. Source text is never rewritten. Reapplying a phase will direct you to its existing slider/markers.

## Host comparison for the receiving agent

Use a disposable six-second comp at 25 fps, display time starting at frame 0. Make a five-second point-text layer with three visibly distinct lines of mixed-style text and an in point at frame 12. Duplicate it into four FFX/AE Tools pairs. Keep matching transforms and turn off motion blur for the first comparison. Apply each FFX to its own selected layer using the licensed toolbox or Apply Animation Preset. Confirm that the preset's numbered effect is present and enabled and its expression selector runs. With a direct FFX application, add a layer marker with the exact comment `IN` or `OUT` at the frame below.

On both sides, use Lines and 10% delay. Set AE Tools to 60 frames and 96 px travel. On the FFX, verify curve type 3, Random Start 0, and effective animator values of X = 0, Y = +96 px for 01 or −96 px for 02, and Opacity = 0% at full selector influence. Leave scale, rotation and tracking neutral. Confirm Style 1 for IN 01 and OUT 02 and Style 2 for IN 02 and OUT 01.

| Phase | Reference timing | AE Tools timing | Shared inspection frames |
|---|---|---|---|
| IN | In at 12, `IN` marker at 72 | In at 12, Move IN END at 72 | 12, 27, 42, 57, 72 |
| OUT | `OUT` marker at 77, exclusive out at 137 | Out at 138, Move OUT START at 77, Move OUT END at 137 | 77, 92, 107, 122, 136 |

For OUT, extend the AE Tools layer through frame 137 before applying the command. That aligns both math endpoints at 137 while keeping the AE Tools endpoint visible to the renderer. At 137, check that the AE Tools text has faded to zero even though its layer is still active. Compare both layers at 136 as the last shared frame. Check the original preset again with both layers sharing the same exclusive out point if assessing export behavior, where the shipped endpoint conventions differ by one frame.

Compare vertical displacement and opacity on the same frame with identical backgrounds. For the analytic check, a 60-frame phase with three rendered units gives each unit 50 frames and adds five frames per rank. The first moving unit reaches its parametric midpoint at frame 25.5625 on IN and 113.4375 on OUT. At that moment the expected hidden influence is about 24.125%. The nearest rendered frames are 26 and 113. At 96 px, selector differences below 0.34 percentage points correspond to about 0.33 px of travel under linear position scaling.

Repeat with one line, word mode, paragraph soft wraps, RTL, zero travel, a shifted in point, 23.976/25/29.97/60 fps and multiple selected layers. Use the same phase length in frames within each pair and the same one-frame OUT alignment. Move one marker, change travel after application, Undo, save/reopen and toggle the relevant effect/animator. Record host version, expression engine, frame, unit, measured displacement/opacity and any expression error with paired reference frames before changing the curve.

## Offline comparison of the supplied FFX

A scalar evaluation of each embedded reference selector against the AE Tools selector covered 5,808 samples per preset at 23.976, 25, 29.97 and 60 fps, using 1, 3 and 8 simulated units, 10% delay and matched phase windows. The largest sampled absolute difference was 0.336335 percentage points of selector influence for each variant. The FFX solver uses five Newton steps and a `1e-3` tolerance on the x coordinate. AE Tools uses a safeguarded solver with twelve steps and a `1e-6` tolerance. The four variants use the same curve geometry and rank timing. Real AE layout, effect availability and rendered pixels remain unverified.

[Adobe expression-selector example](https://helpx.adobe.com/after-effects/desktop/animating-text/text-animation-examples/examples-resources-text-animation.html) · [Text property match names](https://ae-scripting.docsforadobe.dev/matchnames/layer/textlayer/)
