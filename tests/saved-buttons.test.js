const { test } = require("node:test");
const assert = require("node:assert/strict");
const { studio, Property, Group, MarkerValue, Shape } = require("./saved-studio");
const fs = require("node:fs"),
  path = require("node:path");
test("saved layer button restores a group into another comp at playhead with internal parent/matte, order and native effect parameters", () => {
  const s = studio(),
    par = new s.Layer(s.comp, "Parent", 1),
    child = new s.Layer(s.comp, "Title", 2);
  child.parent = par;
  child.trackMatteLayer = par;
  child.trackMatteType = 4;
  child.add("Tint", 73);
  assert.equal(s.run("saveLayers")[0], "ok");
  const dest = (s.project.activeItem = new s.CompItem("Dest")),
    handle = s.handle();
  dest.time = 7;
  assert.equal(s.run("recallSaved", handle)[0], "ok");
  const [copy, p] = dest.stack;
  assert.equal(copy.name, "Title");
  assert.equal(copy.parent, p);
  assert.equal(copy.trackMatteLayer, p);
  assert.deepEqual([p.inPoint, copy.inPoint, copy.effects[0].value], [7, 8, 73]);
  assert.equal(child.inPoint, 3);
  dest.time = 2;
  assert.equal(s.run("recallSaved", handle)[0], "ok");
  assert.equal(dest.numLayers, 4);
  assert.match(s.run("recallSaved", ["../other", 1])[1], /Invalid saved button ID/);
});
test("saved effects retain only selected effects, append to multiple layers and recover an interrupted batch", () => {
  const s = studio(),
    src = new s.Layer(s.comp, "Original");
  src.add("Blur", 9);
  src.add("Tint", 71).selected = true;
  src.add("Levels", 12).selected = true;
  assert.equal(s.run("saveEffects")[0], "ok");
  const handle = s.handle();
  const dest = (s.project.activeItem = new s.CompItem("Edit")),
    a = new s.Layer(dest, "A"),
    b = new s.Layer(dest, "B");
  a.add("Blur", 1);
  assert.equal(s.run("recallSaved", handle)[0], "ok");
  assert.deepEqual(
    a.effects.map((f) => f.value),
    [1, 71, 12],
  );
  assert.deepEqual(
    b.effects.map((f) => f.value),
    [71, 12],
  );
  assert.equal(dest.numLayers, 2);
  s.setFailure(a);
  assert.match(s.run("recallSaved", handle)[1], /AE rejected/);
  assert.deepEqual(
    a.effects.map((f) => f.value),
    [1, 71, 12],
  );
  assert.deepEqual(
    b.effects.map((f) => f.value),
    [71, 12],
  );
  assert.equal(dest.selectedLayers.length, 2);
});
test("save validates missing layer dependencies, empty FX selection and active composition metadata", () => {
  const s = studio(),
    p = new s.Layer(s.comp, "Parent"),
    c = new s.Layer(s.comp, "Child");
  c.parent = p;
  p.selected = false;
  assert.equal(s.run("saveLayers")[0], "error");
  assert.equal(s.run("saveEffects")[0], "error");
  assert.equal(s.items.length, 1);
  assert.deepEqual(s.context().slice(1), ["1920", "1080", "25"]);
  s.project.activeItem = null;
  assert.deepEqual(s.context().slice(1), ["0", "0", "0"]);
});

