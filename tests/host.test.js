const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { checkES3 } = require("../tools/build");
const catalog = require("../panel/catalog.json");
const code = fs.readFileSync("build/panel/host.jsx", "utf8"),
  expr = fs.readFileSync("host/expressions/reveal.js", "utf8");
class CompItem {}
class AVLayer {}
class FileSource {}
class FootageItem {}
class FolderItem {
  constructor(name) {
    this.name=name; this.children=[];
    this.items={addFolder:name=>{
      const f=new FolderItem(name);let current=this;this.children.push(f);
      Object.defineProperty(f,"parentFolder",{get:()=>current,set(dest){
        current.children.splice(current.children.indexOf(f),1);current=dest;dest.children.push(f);
      }});return f;
    }};
  }
  get numItems(){return this.children.length;}
  item(i){return this.children[i-1];}
}
function session(layers = []) {
  const comp = Object.assign(new CompItem(), {
    duration: 10,
    workAreaStart: 0,
    workAreaDuration: 10,
    frameDuration: 1 / 25,
    selectedLayers: layers,
    numLayers: layers.length,
    layer: (i) => layers[i - 1],
  });
  const counts = { open: 0, close: 0 };
  const app = {
    project: { activeItem: comp },
    beginUndoGroup() {
      counts.open++;
    },
    endUndoGroup() {
      counts.close++;
    },
  };
  const api = vm.runInNewContext(code + "\nAETools;", {
    app,
    CompItem,
    AVLayer,
    FolderItem,
    FileSource, FootageItem,
    MarkerValue: class { constructor(comment) { this.comment = comment; } setParameters(v){this.params=v;} getParameters(){return this.params||{};} },
    PropertyType: { PROPERTY: 1 },
    AutoOrientType: { NO_AUTO_ORIENT: 0 },
  });
  return {
    comp,
    app,
    counts,
    run: (id, args = "") =>
      api.run(id, args).split("|").map(decodeURIComponent),
  };
}
function layer(index, a, b) {
  return { index, inPoint: a, outPoint: b, startTime: a, stretch: 100 };
}
test("strict grammar rejects reserved identifiers and unquoted ES3 property forms", () => {
  for (const s of [
    "var protected = 1",
    "var const = 1",
    "var class = 1",
    "var abstract = 1",
    "debugger;",
    "var a={get x(){return 1;}}",
    "var a={default:1}",
    "a.class",
    "let x=3",
    "(x)=>x",
    "a.forEach(fn)",
    "a.map(fn)",
    "a.trim()",
    "Object.keys(a)",
    "JSON.stringify(a)",
    "Date.now()",
    "Number.isFinite(1)",
    "Number.isNaN(1)",
    "console.log(1)",
    "Object.is(1, 1)",
  ])
    assert.throws(() => checkES3(s, "test"));
  checkES3(
    "var protectedRegion = {'default': 1, keys: 2}; protectedRegion['default'] + protectedRegion.keys; isFinite(1); isNaN(1);",
    "test",
  );
});
test("every catalog ID has a host handler and exported JS payload stays ES3", () => {
  const s = session();
  for (const t of catalog) {
    const args = (t.params || []).filter(p=>!p.creationOnly).map((p) => p.default).join(",");
    checkES3("AETools.run('" + t.id + "','" + args + "')", "bridge");
    assert.doesNotMatch(
      s.run(t.id, args).join("|"),
      /Unknown command|Invalid parameter count/,
    );
  }
  assert.equal(s.run("constructor")[0], "error");
  assert.equal(s.run("anchor", "9")[0], "error");
  assert.equal(s.counts.open, 0);
});
test("batch preflights last target before its first write", () => {
  const ls = [layer(1, 0, 10), layer(2, 1, 9)];
  const s = session(ls);
  ls[1].locked=true;
  assert.equal(s.run("trimBelow")[0], "error");
  assert.equal(s.counts.open, 0);
  assert.equal(ls[0].inPoint, 0);
});
test("consecutive selected layers read original neighbor spans", () => {
  const ls = [layer(1, 0, 10), layer(2, 1, 8), layer(3, 2, 7)],
    s = session(ls);
  s.comp.selectedLayers = ls.slice(0, 2);
  assert.equal(s.run("trimBelow")[0], "ok");
  assert.deepEqual(
    ls.map((l) => [l.inPoint, l.outPoint]),
    [
      [1, 8],
      [2, 7],
      [2, 7],
    ],
  );
  assert.deepEqual(s.counts, { open: 1, close: 1 });
});
test("primary host error survives cleanup failure and reports attempted work", () => {
  const ls = [layer(1, 0, 8), layer(2, 2, 5)],
    s = session(ls);
  s.comp.selectedLayers = [ls[0]];
  Object.defineProperty(ls[0], "inPoint", {
    get: () => 0,
    set() {
      throw Error("write failed");
    },
  });
  s.app.endUndoGroup = () => {
    throw Error("cleanup failed");
  };
  const r = s.run("trimBelow");
  assert.match(r[1], /write failed/);
  assert.equal(r[4], "1");
  assert.match(r[5], /cleanup failed/);
});
test("trim to last visible key, including a single-key layer", () => {
  const l = layer(1, 0, 4),
    s = session([l]);
  l.selectedProperties = [];
  const keyed = { propertyType: 1, matchName: "ADBE Position", numKeys: 1, keyTime: () => 1.01 };
  l.numProperties = 0;
  l.property = name => name === "ADBE Transform Group"
    ? {numProperties: 1, property: () => keyed} : null;
  assert.equal(s.run("trimKeys")[0], "ok");
  assert.equal(l.inPoint, 1);
  assert.equal(l.outPoint, 1.04);
});
test("work area clips to comp bounds, repeat is a no-op", () => {
  const s = session([layer(1, -1, 3), layer(2, 4, 8)]);
  s.run("workArea");
  s.run("workArea");
  assert.equal(s.comp.workAreaStart, 0);
  assert.equal(s.comp.workAreaDuration, 8);
  assert.equal(s.counts.open, 1);
});
test("source wrapper keeps outer layer and source metadata", () => {
  class FootageItem {}
  const src = Object.assign(new FootageItem(), {
    name: "video",
    width: 1080,
    height: 1920,
    pixelAspect: 1.5,
    duration: 3,
    frameRate: 24000 / 1001,
    hasVideo: true,
    mainSource: { isStill: false },
  });
  const l = Object.assign(new AVLayer(), layer(1, 1, 2), {
    name: "shot",
    source: src,
    replaceSource(x) {
      this.source = x;
    },
  });
  let dims;
  const inner = { label: 14, layers: { add: () => ({}) } };
  const comp = Object.assign(new CompItem(), { selectedLayers: [l] });
  const app = {
    project: {
      activeItem: comp, rootFolder:new FolderItem("root"),
      items: {
        addComp: (...args) => {
          dims = args;
          return inner;
        },
      },
    },
    beginUndoGroup() {},
    endUndoGroup() {},
  };
  const api = vm.runInNewContext(code + "\nAETools;", {
    app,
    CompItem,
    AVLayer,
    FootageItem,FolderItem,
  });
  assert.equal(api.run("sourceComp", "").split("|")[0], "ok");
  assert.deepEqual(dims.slice(1), [1080, 1920, 1.5, 3, 24000 / 1001]);
  assert.equal(l.source, inner);
  assert.equal(inner.parentFolder.name,"03 PRE COMPS");
  assert.equal(l.label,14);
  l.source=src; l.label=6;
  assert.equal(api.run("sourceComp","1").split("|")[0],"ok");
  assert.equal(l.label,6);
  l.source=src;
  assert.equal(api.run("sourceComp","10").split("|")[0],"ok");
  assert.deepEqual([inner.label,l.label],[9,9]);
  assert.equal(l.inPoint, 1);
  assert.equal(l.outPoint, 2);
});
function sample(t, fd, m, exit, ip = 1, op = 4) {
  return vm.runInNewContext(expr, {
    time: t,
    thisComp: { frameDuration: fd },
    thisLayer: {
      marker: {
        key(n) {
          if (!(n in m)) throw Error("missing");
          return { time: m[n] };
        },
      },
    },
    introFrames: 12,
    withExit: exit,
    exitFrames: 8,
    inPoint: ip,
    outPoint: op,
  });
}
test("expression reaches exact named endpoints across FPS and shifted markers", () => {
  for (const fps of [24000 / 1001, 25, 30000 / 1001, 60]) {
    const fd = 1 / fps,
      m = {
        "In": 2,
        "Out": 3,

      };
    for (const [t, v] of [
      [0, 0],
      [1, 0],
      [1.5, 50],
      [2, 100],
      [2.5, 100],
      [3, 100],
      [(3 + 4 - fd) / 2, 50],
      [4 - fd, 0],
      [4, 0],
    ])
      assert.ok(Math.abs(sample(t, fd, m, 1) - v) < 1e-8);
    m["In"] = 1.5;
    assert.equal(sample(1.5, fd, m, 0), 100);
    assert.equal(sample(1 + 12 * fd, fd, {}, 0), 100);
    assert.equal(sample(4 - fd, fd, {}, 1), 0);
    m.Out = 1.1;
    assert.ok(Number.isFinite(sample(1.5, fd, m, 1)));
  }
});
test("marker collisions refuse entire command before animator creation", () => {
  const s = session();
  const l = Object.assign(layer(1, 0, 2), {
    property(name) {
      return name === "ADBE Marker"
        ? {
            numKeys: 1,
            keyTime: () => 12 / 25,
            keyValue: () => ({ comment: "Editorial beat" }),
          }
        : {
            property: () => ({ numProperties: 0, canAddProperty: () => true }),
          };
    },
  });
  s.comp.selectedLayers = [l];
  assert.match(s.run("textReveal", "12,0,12")[1], /conflicts/);
  assert.equal(s.counts.open, 0);
});
test("folder template is idempotent and ambiguous sibling names block it", () => {
  const s=session(), root=new FolderItem("root");
  s.app.project.rootFolder=root;
  assert.equal(s.run("folders")[0],"ok");
  assert.equal(s.run("folders")[0],"ok");
  assert.deepEqual(root.children.map(f=>f.name),["01 RENDER","02 COMPS","07 BIN"]);
  assert.deepEqual(root.item(2).children.map(f=>f.name),["03 PRE COMPS"]);
  assert.deepEqual(root.item(3).children.map(f=>f.name),["04 VIDEO","05 AUDIO","06 STILLS"]);
  assert.equal(s.counts.open,1);
  root.item(3).children.push({name:"04 VIDEO"});
  assert.match(s.run("folders")[1], /ambiguous/);
  assert.equal(s.counts.open, 1);
});

