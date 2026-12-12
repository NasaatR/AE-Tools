const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { studio, MarkerValue } = require("./saved-studio");
function call(s, name, args) {
  const [status, ...reply] = s.run(name, args);
  assert.equal(status, "ok", name + " · " + reply.join(" "));
  return reply;
}
function folder(s, name = "Яндекс Диск — 100% 'студия'") {
  const target = path.join(s.root, name);
  fs.mkdirSync(target);
  s.faults.folder = target;
  return target;
}
const file = s => path.join(s.root, "exchange.json");
const manifest = root => path.join(root, "library.json");
const json = filename => JSON.parse(fs.readFileSync(filename, "utf8"));
const names = root => fs.readdirSync(root).sort();
function mixed(s) {
  const layer = s.comp.layers.addText();
  layer.name = "Титр | 🎞";
  layer.doc.text = "Привет!";
  layer.threeDLayer = true;
  const fx = layer.add("Tint", 33);
  fx.selected = true;
  fx.property(1).setValueAtTime(2, 55);
  layer.add("Blur", 4);
  call(s, "saveEffects");
  const [id] = s.handle();
  call(s, "savedRename", [id, encodeURIComponent("Цвет | Tint"), encodeURIComponent("видео, UI")]);
  s.comp.layers.addShape();
  call(s, "saveLayers");
  return id;
}
test("native picker keeps local and synchronized libraries independent across restart and reset", () => {
  const a = studio();
  const standard = a.disk + "/";
  assert.deepEqual(call(a, "savedLibraryInfo"), [standard, standard]);
  a.comp.layers.addNull();
  call(a, "saveLayers");
  const id = a.handle()[0], before = fs.readFileSync(manifest(a.disk));
  const remote = folder(a);
  call(a, "savedChooseFolder");
  assert.deepEqual(call(a, "savedLibraryInfo"), [remote + "/", standard]);
  assert.deepEqual(call(a, "savedButtonList"), []);
  assert.deepEqual(names(remote), ["library.json"]);
  call(a, "saveLayers");
  const synced = a.handle()[0];
  const b = studio(a.root);
  assert.deepEqual(b.handle(), [synced]);
  assert.match(b.run("recallSaved", [id])[1], /no longer exists/);
  call(b, "recallSaved", [synced]);
  call(b, "savedResetFolder");
  assert.deepEqual(studio(a.root).handle(), [id]);
  assert.deepEqual(fs.readFileSync(manifest(a.disk)), before);
  assert.equal(json(manifest(remote)).buttons[0].id, synced);
  assert.ok(!fs.readFileSync(manifest(remote), "utf8").includes(a.root));
});
test("two distinct user profiles can share one library and see each other's edits and deletes", () => {
  const a = studio(), b = studio(), sync = folder(a, "Dropbox");
  call(a, "savedChooseFolder");
  b.faults.folder = sync;
  call(b, "savedChooseFolder");
  mixed(a);
  const [id] = b.handle();
  call(b, "savedRename", [id, "Revised", encodeURIComponent("новый")]);
  assert.deepEqual(call(a, "savedButtonList").slice(3, 5), ["Revised", "новый"]);
  call(b, "savedDelete", [id]);
  assert.notEqual(a.handle()[0], id);
  call(a, "savedResetFolder");
  assert.equal(call(b, "savedLibraryInfo")[0], sync + "/");
});
test("cancel, read-only path, interrupted sync, broken manifest and preference write failure keep the current library", () => {
  const a = studio();
  assert.equal(call(a, "savedChooseFolder")[0], "Cancelled.");
  const root = folder(a);
  a.faults.readOnly = root;
  assert.equal(a.run("savedChooseFolder")[0], "error");
  assert.deepEqual(names(root), []);
  a.faults.readOnly = "";
  fs.writeFileSync(path.join(root, "draft.txt"), "mine");
  fs.writeFileSync(path.join(root, "library.json.previous"), "do not touch");
  assert.match(a.run("savedChooseFolder")[1], /empty folder/);
  assert.equal(fs.readFileSync(path.join(root, "library.json.previous"), "utf8"), "do not touch");
  fs.writeFileSync(manifest(root), '{"schema":2}');
  assert.match(a.run("savedChooseFolder")[1], /Invalid library/);
  assert.deepEqual(json(manifest(root)), { schema: 2 });
  folder(a, "second");
  a.faults.rename = "saved-library-location.json";
  assert.equal(a.run("savedChooseFolder")[0], "error");
  assert.equal(call(studio(a.root), "savedLibraryInfo")[0], a.disk + "/");
});
test("offline or partially synced custom roots cannot silently become new libraries", () => {
  const s = studio(), root = folder(s);
  call(s, "savedChooseFolder");
  s.comp.layers.addNull();
  fs.unlinkSync(manifest(root));
  assert.match(s.run("saveLayers")[1], /missing/);
  assert.deepEqual(names(root), []);
  fs.rmdirSync(root);
  assert.match(s.run("savedButtonList")[1], /offline/);
  assert.equal(fs.existsSync(root), false);
  assert.equal(fs.existsSync(s.disk), false);
  call(s, "savedResetFolder");
  call(s, "saveLayers");
  assert.equal(json(manifest(s.disk)).buttons.length, 1);
});
test("choosing a new directory invalidates the legacy scan cache, receipts remain library-local", () => {
  const s = studio(), old = new s.CompItem("Legacy");
  old.layers.addNull();
  old.comment = "AE Tools button v1 layers 123456789 123";
  const [original] = s.handle();
  folder(s);
  call(s, "savedChooseFolder");
  const [copy] = s.handle();
  assert.ok(copy && copy !== original);
  call(s, "savedDelete", [copy]);
  call(s, "savedResetFolder");
  assert.deepEqual(s.handle(), [original]);
  call(s, "savedChooseFolder");
  assert.deepEqual(call(s, "savedButtonList"), []);
});
test("all-button packs round-trip metadata, UUIDs, both kinds and independent recall without UI preferences", () => {
  const a = studio(), fx = mixed(a), original = call(a, "savedButtonList");
  const before = a.project.revision;
  call(a, "savedExportPack");
  const pack = json(file(a));
  assert.equal(pack.buttons.length, 2);
  assert.equal(pack.buttons[0].payload.id, fx);
  assert.deepEqual(Object.keys(pack).sort(), ["buttons", "format", "schema"]);
  assert.equal(JSON.stringify(pack).includes(a.root), false);
  const remote = folder(a);
  call(a, "savedChooseFolder");
  assert.match(call(a, "savedImportPack")[0], /Imported 2/);
  assert.deepEqual(call(a, "savedButtonList"), original);
  assert.match(call(a, "savedImportPack")[0], /Imported 0 .*Skipped 2/);
  assert.equal(names(remote).length, 3);
  assert.equal(a.project.revision, before);
  const b = studio(a.root);
  call(b, "recallSaved", [original[5]]);
  assert.equal(b.comp.numLayers, 2);
  call(b, "recallSaved", [fx]);
  assert.equal(b.comp.layer(1).fx.numProperties, 1);
});
test("conflicting pack contents get a fresh UUID, preserved on repeated imports", () => {
  const a = studio(), first = mixed(a);
  call(a, "savedExportPack");
  const pack = json(file(a));
  const bytes = fs.readFileSync(path.join(a.disk, first + ".json"));
  pack.buttons[0].payload.effects.children[0].children[0].keys[0].value = 72;
  fs.writeFileSync(file(a), JSON.stringify(pack));
  const [message, copy] = call(a, "savedImportPack");
  assert.match(message, /Imported 1/);
  assert.notEqual(copy, first);
  assert.deepEqual(fs.readFileSync(path.join(a.disk, first + ".json")), bytes);
  assert.equal(json(path.join(a.disk, copy + ".json")).effects.children[0].children[0].keys[0].value, 72);
  assert.match(call(a, "savedImportPack")[0], /Imported 0/);
});
test("invalid last entry, duplicate IDs, wrong schema, unsafe JSON and empty packs leave the target untouched", () => {
  const s = studio();
  mixed(s);
  call(s, "savedExportPack");
  const pack = json(file(s)), root = folder(s);
  call(s, "savedChooseFolder");
  const before = fs.readFileSync(manifest(root));
  const mutations = [
    p => { p.buttons[1].payload.layers[0].groups[0].children[0].value = { type: "unknown" }; },
    p => { p.buttons[1].payload.id = p.buttons[0].payload.id; },
    p => { p.buttons[1].payload.id = "../draft"; },
    p => { p.buttons[1].payload.layers[0].matte = 2; p.buttons[1].payload.layers[1].matte = 1; },
    p => { p.buttons[1].tags = 42; },
    p => { p.buttons[1].legacy = "bad"; },
    p => { p.buttons[0].legacy = "saved.1.2.3"; p.buttons[1].legacy = "saved.1.2.4"; },
    p => { p.schema = 2; }, p => { p.buttons = []; },
  ];
  for (const change of mutations) {
    const data = structuredClone(pack);
    change(data);
    fs.writeFileSync(file(s), JSON.stringify(data));
    assert.equal(s.run("savedImportPack")[0], "error", change.toString());
    assert.deepEqual(names(root), ["library.json"]);
    assert.deepEqual(fs.readFileSync(manifest(root)), before);
  }
  fs.writeFileSync(file(s), '{"constructor":{}}');
  assert.match(s.run("savedImportPack")[1], /Invalid saved button JSON/);
});
test("pack rolls back a failed payload or manifest rename without disturbing older files", () => {
  const s = studio();
  mixed(s);
  call(s, "savedExportPack");
  const pack = json(file(s)), root = folder(s);
  call(s, "savedChooseFolder");
  call(s, "saveLayers");
  const before = names(root), raw = fs.readFileSync(manifest(root));
  for (const failure of [pack.buttons[1].payload.id + ".json", "library.json"]) {
    s.faults.rename = failure;
    assert.equal(s.run("savedImportPack")[0], "error");
    assert.deepEqual(names(root), before);
    assert.deepEqual(fs.readFileSync(manifest(root)), raw);
  }
});
test("a concurrent manifest edit during pack import wins and the local batch is discarded", () => {
  const s = studio();
  mixed(s);
  call(s, "savedExportPack");
  const root = folder(s);
  call(s, "savedChooseFolder");
  const foreign = { schema: 1, buttons: [], migrated: { "saved.1.1": "remote" } };
  s.faults.beforeRename = name => {
    if (name.startsWith("saved.")) fs.writeFileSync(manifest(root), JSON.stringify(foreign));
  };
  assert.match(s.run("savedImportPack")[1], /Library changed/);
  assert.deepEqual(json(manifest(root)), foreign);
  assert.deepEqual(names(root), ["library.json"]);
});
test("cancel, corrupt source or an export inside the library never replaces an existing pack", () => {
  const s = studio();
  assert.match(s.run("savedExportPack")[1], /No saved/);
  const id = mixed(s);
  s.File.saveDialog = () => null;
  s.File.openDialog = () => null;
  assert.equal(call(s, "savedExportPack")[0], "Cancelled.");
  assert.equal(call(s, "savedImportPack")[0], "Cancelled.");
  s.File.saveDialog = () => new s.File(path.join(s.disk, "my-pack.json"));
  assert.match(s.run("savedExportPack")[1], /outside/);
  s.File.saveDialog = () => new s.File(file(s));
  fs.writeFileSync(file(s), "previous pack");
  fs.unlinkSync(path.join(s.disk, id + ".json"));
  assert.match(s.run("savedExportPack")[1], /missing/);
  assert.equal(fs.readFileSync(file(s), "utf8"), "previous pack");
});
test("v2 badge summaries distinguish selection-only FX, 3D, nested comps, separated keys and markers", () => {
  const a = studio();
  mixed(a);
  const rows = call(a, "savedButtonList", [2]);
  assert.deepEqual(rows.slice(0, 3), ["library-v2", a.disk + "/", a.disk + "/"]);
  assert.equal(rows.length, 15);
  assert.deepEqual(JSON.parse(rows[8]), { layers: 0, types: [], fx: 1, keyed: true, threeD: false });
  assert.deepEqual(JSON.parse(rows[14]), { layers: 2, types: ["shape", "text"], fx: 2, keyed: true, threeD: true });
  const b = studio(), sub = new b.CompItem("Precomp"), text = sub.layers.addText();
  text.add("Glow", 9);
  text.property("ADBE Marker").setValueAtTime(1, new MarkerValue("In"));
  b.comp.layers.add(sub);
  call(b, "saveLayers");
  const first = JSON.parse(call(b, "savedButtonList", [2]).at(-1));
  assert.deepEqual(first, { layers: 1, types: ["comp", "text"], fx: 1, keyed: false, threeD: false });
  const pos = text.transform["ADBE Position"];
  pos.dimensionsSeparated = true;
  pos.getSeparationFollower(0).setValueAtTime(2, 3);
  call(b, "saveLayers");
  assert.equal(JSON.parse(call(b, "savedButtonList", [2]).at(-1)).keyed, true);
});
test("old manifests get cached badges without disk edits or rereading every payload on a poll", () => {
  const s = studio();
  mixed(s);
  const old = json(manifest(s.disk));
  old.buttons.forEach(b => delete b.summary);
  const raw = JSON.stringify(old);
  fs.writeFileSync(manifest(s.disk), raw);
  let reads = 0;
  s.faults.onRead = name => { if (path.basename(name).startsWith("saved.")) reads++; };
  const rows = call(s, "savedButtonList", [2]);
  assert.equal(JSON.parse(rows[8]).fx, 1);
  assert.deepEqual(call(s, "savedButtonList", [2]), rows);
  assert.equal(reads, 2);
  assert.equal(fs.readFileSync(manifest(s.disk), "utf8"), raw);
});
test("CEP dialog commands reject every caller-supplied path, numeric argument and unknown action", async () => {
  const s = studio(), calls = [];
  const window = { CATALOG: [], __adobe_cep__: { evalScript(payload, reply) { calls.push(payload); reply("ok"); } } };
  vm.runInNewContext(fs.readFileSync("panel/ui/bridge.js", "utf8"), { window, setTimeout, clearTimeout });
  for (const cmd of ["savedLibraryInfo","savedChooseFolder","savedResetFolder","savedExportPack","savedImportPack"]) {
    await window.AEBridge.run(cmd);
    await assert.rejects(window.AEBridge.run(cmd, ["C:/data"]), /Invalid/);
    await assert.rejects(window.AEBridge.run(cmd, [1]), /Invalid/);
    assert.equal(s.run(cmd, ["injected"])[0], "error");
  }
  assert.equal(calls.length, 5);
  await assert.rejects(window.AEBridge.run("savedButtonList", [3]), /Invalid/);
  await assert.rejects(window.AEBridge.run("savedDeleteFolder"), /Invalid/);
});
test("one-field rename and tag edits preserve the other user's latest field", () => {
  const a = studio(), id = mixed(a), b = studio(a.root);
  call(a, "savedRename", [id, "First", "old", 1]);
  call(b, "savedRename", [id, "stale", "client", 2]);
  assert.deepEqual(call(a, "savedButtonList").slice(3, 5), ["First", "client"]);
  assert.equal(a.run("savedRename", [id, "x", "y", 3])[0], "error");
});
test("unrelated files remain intact, and a missing synced payload blocks a new folder selection", () => {
  const a = studio(), root = folder(a), note = path.join(root,"notes.txt");
  fs.writeFileSync(note, "keep");
  call(a, "savedChooseFolder");
  const id = mixed(a);
  fs.unlinkSync(path.join(root,id + ".json"));
  const b = studio();
  b.faults.folder = root;
  assert.match(b.run("savedChooseFolder")[1],/incomplete/);
  assert.equal(call(b,"savedLibraryInfo")[0],b.disk + "/");
  assert.equal(fs.readFileSync(note,"utf8"),"keep");
});
test("when a peer commits a matching UUID during import, rollback keeps the referenced payload", () => {
  const s = studio();
  mixed(s);
  call(s, "savedExportPack");
  const before = json(manifest(s.disk));
  const root = folder(s);
  call(s, "savedChooseFolder");
  s.faults.beforeRename = name => {
    if (name.startsWith("saved.")) fs.writeFileSync(manifest(root), JSON.stringify(before));
  };
  assert.match(s.run("savedImportPack")[1], /Library changed/);
  assert.deepEqual(json(manifest(root)), before);
  assert.equal(names(root).length, 3);
  assert.equal(s.run("savedExportPack")[0], "ok");
});

