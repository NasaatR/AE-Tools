'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const acorn = require('acorn');
const buildTakes = require('../tools/build-takes');

const source = fs.readFileSync(path.join(__dirname, '../scriptui/TakeSwitcher.jsx'), 'utf8');
class FileSource {}
class FootageItem { mainSource = new FileSource(); width = 1080; height = 1920; }
class AVLayer {
  constructor(id, name, opts = {}) {
    Object.assign(this, {
      id, name, enabled: true, solo: false, hasVideo: true, hasAudio: true,
      audioEnabled: false, source: new FootageItem(), inPoint: 1, outPoint: 5, label: 2, locked: false
    }, opts);
    this.source.name = name;
  }
  get index() { return this.comp.stack.indexOf(this) + 1; }
  moveToBeginning() {
    this.comp.stack.splice(this.index - 1, 1);
    this.comp.stack.unshift(this);
  }
  moveBefore(other) {
    const from = this.index - 1;
    this.comp.stack.splice(from, 1);
    const to = this.comp.stack.indexOf(other);
    this.comp.stack.splice(to, 0, this);
  }
}
class CompItem {
  constructor(layers, opts = {}) {
    this.stack = layers || [new AVLayer(1, 'Seedance26'), new AVLayer(2, 'HappyWan'), new AVLayer(3, 'VO', {hasVideo: false, audioEnabled: true})];
    this.stack.forEach(l => l.comp = this);
    this.frameDuration = opts.frameDuration || 1 / 25;
    this.duration = opts.duration || 5;
    this.time = opts.time !== undefined ? opts.time : 3;
    this.name = opts.name || 'Review';
    this.id = opts.id || 100;
  }
  get numLayers() { return this.stack.length; }
  layer(index) { return this.stack[index - 1]; }
}
class Widget {
  constructor(type, text) {
    Object.assign(this, {type, text, items: [], children: [], events: {}, size: {width: 288},
      preferredSize: {}, minimumSize: {}, layout: {layout() {}, resize() {}}});
  }
  add(type, bounds, text, opts) {
    if (type === 'item') {
      const row = {text: bounds, index: this.items.length, subItems: [{}, {}, {}, {}]};
      this.items.push(row);
      return row;
    }
    const child = new Widget(type, text);
    child.opts = opts;
    this.children.push(child);
    return child;
  }
  remove(child) { this.children.splice(this.children.indexOf(child), 1); }
  removeAll() { this.items.length = 0; this.selection = null; }
  addEventListener(key, fn) { this.events[key] = fn; }
  set selection(row) { this.row = row; if (this.onChange) this.onChange(); }
  get selection() { return this.row; }
}
function host(comp, preSettings) {
  const values = new Map(preSettings || []), undo = [];
  const active = comp || new CompItem();
  const app = {
    project: {activeItem: active, revision: 1, numItems: 0},
    beginUndoGroup(name) { undo.push(name); }, endUndoGroup() { undo.push('end'); },
    settings: {
      haveSetting(section, key) { return values.has(section + ':' + key); },
      getSetting(section, key) { return values.get(section + ':' + key); },
      saveSetting(section, key, value) { values.set(section + ':' + key, value); }
    }
  };
  const api = vm.runInNewContext(source, {app, AVLayer, CompItem, FootageItem, FileSource});
  return {api, app, comp: active, undo, values, build: () => api.build(new Widget('panel'), app.settings)};
}

