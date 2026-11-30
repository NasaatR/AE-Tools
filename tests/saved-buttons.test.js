const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const code=fs.readFileSync("build/panel/host.jsx","utf8");

function studio(){
  let serial=0,clipboard=[],failOn=null;
  const items=[],comps=[];
  class CompItem{
    constructor(name){Object.assign(this,{id:++serial,name,stack:[],width:1920,height:1080,frameRate:25,pixelAspect:1,duration:12,time:6});items.push(this);comps.push(this);}
    get layers(){return {addNull:()=>new Layer(this,"Null")};}
    get frameDuration(){return 1/this.frameRate;}
    get selectedLayers(){return this.stack.filter(l=>l.selected);}
    get numLayers(){return this.stack.length;}
    layer(i){return this.stack[i-1];}
    openInViewer(){return {setActive:()=>true};}
    remove(){items.splice(items.indexOf(this),1);}
  }
  class FolderItem{
    constructor(name){this.name=name;this.children=[];this.items={addFolder:n=>{const f=new FolderItem(n);this.children.push(f);return f;},addComp:(n,w,h,aspect,duration,rate)=>{const c=new CompItem(n);Object.assign(c,{width:w,height:h,pixelAspect:aspect,duration,frameRate:rate});this.children.push(c);return c;}};}
    get numItems(){return this.children.length;}
    item(i){return this.children[i-1];}
  }
  class Layer{
    constructor(comp,name,start=0){
      this.id=++serial;this.name=name;this.comp=comp;this.startTime=start;this.selected=true;this.effects=[];this.locked=false;
      this.fx={matchName:"ADBE Effect Parade",property:i=>this.effects[i-1],canAddProperty:()=>true};
      Object.defineProperty(this.fx,"numProperties",{get:()=>this.effects.length});
      const prop=value=>({value,setValue(v){this.value=Array.from(v);},valueAtTime(){return this.value;}});
      this.transform={"ADBE Position":prop([0,0]),"ADBE Scale":prop([100,100]),"ADBE Rotate Z":prop(0),"ADBE Anchor Point":prop([0,0])};
      comp.stack.unshift(this);
    }
    get index(){return this.comp.stack.indexOf(this)+1;}
    get inPoint(){return this.startTime+1;}
    get outPoint(){return this.startTime+4;}
    get selectedProperties(){return this.effects.filter(f=>f.selected);}
    property(n){return n==="ADBE Transform Group"?{property:id=>this.transform[id]}:this.fx;}
    sourceRectAtTime(){return {left:0,top:0,width:this.liveRect?this.comp.width:1280,height:this.liveRect?this.comp.height:720};}
    moveAfter(other){this.remove();this.comp.stack.splice(this.comp.stack.indexOf(other)+1,0,this);}
    setParentWithJump(p){this.parent=p;}
    setTrackMatte(m,t){this.trackMatteLayer=m;this.trackMatteType=t;}
    add(name,val){const f={name,matchName:name,selected:false,parentProperty:this.fx,value:val,remove:()=>this.effects.splice(this.effects.indexOf(f),1)};
      Object.defineProperty(f,"propertyIndex",{get:()=>this.effects.indexOf(f)+1});this.effects.push(f);return f;}
    copyToComp(comp){const copy=new Layer(comp,this.name,this.startTime);for(const f of this.effects)copy.add(f.name,f.value);copy.locked=this.locked;Object.assign(copy,{adjustmentLayer:this.adjustmentLayer,matchName:this.matchName,liveRect:this.liveRect});for(const id of Object.keys(this.transform)){const val=this.transform[id].value;copy.transform[id].value=Array.isArray(val)?[...val]:val;copy.transform[id].isTimeVarying=this.transform[id].isTimeVarying;}}
    remove(){this.comp.stack.splice(this.comp.stack.indexOf(this),1);}
  }
  const project={rootFolder:new FolderItem("root"),revision:1,item:i=>items[i-1],itemByID:id=>items.find(x=>x.id===id),get numItems(){return items.length;}};
  const app={project,beginUndoGroup(){},endUndoGroup(){project.revision++;},executeCommand(id){
    const [l]=project.activeItem.selectedLayers;assert.ok(l);
    if(id===19)clipboard=l.selectedProperties.map(f=>[f.name,f.value]);
    else if(id===20 && l!==failOn)clipboard.forEach(([n,v])=>l.add(n,v));
  }};
  const api=vm.runInNewContext(code+"\nAETools;",{app,CompItem,FolderItem,ViewerType:{VIEWER_COMPOSITION:1}});
  const run=(cmd,args=[])=>api.run(cmd,args.join(",")).split("|").map(decodeURIComponent);
  const comp=project.activeItem=new CompItem("Source");
  const context=()=>run("compositionInfo");
  const handle=()=>{const row=run("savedButtonList");return [row[1],row[3],row[4]].map(Number);};
  return {Layer,CompItem,app,comp,project,items,run,context,handle,setFailure:l=>{failOn=l;}};
}
test("saved layer button restores a group into another comp at playhead with internal parent/matte, order and native effect parameters",()=>{
  const s=studio(),par=new s.Layer(s.comp,"Parent",1),child=new s.Layer(s.comp,"Title",2);child.parent=par;child.trackMatteLayer=par;child.trackMatteType=4;child.add("Tint",73);
  assert.equal(s.run("saveLayers")[0],"ok");
  const dest=s.project.activeItem=new s.CompItem("Dest"),handle=s.handle();dest.time=7;
  assert.equal(s.run("recallSaved",handle)[0],"ok");
  const [copy,p]=dest.stack;assert.equal(copy.name,"Title");assert.equal(copy.parent,p);assert.equal(copy.trackMatteLayer,p);
  assert.deepEqual([p.inPoint,copy.inPoint,copy.effects[0].value],[7,8,73]);assert.equal(child.inPoint,3);
  dest.time=2;assert.equal(s.run("recallSaved",handle)[0],"ok");assert.equal(dest.numLayers,4);
  assert.match(s.run("recallSaved",[handle[0],handle[1],handle[2]+1])[1],/different or closed/);
});
test("saved effects retain only selected effects, append to multiple layers and recover an interrupted batch",()=>{
  const s=studio(),src=new s.Layer(s.comp,"Original");src.add("Blur",9);src.add("Tint",71).selected=true;src.add("Levels",12).selected=true;
  assert.equal(s.run("saveEffects")[0],"ok");const handle=s.handle();
  const dest=s.project.activeItem=new s.CompItem("Edit"),a=new s.Layer(dest,"A"),b=new s.Layer(dest,"B");a.add("Blur",1);
  assert.equal(s.run("recallSaved",handle)[0],"ok");
  assert.deepEqual(a.effects.map(f=>f.value),[1,71,12]);assert.deepEqual(b.effects.map(f=>f.value),[71,12]);assert.equal(dest.numLayers,2);
  s.setFailure(a);assert.match(s.run("recallSaved",handle)[1],/did not paste/);
  assert.deepEqual(a.effects.map(f=>f.value),[1,71,12]);assert.deepEqual(b.effects.map(f=>f.value),[71,12]);assert.equal(dest.selectedLayers.length,2);
});
test("save validates missing layer dependencies, empty FX selection and active composition metadata",()=>{
  const s=studio(),p=new s.Layer(s.comp,"Parent"),c=new s.Layer(s.comp,"Child");c.parent=p;p.selected=false;
  assert.equal(s.run("saveLayers")[0],"error");assert.equal(s.run("saveEffects")[0],"error");assert.equal(s.items.length,1);
  assert.deepEqual(s.context().slice(1),["1920","1080","25"]);s.project.activeItem=null;assert.deepEqual(s.context().slice(1),["0","0","0"]);
});

