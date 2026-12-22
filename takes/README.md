# Mosaic Take Switcher · CEP 1.0

A standalone, dockable panel for After Effects 2027 on Windows. The extension has its own manifest, settings and installation folder. It works offline without Node integration, a local server or a separate ScriptUI installation. No edits to the AE Tools catalog or CEP bundle.

## Use

Open Window → Extensions → Mosaic Take Switcher. Click anywhere on a take row to solo its picture and audio. The star or a double-click moves the take to layer 1 and sets label 9. Undo reverses promotion. Solo Off clears every solo, so all enabled audio can play together.

- Up and Down step through the filtered list with wraparound. F focuses search. Enter chooses the first match. Esc clears the search or clears solo.
- After switching takes, A or A/B returns to the previous one. History and search clear on composition changes.
- Settings control audio, keeping active non-takes soloed, jumping to the in-point, row density and auto-sync speed. Copy snapshot exports only these five preferences. Old ScriptUI preferences are read on first use. Saving or resetting here affects the extension only.
- Auto-sync reads the active comp every 750 ms by default. It checks revision before scanning, reconciles every fourth tick, and skips hidden panels. Only one host call runs at a time. Changing the active comp never mutates layers. Actions carry a composition binding and persistent layer ID. Stale actions are discarded.

## Install and test

Run npm ci, npm run build:takes, npm test and npm run test:takes from the checkout. The build reuses the tested layer functions from scriptui/Mosaic_TakeSwitcher.jsx at build time. It ships only the compiled ES3 controller, CEP UI, icons, licenses and manifest. Run takes/Install-MosaicTakes.ps1 with PowerShell 7. Use -Sync from the repo to mirror an installable copy. On another PC run Install-MosaicTakes.ps1 inside the synced MosaicTakeSwitcher folder. Restart After Effects to discover the new panel.

This local unsigned CEP build requires existing unsigned extension support. The installer does not change Adobe settings. It archives the known legacy per-user ScriptUI build in %LOCALAPPDATA%\Nasaat\MosaicTakeSwitcher\Backups unless -KeepScriptUI is passed. Custom legacy files remain untouched.

For a real host regression, replace HOST_PATH in a temporary test-host.jsx copy with the absolute installed host.jsx path (forward slashes). Run ae_headless.py --jsx with this fixture and --project pointing to a disposable AEP copy containing at least two footage-only review comps under 01 RENDER with two or more takes each. Do not pass save flags. The UI test uses a mock CEP transport in Chromium. Interactive Adobe docking is a separate manual check.