test('Take Switcher loads as ES3, uses Take Switcher title and migrates legacy settings', () => {
  acorn.parse(source, {ecmaVersion: 3, allowReserved: 'never'});
  const {api, app, comp, undo, build} = host(null, [['Mosaic Take Switcher:jump', 'true']]);
  assert.equal(api.settings(app.settings).jump, true);
  // Reset back to defaults for main flow checks
  api.settings(app.settings, api.defaults());
  const w = build(), [, nav, audio, area, , extras, jump, , prefs] = w.children;
  const list = area.children[0];
  assert.equal(list.items.length, 2);
  assert.equal(list.opts.numberOfColumns, 5);
  assert.deepEqual(undo, []);
  list.selection = list.items[1];
  list.events.click();
  assert.deepEqual(undo, ['Take Switcher', 'end']);
  assert.deepEqual(comp.stack.map(l => l.solo), [false, true, true]);
  assert.ok(comp.stack.every(l => l.audioEnabled));
  assert.equal(comp.time, 3);
  list.events.keydown({keyName: 'Down', preventDefault() {}, stopPropagation() {}});
  assert.equal(list.selection.index, 0);
  nav.children[0].onClick();
  list.onDoubleClick();
  assert.equal(comp.layer(1).id, 2);
  assert.equal(comp.layer(1).label, 9);
  nav.children[2].onClick();
  assert.ok(comp.stack.every(l => !l.solo));
  assert.ok(api.scan(comp).every(r => !r.active));
  for (const cb of [extras, jump, audio]) { cb.value = !cb.value; cb.onClick(); }
  const reopened = build();
  assert.deepEqual([2,5,6].map(i => reopened.children[i].value), [false,false,true]);
  const p = api.settings(app.settings);
  p.file = 'no';
  assert.deepEqual(JSON.parse(api.snapshot(p)), {audio:false, keepExtras:false, jump:true});
  comp.layer(1).audioEnabled = false;
  nav.children[1].onClick();
  assert.equal(comp.time, 1);
  assert.equal(comp.layer(1).audioEnabled, false);
  assert.equal(comp.layer(3).solo, false);
  prefs.children[0].onClick();
  assert.deepEqual([2,5,6].map(i => build().children[i].value), [true,true,false]);
  assert.ok(comp.layer(1).audioEnabled);
  area.size.width = 530;
  w.onResize();
  assert.equal(area.children.length, 1);
  assert.equal(area.children[0].items.length, 2);
});

test('Take Switcher groups multi-shot timelines, switches only active slot and keeps all other shots on', () => {
  // Mirrors 02_Kot_Kontrol_24Dec_Full_36s (36s, 24fps, 7 shots x 2 takes + VO)
  const spans = [[0,5],[5,10],[10,15],[15,20],[20,26],[26,31],[31,36]];
  const layers = [];
  let id = 1;
  spans.forEach(([s, e], i) => {
    const hwOff = (i === 0 || i === 1 || i === 4);
    layers.push(new AVLayer(id++, `24Dec S02 F${i+1}_Shot HW_1080p rwy-${126+i}`, {
      inPoint: s, outPoint: e, enabled: !hwOff, audioEnabled: true, label: 9
    }));
    layers.push(new AVLayer(id++, `24Dec S02 F${i+1}_Shot SD25_480 rwy-${119+i}`, {
      inPoint: s, outPoint: e, enabled: true, audioEnabled: true, label: 11
    }));
  });
  layers.push(new AVLayer(99, 'VO_Master', {inPoint: 0, outPoint: 36, hasVideo: false, audioEnabled: true}));

  const comp = new CompItem(layers, {frameDuration: 1 / 24, duration: 36, time: 3 + 20 / 24, name: '02_Kot_Kontrol_24Dec_Full_36s'});
  const {api, undo} = host(comp);

  const rows = api.scan(comp);
  assert.equal(rows.length, 14);
  assert.equal(rows.slots.length, 7);
  // Engine detection handles HW_1080p and SD25_480 (underscore/digit after HW/SD)
  assert.equal(rows[0].engine, 'HappyWan');
  assert.equal(rows[1].engine, 'Seedance');
  // Initial active detection (no solos yet) mirrors visible eyeballs: L2, L4, L5, L7, L10, L11, L13
  assert.deepEqual(Array.from(rows).filter(r => r.active).map(r => r.id), [2, 4, 5, 7, 10, 11, 13]);
  // Playhead at 0:00:03:20 -> Slot 0; at 5.0s -> Slot 1; at 35.95s -> Slot 6
  assert.equal(api.slotAtTime(rows.slots, comp.time, 36, 1 / 24), 0);
  assert.equal(api.slotAtTime(rows.slots, 5.0, 36, 1 / 24), 1);
  assert.equal(api.slotAtTime(rows.slots, 35.95, 36, 1 / 24), 6);

  // Switch Slot 0 to Layer 1 (HW_1080p): ONLY Slot 0 changes, Slots 1..6 + VO stay ON!
  api.apply(comp, 1, 'solo', api.defaults());
  assert.deepEqual(undo, ['Take Switcher', 'end']);
  assert.deepEqual(comp.stack.filter(l => l.solo).map(l => l.id), [1, 4, 5, 7, 10, 11, 13, 99]);
  assert.equal(comp.layer(1).enabled, true);
  // Untouched disabled takes in other slots keep their eyeball intact until chosen
  assert.equal(comp.layer(3).enabled, false);
  assert.equal(comp.layer(9).enabled, false);
  assert.equal(comp.time, 3 + 20 / 24);

  // Step within playhead slot (Slot 0) cycles strictly between L1 and L2!
  const nextTake = api.step(api.scan(comp), 1, comp.time, 36, 1 / 24);
  assert.equal(nextTake.id, 2);

  // Switch Slot 1 (5s-10s) to Layer 3 (HW_1080p) with jump=true: Slot 0 stays L1, Slot 2..6 stay ON!
  api.apply(comp, 3, 'solo', {...api.defaults(), jump: true});
  assert.deepEqual(comp.stack.filter(l => l.solo).map(l => l.id), [1, 3, 5, 7, 10, 11, 13, 99]);
  assert.equal(comp.time, 5);

  // Promote Layer 4 (SD25) in Slot 1: moves to TOP OF SLOT 1 (index 3), NOT layer 1!
  api.apply(comp, 4, 'top', api.defaults());
  assert.equal(comp.layer(1).id, 1); // Shot 1 untouched at top
  assert.equal(comp.layer(3).id, 4); // Layer 4 promoted above Layer 3 inside Shot 2!
  assert.equal(comp.layer(3).label, 9);
  assert.deepEqual(comp.stack.filter(l => l.solo).map(l => l.id), [1, 4, 5, 7, 10, 11, 13, 99]);

  // Clicking already-active take with jump=true seeks WITHOUT opening an empty Undo group
  const undoCountBefore = undo.length;
  api.apply(comp, 10, 'solo', {...api.defaults(), jump: true});
  assert.equal(comp.time, 20);
  assert.equal(undo.length, undoCountBefore);
});

