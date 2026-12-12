const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { checkES3 } = require("../tools/build");
const host = fs.readFileSync("build/panel/host.jsx", "utf8");
function group(allowed, properties = {}) {
  const children = [];
  const g = {
    get numProperties() {
      return children.length;
    },
    property(k) {
      return typeof k === "number"
        ? children[k - 1] || properties[k]
        : properties[k] || children.find((p) => p.name === k || p.matchName === k);
    },
    canAddProperty(k) {
      return Object.hasOwn(allowed, k);
    },
    addProperty(k) {
      assert.ok(g.canAddProperty(k), k);
      const p = allowed[k]();
      p.matchName = k;
      children.push(p);
      p.propertyIndex = children.length;
      p.remove = () => children.splice(children.indexOf(p), 1);
      return p;
    },
  };
  return g;
}
function prop() {
  return {
    canSetExpression: true,
    expressionEnabled: true,
    valueAtTime(){return this.value;},
    setValue(v) {
      this.value = v;
    },
  };
}
function layer(fd, start = 0) {
  const effects = group({
    "Pseudo/NasaatTM-1600":()=>group({},Object.fromEntries(["In travel (px)","In side","Out travel (px)","Out side","In stagger (%)","Out stagger (%)"].map(n=>[n,Object.assign(prop(),{value:n.endsWith("side")?1:n.includes("stagger")?10:24})]))),
    "Pseudo/NasaatAF-1500":()=>group({},Object.fromEntries(["Enable In","Enable Out","In seconds","Out seconds","Ease (%)","Motion","Side","Travel (px)"].map(n=>[n,prop()]))),
    "Pseudo/NasaatAF-1600":()=>group({},Object.fromEntries(["Enable In","Enable Out","In seconds","Out seconds","Ease (%)","Motion","In side","Out side","In travel (px)","Out travel (px)"].map(n=>[n,prop()]))),
    "ADBE Slider Control": () => group({}, { 1: prop() }),
    "ADBE Dropdown Control": () => group({}, {1: Object.assign(prop(),{setPropertyParameters(labels){this.labels=labels;}})}),
    "ADBE Checkbox Control": () => group({}, {1: prop()}),
    "ADBE Geometry2": () => group({}, {"ADBE Geometry2-0001":prop(),"ADBE Geometry2-0002":prop(),"ADBE Geometry2-0008":prop()}),
  });
  const anim = () =>
    group(
      {},
      {
        "ADBE Text Animator Properties": group({
          "ADBE Text Opacity": prop,
          "ADBE Text Position 3D": prop,
        }),
        "ADBE Text Selectors": group({
          "ADBE Text Selector": () => group({},{"ADBE Text Percent Start":prop()}),
          "ADBE Text Expressible Selector": () =>
            group(
              {},
              {
                "ADBE Text Range Type2": prop(),
                "ADBE Text Expressible Amount": prop(),
              },
            ),
        }),
      },
    );
  const anims = group({ "ADBE Text Animator": anim });
  const keys = [];
  const marks = {
    keys,
    get numKeys() {
      return keys.length;
    },
    removeKey(i) { keys.splice(i-1,1); },
    keyTime(i) {
      return keys[i - 1].time;
    },
    keyValue(i) {
      return keys[i - 1];
    },
    setValueAtTime(time, v) {
      keys.push(Object.assign(v,{time}));
      keys.sort((a, b) => a.time - b.time);
    },
    key(name) {
      const k = keys.find((x) => x.comment === name);
      if (!k) throw Error("missing");
      return k;
    },
  };
  const transform=group({},{"ADBE Opacity":prop(),"ADBE Position":prop()});
  const types = {
    "ADBE Transform Group":transform,
    "ADBE Text Properties": group({}, { "ADBE Text Animators": anims }),
    "ADBE Marker": marks,
    "ADBE Effect Parade": effects,
  };
  return {
    hasVideo:true,
    inPoint: start,
    outPoint: start + fd * 120,
    stretch: 100,
    property(k) {
      assert.ok(Object.hasOwn(types, k), "Unexpected property: " + k);
      return types[k];
    },
    anims, transform,
    marks,
    effects,
  };
}
function session(fd, layers, extras={}) {
  class CompItem {}
  let opened = 0,
    closed = 0;
  const comp = Object.assign(new CompItem(), {
    frameDuration: fd,
    selectedLayers: layers,
  });
  comp.id = 70; layers.forEach((l,i) => l.id = 100+i);
  const app = {
    project: { activeItem: comp },
    beginUndoGroup() {
      opened++;
    },
    endUndoGroup() {
      closed++;
    },
  };
  const api = vm.runInNewContext(host + "\nAETools;", {
    CompItem,
    app,
    ...extras,
    MarkerValue: class {
      getParameters() { return this.params || {}; }
      setParameters(v) { this.params = v; }
      constructor(comment) {
        this.comment = comment;
      }
    },
  });
  return {
    comp,
    run(id, args, scope) {
      return api.run(id, args, scope).split("|").map(decodeURIComponent);
    },
    counts() {
      return [opened, closed];
    },
  };
}
function rig(l, phase) {
  const a = l.anims.property("AE Tools · Move " + phase);
  const s = a.property("ADBE Text Selectors").property(1);
  return {
    based: s.property("ADBE Text Range Type2").value,
    expr: s.property("ADBE Text Expressible Amount").expression,
    position: a.property("ADBE Text Animator Properties").property(2)
      .expression,
  };
}
function weight(r, l, fd, t, i = 1, n = 1) {
  const w = vm.runInNewContext(r.expr, {
    time: t,
    inPoint: l.inPoint,
    outPoint: l.outPoint,
    thisLayer: { marker: l.marks,effect:name=>Object.assign(field=>l.effects.property(name).property(field).value,{active:true}) },
    thisComp: { frameDuration: fd },
    textIndex: i,
    textTotal: n,
  });
  assert.equal(w.length, 3);
  assert.equal(w[0], w[2]);
  return w[0];
}
test("four directional reference variants: order, travel, unit, opacity window and independently editable distance", () => {
  for (const isExit of [false, true])
    for (const second of [0, 1]) {
      const fd = 1 / 25,
        l = layer(fd, 2),
        st = session(fd, [l]),
        phase = isExit ? "OUT" : "IN";
      assert.equal(
        st.run(
          isExit ? "textMoveOut" : "textMoveIn",
          [second, second, 24, 30, 10].join(","),
        )[0],
        "ok",
      );
      const r = rig(l, phase);
      assert.equal(r.based, second ? 3 : 4);
      checkES3(r.expr, "selector expression");
      checkES3(r.position, "position expression");
      const effect = l.effects
        .property("AE Tools · Text Motion").property(isExit?"Out travel (px)":"In travel (px)");
      const position = () =>
        vm.runInNewContext(r.position, {
          value: [0, 0, 0],
          thisLayer: { effect: name=>Object.assign(field=>l.effects.property(name).property(field).value,{active:true}) },
        });
      assert.equal(position()[1], second ? -24 : 24);
      effect.setValue(7);
      assert.equal(position()[1], second ? -7 : 7);
      const begin = isExit ? l.marks.keys[0].time : l.inPoint,
        end = isExit ? l.outPoint - fd : l.marks.keys.at(-1).time;
      assert.deepEqual(l.marks.keys.map(k => k.comment), [isExit ? "Out" : "In"]);
      for (const i of [1, 2, 3]) {
        assert.ok(
          Math.abs(weight(r, l, fd, begin, i, 3) - (isExit ? 0 : 100)) < 1e-8,
        );
        assert.ok(
          Math.abs(weight(r, l, fd, end, i, 3) - (isExit ? 100 : 0)) < 1e-8,
        );
      }
      const mid = (begin + end) / 2;
      // Sample ordering reverses with variant and the mirrored exit.
      assert.equal(
        weight(r, l, fd, mid, 1, 3) < weight(r, l, fd, mid, 3, 3),
        !second,
      );
      assert.deepEqual(st.counts(), [1, 1]);
    }
});
test("measured interior Bezier samples and mirrored exit survive marker retiming at fractional FPS", () => {
  // Parametric cubic at t=.5 -> x=.27125 and y=.75875 (independent analytic fixture).
  const x = (3 * 0.23 + 3 * 0.16 + 1) / 8,
    y = (3 * 0.69 + 3 * 1 + 1) / 8;
  for (const fps of [24000 / 1001, 25, 30000 / 1001, 60]) {
    const fd = 1 / fps,
      l = layer(fd, -0.25),
      st = session(fd, [l]);
    st.run("textMoveIn", "0,0,0,30,10");
    st.run("textMoveOut", "1,1,0,30,10");
    const ri = rig(l, "IN"),
      ro = rig(l, "OUT");
    const end = l.marks.key("In");
    end.time += 7.5 * fd;
    assert.ok(
      Math.abs(
        weight(ri, l, fd, l.inPoint + (end.time - l.inPoint) * x) -
          100 * (1 - y),
      ) < 0.001,
    );
    const a = l.marks.key("Out").time,
      b = l.outPoint - fd;
    assert.ok(
      Math.abs(weight(ro, l, fd, a + (b - a) * (1 - x)) - 100 * (1 - y)) <
        0.001,
    );
    l.outPoint += 10 * fd;
    assert.ok(weight(ro, l, fd, b) < 100);
    assert.equal(weight(ro, l, fd, l.outPoint - fd), 100);
    end.time = 0;
    assert.equal(weight(ri, l, fd, 0), 0);
    l.marks.keys.splice(l.marks.keys.indexOf(end), 1);
    assert.equal(weight(ri, l, fd, l.inPoint + 30 * fd), 0);
  }
});
test("no partial batch for marker collision, overlapping phases, duplicate rig or short layer", () => {
  const f = 1 / 25,
    l = layer(f),
    b = layer(f),
    s = session(f, [l, b]);
  b.marks.setValueAtTime(30 * f, { comment: "editorial" });
  assert.equal(s.run("textMoveIn", "0,0,24,30,10")[0], "error");
  assert.deepEqual(s.counts(), [0, 0]);
  assert.equal(l.effects.numProperties, 0);
  b.marks.keys.pop();
  assert.equal(s.run("textMoveIn", "0,0,24,30,10")[0], "ok");
  assert.equal(s.run("textMoveIn", "0,0,24,30,10")[0], "error");
  assert.equal(s.run("textMoveOut", "0,0,24,110,10")[0], "error");
  assert.equal(s.run("textMoveOut", "0,0,24,600,10")[0], "error");
  assert.deepEqual(s.counts(), [1, 1]);
  assert.equal(b.marks.numKeys, 1);
});