test("saved 720p adjustment shapes fill UHD and portrait destinations, with optional native sizing", () => {
  for (const liveRect of [false, true]) {
    const s = studio(),
      src = s.comp;
    Object.assign(src, { width: 1280, height: 720 });
    const shape = new s.Layer(src, "Grade");
    Object.assign(shape, { adjustmentLayer: true, matchName: "ADBE Vector Layer", liveRect });
    if (liveRect) Object.assign(shape.transform["ADBE Anchor Point"], { expression: "[0,0]", expressionEnabled: true });
    shape.add("Levels", 14);
    assert.equal(s.run("saveLayers")[0], "ok");
    const h = s.handle();
    const dst = (s.project.activeItem = new s.CompItem("New"));
    for (const [w, hg] of [
      [3840, 2160],
      [1080, 1920],
    ]) {
      Object.assign(dst, { width: w, height: hg });
      assert.equal(s.run("recallSaved", [...h, 1])[0], "ok");
      const l = dst.stack[0],
        bounds = l.sourceRectAtTime(),
        scale = l.transform["ADBE Scale"].value;
      assert.ok(
        Math.abs((bounds.width * scale[0]) / 100 - w) < 1e-6 && Math.abs((bounds.height * scale[1]) / 100 - hg) < 1e-6,
      );
      assert.equal(l.adjustmentLayer, true);
      assert.equal(l.effects[0].value, 14);
    }
    assert.equal(s.run("recallSaved", [...h, 0])[0], "ok");
    assert.deepEqual([...dst.stack[0].transform["ADBE Scale"].value], [100, 100]);
  }
});
test("relative frame placement scales a parent once, preserving local child coordinates", () => {
  const s = studio();
  Object.assign(s.comp, { width: 1280, height: 720 });
  const parent = new s.Layer(s.comp, "Parent"),
    child = new s.Layer(s.comp, "Child");
  child.parent = parent;
  parent.transform["ADBE Position"].value = [320, 540];
  child.transform["ADBE Position"].value = [20, 8];
  assert.equal(s.run("saveLayers")[0], "ok");
  const h = s.handle();
  const dest = (s.project.activeItem = new s.CompItem("Full HD"));
  assert.equal(s.run("recallSaved", h)[0], "ok");
  const [c, p] = dest.stack;
  assert.deepEqual([...p.transform["ADBE Position"].value], [480, 810]);
  assert.deepEqual([...p.transform["ADBE Scale"].value], [150, 150]);
  assert.equal(c.parent, p);
  assert.deepEqual([...c.transform["ADBE Position"].value], [20, 8]);
});
test("composition metadata reads no project items and can recover from a broken saved-button list", () => {
  const s = studio();
  s.project.item = () => {
    throw Error("project item unavailable");
  };
  assert.equal(s.run("savedButtonList")[1], "warning");
  s.comp.frameRate = 24000 / 1001;
  assert.deepEqual(s.context().slice(1, 3), ["1920", "1080"]);
  assert.ok(Math.abs(Number(s.context()[3]) - 24000 / 1001) < 1e-8);
});

test("footer follows comp switches and keeps the same viewer during temporary dock focus", () => {
  const s = studio();
  s.app.activeViewer = { type: 1 };
  assert.equal(s.context()[1], "1920");
  s.project.activeItem = null;
  assert.equal(s.context()[1], "1920");
  const next = (s.project.activeItem = new s.CompItem("Vertical"));
  next.width = 1080;
  next.height = 1920;
  assert.deepEqual(s.context().slice(1, 3), ["1080", "1920"]);
  s.project.activeItem = null;
  s.app.activeViewer = null;
  assert.equal(s.context()[1], "0");
});

test("position animation remains on the saved group and one origin-based fit null maps its coordinate system", () => {
  const s = studio();
  Object.assign(s.comp, { width: 1280, height: 720 });
  const a = new s.Layer(s.comp, "A"),
    b = new s.Layer(s.comp, "B");
  for (const l of [a, b]) l.transform["ADBE Position"].setValueAtTime(2, [8, 2]);
  assert.equal(s.run("saveLayers")[0], "ok");
  const h = s.handle();
  const d = (s.project.activeItem = new s.CompItem("UHD"));
  Object.assign(d, { width: 3840, height: 2160 });
  assert.equal(s.run("recallSaved", h)[0], "ok");
  const [top, bottom, control] = d.stack;
  assert.equal(control.shy, true);
  assert.equal(top.parent, control);
  assert.equal(bottom.parent, control);
  assert.deepEqual([...control.transform["ADBE Scale"].value], [300, 300]);
  assert.equal(top.transform["ADBE Position"].isTimeVarying, true);
});