test('Take Switcher separates crossfades and full-comp reference tracks from shot slots', () => {
  const layers = [
    new AVLayer(1, 'S1_HW', {inPoint: 0, outPoint: 5.5, audioEnabled: true}),
    new AVLayer(2, 'S1_SD', {inPoint: 0, outPoint: 5.4, audioEnabled: true}),
    new AVLayer(3, 'S2_HW', {inPoint: 5.0, outPoint: 10.0, audioEnabled: true}),
    new AVLayer(4, 'S2_SD', {inPoint: 5.0, outPoint: 10.0, audioEnabled: true}),
    new AVLayer(5, 'S3_HW', {inPoint: 10.0, outPoint: 15.0, audioEnabled: true}),
    new AVLayer(6, 'Full_Boardomatic', {inPoint: 0, outPoint: 15.0, enabled: false, audioEnabled: true}),
  ];
  const comp = new CompItem(layers, {frameDuration: 1 / 24, duration: 15, time: 2});
  const {api} = host(comp);
  const rows = api.scan(comp);
  // 3 shots + 1 full-comp track = 4 separate slots (crossfade 0.5s does NOT merge S1 & S2; 15s ref does NOT corrupt S1)
  assert.equal(rows.slots.length, 4);
  // At t=2, slotAtTime prefers multi-take 5.5s Shot 1 over 15s single-take Boardomatic!
  const sIdx = api.slotAtTime(rows.slots, 2, 15, 1 / 24);
  assert.deepEqual(Array.from(rows.slots[sIdx].rows).map(r => r.id), [1, 2]);
  // Switching S1 keeps disabled Boardomatic OFF (does not force it on) while keeping S2 & S3 ON!
  api.apply(comp, 2, 'solo', api.defaults());
  assert.deepEqual(comp.stack.filter(l => l.solo).map(l => l.id), [2, 3, 5]);
  assert.equal(comp.layer(6).enabled, false);
});

