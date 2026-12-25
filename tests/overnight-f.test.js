"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");

const root = path.resolve(__dirname, "..");

test("Install-TakeSwitcher.ps1 removes destructive recursive delete on legacy sync folder", () => {
  const ps1 = fs.readFileSync(path.join(root, "takes/Install-TakeSwitcher.ps1"), "utf8");
  assert.doesNotMatch(ps1, /Remove-Item\b[^\r\n]*\$legacySync[^\r\n]*-Recurse/i);
  assert.match(ps1, /\$legacyFull\s+-ne\s+\$syncFull/);
  assert.match(ps1, /isVerifiedLegacy/);
});

test("TakeSwitcher apply preserves untouched slot coverage on partial-duration solo and extras keeps takes", () => {
  const src = fs.readFileSync(path.join(root, "scriptui/TakeSwitcher.jsx"), "utf8");
  acorn.parse(src, { ecmaVersion: 3, allowReserved: "never" });
  class FileSource {}
  class FootageItem {
    constructor(name) { this.name = name; this.mainSource = new FileSource(); this.width = 1920; this.height = 1080; }
  }
  class AVLayer {
    constructor(id, name, inPt, outPt, opts = {}) {
      Object.assign(this, {
        id, name, inPoint: inPt, outPoint: outPt, enabled: true, solo: false,
        hasVideo: true, hasAudio: false, audioEnabled: false, label: 2, locked: false,
        source: new FootageItem(name),
      }, opts);
    }
    get index() { return this.comp.stack.indexOf(this) + 1; }
  }
  class CompItem {
    constructor(layers) {
      this.stack = layers;
      layers.forEach((l) => { l.comp = this; });
      this.frameDuration = 1 / 24;
      this.duration = 10;
      this.time = 6;
      this.name = "Overlap";
      this.id = 7;
    }
    get numLayers() { return this.stack.length; }
    layer(i) { return this.stack[i - 1]; }
  }
  const l1 = new AVLayer(1, "Shot1_Short", 0, 2, { solo: true });
  const l2 = new AVLayer(2, "Shot1_Full", 0, 5, { solo: false });
  const l3 = new AVLayer(3, "Shot2_A", 5, 10, { solo: false });
  const l4 = new AVLayer(4, "Shot2_B", 5, 10, { solo: false });
  const vo = new AVLayer(5, "VO", 0, 10, { hasVideo: false, hasAudio: true, audioEnabled: true, solo: true });
  const comp = new CompItem([l1, l2, l3, l4, vo]);
  const app = { beginUndoGroup() {}, endUndoGroup() {} };
  const api = vm.runInNewContext(src, { app, AVLayer, CompItem, FootageItem, FileSource });

  // Selecting L4 in Shot2 must keep both L1 (0-2) AND L2 (0-5) soloed so 2-5 never goes black.
  api.apply(comp, 4, "solo", { keepExtras: true, jump: false, audio: false });
  assert.equal(l1.solo, true);
  assert.equal(l2.solo, true);
  assert.equal(l3.solo, false);
  assert.equal(l4.solo, true);
  assert.equal(vo.solo, true);

  // Manual solo toggle on L1/L2 preserved when toggling keepExtras via "extras" action.
  l1.solo = true;
  l2.solo = true;
  l3.solo = false;
  l4.solo = false;
  api.apply(comp, null, "extras", { keepExtras: false, jump: false, audio: false });
  assert.deepEqual([l1.solo, l2.solo, l3.solo, l4.solo, vo.solo], [true, true, false, false, false]);
});

