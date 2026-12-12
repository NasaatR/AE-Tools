"use strict";
const vm=require("node:vm"),fs=require("node:fs");
function expressionScene(){
  class CompItem {
    constructor(id, layers) {
      this.name="Комп "+id;this.id=id;this.layers=layers;this.numLayers=layers.length;
      layers.forEach((l,i)=>{l.index=i+1;});
    }
    layer(i){return this.layers[i-1];}
  }
  const ops={opened:0,closed:0,writes:0};
  const leaf=(text,enabled=true)=>{
    let current=text;
    return {matchName:"ADBE Opacity",name:"Opacity",propertyType:1,canSetExpression:true,expressionEnabled:enabled,
      expressionError:"",get expression(){return current;},
      set expression(next){ops.writes++;current=next;this.expressionError=next==="bad()"?"Invalid expression":"";
        this.expressionEnabled=!!next&&!this.expressionError;
        if(next==="throw()")throw Error("AE write failed");}};
  };
  function group(name,list,extra={}){
    return {matchName:name,name,numProperties:list.length,property:k=>typeof k==="number"?list[k-1]:
      list.find(x=>x.matchName===k)||extra[k]||null};
  }
  const a=leaf('thisComp.layer("Title 01").index + 2'), b=leaf('effect("title 02")(1)',false),
    c=leaf('effect("Title 03")(2)'), d=leaf('effect("Title 04")(3)');
  const l1=Object.assign(group("Layer",[group("ADBE Effect Parade",[group("Glow",[a])])],
    {"ADBE Transform Group":group("Transform",[b,leaf("")])}),{name:"Титры",id:12});
  const l2=Object.assign(group("Layer",[c]),{name:"Locked",locked:true,id:13});
  const l3=Object.assign(group("Layer",[d]),{name:"Other comp",id:14});
  const comps=[new CompItem(10,[l1,l2]),new CompItem(20,[l3])];
  const project={rootFolder:{},numItems:3,item:i=>comps[i-1]||{},activeItem:comps[0],expressionEngine:"javascript-1.0"};
  const app={project,version:"27",beginUndoGroup(){ops.opened++;},endUndoGroup(){ops.closed++;}};
  const ctx=vm.createContext({app,CompItem,PropertyType:{PROPERTY:1},$:{os:"Windows"}});
  const api=vm.runInContext(fs.readFileSync("build/panel/host.jsx","utf8")+"\nAETools;",ctx);
  const call=(id,...args)=>api.run(id,encodeURIComponent(JSON.stringify(args)),"").split("|").map(decodeURIComponent);
  const scan=(scope="active")=>{
    const [status,id,n]=call("expressionScan",scope);if(status!=="ok")throw Error(id);
    const rows=[];
    for(let i=0;i<+n;i++) rows.push(...JSON.parse(call("expressionPage",id,i)[1]));
    return {id,rows,pages:+n};
  };
  return {a,b,c,d,comps,ops,ctx,app,l1,l2,call,scan,project};
}
module.exports={expressionScene};