test('Take Switcher built CEP bridge exposes TakeSwitcher.run, playhead tracking and op 8 seek', () => {
  const dir = buildTakes();
  const hostCode = fs.readFileSync(path.join(dir, 'host.jsx'), 'utf8');
  acorn.parse(hostCode, {ecmaVersion: 3, allowReserved: 'never'});
  const layers = [
    new AVLayer(1, 'F1_HW_1080p', {inPoint: 0, outPoint: 5, enabled: false, audioEnabled: true, label: 9}),
    new AVLayer(2, 'F1_SD25_480', {inPoint: 0, outPoint: 5, enabled: true, audioEnabled: true, label: 11}),
    new AVLayer(3, 'F2_HW_1080p', {inPoint: 5, outPoint: 10, enabled: true, audioEnabled: true, label: 9}),
    new AVLayer(4, 'F2_SD25_480', {inPoint: 5, outPoint: 10, enabled: true, audioEnabled: true, label: 11}),
  ];
  const comp = new CompItem(layers, {frameDuration: 1 / 24, duration: 10, time: 2, name: 'Edit'});
  const app = {
    project: {activeItem: comp, revision: 1, numItems: 0},
    beginUndoGroup() {}, endUndoGroup() {},
    settings: {haveSetting() { return false; }, getSetting() {}, saveSetting() {}}
  };
  const ctx = {app, AVLayer, CompItem, FootageItem, FileSource};
  vm.runInNewContext(hostCode, ctx);
  const first = ctx.TakeSwitcher.run(0, 0, 0, 5).split('|');
  assert.equal(first.length, 8);
  const ticket = Number(first[0]);
  assert.equal(Number(first[4]), 2);
  assert.equal(Number(first[5]), 10);
  assert.equal(Number(first[6]), 24);
  // Unchanged poll returns "="
  assert.equal(ctx.TakeSwitcher.run(6, ticket, 0, 5), '=');
  // Moving playhead WITHOUT revision bump wakes poll immediately!
  comp.time = 7;
  const moved = ctx.TakeSwitcher.run(6, ticket, 0, 5).split('|');
  assert.equal(Number(moved[4]), 7);
  // Op 8 seeks playhead snapped to frame
  const sought = ctx.TakeSwitcher.run(8, ticket, 5000, 0).split('|');
  assert.equal(Number(sought[4]), 5);
  assert.equal(comp.time, 5);
});

test('Take Switcher ignores stale selection and closes one undo group on host failure', () => {
  const {api, app, comp, undo, build} = host();
  const w = build();
  app.project.activeItem = new CompItem();
  w.children[3].children[0].selection = w.children[3].children[0].items[1];
  assert.deepEqual(undo, []);
  const l = comp.layer(2);
  l.locked = true;
  l.moveToBeginning = () => { throw Error('reorder blocked'); };
  assert.throws(() => api.apply(comp, 2, 'top', api.defaults()), /reorder blocked/);
  assert.equal(l.locked, true);
  assert.deepEqual(undo, ['Take Switcher', 'end']);
});

