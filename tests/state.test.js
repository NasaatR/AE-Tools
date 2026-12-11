const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const catalogScript = fs.readFileSync("build/panel/catalog.js", "utf8");
const iconScript = fs.readFileSync("build/panel/ui/icon-library.js", "utf8");
const stateScript = fs.readFileSync("build/panel/ui/state.js", "utf8");

function makeToolState(initialStorage = {}) {
  const store = new Map(Object.entries(initialStorage));
  const context = {
    window: {},
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    },
  };
  context.window = context;
  vm.runInNewContext(catalogScript + "\n" + iconScript + "\n" + stateScript, context);
  return { ToolState: context.window.ToolState, store };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test("workflow presets list built-ins, validate custom saves/deletes, and omit factory defaults from export", () => {
  const { ToolState } = makeToolState();
  const initialNames = plain(ToolState.listPresets()).map((p) => p.id);
  assert.deepEqual(initialNames, ["all", "text-motion", "timeline-cut", "layers-comp"]);
  assert.equal("preset" in ToolState.exportSnapshot("2.9.6").layout, false);
  assert.equal("presets" in ToolState.exportSnapshot("2.9.6"), false);

  assert.throws(() => ToolState.savePreset("   ", ["anchor"]), /Enter a preset name/);
  assert.throws(() => ToolState.savePreset("Empty", []), /Show at least one tool/);

  const customId = ToolState.savePreset("Title Rig", ["textMoveIn", "textMoveOut", "textReveal"]);
  assert.equal(customId, "custom.title-rig");
  assert.equal(ToolState.data.activePreset, customId);
  assert.equal(ToolState.presetById(customId).name, "Title Rig");

  const snap = plain(ToolState.exportSnapshot("2.9.6"));
  assert.equal(snap.layout.preset, customId);
  assert.deepEqual(snap.presets[customId], { name: "Title Rig", ids: ["textMoveIn", "textMoveOut", "textReveal"] });

  const { ToolState: importedState } = makeToolState();
  const parsed = importedState.parseSettingsSnapshot(JSON.stringify(snap));
  assert.equal(parsed.summary.presetCount, 1);
  importedState.importSettings(JSON.stringify(snap));
  assert.equal(importedState.data.activePreset, customId);
  assert.deepEqual(plain(importedState.presetById(customId).ids), ["textMoveIn", "textMoveOut", "textReveal"]);

  assert.equal(importedState.deletePreset(customId), true);
  assert.equal(importedState.data.activePreset, "all");
  assert.equal(importedState.deletePreset("text-motion"), false);
});

test("savePreset enforces unique suffixes and 16-preset limit", () => {
  const { ToolState } = makeToolState();
  for (let i = 1; i <= 16; i++) {
    ToolState.savePreset("Set " + i, ["anchor"]);
  }
  assert.throws(() => ToolState.savePreset("Set 17", ["anchor"]), /Preset limit reached/);
});

test("promoted user defaults preserve falsy 0/false and parseSettingsSnapshot counts palette token changes", () => {
  const { ToolState } = makeToolState();
  const custom = ToolState.exportSnapshot("2.9.6");
  custom.appearance.gap = 0;
  custom.appearance.round = 0;
  custom.appearance.motion = false;
  custom.appearance.autoFit = false;
  custom.appearance.detachedSettings = false;
  custom.appearance.palettes.Dark.bg = "#141414";

  const preview = ToolState.parseSettingsSnapshot(JSON.stringify(custom));
  assert.equal(preview.summary.appearanceChanges, 6);

  ToolState.saveUserDefault("2.9.6", JSON.stringify(custom));
  assert.equal(ToolState.defaultAppearanceValue("gap"), 0);
  assert.equal(ToolState.defaultAppearanceValue("round"), 0);
  assert.equal(ToolState.defaultAppearanceValue("motion"), false);
  assert.equal(ToolState.defaultAppearanceValue("autoFit"), false);
  assert.equal(ToolState.defaultAppearanceValue("detachedSettings"), false);

  ToolState.data.appearance.gap = 12;
  assert.equal(ToolState.resetAppearance("default"), "saved");
  assert.equal(ToolState.data.appearance.gap, 0);
  assert.equal(ToolState.data.appearance.motion, false);
  assert.equal(ToolState.data.appearance.palettes.Dark.bg, "#141414");

  assert.equal(ToolState.resetAppearance("factory"), "factory");
  assert.equal(ToolState.data.appearance.gap, 4);
  assert.equal(ToolState.data.appearance.motion, true);
});

