'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const acorn = require('acorn');

const source = fs.readFileSync(path.join(__dirname, '../scriptui/Mosaic_TakeSwitcher.jsx'), 'utf8');
class FileSource {}
class FootageItem { mainSource = new FileSource(); }
class AVLayer {
  constructor(id, name) {
    Object.assign(this, {id, name, enabled: true, solo: false, hasVideo: true, hasAudio: true,
      audioEnabled: false, source: new FootageItem(), inPoint: 1, outPoint: 5, label: 2});
    this.source.name = name;
  }
  get index() { return this.comp.stack.indexOf(this) + 1; }
  moveToBeginning() {
    this.comp.stack.splice(this.index - 1, 1);
    this.comp.stack.unshift(this);
  }
}
class CompItem {
  constructor() {
    this.stack = [new AVLayer(1, 'Seedance26'), new AVLayer(2, 'HappyWan'), new AVLayer(3, 'VO')];
    this.stack.forEach(l => l.comp = this);
    this.stack[2].hasVideo = false;
    this.stack[2].audioEnabled = true;
    this.frameDuration = 1/25;
    this.duration = 5;
    this.time = 3;
    this.name = 'Review';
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
function host() {
  const values = new Map(), undo = [], comp = new CompItem();
  const app = {
    project: {activeItem: comp},
    beginUndoGroup(name) { undo.push(name); }, endUndoGroup() { undo.push('end'); },
    settings: {
      haveSetting(section, key) { return values.has(key); },
      getSetting(section, key) { return values.get(key); },
      saveSetting(section, key, value) { values.set(key, value); }
    }
  };
  const api = vm.runInNewContext(source, {app, AVLayer, CompItem, FootageItem, FileSource});
  return {api, app, comp, undo, build: () => api.build(new Widget('panel'), app.settings)};
}

test('Take Switcher loads as ES3, dispatches controls and reopens only allowlisted preferences', () => {
  acorn.parse(source, {ecmaVersion: 3, allowReserved: 'never'});
  const {api, app, comp, undo, build} = host();
  const w = build(), [, nav, audio, area, , extras, jump, , prefs] = w.children;
  const list = area.children[0];
  assert.equal(list.items.length, 2);
  assert.equal(list.opts.numberOfColumns, 5);
  assert.deepEqual(undo, []);
  list.selection = list.items[1];
  list.events.click();
  assert.deepEqual(undo, ['Mosaic Take Switcher', 'end']);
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
  assert.deepEqual(undo, ['Mosaic Take Switcher', 'end']);
});