test("two-second paired motion at 24, 25 and 50 fps; four pass-through travel directions (inverted Out side)", () => {
  for (const fps of [24,25,50,30000/1001]) for (const direction of [0,1,2,3]) {
    const fd = 1/fps, l = layer(fd,1), s = session(fd,[l]);
    l.outPoint = 8;
    assert.equal(s.run("textMoveBoth",[0,direction,36,0,10].join(","))[0],"ok");
    const dt = Math.round(2*fps)*fd;
    assert.ok(Math.abs(l.marks.key("In").time - 1 - dt) < 1e-8);
    assert.ok(Math.abs(l.marks.key("Out").time - (8-dt)) < 1e-8);
    for (const phase of ["IN","OUT"]) {
      const state = rig(l,phase);
      const offset = Array.from(vm.runInNewContext(state.position,{value:[0,0],thisLayer:{effect:name=>Object.assign(field=>l.effects.property(name).property(field).value,{active:true})}}));
      const expectedDir = phase === "OUT" ? (direction ^ 1) : direction;
      assert.deepEqual(offset,[[0,36],[0,-36],[-36,0],[36,0]][expectedDir]);
      const begin = phase === "IN" ? l.inPoint : l.marks.key("Out").time;
      const end = phase === "IN" ? l.marks.key("In").time : l.outPoint-fd;
      assert.equal(weight(state,l,fd,begin), phase === "IN" ? 100 : 0);
      assert.equal(weight(state,l,fd,end), phase === "IN" ? 0 : 100);
    }
    assert.deepEqual(s.counts(),[1,1]);
  }
});
test("inspect, replace, remove per phase and re-add; foreign cues and another phase survive", () => {
  const fd = 1/25, l = layer(fd,1), s = session(fd,[l]);
  const scope = () => s.run("inspectMotion","").at(-1);
  l.marks.setValueAtTime(1.5,{comment:"Editorial"});
  assert.equal(s.run("textMoveBoth","0,2,24,0,10")[0],"ok");
  assert.deepEqual(s.run("inspectMotion","").slice(1,6),["1","1","1","0,2,24,0,10","0,3,24,0,10"]);
  assert.equal(s.run("textMotion","0,0,1,3,80,36,20","70:999")[0],"error");
  assert.equal(s.run("textMotion","0,0,1,3,80,36,20",scope())[0],"ok");
  assert.equal(s.run("inspectMotion","")[4],"1,3,80,36,20");
  assert.equal(l.effects.numProperties,1);
  assert.equal(s.run("textMotion","1,0,0,0,0,0,0",scope())[0],"ok");
  assert.equal(l.anims.numProperties,1);
  assert.deepEqual(l.marks.keys.map(k=>k.comment),["Editorial","Out"]);
  assert.equal(s.run("textMotion","1,2,0,0,0,0,0",scope())[0],"ok");
  assert.equal(l.anims.numProperties,0);
  assert.equal(l.effects.numProperties,0);
  assert.deepEqual(l.marks.keys.map(k=>k.comment),["Editorial"]);
  assert.equal(s.run("textMoveBoth","0,0,24,0,10")[0],"ok");
});
test("short pair fits distinct markers and keeps a reused artist marker when removed", () => {
  const fd = 1/25, l = layer(fd), s = session(fd,[l]), scope = () => s.run("inspectMotion","").at(-1);
  l.outPoint = 1;
  const artist = {comment:"In",getParameters:()=>({})};
  l.marks.setValueAtTime(12*fd,artist);
  assert.equal(s.run("textMoveBoth","0,0,0,0,10")[0],"ok");
  assert.ok(l.marks.key("Out").time > l.marks.key("In").time);
  assert.equal(s.run("textMotion","1,2,0,0,0,0,0",scope())[0],"ok");
  assert.equal(l.marks.numKeys,1);
  assert.equal(l.marks.key("In"),artist);
});
test("legacy 1.1 exit removal cleans both long cues; unrelated marks are retained", () => {
  const fd=1/25, l=layer(fd), s=session(fd,[l]), scope=() => s.run("inspectMotion","").at(-1);
  s.run("textMoveOut","0,0,24,30,10");
  const selector=l.anims.property(1).property("ADBE Text Selectors").property(1).property("ADBE Text Expressible Amount");
  selector.expression=selector.expression.replace("// AE Tools motion 1.4","").replace('"Out"','"AE Tools · Move OUT START"');
  l.marks.keys[0].comment="AE Tools · Move OUT START";
  l.marks.setValueAtTime(l.outPoint-fd,{comment:"AE Tools · Move OUT END",getParameters:()=>({})});
  l.marks.setValueAtTime(fd,{comment:"Out",getParameters:()=>({})});
  assert.equal(s.run("textMotion","1,1,0,0,0,0,0",scope())[0],"ok");
  assert.deepEqual(l.marks.keys.map(k=>k.comment),["Out"]);
  assert.equal(l.effects.numProperties,0);
});