test("project file switch retains the global UUID, including a one-key transform and audio source", () => {
  const s = studio();
  Object.assign(s.comp, { width: 1280, height: 720 });
  const file = path.join(s.root, "Audio.wav");
  fs.writeFileSync(file, "test");
  const audio = s.comp.layers.add({ name: "Audio", file: { fsName: file } });
  audio.groups = audio.groups.filter((g) => g.matchName !== "ADBE Transform Group");
  const key = new s.Layer(s.comp, "SingleKey");
  key.transform["ADBE Position"].setValueAtTime(3, [10, 20]);
  assert.equal(s.run("saveLayers")[0], "ok");
  const h = s.handle();
  s.project.file = { fsName: "B.aep" };
  s.items.length = 0;
  assert.deepEqual(s.handle(), h);
  const d = (s.project.activeItem = new s.CompItem("UHD"));
  Object.assign(d, { width: 3840, height: 2160 });
  assert.equal(s.run("recallSaved", h)[0], "ok");
  const [copy, sound, helper] = d.stack;
  assert.equal(copy.parent, helper);
  assert.equal(sound.source.file.fsName, file);
  assert.equal(copy.transform["ADBE Position"].keyTime(1), 8);
});
test("constant expression scale uses an origin-based fit null", () => {
  const s = studio();
  Object.assign(s.comp, { width: 1280, height: 720 });
  const l = new s.Layer(s.comp, "ExprScale");
  Object.assign(l.transform["ADBE Scale"], { expression: "[100,100]", expressionEnabled: true });
  assert.equal(s.run("saveLayers")[0], "ok");
  const d = (s.project.activeItem = new s.CompItem("UHD"));
  Object.assign(d, { width: 3840, height: 2160 });
  assert.equal(s.run("recallSaved", s.handle())[0], "ok");
  const [copy, helper] = d.stack;
  assert.equal(copy.parent, helper);
  assert.deepEqual([...helper.transform["ADBE Scale"].value], [300, 300]);
});