test("anchor compensation preserves image under rotation and negative scale", () => {
  const l = Object.assign(layer(1, 0, 3), { matchName: "ADBE Vector Layer", autoOrient: {valueOf: () => 0} });
  const properties = {};
  for (const [name, value] of Object.entries({
    "ADBE Position": [100, 200],
    "ADBE Anchor Point": [0, 0],
    "ADBE Scale": [-200, 50],
    "ADBE Rotate Z": 90,
  })) {
    properties[name] = {
      value,
      setValue(next) {
        this.value = Array.from(next);
      },
    };
  }
  l.property = () => ({ property: (name) => properties[name] });
  l.sourceRectAtTime = () => ({ left: -5, top: 2, width: 20, height: 8 });
  const s = session([l]);
  assert.equal(s.run("anchor", "8")[0], "ok");
  assert.deepEqual(properties["ADBE Anchor Point"].value, [15, 10]);
  assert.deepEqual(properties["ADBE Position"].value, [95, 170]);
});

test("text application writes a new animator and exact markers only, then refuses a repeat", () => {
  const s = session(),
    values = [],
    animators = [];
  const marker = {
    get numKeys() {
      return values.length;
    },
    keyTime: (i) => values[i - 1][0],
    keyValue: (i) => values[i - 1][1],
    setValueAtTime(t, val) {
      values.push([t, val]);
    },
  };
  const start = { canSetExpression: true, expressionEnabled: true };
  const selector = {
    property: (name) => {
      assert.equal(name, "ADBE Text Percent Start");
      return start;
    },
  };
  const selectors = {
    numProperties: 0,
    addProperty: (name) => {
      assert.equal(name, "ADBE Text Selector");
      return selector;
    },
  };
  const animatorProps = {
    addProperty: (name) => {
      assert.equal(name, "ADBE Text Opacity");
      return { setValue: (v) => assert.equal(v, 0) };
    },
  };
  const anims = {
    get numProperties() {
      return animators.length;
    },
    canAddProperty: () => true,
    property: (i) => animators[i - 1],
    addProperty() {
      const a = {
        propertyIndex: 1,
        property: (name) =>
          name === "ADBE Text Selectors" ? selectors : animatorProps,
      };
      animators.push(a);
      return a;
    },
  };
  s.comp.selectedLayers = [
    Object.assign(layer(1, 1, 4), {
      property(name) {
        if (name === "ADBE Marker") return marker;
        assert.equal(name, "ADBE Text Properties");
        return {
          property: (name) => {
            assert.equal(name, "ADBE Text Animators");
            return anims;
          },
        };
      },
    }),
  ];
  assert.equal(s.run("textReveal", "12,1,8")[0], "ok");
  assert.deepEqual(
    values.map((v) => v[0]),
    [1.48, 3.64],
  );
  assert.deepEqual(values.map(v => v[1].comment), ["In","Out"]);
  assert.match(start.expression, /withExit = 1/);
  assert.match(s.run("textReveal", "12,1,8")[1], /already exists/);
  assert.equal(s.counts.open, 1);
});

test("trim comp activates the viewer and dispatches once on localized AE", () => {
  const s = session();
  s.app.isoLanguage = "ru_RU";
  s.comp.workAreaStart = 1;
  s.comp.workAreaDuration = 3;
  let focused = false, calls = 0;
  s.comp.openInViewer = () => ({setActive() { focused = true; }});
  s.app.executeCommand = id => {
    assert.equal(id, 2360);
    assert.ok(focused);
    s.comp.duration = 3;
    calls++;
  };
  assert.equal(s.run("trimComp")[0], "ok");
  assert.equal(calls, 1);
});
test("parent accepts shape layers with keyed transforms and creates one green controller", () => {
  const targets = [1, 2].map(i => Object.assign(layer(i, 0, 4), {
    name: "Shape " + i, hasVideo: true, parent: null, matchName: "ADBE Vector Layer",
    sourceRectAtTime: () => ({left: 10, top: 5, width: 20, height: 30}),
    property: () => ({property: () => ({isTimeVarying: true, value: [0, 0]})})
  }));
  const s = session(targets);
  const position = {
    expressionEnabled: true,
    valueAtTime() {
      assert.match(this.expression, /layer\(2\)\.toWorld\(\[20,20,0\]\)/);
      assert.match(this.expression, /layer\(3\)\.toWorld/);
      return [140, 220];
    },
    setValue(v) { this.value = v; }
  };
  const control = {moveBefore(top) { this.above = top; }, property: () => ({property: () => position})};
  targets[0].inPoint = 2; targets[1].inPoint = 1; targets[1].outPoint = 7;
  let created = 0;
  s.comp.layers = {addNull() { created++; targets.forEach(l => l.index++); return control; }};
  assert.equal(s.run("parent", "0")[0], "ok");
  assert.equal(created, 1);
  assert.equal(control.above, targets[0]);
  assert.deepEqual([control.inPoint,control.outPoint], [1,7]);
  assert.equal(control.label, 9);
  assert.deepEqual(position.value, [140, 220]);
  assert.ok(targets.every(l => l.parent === control));
});

test("anchor translates keyed separated axes without collapsing their key times", () => {
  const values = [[0, 40], [15, 30]];
  const position = {dimensionsSeparated: true, getSeparationFollower(axis) {
    return {numKeys: 2, keyValue: k => values[axis][k - 1], setValueAtKey(k, v) { values[axis][k - 1] = v; }};
  }};
  const anchor = {value: [0, 0], setValue(v) { this.value = Array.from(v); }};
  const transform = {property: n => ({
    "ADBE Position": position, "ADBE Anchor Point": anchor, "ADBE Scale": {value:[100, 100]},
    "ADBE Rotate Z": {value:0}
  })[n]};
  const shape = Object.assign(layer(1, 0, 4), {matchName: "ADBE Vector Layer",
    property: n => n === "ADBE Transform Group" ? transform : null,
    sourceRectAtTime: () => ({left: 0, top: 0, width: 20, height: 10})});
  assert.equal(session([shape]).run("anchor","4")[0], "ok");
  assert.deepEqual(anchor.value, [10,5]);
  assert.deepEqual(values, [[10,50],[20,35]]);
});
test("trim scans nested shape keys, ignores markers and skips unkeyed layers", () => {
  const shape = layer(1, 0, 8), empty = layer(2, 1, 8);
  const keyed = {propertyType:1, matchName:"ADBE Vector Shape", numKeys:2, keyTime:k=>k === 1 ? 2 : 3};
  const group = child => ({numProperties:1, property:()=>child});
  const contents = group(group(keyed));
  shape.numProperties = 1;
  shape.property = n => n === 1 ? {matchName:"ADBE Marker", propertyType:1, numKeys:2, keyTime:()=>6}
    : n === "ADBE Root Vectors Group" ? contents : null;
  empty.numProperties = 0;
  empty.property = () => null;
  assert.equal(session([shape,empty]).run("trimKeys")[0],"ok");
  assert.deepEqual([shape.inPoint,shape.outPoint,empty.inPoint,empty.outPoint], [2,3.04,1,8]);
});

test("trim above uses original neighboring spans and reports a missing neighbor", () => {
  const layers=[layer(1,2,6),layer(2,0,8),layer(3,0,10)], s=session(layers);
  s.comp.selectedLayers=layers.slice(1);
  assert.equal(s.run("trimAbove")[0],"ok");
  assert.deepEqual(layers.map(l=>[l.inPoint,l.outPoint]), [[2,6],[2,6],[0,8]]);
  s.comp.selectedLayers=layers;
  assert.match(s.run("trimAbove")[1],/1 without a neighbor/);
  s.comp.selectedLayers=[layers[0]];
  assert.equal(s.run("trimAbove")[0],"error");
  assert.equal(s.counts.open,2);
});