test("an edit to the same selected layer invalidates an open motion editor", () => {
  const fd=1/25, l=layer(fd), s=session(fd,[l]);
  s.run("textMoveIn","0,0,24,30,10");
  const old=s.run("inspectMotion","").at(-1);
  l.marks.key("In").time += fd;
  assert.equal(s.run("textMotion","1,0,0,0,0,0,0",old)[0],"error");
  assert.equal(l.anims.numProperties,1);
});
test("Auto Fader controls, shared markers, live cubic, movement and repeated application",()=>{
  for (const fps of [24,50,30000/1001]) {
    const fd=1/fps,l=layer(fd,2),s=session(fd,[l]),args="0,20,20,100,0,0,24";
    l.outPoint=10;
    assert.equal(s.run("autoFader",args)[0],"ok");
    const controls=l.effects, rig=controls.property("AE Tools · Auto Fader");
    const evalAt=(property,t,value)=>vm.runInNewContext(l.transform.property(property).expression,{
      time:t,value,thisComp:{frameDuration:fd},inPoint:l.inPoint,outPoint:l.outPoint,
      thisLayer:{marker:l.marks,effect:name=>Object.assign(field=>controls.property(name).property(field),{active:true})}
    });
    const alpha=t=>evalAt("ADBE Opacity",t,75);
    const move=t=>Array.from(evalAt("ADBE Position",t,[4,5]));
    const set=(name,v)=>rig.property(name).setValue(v);
    const end=l.marks.key("In").time, out=l.marks.key("Out").time;
    assert.ok(Math.abs(end-2-Math.round(2*fps)*fd)<1e-8);
    assert.equal(alpha(2),0);assert.equal(alpha(end),75);assert.equal(alpha(out),75);
    assert.equal(alpha(10-fd),0);
    assert.ok(Math.abs(alpha(2+(end-2)*.27125)/75-.75875)<.00001);
    assert.equal(s.run("autoFader",args)[1],"Already up to date.");
    assert.equal(controls.numProperties,1);
    set("Ease (%)",0);set("Motion",1);set("Side",3);
    assert.deepEqual(move(2),[-20,5]);assert.deepEqual(move(end),[4,5]);assert.deepEqual(move(10-fd),[-20,5]);
    set("Enable Out",0);assert.equal(alpha(10-fd),75);
    set("In seconds",end-2+1);
    assert.ok(Math.abs(alpha(2+(end-2+1)/2)-37.5)<1e-6);
    l.marks.key("In").time+=.5;
    assert.ok(Math.abs(alpha(2+(end-2+1.5)/2)-37.5)<1e-6);
  }
});
test("removing text animation preserves a shared active fader, artist cues and live dropdown edits",()=>{
  const l=layer(1/25),s=session(1/25,[l]);l.outPoint=9;
  assert.equal(s.run("textMoveBoth","0,0,32,0,10")[0],"ok");
  l.effects.property("AE Tools · Text Motion").property("In side").setValue(4);
  assert.equal(s.run("inspectMotion","")[4],"0,3,32,0,10");
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  assert.equal(s.run("removeMotion","1,2")[0],"ok");
  assert.equal(l.anims.numProperties,0);assert.equal(l.effects.numProperties,1);
  assert.deepEqual(l.marks.keys.map(k=>k.comment),["In","Out"]);
  assert.equal(s.run("removeMotion","1,2")[1],"Already up to date.");
});
test("Auto Fader preflights last selection and preserves unrelated marker at same time",()=>{
  const a=layer(1/25),b=layer(1/25),s=session(1/25,[a,b]);b.marks.setValueAtTime(2,{comment:"Editorial"});
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"error");
  assert.deepEqual(s.counts(),[0,0]);assert.equal(a.effects.numProperties,0);
});

test("one-click removal clears Move and Reveal on retimed text, keeps unowned cues and skips nontext layers",()=>{
  const fd=1/25,l=layer(fd),s=session(fd,[l]);
  assert.equal(s.run("textReveal","12,1,12")[0],"ok");
  assert.equal(s.run("textMoveIn","0,0,24,12,10")[0],"ok");
  l.marks.key("Out").label=4;
  l.stretch=75;
  const mixed=session(fd,[l,{property:()=>null}]);
  assert.equal(mixed.run("removeMotion","")[0],"ok");
  assert.equal(l.anims.numProperties,0);assert.equal(l.effects.numProperties,0);
  assert.deepEqual(l.marks.keys.map(k=>k.comment),["Out"]);
});