test("saved 720p adjustment shapes fill UHD and portrait destinations, with optional native sizing",()=>{
  for(const liveRect of [false,true]){
    const s=studio(),src=s.comp;Object.assign(src,{width:1280,height:720});
    const shape=new s.Layer(src,"Grade");
    Object.assign(shape,{adjustmentLayer:true,matchName:"ADBE Vector Layer",liveRect});
    shape.add("Levels",14);
    assert.equal(s.run("saveLayers")[0],"ok");const h=s.handle();
    const dst=s.project.activeItem=new s.CompItem("New");
    for(const [w,hg] of [[3840,2160],[1080,1920]]){
      Object.assign(dst,{width:w,height:hg});
      assert.equal(s.run("recallSaved",[...h,1])[0],"ok");
      const l=dst.stack[0],bounds=l.sourceRectAtTime(),scale=l.transform["ADBE Scale"].value;
      assert.ok(Math.abs(bounds.width*scale[0]/100-w)<1e-6 && Math.abs(bounds.height*scale[1]/100-hg)<1e-6);
      assert.equal(l.adjustmentLayer,true);assert.equal(l.effects[0].value,14);
    }
    assert.equal(s.run("recallSaved",[...h,0])[0],"ok");
    assert.deepEqual(dst.stack[0].transform["ADBE Scale"].value,[100,100]);
  }
});
test("relative frame placement scales a parent once, preserving local child coordinates",()=>{
  const s=studio();Object.assign(s.comp,{width:1280,height:720});
  const parent=new s.Layer(s.comp,"Parent"),child=new s.Layer(s.comp,"Child");child.parent=parent;
  parent.transform["ADBE Position"].value=[320,540];child.transform["ADBE Position"].value=[20,8];
  assert.equal(s.run("saveLayers")[0],"ok");const h=s.handle();
  const dest=s.project.activeItem=new s.CompItem("Full HD");
  assert.equal(s.run("recallSaved",h)[0],"ok");const [c,p]=dest.stack;
  assert.deepEqual([...p.transform["ADBE Position"].value],[480,810]);assert.deepEqual([...p.transform["ADBE Scale"].value],[150,150]);
  assert.equal(c.parent,p);assert.deepEqual(c.transform["ADBE Position"].value,[20,8]);
});
test("composition metadata reads no project items and can recover from a broken saved-button list",()=>{
  const s=studio();s.project.item=()=>{throw Error("project item unavailable");};
  assert.equal(s.run("savedButtonList")[0],"error");
  s.comp.frameRate=24000/1001;
  assert.deepEqual(s.context().slice(1,3),["1920","1080"]);assert.ok(Math.abs(Number(s.context()[3])-24000/1001)<1e-8);
});

