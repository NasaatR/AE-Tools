# Take Switcher · CEP 2.0

A standalone, dockable panel for After Effects 2027 on Windows. The extension has its own manifest, settings and installation folder. It works offline without Node integration, a local server or a separate ScriptUI installation. No edits to the AE Tools catalog or CEP bundle.

## Use

Open Window → Extensions → Take Switcher.

- **Single-shot review comps:** Click any take row to solo its picture and audio. Double-click or click the star to promote to layer 1 with label 9.
- **Multi-shot timelines:** Takes overlapping the same time slot are grouped automatically into shots. The take list follows the AE playhead so you switch only between the takes at the current shot, while every other shot on the timeline stays turned on.
- **Interactive mini-timeline:** Multi-shot comps automatically show a proportional lane-packed mini-timeline using each layer's AE label color. Click any clip bar to select that take (jumping to its shot if different; hold Shift+Click to switch without moving the playhead). Click or drag the ruler to scrub the playhead.
- **Keyboard:** Up/Down steps takes in the active shot. Left/Right jumps between shots. A toggles A/B within the active shot (instant toggle on 2-take shots). F focuses global search across all shots. Esc clears search or clears all solos.
- **Settings:** Control audio lock, keeping active non-takes soloed, follow-playhead mode, mini-timeline visibility, jumping to in-point, row density and auto-sync speed. Copy snapshot exports only these preferences. Legacy preferences are read automatically on first use.

## Install and test

Run `npm ci`, `npm run build:takes`, `npm test` and `npm run test:takes` from the checkout. The build links the tested ES3 controller from `scriptui/TakeSwitcher.jsx` at build time. Run `takes/Install-TakeSwitcher.ps1` with PowerShell 7 (`-Sync` mirrors to `_sync/scripts/ae-panels/TakeSwitcher` and cleans up the legacy folder). Restart After Effects to load Window → Extensions → Take Switcher.
