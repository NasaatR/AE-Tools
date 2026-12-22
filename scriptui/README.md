# Mosaic Take Switcher

Legacy ScriptUI edition. For automatic composition sync and the adaptive CEP extension, see [Mosaic Take Switcher CEP](../takes/README.md).

Standalone AE 2027 ScriptUI panel. Independent of the AE Tools CEP build and catalog.

Run Install-TakeSwitcher.ps1 in PowerShell 7. Use -Sync from this checkout to mirror the panel and installer to the studio sync folder. Auto updates the current installation or tries Program Files and falls back to the AE 27.0 user folder. No elevation, AE launch or duplicate menu entries. Restart AE and choose Window → Mosaic_TakeSwitcher.jsx. For a floating palette, run the JSX through File → Scripts → Run Script File.

Click a moving footage layer or use Up / Down with list focus. Prev and Next wrap. Double-click or use ★ Top to promote the take to layer 1 with label 9. Undo reverses promotion. Refresh and panel activation only read the timeline. Switching restores video and, by default, all available take audio. Disabled audio on VO or music remains disabled. Solo Off clears all solos, so overlapping audio will mix.

The list excludes stills, precomps, nulls, guides, track mattes, adjustment layers and audio-only tracks. Active non-takes follow Solo by default. Turn off the extra layers option for isolated video review. Use Jump for shots with different in-points. Copy Snapshot opens a selectable preferences-only JSON field. Reset Settings restores the three defaults.

The studio Wave importer preserves order and solos the first video per edit slot. Seedance --compare creates full-screen review stacks in 01 RENDER. --grid retains the tiled review. Standard sequential Seedance assembly keeps chronological shots and finishing layers.

## Verification

Run npm test from the repo for ES3, simulated controls, persistence, stale rows and undo failure handling. The separate headless fixture expects a disposable copy with 01 RENDER comps containing at least two unadorned video takes each, with Seedance, HappyWan and Muse 2 names represented. Put an optional five-second test-vo.wav next to the copy for VO assertions.

In a temporary copy of test-headless.jsx, replace PANEL_PATH with the absolute installed panel path using forward slashes. Run ae_headless.py with --project pointing to the disposable AEP and --jsx pointing to that temporary test script. Omit save flags. The worker tests real layer switches, active audio, timeline position, promotion, Undo, locked layers, extras and opening review tabs. ScriptUI rendering requires interactive AE.