test("root sorting uses all comp references, shortest depth, media kinds and leaves foldered items alone",()=>{
  const s=session(), root=new FolderItem("root"), artist=root.items.addFolder("Shots"), all=[];
  function item(instance,name,parent) {
    let current=parent;
    Object.defineProperty(instance,"parentFolder",{get:()=>current,set(folder){
      current.children.splice(current.children.indexOf(instance),1);current=folder;folder.children.push(instance);
    }});
    instance.name=name;instance.id=all.length+1;all.push(instance);parent.children.push(instance);return instance;
  }
  function comp(name,parent=root) {
    const layers=[];
    const c=Object.assign(new CompItem(),{layers,layer(i){return layers[i-1];}});
    Object.defineProperty(c,"numLayers",{get:()=>layers.length});
    return item(c,name,parent);
  }
  const master=comp("Final"),nested=comp("Sequence"),deep=comp("Title"),shared=comp("Shared"),old=comp("Custom master",artist),fromOld=comp("Inside custom");
  master.layers.push({source:nested},{source:shared});nested.layers.push({source:deep},{source:shared});old.layers.push({source:fromOld});
  function footage(name,video,audio,src,parent=root) {
    return item(Object.assign(new FootageItem(),{hasVideo:video,hasAudio:audio,mainSource:src}),name,parent);
  }
  const still=footage("Picture",true,false,Object.assign(new FileSource(),{isStill:true}));
  const clip=footage("Sequence",true,false,Object.assign(new FileSource(),{isStill:false}));
  const audio=footage("Music",false,true,new FileSource()), solid=footage("Solid",true,false,{isStill:true});
  const untouched=footage("Already placed",true,true,new FileSource(),artist);
  Object.defineProperties(s.app.project,{numItems:{get:()=>all.length},item:{value:i=>all[i-1]},rootFolder:{value:root}});
  assert.equal(s.run("sortItems")[0],"ok");
  assert.deepEqual([master,nested,deep,shared,fromOld,old,still,clip,audio,solid,untouched].map(x=>x.parentFolder.name),
    ["01 RENDER","02 COMPS","03 PRE COMPS","02 COMPS","02 COMPS","Shots","06 STILLS","04 VIDEO","05 AUDIO","07 BIN","Shots"]);
  assert.equal(artist.parentFolder.name,"07 BIN");
  assert.equal(s.run("sortItems")[1],"Already up to date.");
});
test("center both axes with offset source bounds, transformed selected parent and separated keyed position",()=>{
  const s=session();Object.assign(s.comp,{width:400,height:200,pixelAspect:1,time:0});
  function prop(v) {return {value:v,valueAtTime(){return this.value;},setValue(x){this.value=x;}};}
  function visual(x,y,parent,scale=[100,100],rotation=0) {
    const pos=prop([x,y]);
    const tr={"ADBE Anchor Point":prop([0,0]),"ADBE Scale":prop(scale),"ADBE Rotate Z":prop(rotation),"ADBE Position":pos};
    return Object.assign(layer(1,0,3),{pos,parent,hasVideo:true,sourceRectAtTime:()=>({left:-5,top:-10,width:10,height:20}),property:()=>({property:k=>tr[k]})});
  }
  const parent=visual(40,30,null,[200,100],90),child=visual(10,20,parent);child.index=2;
  s.comp.selectedLayers=[child,parent];
  assert.equal(s.run("align","1")[0],"ok");
  assert.deepEqual(Array.from(parent.pos.value),[200,100]);
  assert.ok(Math.abs(child.pos.value[0])+Math.abs(child.pos.value[1])<1e-8);
  const a=visual(10,30,null),b=visual(70,90,null);b.index=2;s.comp.selectedLayers=[a,b];
  assert.equal(s.run("align","0")[0],"ok");assert.deepEqual(Array.from(a.pos.value),[40,60]);assert.deepEqual(Array.from(b.pos.value),[40,60]);
  a.pos.value=[10,30];const axes=[[10,15],[30,55]].map(values=>({values,numKeys:2,keyValue:i=>values[i-1],setValueAtKey:(i,v)=>values[i-1]=v}));
  a.pos.dimensionsSeparated=true;a.pos.getSeparationFollower=i=>axes[i];s.comp.selectedLayers=[a];
  assert.equal(s.run("align","0")[0],"ok");assert.deepEqual(axes.map(p=>p.values),[[200,205],[100,125]]);
});

test("seven align commands use visual edges, axis centers and an explicit two-state target",()=>{
  const prop=value=>({value,valueAtTime(){return this.value;},setValue(v){this.value=v;}});
  function visual() {
    const t={"ADBE Anchor Point":prop([0,0]),"ADBE Position":prop([3,7]),"ADBE Scale":prop([100,100]),"ADBE Rotate Z":prop(0)};
    return Object.assign(layer(1,0,2),{hasVideo:true,t,sourceRectAtTime:()=>({left:0,top:0,width:20,height:10}),property:()=>({property:k=>t[k]})});
  }
  for (const [i,point] of [[90,45],[0,7],[90,7],[180,7],[3,0],[3,45],[3,90]].entries()) {
    const l=visual(),s=session([l]);Object.assign(s.comp,{width:200,height:100,pixelAspect:1,time:0});
    assert.equal(s.run("align","0,"+i)[0],"ok");assert.deepEqual(Array.from(l.t["ADBE Position"].value),point);
  }
});

test("sort adopts a loose template subfolder and keeps duplicate folder contents together on repeat",()=>{
  const s=session(), root=new FolderItem("root"), video=root.items.addFolder("04 VIDEO"), artist=root.items.addFolder("Solids");
  const child=artist.items.addFolder("Local colors");
  Object.assign(s.app.project,{rootFolder:root,numItems:0});
  assert.equal(s.run("sortItems")[0],"ok");
  assert.equal(video.parentFolder.name,"07 BIN");assert.equal(artist.parentFolder.name,"07 BIN");assert.equal(child.parentFolder,artist);
  const copy=root.items.addFolder("04 VIDEO");
  assert.equal(s.run("sortItems")[0],"ok");assert.equal(copy.parentFolder,video);
  assert.equal(s.run("sortItems")[1],"Already up to date.");
});
for (const [name,schema,count] of [["Auto-Fader","Pseudo/NasaatAF-1500",8],["Layer-Motion","Pseudo/NasaatAF-1600",10],["Text-Motion","Pseudo/NasaatTM-1600",6]]) test(name+" is a structured FaFX preset with its stable control schema",()=>{
  const data=fs.readFileSync("panel/presets/"+name+".ffx"),names=[];
  function visit(start,limit){
    let i=start;
    while(i<limit){
      assert.ok(i+8<=limit);
      const id=data.toString("ascii",i,i+4),len=data.readUInt32BE(i+4),end=i+8+len;
      assert.ok(end<=limit);
      if(id==="LIST"||id==="RIFX") visit(i+12,end);
      if(id==="tdmn") names.push(data.toString("latin1",i+8,end).replace(/\0+$/,""));
      i=end+len%2;
    }
    assert.equal(i,limit);
  }
  assert.equal(data.toString("ascii",0,4),"RIFX");assert.equal(data.toString("ascii",8,12),"FaFX");
  visit(0,data.length);
  assert.ok(names.includes(schema));
  for(let i=1;i<=count;i++) assert.ok(names.includes(schema+"-"+String(i).padStart(4,"0")));
});

test("source precomp wraps remapped video and nested comps without touching Time Remap, including reverse stretch",()=>{
  const clip=Object.assign(new FootageItem(),{name:"video",width:1920,height:1080,pixelAspect:1,frameRate:24000/1001,duration:9,hasVideo:true,useProxy:true,mainSource:{isStill:false}});
  const nested=Object.assign(new CompItem(),{...clip,name:"nested"});
  const remap=Object.freeze({keys:Object.freeze([[1,6],[2,6],[4,2]]),expression:"value + 0.125",expressionEnabled:true});
  const make=(source,index)=>Object.assign(new AVLayer(),{source,index,name:source.name,label:4,timeRemapEnabled:true,inPoint:1,outPoint:4,startTime:6,stretch:-75,collapseTransformation:true,
    property(id){assert.notEqual(id,"ADBE Time Remapping","leave the remap property untouched");return null;},
    remap,replaceSource(next,fix){assert.equal(fix,false);this.source=next;this.startTime=0;this.inPoint=0;this.outPoint=9;}});
  const layers=[make(clip,2),make(nested,4)],s=session(layers),created=[];
  s.app.project.rootFolder=new FolderItem("root");
  s.app.project.items={addComp(name,w,h,pa,dur,rate){
    const child={canSetCollapseTransformation:true},inner={layers:{add(src){child.source=src;return child;}}};
    created.push({name,w,h,pa,dur,rate,child,inner});return inner;
  }};
  assert.equal(s.run("sourceComp")[0],"ok");
  assert.deepEqual(s.counts,{open:1,close:1});
  for(let i=0;i<2;i++){
    const l=layers[i],record=created[i];
    assert.equal(record.child.source,[clip,nested][i]);assert.equal(record.child.collapseTransformation,true);
    assert.equal(record.child.startTime,0);assert.equal(record.child.outPoint,9);assert.equal(record.rate,24000/1001);
    assert.equal(l.source,record.inner);assert.equal(l.remap,remap);
    assert.deepEqual([l.timeRemapEnabled,l.inPoint,l.outPoint,l.startTime,l.stretch],[true,1,4,6,-75]);
  }
});

test("source precomp handles a still extending past parent duration and audio-only footage",()=>{
  const still=Object.assign(new FootageItem(),{width:640,height:480,pixelAspect:1,duration:0,frameRate:0,mainSource:{isStill:true},footageMissing:true});
  const audio=Object.assign(new FootageItem(),{width:0,height:0,duration:13,frameRate:0,hasAudio:true,hasVideo:false});
  const layers=[still,audio].map((source,i)=>({...layer(i+1,1,3),source,startTime:-12,stretch:50,replaceSource(n){this.source=n;}}));
  const s=session(layers),dims=[];Object.assign(s.comp,{width:1200,height:800,pixelAspect:1.5});
  s.app.project.rootFolder=new FolderItem("root");
  s.app.project.items={addComp:(name,...size)=>{dims.push(size);return {layers:{add:()=>({})}};}};
  assert.equal(s.run("sourceComp")[0],"ok");
  assert.deepEqual(dims,[[640,480,1,30,25],[1200,800,1.5,13,25]]);
});

