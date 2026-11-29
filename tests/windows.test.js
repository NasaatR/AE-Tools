const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const script=fs.readFileSync("build/panel/ui/windows.js","utf8");

test("one native click opens a cold or warm route once, and close waits for the saved revision",()=>{
  const main="com.nasaat.aetools.panel", child="com.nasaat.aetools.settings";
  const listeners=[], queue=[], opened=[], shown=[], closed=[];
  const later=fn=>queue.push(fn);
  function drain(){while(queue.length)queue.shift()();}
  function extension(id){
    const state={data:{revision:0},adopt(v){this.data={...v};},save(){this.data.revision++;}};
    const native={
      getExtensionId:()=>id,
      addEventListener(name,fn){listeners.push(fn);},
      dispatchEvent(event){listeners.forEach(fn=>fn(event));},
      requestOpenExtension(to){opened.push([id,to]);},
      closeExtension(){closed.push(id);}
    };
    const context={window:{__adobe_cep__:native,addEventListener(){}},location:{pathname:"",search:""},
      setTimeout:(fn,delay)=>{if(!delay)later(fn);},clearTimeout(){},setInterval(){},clearInterval(){},ToolState:state};
    const api=vm.runInNewContext(script+"\nSettingsWindow",context);
    api.init(()=>{},view=>shown.push(view),err=>assert.fail(err));
    return {api,state};
  }
  const dock=extension(main);
  dock.api.open("settings");drain(); // The child has not yet loaded its scripts.
  const prefs=extension(child);drain();
  assert.deepEqual(shown,["settings"]);
  dock.api.open("layout");drain();
  assert.deepEqual(shown,["settings","layout"]);
  assert.deepEqual(opened,[[main,child],[main,child]]);
  prefs.state.data.size=42;prefs.api.save();prefs.api.close();prefs.api.close();
  assert.deepEqual(closed,[]);
  drain();assert.deepEqual(closed,[child]);
  assert.equal(dock.state.data.size,42);
});


test("detached Settings is a separate AE panel and only the dock loads host JSX",()=>{
  const manifest=fs.readFileSync("build/panel/CSXS/manifest.xml","utf8");
  assert.match(manifest,/<MainPath>\.\/settings\.html<\/MainPath><\/Resources>/);
  assert.equal((manifest.match(/<ScriptPath>/g)||[]).length,1);
  assert.equal((manifest.match(/<Type>Panel<\/Type>/g)||[]).length,2);
});

test("native icon transfers reassemble out of order and ordinary preference acknowledgements omit image bytes",()=>{
  const listeners={},shown=[],events=[],jobs=[];
  const drain=()=>{while(jobs.length)jobs.shift()();};
  function endpoint(child){
    const id="com.nasaat.aetools."+(child?"settings":"panel"),state={data:{revision:0,appearance:{},iconOverrides:{}},
      adopt(v){this.data=JSON.parse(JSON.stringify(v));},save(){this.data.revision++;}};
    const cep={getExtensionId:()=>id,addEventListener(_,fn){listeners[id]=fn;},dispatchEvent(event){events.push(event);},requestOpenExtension(){}};
    const ctx={ToolState:state,window:{__adobe_cep__:cep,addEventListener(){}},location:{pathname:"",search:""},
      setTimeout:fn=>jobs.push(fn),clearTimeout(){},setInterval(){},clearInterval(){}};
    const win=vm.runInNewContext(script+"\nSettingsWindow",ctx);
    win.init(()=>{},v=>shown.push(v),e=>assert.fail(e));return {win,state};
  }
  const dock=endpoint(false),child=endpoint(true);
  function deliver(){
    const batch=events.splice(0);for(const event of batch.reverse())for(const fn of Object.values(listeners))fn(event);
    drain();return batch;
  }
  deliver();deliver();
  const images={a:"X".repeat(6000),b:"Y".repeat(6000),c:"Z".repeat(6000)};
  child.state.data.iconOverrides=images;child.win.save();
  const packets=deliver();assert.ok(packets.length>1);assert.deepEqual(dock.state.data.iconOverrides,images);
  const ack=deliver();assert.equal(ack.length,1);assert.ok(!ack[0].data.includes("XXXXX"));
  child.state.data.appearance.tile=24;child.win.save();assert.ok(!events[0].data.includes("XXXXX"));deliver();deliver();
  assert.deepEqual(child.state.data.iconOverrides,images);assert.equal(dock.state.data.appearance.tile,24);
});