test('TS-1 & TS-3: shorter take coalesces under full-comp ref and two-shot ref never collapses slots', () => {
  // TS-1: 2s take inside 5s Shot 1 + Shots 2 & 3 + 15s full-comp boardomatic -> 4 slots (not 5!)
  const layersTs1 = [
    new AVLayer(1, 'S1_HW_5s', {inPoint: 0, outPoint: 5, audioEnabled: true}),
    new AVLayer(2, 'S1_SD_2s', {inPoint: 0, outPoint: 2, audioEnabled: true}),
    new AVLayer(3, 'S2_HW_5s', {inPoint: 5, outPoint: 10, audioEnabled: true}),
    new AVLayer(4, 'S3_HW_5s', {inPoint: 10, outPoint: 15, audioEnabled: true}),
    new AVLayer(5, 'Full_Boardomatic_15s', {inPoint: 0, outPoint: 15, enabled: false, audioEnabled: true}),
  ];
  const compTs1 = new CompItem(layersTs1, {frameDuration: 1 / 24, duration: 15, time: 1});
  const rowsTs1 = host(compTs1).api.scan(compTs1);
  assert.equal(rowsTs1.slots.length, 4);
  const s1Slot = rowsTs1.slots.find(s => s.rows.some(r => r.id === 1));
  assert.deepEqual(Array.from(s1Slot.rows).map(r => r.id), [1, 2]);

  // TS-3: Two 5s shots [0,5], [5,10] + 10s reference [0,10] -> 3 separate slots (never collapses into 1!)
  const layersTs3 = [
    new AVLayer(1, 'Shot1_5s', {inPoint: 0, outPoint: 5, audioEnabled: true}),
    new AVLayer(2, 'Shot2_5s', {inPoint: 5, outPoint: 10, audioEnabled: true}),
    new AVLayer(3, 'Ref_10s', {inPoint: 0, outPoint: 10, enabled: false, audioEnabled: true}),
  ];
  const compTs3 = new CompItem(layersTs3, {frameDuration: 1 / 24, duration: 10, time: 2});
  const rowsTs3 = host(compTs3).api.scan(compTs3);
  assert.equal(rowsTs3.slots.length, 3);
  assert.deepEqual(Array.from(rowsTs3.slots).map(s => Array.from(s.rows).map(r => r.id)), [[1], [3], [2]]);

  // TS-3 with crossfade [0,5.4], [5,10] + 10s ref [0,10] -> 3 separate slots
  const layersCross = [
    new AVLayer(1, 'Shot1_XF', {inPoint: 0, outPoint: 5.4, audioEnabled: true}),
    new AVLayer(2, 'Shot2_XF', {inPoint: 5.0, outPoint: 10.0, audioEnabled: true}),
    new AVLayer(3, 'Ref_10s', {inPoint: 0, outPoint: 10.0, enabled: false, audioEnabled: true}),
  ];
  const compCross = new CompItem(layersCross, {frameDuration: 1 / 24, duration: 10, time: 2});
  assert.equal(host(compCross).api.scan(compCross).slots.length, 3);

  // Legitimate single-shot overlapping shorter takes [0,5], [0,3], [0,2] STILL merge into 1 slot
  const layersSingle = [
    new AVLayer(1, 'Take_5s', {inPoint: 0, outPoint: 5, audioEnabled: true}),
    new AVLayer(2, 'Take_3s', {inPoint: 0, outPoint: 3, audioEnabled: true}),
    new AVLayer(3, 'Take_2s', {inPoint: 0, outPoint: 2, audioEnabled: true}),
  ];
  const compSingle = new CompItem(layersSingle, {frameDuration: 1 / 24, duration: 5, time: 1});
  const rowsSingle = host(compSingle).api.scan(compSingle);
  assert.equal(rowsSingle.slots.length, 1);
  assert.deepEqual(Array.from(rowsSingle.slots[0].rows).map(r => r.id), [1, 2, 3]);
});

test('TS-2: ScriptUI save does not force solo on non-solo multi-shot comp when toggling keepExtras', () => {
  const layers = [
    new AVLayer(1, 'S1_HW', {inPoint: 0, outPoint: 5, enabled: false, audioEnabled: true}),
    new AVLayer(2, 'S1_SD', {inPoint: 0, outPoint: 5, enabled: true, audioEnabled: true}),
    new AVLayer(3, 'S2_HW', {inPoint: 5, outPoint: 10, enabled: true, audioEnabled: true}),
    new AVLayer(4, 'S2_SD', {inPoint: 5, outPoint: 10, enabled: true, audioEnabled: true}),
    new AVLayer(5, 'VO', {inPoint: 0, outPoint: 10, hasVideo: false, audioEnabled: true}),
  ];
  const comp = new CompItem(layers, {frameDuration: 1 / 24, duration: 10, time: 2});
  const {undo, build} = host(comp);
  const w = build(), [, , , area, , extras] = w.children;
  const list = area.children[0];
  // Eye-inferred active row is selected, yet ZERO layers are soloed
  assert.ok(list.selection);
  assert.ok(comp.stack.every(l => !l.solo));
  // Toggling keepExtras MUST NOT turn Solo ON across the comp
  extras.value = !extras.value;
  extras.onClick();
  assert.ok(comp.stack.every(l => !l.solo));
  assert.deepEqual(undo, []);
  // Once a take IS actually soloed, toggling keepExtras updates VO solo normally
  list.selection = list.items[0];
  list.events.click();
  assert.equal(comp.layer(1).solo, true);
  assert.equal(comp.layer(5).solo, false);
  extras.value = true;
  extras.onClick();
  assert.equal(comp.layer(5).solo, true);
});
