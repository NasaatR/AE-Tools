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
  assert.equal("preset" in ToolState.exportSnapshot("2.9.2").layout, false);
  assert.equal("presets" in ToolState.exportSnapshot("2.9.2"), false);

  assert.throws(() => ToolState.savePreset("   ", ["anchor"]), /Enter a preset name/);
  assert.throws(() => ToolState.savePreset("Empty", []), /Show at least one tool/);

  const customId = ToolState.savePreset("Title Rig", ["textMoveIn", "textMoveOut", "textReveal"]);
  assert.equal(customId, "custom.title-rig");
  assert.equal(ToolState.data.activePreset, customId);
  assert.equal(ToolState.presetById(customId).name, "Title Rig");

  const snap = plain(ToolState.exportSnapshot("2.9.2"));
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
  const custom = ToolState.exportSnapshot("2.9.2");
  custom.appearance.gap = 0;
  custom.appearance.round = 0;
  custom.appearance.motion = false;
  custom.appearance.autoFit = false;
  custom.appearance.detachedSettings = false;
  custom.appearance.palettes.Dark.bg = "#141414";

  const preview = ToolState.parseSettingsSnapshot(JSON.stringify(custom));
  assert.equal(preview.summary.appearanceChanges, 6);

  ToolState.saveUserDefault("2.9.2", JSON.stringify(custom));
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
