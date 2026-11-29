"use strict";
const $ = (id) => document.getElementById(id);
const dom = {
  groups: $("groups"),
  search: $("search"),
  favorites: $("favorites"),
  layout: $("layout"),
  settings: $("settings"),
  report: $("report"),
  status: $("status"),
  dot: $("dot"),
  compositionInfo: $("compositionInfo"),
  sheet: $("sheet"),
  sheetTitle: $("sheetTitle"),
  sheetBody: $("sheetBody"),
  close: $("close"),
  workspace: $("workspace"),
};
const landmarks = [...document.querySelectorAll("body>header,body>main,body>footer")];
const lightScheme = matchMedia("(prefers-color-scheme:light)");
const tintFilters = new Set();
const S = ToolState.data,
  A = S.appearance,
  byId = new Map(CATALOG.map((t) => [t.id, t])),
  PRODUCT_VERSION = window.PRODUCT_VERSION || "2.9.0",
  PRODUCT_LABEL = "AE Tools " + PRODUCT_VERSION.replace(/\.0$/, "");
let favoritesOnly = false,
  busy = false,
  returnTo = null,
  statusMessage = "",
  host = "Browser preview",
  logs = [],
  motionWatchTimer = 0,
  toolbarSignature = "";
const categories = [
  ...new Set([
    "Layers",
    "Animation",
    "Timeline",
    "Compositions",
    "Project",
    ...CATALOG.map((tool) => tool.category),
  ]),
];
function el(tag, cls, txt) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
}
const svgNamespace="http://www.w3.org/2000/svg";
const sprite=document.createElementNS(svgNamespace,"svg");
sprite.setAttribute("aria-hidden","true");sprite.classList.add("glyph-library");
sprite.innerHTML=Object.values(window.GLYPHS).join("");
document.body.prepend(sprite);
function icon(name) {
  const n=document.createElementNS(svgNamespace,"svg"), use=document.createElementNS(svgNamespace,"use");
  n.setAttribute("aria-hidden","true");n.classList.add("icon");n.setAttribute("viewBox","0 0 24 24");
  use.setAttribute("href","#ae-icon-"+name);n.append(use);return n;
}
function slotIcon(id,name){
  const url=DockIcons.source(id),override=S.iconOverrides[id],ink=S.buttonColors[id]?.ink;
  const glyph=url?DockIcons.picture(url):icon(override?.startsWith("glyph:")?override.slice(6):name);
  if(ink){
    glyph.style.color=ink;
    if(url)glyph.style.filter=tintFilter(ink,url.startsWith("data:"));
  }
  return glyph;
}
// Preserve glass shading. Imported silhouettes take the exact ink even if their source is black.
function tintFilter(hex,solid){
  const id=(solid?"ae-ink-":"ae-tint-")+hex.slice(1);
  if(!tintFilters.has(id)){
    const filter=document.createElementNS(svgNamespace,"filter"),matrix=document.createElementNS(svgNamespace,"feColorMatrix");
    filter.id=id;filter.setAttribute("color-interpolation-filters","sRGB");
    const rows=[1,3,5].map(i=>{
      const channel=parseInt(hex.slice(i,i+2),16)/255;
      if(solid)return "0 0 0 0 "+channel;
      return [.2126*channel,.7152*channel,.0722*channel,0,0].join(" ");
    });
    matrix.setAttribute("values",rows.join(" ")+" 0 0 0 1 0");filter.append(matrix);sprite.append(filter);
    tintFilters.add(id);
  }
  return "url(#"+id+")";
}
function slotColors(node,id){
  const colors=S.buttonColors[id] || {};
  node.style.backgroundColor=colors.fill || "";
  node.style.color=colors.ink || "";
  if(colors.ink)node.style.setProperty("--point-ink",colors.ink);
  else node.style.removeProperty("--point-ink");
}
function glyphButton(name, label, fn,slot) {
  const b = el("button", "mini");
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  if(slot){b.dataset.iconSlot=slot;slotColors(b,slot);}
  b.append(slot?slotIcon(slot,name):icon(name));
  b.onclick = fn;
  return b;
}
function button(label, fn, cls = "capsule") {
  const b = el("button", cls, label);
  b.type = "button";
  b.onclick = fn;
  return b;
}
function setStatus(msg, kind) {
  statusMessage = msg;
  const node = dom.status;
  node.textContent = msg;
  node.title = msg;
  node.classList.toggle("is-error", kind === "error");
  dom.dot.className = kind || "";
}
function persist() {
  const err = SettingsWindow.save();
  if (err) setStatus(err, "error");
  return err;
}
function toggle(list, id) {
  const i = list.indexOf(id);
  if (i < 0) list.push(id);
  else list.splice(i, 1);
}
function activePalette() {
  return A.theme==="Light" || (A.theme==="System" && lightScheme.matches) ? "Light" : "Dark";
}
function appearance() {
  if(!SettingsWindow.child)scheduleFitBoard();
  const root = document.documentElement.style;
  Object.keys(ToolState.bounds).forEach((k) =>
    root.setProperty("--" + k, A[k] + "px"),
  );
  document.body.classList.toggle("auto-fit", A.autoFit);
  document.body.classList.toggle("no-motion", !A.motion);
  const theme=activePalette();
  for (const [key,value] of Object.entries(A.palettes[theme])) document.body.style.setProperty("--"+key,value);
  root.setProperty("--accent", A.accent);
  root.setProperty("--duration", A.motion ? "130ms" : "0ms");
  root.setProperty(
    "--family",
    A.family === "System"
      ? '"Segoe UI",Arial,sans-serif'
      : A.family === "Mono"
        ? "Consolas,monospace"
        : "Arial,sans-serif",
  );
  document.body.classList.toggle("light", theme === "Light");
}
function remember(id, p, v) {
  (S.params[id] ||= {})[p.key] = v;
  persist();
}
function ordered() {
  return S.order.map((id) => byId.get(id));
}
function buttonTitle(target){return S.buttonNames[target.id] || target.title;}
function card(t) {
  const tile = el("article", "tile");
  tile.dataset.id = t.id;
  if (S.wide.includes(t.id)) tile.classList.add("wide");
  if (t.id === "anchor") {
    const grid = el("div", "anchor-block");
    const p = t.params[0];
    p.choices.forEach((label, i) => {
      const b = button(
        "",
        () => execute(t,[i]),
        "",
      );
      b.title = "Move anchor · " + label;
      b.setAttribute("aria-label", b.title);
      b.disabled = busy;
      const slot="anchor."+i;b.dataset.iconSlot=slot;slotColors(b,slot);
      if(S.iconOverrides[slot]){b.classList.add("custom-point");b.append(slotIcon(slot,"scan"));}
      grid.append(b);
    });
    grid.dataset.iconSlot="anchor";slotColors(grid,"anchor");
    const hasArtwork=DockIcons.source("anchor") || S.iconOverrides.anchor?.startsWith("glyph:");
    grid.classList.toggle("art-anchor",!!hasArtwork);
    if(hasArtwork){
      const artwork=slotIcon("anchor","scan");artwork.classList.add("pad-artwork");grid.prepend(artwork);
    }
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", t.title);
    tile.append(grid);
  } else if (t.id === "align") {
    tile.classList.add("align-pad");
    const [target,op]=t.params, icons=[t.icon,"align-left","align-h","align-right","align-top","align-v","align-bottom"];
    function action(i) {
      const b=glyphButton(icons[i],op.choices[i],()=>execute(t,[ToolState.param(t,target),i]),i?"align."+i:"align");
      b.className="align-action"; b.disabled=busy; return b;
    }
    const grid=el("div","align-actions");
    for (const i of [1,2,3,4,5,6]) grid.append(action(i));
    const bar=el("div","align-bar"), refs=el("div","align-refs");
    refs.setAttribute("role","radiogroup"); refs.setAttribute("aria-label","Align to");
    target.choices.forEach((title,i)=>{
      const label=el("label","align-ref"),radio=el("input");
      radio.type="radio"; radio.name="align-reference"; radio.value=i;
      radio.checked=ToolState.param(t,target)===i; radio.setAttribute("aria-label",title);
      radio.onchange=()=>{ if (radio.checked) remember(t.id,target,i); };
      label.title="Align to "+title;
      slotColors(label,"reference."+i);
      label.append(radio,el("span","ref-word",i?"Sel":"Comp")); refs.append(label);
    });
    bar.append(action(0),refs); tile.append(grid,bar);
  } else {
    const run = glyphButton(t.icon, buttonTitle(t), () => execute(t),t.id);
    run.className = "run";
    if (t.id==="textReveal") run.title=t.title+" · Characters appear one by one until the In marker.";
    run.disabled = busy;
    tile.append(run);
  }
  return tile;
}
function directionStrip() {
  const strip=el("div","direction-strip");
  strip.setAttribute("role","group"); strip.setAttribute("aria-label","Text entry direction");
  const ids=["textMoveIn","textMoveOut","textMoveBoth"];
  const selected=ids.map(id=>ToolState.param(byId.get(id),byId.get(id).params[1]));
  for (const [i,glyph] of ["arrow-up","arrow-down","arrow-right","arrow-left"].entries()) {
    const label=["Bottom to top","Top to bottom","Left to right","Right to left"][i];
    const b=glyphButton(glyph,label+" · text entry; reverse on exit",()=>{
      for (const id of ids) (S.params[id] ||= {})[byId.get(id).params[1].key]=i;
      persist();
      [...strip.children].forEach((node,k)=>node.setAttribute("aria-pressed",k===i));
    },"direction."+i);
    b.setAttribute("aria-pressed",selected.every(v=>v===i));
    strip.append(b);
  }
  return strip;
}
function render() {
  document.body.dataset.iconStyle=A.iconStyle;
  if(SettingsWindow.child)return;
  const barSlots=[["favorites","star"],["layout","layout-grid"],["settings","settings-2"],["report","list-filter"]];
  const nextToolbarSig=A.iconStyle+"|"+barSlots.map(([id])=>{
    const slot="bar."+id, c=S.buttonColors[slot];
    return (S.iconOverrides[slot] || "")+":"+(c?.ink || "")+":"+(c?.fill || "");
  }).join("|");
  if(nextToolbarSig!==toolbarSignature){
    toolbarSignature=nextToolbarSig;
    for(const [id,glyph] of barSlots){
      const btn=dom[id],slot="bar."+id;btn.dataset.iconSlot=slot;slotColors(btn,slot);
      if(id==="report" && !S.iconOverrides[slot])btn.textContent="Details";
      else btn.replaceChildren(slotIcon(slot,glyph));
      if(id==="report")btn.setAttribute("aria-label","Details");
    }
  }
  const target = dom.groups;
  const q = dom.search.value.trim().toLowerCase();
  const hiddenSet = new Set(S.hidden);
  const favSet = favoritesOnly ? new Set(S.favorites) : null;
  const byCategory = new Map();
  let total = 0;
  for (const t of ordered().concat(DockIcons.saved)) {
    if (hiddenSet.has(t.id)) continue;
    if (favSet && !favSet.has(t.id)) continue;
    if (q && !(buttonTitle(t) + " " + t.category + " " + t.help).toLowerCase().includes(q)) continue;
    let group = byCategory.get(t.category);
    if (!group) { group = []; byCategory.set(t.category, group); }
    group.push(t);
    total++;
  }
  const frag = document.createDocumentFragment();
  for (const cat of categories) {
    const group = byCategory.get(cat);
    if (!group) continue;
    const section = el("section", "group"),
      grid = el("div", "grid");
    section.append(el("h2", "", cat), grid);
    let hasTextMove = false;
    for (const t of group) {
      grid.append(card(t));
      if (!hasTextMove && (t.id==="textMoveIn" || t.id==="textMoveOut" || t.id==="textMoveBoth")) hasTextMove = true;
    }
    if (hasTextMove) grid.append(directionStrip());
    frag.append(section);
  }
  if (!total)
    frag.append(
      el(
        "p",
        "empty",
        q
          ? "No matching tools."
          : favoritesOnly
            ? "Star a tool in its options to add it here."
            : "Show tools in Customize layout.",
      ),
    );
  target.replaceChildren(frag);
  dom.favorites.setAttribute("aria-pressed", favoritesOnly);
  fitBoard();
}
function setCommandBusy(value) {
  busy=value;
  document.body.classList.toggle("busy",value);
  document.querySelectorAll("#groups .run,#groups .anchor-block button,#groups .align-action")
    .forEach(button=>button.disabled=value);
}
async function execute(t,override) {
  if (busy) return;
  if (t.id === "textMotion") return motionEditor();
  if (t.id === "transitionShifter") return transitionShifter();
  setCommandBusy(true);
  setStatus("Running " + buttonTitle(t) + "…");
  const textOpacityOnly=t.params?.some(p=>p.creationOnly && p.key==="motion" && ToolState.param(t,p)===0);
  const wireParams = (t.params || []).filter(p=>!p.creationOnly);
  const params = override || wireParams.map(p=>
    p.key==="travel" && textOpacityOnly ? 0 : ToolState.param(t,p));
  let logged = params;
  try {
    const unit=t.params?.find(p=>p.key==="travelUnit");
    if(unit && ToolState.param(t,unit)===1){
      const slot=wireParams.findIndex(p=>p.key==="travel");
      if(slot>=0){
        params[slot]=textOpacityOnly ? 0 : ToolState.param(t,t.params.find(p=>p.key==="travelPercent"));
        params.push(1);
      }
    }
    const layerOptions=byId.get("saveLayers");
    const recall=t.saved && [...t.saved,ToolState.param(layerOptions,layerOptions.params[0])];
    if (t.saved) logged = recall;
    const [msg] = t.saved ? await AEBridge.run("recallSaved",recall) : await AEBridge.run(t.id, params);
    setStatus(msg, "online");
    addLog(t.id, logged, msg);
  } catch (e) {
    setStatus(e.message, "error");
    addLog(t.id, logged, e.message);
    diagnostics(true);
  } finally {
    setCommandBusy(false);
    if(t.id==="saveLayers" || t.id==="saveEffects")refreshDockContext();
  }
}
function addLog(id, args, msg) {
  // Report only a bounded excerpt; file names/line numbers are supplied separately by JSX.
  const excerpt = String(msg)
    .replace(/(?:[A-Za-z]:[\\/]|\\\\)[^\r\n"<>|]+/g, "[local path]")
    .replace(/(?:file:\/\/\/|https?:\/\/)[^\s"'<>]+/gi, "[location]")
    .slice(0, 700);
  logs.push(
    [new Date().toISOString(), id, JSON.stringify(args), excerpt].join("  "),
  );
  logs = logs.slice(-12);
}
function clearMotionWatch() {
  if (motionWatchTimer) {
    clearTimeout(motionWatchTimer);
    motionWatchTimer = 0;
  }
}
function openSheet(title) {
  clearMotionWatch();
  if (dom.sheet.hidden) returnTo = document.activeElement;
  $("prefNav")?.remove();
  dom.sheetTitle.textContent = title;
  dom.sheetBody.replaceChildren();
  dom.sheet.hidden = false;
  if (document.activeElement!==dom.close) dom.close.focus({preventScroll:true});
  for(const n of landmarks){
    n.inert=true;n.setAttribute("aria-hidden","true");
  }
  return dom.sheetBody;
}
function closeSheet() {
  clearMotionWatch();
  if (SettingsWindow.child) { SettingsWindow.close(); return; }
  if (dom.sheet.hidden) return;
  dom.sheet.hidden = true;
  for (const n of landmarks) { n.inert=false;n.removeAttribute("aria-hidden"); }
  if (returnTo?.isConnected) returnTo.focus({preventScroll:true});
  else dom.search.focus();
}
function choices(parent, label, items, value, onChange) {
  const wrap = el("div", "control");
  wrap.append(el("div", "sub", label));
  const group = el("div", "choice");group.setAttribute("role","group");group.setAttribute("aria-label",label);
  items.forEach((name, i) => {
    const b = button(
      name,
      () => {
        group
          .querySelectorAll("button")
          .forEach((n, j) => n.setAttribute("aria-pressed", i === j));
        onChange(i);
      },
      "",
    );
    b.setAttribute("aria-pressed", i === value);
    group.append(b);
  });
  wrap.append(group);
  parent.append(wrap);
}
// Applied rigs store pixel values, including distances derived from large compositions.
function managerField(p){return p.key==="travel" ? {...p,max:32000} : p;}
function slider(parent, label, min, max, value, change, scale = 1, baseline = value, centered = false) {
  const wrap=el("div","control"), row=el("div","pair"), r=el("input"), n=el("input","field");
  r.type="range"; n.type="number";
  const split=centered && min<baseline && baseline<max;
  // One integral step per setting unit. The two halves give fine control near the factory size.
  const half=Math.max(baseline-min,max-baseline);
  r.min=split?-half:min; r.max=split?half:max; r.step=1;
  n.min=min/scale; n.max=max/scale; n.step=1/scale;
  r.setAttribute("aria-label",label); n.setAttribute("aria-label",label+" exact value");
  let current=value;
  function draw() {
    n.value=current/scale;
    r.value=split?Math.round((current-baseline)*half/(current<baseline?baseline-min:max-baseline)):current;
    r.setAttribute("aria-valuetext",String(current/scale));
  }
  function commit(v) {
    if (!Number.isInteger(v) || v<min || v>max || v===current) return;
    current=v; draw(); change(v);
  }
  r.oninput=()=>{const v=r.valueAsNumber;commit(split?baseline+Math.round(v*(v<0?baseline-min:max-baseline)/half):v);};
  r.onkeydown=e=>{
    if (["ArrowLeft","ArrowDown","ArrowUp","ArrowRight"].includes(e.key)) {
      e.preventDefault();commit(Math.min(max,Math.max(min,current+(["ArrowLeft","ArrowDown"].includes(e.key)?-1:1))));
    }
  };
  n.oninput=()=>{const v=n.valueAsNumber*scale;if(Number.isFinite(v) && Math.abs(v-Math.round(v))<0.00001)commit(Math.round(v));};
  n.onblur=draw;
  r.title="Double-click to restore "+baseline/scale;
  r.ondblclick=()=>commit(baseline);
  draw(); wrap.append(el("div","sub",label),row);row.append(r,n);parent.append(wrap);
}
function checkbox(parent, label, checked, fn) {
  const row = el("label", "row");
  const c = el("input", "check");
  c.type = "checkbox";
  c.checked = checked;
  c.onchange = () => fn(c.checked);
  row.append(el("span", "", label), c);
  parent.append(row);
}
async function motionEditor(family=0, phase=2) {
  refreshPreferences=()=>{};
  const body=openSheet("Manage animations"), view=el("div","manager"), header=el("div","manager-head");
  const status=el("p","hint","Reading selected layers…"), feedback=el("p","sub");
  for(const n of [status,feedback]) n.setAttribute("role","status");
  const reload=()=>motionEditor(family,phase);
  header.append(status,button("Refresh selection",reload));view.append(header);body.append(view);
  let snapshot, selectionKey, dirty=false, stale=false;
  const visible=()=>!SettingsWindow.closing && view.isConnected && !dom.sheet.hidden;
  function scheduleWatch() {
    clearMotionWatch();
    if (visible() && AEBridge.available && !stale) {
      motionWatchTimer = setTimeout(watch, 1200);
    }
  }
  const issue=el("div","manager-issue");
  view.append(issue);
  function showError(id,args,error) {
    addLog(id,args,error.message);
    const line=logs[logs.length-1];
    issue.replaceChildren();
    const ack=el("p","sub");ack.setAttribute("role","status");
    const copy=button("Copy error report",()=>{
      copyText(issue,ack,["AE Tools "+PRODUCT_VERSION,environment,"Manage animations",line].join("\n"),"Error report");
    });
    let environment=host!=="Browser preview"?host:(AEBridge.available?"After Effects (CEP)":host);
    if(AEBridge.available && host==="Browser preview")AEBridge.run("ping").then(([,version,build,os])=>{
      if(version) environment="After Effects "+version+" · build "+build+" · "+os;
    }).catch(()=>{});
    issue.append(copy,ack);
  }
  async function watch(){
    if(!visible() || !AEBridge.available || stale)return;
    if(!document.hidden && !busy){
      try{
        const [current]=await AEBridge.run("animationSelection");
        if(!visible())return;
        if(current!==selectionKey && selectionKey!==undefined){
          if(!dirty && !busy){reload();return;}
          if(dirty){
            stale=true;status.textContent="Selection changed. Refresh selection to load it and discard these edits.";
            view.querySelectorAll(".manager > div:not(.manager-head):not(.manager-issue) button,.manager input").forEach(n=>n.disabled=true);
            return;
          }
        }
        selectionKey=current;
      }catch(e){ /* Manual refresh remains available if the host is busy. */ }
    }
    if(visible() && !stale)scheduleWatch();
  }
  try {
    snapshot=await AEBridge.run("inspectAnimations");
  } catch(e){
    if(!visible())return;
    status.textContent=e.message;
    status.classList.add("is-error");
    showError("inspectAnimations",[],e);
    try { [selectionKey]=await AEBridge.run("animationSelection"); } catch(unavailable) {}
    if(visible())scheduleWatch();
    return;
  }
  selectionKey=snapshot[snapshot.length-1].split(":").slice(0,2).join(":");
  scheduleWatch();
  if (!visible()) return;
  const [count,textCount,fadeCount,revealCount,fadeData,ins,outs,entry,exit,revealData,scope]=snapshot;
  status.textContent=count+" selected · "+textCount+" text";
  const families=["All animations","Text Move","Auto Fader","Character Reveal"];
  const content=el("div"), filters=el("div");
  const navigation=el("div");view.append(navigation,filters,content,feedback);
  async function run(id,args) {
    if(busy || stale)return;
    setCommandBusy(true);const nodes=[...view.querySelectorAll("input,button")];
    const disabled=nodes.map(n=>n.disabled);nodes.forEach(n=>n.disabled=true);
    try {const [msg]=await AEBridge.run(id,args,scope);addLog(id,args,msg);setStatus(msg,"online");if(visible())await reload();}
    catch(e){feedback.textContent=e.message;feedback.classList.add("is-error");showError(id,args,e);setStatus(e.message,"error");}
    finally{setCommandBusy(false);nodes.forEach((n,i)=>n.disabled=disabled[i]);}
  }
  function draw(){
    dirty=false;
    filters.replaceChildren();navigation.replaceChildren();content.replaceChildren();feedback.textContent="";
    if(family)choices(navigation,"Animation",families,family,f=>{family=f;draw();(navigation.querySelector('[aria-pressed="true"]') || content.querySelector("button"))?.focus();});
    choices(filters,family===2 || family===0?"Remove phase":"Phase",["In","Out","In + Out"],phase,p=>{phase=p;draw();filters.querySelector('[aria-pressed="true"]')?.focus();});
    const footer=el("div","actions-bar manager-actions");
    const remove=button("Remove "+["In","Out","In + Out"][phase],()=>run("removeMotion",[family,phase]),"remove-action");
    function note(txt){content.append(el("p","hint",txt));}
    if (family===0) {
      for(const [idx,detail] of [[1,"In "+ins+"  ·  Out "+outs],[2,fadeCount+(Number(fadeCount)===1?" layer":" layers")],[3,revealCount+(Number(revealCount)===1?" layer":" layers")]]) {
        const row=button("",()=>{family=idx;draw();navigation.querySelector('[aria-pressed="true"]')?.focus();},"animation-row");row.setAttribute("aria-label",families[idx]);
        row.append(icon(["","type-both","blend","text-cursor-input"][idx]),el("strong","",families[idx]),el("span","sub",detail));content.append(row);
      }
      note("Choose an animation to edit it. Remove clears the selected phase across all three types.");
    } else if (family===1) {
      const t=byId.get("textMoveBoth"), params=t.params.filter(p=>!p.creationOnly).map(managerField);
      let raw=phase===1?exit:entry;
      if(phase===2)raw=entry && exit && entry!==exit?"mixed":entry || exit;
      const parsed=raw && !["edited","mixed"].includes(raw)?raw.split(",").map(Number):[];
      const vals=params.map((p,i)=>ToolState.valid(p,parsed[i])?parsed[i]:p.key==="travel" && S.params[t.id]?.motion===0?0:ToolState.param(t,p));
      note(raw==="edited"?"This phase has edits. Apply rebuilds its text animator.":raw==="mixed"?"Different values across phases or layers. Apply uses the values below on the selected text layers.":"In "+ins+" · Out "+outs+" · Duration 0 uses two seconds.");
      params.forEach((p,i)=>{
        const set=v=>{dirty=true;vals[i]=v;};
        if(p.choices) choices(content,p.title,i===1 && phase!==2?byId.get(phase?"textMoveOut":"textMoveIn").params[1].choices:p.choices,vals[i],set);
        else slider(content,p.title,p.min,p.max,vals[i],set,p.displayScale,p.default);
      });
      const apply=button("Apply / replace",()=>run("textMotion",[0,phase,...vals]),"primary");
      apply.disabled=!Number(textCount);footer.append(apply);
    } else if(family===2) {
      if (fadeData==="edited") {
        note("Auto Fader has unreadable controls. Use Remove In + Out to clear the effect and then apply Auto Fader from the dock.");
        footer.append(remove);content.append(footer);
        return;
      }
      const t=byId.get("autoFader"), parsed=fadeData && fadeData!=="mixed"?fadeData.split(",").map(Number):[];
      const fields=t.params.filter(p=>!p.creationOnly).map(managerField);
      const vals=fields.map((p,i)=>ToolState.valid(p,parsed[i])?parsed[i]:ToolState.param(t,p));
      let mask=0;
      note(fadeData==="mixed"?"Faders have different values. Only controls you change are applied.":fadeData?"Only controls you change are applied. Duration offsets the marker. Phase above selects what Remove clears.":Number(fadeCount)?"Legacy Auto Fader detected. Click Auto Fader in the dock to migrate, or Remove below.":"Apply Auto Fader from the dock to create a grouped effect.");
      const apply=button("Apply changes",()=>run("editFader",[mask,...vals]),"primary");apply.disabled=true;
      fields.forEach((p,i)=>{
        const set=v=>{dirty=true;vals[i]=v;mask|=1<<i;apply.disabled=!fadeData;};
        if(p.choices)choices(content,p.title,p.choices,i===0 && parsed[0]===3?-1:vals[i],set);
        else slider(content,p.title,p.min,p.max,vals[i],set,p.displayScale,p.default);
      });
      footer.append(apply);
    } else {
      const parsed=revealData && revealData!=="mixed"?revealData.split(",").map(Number):[];
      const validReveal=v=>Number.isInteger(v) && v>=1 && v<=600;
      const t=byId.get("textReveal"), vals=[validReveal(parsed[0])?parsed[0]:ToolState.param(t,t.params[0]),validReveal(parsed[1])?parsed[1]:ToolState.param(t,t.params[2])];
      note("Characters appear one by one up to In, then disappear from Out. Apply sets the duration for the chosen phase on existing reveals.");
      for (const i of [0,1]) if(phase===2 || phase===i) slider(content,i?"Out duration (frames)":"In duration (frames)",1,600,vals[i],v=>{dirty=true;vals[i]=v;},1,t.params[i?2:0].default);
      const apply=button("Apply timing",()=>run("editReveal",[phase,...vals]),"primary");apply.disabled=!Number(revealCount);footer.append(apply);
    }
    footer.append(remove);content.append(footer);
  }
  draw();
}
function transitionShifter() {
  const tool=byId.get("transitionShifter"), params=tool.params;
  const body=openSheet(tool.title), view=el("div","shifter");
  const read=i=>ToolState.param(tool,params[i]);
  body.append(view);
  function draw(focusMode) {
    view.replaceChildren();
    const mode=read(0), align=mode===2, stagger=mode===1;
    choices(view,"",params[0].choices,mode,value=>{remember(tool.id,params[0],value);draw(true);});
    const modes=view.querySelector(".choice");
    modes.setAttribute("aria-label","Timing action");modes.classList.add("shift-modes");
    if(focusMode)modes.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    const fields=el("section","shift-fields");
    view.append(fields);
    const hint=el("p","hint");
    function describe(){
      const target=read(mode+1);
      hint.textContent=align ? (target%3===2?"Place only the marker at the playhead.":"Move the transition as a unit to the playhead.") :
        stagger ? (target===0?"Space layer starts evenly. Keys and markers travel with each layer.":"Space transition starts evenly. The first layer in the chosen order stays in place.") :
        target>=2?"Move only the marker to change the transition duration.":"Move the layer edge and marker together to keep the transition duration.";
    }
    function select(i){
      const label=el("label","shift-field"), input=el("select");
      params[i].choices.forEach((name,index)=>{const o=el("option","",name);o.value=index;input.append(o);});
      input.value=read(i);input.onchange=()=>{remember(tool.id,params[i],Number(input.value));describe();};
      label.append(el("span","sub",params[i].title),input);fields.append(label);
    }
    select(mode+1);if(stagger)select(4);
    describe();fields.append(hint);
    const actions=el("div","shift-actions"), status=el("p","hint");status.setAttribute("role","status");
    let input;
    async function run(later,event) {
      if(busy)return;
      const args=params.map((_,i)=>read(i));
      if(!align){
        if(!input.checkValidity() || !Number.isInteger(input.valueAsNumber)){
          input.reportValidity();return;
        }
        args[5]=input.valueAsNumber*(event.shiftKey?5:1);
        if(args[5]>params[5].max){status.textContent="The step exceeds "+params[5].max+" frames.";return;}
      }
      args[6]=later;
      setCommandBusy(true);
      const buttons=[...view.querySelectorAll("button,select,input")];buttons.forEach(n=>n.disabled=true);
      status.classList.remove("is-error");
      status.textContent="Applying…";
      try {
        const [result]=await AEBridge.run(tool.id,args);
        const message=result==="Already up to date."?result:align?"Aligned to playhead.":(stagger?"Staggered":"Shifted")+" "+args[5]+" fr "+(later?"later.":"earlier.");
        status.textContent=message;setStatus(message,"online");addLog(tool.id,args,message);
      } catch(err){status.textContent=err.message;status.classList.add("is-error");setStatus(err.message,"error");addLog(tool.id,args,err.message);}
      finally {setCommandBusy(false);buttons.forEach(n=>n.disabled=false);}
    }
    if(align)actions.append(button("Align to playhead",e=>run(1,e),"primary"));
    else {
      const stepLabel=el("label","shift-step");input=el("input","field");input.type="number";
      input.min=1;input.max=params[5].max;input.step=1;input.required=true;input.value=read(5);
      input.oninput=()=>{if(input.checkValidity() && Number.isInteger(input.valueAsNumber)) remember(tool.id,params[5],input.valueAsNumber);};
      input.ondblclick=()=>{input.value=1;remember(tool.id,params[5],1);};
      stepLabel.append(el("span","sub",stagger?"Spacing (frames)":"Step (frames)"),input);fields.append(stepLabel);
      const arrows=[["Earlier","arrow-left",0],["Later","arrow-right",1]];
      for(const [title,glyph,later] of arrows){
        const action=button("",e=>run(later,e),"shift-arrow");
        action.append(icon(glyph),el("span","",title));action.title=title+" · Shift-click for 5×";actions.append(action);
      }
    }
    view.append(actions);
    if(!align)view.append(el("p","shift-tip","Shift-click for 5× the frame step."));
    view.append(status);
  }
  draw(false);
}

function copySettings(container,status) {
  container.querySelector(".import-box")?.remove();
  container.querySelector("textarea")?.remove();
  const tools={};
  for (const t of CATALOG.filter(t=>t.id!=="textMotion")) {
    tools[t.id]=Object.fromEntries((t.params || []).map(p=>[p.key,ToolState.param(t,p)]));
  }
  const data={format:"AE Tools settings",schema:1,productVersion:PRODUCT_VERSION,appearance:{...A},layout:{order:S.order,hidden:S.hidden,wide:S.wide,favorites:S.favorites},tools};
  if(Object.keys(S.iconOverrides).length){
    data.icons=Object.fromEntries(Object.entries(S.iconOverrides).map(([key,value])=>[key,value.startsWith("data:")?"custom image":value]));
  }
  if(Object.keys(S.buttonColors).length)data.buttonColors=S.buttonColors;
  copyText(container,status,JSON.stringify(data,null,2),"Settings JSON");
}
function openImportSettings(container,status) {
  container.querySelector("textarea.settings-copy")?.remove();
  const existing=container.querySelector(".import-box");
  if(existing){existing.remove();status.textContent="";return;}
  const box=el("div","import-box");
  const field=el("textarea","settings-copy");
  field.placeholder="Paste AE Tools settings JSON…";
  field.setAttribute("aria-label","Import settings JSON");
  const bar=el("div","actions-bar");
  bar.append(
    button("Apply settings",()=>{
      try{
        ToolState.importSettings(field.value);
        appearance();render();
        status.classList.remove("is-error");
        const err=persist();
        settings(err || "Settings imported.");
      }catch(e){status.textContent=e.message;status.classList.add("is-error");field.focus();}
    },"primary"),
    button("Cancel",()=>{box.remove();status.textContent="";status.classList.remove("is-error");})
  );
  box.append(field,bar);container.append(box);field.focus();
}
function copyText(container,status,text,label) {
  container.querySelector("textarea")?.remove();
  const field=el("textarea","settings-copy");field.readOnly=true;
  field.setAttribute("aria-label",label);field.value=text;container.append(field);
  field.focus();field.select();
  let ok=false;try{ok=document.execCommand("copy");}catch(e){}
  if(ok){field.remove();container.querySelector("button").focus();status.textContent="Copied · ready to paste.";}
  else{status.textContent="Press Ctrl+C to copy the selected text.";field.focus();field.select();}
}
function guide() {
  refreshPreferences=guide;
  const body=openSheet("Tool guide");tabs("Guide");
  const search=el("input","guide-search");search.type="search";search.placeholder="Find a tool or workflow";search.setAttribute("aria-label","Search guide");
  const list=el("div","guide-list");body.append(search,list);
  const guides=[
    ["Update and open","Close After Effects, run the Windows installer, then restart AE. Open Window → Extensions → AE Tools and dock the panel."],
    ["Text Move and Auto Fader","Use Text Move for lines or words. Auto Fader drives the whole layer. Drag In to set the end of the entrance, or Out to set the start of the exit. New animations use two seconds when the layer is long enough."],
    ["Timing multiple layers","Shift a transition with its layer edge, or move just its marker. Stagger uses the first ordered layer as the reference. Hold Shift on Earlier or Later for five times the displayed step. Out end is the last visible frame."],
    ["Edit, remove and reapply","Select layers and open Manage animations. Choose a family and phase. Remove animations on the dock clears all AE Tools animations by default. Set the button’s family and phase in Tool options."],
    ["Share your settings","Appearance → Copy settings copies your current appearance, layout and tool defaults as portable JSON. Use Import settings to restore a copied profile. Double-click any preference slider to restore its factory value."],
    ...CATALOG.map(t=>[t.title,t.help])
  ].map(([title,help])=>[title,help,(title+" "+help).toLowerCase()]);
  function draw(){
    const q=search.value.trim().toLowerCase(), frag=document.createDocumentFragment();
    for(const [title,help,haystack] of guides){
      if(q && !haystack.includes(q))continue;
      const row=el("section","guide-item");row.append(el("h3","",title),el("p","",help));frag.append(row);
    }
    if(!frag.childElementCount)frag.append(el("p","hint","No matching tools or workflows."));
    list.replaceChildren(frag);
  }
  search.oninput=draw;draw();
}

let refreshPreferences=()=>settings();
function tabs(active) {
  const nav=el("nav","pref-nav"); nav.id="prefNav"; nav.setAttribute("aria-label","Settings sections");
  for (const [name,fn,glyph] of [["Appearance",()=>settings(),"settings-2"],["Icons",()=>iconEditor(),"picture-in-picture-2"],["Animation",()=>animationDefaults(),"type-both"],["Tool options",toolSettings,"sliders-horizontal"],["Layout",()=>layout(),"layout-grid"],["Guide",guide,"search"]]) {
    const tab=button("",fn,"pref-tab"); tab.title=name;tab.setAttribute("aria-label",name);tab.append(icon(glyph),el("span","",name));
    if (name===active) tab.setAttribute("aria-current","page");
    nav.append(tab);
  }
  $("sheet").insertBefore(nav,$("sheetBody"));
}
let selectedIcon="parent";
function iconEditor(slot=selectedIcon){
  if(!DockIcons.targets.has(slot))slot="parent";
  selectedIcon=slot;refreshPreferences=()=>iconEditor(selectedIcon);
  const body=openSheet("Button icons");tabs("Icons");
  const workspace=el("div","icon-workspace"),board=el("section","tool-canvas"),page=el("section","icon-editor");
  board.setAttribute("aria-label","Editable buttons");page.setAttribute("aria-label","Selected button settings");
  body.append(workspace);workspace.append(board,page);
  const toolsGrid=el("div","tool-picker"),pads=el("div","pad-picker");
  board.append(el("h3","canvas-heading","Tools"),toolsGrid,pads);
  const names={
    anchor:"Move anchor",align:"Align layers",parent:"Parent to null",trimKeys:"Trim to keys",trimBelow:"Trim below",
    trimAbove:"Trim above",workArea:"Work area",sequence:"Sequence",sourceComp:"Source precomp",trimComp:"Trim comp",
    folders:"Create folders",sortItems:"Sort root",textMoveIn:"Text in",textMoveOut:"Text out",textMoveBoth:"Text in + out",
    textReveal:"Text reveal",textMotion:"Manage motion",removeMotion:"Remove motion",autoFader:"Auto Fader",transitionShifter:"Transition Shifter"
  };
  const cells=new Map(),panels=new Map();
  function canvasGlyph(target){
    if(target.id==="anchor" && !DockIcons.source("anchor") && !S.iconOverrides.anchor?.startsWith("glyph:")){
      const points=el("span","anchor-mini");for(let i=0;i<9;i++)points.append(el("i"));return points;
    }
    if(target.group==="Anchor points" && !S.iconOverrides[target.id])return el("span","point-mini");
    return slotIcon(target.id,target.glyph);
  }
  function paintCell(id){
    const {face,target}=cells.get(id);
    face.replaceChildren(canvasGlyph(target));slotColors(face,id);
  }
  function addCell(id){
    const target=DockIcons.targets.get(id),main=target.group==="Tools";
    let grid=toolsGrid;
    if(!main){
      if(!panels.has(target.group)){
        const section=el("section","pad-group"),heading=el("h4","",target.group),buttons=el("div","pad-buttons");
        section.append(heading,buttons);pads.append(section);panels.set(target.group,buttons);
        buttons.dataset.group=target.group;
      }
      grid=panels.get(target.group);
    }
    const b=button("",()=>choose(id),"tool-pick"),face=el("span","tool-face");
    b.dataset.editSlot=id;b.title=buttonTitle(target);b.setAttribute("aria-label","Edit "+target.group+" · "+b.title);
    b.append(face);
    if(main || target.group==="Saved buttons")b.append(el("span","tool-name",names[id] || buttonTitle(target)));
    cells.set(id,{button:b,face,target});paintCell(id);grid.append(b);
  }
  for(const category of categories)ordered().filter(t=>t.category===category).forEach(t=>addCell(t.id));
  for(const target of DockIcons.targets.values())if(target.group!=="Tools")addCell(target.id);
  const heading=el("h3","inspector-name");
  const nameRow=el("label","saved-name"),nameInput=el("input","field");
  nameInput.maxLength=80;nameInput.setAttribute("aria-label","Button name");nameRow.append(el("span","","Button name"),nameInput);
  nameInput.onchange=()=>{
    const value=nameInput.value.trim(),target=DockIcons.targets.get(selectedIcon);
    if(value && value!==target.title)S.buttonNames[selectedIcon]=value;else delete S.buttonNames[selectedIcon];
    const cell=cells.get(selectedIcon).button;
    cell.title=buttonTitle(target);cell.setAttribute("aria-label","Edit "+target.group+" · "+cell.title);
    cell.querySelector(".tool-name").textContent=cell.title;update("Button name updated.");
  };
  page.append(heading,nameRow);
  const drop=el("div","icon-drop"),sample=el("div","icon-sample"),actions=el("div","icon-actions");
  const file=el("input");file.type="file";file.accept="image/png,image/webp,image/jpeg,image/svg+xml";
  file.hidden=true;file.setAttribute("aria-label","Custom icon file");
  const status=el("p","hint");status.setAttribute("role","status");
  const reset=button("Use pack default",()=>setIcon(null));
  const upload=button("Choose image…",()=>file.click());
  upload.title="Choose or drop a PNG, SVG, WebP or JPEG";
  actions.append(upload,reset);drop.append(sample,actions,file);page.append(drop);
  const quick=el("div","icon-quick"),more=el("section","icon-more");
  const search=el("input","guide-search");search.type="search";search.placeholder="Find a symbol or artwork";search.setAttribute("aria-label","Find an icon");
  const gallery=el("div","icon-gallery");
  more.append(el("h4","canvas-heading","Icon library"),search,gallery);
  page.append(el("h4","canvas-heading","Suggested icons"),quick);
  const sizes=el("div","icon-sizes");
  drop.after(sizes);
  const colorUpdates=[];
  for(const [key,label] of [["ink","Icon color"],["fill","Button color"]]){
    const section=el("div","button-color");
    const picker=el("input"),hex=el("input","hex field"),palette=el("div","slot-palette");
    picker.type="color";picker.setAttribute("aria-label",label);
    hex.maxLength=7;hex.spellcheck=false;hex.setAttribute("aria-label",label+" hex");
    const clear=button("Auto",()=>changeColor(null));clear.title="Use the theme "+label.toLowerCase();
    const swatches=["#eeeeee","#353535","#64cfff","#62dc9c","#ffba69","#df92ff","#ff8188"];
    for(const value of swatches){
      const swatch=button("",()=>changeColor(value),"color-dot");swatch.style.setProperty("--swatch",value);
      swatch.title=label+" "+value;swatch.setAttribute("aria-label",swatch.title);palette.append(swatch);
    }
    function changeColor(value){
      const entry=S.buttonColors[selectedIcon] || {};
      if((value || undefined)===entry[key])return;
      if(value)entry[key]=value;else delete entry[key];
      if(Object.keys(entry).length)S.buttonColors[selectedIcon]=entry;else delete S.buttonColors[selectedIcon];
      update(label+" updated.");
    }
    function applyHex(){
      const raw=hex.value.trim(),bare=raw.replace(/^#/,"");
      if(!/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(bare)){hex.setAttribute("aria-invalid","true");status.textContent="Enter a three- or six-digit hex color.";return;}
      const full=bare.length===3?Array.from(bare,c=>c+c).join(""):bare;
      changeColor("#"+full.toLowerCase());
    }
    picker.oninput=()=>changeColor(picker.value);
    hex.onchange=applyHex;hex.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();hex.blur();}};
    colorUpdates.push(()=>{
      const value=S.buttonColors[selectedIcon]?.[key];
      picker.value=value || A.palettes[activePalette()][key==="ink"?"fg":"surface"];
      hex.value=value || "";hex.placeholder="Auto";hex.removeAttribute("aria-invalid");clear.disabled=!value;
      Array.from(palette.children).forEach((b,i)=>b.setAttribute("aria-pressed",value===swatches[i]));
    });
    section.append(el("strong","",label),picker,hex,clear,palette);page.append(section);
  }
  choices(board,"Dock icon style",["Line","Frosted"],A.iconStyle==="Frosted"?1:0,i=>{
    A.iconStyle=i?"Frosted":"Line";cells.forEach((_,id)=>paintCell(id));update("Dock icon style updated.");
  });
  page.append(status,more);
  const pretty=id=>id.replace(/-/g," ").replace(/^./,s=>s.toUpperCase());
  const glyphItems=DockIcons.glyphs.map(glyph=>{const label=pretty(glyph);return [glyph,label,label.toLowerCase()];});
  const artItems=Array.from(DockIcons.art,([id,label])=>[id,label,label.toLowerCase()]);
  function option(value,label,visual){
    const b=button("",()=>setIcon(value),"art-option");
    b.title=label;b.setAttribute("aria-label","Use "+label);b.dataset.art=value;b.append(visual);
    return b;
  }
  function drawLibrary(){
    const q=search.value.trim().toLowerCase(), frag=document.createDocumentFragment();
    for(const [glyph,label,lower] of glyphItems){
      if(!q || lower.includes(q))frag.append(option("glyph:"+glyph,label,icon(glyph)));
    }
    for(const [id,label,lower] of artItems){
      if(!q || lower.includes(q))frag.append(option(id,label,DockIcons.picture("icons/glass/"+id+".webp")));
    }
    if(!frag.childElementCount)frag.append(el("p","hint","No matching icons."));
    gallery.replaceChildren(frag);
    markOptions();
  }
  function suggestions(){
    quick.replaceChildren();
    for(const glyph of DockIcons.recommended(selectedIcon))quick.append(option("glyph:"+glyph,pretty(glyph),icon(glyph)));
    if(DockIcons.art.has(selectedIcon))quick.append(option(selectedIcon,"Frosted · "+DockIcons.art.get(selectedIcon),DockIcons.picture("icons/glass/"+selectedIcon+".webp")));
  }
  function markOptions(){
    const current=S.iconOverrides[selectedIcon];
    const fallback=A.iconStyle==="Frosted" && DockIcons.art.has(selectedIcon)?selectedIcon:"glyph:"+DockIcons.targets.get(selectedIcon).glyph;
    const active=current==="line"?"glyph:"+DockIcons.targets.get(selectedIcon).glyph:current || fallback;
    for(const b of page.querySelectorAll("[data-art]"))b.setAttribute("aria-pressed",b.dataset.art===active);
  }
  function preview(){
    const target=DockIcons.targets.get(selectedIcon);
    heading.textContent=buttonTitle(target);
    nameRow.hidden=target.group!=="Saved buttons";nameInput.placeholder=target.title;nameInput.value=S.buttonNames[selectedIcon] || "";
    sample.replaceChildren(canvasGlyph(target));slotColors(sample,selectedIcon);
    sizes.replaceChildren();
    for(const size of [16,24,32]){
      const pair=el("span"),thumb=canvasGlyph(target);
      thumb.style.width=thumb.style.height=size+"px";slotColors(pair,selectedIcon);
      pair.append(thumb,el("small","",size+" px"));sizes.append(pair);
    }
    reset.disabled=!S.iconOverrides[selectedIcon];
    colorUpdates.forEach(draw=>draw());markOptions();
  }
  function update(message){
    const err=persist();render();paintCell(selectedIcon);preview();status.textContent=err || message;
  }
  let generation=0;
  function setIcon(value){
    generation++;
    if(value===null)delete S.iconOverrides[selectedIcon];else S.iconOverrides[selectedIcon]=value;
    update(value===null?"Pack default restored.":"Icon updated.");
  }
  async function accept(f){
    if(!f)return;
    const work=++generation,id=selectedIcon;
    status.textContent="Reading image…";
    try{
      const data=await DockIcons.importFile(f);
      if(work===generation && id===selectedIcon && page.isConnected && !$("sheet").hidden)setIcon(data);
    }catch(e){if(work===generation && page.isConnected)status.textContent=e.message;}
  }
  file.onchange=()=>{accept(file.files[0]);file.value="";};
  function choose(id){
    cells.get(selectedIcon)?.button.setAttribute("aria-pressed","false");
    generation++;selectedIcon=id;
    cells.get(id).button.setAttribute("aria-pressed","true");
    status.textContent="";suggestions();preview();
  }
  search.oninput=drawLibrary;
  let hoverDrop;
  function highlightDrop(next){
    if(next===hoverDrop)return;
    hoverDrop?.classList.remove("over");hoverDrop=next;hoverDrop?.classList.add("over");
  }
  workspace.addEventListener("dragover",e=>{
    if(!Array.from(e.dataTransfer.types).includes("Files"))return;
    e.preventDefault();
    highlightDrop(e.target.closest("[data-edit-slot]") || (page.contains(e.target)?drop:null));
  });
  workspace.addEventListener("dragleave",e=>{if(!workspace.contains(e.relatedTarget))highlightDrop(null);});
  workspace.addEventListener("drop",e=>{
    e.preventDefault();highlightDrop(null);
    const cell=e.target.closest("[data-edit-slot]");
    if(!cell && !page.contains(e.target))return;
    if(cell)choose(cell.dataset.editSlot);
    accept(e.dataTransfer.files[0]);
  });
  for(const {button} of cells.values())button.setAttribute("aria-pressed","false");
  choose(slot);drawLibrary();
}

function toolSettings() {
  refreshPreferences=toolSettings;
  const body=openSheet("Settings");
  tabs("Tool options");
  const frag=document.createDocumentFragment();
  for (const category of categories) {
    const list=el("div","options-list");
    for (const t of ordered().filter(tool=>tool.category===category && tool.id!=="textMotion")) {
      const item=button("",()=>options(t)); item.setAttribute("aria-label","Options for "+t.title);
      item.append(slotIcon(t.id,t.icon),el("span","",t.title)); list.append(item);
    }
    frag.append(el("h3","section-label",category),list);
  }
  body.append(frag);
}
function parameterControls(body,t) {
  for (const p of t.params || []) {
    if (t.id==="transitionShifter") continue;
    const unit=t.params.find(field=>field.key==="travelUnit");
    if(unit && (p.key==="travelPercent" && !ToolState.param(t,unit) || p.key==="travel" && ToolState.param(t,unit)))continue;
    if (t.id==="align" && p.key==="operation") continue;
    const change = (v) => {
      remember(t.id, p, v);
      if(p.key==="travelUnit")options(t);
      render();
    };
    if (p.choices)
      choices(body, p.title, t.id==="align" && p.key==="reference"?["Comp","Sel"]:p.choices, ToolState.param(t, p), change);
    else slider(body, p.title, p.min, p.max, ToolState.param(t, p), change,p.displayScale,p.default);
  }
}
function animationDefaults(index=0) {
  const scroll = !$("sheet").hidden && $("sheetTitle").textContent === "Settings" ? $("sheetBody").scrollTop : 0;
  refreshPreferences=()=>animationDefaults(index);
  const body=openSheet("Settings"); tabs("Animation");
  const ids=["autoFader","textMoveIn","textMoveOut","textMoveBoth"], t=byId.get(ids[index]);
  choices(body,"Defaults for new animations",["Auto Fader","Text In","Text Out","Text In + Out"],index,i=>animationDefaults(i));
  const fader=t.id==="autoFader";
  const distance=ToolState.param(t,t.params.find(p=>p.key==="travelUnit"))?"travelPercent":"travel";
  const groups=fader ? [["Timing",["phases","inTime","outTime","ease"]],["Movement",["motion","side","travelUnit",distance]]] :
    [["Timing",["unit","frames","delay"]],["Movement",["motion","variant","travelUnit",distance]]];
  for(const [title,keys] of groups){
    const section=el("section","pref-section");section.append(el("h3","section-label",title));body.append(section);
    for(const key of keys){
      const param=t.params.find(p=>p.key===key), current=ToolState.param(t,param);
      if((key==="side" || key==="variant" || key===distance || key==="travelUnit") && ToolState.param(t,t.params.find(p=>p.key==="motion"))===0) continue;
      const update=value=>{
        remember(t.id,param,value);
        if(key==="motion" || key==="travelUnit"){
          animationDefaults(index);
          document.querySelector('[data-pref-key="'+key+'"] [aria-pressed="true"]')?.focus({preventScroll:true});
        }
      };
      const row=el("div");row.dataset.prefKey=key;section.append(row);
      if(param.choices)choices(row,param.title,param.choices,current,update);
      else slider(row,param.title,param.min,param.max,current,update,param.displayScale,param.default);
      if(key==="frames")row.append(el("p","hint","0 uses two seconds at the composition frame rate."));
    }
  }
  body.append(button("Reset these defaults",()=>{delete S.params[t.id];persist();animationDefaults(index);}));
  $("sheetBody").scrollTop = scroll;
}
function options(t) {
  const scroll = !$("sheet").hidden && $("sheetTitle").textContent === t.title ? $("sheetBody").scrollTop : 0;
  refreshPreferences=()=>options(t);
  const body = openSheet(t.title);
  tabs("Tool options");
  body.append(el("p", "hint", t.help));
  parameterControls(body,t);
  checkbox(body, "Favorite", S.favorites.includes(t.id), () => {
    toggle(S.favorites, t.id);
    persist();
    render();
  });
  const bar = el("div", "actions-bar");
  bar.append(button("Back to tools",toolSettings));
  if (t.params?.length) bar.append(button("Reset tool defaults",()=>{
    delete S.params[t.id]; persist(); options(t);
  }));
  body.append(bar);
  $("sheetBody").scrollTop = scroll;
}
function settings(statusText="") {
  const scroll = !$("sheet").hidden && $("sheetTitle").textContent === "Settings" ? $("sheetBody").scrollTop : 0;
  refreshPreferences=()=>settings();
  const body = openSheet("Settings");
  tabs("Appearance");
  const actions=el("div","actions-bar copy-settings"), result=el("span","sub",typeof statusText==="string"?statusText:"");
  result.setAttribute("role","status");
  actions.append(
    button("Copy settings",()=>copySettings(actions,result),"primary"),
    button("Import settings",()=>openImportSettings(actions,result)),
    result
  );body.append(actions);
  checkbox(body,"Open Settings in a separate window",A.detachedSettings,v=>change("detachedSettings",v));
  body.append(el("h3","section-label","Theme"));
  function change(k, v) {
    A[k] = v;
    if(k==="tile")A.height=v;
    appearance();
    persist();
  }
  choices(
    body,
    "Color scheme",
    ["Dark", "Light", "System"],
    ["Dark", "Light", "System"].indexOf(A.theme),
    (i) => { change("theme", ["Dark", "Light", "System"][i]); settings(); },
  );
  const palette=el("details","palette-controls");
  palette.append(el("summary","","Colors · "+activePalette()));
  const colorLabels={bg:"Background",surface:"Buttons",raised:"Hover and selection",edge:"Borders",fg:"Icons and text",sub:"Secondary text",muted:"Muted text",accent:"Accent"};
  for (const [key,label] of Object.entries(colorLabels)) {
    const row=el("div","row"),swatch=el("input"),hex=el("input","field hex");
    const colors=()=>key==="accent"?A:A.palettes[activePalette()];
    swatch.type="color"; hex.type="text"; hex.maxLength=7; hex.spellcheck=false;
    swatch.setAttribute("aria-label",label+" color"); hex.setAttribute("aria-label",label+" hex");
    hex.value=swatch.value=colors()[key];
    function commit(v) { const next=v.toLowerCase(); if(colors()[key]===next)return; colors()[key]=next; appearance(); persist(); }
    function normalizeHex(raw) {
      const bare=raw.trim().replace(/^#/,"");
      if(/^[0-9a-f]{6}$/i.test(bare))return "#"+bare.toLowerCase();
      if(/^[0-9a-f]{3}$/i.test(bare))return "#"+Array.from(bare,c=>c+c).join("").toLowerCase();
      return null;
    }
    swatch.oninput=()=>{ hex.value=swatch.value; commit(swatch.value); };
    hex.oninput=()=>{ if (/^#[0-9a-f]{6}$/i.test(hex.value)) { const norm=hex.value.toLowerCase(); swatch.value=norm; commit(norm); } };
    hex.onchange=()=>{ const norm=normalizeHex(hex.value); if(norm){ hex.value=swatch.value=norm; commit(norm); } };
    hex.onblur=()=>{ const norm=normalizeHex(hex.value); hex.value=norm || colors()[key]; if(norm && norm!==colors()[key]){ swatch.value=norm; commit(norm); } };
    const pair=el("div","pair"); pair.append(hex,swatch); row.append(el("span","",label),pair);palette.append(row);
  }
  palette.append(button("Reset palette",()=>{ Object.assign(A.palettes[activePalette()],ToolState.palettes[activePalette()]);A.accent=ToolState.defaults.accent;appearance();persist();settings(); }));
  body.append(palette);
  body.append(el("h3","section-label","Button layout"));
  checkbox(body, "Fit tools to panel size", A.autoFit, (v) => change("autoFit", v));
  const modes = el("div", "actions-bar");
  for (const [name, values] of [
    ["Compact", { tile: ToolState.defaults.tile, height: ToolState.defaults.height, gap: ToolState.defaults.gap }],
    ["Comfortable", { tile: 48, height: 48, gap: 7 }],
  ])
    modes.append(
      button(name, () => {
        Object.assign(A, values);
        appearance();
        persist();
        settings();
      }),
    );
  body.append(modes,el("p","hint","Double-click a slider to restore its default. The number field accepts an exact size."));
  const labels = {
    tile: "Button size",
    gap: "Grid gap",
    round: "Corner radius",
    icon: "Icon size",
    font: "Text size",
  };
  for (const k of Object.keys(labels))
    slider(body, labels[k] + " (px)", ...ToolState.bounds[k], A[k], (v) =>
      change(k, v), 1, ToolState.defaults[k], true
    );
  choices(
    body,
    "Typeface",
    ["System", "Arial", "Mono"],
    ["System", "Arial", "Mono"].indexOf(A.family),
    (i) => change("family", ["System", "Arial", "Mono"][i]),
  );
  checkbox(body, "Interface motion", A.motion, (v) => change("motion", v));
  const bar = el("div", "actions-bar");
  bar.append(
    button("Reset appearance", () => {
      Object.assign(A, ToolState.defaults,{palettes:{Dark:{...ToolState.palettes.Dark},Light:{...ToolState.palettes.Light}}});
      appearance();render();
      persist();
      settings();
    }),
    button("Diagnostics", () => diagnostics(false)),
  );
  body.append(
    bar,
    el("h3", "section-label", "About"),
    el("p", "about", PRODUCT_LABEL + " · Made by Nasaat"),
  );
  $("sheetBody").scrollTop = scroll;
}
function layout(focusId, focusAction) {
  const scroll = !$("sheet").hidden && $("sheetTitle").textContent === "Customize layout" ? $("sheetBody").scrollTop : 0;
  refreshPreferences=()=>layout();
  const body = openSheet("Customize layout");
  tabs("Layout");
  let dragged = null;
  function move(id, target) {
    if (id === target || byId.get(id).category !== byId.get(target).category)
      return;
    const pos = S.order.indexOf(target);
    S.order.splice(S.order.indexOf(id), 1);
    S.order.splice(pos, 0, id);
    persist();
    render();
    layout(id, focusAction);
  }
  const frag = document.createDocumentFragment();
  for (const category of categories) {
    const group = ordered().filter((t) => t.category === category);
    frag.append(el("h3", "section-label", category));
    group.forEach((t, i) => {
      const row = el("div", "layout-row");
      row.draggable = true;
      row.ondragstart = () => {
        dragged = t.id;
        row.classList.add("dragging");
      };
      row.ondragend = () => {
        row.classList.remove("dragging");
        body.querySelectorAll(".layout-row.drag-over").forEach((n) => n.classList.remove("drag-over"));
      };
      row.ondragover = (e) => {
        if (!dragged || dragged === t.id || byId.get(dragged).category !== t.category) return;
        e.preventDefault();
        row.classList.add("drag-over");
      };
      row.ondragleave = () => row.classList.remove("drag-over");
      row.ondrop = (e) => {
        e.preventDefault();
        row.classList.remove("drag-over");
        if (dragged) move(dragged, t.id);
      };
      const buttons = el("div", "actions");
      const identity = el("span", "layout-icon");
      identity.title = t.title;
      identity.setAttribute("role", "img");
      identity.setAttribute("aria-label", t.title);
      identity.append(slotIcon(t.id,t.icon));
      const name=el("span","tool-identity"); name.append(identity,el("span","",t.title)); row.append(name, buttons);
      function control(action, glyph, fn, on, disabled = false) {
        const b = glyphButton(glyph, action + " · " + t.title, fn);
        b.dataset.action = action;
        b.dataset.tool = t.id;
        b.disabled = disabled;
        if (on !== undefined) b.setAttribute("aria-pressed", on);
        buttons.append(b);
      }
      for (const [action, glyph, key] of [
        ["Favorite", "star", "favorites"],
        ["Hide", "eye-off", "hidden"],
        ["Large square", "layout-grid", "wide"],
      ]) {
        if(key==="wide" && (t.id==="align" || t.id==="anchor"))continue;
        control(
          action,
          glyph,
          () => {
            toggle(S[key], t.id);
            persist();
            render();
            layout(t.id, action);
          },
          S[key].includes(t.id),
        );
      }
      control(
        "Earlier",
        "arrow-up",
        () => {
          focusAction = "Earlier";
          move(t.id, group[i - 1].id);
        },
        undefined,
        !i,
      );
      control(
        "Later",
        "arrow-down",
        () => {
          focusAction = "Later";
          move(t.id, group[i + 1].id);
        },
        undefined,
        i === group.length - 1,
      );
      frag.append(row);
    });
  }
  body.append(frag);
  dom.sheetBody.scrollTop = scroll;
  if (focusId) {
    const all = [...body.querySelectorAll("button")];
    const fallbackAction = focusAction === "Earlier" ? "Later" : focusAction === "Later" ? "Earlier" : focusAction;
    const b =
      all.find((n) => n.dataset.tool === focusId && n.dataset.action === focusAction && !n.disabled) ||
      all.find((n) => n.dataset.tool === focusId && n.dataset.action === fallbackAction && !n.disabled);
    if (b) b.focus({ preventScroll: true });
  }
}
function diagnostics(error) {
  const body = openSheet(error ? "Command details" : "Diagnostics");
  if (error) body.append(el("p", "hint", statusMessage));
  const report =
    "AE Tools " + PRODUCT_VERSION + "\n" +
    host +
    "\n" +
    (ToolState.error ? "Settings: " + ToolState.error + "\n" : "") +
    logs.join("\n");
  const field = el("textarea");
  field.readOnly = true;
  field.value = report;
  field.setAttribute("aria-label", "Diagnostic report");
  body.append(field);
  const ack = el("p", "sub");
  ack.setAttribute("role", "status");
  const bar = el("div", "actions-bar");
  bar.append(
    button("Copy report", () => {
      field.focus();
      field.select();
      ack.textContent = document.execCommand("copy")
        ? "Copied."
        : "Select and copy the report.";
    }),
    button("Save TXT", () => {
      try {
        const fs = window.cep?.fs;
        if (fs) {
          const file = fs.showSaveDialogEx(
            "Save diagnostic report",
            "",
            "txt".split(","),
            "AE-Tools-diagnostics.txt",
          );
          if (file.err || !file.data) return;
          const written = fs.writeFile(file.data, report);
          ack.textContent = written.err
            ? "Save failed (" + written.err + ")."
            : "Saved.";
        } else {
          const a = el("a");
          const url = URL.createObjectURL(
            new Blob([report], { type: "text/plain" }),
          );
          a.href = url;
          a.download = "AE-Tools-diagnostics.txt";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          ack.textContent = "Download requested.";
        }
      } catch (e) {
        ack.textContent = e.message;
      }
    }),
  );
  body.append(bar, ack);
}
dom.favorites.onclick = () => {
  favoritesOnly = !favoritesOnly;
  render();
};
dom.settings.onclick = () => A.detachedSettings ? SettingsWindow.open("settings") : settings();
dom.layout.onclick = () => layout();
dom.close.append(icon("x"));
dom.close.onclick = closeSheet;
dom.search.oninput = render;
dom.report.onclick = () => diagnostics(false);
document.addEventListener("contextmenu",e=>{
  const slot=e.target.closest("[data-icon-slot]")?.dataset.iconSlot;
  if(slot && DockIcons.targets.has(slot) && dom.sheet.hidden){
    e.preventDefault();
    if(A.detachedSettings)SettingsWindow.open("icons/"+slot);
    else iconEditor(slot);
  }
});
const searchIcon=icon("search");searchIcon.dataset.icon="search";
document.querySelector("[data-icon=search]").replaceWith(searchIcon);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!dom.sheet.hidden) closeSheet();
    else if (dom.search.value) {
      dom.search.value = "";
      render();
    }
  }
  if (
    e.key === "/" &&
    dom.sheet.hidden &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")
  ) {
    e.preventDefault();
    dom.search.focus();
  }
  if (e.key === "Tab" && !dom.sheet.hidden) {
    const controls = [
      ...dom.sheet.querySelectorAll(
        "button:not(:disabled),input:not(:disabled):not([hidden]),select:not(:disabled),textarea:not(:disabled),summary",
      ),
    ].filter((n) => n.offsetParent !== null);
    if (!controls.length) return;
    const first = controls[0],
      last = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});
lightScheme.addEventListener("change", appearance);
let boardObserver = null, contextTimer = 0;
if(!SettingsWindow.child){
  boardObserver=new ResizeObserver(scheduleFitBoard);
  boardObserver.observe(dom.workspace);
}
appearance();
render();
if (SettingsWindow.child) {
  document.title="AE Tools Settings";
  document.body.classList.add("settings-window");
  openSheet("Settings").append(el("p","sub","Connecting to the dock…"));
}
SettingsWindow.init((rebuild=true)=>{$("settingsError")?.remove();appearance();if(rebuild)render();},view=>{
  $("settingsError")?.remove();
  if(view.startsWith("icons/") && DockIcons.targets.has(view.slice(6)))iconEditor(view.slice(6));
  else if(view==="layout")layout();
  else if(view==="refresh")refreshPreferences();
  else settings();
},msg=>{
  setStatus(msg,"error");
  if (SettingsWindow.child) {
    let status=$("settingsError");
    if (!status) { status=el("p","hint"); status.id="settingsError"; status.setAttribute("role","alert"); dom.sheet.prepend(status); }
    status.textContent=msg;
  }
});
let contextPending=false, contextSignature="", contextError="";
function logContextFailure(command,error){
  const text=command+" "+error.message;
  if(text!==contextError){addLog(command,[],error.message);contextError=text;}
}
async function refreshDockContext(){
  if(contextPending || busy || document.hidden || SettingsWindow.child || !AEBridge.available)return;
  contextPending=true;
  try {
    const [width,height,fps]=await AEBridge.run("compositionInfo");
    const info=dom.compositionInfo,rate=Number(fps);
    if(Number(width)>0 && Number(height)>0 && rate>0){
      info.textContent=width+" × "+height+" · "+Number(rate.toFixed(3))+" fps";
    } else {info.textContent="No active composition";}
    info.title="";
  } catch(e){
    dom.compositionInfo.title=e.message;
    logContextFailure("compositionInfo",e);
  }
  try {
    const rows=await AEBridge.run("savedButtonList");
    if(rows.length%5)throw Error("Incomplete saved button list.");
    const signature=JSON.stringify(rows);
    if(signature!==contextSignature){
      const saved=[];
      for(let i=0;i<rows.length;i+=5){
        const [item,kind,stamp,nonce,title]=rows.slice(i,i+5),id="saved."+stamp+"."+nonce+"."+item;
        saved.push({id,title,category:"Saved buttons",help:"Insert "+title,icon:kind==="effects"?"sliders-horizontal":"layers-2",saved:[Number(item),Number(stamp),Number(nonce)]});
      }
      contextSignature=signature;DockIcons.setSaved(saved);render();SettingsWindow.sync();
      if(!dom.sheet.hidden && dom.sheetTitle.textContent==="Button icons")iconEditor();
    }
  } catch(e){logContextFailure("savedButtonList",e);}
  finally {contextPending=false;}
}
if(!SettingsWindow.child && AEBridge.available){
  refreshDockContext();
  contextTimer=setInterval(refreshDockContext,1800);
  window.addEventListener("focus",refreshDockContext);
  document.addEventListener("visibilitychange",refreshDockContext);
}
window.addEventListener("pagehide",()=>{
  clearMotionWatch();
  cancelFitBoard();
  if(contextTimer){clearInterval(contextTimer);contextTimer=0;}
  boardObserver?.disconnect();
  lightScheme.removeEventListener("change",appearance);
  window.removeEventListener("focus",refreshDockContext);
  document.removeEventListener("visibilitychange",refreshDockContext);
},{once:true});
if (SettingsWindow.child) { /* Preferences never require a host command. */ }
else if (!AEBridge.available) setStatus("Browser preview · After Effects offline");
else
  AEBridge.run("ping")
    .then((fields) => {
      host =
        "After Effects " +
        fields[1] +
        " · build " +
        fields[2] +
        " · " +
        fields[3];
      setStatus(ToolState.error || "", ToolState.error ? "error" : "online");
    })
    .catch((e) => {
      addLog("ping", [], e.message);
      setStatus(e.message, "error");
    });