test("source precomp uses native layers for generated content and nests selected camera/light scenes together",()=>{
  for(const scene of [false,true]){
    const layers=[{index:4,name:"Title",label:6,inPoint:2,outPoint:5,matchName:"ADBE Text Layer"},
      {index:2,name:"Hero",label:2,inPoint:1,outPoint:7,matchName:scene?"ADBE Camera Layer":"ADBE Vector Layer"}];
    const s=session(layers),wrapped=[],calls=[];
    s.comp.layer=i=>wrapped[i-1] || {};
    s.app.project.rootFolder=new FolderItem("root");
    s.comp.layers={precompose(indices,name,moveAll){
      const inner={label:11};calls.push([Array.from(indices),name,moveAll]);
      wrapped.push({source:inner,inPoint:0,outPoint:10});return inner;
    }};
    assert.equal(s.run("sourceComp","1")[0],"ok");
    if(scene){assert.deepEqual(calls,[[[2,4],"Hero · Source",true]]);assert.deepEqual([wrapped[0].inPoint,wrapped[0].outPoint,wrapped[0].label],[1,7,2]);}
    else {assert.equal(calls.length,2);assert.equal(wrapped[0].name,"Title");assert.equal(wrapped[1].label,2);}
  }
});

test("source precomp checks the entire selection before mutation and cleans an unattached wrapper on failure",()=>{
  const src=Object.assign(new FootageItem(),{width:10,height:10,pixelAspect:1,frameRate:25,duration:2});
  const l={...layer(1,0,2),name:"Video",source:src,replaceSource(){throw Error("Replace failed");}};
  const s=session([l,{locked:true,name:"other"}]);let removed=0;
  s.app.project.rootFolder=new FolderItem("root");
  s.app.project.items={addComp:()=>({layers:{add:()=>({})},remove(){removed++;}})};
  assert.match(s.run("sourceComp")[1],/Unlock other/);assert.equal(s.counts.open,0);
  s.comp.selectedLayers=[l];assert.match(s.run("sourceComp")[1],/Replace failed/);
  assert.equal(removed,1);assert.equal(l.source,src);assert.deepEqual(s.counts,{open:1,close:1});
});

test("neighbor match extends or trims without sliding, reads reverse and disjoint ranges; crop-only remains available",()=>{
  const a=layer(1,3,5),b=layer(2,1,7),s=session([a,b]);s.comp.selectedLayers=[a];
  const remap=Object.freeze([[3,6],[5,1]]);
  Object.assign(a,{timeRemapEnabled:true,remap,startTime:-2});
  assert.match(s.run("trimBelow","1")[1],/already matched/);assert.deepEqual([a.inPoint,a.outPoint],[3,5]);
  assert.match(s.run("trimBelow")[1],/1 changed/);assert.deepEqual([a.inPoint,a.outPoint,a.startTime],[1,7,-2]);
  Object.assign(a,{inPoint:6,outPoint:4,stretch:-50});Object.assign(b,{inPoint:10,outPoint:8,stretch:-100});
  assert.equal(s.run("trimBelow")[0],"ok");assert.deepEqual([a.inPoint,a.outPoint],[10,8]);
  assert.equal(a.remap,remap);
  assert.match(s.run("trimBelow")[1],/0 changed, 1 already matched/);
});

test("clamped neighbor edit reports an error and restores previous layers",()=>{
  const ls=[layer(1,0,6),layer(2,2,5),layer(3,4,10)],s=session(ls);s.comp.selectedLayers=ls.slice(0,2);
  let out=5;
  Object.defineProperty(ls[1],"outPoint",{get(){return out;},set(v){out=Math.min(7,v);}});
  assert.match(s.run("trimBelow")[1],/could not set layer 2/);
  assert.deepEqual(ls.slice(0,2).map(l=>[l.inPoint,l.outPoint]),[[0,6],[2,5]]);
});

test("work area covers fractional frames and reversed remapped ranges, verifies AE readback before success",()=>{
  const fd=1001/30000,l=Object.assign(layer(1,46.1*fd,34.9*fd),{locked:true,stretch:-100,timeRemapEnabled:true}),s=session([l]);
  Object.assign(s.comp,{frameDuration:fd,duration:100*fd,time:88*fd,displayStartTime:3600});
  let start=0,len=100*fd,ignored=false;
  Object.defineProperties(s.comp,{workAreaStart:{get:()=>start,set(v){if(v>0&&!ignored){ignored=true;return;} if(v+len>s.comp.duration+1e-8)throw Error("outside comp");start=v;}},
    workAreaDuration:{get:()=>len,set(v){if(v+start>s.comp.duration+1e-8)throw Error("outside comp");len=v;}}});
  assert.match(s.run("workArea")[1],/13 frames/);
  assert.ok(Math.abs(start-34*fd)<1e-8 && Math.abs(len-13*fd)<1e-8);
  assert.match(s.run("workArea")[1],/already matched/);assert.equal(s.counts.open,1);
});

test("work area refuses a silent host clamp and restores the old interval",()=>{
  const s=session([layer(1,2,7)]);let start=0;
  Object.defineProperty(s.comp,"workAreaStart",{get:()=>start,set(v){start=Math.min(v,1);}});
  assert.match(s.run("workArea")[1],/AE kept work area/);
  assert.deepEqual([start,s.comp.workAreaDuration],[0,10]);
});

test("parent creates the actual visible duration at fractional FPS, even with a different null insertion time and reverse remap",()=>{
  const fd=1001/24000,a=11*fd,b=33*fd;
  const t=Object.assign(layer(1,b,a),{stretch:-75,name:"Reversed",timeRemapEnabled:true,
    parent:null,
    property:()=>({property:()=>({value:[0,0]})})});
  Object.defineProperty(t,"source",{get(){throw Error("do not time the null from the source");}});
  const s=session([t]);s.comp.frameDuration=fd;s.comp.time=7;
  const pos={expressionEnabled:true,valueAtTime:()=>[12,14],setValue(){}};
  let created;
  s.comp.layers={addNull(d){
    assert.equal(d,b-a);let start=s.comp.time,ip=start,op=start+d;
    created={get startTime(){return start;},set startTime(v){ip+=v-start;op+=v-start;start=v;},
      get inPoint(){return ip;},set inPoint(v){ip=v;},get outPoint(){return op;},set outPoint(v){op=v;},
      property:()=>({property:()=>pos}),moveBefore(top){assert.equal(top,t);},remove(){}};return created;
  }};
  assert.equal(s.run("parent","0")[0],"ok");
  assert.ok(Math.abs(created.inPoint-a)<1e-8 && Math.abs(created.outPoint-b)<1e-8);
  assert.equal(t.parent,created);assert.deepEqual([t.inPoint,t.outPoint],[b,a]);
});

test("sequence positions a reversed layer after the previous visible end and preserves its source offset",()=>{
  const a=layer(1,3,1),b=Object.assign(layer(2,7,5),{stretch:-100,timeRemapEnabled:true}),s=session([a,b]);
  let start=10;
  Object.defineProperty(b,"startTime",{get:()=>start,set(v){b.inPoint+=v-start;b.outPoint+=v-start;start=v;}});
  assert.equal(s.run("sequence")[0],"ok");
  assert.deepEqual([b.inPoint,b.outPoint,b.startTime],[5,3,8]);
});

test("anchor restores earlier layers and original keys if another selected layer rejects a position write",()=>{
  const make=(index,reject)=>{
    const position={numKeys:1,values:[[4,5]],keyValue(k){return this.values[k-1];},setValueAtKey(k,v){
      if(reject && v[0]!==4)throw Error("position unavailable");this.values[k-1]=Array.from(v);
    }};
    const anchor={value:[0,0],setValue(v){this.value=Array.from(v);}};
    const props={"ADBE Anchor Point":anchor,"ADBE Position":position,"ADBE Scale":{value:[100,100]},"ADBE Rotate Z":{value:0}};
    return {...layer(index,0,3),position,anchor,property:n=>n==="ADBE Transform Group"?{property:k=>props[k]}:null,
      sourceRectAtTime:()=>({left:0,top:0,width:100,height:100})};
  };
  const ls=[make(1,false),make(2,true)],s=session(ls);
  assert.match(s.run("anchor","8")[1],/position unavailable/);
  for(const l of ls){assert.deepEqual(l.anchor.value,[0,0]);assert.deepEqual(l.position.values,[[4,5]]);}
});

test("sorting a root with only folders and footage skips the composition dependency scan",()=>{
  const s=session(),root=new FolderItem("root");root.items.addFolder("Solids");
  Object.assign(s.app.project,{rootFolder:root,numItems:1,item(){throw Error("unnecessary composition scan");}});
  assert.equal(s.run("sortItems")[0],"ok");
  assert.equal(root.children.find(f=>f.name==="07 BIN").children.some(f=>f.name==="Solids"),true);
  assert.equal(s.run("sortItems")[1],"Already up to date.");
});