test("stress: settings snapshot rejects out-of-range/prototype-pollution inputs and promotes appearance-only snapshots cleanly", () => {
  const { ToolState } = makeToolState();
  const dirtyPayload = {
    format: "AE Tools settings",
    schema: 1,
    productVersion: "2.9.4",
    appearance: {
      theme: "Neon",
      accent: "#xyz",
      tile: 99999,
      height: -5,
      gap: 0,
      round: 0,
      font: 1.5,
      icon: "NaN",
      motion: false,
      autoFit: false,
      detachedSettings: false,
    },
    layout: {
      order: ["sequence", "__proto__", "anchor"],
      hidden: ["nonexistent"],
    },
    tools: {
      sequence: { overlap: 999999 },
      textMoveIn: { frames: 0, travelPercent: 0 },
      textMoveBoth: { motion: 0 },
      trimKeys: { scope: 0, edges: 0 },
    },
    presets: {
      "__proto__": { name: "Evil", ids: ["anchor"] },
      "custom.valid-0": { name: "Zeroed", ids: ["anchor", "sequence"] },
    },
    icons: {
      "__proto__": "glyph:star",
      parent: "glyph:group",
    },
    buttonColors: {
      "__proto__": { fill: "#111111" },
      parent: { fill: "#222222", ink: "invalid" },
    },
  };
  ToolState.importSettings(JSON.stringify(dirtyPayload));
  assert.equal(ToolState.data.appearance.theme, "Dark");
  assert.equal(ToolState.data.appearance.accent, "#00ff4c");
  assert.equal(ToolState.data.appearance.tile, 2000);
  assert.equal(ToolState.data.appearance.height, 12);
  assert.equal(ToolState.data.appearance.gap, 0);
  assert.equal(ToolState.data.appearance.round, 0);
  assert.equal(ToolState.data.appearance.font, 9);
  assert.equal(ToolState.data.appearance.motion, false);
  assert.equal(ToolState.data.appearance.autoFit, false);
  assert.equal(ToolState.data.appearance.detachedSettings, false);
  assert.equal(ToolState.data.params.sequence, undefined);
  assert.equal(ToolState.data.params.textMoveIn.frames, 0);
  assert.equal(ToolState.data.params.textMoveIn.travelPercent, 0);
  assert.equal(ToolState.data.params.textMoveBoth.motion, 0);
  assert.equal(Object.hasOwn(ToolState.data.presets, "__proto__"), false);
  assert.equal(Object.hasOwn(ToolState.data.presets, "custom.valid-0"), true);
  assert.equal(ToolState.data.buttonColors.parent.fill, "#222222");
  assert.equal(ToolState.data.buttonColors.parent.ink, undefined);

  // Promoting an appearance-only snapshot freezes current layout/tools instead of tracking future edits
  ToolState.data.hidden = ["sequence"];
  const appOnly = ToolState.exportSnapshot("2.9.6", { appearanceOnly: true });
  appOnly.appearance.gap = 12;
  ToolState.saveUserDefault("2.9.6", JSON.stringify(appOnly));
  ToolState.data.hidden = ["anchor", "align"];
  assert.equal(ToolState.resetLayout("default"), "saved");
  assert.deepEqual(plain(ToolState.data.hidden), ["sequence"]);
  assert.equal(ToolState.resetAppearance("default"), "saved");
  assert.equal(ToolState.data.appearance.gap, 12);
});

test("merge import preserves existing custom presets, favorites, uploaded icons, and unmentioned tool overrides while reporting diff counts", () => {
  const { ToolState } = makeToolState();
  ToolState.data.hidden = ["folders"];
  ToolState.data.favorites = ["anchor"];
  ToolState.data.params.trimKeys = { scope: 1, edges: 2 };
  ToolState.data.iconOverrides = { parent: "data:image/webp;base64,AAAA" };
  ToolState.data.buttonColors = { parent: { ink: "#ffffff" } };
  ToolState.savePreset("Local Set", ["anchor", "align"]);

  const incoming = {
    format: "AE Tools settings",
    schema: 1,
    productVersion: "2.9.6",
    appearance: { theme: "Light", gap: 0 },
    layout: { order: ["sequence", "anchor"], hidden: ["workArea"], favorites: ["sequence"] },
    tools: { sequence: { overlap: 15 } },
    presets: { "custom.remote": { name: "Remote Cut", ids: ["sequence", "freezeLastFrame"] } },
    icons: { sequence: "glyph:list-ordered" },
    buttonColors: { parent: { fill: "#121212" }, sequence: { ink: "#64cfff" } },
  };

  const mergeDiff = ToolState.parseSettingsSnapshot(JSON.stringify(incoming), { mode: "merge" });
  assert.equal(mergeDiff.mode, "merge");
  assert.equal(mergeDiff.summary.appearanceChanges, 2);
  assert.equal(mergeDiff.summary.toolChanges, 1);
  assert.equal(mergeDiff.summary.presetChanges, 1);
  assert.equal(mergeDiff.summary.layoutChanges, 1);
  assert.equal(mergeDiff.summary.iconChanges, 1);
  assert.equal(mergeDiff.summary.colorChanges, 2);

  ToolState.importSettings(JSON.stringify(incoming), { mode: "merge" });
  assert.equal(ToolState.data.appearance.theme, "Light");
  assert.equal(ToolState.data.appearance.gap, 0);
  assert.deepEqual(plain(ToolState.data.hidden), ["folders"]);
  assert.deepEqual(plain(ToolState.data.favorites), ["anchor", "sequence"]);
  assert.equal(ToolState.data.params.trimKeys.scope, 1);
  assert.equal(ToolState.data.params.trimKeys.edges, 2);
  assert.equal(ToolState.data.params.sequence.overlap, 15);
  assert.equal(ToolState.data.iconOverrides.parent, "data:image/webp;base64,AAAA");
  assert.equal(ToolState.data.iconOverrides.sequence, "glyph:list-ordered");
  assert.equal(ToolState.data.buttonColors.parent.ink, "#ffffff");
  assert.equal(ToolState.data.buttonColors.parent.fill, "#121212");
  assert.equal(ToolState.data.buttonColors.sequence.ink, "#64cfff");
  assert.equal(Object.hasOwn(ToolState.data.presets, "custom.local-set"), true);
  assert.equal(Object.hasOwn(ToolState.data.presets, "custom.remote"), true);
});

test("panel CSS stays compatible with CEP 12 (Chromium 99) and avoids :has() selectors", () => {
  for (const file of ["panel/ui/panel.css", "build/panel/ui/panel.css"]) {
    const css = fs.readFileSync(file, "utf8");
    assert.equal(css.includes(":has("), false, file + " must not contain :has() (unsupported in CEP 12 / Chromium 99)");
  }
});