test("rejected child edit clears pending counter on reconnect and dock sync pushes updated saved buttons",()=>{
  const listeners={},shown=[],errors=[],events=[],jobs=[],syncedButtons=[];
  const drain=()=>{while(jobs.length)jobs.shift()();};
  const dockIcons={saved:[{id:"saved.1.2.3",title:"First"}],setSaved(b){syncedButtons.push(b);}};
  function endpoint(child){
    const id="com.nasaat.aetools."+(child?"settings":"panel"),state={data:{revision:0,appearance:{tile:16},iconOverrides:{}},
      adopt(v){this.data=JSON.parse(JSON.stringify(v));},save(){this.data.revision++;}};
    const cep={getExtensionId:()=>id,addEventListener(_,fn){listeners[id]=fn;},dispatchEvent(event){events.push(event);},requestOpenExtension(){}};
    const ctx={ToolState:state,window:{__adobe_cep__:cep,addEventListener(){},DockIconsForSettings:dockIcons},location:{pathname:"",search:""},
      setTimeout:fn=>jobs.push(fn),clearTimeout(){},setInterval(){},clearInterval(){}};
    const win=vm.runInNewContext(script+"\nSettingsWindow",ctx);
    win.init(()=>{},v=>shown.push(v),e=>errors.push(e));return {win,state};
  }
  const dock=endpoint(false),child=endpoint(true);
  function deliver(){
    const batch=events.splice(0);for(const event of batch)for(const fn of Object.values(listeners))fn(event);
    drain();
  }
  deliver();deliver();
  dock.state.data.revision=5;
  dock.state.data.appearance.tile=32;
  child.state.data.appearance.tile=99;
  child.win.save();deliver();deliver();
  assert.equal(errors.length,1);
  dock.win.open("settings");drain();deliver();deliver();
  assert.equal(dock.state.data.appearance.tile,32);
  assert.equal(child.state.data.appearance.tile,32);
  dockIcons.saved=[{id:"saved.1.2.3",title:"First"},{id:"saved.4.5.6",title:"Second"}];
  dock.win.sync();deliver();deliver();
  assert.equal(syncedButtons.at(-1).length,2);
  assert.equal(syncedButtons.at(-1)[1].title,"Second");
});

test("child edits to activePreset or presets trigger dock rebuild",()=>{
  const listeners={},events=[],jobs=[],rebuilds=[];
  const drain=()=>{while(jobs.length)jobs.shift()();};
  function endpoint(child){
    const id="com.nasaat.aetools."+(child?"settings":"panel"),state={data:{revision:0,appearance:{},activePreset:"all",presets:{},iconOverrides:{}},
      adopt(v){this.data=JSON.parse(JSON.stringify(v));},save(){this.data.revision++;}};
    const cep={getExtensionId:()=>id,addEventListener(_,fn){listeners[id]=fn;},dispatchEvent(event){events.push(event);},requestOpenExtension(){}};
    const ctx={ToolState:state,window:{__adobe_cep__:cep,addEventListener(){}},location:{pathname:"",search:""},
      setTimeout:fn=>jobs.push(fn),clearTimeout(){},setInterval(){},clearInterval(){}};
    const win=vm.runInNewContext(script+"\nSettingsWindow",ctx);
    win.init((rebuild)=>rebuilds.push(rebuild),()=>{},e=>assert.fail(e));return {win,state};
  }
  const dock=endpoint(false),child=endpoint(true);
  function deliver(){
    const batch=events.splice(0);for(const event of batch)for(const fn of Object.values(listeners))fn(event);
    drain();
  }
  deliver();deliver();
  child.state.data.activePreset="timeline-cut";
  child.win.save();deliver();deliver();
  assert.equal(dock.state.data.activePreset,"timeline-cut");
  assert.equal(rebuilds.at(-1),true);
});