test("anchor compensates non-square source and parent pixel aspect ratios under rotation",()=>{
  const makeProps=(pos,rot=0)=>{
    const p={
      "ADBE Position":{value:pos.slice(),setValue(v){this.value=Array.from(v);}},
      "ADBE Anchor Point":{value:[0,0],setValue(v){this.value=Array.from(v);}},
      "ADBE Scale":{value:[100,100]},
      "ADBE Rotate Z":{value:rot},
    };
    return p;
  };
  const propsA=makeProps([100,200],0);
  const a=Object.assign(layer(1,0,3),{
    source:{pixelAspect:1.5},
    sourceRectAtTime:()=>({left:0,top:0,width:20,height:10}),
    property:()=>({property:k=>propsA[k]}),
  });
  const s=session([a]);s.comp.pixelAspect=1;
  assert.equal(s.run("anchor","4")[0],"ok");
  assert.deepEqual(propsA["ADBE Anchor Point"].value,[10,5]);
  assert.deepEqual(propsA["ADBE Position"].value,[115,205]);

  const propsB=makeProps([100,200],90);
  const b=Object.assign(layer(1,0,3),{
    source:{pixelAspect:1.5},
    parent:{source:{pixelAspect:1.5}},
    sourceRectAtTime:()=>({left:0,top:0,width:20,height:10}),
    property:()=>({property:k=>propsB[k]}),
  });
  const s2=session([b]);s2.comp.pixelAspect=1;
  assert.equal(s2.run("anchor","4")[0],"ok");
  assert.ok(Math.abs(propsB["ADBE Position"].value[0]-(100-5/1.5))<1e-8);
  assert.ok(Math.abs(propsB["ADBE Position"].value[1]-215)<1e-8);
});

test("parent preserves an unselected shared root when a parent and its child are both selected",()=>{
  const root=Object.assign(layer(1,0,5),{name:"Root",parent:null});
  const make=(index,name,parent)=>Object.assign(layer(index,0,4),{
    name,hasVideo:false,parent,
    property:()=>({property:()=>({value:[0,0]})})
  });
  const parentLayer=make(2,"Parent",root), childLayer=make(3,"Child",parentLayer);
  const s=session([parentLayer,childLayer]);
  const position={expressionEnabled:true,valueAtTime:()=>[50,60],setValue(v){this.value=v;}};
  let jumpedParent=null;
  const control={
    inPoint:0,outPoint:4,startTime:0,
    moveBefore(){},
    setParentWithJump(p){jumpedParent=p;this.parent=p;},
    property:()=>({property:()=>position})
  };
  s.comp.layers={addNull(){[root,parentLayer,childLayer].forEach(l=>l.index++);return control;}};
  assert.equal(s.run("parent","0")[0],"ok");
  assert.equal(jumpedParent,root);
  assert.equal(parentLayer.parent,control);
  assert.equal(childLayer.parent,parentLayer);
});

test("source precomp preflights ambiguous folders and restores disjoint or reversed layer edges safely",()=>{
  const src=Object.assign(new FootageItem(),{name:"clip",width:1920,height:1080,pixelAspect:1,frameRate:25,duration:10,hasVideo:true,mainSource:{isStill:false}});
  let ip=5,op=8,st=0;
  const l=Object.assign(new AVLayer(),{
    index:1,name:"Shot",label:2,source:src,stretch:100,
    get startTime(){return st;},set startTime(v){st=v;},
    get inPoint(){return ip;},set inPoint(v){assert.ok(v<op,"inPoint must not cross outPoint");ip=v;},
    get outPoint(){return op;},set outPoint(v){assert.ok(v>ip,"outPoint must not cross inPoint");op=v;},
    replaceSource(next){this.source=next;ip=0;op=2;}
  });
  const s=session([l]);
  const root=new FolderItem("root");
  root.children.push({name:"02 COMPS"});
  s.app.project.rootFolder=root;
  s.app.project.items={addComp:()=>({layers:{add:()=>({})}})};
  assert.match(s.run("sourceComp")[1],/Ambiguous project folder: 02 COMPS/);
  assert.equal(s.counts.open,0);

  root.children.length=0;
  assert.equal(s.run("sourceComp")[0],"ok");
  assert.deepEqual([l.inPoint,l.outPoint],[5,8]);
});

test("trimKeys supports selected properties, single-edge modes and skips unreadable custom properties",()=>{
  const l=layer(1,0,10);
  const pos={propertyType:1,matchName:"ADBE Position",numKeys:2,keyTime:k=>k===1?2:6};
  const op={propertyType:1,matchName:"ADBE Opacity",numKeys:2,keyTime:k=>k===1?3:5};
  const broken={propertyType:1,matchName:"CustomUI",get numKeys(){throw Error("unreadable");}};
  l.selectedProperties=[op];
  l.numProperties=2;
  l.property=n=>n===1?{matchName:"ADBE Transform Group",numProperties:2,property:k=>k===1?pos:op}:n===2?broken:null;
  const s=session([l]);
  // Selected properties, In point only
  assert.equal(s.run("trimKeys","1,1")[0],"ok");
  assert.deepEqual([l.inPoint,l.outPoint],[3,10]);
  // Selected properties, Out point only
  assert.equal(s.run("trimKeys","1,2")[0],"ok");
  assert.deepEqual([l.inPoint,l.outPoint],[3,5.04]);
  // All properties (resets back to broader layer bounds first)
  l.inPoint=0;l.outPoint=10;
  assert.equal(s.run("trimKeys","0,0")[0],"ok");
  assert.deepEqual([l.inPoint,l.outPoint],[2,6.04]);
});

test("sequence supports overlap in frames and rejects overlaps that meet or exceed a layer span",()=>{
  const make=(index,a,b)=>{
    let ip=a,op=b,st=a;
    return {
      index,stretch:100,
      get inPoint(){return ip;},get outPoint(){return op;},
      get startTime(){return st;},set startTime(v){ip+=v-st;op+=v-st;st=v;}
    };
  };
  const a=make(1,0,2),b=make(2,0,1),c=make(3,0,2),s=session([a,b,c]);
  // 25 frames = 1.0s >= b's 1.0s span -> rejected before Undo group
  assert.match(s.run("sequence","25")[1],/Overlap must be shorter/);
  assert.equal(s.counts.open,0);
  // 10 frames = 0.4s overlap
  assert.equal(s.run("sequence","10")[0],"ok");
  assert.ok(Math.abs(a.inPoint-0)<1e-8 && Math.abs(b.inPoint-1.6)<1e-8 && Math.abs(c.inPoint-2.2)<1e-8);
});

test("freezeLastFrame samples last visible frame safely, avoids empty terminal key, holds and rolls back on clamp",()=>{
  function makeRemap(keys){
    return {
      expression:"",expressionEnabled:false,
      get numKeys(){return keys.length;},
      keyTime:k=>keys[k-1].time,keyValue:k=>keys[k-1].value,
      keyInInterpolationType:k=>keys[k-1].inInterp,keyOutInterpolationType:k=>keys[k-1].outInterp,
      setValueAtTime(t,v){
        const idx=keys.findIndex(x=>Math.abs(x.time-t)<1e-6);
        if(idx>=0){keys[idx].value=v;}else{keys.push({time:t,value:v,inInterp:6612,outInterp:6612});keys.sort((a,b)=>a.time-b.time);}
      },
      nearestKeyIndex:t=>{let best=1,d=Infinity;keys.forEach((x,i)=>{if(Math.abs(x.time-t)<d){d=Math.abs(x.time-t);best=i+1;}});return best;},
      setInterpolationTypeAtKey(k,i,o){keys[k-1].inInterp=i;keys[k-1].outInterp=o;},
      removeKey(k){keys.splice(k-1,1);},
      valueAtTime:t=>t,
      _keys:keys
    };
  }
  const src=Object.assign(new FootageItem(),{name:"shot.mov",hasVideo:true,duration:4,frameRate:25,frameDuration:1/25,mainSource:{isStill:false}});
  const keys=[];let tr=null,enabled=false,op=4,ip=0,st=0,stretch=100;
  const clip=Object.defineProperties(new AVLayer(),Object.getOwnPropertyDescriptors({
    index:1,name:"Shot",source:src,canSetTimeRemapEnabled:true,
    get timeRemapEnabled(){return enabled;},
    set timeRemapEnabled(v){
      enabled=v;
      if(v){stretch=100;keys.splice(0,keys.length,{time:st,value:0,inInterp:6612,outInterp:6612},{time:st+4,value:4,inInterp:6612,outInterp:6612});tr=makeRemap(keys);}
      else{keys.length=0;tr=null;}
    },
    get stretch(){return stretch;},set stretch(v){stretch=v;},
    get startTime(){return st;},get inPoint(){return ip;},
    get outPoint(){return op;},set outPoint(v){op=v;},
    property:name=>name==="ADBE Time Remapping"?tr:null
  }));
  const s=session([clip]);
  s.comp.duration=10;s.comp.workAreaStart=0;s.comp.workAreaDuration=6;
  // Mode 0: Composition end -> freezes at last visible frame 3.96s (never terminal 4.0s!), holds and extends to 10s
  assert.equal(s.run("freezeLastFrame","0")[0],"ok");
  assert.equal(enabled,true);
  assert.equal(op,10);
  assert.equal(keys.length,2);
  assert.ok(Math.abs(keys[1].time-3.96)<1e-6);
  assert.ok(Math.abs(keys[1].value-3.96)<1e-6);
  assert.equal(keys[1].outInterp,6614);

  // Mode 1: Work area end when layer ends at 2s; Mode 2: Keep out point
  const stillSrc=Object.assign(new FootageItem(),{name:"still.png",hasVideo:true,duration:10,mainSource:{isStill:true}});
  const stillLayer=Object.assign(new AVLayer(),{index:2,name:"Still",source:stillSrc,canSetTimeRemapEnabled:true,inPoint:0,outPoint:3,stretch:100});
  s.comp.selectedLayers=[stillLayer];
  assert.match(s.run("freezeLastFrame","0")[1],/Still images/);
  assert.equal(s.counts.open,1); // Undo count did not increment for rejected still

  // Rollback if AE refuses outPoint extension
  let clamped=false;
  const badKeys=[];let badTr=null,badEnabled=false,badOp=2,badStretch=50;
  const badLayer=Object.defineProperties(new AVLayer(),Object.getOwnPropertyDescriptors({
    index:3,name:"Clamped",source:src,canSetTimeRemapEnabled:true,
    get timeRemapEnabled(){return badEnabled;},
    set timeRemapEnabled(v){badEnabled=v;if(v){badStretch=100;badKeys.splice(0,badKeys.length,{time:0,value:0,inInterp:6612,outInterp:6612},{time:2,value:4,inInterp:6612,outInterp:6612});badTr=makeRemap(badKeys);}else{badKeys.length=0;badTr=null;}},
    get stretch(){return badStretch;},set stretch(v){badStretch=v;},
    get startTime(){return 0;},get inPoint(){return 0;},
    get outPoint(){return badOp;},set outPoint(v){if(v>2&&!clamped){clamped=true;badOp=3;}else{badOp=v;}},
    property:name=>name==="ADBE Time Remapping"?badTr:null
  }));
  s.comp.selectedLayers=[badLayer];
  assert.equal(s.run("freezeLastFrame","0")[0],"error");
  assert.equal(badEnabled,false);
  assert.equal(badOp,2);
  assert.equal(badStretch,50);
});