function ok(reply) {
  assert.equal(reply[0], "ok", reply.join(" | "));
  return reply.slice(1);
}
test("a fresh ES3 engine and project recall text, styling, markers, masks, cameras, lights, solids and nulls by UUID", () => {
  const a = studio(),
    ls = a.comp.layers;
  const light = ls.addLight("Spot");
  light.lightType = 3;
  const cam = ls.addCamera("Camera");
  cam.threeDLayer = true;
  const solid = ls.addSolid([0.2, 0.3, 1], "Blue", 480, 270, 1);
  Object.assign(solid, { adjustmentLayer: true, label: 9, blendingMode: 17, locked: true });
  const parent = ls.addNull(),
    text = ls.addBoxText([320, 90]);
  Object.assign(text, {
    name: '"Заголовок" | テスト\n',
    parent,
    threeDLayer: true,
    trackMatteLayer: solid,
    trackMatteType: 4,
  });
  Object.assign(text.doc, {
    text: "AB",
    font: "MyFont",
    fontSize: 42,
    applyFill: true,
    fillColor: [1, 0, 1],
    tracking: 24,
    justification: 4,
  });
  text.doc.characterRange(1, 2).fontSize = 70;
  const mask = text.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
  Object.assign(mask, { maskMode: 2, inverted: true, locked: true });
  mask.property(1).setValue(
    Object.assign(new Shape(), {
      vertices: [
        [0, 1],
        [2, 3],
      ],
      inTangents: [
        [0, 0],
        [0, 0],
      ],
      closed: false,
    }),
  );
  const marker = new MarkerValue("Out");
  marker.setParameters({ cue: "1" });
  text.property("ADBE Marker").setValueAtTime(2.5, marker);
  ok(a.run("saveLayers"));
  assert.equal(a.items.length, 1, "save must not add anything to the project");
  const [id] = a.handle();
  assert.match(id, /^saved\.[\da-f-]{36}$/);
  assert.deepEqual(fs.readdirSync(a.disk).sort(), ["library.json", id + ".json"]);
  const b = studio(a.root);
  b.comp.time = 9;
  assert.equal(b.handle()[0], id);
  ok(b.run("recallSaved", [id, 1]));
  const [t, n, s, c, l] = b.comp.stack;
  assert.equal(t.name, text.name);
  assert.equal(t.parent, n);
  assert.equal(n.nullLayer, true);
  assert.equal(t.trackMatteLayer, s);
  assert.equal(t.trackMatteType, 4);
  assert.deepEqual([s.locked, s.label, s.blendingMode, s.adjustmentLayer], [true, 9, 17, true]);
  assert.equal(s.source.width, 480);
  assert.equal(c.matchName, cam.matchName);
  assert.equal(l.lightType, 3);
  assert.equal(t.doc.text, "AB");
  assert.equal(t.doc.font, "MyFont");
  assert.equal(t.doc.characterRange(1, 2).fontSize, 70);
  assert.equal(t.doc.tracking, 24);
  assert.equal(t.doc.justification, 4);
  assert.deepEqual([...t.doc.boxTextSize], [320, 90]);
  assert.equal(t.property("ADBE Marker").keyTime(1), 10.5);
  assert.equal(t.property("ADBE Marker").keyValue(1).getParameters().cue, "1");
  const m = t.property("ADBE Mask Parade").property(1);
  assert.ok(m.inverted && m.locked);
  assert.equal(m.property(1).value.vertices[1][1], 3);
});
test("recursive vector groups preserve duplicate match names, path data, gradients of motion and expressions", () => {
  const a = studio(),
    shape = a.comp.layers.addShape(),
    root = shape.property("ADBE Root Vectors Group");
  const group = root.addProperty("ADBE Vector Group");
  group.name = "Badge";
  const contents = group.property(1);
  contents
    .addProperty("ADBE Vector Shape - Group")
    .property(1)
    .setValue(
      Object.assign(new Shape(), {
        closed: true,
        vertices: [
          [1, 4],
          [5, 7],
          [9, 0],
        ],
      }),
    );
  for (const name of [
    "ADBE Vector Graphic - Fill",
    "ADBE Vector Graphic - Fill",
    "ADBE Vector Graphic - Stroke",
    "ADBE Vector Filter - Trim",
    "ADBE Vector Filter - Repeater",
  ]) {
    contents.addProperty(name).property(1).setValue(contents.numProperties);
  }
  const pos = shape.transform["ADBE Position"];
  for (const time of [1, 2, 4]) pos.setValueAtTime(time, [time * 10, 5]);
  Object.assign(pos.keys[1], {
    input: [-7, 1],
    output: [5, 9],
    smooth: true,
    smoothSpatial: true,
    roving: true,
    label: 4,
    inType: 2,
    outType: 2,
  });
  Object.assign(pos, { expression: "value + [0,20];\r\n// 'текст'", expressionEnabled: true });
  ok(a.run("saveLayers"));
  const b = studio(a.root);
  b.comp.time = 12;
  ok(b.run("recallSaved", b.handle()));
  const restored = b.comp.stack[0].property("ADBE Root Vectors Group").property(1);
  assert.equal(restored.name, "Badge");
  const inner = restored.property(1);
  assert.equal(inner.property(1).property(1).value.vertices[2][0], 9);
  assert.deepEqual(
    inner.children.slice(1).map((p) => p.property(1).value),
    [2, 3, 4, 5, 6],
  );
  const p = b.comp.stack[0].transform["ADBE Position"],
    k = p.keys[1];
  assert.deepEqual(
    p.keys.map((k) => k.time),
    [12, 13, 15],
  );
  assert.equal(k.easeIn[0].influence, 35);
  assert.equal(k.easeOut[0].speed, 15);
  assert.deepEqual([...k.output], [5, 9]);
  assert.deepEqual([...k.input], [-7, 1]);
  assert.ok(k.smooth && k.roving && k.smoothSpatial);
  assert.equal(k.label, 4);
  assert.equal(k.inType, 2);
  assert.equal(p.expression, pos.expression);
  assert.ok(p.expressionEnabled);
});
test("legacy marker migrates once, survives rename, exports and reimports without overwriting existing UUIDs, deletion stays deleted", () => {
  const s = studio(),
    legacy = new s.CompItem("Legacy");
  new s.Layer(legacy, "Legacy layer");
  legacy.comment = "AE Tools button v1 layers 123456789 123";
  const [id, kind, old] = ok(s.run("savedButtonList"));
  assert.equal(old, "saved.123456789.123." + legacy.id);
  assert.equal(kind, "layers");
  s.project.revision++;
  assert.deepEqual(s.handle(), [id]);
  ok(s.run("savedRename", [id, encodeURIComponent("Mosaic | 'A'"), encodeURIComponent("titles, Текст")]));
  assert.deepEqual(s.run("savedButtonList").slice(-2), ["Mosaic | 'A'", "titles, Текст"]);
  ok(s.run("savedExport", [id]));
  const [, clone] = ok(s.run("savedImport"));
  assert.notEqual(clone, id);
  for (const key of [clone, id]) ok(s.run("savedDelete", [key]));
  s.project.revision++;
  assert.deepEqual(s.run("savedButtonList"), ["ok"]);
  assert.deepEqual(fs.readdirSync(s.disk), ["library.json"]);
  assert.equal(legacy.numLayers, 1);
  assert.equal(ok(s.run("savedImport"))[1], id);
  assert.equal(s.run("savedDelete", ["../library"])[0], "error");
});
test("corrupt payloads, malformed imports and missing media fail before destination changes", () => {
  const a = studio(),
    file = path.join(a.root, "source.mp4");
  fs.writeFileSync(file, "media");
  a.comp.layers.add({ name: "clip", file: { fsName: file } });
  ok(a.run("saveLayers"));
  const b = studio(a.root),
    [id] = b.handle();
  fs.unlinkSync(file);
  assert.match(b.run("recallSaved", [id])[1], /Missing footage/);
  assert.equal(b.comp.numLayers, 0);
  fs.writeFileSync(path.join(b.disk, id + ".json"), '{"__proto__":{},"id":"bad"}');
  assert.match(b.run("recallSaved", [id])[1], /Invalid saved button JSON/);
  fs.writeFileSync(path.join(b.root, "exchange.json"), '{"a":1};app.project.activeItem.remove()');
  assert.equal(b.run("savedImport")[0], "error");
  assert.equal(b.items.length, 1);
  assert.equal(b.comp.numLayers, 0);
});
test("a failed manifest swap restores the previous bytes and removes the uncommitted payload", () => {
  const a = studio();
  a.comp.layers.addNull();
  ok(a.run("saveLayers"));
  const before = fs.readFileSync(path.join(a.disk, "library.json")),
    files = fs.readdirSync(a.disk);
  a.faults.rename = "library.json";
  assert.equal(a.run("saveLayers")[0], "error");
  assert.deepEqual(fs.readFileSync(path.join(a.disk, "library.json")), before);
  assert.deepEqual(fs.readdirSync(a.disk), files);
});
test("selected effect preset persists duplicate effects, disabled state, keyed parameters and expression without clipboard", () => {
  const a = studio(),
    l = new a.Layer(a.comp, "Source"),
    f = l.add("Blur", 12),
    g = l.add("Blur", 20);
  f.selected = g.selected = true;
  g.enabled = false;
  f.name = "First";
  g.name = "Second";
  f.property(1).setValueAtTime(3, 28);
  f.property(1).expression = "value*2";
  f.property(1).expressionEnabled = true;
  ok(a.run("saveEffects"));
  const b = studio(a.root),
    dst = b.comp.layers.addNull();
  dst.add("Blur", 2);
  ok(b.run("recallSaved", b.handle()));
  assert.deepEqual(
    dst.effects.map((p) => p.name),
    ["Blur", "First", "Second"],
  );
  assert.equal(dst.effects[1].property(1).keyTime(1), 8);
  assert.equal(dst.effects[1].property(1).expression, "value*2");
  assert.equal(dst.effects[2].enabled, false);
  assert.equal(dst.effects[2].value, 20);
});
test("nested precomp is reconstructed from portable JSON without opening the source project", () => {
  const a = studio(),
    sub = new a.CompItem("Nested");
  sub.layers.addNull();
  sub.layers.addShape();
  a.comp.layers.add(sub);
  ok(a.run("saveLayers"));
  const b = studio(a.root);
  ok(b.run("recallSaved", b.handle()));
  const src = b.comp.layer(1).source;
  assert.equal(src.name, "Nested");
  assert.equal(src.numLayers, 2);
  assert.equal(src.layer(2).inPoint, 1);
});