test("Manage inspects, repairs and removes changed and renamed text rigs without touching artist animators",()=>{
  const fd=1/25,l=layer(fd),s=session(fd,[l]);
  assert.equal(s.run("textMoveBoth","0,0,24,30,10")[0],"ok");
  const a=l.anims.property("AE Tools · Move IN");
  a.name="Adjusted intro";
  a.property("ADBE Text Selectors").property(1).property("ADBE Text Expressible Amount").expression="value";
  l.effects.property("AE Tools · Text Motion").remove();
  const artist=l.anims.addProperty("ADBE Text Animator");artist.name="Type bounce";
  const artistPos=artist.property("ADBE Text Animator Properties").addProperty("ADBE Text Position 3D");
  artistPos.expression='thisLayer.effect("AE Tools · Move IN travel (px)")(1)';
  const partial=s.run("inspectMotion","");
  assert.equal(partial[4],"edited");
  assert.equal(s.run("textMotion","0,0,0,2,55,30,10",partial.at(-1))[0],"ok");
  assert.equal(s.run("inspectMotion","")[4],"0,2,55,30,10");
  const out=l.anims.property("AE Tools · Move OUT");
  out.property("ADBE Text Selectors").property(1).remove();
  l.effects.addProperty("ADBE Slider Control").name="AE Tools · Move OUT travel (px)";
  assert.equal(s.run("removeMotion","")[0],"ok");
  assert.equal(l.anims.numProperties,1);assert.equal(l.anims.property(1).name,"Type bounce");
  assert.equal(l.effects.numProperties,0);assert.equal(l.marks.numKeys,0);
});
test("scope guard catches changed attributes on an incomplete phase, removal preserves unrelated orphan markers",()=>{
  const l=layer(1/25),s=session(1/25,[l]);
  s.run("textMoveIn","0,1,24,30,10");
  l.anims.property(1).remove();
  const old=s.run("inspectAnimations","").at(-1);
  l.effects.property("AE Tools · Text Motion").property("In travel (px)").setValue(91);
  assert.equal(s.run("textMotion","1,0,0,0,0,0,0",old)[0],"error");
  l.marks.setValueAtTime(4,{comment:"Production",getParameters:()=>({})});
  assert.equal(s.run("removeMotion","")[0],"ok");
  assert.deepEqual(l.marks.keys.map(m=>m.comment),["Production"]);
});
test("grouped fader preserves unrelated transform expressions and keeps Z and the base position with motion off",()=>{
  const a=layer(1/25),b=layer(1/25),s=session(1/25,[a,b]);
  b.transform.property("ADBE Opacity").expression="wiggle(1,10)";
  assert.match(s.run("autoFader","0,20,20,100,0,0,24")[1],/custom transform expression/);
  assert.equal(a.effects.numProperties,0);assert.equal(b.transform.property("ADBE Opacity").expression,"wiggle(1,10)");
  const st=session(1/25,[a]);assert.equal(st.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  const fx=a.effects.property(1);
  const e=a.transform.property("ADBE Position").expression; checkES3(e,"shipped float/vector expression");
  const args={thisComp:{frameDuration:1/25},inPoint:0,outPoint:4.8,time:0,value:[5,10,15],thisLayer:{marker:a.marks,effect:()=>Object.assign(n=>fx.property(n),{active:true})}};
  assert.deepEqual(Array.from(vm.runInNewContext(e,args)),[5,10,15]);fx.property("Motion").setValue(1);
  assert.deepEqual(Array.from(vm.runInNewContext(e,args)),[5,34,15]);
});
test("queued preset registration isolates multi-selection; a registered schema adds one effect per target",()=>{
  const a=layer(1/25),b=layer(1/25),ls=[a,b], fakeFile=()=>({parent:{fsName:"/panel"},exists:true});
  const s=session(1/25,ls,{File:fakeFile,$:{fileName:"host.jsx"}});
  Object.defineProperty(s.comp,"selectedLayers",{get:()=>ls.filter(l=>l.selected)});
  let registered=false,imports=0;
  for (const l of ls) {
    l.selected=true;
    const available=l.effects.canAddProperty;
    l.effects.canAddProperty=id=>id==="Pseudo/NasaatAF-1500"?registered:available(id);
    l.applyPreset=()=>{
      assert.deepEqual(s.comp.selectedLayers,[l]);registered=true;imports++;
      l.effects.addProperty("Pseudo/NasaatAF-1500");
    };
  }
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  assert.equal(imports,1);assert.deepEqual(s.comp.selectedLayers,ls);
  assert.deepEqual(ls.map(l=>l.effects.numProperties),[1,1]);
});
test("a standard 1.4 fade migrates to one effect and retains changed timing controls; hand-edited drivers stay intact",()=>{
  const old=fs.readFileSync("host/expressions/movement-curve.js","utf8")+fs.readFileSync("tests/fixtures/fader-1.4.js","utf8");
  for (const changed of [false,true]) {
    const l=layer(1/25),s=session(1/25,[l]),vals=[1,0,0.75,1.8,45,0,4,42];
    for(const [i,name] of ["Enable In","Enable Out","In seconds","Out seconds","Ease (%)","Motion","Side","Travel (px)"].entries()){
      const type=i===6?"ADBE Dropdown Control":[0,1,5].includes(i)?"ADBE Checkbox Control":"ADBE Slider Control";
      const fx=l.effects.addProperty(type);fx.name="AF · "+name;fx.property(1).setValue(vals[i]);
    }
    const rig=l.effects.addProperty("ADBE Geometry2");rig.name="AE Tools · Auto Fader";
    rig.property("ADBE Geometry2-0001").setValue([100,100]);
    for(const [i,n] of ["ADBE Geometry2-0008","ADBE Geometry2-0002"].entries()){
      const p=rig.property(n);p.setValue(i?[100,100]:100);
      p.expression="// AE Tools Auto Fader 1.4\nvar baseIn=2, baseOut=2, isPosition="+Boolean(i)+";\n"+old+(changed?"\n// artist edit":"");
    }
    const result=s.run("autoFader","0,20,20,100,0,0,24");
    assert.equal(result[0],changed?"error":"ok",result[1]);
    assert.equal(l.effects.numProperties,changed?9:1);
    if (!changed) assert.equal(l.effects.property(1).property("In seconds").value,0.75);
  }
});
function footage(l) {
  const original=l.property.bind(l);
  l.property=k=>k==="ADBE Text Properties"?null:original(k);
  return l;
}
test("all-animation manager handles mixed layers, phase cleanup, re-enable and final reapply",()=>{
  const fd=1/25, text=layer(fd), video=footage(layer(fd)), s=session(fd,[text,video]);
  const solo=session(fd,[text]); s.comp.selectedLayers[1].id=101;
  assert.equal(solo.run("textMoveBoth","0,1,32,0,10")[0],"ok");
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  const snap=()=>s.run("inspectAnimations","");
  assert.deepEqual(snap().slice(1,5),["2","1","2","0"]);
  const a=video.transform.property("ADBE Opacity");a.numKeys=2;
  assert.equal(s.run("removeMotion","0,0",snap().at(-1))[0],"ok");
  for (const l of [text,video]) {
    assert.deepEqual(l.marks.keys.map(k=>k.comment),["Out"]);
    assert.equal(l.effects.property("AE Tools · Auto Fader").property("Enable In").value,0);
    assert.equal(l.effects.property("AE Tools · Auto Fader").property("Enable Out").value,1);
  }
  assert.equal(text.anims.numProperties,1);assert.equal(text.effects.numProperties,2);
  const oldScope=snap().at(-1);
  video.effects.property(1).property("Ease (%)").setValue(35);
  assert.equal(s.run("editFader","1,0,20,20,100,0,0,0,24,24",oldScope)[0],"error");
  assert.equal(s.run("editFader","1,0,20,20,100,0,0,0,24,24",snap().at(-1))[0],"ok");
  for(const l of [text,video])assert.deepEqual(l.marks.keys.map(k=>k.comment),["In","Out"]);
  const editorial=video.effects.addProperty("ADBE Slider Control");editorial.name="Exposure";
  const artist=video.transform.property("ADBE Position");artist.expression="value + [2,3]";
  assert.equal(s.run("removeMotion","")[0],"ok");
  assert.equal(text.effects.numProperties,0);assert.equal(video.effects.numProperties,1);
  assert.equal(artist.expression,"value + [2,3]");assert.equal(a.expression,"");assert.equal(a.numKeys,2);
  assert.equal(text.marks.numKeys+video.marks.numKeys,0);assert.equal(s.run("removeMotion","")[1],"Already up to date.");
  artist.expression="";
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  assert.equal(solo.run("textMoveBoth","0,1,32,0,10")[0],"ok");
});
test("legacy dynamic dropdown and slider orphans can be removed or repaired on apply",()=>{
  for (const removeFirst of [true,false]) {
    const l=layer(1/25),s=session(1/25,[l]);
    const menu=l.effects.addProperty("ADBE Dropdown Control");menu.name="AE Tools · Move IN side";
    menu.matchName="Pseudo/Generated-ID";menu.property(1).isDropdownEffect=true;
    const slider=l.effects.addProperty("ADBE Slider Control");slider.name="AE Tools · Move IN travel (px) 2";
    const artist=l.effects.addProperty("ADBE Geometry2");artist.name="AE Tools · Move IN side";
    if(removeFirst){assert.equal(s.run("removeMotion","")[0],"ok");assert.equal(l.effects.numProperties,1);}
    assert.equal(s.run("textMoveBoth","0,0,24,0,10")[0],"ok");
    assert.equal(l.effects.numProperties,2);assert.equal(l.effects.property(1),artist);
    assert.equal(l.effects.property(2).matchName,"Pseudo/NasaatTM-1600");
    assert.equal(s.run("removeMotion","")[0],"ok");assert.equal(l.effects.numProperties,1);
  }
});
test("removal clears fader drivers when the effect was deleted manually and preserves annotated or artist cues",()=>{
  const l=footage(layer(1/25)),s=session(1/25,[l]);
  assert.equal(s.run("autoFader","0,20,20,100,1,0,50")[0],"ok");
  l.effects.property(1).remove();
  const alpha=l.transform.property("ADBE Opacity");alpha.expression=alpha.expression.replaceAll("\n","\r\n");
  l.marks.key("Out").label=4;
  assert.equal(s.run("removeMotion","")[0],"ok");
  assert.equal(alpha.expression,"");assert.equal(l.transform.property("ADBE Position").expression,"");
  assert.deepEqual(l.marks.keys.map(k=>k.comment),["Out"]);
});
test("character reveal can keep only Out, re-enable In with new timing and remove the final phase",()=>{
  const fd=1/25,l=layer(fd),s=session(fd,[l]),scope=()=>s.run("inspectAnimations","").at(-1);
  assert.equal(s.run("textReveal","12,1,12")[0],"ok");
  assert.equal(s.run("removeMotion","3,0",scope())[0],"ok");
  assert.equal(l.marks.keys.length,1);assert.equal(l.marks.keys[0].comment,"Out");
  const start=l.anims.property(1).property("ADBE Text Selectors").property(1).property("ADBE Text Percent Start");
  assert.equal(vm.runInNewContext(start.expression,{time:0,inPoint:0,outPoint:l.outPoint,thisComp:{frameDuration:fd},thisLayer:{marker:l.marks}}),100);
  assert.equal(s.run("editReveal","0,24,12",scope())[0],"ok");
  assert.equal(l.marks.key("In").time,24*fd);assert.equal(s.run("inspectAnimations","").at(-2),"24,12");
  assert.equal(s.run("removeMotion","3,1",scope())[0],"ok");assert.equal(l.marks.numKeys,1);
  assert.equal(s.run("removeMotion","3,0",scope())[0],"ok");assert.equal(l.anims.numProperties+l.marks.numKeys,0);
});
test("first registration of grouped Text Motion isolates the target and shares one effect across phases",()=>{
  const a=layer(1/25),b=layer(1/25),layers=[a,b],s=session(1/25,layers,{File:()=>({parent:{fsName:"/panel"},exists:true}),$:{fileName:"host.jsx"}});
  Object.defineProperty(s.comp,"selectedLayers",{get:()=>layers.filter(l=>l.selected)});
  let registered=false,imports=0;
  for(const l of layers){
    l.selected=true;const old=l.effects.canAddProperty;
    l.effects.canAddProperty=k=>k==="Pseudo/NasaatTM-1600"?registered:old(k);
    l.applyPreset=()=>{assert.deepEqual(s.comp.selectedLayers,[l]);registered=true;imports++;l.effects.addProperty("Pseudo/NasaatTM-1600");};
  }
  assert.equal(s.run("textMoveBoth","0,2,55,0,10")[0],"ok");assert.equal(imports,1);
  assert.deepEqual(s.comp.selectedLayers,layers);for(const l of layers){assert.equal(l.effects.numProperties,1);assert.equal(l.anims.numProperties,2);}
});
test("grouped text effect bypass restores the text, and stagger follows its per-phase live parameter",()=>{
  const fd=1/25,l=layer(fd),s=session(fd,[l]);
  s.run("textMoveBoth","0,0,24,30,10");
  const fx=l.effects.property(1);fx.property("In stagger (%)").setValue(40);
  assert.equal(s.run("inspectMotion","")[4],"0,0,24,30,40");
  const origin=rig(l,"IN");
  for (const active of [false,true]){
    const ctx={value:[0,0,0],time:0,inPoint:0,outPoint:l.outPoint,textIndex:1,textTotal:3,thisComp:{frameDuration:fd},
      thisLayer:{marker:l.marks,effect:()=>Object.assign(k=>fx.property(k).value,{active})}};
    assert.equal(vm.runInNewContext(origin.expr,ctx)[0],active?100:0);
    assert.equal(vm.runInNewContext(origin.position,ctx)[1],active?24:0);
  }
});

test("manager uses captured values when AE cannot read a legacy menu a second time", () => {
  const fd=1/25, l=layer(fd), s=session(fd,[l]);
  assert.equal(s.run("textMoveIn","0,0,32,30,10")[0],"ok");
  l.effects.property("AE Tools · Text Motion").remove();
  const slider=l.effects.addProperty("ADBE Slider Control");
  slider.name="AE Tools · Move IN travel (px)";
  slider.property(1).setValue(32);
  const menu=l.effects.addProperty("ADBE Dropdown Control");
  menu.name="AE Tools · Move IN side";
  let reads=0;
  Object.defineProperty(menu.property(1),"value",{get(){
    if (++reads>1) throw new TypeError("null is not an object");
    return 3;
  }});
  const position=l.anims.property(1).property("ADBE Text Animator Properties").property("ADBE Text Position 3D");
  position.expression='var side = Math.round(thisLayer.effect("AE Tools · Move IN side")(1));\n'
    +'var d=thisLayer.effect("AE Tools · Move IN travel (px)")(1);\nvalue.length===3 ? [d,0,0] : [d,0];';

  const report=s.run("inspectAnimations","");
  assert.equal(report[0],"ok",report[1]);
  assert.equal(report[8],"0,2,32,30,10");
  assert.equal(reads,1);
});

test("manager opens on absent and unreadable grouped controls and still clears the affected effects", () => {
  const fd=1/25, l=layer(fd), s=session(fd,[l]);
  assert.equal(s.run("textMoveBoth","0,0,24,30,10")[0],"ok");
  assert.equal(s.run("autoFader","0,12,12,100,0,0,24")[0],"ok");
  const textEffect=l.effects.property("AE Tools · Text Motion");
  const textProperty=textEffect.property.bind(textEffect);
  textEffect.property=key=>key==="In travel (px)" ? null : textProperty(key);
  const fade=l.effects.property("AE Tools · Auto Fader");
  Object.defineProperty(fade.property("Ease (%)"),"value",{get(){throw new TypeError("null is not an object");}});
  const report=s.run("inspectAnimations","");
  assert.equal(report[0],"ok",report[1]);
  assert.equal(report[5],"edited");assert.equal(report[8],"edited");
  assert.equal(report[9],"0,1,24,30,10");
  assert.equal(s.run("removeMotion","0,2",report.at(-1))[0],"ok");
  assert.equal(l.effects.numProperties,0);assert.equal(l.anims.numProperties,0);
});

test("selection polling reads only layer IDs and untagged markers survive manager cleanup",()=>{
  const fd=1/25, a=layer(fd), b=layer(fd), s=session(fd,[a,b]);
  const ids=s.comp.selectedLayers.map(l=>l.id).sort().join(",");
  assert.deepEqual(s.run("animationSelection",""),["ok",s.comp.id+":"+ids]);
  assert.equal(s.run("textMoveBoth","0,0,32,30,10")[0],"ok");
  a.marks.setValueAtTime(3,{comment:"Editorial",getParameters:()=>null});
  assert.equal(s.run("inspectAnimations","")[0],"ok");
  assert.equal(s.run("removeMotion","0,2")[0],"ok");
  assert.deepEqual(a.marks.keys.map(k=>k.comment),["Editorial"]);
});

test("dock eraser clears paired text and shape fader without reading text settings",()=>{
  const fd=1/25, t=layer(fd), shape=footage(layer(fd)), s=session(fd,[t]);
  assert.equal(s.run("textMoveBoth","0,0,24,0,10")[0],"ok");
  s.comp.selectedLayers=[shape];
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  const fx=t.effects.property("AE Tools · Text Motion");
  let reads=0;
  for(const phase of ["In","Out"]) for(const field of [" side"," travel (px)"," stagger (%)"]) {
    Object.defineProperty(fx.property(phase+field),"value",{get(){reads++;throw Error("unavailable");}});
  }
  s.comp.selectedLayers=[shape,t];
  assert.equal(s.run("removeMotion","0,2")[0],"ok");
  assert.equal(reads,0);
  assert.equal(t.anims.numProperties+t.effects.numProperties+t.marks.numKeys,0);
  assert.equal(shape.effects.numProperties+shape.marks.numKeys,0);
  assert.equal(s.run("inspectAnimations","")[0],"ok");
});

test("eraser follows a renamed legacy control even beside original and numbered leftovers",()=>{
  const t=layer(1/25), s=session(1/25,[t]);
  assert.equal(s.run("textMoveBoth","0,0,24,0,10")[0],"ok");
  const pos=t.anims.property(1).property("ADBE Text Animator Properties").property("ADBE Text Position 3D");
  pos.expression='var d = thisLayer.effect("My travel")(1);\nvalue.length===3 ? [0,d,0] : [0,d];';
  for(const name of ["My travel","AE Tools · Move IN travel (px)","AE Tools · Move IN travel (px) (2)","Artist slider"]){
    t.effects.addProperty("ADBE Slider Control").name=name;
  }
  assert.equal(s.run("removeMotion","0,2")[0],"ok");
  assert.equal(t.effects.numProperties,1);
  assert.equal(t.effects.property(1).name,"Artist slider");
});

function timingLayer(index,fd=1/25,names=["In","Out"]) {
  const l=layer(fd);Object.assign(l,{index,inPoint:1,outPoint:8+fd,startTime:0});
  l.marks.setValueAtTime(3,{comment:names[0],chapter:"Intro notes",label:3});
  l.marks.setValueAtTime(6,{comment:names[1]});
  return l;
}
function near(actual,wanted){assert.ok(Math.abs(actual-wanted)<1e-8,actual+" != "+wanted);}
function shift(s,args){const result=s.run("transitionShifter",args.join(","));assert.equal(result[0],"ok",result[1]);}
test("shifts full transitions or markers independently, including TR cues and fractional frame rates",()=>{
  for(const fd of [1/25,1001/24000])for(const target of [0,1,2,3]){
    const a=timingLayer(3,fd),b=timingLayer(1,fd,["TR In","TR Out"]),s=session(fd,[a,b]);
    shift(s,[0,target,0,0,0,5,1]);
    for(const l of [a,b]){
      near(l.inPoint,1+(target===0?5*fd:0));near(l.outPoint,8+fd+(target===1?5*fd:0));
      near(l.marks.keys[0].time,3+(target%2===0?5*fd:0));near(l.marks.keys[1].time,6+(target%2===1?5*fd:0));
      assert.equal(l.marks.keys[0].chapter,"Intro notes");assert.equal(l.marks.keys[0].label,3);
    }
  }
});
test("all six playhead targets and a separate legacy Out end use the intended edge",()=>{
  const fd=1/25;
  for(let target=0;target<6;target++){
    const l=timingLayer(1),s=session(fd,[l]);
    const anchor=[1,3,3,6,8,6][target];s.comp.time=anchor+3*fd;
    shift(s,[2,0,0,target,0,1,1]);
    near(l.inPoint,1+([0,1].includes(target)?3*fd:0));
    near(l.outPoint,8+fd+([3,4].includes(target)?3*fd:0));
    near(l.marks.keys[target<3?0:1].time,(target<3?3:6)+3*fd);
  }
  const l=timingLayer(1,fd,["AE Tools · Move IN END","AE Tools · Move OUT START"]),s=session(fd,[l]);
  l.marks.setValueAtTime(7,{comment:"AE Tools · Move OUT END"});
  s.comp.time=7.4;shift(s,[2,0,0,4,0,1,1]);
  near(l.marks.key("AE Tools · Move OUT END").time,7.4);near(l.marks.key("AE Tools · Move OUT START").time,6.4);
});
test("stagger anchors the first ordered item and creates the exact signed spacing",()=>{
  const fd=1/25;
  for(const target of [0,1,2])for(const order of [0,1,2,3]){
    const layers=[timingLayer(2),timingLayer(3),timingLayer(1)],s=session(fd,layers);
    const selected=layers.slice();
    shift(s,[1,0,target,0,order,5,0]);
    const ordered=order===3?selected:selected.slice().sort((a,b)=>order===1?b.index-a.index:a.index-b.index);
    const anchor=l=>target===0?l.startTime:target===1?l.inPoint:l.marks.key("Out").time;
    const anchors=ordered.map(anchor);if(order===2)anchors.sort((a,b)=>b-a);
    const first=[0,1,6][target];anchors.forEach((v,i)=>near(v,first-i*5*fd));
    if(target===1)for(const l of layers)near(l.marks.key("In").time-l.inPoint,2);
    if(target===2)for(const l of layers)near(l.outPoint-l.marks.key("Out").time,2+fd);
  }
});
test("shifter preflights the entire selection and rolls back earlier layers after a failed marker write",()=>{
  const fd=1/25,a=timingLayer(1),b=timingLayer(2),s=session(fd,[a,b]);
  b.marks.setValueAtTime(3+fd,{comment:"Editorial"});
  assert.equal(s.run("transitionShifter","0,0,0,0,0,1,1")[0],"error");near(a.inPoint,1);
  b.marks.removeKey(2);
  const original=b.marks.setValueAtTime;let failOnce=true;
  b.marks.setValueAtTime=(t,v)=>{if(failOnce){failOnce=false;throw Error("write rejected");}original(t,v);};
  assert.equal(s.run("transitionShifter","0,0,0,0,0,1,1")[0],"error");
  for(const l of [a,b]){near(l.inPoint,1);near(l.marks.key("In").time,3);assert.equal(l.marks.numKeys,2);}
  b.marks.setValueAtTime(4,{comment:"TR In"});
  assert.equal(s.run("transitionShifter","0,0,0,0,0,1,1")[0],"error");near(a.marks.key("In").time,3);
});
test("align accounts for the Auto Fader duration offset while marker align uses the exact cue",()=>{
  for(const target of [1,2,3,5]){
    const fd=1/25,l=footage(layer(fd)),s=session(fd,[l]);l.outPoint=10;
    assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
    const exit=target>2,fx=l.effects.property(1),name=exit?"Out":"In";
    fx.property(name+" seconds").setValue(3);
    const old=l.marks.key(name).time, offset=exit?-1:1;
    s.comp.time=old+0.2;
    shift(s,[2,0,0,target,0,1,1]);
    near(l.marks.key(name).time+([1,3].includes(target)?offset:0),s.comp.time);
  }
});

test("whole-layer stagger works on reversed or unmarked footage without reading marker properties",()=>{
  const a={index:1,inPoint:1,outPoint:3,startTime:1,stretch:100},
    b={index:2,inPoint:2,outPoint:5,startTime:9,stretch:-100},s=session(1/25,[a,b]);
  shift(s,[1,0,0,0,0,5,1]);near(a.startTime,1);near(b.startTime,8.2);
});

test("relative travel resolves from the requested axis of the active composition for new text and layer motion",()=>{
  for(const [width,height] of [[1280,720],[1920,1080],[3840,2160],[1080,1920]]){
    for(const side of [0,1,2,3]){
      const l=layer(1/25,0),s=session(1/25,[l]);l.outPoint=10;
      Object.assign(s.comp,{width,height});const expected=Math.round(.05*(side<2?height:width));
      assert.equal(s.run("textMoveBoth",[0,side,5,0,10,1].join(","))[0],"ok");
      const text=l.effects.property("AE Tools · Text Motion");
      for(const phase of ["In","Out"])assert.equal(text.property(phase+" travel (px)").value,expected);
      assert.equal(s.run("autoFader",[0,20,20,100,1,side,5,1].join(","))[0],"ok");
      assert.equal(l.effects.property("AE Tools · Auto Fader").property("Travel (px)").value,expected);
    }
  }
});

test("whole-layer stagger reports a rejected start and rolls back earlier layers",()=>{
  const a={index:1,inPoint:1,outPoint:3,startTime:1},b={index:2,inPoint:2,outPoint:5,startTime:2},
    c={index:3,inPoint:3,outPoint:6,get startTime(){return 3;},set startTime(value){}};
  const s=session(1/25,[a,b,c]);
  const response=s.run("transitionShifter","1,0,0,0,0,5,1");
  assert.equal(response[0],"error");assert.match(response[1],/stagger layer 3/);near(b.startTime,2);
});

test("grouped Text Motion with an extra selector is treated as edited and rebuilt cleanly on replace",()=>{
  const fd=1/25,l=layer(fd),s=session(fd,[l]);
  assert.equal(s.run("textMoveIn","0,0,24,30,10")[0],"ok");
  const sels=l.anims.property("AE Tools · Move IN").property("ADBE Text Selectors");
  sels.addProperty("ADBE Text Selector");
  const inspected=s.run("inspectMotion","");
  assert.equal(inspected[4],"edited");
  assert.equal(s.run("textMotion","0,0,0,1,36,20,15",inspected.at(-1))[0],"ok");
  assert.equal(s.run("inspectMotion","")[4],"0,1,36,20,15");
});

test("editFader rejects colliding restored In and Out markers before mutating controls",()=>{
  const fd=1/25,l=footage(layer(fd)),s=session(fd,[l]);l.outPoint=4;
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  // Manually disable both phases and delete both markers, then set baseIn=2, baseOut=2 collision on 4s layer
  const fx=l.effects.property("AE Tools · Auto Fader");
  fx.property("Enable In").setValue(0);fx.property("Enable Out").setValue(0);
  l.marks.keys.length=0;
  l.transform.property("ADBE Opacity").expression="// AE Tools Auto Fader 1.5\nvar baseIn=2, baseOut=2, axis=-2;\n";
  const scope=s.run("inspectAnimations","").at(-1);
  const res=s.run("editFader","1,0,20,20,100,0,0,0,24,24",scope);
  assert.equal(res[0],"error");assert.match(res[1],/overlap/);
  assert.equal(fx.property("Enable In").value,0);assert.equal(l.marks.numKeys,0);
});

test("editReveal allows full-layer single phase, clamps out-of-range markers and swaps In/Out times cleanly",()=>{
  const fd=1/25,l=layer(fd),s=session(fd,[l]);l.outPoint=1; // 25 frames => last = 24*fd
  assert.equal(s.run("textReveal","12,0,12")[0],"ok");
  // Single phase spanning full 24 frames (matching textReveal)
  const scope1=s.run("inspectAnimations","").at(-1);
  assert.equal(s.run("editReveal","0,24,12",scope1)[0],"ok");
  near(l.marks.key("In").time,24*fd);
  // Out-of-bounds marker dragged before inPoint clamps to >= 1 in snapshot
  l.marks.key("In").time=-0.5;
  assert.equal(s.run("inspectAnimations","").at(-2),"1,0");
  // Retime both phases onto swapped positions (In moves from 6 -> 10, Out moves from 10 -> 14)
  l.outPoint=2;l.marks.keys.length=0;
  assert.equal(s.run("removeMotion","3,2")[0],"ok");
  assert.equal(s.run("textReveal","10,1,15")[0],"ok"); // In at 10*fd, Out at (49-15)*fd = 34*fd
  const scope2=s.run("inspectAnimations","").at(-1);
  assert.equal(s.run("editReveal","2,34,10",scope2)[0],"ok"); // In moves to 34*fd (old Out!), Out moves to 39*fd
  near(l.marks.key("In").time,34*fd);near(l.marks.key("Out").time,39*fd);
});

test("smart Move in + out animates mixed text and non-text layers together with inverted Out and live markers",()=>{
  const fd=1/25, text=layer(fd,1), shape=footage(layer(fd,1)), s=session(fd,[text,shape]);
  Object.assign(s.comp,{width:1920,height:1080});
  text.outPoint=8; shape.outPoint=8;
  // Direction 2 = Left -> Right, 5% of comp width = 96 px, auto 2s duration
  assert.equal(s.run("textMoveBoth","0,2,5,0,10,1")[0],"ok");
  assert.deepEqual(s.counts(),[1,1]);
  // Text layer got Text Motion with In=Left(3), Out=Right(4)
  const tm=text.effects.property("AE Tools · Text Motion");
  assert.equal(tm.property("In side").value,3);
  assert.equal(tm.property("Out side").value,4);
  assert.equal(tm.property("In travel (px)").value,96);
  assert.equal(tm.property("Out travel (px)").value,96);
  // Shape layer got Layer Motion (Pseudo/NasaatAF-1600) with matching markers & inverted Out side
  const lm=shape.effects.property("AE Tools · Layer Motion");
  assert.equal(lm.matchName,"Pseudo/NasaatAF-1600");
  assert.equal(lm.property("Enable In").value,1);
  assert.equal(lm.property("Enable Out").value,1);
  assert.equal(lm.property("Motion").value,1);
  assert.equal(lm.property("In side").value,3);
  assert.equal(lm.property("Out side").value,4);
  assert.equal(lm.property("In travel (px)").value,96);
  assert.equal(lm.property("Out travel (px)").value,96);
  near(shape.marks.key("In").time,text.marks.key("In").time);
  near(shape.marks.key("Out").time,text.marks.key("Out").time);
  // Evaluate live Layer Motion expressions: enters from Left (-96), rests at [100,200], exits to Right (+96)
  const evalLayer=(propName,t,val)=>vm.runInNewContext(shape.transform.property(propName).expression,{
    time:t,value:val,thisComp:{frameDuration:fd},inPoint:shape.inPoint,outPoint:shape.outPoint,
    thisLayer:{marker:shape.marks,effect:name=>Object.assign(field=>shape.effects.property(name).property(field),{active:true})},
  });
  checkES3(shape.transform.property("ADBE Opacity").expression,"layer motion opacity");
  checkES3(shape.transform.property("ADBE Position").expression,"layer motion position");
  const tIn=shape.marks.key("In").time, tOut=shape.marks.key("Out").time, tEnd=shape.outPoint-fd;
  assert.equal(evalLayer("ADBE Opacity",1,100),0);
  assert.deepEqual(Array.from(evalLayer("ADBE Position",1,[100,200])),[4,200]);
  assert.equal(evalLayer("ADBE Opacity",tIn,100),100);
  assert.deepEqual(Array.from(evalLayer("ADBE Position",tIn,[100,200])),[100,200]);
  assert.equal(evalLayer("ADBE Opacity",tOut,100),100);
  assert.deepEqual(Array.from(evalLayer("ADBE Position",tOut,[100,200])),[100,200]);
  assert.equal(evalLayer("ADBE Opacity",tEnd,100),0);
  assert.deepEqual(Array.from(evalLayer("ADBE Position",tEnd,[100,200])),[196,200]);
  // Dragging Out marker retimes non-text layer live
  shape.marks.key("Out").time=5;
  assert.ok(evalLayer("ADBE Opacity",5.5,100) < 100);
  assert.ok(Array.from(evalLayer("ADBE Position",5.5,[100,200]))[0] > 100);
  // Inspect & edit independent Out side and Out travel via Manage animations
  const snap=s.run("inspectAnimations","");
  assert.equal(snap[0],"ok");
  assert.equal(snap[1],"2");assert.equal(snap[2],"1");assert.equal(snap[3],"1");
  assert.equal(snap[5],"0,20,20,100,1,2,3,96,96");
  // Update Out side -> Top(1) and Out travel -> 120 via editFader (bits 6 and 8 => 64 + 256 = 320)
  assert.equal(s.run("editFader","320,0,20,20,100,1,2,1,96,120",snap.at(-1))[0],"ok");
  assert.equal(lm.property("In side").value,3);
  assert.equal(lm.property("Out side").value,2);
  assert.equal(lm.property("In travel (px)").value,96);
  assert.equal(lm.property("Out travel (px)").value,120);
  assert.deepEqual(Array.from(evalLayer("ADBE Position",tEnd,[100,200])),[100,80]);
  // Remove In only across both layers preserves Out on both
  assert.equal(s.run("removeMotion","0,0")[0],"ok");
  assert.deepEqual(text.marks.keys.map(k=>k.comment),["Out"]);
  assert.deepEqual(shape.marks.keys.map(k=>k.comment),["Out"]);
  assert.equal(lm.property("Enable In").value,0);
  assert.equal(lm.property("Enable Out").value,1);
  // Remove all clears both layers cleanly
  assert.equal(s.run("removeMotion","0,2")[0],"ok");
  assert.equal(text.anims.numProperties+text.effects.numProperties+text.marks.numKeys,0);
  assert.equal(shape.effects.numProperties+shape.marks.numKeys,0);
  assert.equal(shape.transform.property("ADBE Opacity").expression,"");
  assert.equal(shape.transform.property("ADBE Position").expression,"");
});

test("smart Move in then Move out builds incrementally on non-text layers and supports opacity-only mode",()=>{
  const fd=1/25, shape=footage(layer(fd,0)), s=session(fd,[shape]);
  shape.outPoint=6;
  // Move In with Opacity only (travel=0), direction=0 (From below -> Out defaults ready to Top)
  assert.equal(s.run("textMoveIn","0,0,0,25,10")[0],"ok");
  const lm=shape.effects.property("AE Tools · Layer Motion");
  assert.equal(lm.property("Enable In").value,1);
  assert.equal(lm.property("Enable Out").value,0);
  assert.equal(lm.property("Motion").value,0);
  assert.equal(lm.property("In travel (px)").value,0);
  assert.equal(lm.property("In side").value,1);
  assert.equal(lm.property("Out side").value,2);
  assert.deepEqual(shape.marks.keys.map(k=>k.comment),["In"]);
  // Duplicate Move In is rejected
  assert.equal(s.run("textMoveIn","0,0,50,25,10")[0],"error");
  // Move Out adds exit phase with travel=60 to Top(1) while preserving In opacity-only (In travel=0)
  assert.equal(s.run("textMoveOut","0,1,60,30,10")[0],"ok");
  assert.equal(shape.effects.numProperties,1);
  assert.equal(lm.property("Enable In").value,1);
  assert.equal(lm.property("Enable Out").value,1);
  assert.equal(lm.property("Motion").value,1);
  assert.equal(lm.property("In travel (px)").value,0);
  assert.equal(lm.property("Out travel (px)").value,60);
  assert.equal(lm.property("Out side").value,2);
  assert.deepEqual(shape.marks.keys.map(k=>k.comment),["In","Out"]);
  const evalPos=t=>Array.from(vm.runInNewContext(shape.transform.property("ADBE Position").expression,{
    time:t,value:[50,50],thisComp:{frameDuration:fd},inPoint:0,outPoint:6,
    thisLayer:{marker:shape.marks,effect:name=>Object.assign(field=>shape.effects.property(name).property(field),{active:true})},
  }));
  // Entry stays at [50,50] (In travel=0), exit moves to [50,-10] (Top, 60px)
  assert.deepEqual(evalPos(0),[50,50]);
  assert.deepEqual(evalPos(6-fd),[50,-10]);
  // Transition Shifter works on Layer Motion markers
  shape.index=1;
  shift(s,[0,1,0,0,0,5,1]);
  near(shape.outPoint,6+5*fd);
});

test("mixed selection preflights non-text errors atomically before modifying text layers",()=>{
  const fd=1/25, text=layer(fd,0), bad=footage(layer(fd,0));
  bad.transform.property("ADBE Position").expression="wiggle(2,10)";
  const s=session(fd,[text,bad]);
  const res=s.run("textMoveBoth","0,2,40,30,10");
  assert.equal(res[0],"error");
  assert.match(res[1],/custom transform expression/);
  assert.deepEqual(s.counts(),[0,0]);
  assert.equal(text.anims.numProperties,0);
  assert.equal(text.effects.numProperties,0);
  assert.equal(text.marks.numKeys,0);
  // Null layer in mixed selection is also rejected cleanly before Undo opens
  const nullL=Object.assign(footage(layer(fd,0)),{nullLayer:true,hasVideo:false});
  const s2=session(fd,[text,nullL]);
  assert.equal(s2.run("textMoveIn","0,2,40,30,10")[0],"error");
  assert.deepEqual(s2.counts(),[0,0]);
  assert.equal(text.anims.numProperties,0);
});

test("faderPresetFile uses URI-encoded fullName/File.encode for Cyrillic and special-char paths",()=>{
  const seen=[];
  const FileCtor=Object.assign(function(p){
    seen.push(p);
    if(p==="host.jsx") return {parent:{fullName:"/c/Users/%D0%98%D0%B2%D0%B0%D0%BD%20%231%25/panel",fsName:"C:\\Users\\Иван #1%\\panel"}};
    return {path:p,exists:p.includes("/Adobe/CEP/extensions/")};
  },{encode:s=>encodeURIComponent(s)});
  const FolderObj={userData:{fsName:"C:\\Users\\Иван #1%\\AppData\\Roaming"}};
  const fd=1/25, l=layer(fd,0), s=session(fd,[l],{File:FileCtor,Folder:FolderObj,$:{fileName:"host.jsx"}});
  let registered=false, loadedPreset=null;
  const origCanAdd=l.effects.canAddProperty;
  l.effects.canAddProperty=k=>k==="Pseudo/NasaatTM-1600"?registered:origCanAdd(k);
  l.applyPreset=preset=>{loadedPreset=preset;registered=true;l.effects.addProperty("Pseudo/NasaatTM-1600");};
  assert.equal(s.run("textMoveIn","0,0,24,0,10")[0],"ok");
  assert.equal(seen[1],"/c/Users/%D0%98%D0%B2%D0%B0%D0%BD%20%231%25/panel/presets/Text-Motion.ffx");
  assert.equal(loadedPreset.path,"C:/Users/%D0%98%D0%B2%D0%B0%D0%BD%20%231%25/AppData/Roaming/Adobe/CEP/extensions/com.nasaat.aetools.panel/presets/Text-Motion.ffx");
});

test("auto-fader expression survives missing primary and fallback controls without throwing",()=>{
  const curve=fs.readFileSync("host/expressions/movement-curve.js","utf8");
  const fade=fs.readFileSync("host/expressions/auto-fader.js","utf8");
  const code="var baseIn=0.8, baseOut=0.8, axis=-1, effectName='AE Tools · Layer Motion';\n"+curve+fade;
  const partialEffect=Object.assign(name=>{
    if(name==="Enable In"||name==="Enable Out"||name==="Motion") return {value:1};
    if(name==="In seconds"||name==="Out seconds") return {value:0.8};
    if(name==="Ease (%)") return {value:100};
    throw new Error("Missing property: "+name);
  },{active:true});
  const out=Array.from(vm.runInNewContext(code,{
    time:0.2,value:[100,200],inPoint:0,outPoint:4,
    thisComp:{frameDuration:1/25},
    thisLayer:{marker:{key(){throw new Error("missing");}},effect:()=>partialEffect},
  }));
  assert.deepEqual(out,[100,200]);
});

test("editFader clamps restored markers to shortened layer bounds and refuses inverted overlap",()=>{
  const fd=1/25, l=footage(layer(fd,0)), s=session(fd,[l]);
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  // Remove In marker and shorten layer below original 2.0s baseIn, with Out disabled
  const scope=()=>s.run("inspectAnimations","").at(-1);
  assert.equal(s.run("removeMotion","2,2",scope())[0],"ok");
  assert.equal(s.run("autoFader","1,20,20,100,0,0,24")[0],"ok");
  // Disable In via editFader (switch to Out only -> removes nothing, manually remove In & Out)
  l.effects.property(1).property("Enable In").setValue(0);
  l.effects.property(1).property("Enable Out").setValue(0);
  l.marks.keys.length=0;
  // Shorten layer to 0.4s (< 2.0s baseIn), restore In only -> must clamp inside [inPoint+fd, outPoint-fd]
  l.outPoint=10*fd;
  assert.equal(s.run("editFader","1,1,20,20,100,0,0,0,24,24",scope())[0],"ok");
  const restoredIn=l.marks.key("In").time;
  assert.ok(restoredIn>=l.inPoint+fd-1e-6 && restoredIn<=l.outPoint-fd+1e-6,"restored In must stay within layer bounds");
  // Now try restoring Out too on same 0.4s layer (In is at 9*fd, Out clamped to 1*fd -> inverted!)
  assert.match(s.run("editFader","1,0,20,20,100,0,0,0,24,24",scope())[1],/overlap/);
  // Reset both off, restore both on 1.0s layer with 2.0s durations -> inverted -> refused before Undo
  l.effects.property(1).property("Enable In").setValue(0);
  l.marks.keys.length=0;
  l.outPoint=25*fd;
  assert.match(s.run("editFader","1,0,20,20,100,0,0,0,24,24",scope())[1],/overlap/);
  // 1-frame layer cannot restore marker
  l.outPoint=fd;
  assert.match(s.run("editFader","1,1,20,20,100,0,0,0,24,24",scope())[1],/too short/);
});

test("editFader preflights animated controls even if the current playhead value matches the edit",()=>{
  const fd=1/25,l=footage(layer(fd)),s=session(fd,[l]);
  assert.equal(s.run("autoFader","0,20,20,100,0,0,24")[0],"ok");
  const p=l.effects.property(1).property("Ease (%)");
  assert.equal(p.value,100);
  Object.defineProperty(p,"numKeys",{value:2});
  const scope=s.run("inspectAnimations","").at(-1);
  const result=s.run("editFader","8,0,20,20,100,0,0,0,24,24",scope);
  assert.equal(result[0],"error");assert.match(result[1],/locked or animated/);
});

test("animation scope detects ownership changes even with the same cue time and comment", () => {
  const fd = 1/25, l = layer(fd), s = session(fd,[l]);
  assert.equal(s.run("textReveal","8,1,7")[0], "ok");
  const scope = s.run("inspectAnimations","").at(-1);
  const cue = l.marks.key("In");
  cue.setParameters({aeToolsMotion:"1"});
  const before = s.counts();
  assert.match(s.run("removeMotion","0,2",scope)[1], /changed/);
  assert.deepEqual(s.counts(), before);
  assert.equal(l.marks.numKeys, 2);
});
test("annotation keys shadowing hasOwnProperty are preserved during animation cleanup", () => {
  const fd = 1/25, l = layer(fd), s = session(fd,[l]);
  assert.equal(s.run("textReveal","8,1,7")[0], "ok");
  const cue = l.marks.key("Out");
  cue.setParameters({aeToolsReveal:"1", hasOwnProperty:"editor"});
  const snapshot = s.run("inspectAnimations","");
  assert.equal(snapshot[0],"ok");
  assert.equal(s.run("removeMotion","0,2",snapshot.at(-1))[0], "ok");
  assert.deepEqual(l.marks.keys,[cue]);
});
test("phase edit repairs an already enabled missing marker without duplicating its partner", () => {
  const fd = 1/25, l = footage(layer(fd)), s = session(fd,[l]);
  assert.equal(s.run("autoFader","0,10,10,100,0,0,24")[0], "ok");
  const out = l.marks.key("Out");
  l.marks.removeKey(1);
  assert.equal(s.run("editFader","1,0,10,10,100,0,0,0,24,24",s.run("inspectAnimations","").at(-1))[0],"ok");
  assert.equal(l.marks.numKeys, 2);
  assert.equal(l.marks.key("Out"), out);
  near(l.marks.key("In").time, 1);
});
test("ambiguous phase markers block a batch before the first fader write or Undo", () => {
  const fd = 1/25, a = footage(layer(fd)), b = footage(layer(fd)), s = session(fd,[a,b]);
  assert.equal(s.run("autoFader","0,10,10,100,0,0,24")[0], "ok");
  b.marks.setValueAtTime(.33,{comment:"In"});
  const before = s.counts();
  assert.match(s.run("editFader","1,2,10,10,100,0,0,0,24,24",s.run("inspectAnimations","").at(-1))[1], /duplicate In/);
  assert.equal(a.effects.property(1).property("Enable In").value, 1);
  assert.deepEqual(s.counts(), before);
});
test("partial phase removal does not clear a shared keyed control", () => {
  const fd = 1/25, l = footage(layer(fd)), s = session(fd,[l]);
  assert.equal(s.run("autoFader","0,10,10,100,0,0,24")[0], "ok");
  const flag = l.effects.property(1).property("Enable In");
  flag.numKeys = 3;
  const before = s.counts();
  assert.match(s.run("removeMotion","2,0")[1], /shared motion control is animated/);
  assert.deepEqual(s.counts(), before);
  assert.equal(l.marks.numKeys, 2);
  assert.equal(flag.numKeys, 3);
});
test("custom reveal expressions and keyed selectors are not overwritten on retime", () => {
  const fd = 1/25, l = layer(fd), s = session(fd,[l]);
  assert.equal(s.run("textReveal","12,1,8")[0],"ok");
  const p = l.anims.property(1).property("ADBE Text Selectors").property(1).property("ADBE Text Percent Start");
  const original = p.expression, before = s.counts();
  p.expression += "\n// Hand edit\nvalue + 1";
  const retime = () => s.run("editReveal","2,18,14",s.run("inspectAnimations","").at(-1));
  assert.match(retime()[1],/customized/);
  assert.ok(p.expression.endsWith("value + 1"));
  p.expression = original.replace(/\n/g, "\r\n");
  p.numKeys = 3;
  assert.match(retime()[1],/customized/);
  assert.deepEqual(s.counts(), before);
  near(l.marks.key("In").time,12*fd);
  p.numKeys = 0;
  assert.equal(retime()[0],"ok");
});