test("reverseKeys reverses selected keys and all properties while swapping temporal ease and spatial tangents",()=>{
  function makeProp(matchName,initial,isSpatial,selectedKeys=[]){
    const keys=initial.map(k=>({...k}));
    return {
      propertyType:1,matchName,canVaryOverTime:true,isSpatial,selectedKeys,
      get numKeys(){return keys.length;},
      keyTime:k=>keys[k-1].time,keyValue:k=>keys[k-1].value,
      keyInInterpolationType:k=>keys[k-1].inInterp,keyOutInterpolationType:k=>keys[k-1].outInterp,
      keyInTemporalEase:k=>keys[k-1].inEase,keyOutTemporalEase:k=>keys[k-1].outEase,
      keyInSpatialTangent:k=>keys[k-1].inTan,keyOutSpatialTangent:k=>keys[k-1].outTan,
      keySpatialAutoBezier:k=>keys[k-1].autoBezier,keySpatialContinuous:k=>keys[k-1].cont,
      keyRoving:k=>keys[k-1].roving,keyLabel:k=>keys[k-1].label,
      setValueAtTime(t,v){
        const idx=keys.findIndex(x=>Math.abs(x.time-t)<1e-6);
        if(idx>=0){keys[idx].value=v;}else{keys.push({time:t,value:v});keys.sort((a,b)=>a.time-b.time);}
      },
      nearestKeyIndex:t=>{let best=1,d=Infinity;keys.forEach((x,i)=>{if(Math.abs(x.time-t)<d){d=Math.abs(x.time-t);best=i+1;}});return best;},
      setInterpolationTypeAtKey(k,i,o){keys[k-1].inInterp=i;keys[k-1].outInterp=o;},
      setTemporalEaseAtKey(k,i,o){keys[k-1].inEase=i;keys[k-1].outEase=o;},
      setSpatialTangentsAtKey(k,i,o){keys[k-1].inTan=i;keys[k-1].outTan=o;},
      setSpatialAutoBezierAtKey(k,v){keys[k-1].autoBezier=v;},
      setSpatialContinuousAtKey(k,v){keys[k-1].cont=v;},
      setRovingAtKey(k,v){keys[k-1].roving=v;},
      setLabelAtKey(k,v){keys[k-1].label=v;},
      removeKey(k){keys.splice(k-1,1);},
      _keys:keys
    };
  }
  const pos=makeProp("ADBE Position",[
    {time:0,value:[100,200],inInterp:6612,outInterp:6613,inEase:[10],outEase:[30],inTan:[-10,0],outTan:[25,-5],autoBezier:false,cont:true,roving:false,label:1},
    {time:1,value:[300,400],inInterp:6613,outInterp:6614,inEase:[50],outEase:[70],inTan:[-20,10],outTan:[0,0],autoBezier:true,cont:false,roving:false,label:2},
    {time:2,value:[500,600],inInterp:6614,outInterp:6612,inEase:[80],outEase:[90],inTan:[5,5],outTan:[-15,0],autoBezier:false,cont:false,roving:false,label:3}
  ],true,[1,3]);
  const op=makeProp("ADBE Opacity",[
    {time:0,value:0,inInterp:6612,outInterp:6613,inEase:[0],outEase:[25],roving:false,label:4},
    {time:1,value:100,inInterp:6613,outInterp:6612,inEase:[60],outEase:[0],roving:false,label:5}
  ],false,[]);
  const l=layer(1,0,5);
  l.selectedProperties=[pos];
  l.numProperties=1;
  l.property=n=>n===1?{matchName:"ADBE Transform Group",numProperties:2,property:k=>k===1?pos:op}:null;
  const s=session([l]);
  // Mode 0: Selected properties, honors selectedKeys [1, 3] on pos while leaving key 2 untouched
  assert.equal(s.run("reverseKeys","0")[0],"ok");
  assert.deepEqual(pos._keys.map(k=>k.value),[[500,600],[300,400],[100,200]]);
  // Spatial Bezier reversal swaps incoming/outgoing tangents without negation so the path geometry is identical
  assert.deepEqual([...pos._keys[0].inTan],[-15,0]);
  assert.deepEqual([...pos._keys[0].outTan],[5,5]);
  assert.deepEqual([...pos._keys[2].inTan],[25,-5]);
  assert.deepEqual([...pos._keys[2].outTan],[-10,0]);
  assert.deepEqual([...pos._keys[0].inEase],[90]);
  assert.deepEqual([...pos._keys[0].outEase],[80]);
  assert.equal(pos._keys[0].label,3);
  assert.equal(op._keys[0].value,0); // Opacity wasn't selected

  // Single selected key rejects cleanly
  pos.selectedKeys=[2];
  assert.match(s.run("reverseKeys","0")[1],/at least two keyframes/);

  // Mode 1: All keyed properties reverses both pos and op
  assert.equal(s.run("reverseKeys","1")[0],"ok");
  assert.deepEqual(op._keys.map(k=>k.value),[100,0]);
  assert.deepEqual(pos._keys.map(k=>k.value),[[100,200],[300,400],[500,600]]);
});