test("separating Position during reconstruction re-resolves shifted transform slots", () => {
  const a = studio(),
    source = a.comp.layers.addShape(),
    pos = source.transform["ADBE Position"];
  pos.dimensionsSeparated = true;
  pos.getSeparationFollower(0).setValueAtTime(2, 450);
  pos.getSeparationFollower(1).setValue(120);
  source.transform["ADBE Scale"].setValue([30, 80]);
  source.transform["ADBE Rotate Z"].setValue(27);
  ok(a.run("saveLayers"));
  const b = studio(a.root);
  ok(b.run("recallSaved", b.handle()));
  const tr = b.comp.layer(1).transform,
    xy = tr["ADBE Position"];
  assert.equal(xy.getSeparationFollower(0).keyTime(1), 7);
  assert.equal(xy.getSeparationFollower(0).keyValue(1), 450);
  assert.equal(xy.getSeparationFollower(1).value, 120);
  assert.deepEqual([...tr["ADBE Scale"].value], [30, 80]);
  assert.equal(tr["ADBE Rotate Z"].value, 27);
});

test("style creation targets just the new layer with a fixed style command, preserving the existing layer", () => {
  const a = studio(),
    source = a.comp.layers.addShape();
  source.styles.addProperty("outerGlow/enabled").property(1).setValue(47);
  ok(a.run("saveLayers"));
  const b = studio(a.root),
    existing = b.comp.layers.addShape(),
    commands = [];
  b.app.executeCommand = (id) => {
    commands.push(id);
    assert.equal(b.comp.selectedLayers.length, 1);
    b.comp.selectedLayers[0].styles.addProperty("outerGlow/enabled");
  };
  ok(b.run("recallSaved", b.handle()));
  assert.deepEqual(commands, [9002]);
  assert.equal(existing.styles.numProperties, 0);
  assert.equal(b.comp.layer(1).styles.property(1).property(1).value, 47);
});