test("footer follows comp switches and keeps the same viewer during temporary dock focus",()=>{
  const s=studio();s.app.activeViewer={type:1};
  assert.equal(s.context()[1],"1920");s.project.activeItem=null;assert.equal(s.context()[1],"1920");
  const next=s.project.activeItem=new s.CompItem("Vertical");next.width=1080;next.height=1920;
  assert.deepEqual(s.context().slice(1,3),["1080","1920"]);
  s.project.activeItem=null;s.app.activeViewer=null;assert.equal(s.context()[1],"0");
});

test("position animation remains on the saved group and one origin-based fit null maps its coordinate system",()=>{
  const s=studio();Object.assign(s.comp,{width:1280,height:720});
  const a=new s.Layer(s.comp,"A"),b=new s.Layer(s.comp,"B");
  for(const l of [a,b])l.transform["ADBE Position"].isTimeVarying=true;
  assert.equal(s.run("saveLayers")[0],"ok");const h=s.handle();
  const d=s.project.activeItem=new s.CompItem("UHD");Object.assign(d,{width:3840,height:2160});
  assert.equal(s.run("recallSaved",h)[0],"ok");
  const [top,bottom,control]=d.stack;
  assert.equal(control.shy,true);assert.equal(top.parent,control);assert.equal(bottom.parent,control);
  assert.deepEqual([...control.transform["ADBE Scale"].value],[300,300]);assert.equal(top.transform["ADBE Position"].isTimeVarying,true);
});

test("saved button cache invalidates on project file switch or missing revision, and fit skips audio / single-key layers safely",()=>{
  const s=studio();Object.assign(s.comp,{width:1280,height:720});
  const audio=new s.Layer(s.comp,"Audio");
  audio.property=n=>n==="ADBE Transform Group"?{property:()=>null}:audio.fx;
  const oneKey=new s.Layer(s.comp,"SingleKey");
  oneKey.transform["ADBE Position"].numKeys=1;
  oneKey.transform["ADBE Position"].setValue=()=>{throw Error("setValue illegal when numKeys > 0");};
  const origCopy=s.Layer.prototype.copyToComp;
  s.Layer.prototype.copyToComp=function(comp){
    origCopy.call(this,comp);
    const copied=comp.layer(1);
    if(this===audio) copied.property=n=>n==="ADBE Transform Group"?{property:()=>null}:copied.fx;
    if(this===oneKey){copied.transform["ADBE Position"].numKeys=1;copied.transform["ADBE Position"].setValue=()=>{throw Error("setValue illegal when numKeys > 0");};}
  };
  try{
    assert.equal(s.run("saveLayers")[0],"ok");
    const h=s.handle();
    const d=s.project.activeItem=new s.CompItem("UHD");Object.assign(d,{width:3840,height:2160});
    assert.equal(s.run("recallSaved",h)[0],"ok");
    const [kCopy,aCopy,helper]=d.stack;
    assert.equal(kCopy.parent,helper);assert.equal(aCopy.parent,undefined);
  }finally{s.Layer.prototype.copyToComp=origCopy;}

  // Cache invalidates when project file changes at the same revision
  s.project.file={fsName:"C:\\A.aep"};
  assert.equal(s.run("savedButtonList").length,6);
  s.project.file={fsName:"C:\\B.aep"};
  s.items.length=0;
  assert.deepEqual(s.run("savedButtonList"),["ok"]);
});

test("fitSavedLayers routes constant expression Scale or Rotation through the frame-fit null",()=>{
  const s=studio();Object.assign(s.comp,{width:1280,height:720});
  const exprLayer=new s.Layer(s.comp,"ExprScale");
  exprLayer.transform["ADBE Scale"].expressionEnabled=true;
  exprLayer.transform["ADBE Scale"].setValue=()=>{throw Error("setValue over active expression");};
  const origCopy=s.Layer.prototype.copyToComp;
  s.Layer.prototype.copyToComp=function(comp){
    origCopy.call(this,comp);
    const copied=comp.layer(1);
    copied.transform["ADBE Scale"].expressionEnabled=true;
    copied.transform["ADBE Scale"].setValue=()=>{throw Error("setValue over active expression");};
  };
  try{
    assert.equal(s.run("saveLayers")[0],"ok");
    const h=s.handle();
    const d=s.project.activeItem=new s.CompItem("UHD");Object.assign(d,{width:3840,height:2160});
    assert.equal(s.run("recallSaved",h)[0],"ok");
    const [copy,helper]=d.stack;
    assert.equal(copy.parent,helper);
    assert.deepEqual([...helper.transform["ADBE Scale"].value],[300,300]);
  }finally{s.Layer.prototype.copyToComp=origCopy;}
});