test("Wave 4: empty comp, empty selection, locked layer, 1-key Anchor, overlap sliver, Time Remap min-keys & Bezier path invariants",()=>{
  // 1. Empty comp & empty selection & locked layer preflight before opening Undo group
  const emptyCompApp={project:{activeItem:null},beginUndoGroup(){throw Error("undo opened");},endUndoGroup(){}};
  const emptyApi=vm.runInNewContext(code+"\nAETools;",{app:emptyCompApp,CompItem,AVLayer,FolderItem,FileSource,FootageItem});
  for (const t of catalog) {
    if (t.id==="folders" || t.id==="sortItems") continue;
    const args=(t.params||[]).filter(p=>!p.creationOnly).map(p=>p.default).join(",");
    const res=emptyApi.run(t.id,args,t.id==="textMotion"?"1:2:3":undefined).split("|").map(decodeURIComponent);
    assert.equal(res[0],"error",t.id+" should require active comp");
    assert.match(res[1],/Activate a composition/);
  }
  const emptySel=session([]);
  for (const id of ["anchor","align","parent","trimKeys","trimBelow","trimAbove","workArea","sequence","freezeLastFrame","reverseKeys","sourceComp","textMoveIn","textMoveOut","textMoveBoth","textReveal","transitionShifter","saveLayers","saveEffects"]) {
    const t=catalog.find(x=>x.id===id);
    const args=(t.params||[]).filter(p=>!p.creationOnly).map(p=>p.default).join(",");
    assert.equal(emptySel.run(id,args)[0],"error",id+" should require selection");
  }
  assert.equal(emptySel.run("autoFader","0,20,20,100,0,0,24")[0],"error","autoFader should require selection");
  assert.equal(emptySel.counts.open,0);

  const lockedLayer=Object.assign(layer(1,0,4),{locked:true,name:"Locked",hasVideo:true});
  const lockedSess=session([lockedLayer]);
  for (const id of ["anchor","align","parent","trimKeys","trimBelow","trimAbove","sequence","freezeLastFrame","reverseKeys","sourceComp","textMoveIn","textMoveOut","textMoveBoth","textReveal","transitionShifter"]) {
    const t=catalog.find(x=>x.id===id);
    const args=(t.params||[]).filter(p=>!p.creationOnly).map(p=>p.default).join(",");
    assert.equal(lockedSess.run(id,args)[0],"error",id+" should refuse locked layer");
  }
  assert.equal(lockedSess.run("autoFader","0,20,20,100,0,0,24")[0],"error","autoFader should refuse locked layer");
  assert.equal(lockedSess.counts.open,0);

  // 2. Anchor rejects 1-keyframe Anchor Point (isTimeVarying=false, numKeys=1) & missing transform cleanly
  const apOneKey={value:[0,0],isTimeVarying:false,numKeys:1,setValue(){throw Error("setValue illegal when numKeys > 0");}};
  const trOneKey={property:n=>({
    "ADBE Position":{value:[10,10],numKeys:0,setValue(){}},
    "ADBE Anchor Point":apOneKey,
    "ADBE Scale":{value:[100,100],numKeys:0},
    "ADBE Rotate Z":{value:0,numKeys:0},
  })[n]};
  const lOneKey=Object.assign(layer(1,0,3),{property:n=>n==="ADBE Transform Group"?trOneKey:null,sourceRectAtTime:()=>({left:0,top:0,width:20,height:20})});
  const apSess=session([lOneKey]);
  assert.match(apSess.run("anchor","4")[1],/static Anchor Point/);
  assert.equal(apSess.counts.open,0);

  const lNoTr=Object.assign(layer(1,0,3),{property:()=>null});
  assert.match(session([lNoTr]).run("anchor","4")[1],/static Anchor Point/);

  // Align cleanly rejects layer missing Scale without raw TypeError
  const trNoScale={property:n=>n==="ADBE Position"?{value:[0,0],valueAtTime(){return this.value;}}:n==="ADBE Anchor Point"?{value:[0,0],valueAtTime(){return this.value;}}:null};
  const lNoScale=Object.assign(layer(1,0,3),{hasVideo:true,property:n=>n==="ADBE Transform Group"?trNoScale:null});
  assert.match(session([lNoScale]).run("align","0,0")[1],/Select visual layers/);

  // 3. trimBelow / trimAbove Overlap Only rejects floating-point boundary touch (subframe sliver < 1 frame)
  const la=layer(1,0,2.0000000000000004), lb=layer(2,2.0,5.0), trimSess=session([la,lb]);
  trimSess.comp.selectedLayers=[la];
  assert.match(trimSess.run("trimBelow","1")[1],/does not overlap/);
  assert.equal(trimSess.counts.open,0);

  // 4. freezeLastFrame on 1-frame layer at startTime=0 never drops Time Remapping numKeys to 0 during apply or restore
  const src=Object.assign(new FootageItem(),{name:"one.mov",hasVideo:true,duration:4,frameRate:25,frameDuration:1/25,mainSource:{isStill:false}});
  let minKeysSeen=Infinity, enabled=false, op=1/25, stretch=100;
  const fKeys=[];
  const fTr={
    expression:"",expressionEnabled:false,
    get numKeys(){return fKeys.length;},
    keyTime:k=>fKeys[k-1].time,keyValue:k=>fKeys[k-1].value,
    keyInInterpolationType:k=>fKeys[k-1].inInterp,keyOutInterpolationType:k=>fKeys[k-1].outInterp,
    setValueAtTime(t,v){
      const idx=fKeys.findIndex(x=>Math.abs(x.time-t)<1e-6);
      if(idx>=0){fKeys[idx].value=v;}else{fKeys.push({time:t,value:v,inInterp:6612,outInterp:6612});fKeys.sort((a,b)=>a.time-b.time);}
    },
    nearestKeyIndex:t=>{let best=1,d=Infinity;fKeys.forEach((x,i)=>{if(Math.abs(x.time-t)<d){d=Math.abs(x.time-t);best=i+1;}});return best;},
    setInterpolationTypeAtKey(k,i,o){fKeys[k-1].inInterp=i;fKeys[k-1].outInterp=o;},
    removeKey(k){fKeys.splice(k-1,1);minKeysSeen=Math.min(minKeysSeen,fKeys.length);},
    valueAtTime:t=>t,
  };
  const oneFrame=Object.defineProperties(new AVLayer(),Object.getOwnPropertyDescriptors({
    index:1,name:"OneFrame",source:src,canSetTimeRemapEnabled:true,
    get timeRemapEnabled(){return enabled;},
    set timeRemapEnabled(v){enabled=v;if(v){fKeys.splice(0,fKeys.length,{time:0,value:0,inInterp:6612,outInterp:6612},{time:4,value:4,inInterp:6612,outInterp:6612});}else{fKeys.length=0;}},
    get stretch(){return stretch;},set stretch(v){stretch=v;},
    get startTime(){return 0;},get inPoint(){return 0;},
    get outPoint(){return op;},set outPoint(v){op=v;},
    property:n=>n==="ADBE Time Remapping"?fTr:null
  }));
  const fSess=session([oneFrame]);
  assert.equal(fSess.run("freezeLastFrame","0")[0],"ok");
  assert.ok(minKeysSeen>=1,"Time Remap keys must never hit 0");
  assert.equal(fKeys.length,1);
  assert.equal(fKeys[0].outInterp,6614);

  // 5. reverseKeys preserves Bezier curve midpoint, negates non-spatial KeyframeEase speeds, and keeps Time Remap >= 2 keys
  class KeyframeEase{constructor(speed,influence){this.speed=speed;this.influence=influence;}}
  const remapKeys=[{time:0,value:0,inInterp:6612,outInterp:6613,inEase:[new KeyframeEase(0,33)],outEase:[new KeyframeEase(50,80)]},
                   {time:2,value:2,inInterp:6613,outInterp:6612,inEase:[new KeyframeEase(75,60)],outEase:[new KeyframeEase(0,33)]}];
  let remapMinKeys=Infinity;
  const remapProp={
    propertyType:1,matchName:"ADBE Time Remapping",canVaryOverTime:true,isSpatial:false,selectedKeys:[],
    get numKeys(){return remapKeys.length;},
    keyTime:k=>remapKeys[k-1].time,keyValue:k=>remapKeys[k-1].value,
    keyInInterpolationType:k=>remapKeys[k-1].inInterp,keyOutInterpolationType:k=>remapKeys[k-1].outInterp,
    keyInTemporalEase:k=>remapKeys[k-1].inEase,keyOutTemporalEase:k=>remapKeys[k-1].outEase,
    setValueAtTime(t,v){const idx=remapKeys.findIndex(x=>Math.abs(x.time-t)<1e-6);if(idx>=0)remapKeys[idx].value=v;else remapKeys.push({time:t,value:v});},
    nearestKeyIndex:t=>t<1?1:2,
    setInterpolationTypeAtKey(k,i,o){remapKeys[k-1].inInterp=i;remapKeys[k-1].outInterp=o;},
    setTemporalEaseAtKey(k,i,o){remapKeys[k-1].inEase=i;remapKeys[k-1].outEase=o;},
    removeKey(k){remapKeys.splice(k-1,1);remapMinKeys=Math.min(remapMinKeys,remapKeys.length);},
  };
  const bez=[
    {time:0,value:[0,0],inInterp:6612,outInterp:6613,inTan:[-30,50],outTan:[30,-50],inEase:[new KeyframeEase(0,33)],outEase:[new KeyframeEase(100,50)]},
    {time:1,value:[100,0],inInterp:6613,outInterp:6612,inTan:[-30,-50],outTan:[30,50],inEase:[new KeyframeEase(120,60)],outEase:[new KeyframeEase(0,33)]},
  ];
  const evalBez=(k0,k1,u)=>[0,1].map(axis=>{
    const p0=k0.value[axis], c1=p0+k0.outTan[axis], p3=k1.value[axis], c2=p3+k1.inTan[axis], v=1-u;
    return v*v*v*p0+3*v*v*u*c1+3*v*u*u*c2+u*u*u*p3;
  });
  const origMid=evalBez(bez[0],bez[1],0.5);
  const bezProp={
    propertyType:1,matchName:"ADBE Position",canVaryOverTime:true,isSpatial:true,selectedKeys:[],
    get numKeys(){return bez.length;},
    keyTime:k=>bez[k-1].time,keyValue:k=>bez[k-1].value,
    keyInInterpolationType:k=>bez[k-1].inInterp,keyOutInterpolationType:k=>bez[k-1].outInterp,
    keyInTemporalEase:k=>bez[k-1].inEase,keyOutTemporalEase:k=>bez[k-1].outEase,
    keyInSpatialTangent:k=>bez[k-1].inTan,keyOutSpatialTangent:k=>bez[k-1].outTan,
    setValueAtTime(t,v){const idx=bez.findIndex(x=>Math.abs(x.time-t)<1e-6);if(idx>=0)bez[idx].value=v;else bez.push({time:t,value:v});},
    nearestKeyIndex:t=>t<0.5?1:2,
    setInterpolationTypeAtKey(k,i,o){bez[k-1].inInterp=i;bez[k-1].outInterp=o;},
    setTemporalEaseAtKey(k,i,o){bez[k-1].inEase=i;bez[k-1].outEase=o;},
    setSpatialTangentsAtKey(k,i,o){bez[k-1].inTan=i;bez[k-1].outTan=o;},
  };
  const rLayer=Object.assign(layer(1,0,3),{numProperties:2,property:n=>n===1?remapProp:n===2?bezProp:null});
  const rApi=vm.runInNewContext(code+"\nAETools;",{
    app:{project:{activeItem:Object.assign(new CompItem(),{frameDuration:1/25,selectedLayers:[rLayer]})},beginUndoGroup(){},endUndoGroup(){}},
    CompItem,AVLayer,FolderItem,FileSource,FootageItem,KeyframeEase,PropertyType:{PROPERTY:1},
  });
  assert.equal(rApi.run("reverseKeys","1").split("|")[0],"ok");
  assert.equal(remapMinKeys,Infinity,"reverseKeys must update keys in place without dropping Time Remap to 0 keys");
  assert.equal(remapKeys[0].outEase[0].speed,-75); // Non-spatial speed inverted
  assert.equal(remapKeys[1].inEase[0].speed,-50);
  assert.equal(bez[0].outEase[0].speed,120); // Spatial speed stays positive along reversed path
  const revMid=evalBez(bez[0],bez[1],0.5);
  assert.ok(Math.abs(origMid[0]-revMid[0])<1e-8 && Math.abs(origMid[1]-revMid[1])<1e-8);

  // 6. Generated expressions (textReveal + parent) pass strict ES3 AST gate
  checkES3("var introFrames = 12, withExit = 1, exitFrames = 8;\n" + expr, "generated textReveal");
  checkES3("var c = (thisComp.layer(2).toWorld([0,0,0]) + thisComp.layer(3).toWorld([10,20,30])) / 2; c = hasParent ? parent.fromWorld(c) : c; [c[0],c[1],c.length > 2 ? c[2] : 0];", "generated parent 3D");
  checkES3("AETools.run('editFader','8,0,20,20,45,0,0,24','70:100,101:899')", "generated scoped bridge payload");
});