test("a rejected modified effect value rolls back every new effect, preserving old stacks", () => {
  const a = studio(),
    fx = a.comp.layers.addShape().add("Tint", 68);
  fx.selected = true;
  fx.property(1).isModified = true;
  ok(a.run("saveEffects"));
  const b = studio(a.root),
    one = b.comp.layers.addShape(),
    two = b.comp.layers.addShape();
  one.add("Original", 12);
  two.add("Original", 13);
  const add = one.fx.addProperty.bind(one.fx);
  one.fx.addProperty = (name) => {
    const f = add(name);
    f.property(1).setValue = () => {
      throw Error("Read only on this AE version");
    };
    return f;
  };
  assert.match(b.run("recallSaved", b.handle())[1], /Read only/);
  assert.deepEqual(
    one.effects.map((f) => f.value),
    [12],
  );
  assert.deepEqual(
    two.effects.map((f) => f.value),
    [13],
  );
});

test("a renumbered legacy effect donor is migrated only once, and a deleted receipt is honored", () => {
  const a = studio(),
    marker = "AE Tools button v1 effects 1711290901111 10001";
  function donor(s) {
    const c = new s.CompItem("Look");
    c.comment = marker;
    c.layers.addShape().add("Glow", 32);
  }
  donor(a);
  donor(a);
  const rows = ok(a.run("savedButtonList"));
  assert.equal(rows.length, 5);
  assert.equal(rows[1], "effects");
  const b = studio(a.root);
  b.comp.layers.addNull();
  donor(b);
  assert.deepEqual(ok(b.run("savedButtonList")), rows);
  ok(b.run("recallSaved", [rows[0]]));
  assert.equal(b.comp.layer(1).effects[0].value, 32);
  ok(b.run("savedDelete", [rows[0]]));
  const c = studio(a.root);
  donor(c);
  assert.deepEqual(c.run("savedButtonList"), ["ok"]);
});

test("an interrupted manifest is recovered and a user-owned export neighbor is never overwritten", () => {
  const s = studio();
  s.comp.layers.addShape();
  ok(s.run("saveLayers"));
  const manifest = path.join(s.disk, "library.json"),
    [id] = s.handle();
  fs.renameSync(manifest, manifest + ".previous");
  const b = studio(s.root);
  assert.deepEqual(b.handle(), [id]);
  const neighbor = path.join(s.root, "exchange.json.previous");
  fs.writeFileSync(neighbor, "unrelated data");
  ok(b.run("savedExport", [id]));
  ok(b.run("savedExport", [id]));
  assert.equal(fs.readFileSync(neighbor, "utf8"), "unrelated data");
});

test("a missing styles root is created on demand, with rollback if the AE menu is unavailable", () => {
  const a = studio();
  a.comp.layers.addShape().styles.addProperty("dropShadow/enabled").property(1).setValue(23);
  ok(a.run("saveLayers"));
  const b = studio(a.root),
    original = b.comp.layers.addShape();
  b.faults.lazyStyles = true;
  assert.match(b.run("recallSaved", b.handle())[1], /Unexpected menu command 9000/);
  assert.deepEqual(b.comp.selectedLayers, [original]);
  assert.equal(b.comp.numLayers, 1);
  b.app.executeCommand = (id) => {
    assert.equal(id, 9000);
    const layer = b.comp.selectedLayers[0];
    layer.groups.push(layer.styles);
    layer.styles.addProperty("dropShadow/enabled");
  };
  ok(b.run("recallSaved", b.handle()));
  assert.equal(b.comp.layer(1).styles.property(1).value, 23);
});

