// Stable slots keep artwork independent of translated tool names and toolbar order.
const DockIcons=(()=>{
  const availableGlass=new Set(window.GLASS_ICONS || []);
  const targets=new Map(), art=new Map(CATALOG.filter(t=>availableGlass.size?availableGlass.has(t.id):t.category!=="Saved buttons").map(t=>[t.id,t.title]));
  const add=(id,title,glyph,group)=>targets.set(id,{id,title,glyph,group});
  for(const t of CATALOG)add(t.id,t.title,t.icon,"Tools");
  const anchor=CATALOG.find(t=>t.id==="anchor"),align=CATALOG.find(t=>t.id==="align");
  anchor.params[0].choices.forEach((name,i)=>add("anchor."+i,name,"scan","Anchor points"));
  align.params[1].choices.slice(1).forEach((name,i)=>add("align."+(i+1),name,["align-left","align-h","align-right","align-top","align-v","align-bottom"][i],"Align"));
  ["Bottom to top","Top to bottom","Left to right","Right to left"].forEach((name,i)=>add("direction."+i,name,["arrow-up","arrow-down","arrow-right","arrow-left"][i],"Text direction"));
  for(const [id,name,glyph] of [["favorites","Show favorites","star"],["layout","Customize layout","layout-grid"],["settings","Settings","settings-2"],["report","Details","list-filter"]])add("bar."+id,name,glyph,"Toolbar");
  for(const [id,name] of [["save","Save"],["download","Downloads"],["folder","Downloads folder"],["explorer","Explorer"]])art.set("clip-"+id,"ClipDrop · "+name);
  const suggestions={
    anchor:["crosshair","frame"],align:["scan","frame"],parent:["group","workflow"],
    trimKeys:["scissors","key-round"],trimBelow:["scissors-line-dashed","arrow-down"],
    trimAbove:["scissors-line-dashed","arrow-up"],workArea:["crop","frame"],
    sequence:["list-ordered","list-start"],freezeLastFrame:["frame","panel-top-dashed"],reverseKeys:["key-round","arrow-down-up"],sourceComp:["frame","group"],trimComp:["frame","scissors"],
    folders:["folder-input","layout-grid"],sortItems:["folders","list-ordered"],
    textMoveIn:["text-cursor-input","arrow-right"],textMoveOut:["type","arrow-left"],
    textMoveBoth:["arrow-down-up","type"],textReveal:["baseline","type"],
    textMotion:["type-edit","sliders-horizontal"],removeMotion:["type-remove","eye-off"],
    autoFader:["eye-off","sliders-horizontal"],transitionShifter:["arrow-down-up","list-start"],
    direction:["arrow-down-up","between-horizontal-start"],
    saveLayers:["layers-2","group"],saveEffects:["sliders-horizontal","list-plus"],saved:["star","layers-2","sliders-horizontal"],
    bar:["layout-grid","sliders-horizontal","list-filter","star"]
  };
  const glyphs=Object.keys(window.GLYPHS);
  function recommended(id){
    const target=targets.get(id);
    return [...new Set([target.glyph,...(suggestions[id.split(".")[0]] || [])])];
  }
  function valid(value){
    return typeof value==="string" && (art.has(value) || value==="line" || (value.startsWith("glyph:") && glyphs.includes(value.slice(6))) ||
      value.length<=6200 && /^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(value));
  }
  function source(id){
    const custom=ToolState.data.iconOverrides[id];
    if(custom==="line" || custom?.startsWith("glyph:"))return "";
    if(custom?.startsWith("data:"))return custom;
    const key=custom || (ToolState.data.appearance.iconStyle!=="Line" && art.has(id)?id:"");
    return key?"icons/glass/"+key+".webp":"";
  }
  function picture(url){
    const img=document.createElement("img");img.alt="";img.draggable=false;
    img.className="icon dock-art";img.src=url;return img;
  }
  async function importFile(file){
    if(!file || file.size>8*1024*1024)throw Error("Choose an icon smaller than 8 MB.");
    if(!["image/png","image/jpeg","image/webp","image/svg+xml"].includes(file.type))throw Error("Choose a PNG, JPEG, WebP or SVG image.");
    const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error("The file could not be read."));r.readAsDataURL(file);});
    const img=new Image();img.src=data;
    try{await img.decode();}catch(e){throw Error("This image could not be opened.");}
    if(!img.naturalWidth || !img.naturalHeight)throw Error("This image has no visible dimensions.");
    const canvas=document.createElement("canvas");
    for(const size of [112,80,64]){
      canvas.width=canvas.height=size;const c=canvas.getContext("2d");
      c.imageSmoothingQuality="high";const scale=size/Math.max(img.naturalWidth,img.naturalHeight);
      const w=img.naturalWidth*scale,h=img.naturalHeight*scale;c.drawImage(img,(size-w)/2,(size-h)/2,w,h);
      const result=canvas.toDataURL("image/webp",0.84);
      if(valid(result))return result;
    }
    throw Error("The icon could not be stored. Try a smaller image.");
  }
  let saved=[];
  function setSaved(rows){
    for(const t of saved)targets.delete(t.id);
    saved=rows;
    for(const t of saved)add(t.id,t.title,t.icon,"Saved buttons");
  }
  function validSlot(id){return targets.has(id) || /^reference\.[01]$/.test(id) || /^saved\.\d{1,16}\.\d{1,9}\.\d{1,10}$/.test(id);}
  return {targets,art,glyphs,validSlot,setSaved,get saved(){return saved;},recommended,valid,source,picture,importFile};
})();

window.DockIconsForSettings=DockIcons;