test("TakeSwitcher CEP UI defines extras-only op 9 and slotSeekTime skips blocked slots", () => {
  const bridge = fs.readFileSync(path.join(root, "takes/bridge.jsx"), "utf8");
  const ui = fs.readFileSync(path.join(root, "takes/ui.js"), "utf8");
  assert.match(bridge, /\/\^\[1-49\]\$\//);
  assert.match(bridge, /op === 9 \? "extras"/);
  assert.match(ui, /send\(9, 0, flags\(\) & ~2\)/);
  assert.match(ui, /function slotSeekTime\(slot\)/);
});

test("reverseKeys blocks colliding unselected key and propagates selected read error before Undo", () => {
  const hostCode = fs.readFileSync(path.join(root, "build/panel/host.jsx"), "utf8");
  const timelineCode = fs.readFileSync(path.join(root, "host/modules/timeline.jsx"), "utf8");
  assert.match(timelineCode, /Cannot reverse selected keyframes because a mirrored time collides with an unselected keyframe/);
  assert.match(timelineCode, /if \(selectedOnly\) \{ planProp\(p, layerKey\); \}/);

  // Execute real built host.jsx against minimal prop mock for collision + error propagation.
  let undos = 0;
  function makeProp(name, times, values, selIndices, throwOnKey) {
    const keys = times.map((t, i) => ({ t, v: values[i], inI: 1, outI: 1, label: 0, rove: false }));
    return {
      name,
      matchName: "ADBE Opacity",
      canVaryOverTime: true,
      isSpatial: false,
      selectedKeys: selIndices,
      parentProperty: null,
      propertyIndex: 1,
      propertyType: 6212,
      get numKeys() { return keys.length; },
      keyTime(i) { return keys[i - 1].t; },
      keyValue(i) { if (throwOnKey && i === throwOnKey) throw new Error("Simulated AE read failure"); return keys[i - 1].v; },
      keyInInterpolationType(i) { return keys[i - 1].inI; },
      keyOutInterpolationType(i) { return keys[i - 1].outI; },
      setValueAtTime(t, v) {
        const hit = keys.find((k) => Math.abs(k.t - t) < 1e-6);
        if (hit) hit.v = v;
        else { keys.push({ t, v, inI: 1, outI: 1, label: 0, rove: false }); keys.sort((a, b) => a.t - b.t); }
      },
      removeKey(i) { keys.splice(i - 1, 1); },
      _keys: keys,
    };
  }
  const collideProp = makeProp("Opacity", [0, 0.2, 1.8, 2.0], [10, 20, 80, 90], [1, 2, 4], 0);
  const makeEnv = (selProps) => {
    const layer = { index: 1, id: 1, name: "L1", locked: false, selectedProperties: selProps, property() { return null; } };
    const comp = {
      frameDuration: 1 / 25,
      selectedLayers: [layer],
      openInViewer() { return true; },
    };
    const app = {
      project: { activeItem: comp },
      beginUndoGroup() { undos++; },
      endUndoGroup() { undos++; },
    };
    const ctx = {
      app,
      CompItem: function () {},
      AVLayer: function () {},
      KeyframeEase: function (s, inf) { this.speed = s; this.influence = inf; },
      KeyframeInterpolationType: { LINEAR: 6612, BEZIER: 6613, HOLD: 6614 },
      PropertyType: { PROPERTY: 6212, INDEXED_GROUP: 6213, NAMED_GROUP: 6214 },
      File: function () { return { parent: { fullName: "/tmp" } }; },
      Folder: { userData: { fullName: "/tmp" } },
      $: { fileName: "/tmp/host.jsx" },
      encodeURIComponent,
      decodeURIComponent,
      parseInt,
      parseFloat,
      isFinite,
      isNaN,
      Math,
      Number,
      String,
      Array,
      Object,
      RegExp,
      Error,
      Date,
    };
    Object.setPrototypeOf(comp, ctx.CompItem.prototype);
    return { ctx, run: (id, args) => vm.runInNewContext(hostCode + `\nAETools.run(${JSON.stringify(id)}, ${JSON.stringify(args)}, "")`, ctx) };
  };

  // Collision case: must fail with 0 undos and all 4 keys intact.
  const e1 = makeEnv([collideProp]);
  const r1 = decodeURIComponent(e1.run("reverseKeys", "0"));
  assert.match(r1, /^error\|.*unselected keyframe/i);
  assert.equal(undos, 0);
  assert.equal(collideProp._keys.length, 4);

  // Error propagation case: 2nd selected property fails read => 1st untouched, 0 undos.
  const goodProp = makeProp("Good", [0, 1], [10, 90], [1, 2], 0);
  const badProp = makeProp("Bad", [0, 1], [5, 15], [1, 2], 2);
  const e2 = makeEnv([goodProp, badProp]);
  const r2 = decodeURIComponent(e2.run("reverseKeys", "0"));
  assert.match(r2, /^error\|.*Simulated AE read failure/);
  assert.equal(undos, 0);
  assert.deepEqual(goodProp._keys.map((k) => k.v), [10, 90]);
});

test("panel search ignores IME Enter, windows supports 260 icons (>128 chunks), and guards exist", () => {
  const panelJs = fs.readFileSync(path.join(root, "panel/ui/panel.js"), "utf8");
  assert.match(panelJs, /dom\.search\.onkeydown\s*=\s*\(e\)\s*=>\s*\{\s*if\s*\(e\.isComposing \|\| e\.keyCode === 229\) return;/);

  const windowsJs = fs.readFileSync(path.join(root, "build/panel/ui/windows.js"), "utf8");
  const listeners = {};
  const events = [];
  const jobs = [];
  const drain = () => { while (jobs.length) jobs.shift()(); };
  function endpoint(child) {
    const id = "com.nasaat.aetools." + (child ? "settings" : "panel");
    const state = { data: { revision: 0, appearance: {}, iconOverrides: {} }, adopt(v) { this.data = JSON.parse(JSON.stringify(v)); }, save() { this.data.revision++; } };
    const cep = { getExtensionId: () => id, addEventListener(_, fn) { listeners[id] = fn; }, dispatchEvent(ev) { events.push(ev); }, requestOpenExtension() {} };
    const ctx = { ToolState: state, window: { __adobe_cep__: cep, addEventListener() {} }, location: { pathname: "", search: "" }, setTimeout: (fn) => jobs.push(fn), clearTimeout() {}, setInterval() {}, clearInterval() {} };
    const win = vm.runInNewContext(windowsJs + "\nSettingsWindow", ctx);
    win.init(() => {}, () => {}, (e) => assert.fail(e));
    return { win, state };
  }
  const dock = endpoint(false), child = endpoint(true);
  const deliver = () => { const batch = events.splice(0); for (const ev of batch) for (const fn of Object.values(listeners)) fn(ev); drain(); };
  deliver(); deliver();
  const icons260 = {};
  for (let i = 0; i < 260; i++) icons260["icon_" + i] = "A".repeat(6000); // > 1.56 MB => 130+ chunks
  child.state.data.iconOverrides = icons260;
  child.win.save();
  const packets = events.length;
  assert.ok(packets > 128, "expected >128 chunks, got " + packets);
  deliver(); deliver();
  assert.equal(Object.keys(dock.state.data.iconOverrides).length, 260);
});

test("host modules enforce freeze metadata restore, unmodified fader body, backup guard, shared comps & numeric layer refs", () => {
  const timeline = fs.readFileSync(path.join(root, "host/modules/timeline.jsx"), "utf8");
  const autoFader = fs.readFileSync(path.join(root, "host/modules/auto-fader.jsx"), "utf8");
  const savedLib = fs.readFileSync(path.join(root, "host/modules/saved-library.jsx"), "utf8");
  const savedScene = fs.readFileSync(path.join(root, "host/modules/saved-scene.jsx"), "utf8");

  assert.match(timeline, /setTemporalContinuousAtKey/);
  assert.match(timeline, /setTemporalAutoBezierAtKey/);
  assert.match(timeline, /setLabelAtKey/);
  assert.match(autoFader, /function unmodifiedFaderExpression\(code\)/);
  assert.match(autoFader, /!unmodifiedFaderExpression\(p\.expression\)/);
  assert.match(savedLib, /guard\(path \+ suffix\)/);
  assert.match(savedLib, /unchanged\(tx, movedPath\)/);
  assert.match(savedScene, /a\.sceneRef = sceneKey;/);
  assert.match(savedScene, /tx\.sharedComps\[defKey\] = sub;/);
  assert.match(savedScene, /collectSceneDefs\(p, tx\.sceneDefs\);/);
  assert.match(savedScene, /checkNumericLayerRefs\(ctx\.expressions, ctx\.refs\);/);
});