test("Layer Control values follow their saved target instead of a foreign composition index", () => {
  const a = studio(),
    target = a.comp.layers.addNull(),
    excluded = a.comp.layers.addShape(),
    driver = a.comp.layers.addShape();
  excluded.selected = false;
  const control = driver.add("ADBE Layer Control", target.index).property(1);
  control.propertyValueType = 17;
  assert.equal(target.index, 3);
  const unsupported = driver.add("Vendor effect", 42).property(1);
  unsupported.propertyValueType = 18;
  unsupported.isModified = true;
  assert.match(ok(a.run("saveLayers"))[0], /Vendor effect/);
  const b = studio(a.root);
  b.comp.layers.addShape();
  assert.match(ok(b.run("recallSaved", b.handle()))[0], /Vendor effect/);
  assert.equal(b.comp.layer(1).effects[0].value, 2);
  assert.equal(b.comp.layer(2).nullLayer, true);
});

test("exporting to a Cyrillic filename with spaces decodes ExtendScript URI-encoded File.name before rename", () => {
  const s = studio();
  s.comp.layers.addNull();
  ok(s.run("saveLayers"));
  const [id] = s.handle();
  const target = path.join(s.root, "Мой титр.json");
  // Simulate ExtendScript File.name returning URI-encoded basenames alongside File.decode().
  const RealFile = s.File;
  const origDesc = Object.getOwnPropertyDescriptor(RealFile.prototype, "name");
  Object.defineProperty(RealFile.prototype, "name", {
    configurable: true,
    get() {
      return encodeURIComponent(path.basename(this.fsName));
    },
  });
  RealFile.decode = (str) => decodeURIComponent(str);
  RealFile.saveDialog = () => new RealFile(target);
  try {
    ok(s.run("savedExport", [id]));
    assert.equal(fs.existsSync(target), true, "Exported Cyrillic file must keep decoded filename");
    ok(s.run("savedExport", [id]));
    assert.equal(fs.existsSync(target), true, "Re-exporting over existing Cyrillic file must succeed");
  } finally {
    Object.defineProperty(RealFile.prototype, "name", origDesc);
    delete RealFile.decode;
  }
});

test("recalling markers and keyframed Source Text never calls setInterpolationTypeAtKey, and static TextDocument calls setValue", () => {
  const a = studio();
  const textLayer = a.comp.layers.addText();
  const markerProp = textLayer.property("ADBE Marker");
  markerProp.setValueAtTime(1.5, new MarkerValue("In"));
  const textProp = textLayer.property("ADBE Text Properties").property("ADBE Text Document");
  const d1 = Object.assign(Object.create(Object.getPrototypeOf(textLayer.doc)), textLayer.doc, { text: "First" });
  const d2 = Object.assign(Object.create(Object.getPrototypeOf(textLayer.doc)), textLayer.doc, { text: "Second" });
  textProp.setValueAtTime(1, d1);
  textProp.setValueAtTime(2, d2);
  ok(a.run("saveLayers"));
  const [keyedId] = a.handle();

  const b = studio(a.root);
  // Guard Marker and TextDocument properties in destination to throw like real AE if interpolation methods are called.
  const origSetInterp = Property.prototype.setInterpolationTypeAtKey;
  Property.prototype.setInterpolationTypeAtKey = function (i, inT, outT) {
    if (this.matchName === "ADBE Marker" || this.matchName === "ADBE Text Document") {
      throw Error("After Effects error: Can not call setInterpolationTypeAtKey on " + this.matchName);
    }
    return origSetInterp.call(this, i, inT, outT);
  };
  try {
    ok(b.run("recallSaved", [keyedId]));
    const recalled = b.comp.layer(1);
    assert.equal(recalled.property("ADBE Marker").numKeys, 1);
    assert.equal(recalled.property("ADBE Text Properties").property("ADBE Text Document").numKeys, 2);
  } finally {
    Property.prototype.setInterpolationTypeAtKey = origSetInterp;
  }

  // Static TextDocument must invoke setValue() even when p.value returns the mutated reference.
  const c = studio();
  const staticText = c.comp.layers.addText();
  staticText.doc.text = "Hello";
  ok(c.run("saveLayers"));
  const [staticId] = c.handle();
  const d = studio(c.root);
  let setValueCalls = 0;
  const origSetValue = Property.prototype.setValue;
  Property.prototype.setValue = function (val) {
    if (this.matchName === "ADBE Text Document") setValueCalls++;
    return origSetValue.call(this, val);
  };
  try {
    ok(d.run("recallSaved", [staticId]));
    assert.equal(setValueCalls, 1, "Static TextDocument must call setValue()");
  } finally {
    Property.prototype.setValue = origSetValue;
  }
});