test("reverseKeys mirrors asymmetric key timings [0, 0.2, 2.0] -> [0, 1.8, 2.0] and preserves real AE spatial flags",()=>{
  function makeAsymProp(initial, isSpatial, selectedKeys=[]) {
    const keys = initial.map(k => ({...k}));
    const calls = { readAuto: 0, readCont: 0, writeAuto: [], writeCont: [] };
    return {
      propertyType: 1, matchName: isSpatial ? "ADBE Position" : "ADBE Opacity",
      canVaryOverTime: true, isSpatial, selectedKeys,
      get numKeys() { return keys.length; },
      keyTime: k => keys[k - 1].time,
      keyValue: k => keys[k - 1].value,
      keyInInterpolationType: k => keys[k - 1].inInterp,
      keyOutInterpolationType: k => keys[k - 1].outInterp,
      keyInTemporalEase: k => keys[k - 1].inEase,
      keyOutTemporalEase: k => keys[k - 1].outEase,
      keyInSpatialTangent: k => keys[k - 1].inTan,
      keyOutSpatialTangent: k => keys[k - 1].outTan,
      keySpatialAutoBezier(k) { calls.readAuto++; return keys[k - 1].autoBezier; },
      keySpatialContinuous(k) { calls.readCont++; return keys[k - 1].cont; },
      keyRoving: k => keys[k - 1].roving,
      keyLabel: k => keys[k - 1].label,
      setValueAtTime(t, v) {
        const idx = keys.findIndex(x => Math.abs(x.time - t) < 1e-6);
        if (idx >= 0) { keys[idx].value = v; }
        else { keys.push({ time: t, value: v }); keys.sort((a, b) => a.time - b.time); }
      },
      nearestKeyIndex: t => {
        let best = 1, d = Infinity;
        keys.forEach((x, i) => { if (Math.abs(x.time - t) < d) { d = Math.abs(x.time - t); best = i + 1; } });
        return best;
      },
      setInterpolationTypeAtKey(k, i, o) { keys[k - 1].inInterp = i; keys[k - 1].outInterp = o; },
      setTemporalEaseAtKey(k, i, o) { keys[k - 1].inEase = i; keys[k - 1].outEase = o; },
      setSpatialTangentsAtKey(k, i, o) { keys[k - 1].inTan = i; keys[k - 1].outTan = o; },
      setSpatialAutoBezierAtKey(k, v) { keys[k - 1].autoBezier = v; calls.writeAuto.push([k, v]); },
      setSpatialContinuousAtKey(k, v) { keys[k - 1].cont = v; calls.writeCont.push([k, v]); },
      setRovingAtKey(k, v) { keys[k - 1].roving = v; },
      setLabelAtKey(k, v) { keys[k - 1].label = v; },
      removeKey(k) { keys.splice(k - 1, 1); },
      _keys: keys,
      _calls: calls,
    };
  }
  const pos = makeAsymProp([
    { time: 0, value: [10, 0], inInterp: 6612, outInterp: 6613, inEase: [{ speed: 0, influence: 33 }], outEase: [{ speed: 20, influence: 40 }], inTan: [-5, 0], outTan: [15, 0], autoBezier: false, cont: true, roving: false, label: 1 },
    { time: 0.2, value: [30, 50], inInterp: 6613, outInterp: 6613, inEase: [{ speed: 30, influence: 50 }], outEase: [{ speed: 40, influence: 60 }], inTan: [-8, 4], outTan: [12, -4], autoBezier: true, cont: true, roving: false, label: 2 },
    { time: 2.0, value: [100, 0], inInterp: 6613, outInterp: 6612, inEase: [{ speed: 50, influence: 70 }], outEase: [{ speed: 0, influence: 33 }], inTan: [-20, 0], outTan: [5, 0], autoBezier: false, cont: false, roving: false, label: 3 },
  ], true);
  const l = layer(1, 0, 5);
  l.numProperties = 1;
  l.property = n => n === 1 ? { matchName: "ADBE Transform Group", numProperties: 1, property: k => k === 1 ? pos : null } : null;
  const s = session([l]);

  // First reversal: [0, 0.2, 2.0] -> [0, 1.8, 2.0]
  assert.equal(s.run("reverseKeys", "1")[0], "ok");
  assert.equal(pos._keys.length, 3);
  assert.ok(Math.abs(pos._keys[0].time - 0) < 1e-6);
  assert.ok(Math.abs(pos._keys[1].time - 1.8) < 1e-6);
  assert.ok(Math.abs(pos._keys[2].time - 2.0) < 1e-6);
  assert.deepEqual(pos._keys.map(k => k.value), [[100, 0], [30, 50], [10, 0]]);
  // Swapped temporal eases paired with the mirrored keys
  assert.equal(pos._keys[0].inEase[0].speed, 0);
  assert.equal(pos._keys[0].outEase[0].speed, 50);
  assert.equal(pos._keys[1].inEase[0].speed, 40);
  assert.equal(pos._keys[1].outEase[0].speed, 30);
  assert.equal(pos._keys[2].inEase[0].speed, 20);
  assert.equal(pos._keys[2].outEase[0].speed, 0);
  // Swapped spatial tangents and real AE spatial flags (keySpatialAutoBezier / keySpatialContinuous)
  assert.equal(pos._calls.readAuto, 3);
  assert.equal(pos._calls.readCont, 3);
  assert.deepEqual([...pos._keys[0].inTan], [5, 0]);
  assert.deepEqual([...pos._keys[0].outTan], [-20, 0]);
  assert.deepEqual([...pos._keys[1].inTan], [12, -4]);
  assert.deepEqual([...pos._keys[1].outTan], [-8, 4]);
  assert.equal(pos._keys[0].autoBezier, false);
  assert.equal(pos._keys[0].cont, false);
  assert.equal(pos._keys[1].autoBezier, true);
  assert.equal(pos._keys[1].cont, true);
  assert.equal(pos._keys[2].autoBezier, false);
  assert.equal(pos._keys[2].cont, true);

  // Double reversal restores exact original [0, 0.2, 2.0] timing and metadata
  assert.equal(s.run("reverseKeys", "1")[0], "ok");
  assert.equal(pos._keys.length, 3);
  assert.ok(Math.abs(pos._keys[0].time - 0) < 1e-6);
  assert.ok(Math.abs(pos._keys[1].time - 0.2) < 1e-6);
  assert.ok(Math.abs(pos._keys[2].time - 2.0) < 1e-6);
  assert.deepEqual(pos._keys.map(k => k.value), [[10, 0], [30, 50], [100, 0]]);
  assert.equal(pos._keys[0].cont, true);
  assert.equal(pos._keys[1].autoBezier, true);
  assert.equal(pos._keys[2].cont, false);

  // Rollback restores asymmetric keys [0, 0.2, 2.0] cleanly if a subsequent property fails mid-batch
  const failingProp = makeAsymProp([
    { time: 0, value: 0, inInterp: 6612, outInterp: 6612, inEase: [{ speed: 0, influence: 33 }], outEase: [{ speed: 0, influence: 33 }] },
    { time: 1, value: 100, inInterp: 6612, outInterp: 6612, inEase: [{ speed: 0, influence: 33 }], outEase: [{ speed: 0, influence: 33 }] },
  ], false);
  failingProp.setValueAtTime = () => { throw new Error("read-only property"); };
  l.property = n => n === 1 ? { matchName: "ADBE Transform Group", numProperties: 2, property: k => k === 1 ? pos : failingProp } : null;
  assert.equal(s.run("reverseKeys", "1")[0], "error");
  assert.equal(pos._keys.length, 3);
  assert.ok(Math.abs(pos._keys[0].time - 0) < 1e-6);
  assert.ok(Math.abs(pos._keys[1].time - 0.2) < 1e-6);
  assert.ok(Math.abs(pos._keys[2].time - 2.0) < 1e-6);
  assert.deepEqual(pos._keys.map(k => k.value), [[10, 0], [30, 50], [100, 0]]);
});

test("AEBridge.run guards against dropped evalScript callbacks with timeout and ignores duplicate callbacks", async () => {
  const bridgeSrc = fs.readFileSync("panel/ui/bridge.js", "utf8");
  function loadBridge(evalScript) {
    const win = {
      CATALOG: catalog,
      __adobe_cep__: { evalScript },
    };
    const ctx = { window: win, setTimeout, clearTimeout, Error, Number, String, Set, Promise, Math, decodeURIComponent };
    vm.runInNewContext(bridgeSrc, ctx);
    return win.AEBridge;
  }

  // 1. Dropped callback rejects on timeout and ignores any late callback
  let savedCb = null;
  const hangingBridge = loadBridge((_payload, cb) => { savedCb = cb; });
  await assert.rejects(
    () => hangingBridge.run("ping", [], "", { timeoutMs: 30 }),
    /did not reply within/
  );
  // Firing late callback after timeout must not throw
  assert.doesNotThrow(() => savedCb("ok|late"));

  // 2. Duplicate callback settles strictly once with first result
  const dupBridge = loadBridge((_payload, cb) => {
    cb("ok|first");
    cb("error|second");
    cb("ok|third");
  });
  const res = await dupBridge.run("ping", [], "", { timeoutMs: 200 });
  assert.deepEqual([...res], ["first"]);

  // 3. Synchronous evalScript throw rejects cleanly without hanging
  const throwBridge = loadBridge(() => { throw new Error("cep crashed"); });
  await assert.rejects(
    () => throwBridge.run("ping", [], "", { timeoutMs: 200 }),
    /cep crashed/
  );
});
