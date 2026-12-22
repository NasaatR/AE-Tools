"use strict";
let dismissExpressionReview = () => {};
function expressionEditor() {
  const t = (en, ru) => A.language === "ru" ? ru : en;
  const root = openSheet(t("Expression Find & Replace", "Поиск и замена выражений"), false, "expressions");
  const controls = el("div", "expr-controls"), flags = el("div","expr-flags"), heading = el("div","expr-actions");
  const view = el("div","expr-view"), status = el("p","expr-status"), list = el("div","expr-list");
  status.setAttribute("role","status");
  function input(label, id, type, limit) {
    const field = el("input");
    field.id = "expr-" + id;
    field.type = type;
    field.setAttribute("aria-label", label);
    if(type === "text") {
      field.className="field"; field.placeholder=label; field.maxLength=limit;
      field.autocomplete="off"; field.spellcheck=false; controls.append(field);
    } else {
      const row = el("label");
      row.append(field, el("span","",label));
      flags.append(row);
    }
    field.oninput = invalidate;
    return field;
  }
  const find = input(t("Find","Найти"),"find","text",1024);
  const replace = input(t("Replace with","Заменить на"),"replacement","text",8192);
  const regex = input(t("Regex","Регулярное выражение"),"regex","checkbox");
  const sensitive = input(t("Match case","Учитывать регистр"),"case","checkbox");
  const project = input(t("Entire project","Весь проект"),"project","checkbox");
  const hint = el("p","hint");
  const preview = button(t("Preview","Проверить"),scan), apply = button("",null,"primary");
  apply.onclick = commit;
  preview.id="expr-preview";apply.id="expr-apply";
  status.setAttribute("aria-live","polite");
  const toggle = button(t("Select all","Выбрать всё"),()=> {
    const enabled = matches.some(x=>x.editable&&!x.selected);
    for(const x of matches) x.selected=x.editable&&enabled;
    list.replaceChildren();draw(0);sync();
  });
  const resultActions=el("div","expr-results");
  resultActions.append(status,toggle);
  heading.append(preview,apply);
  controls.append(flags,hint,heading);
  view.append(controls,resultActions,list);
  root.append(view);
  let revision=0, stop=null, token="", matches=[], scanning=false, writing=false, closed=false, total=0;
  dismissExpressionReview=()=>{
    closed=true; revision++;
    stop?.();
    dismissExpressionReview=()=>{};
  };
  function sync(){
    const n=matches.filter(x=>x.selected).length;
    const clearing=matches.filter(x=>x.selected&&!x.after).length;
    preview.disabled=writing||!find.value;
    preview.textContent=scanning?t("Cancel","Отмена"):t("Preview","Проверить");
    apply.disabled=writing||!token||!n;
    apply.textContent=t("Apply","Применить")+" · "+n;
    toggle.hidden=!matches.some(x=>x.editable);
    toggle.disabled=writing;
    toggle.textContent=matches.some(x=>x.editable&&!x.selected)?t("Select all","Выбрать всё"):t("Clear selection","Снять выделение");
    if(token) {
      status.textContent=total+" "+t("matches","совпадений")+" · "+matches.length+" "+t("properties","свойств")+
        (clearing?t(" · Clear "," · Удалить выражений ")+clearing:"");
    }
  }
  function invalidate(){
    if(writing)return;
    ++revision;stop?.();token="";matches=[];scanning=false;status.textContent="";status.classList.remove("is-error");
    hint.textContent=(project.checked?t("All compositions","Все композиции"):t("Active composition","Активная композиция"))+
      (regex.checked?t(" · Groups $1, $2…"," · Группы $1, $2…"):t(" · Literal text"," · Обычный текст"))+
      t(" · One Undo"," · Одна отмена");
    list.replaceChildren();sync();
  }
  function diff(row,change){
    const a=row.before,b=change.after, end=Math.min(a.length,b.length);
    let lo=0,hi=0;
    while(lo<end&&a[lo]===b[lo])lo++;
    while(hi<end-lo&&a[a.length-hi-1]===b[b.length-hi-1])hi++;
    const fragment=document.createDocumentFragment();
    for(const [text,kind,sign] of [[a,"was","−"],[b,"now","+"]]){
      const line=el("pre","expr-"+kind);
      line.append(el("span","",sign+" "),text.slice(0,lo),el("mark","",text.slice(lo,text.length-hi)||"∅"),text.slice(text.length-hi));
      fragment.append(line);
    }
    return fragment;
  }
  function draw(from){
    const end=Math.min(from+30,matches.length);
    for(const change of matches.slice(from,end)){
      const row=change.row, card=el("article","expr-change"),label=el("label"), pick=el("input");
      pick.type="checkbox";pick.checked=change.selected;pick.disabled=!change.editable;
      pick.onchange=()=>{change.selected=pick.checked;sync();};
      const state=row.locked?t("Locked","Заблокирован"):!change.editable?t("Unchanged","Без изменений"):
        !row.enabled?t("Disabled","Выключено"):!change.after?t("Clear","Удалить"):"×"+change.count;
      label.append(pick,el("strong","",row.comp+" / #"+row.index+" "+row.layer),el("span","expr-pill",state));
      card.append(label,el("div","sub",row.path),diff(row,change));
      list.append(card);
    }
    if(end<matches.length){
      const more=button(t("Show more","Показать ещё"),()=>{more.remove();draw(end);list.children[end]?.querySelector("input")?.focus();});
      list.append(more);
    }
  }
  function compute(rows,query) {
    return new Promise((resolve,reject)=>{
      // Blob contains only shipped function sources. Query and scene data travel as structured messages.
      const source=expressionDiff.toString()+"\nself.onmessage="+expressionJob.toString()+";";
      const url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
      let worker;
      try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
      const timer=setTimeout(()=>finish(null,t("Regex timeout. Narrow the search.","Слишком долгий поиск. Уточните выражение.")),4000);
      function finish(data,error){
        clearTimeout(timer);worker.terminate();stop=null;
        if(error)reject(Error(error));else resolve(data);
      }
      stop=()=>finish(null,"Cancelled");
      worker.onmessage=e=>finish(e.data,e.data.error);
      worker.onerror=e=>{e.preventDefault();finish(null,e.message||"Search worker unavailable.");};
      worker.postMessage({rows,query});
    });
  }
  function error(e){
    status.textContent=e.message;status.classList.add("is-error");
  }
  async function scan(){
    if(scanning){invalidate();return;}
    if(writing||!find.value)return;
    invalidate();
    const rev=revision, rows=[];
    const query={find:find.value,replacement:replace.value,regex:regex.checked,sensitive:sensitive.checked};
    scanning=true;sync();status.textContent=t("Reading expressions…","Чтение выражений…");
    try{
      const [id,pages,size,comps,engine]=await AEBridge.run("expressionScan",[project.checked?"project":"active"],"",{timeoutMs:120000});
      if(rev!==revision)return;
      if(!/^expr-\d+-\d+$/.test(id)||!/^\d+$/.test(pages)||+pages>10000)throw Error("Invalid expression snapshot.");
      for(let i=0;i<+pages;i++){
        const [raw]=await AEBridge.run("expressionPage",[id,i]);
        if(rev!==revision)return;
        rows.push(...JSON.parse(raw));
      }
      if(rows.length!==+size)throw Error("Incomplete expression snapshot.");
      const result=await compute(rows,query);
      if(rev!==revision)return;
      matches=result.changes.map(x=>{
        const row=rows[x.i], editable=!row.locked&&row.before!==x.after;
        return {...x,row,editable,selected:editable};
      });
      total=result.total;token=id;
      hint.textContent=t("Compositions: ","Композиций: ")+comps+" · "+size+" "+t("expressions","выражений")+(engine?" · "+engine:"");
      draw(0);
    }catch(e){if(rev===revision)error(e);}
    finally{if(rev===revision){scanning=false;sync();}}
  }
  async function commit(){
    if(writing||busy||apply.disabled||!token)return;
    const edits=matches.filter(x=>x.selected).map(x=>[x.i,x.after]), id=token;
    writing=true;token="";setCommandBusy(true);sync();view.querySelectorAll("input,button").forEach(n=>n.disabled=true);
    status.textContent=t("Rechecking expressions…","Повторная проверка…");
    try{
      const [message]=await AEBridge.run("expressionReplace",[id,edits],"",{timeoutMs:120000});
      setStatus(message);
      if(!closed)status.textContent=t("Expressions updated: ","Изменено выражений: ")+edits.length;
    }catch(e){setStatus(e.message,"error");if(!closed)error(e);}
    finally{
      setCommandBusy(false);writing=false;
      if(!closed){
        matches=[];list.replaceChildren();controls.querySelectorAll("input").forEach(n=>n.disabled=false);
        sync();preview.focus();
      }
    }
  }
  controls.onkeydown=e=>{
    if((e.code==="Enter"||e.code==="NumpadEnter")&&!e.isComposing&&e.target.type==="text"&&!scanning){e.preventDefault();scan();}
  };
  invalidate();find.focus();
}
