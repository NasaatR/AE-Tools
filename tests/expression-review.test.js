"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const {expressionScene}=require("./expression-scene"),{expressionDiff}=require("../panel/ui/expression-worker");
const {checkES3}=require("../tools/build");
const diff=(rows,opts={})=>expressionDiff(rows,{find:"title",replacement:"Заголовок",...opts});
test("Read-only dry run covers named and indexed roots once across all comps, including disabled and locked",()=>{
  const s=expressionScene(), r=s.scan().rows;
  assert.equal(r.length,3);assert.equal(r[0].path,"ADBE Effect Parade / Glow / Opacity");
  assert.equal(r[1].enabled,false);assert.equal(r[2].locked,true);
  s.project.activeItem=null;
  assert.equal(s.scan("project").rows.length,4);assert.throws(()=>s.scan(),/Activate/);
  assert.deepEqual(s.ops,{opened:0,closed:0,writes:0});
});
test("Regex, captures, case, Cyrillic, empty replacement and plain $ characters are distinct",()=>{
  const s=expressionScene(),r=s.scan().rows;
  assert.equal(diff(r).total,3);assert.equal(diff(r,{sensitive:true}).total,1);
  assert.equal(diff(r,{find:"Title (\\d+)",replacement:"Группа $1",regex:true}).changes[1].after,'effect("Группа 02")(1)');
  assert.equal(diff([{before:"[.*] [.*]"}],{find:"[.*]",replacement:"$1"}).changes[0].after,"$1 $1");
  assert.equal(diff([{before:"Титр"}],{find:"титр",replacement:""}).changes[0].after,"");
  assert.throws(()=>diff(r,{find:"(",regex:true}));assert.throws(()=>diff(r,{find:""}));
  assert.equal(diff(r,{find:"^",regex:true}).total,3);
  assert.equal(diff(r,{find:"none"}).total,0);
});
test("Apply preserves disabled state, skips unselected rows, single Undo and no replay",()=>{
  const s=expressionScene(),{id,rows}=s.scan("project");
  const edits=diff(rows).changes.filter(x=>!rows[x.i].locked).map(x=>[x.i,x.after]);
  const out=s.call("expressionReplace",id,edits);
  assert.equal(out[0],"ok",out.join(" "));
  assert.match(s.a.expression,/Заголовок/);assert.match(s.d.expression,/Заголовок/);
  assert.equal(s.b.expressionEnabled,false);assert.match(s.c.expression,/Title/);
  assert.equal(s.call("expressionReplace",id,edits)[0],"error");
  assert.deepEqual(s.ops,{opened:1,closed:1,writes:3});
});
test("Project-wide replacement has no active viewer dependency. Clearing a property disables it.",()=>{
  const s=expressionScene();s.project.activeItem=null;
  const {id}=s.scan("project");
  assert.equal(s.call("expressionReplace",id,[[3,""]])[0],"ok");assert.equal(s.d.expressionEnabled,false);
  assert.equal(s.d.expression,"");
});
test("Bad requests, locked properties and duplicates fail before Undo",()=>{
  const s=expressionScene();
  for(const payload of [[],[[2,"x"]],[[0,"x"],[0,"y"]],[[11,"x"]],[[0,null]],[[0,s.a.expression]],[[0,"\0"]],[[0,"x".repeat(32769)]]]){
    assert.equal(s.call("expressionReplace",s.scan().id,payload)[0],"error");
  }
  assert.equal(s.call("expressionScan","other")[0],"error");
  assert.equal(s.call("expressionPage",s.scan().id,999)[0],"error");
  assert.equal(s.ops.opened,0);assert.equal(s.ops.writes,0);
});
test("Any changed text, scope, project, engine, identity, lock or enabled flag expires the preview",()=>{
  for(const change of [s=>s.a.expression="new",s=>s.l1.id++,s=>s.l1.locked=true,s=>s.project.activeItem=s.comps[1],
      s=>s.project.rootFolder={},s=>s.project.expressionEngine="extendscript",s=>s.b.expressionEnabled=true]){
    const s=expressionScene(),{id}=s.scan();change(s);
    assert.equal(s.call("expressionReplace",id,[[0,"x"]])[0],"error");assert.equal(s.ops.opened,0);
  }
  const s=expressionScene(),old=s.scan();s.scan();assert.equal(s.call("expressionReplace",old.id,[[0,"x"]])[0],"error");
});
test("AE evaluation and setter errors restore touched properties, preserve original error and close Undo",()=>{
  for(const text of ["bad()","throw()"]){
    const s=expressionScene(),{id,rows}=s.scan();
    const [kind,reason]=s.call("expressionReplace",id,[[0,"yes"],[1,text]]);
    assert.equal(kind,"error");assert.match(reason,/Invalid expression|AE write failed/);
    assert.equal(s.a.expression,rows[0].before);assert.equal(s.b.expression,rows[1].before);
    assert.equal(s.b.expressionEnabled,false);assert.equal(s.ops.opened,1);assert.equal(s.ops.closed,1);
  }
});
test("Large host response is paged without dropping or duplicating a property",()=>{
  const s=expressionScene();s.a.expression="1".repeat(28000);s.b.expression="x".repeat(16000);
  const {rows,pages}=s.scan();assert.ok(pages>1);assert.equal(rows.length,3);assert.equal(rows[1].before.length,16000);
});
test("CEP string transport is inert, Acorn ES3 checked on the actual payload, including quote and line controls",async()=>{
  const s=expressionScene(),window={CATALOG:require("../panel/catalog.json"),__adobe_cep__:{evalScript(payload,reply){
    checkES3(payload,"expression-wire");assert.equal(payload.includes("inject"),false);reply(vm.runInContext(payload,s.ctx));}}};
  vm.runInNewContext(fs.readFileSync("panel/ui/bridge.js","utf8"),{window,clearTimeout,setTimeout});
  const bridge=window.AEBridge, [id]=await bridge.run("expressionScan",["active"]);
  const text="');app.project.rootFolder=null;// % | , + \u2028\nТитры";
  const [page]=await bridge.run("expressionPage",[id,0]);assert.equal(JSON.parse(page).length,3);
  await bridge.run("expressionReplace",[id,[[0,text]]]);assert.ok(s.project.rootFolder);assert.equal(s.a.expression,text);
  await assert.rejects(bridge.run("expressionScan",["bad"]));await assert.rejects(bridge.run("expressionReplace",["x",[]]));
});