test("joined Position and shifted transforms survive a default-separated destination preference", () => {
  const a = studio(), source = a.comp.layers.addShape();
  source.transform["ADBE Position"].setValue([98, 121]);
  source.transform["ADBE Scale"].setValue([67, 45]);
  source.transform["ADBE Rotate Z"].setValue(12);
  ok(a.run("saveLayers"));
  const b = studio(a.root);
  b.faults.separated = true;
  ok(b.run("recallSaved", b.handle()));
  const tr = b.comp.layer(1).transform;
  assert.equal(tr["ADBE Position"].dimensionsSeparated, false);
  assert.deepEqual([...tr["ADBE Position"].value], [98, 121]);
  assert.deepEqual([...tr["ADBE Scale"].value], [67, 45]);
  assert.equal(tr["ADBE Rotate Z"].value, 12);
});
test("mask expressions are installed before the mask is locked", () => {
  const a = studio(), mask = a.comp.layers.addShape().property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
  mask.locked = true;
  mask.property(1).expression = "value";
  mask.property(1).expressionEnabled = true;
  ok(a.run("saveLayers"));
  const b = studio(a.root);
  const original = Group.prototype.addProperty;
  Group.prototype.addProperty = function(name) {
    const added = original.call(this, name);
    if (name === "ADBE Mask Atom") {
      Object.defineProperty(added.property(1), "expression", {
        get() { return this.expr; },
        set(value) {
          if (added.locked) throw Error("Locked mask");
          this.expr = value;
        },
      });
    }
    return added;
  };
  try {
    ok(b.run("recallSaved", b.handle()));
    const restored = b.comp.layer(1).property("ADBE Mask Parade").property(1);
    assert.equal(restored.locked, true);
    assert.equal(restored.property(1).expression, "value");
  } finally { Group.prototype.addProperty = original; }
});
test("non-interpolated Source Text key labels survive recall", () => {
  const a = studio(), t = a.comp.layers.addText();
  const prop = t.property("ADBE Text Properties").property("ADBE Text Document");
  t.doc.text = "Line 1";
  prop.setValueAtTime(2, t.doc);
  prop.setLabelAtKey(1, 7);
  ok(a.run("saveLayers"));
  const b = studio(a.root);
  ok(b.run("recallSaved", b.handle()));
  assert.equal(b.comp.layer(1).property("ADBE Text Properties").property("ADBE Text Document").keyLabel(1), 7);
});
test("a host dropping a key or moving its time rolls back just the newly inserted layer", () => {
  const a = studio(), t = a.comp.layers.addShape();
  t.transform["ADBE Scale"].setValueAtTime(1, [12, 12]);
  t.transform["ADBE Scale"].setValueAtTime(2, [70, 70]);
  ok(a.run("saveLayers"));
  const b = studio(a.root), old = b.comp.layers.addNull();
  const setKey = Property.prototype.setValueAtTime;
  Property.prototype.setValueAtTime = function(time, value) { setKey.call(this, time + .1, value); };
  try {
    assert.equal(b.run("recallSaved", b.handle())[0], "error");
    assert.deepEqual(b.comp.stack, [old]);
    assert.deepEqual(b.comp.selectedLayers, [old]);
  } finally { Property.prototype.setValueAtTime = setKey; }
});
test("a rollback failure on one target still cleans other targets and reports Undo", () => {
  const a = studio();
  a.comp.layers.addShape().add("Tint", 10).selected = true;
  ok(a.run("saveEffects"));
  const b = studio(a.root), bad = b.comp.layers.addShape(), stuck = b.comp.layers.addShape(), good = b.comp.layers.addShape();
  good.add("Existing", 32);
  bad.fx.fail = true;
  const add = stuck.fx.addProperty.bind(stuck.fx);
  stuck.fx.addProperty = name => Object.assign(add(name), { remove() { throw Error("host is busy"); } });
  assert.match(b.run("recallSaved", b.handle())[1], /Cleanup was incomplete.*Undo/);
  assert.deepEqual(good.effects.map(e => e.name), ["Existing"]);
});
test("a long name ending in a split surrogate cannot break the entire library reply", () => {
  const a = studio(), t = a.comp.layers.addText();
  t.name = "Я".repeat(79) + "🎬";
  ok(a.run("saveLayers"));
  const list = ok(a.run("savedButtonList"));
  assert.equal(list[3].length, 80);
  assert.equal(list[3].at(-1), "�");
});