test("pack migration respects the same legacy AEP before or after a folder switch, including renumbered items", () => {
  const s = studio(), old = new s.CompItem("Legacy");
  old.layers.addNull();
  old.comment = "AE Tools button v1 layers 123456789 123";
  const [original] = s.handle();
  call(s, "savedExportPack");
  folder(s);
  call(s, "savedChooseFolder");
  const [copy] = s.handle(); // Visible dock migrated an open legacy AEP before Import Pack.
  assert.notEqual(copy, original);
  assert.match(call(s, "savedImportPack")[0], /Imported 0 .*Skipped 1/);
  assert.equal(call(s, "savedButtonList").length, 5);
  folder(s, "Other sync");
  call(s, "savedChooseFolder");
  old.comment = "";
  assert.match(call(s, "savedImportPack")[0], /Imported 1/);
  const reopened = new s.CompItem("Legacy");
  reopened.layers.addNull();
  reopened.comment = "AE Tools button v1 layers 123456789 123";
  s.project.revision++;
  assert.equal(call(s, "savedButtonList").length, 5);
  assert.deepEqual(s.handle(), [original]);
});

test("R3 stack extension preserves AE labels, duplicate types, trim offsets, adjustment flags and legacy responses",()=>{
  const s=studio(),a=s.comp.layers.addShape(),b=s.comp.layers.addShape();
  a.name="Glow";a.label=8;a.inPoint=1;a.outPoint=5;
  b.name="Comp grade";b.label=11;b.adjustmentLayer=true;b.inPoint=2;b.outPoint=3;
  call(s,"saveLayers");
  const read=()=>JSON.parse(call(s,"savedButtonList",[2,1]).at(-1));
  assert.equal(read().stack.length,2);
  assert.deepEqual(read().stack.map(l=>[l.type,l.label,l.name,l.first,l.last]),[["adj",11,"Comp grade",1,2],["shape",8,"Glow",0,4]]);
  assert.equal(JSON.parse(call(s,"savedButtonList",[2]).at(-1)).stack,undefined);
  const old=json(manifest(s.disk));
  old.buttons.forEach(item=>delete item.stack);
  const raw=JSON.stringify(old);fs.writeFileSync(manifest(s.disk),raw);
  assert.equal(read().stack[1].label,8);
  assert.equal(fs.readFileSync(manifest(s.disk),"utf8"),raw);
});
test("R3 pack exchange recreates order, tags and stack previews independently of local appearance overrides",()=>{
  const a=studio(),b=studio();mixed(a);
  a.File.saveDialog=()=>new a.File(file(a));call(a,"savedExportPack");
  b.File.openDialog=()=>new b.File(file(a));call(b,"savedImportPack");
  const read=s=>call(s,"savedButtonList",[2,1]).slice(3);
  assert.deepEqual(read(a),read(b));assert.equal(JSON.parse(read(b).at(-1)).stack.length,2);
});
