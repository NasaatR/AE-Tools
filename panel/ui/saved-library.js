"use strict";
// Shared display vocabulary for dock tooltips, commands and the Settings library.
const SavedLibrary = (() => {
  const types = { adj:"Adj", text: "Text", shape: "Shape", comp: "Precomp", null: "Null",
    camera: "Camera", light: "Light", solid: "Solid", footage: "Footage" };
  const normalize = s => s.trim().toLowerCase().replace(/ё/g, "е");
  const tags = s => (s || "").split(/[,;#]+/).map(x => x.trim()).filter(Boolean);

  // Label ID and layer type carry different meanings. Color them independently.
  const typeColors = {shape:"#9ac4ff",text:"#f4a8d1",null:"#f49a93",adj:"#d4b0ff",camera:"#8eddce",
    solid:"#f5c080",footage:"#8bd0f1",comp:"#abdd93",light:"#ffe394"};
  const tagColors = ["#9ec3fa","#ecc2fa","#f9ce91","#84dad0","#a8d894","#f8b0af","#bdb6fa"];
  function tagColor(name){
    let h=0;
    for(const c of normalize(name)) h=(Math.imul(h,31)+c.codePointAt(0))>>>0;
    return tagColors[h%tagColors.length];
  }
  function stack(raw) {
    let source;
    try{ source=JSON.parse(raw); }catch{ return []; }
    if(!Array.isArray(source?.stack))return [];
    return source.stack.slice(0,8).filter(l=>l&&Object.hasOwn(types,l.type)&&
      Number.isFinite(l.first)&&Number.isFinite(l.last)).map(l=>({
        type:l.type,name:String(l.name||"").slice(0,64),first:Math.min(l.first,l.last),last:Math.max(l.first,l.last),
        label:Number.isInteger(l.label)&&l.label>=0&&l.label<=16?l.label:0
      }));
  }
  function paintStack(holder, target) {
    holder.replaceChildren();
    const rows=target.stack||[];
    holder.hidden=!rows.length;
    if(!rows.length)return;
    const min=Math.min(...rows.map(l=>l.first)),max=Math.max(...rows.map(l=>l.last));
    const pos=v=>Math.max(0,Math.min(100,(v-min)/(max-min||1)*100));
    const labels=rows.map((l,i)=>(i+1)+" · "+types[l.type]+" · "+l.name+" · "+l.first.toFixed(2)+"–"+l.last.toFixed(2)+" s");
    holder.title=labels.join("\n");
    for(const [i,l] of rows.slice(0,4).entries()){
      const line=el("span","stack-row"), chip=el("span","stack-type",types[l.type]);
      chip.dataset.kind=l.type;
      chip.style.backgroundColor=typeColors[l.type];
      const track=el("span","stack-track"),bar=el("span","stack-bar");
      bar.style.left=pos(l.first)+"%";
      bar.style.width=Math.max(2,pos(l.last)-pos(l.first))+"%";
      bar.style.backgroundColor=l.label?aeLabelColors[l.label+1]:"#999999";
      bar.dataset.label=l.label;
      line.title=labels[i];
      track.append(bar);line.append(chip,track);holder.append(line);
    }
  }
  // Also recognize physical keys typed in the other layout, e.g. «ырфзу» for “shape”.
  function alternate(q){
    const en="qwertyuiop[]asdfghjkl;'zxcvbnm,.",ru="йцукенгшщзхъфывапролджэячсмитьбю";
    return [...q].map(c=>en.includes(c)?ru[en.indexOf(c)]:ru.includes(c)?en[ru.indexOf(c)]:c).join("");
  }
  function badges(kind, raw) {
    const fallback = [kind === "effects" ? "Effects" : "Layers"];
    if (!raw) return fallback;
    let data;
    try { data = JSON.parse(raw); } catch { return fallback; }
    if (!data || !Array.isArray(data.types) || !Number.isSafeInteger(data.layers) || data.layers < 0 ||
        !Number.isSafeInteger(data.fx) || data.fx < 0) return fallback;
    const labels = [...new Set(data.types.filter(k => Object.hasOwn(types, k)).map(k => types[k]))];
    if (stack(raw).some(l=>l.type==="adj")&&!labels.includes("Adj")) labels.push("Adj");
    if (data.layers) labels.push(data.layers + (data.layers === 1 ? " layer" : " layers"));
    if (data.fx) labels.push("FX " + data.fx);
    if (data.keyed === true) labels.push("Keyframed");
    if (data.threeD === true) labels.push("3D");
    return labels.length ? labels : fallback;
  }
  function compact(t) {
    const primary = t.badges?.[0] || (t.kind === "effects" ? "FX" : "Layers");
    return ({ Footage: "Media", Precomp: "Comp", Camera: "Cam", Effects: "FX" })[primary] || primary;
  }
  function mount(workspace, board, cells, manage) {
    const storage = el("section", "library-storage");
    storage.setAttribute("aria-label", uiLabel("Global Saved Library"));
    const header = el("div", "storage-header"), folder = el("div", "library-folder");
    const title = el("h3", "", uiLabel("Global Saved Library")), count = el("span", "library-count");
    const path = el("input", "library-path");
    path.readOnly = true;
    path.setAttribute("aria-label", uiLabel("Saved library folder"));
    path.onclick = () => path.select();
    const actions = el("div", "storage-actions pack-actions"), notice = el("div", "library-notice");
    notice.setAttribute("role", "status");
    function action(label, glyph, cmd) {
      const control = button("", () => manage(cmd, []));
      control.append(icon(glyph), el("span", "", label));
      return control;
    }
    const choose = action(uiLabel("Choose folder"), "folder-open", "savedChooseFolder");
    const reset = action(uiLabel("Reset to default"), "rotate-ccw", "savedResetFolder");
    const exportAll = action(uiLabel("Export All Saved Buttons Pack"), "download", "savedExportPack");
    const importPack = action(uiLabel("Import Pack"), "upload", "savedImportPack");
    const importOne = action(uiLabel("Import button"), "file-video", "savedImport");
    exportAll.title = "Export every saved button, including hidden and filtered cards";
    importPack.title = importOne.title = "Only open trusted presets. They may include expressions and footage paths.";
    const tools = el("div", "storage-actions");
    folder.append(title, count);
    const folderGlyph=icon("folder-open");
    folderGlyph.classList.add("library-folder-glyph");
    folder.prepend(folderGlyph);
    header.append(folder, path);
    tools.append(choose, reset);
    actions.append(exportAll, importPack, importOne);
    const hint = el("p", "library-hint",
      uiLabel("Choose a dedicated Dropbox or Yandex Disk folder on each PC. Switch folders without moving files. Use a pack to copy buttons."));
    storage.append(header, tools, actions, hint, notice);
    workspace.prepend(storage);

    const library = el("section", "saved-browser"), controls = el("div", "saved-controls");
    library.setAttribute("aria-label", "Saved buttons");
    const search = el("input", "saved-search");
    search.type = "search";
    search.placeholder = uiLabel("Find name, tag or type");
    search.setAttribute("aria-label", uiLabel("Find saved buttons"));
    search.setAttribute("aria-keyshortcuts", "Control+F /");
    search.title = "Ctrl+F · Find saved buttons";
    const favorites = glyphButton("star", "Filter favorite saved buttons", () => {
      onlyStars = !onlyStars;
      filter();
    });
    favorites.title = "Favorites only · Shift+F";
    favorites.setAttribute("aria-keyshortcuts", "Shift+F");
    const clear = button("Clear", () => { clearFilters(); search.focus(); }, "library-clear");
    clear.setAttribute("aria-label", "Clear saved filters");
    controls.append(search, favorites, clear);
    const pills = el("div", "saved-tags"), grid = el("div", "saved-grid");
    pills.setAttribute("role", "group");
    pills.setAttribute("aria-label", uiLabel("Filter by tag"));
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", uiLabel("Saved button cards"));
    grid.dataset.group = "Saved buttons";
    const empty = el("p", "library-empty", uiLabel("No matching saved buttons."));
    const keys = el("p", "library-hint", uiLabel("Arrows to browse · Enter to select · F2 to rename · F to star"));
    library.append(controls, pills, grid, empty, keys);
    board.prepend(library);
    let onlyStars = false, tag = "", cursor = "", visible = [], pending = false, lastTags = "";
    let folderPath = "", info = DockIcons.libraryLocation;
    function showPath() {
      const active = info.path || "Folder.userData/Nasaat/AE Tools/saved-buttons/";
      folderGlyph.style.color=tagColor(active.split(/[\\/]/).filter(Boolean).pop()||"Library");
      path.value = path.title = active.replace(/\\/g, "/");
      reset.title = info.standard || "Restore the local saved-buttons folder";
      reset.disabled = pending || !!(info.path && info.path === info.standard && !info.error);
      choose.disabled = pending;
      importPack.disabled = importOne.disabled = pending || !!info.error;
      exportAll.disabled = pending || !DockIcons.saved.length || !!info.error;
      if (info.error) notice.textContent = info.error;
    }
    function working(value, message) {
      pending = value;
      storage.setAttribute("aria-busy", value);
      showPath();
      notice.textContent = message;
    }
    function describe(cell) {
      const { target, button: pick } = cell, name = buttonTitle(target);
      const signature = JSON.stringify([name, target.title, target.tags, target.badges, target.stack]);
      if (cell.signature === signature) return;
      cell.signature = signature;
      pick.title = [name, ...(target.badges || []), target.tags, "Enter to select · F2 to rename · F to star"].filter(Boolean).join(" · ");
      pick.setAttribute("aria-label", "Edit Saved buttons · " + name);
      pick.setAttribute("aria-description", [...(target.badges || []), target.tags].filter(Boolean).join(" · "));
      pick.querySelector(".tool-name").textContent = name;
      cell.star.setAttribute("aria-label", "Favorite saved button · " + name);
      cell.star.title = "Favorite · F";
      const metadata = target.badges || [target.kind === "effects" ? "Effects" : "Layers"];
      paintStack(cell.stack,target);
      const visibleTypes=new Set((target.stack||[]).slice(0,4).map(l=>types[l.type]));
      cell.badges.replaceChildren(...metadata.filter(label=>!visibleTypes.has(label)).map(label=>{
        const type=Object.keys(types).find(k=>types[k]===label);
        const chip=el("span",type?"stack-type":"saved-badge",label);
        if(type)chip.style.backgroundColor=typeColors[type];
        return chip;
      }));
      for(const tagName of tags(target.tags).slice(0,3)){
        const chip=el("span","stack-tag",tagName);
        chip.style.backgroundColor=tagColor(tagName);
        chip.title=tagName;cell.badges.append(chip);
      }
      cell.tags = tags(target.tags).map(normalize);
      const aliases={text:"текст",shape:"фигура шейп",adj:"корректирующий adjustment",solid:"заливка солид",camera:"камера",footage:"футаж видео",comp:"прекомп",null:"нуль пустой",light:"свет"};
      cell.tokens = normalize([name, target.title, target.tags, ...metadata,
        ...(target.stack||[]).map(l=>l.name+" "+types[l.type]+" "+aliases[l.type])].join(" "));
    }
    function add(cell) {
      const { button: pick, target } = cell, id = target.id;
      cell.card = el("div", "saved-card");
      cell.star = glyphButton("star", "", () => star(id));
      cell.star.className = "saved-star";
      cell.badges = el("span", "saved-badges");
      cell.stack = el("span","saved-stack");
      pick.append(cell.stack,cell.badges);
      pick.setAttribute("aria-keyshortcuts", "F F2");
      pick.onfocus = () => setCursor(id);
      cell.card.append(pick, cell.star);
      grid.append(cell.card);
      describe(cell);
    }
    function setCursor(id) {
      if (cursor && cells.has(cursor)) cells.get(cursor).button.tabIndex = -1;
      cursor = id || "";
      if (cursor) cells.get(cursor).button.tabIndex = 0;
    }
    function focusAt(index) {
      const cell = cells.get(visible[Math.max(0, Math.min(visible.length - 1, index))]);
      if (!cell) { search.focus(); return; }
      cell.button.focus({ preventScroll: true });
      cell.card.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    function star(id) {
      toggle(S.favorites, id);
      const error = persist();
      if (error) {
        toggle(S.favorites, id);
        notice.textContent = error;
      }
      render();
      filter();
    }
    function filter() {
      const q = normalize(search.value), next = [], stars = new Set(S.favorites);
      const other=alternate(q);
      const previous = visible.indexOf(cursor);
      const inGrid = grid.contains(document.activeElement);
      for (const { id } of DockIcons.saved) {
        const cell = cells.get(id);
        if (!cell) continue;
        const starred = stars.has(id);
        cell.star.setAttribute("aria-pressed", starred);
        cell.button.tabIndex = -1;
        cell.star.tabIndex = -1;
        cell.card.hidden = (onlyStars && !starred) || !!(tag && !cell.tags.includes(tag)) || (!matchesQuery(cell.tokens, q)&&!matchesQuery(cell.tokens,other));
        if (!cell.card.hidden) next.push(id);
      }
      // Keyboard order follows the actual cards, including additions from a background sync.
      visible = next;
      const selected = visible.includes(cursor) ? cursor : visible[Math.min(Math.max(previous, 0), visible.length - 1)];
      setCursor(selected);
      favorites.setAttribute("aria-pressed", onlyStars);
      for (const pill of pills.children) pill.setAttribute("aria-pressed", pill.dataset.tag === tag);
      clear.hidden = !(tag || q || onlyStars || search.value);
      empty.hidden = !!visible.length;
      count.textContent = clear.hidden ? String(visible.length) : visible.length + " / " + DockIcons.saved.length;
      if (inGrid && !document.activeElement?.closest(".saved-card:not([hidden])")) focusAt(previous);
    }
    search.oninput = filter;
    function clearFilters() {
      tag = "";
      onlyStars = false;
      search.value = "";
      filter();
    }
    function refresh() {
      info = DockIcons.libraryLocation;
      const changed = folderPath && info.path && folderPath !== info.path;
      if (!pending && !info.error && (changed || storage.dataset.error)) notice.textContent = "";
      if (info.error) storage.dataset.error = "true";
      else delete storage.dataset.error;
      folderPath = info.path;
      showPath();
      library.hidden = !DockIcons.saved.length;
      const all = new Map();
      for (const t of DockIcons.saved) {
        for (const name of tags(t.tags)) if (!all.has(normalize(name))) all.set(normalize(name), name);
      }
      if (!all.has(tag)) tag = "";
      const key = JSON.stringify([...all]);
      if (key !== lastTags) {
        const old = document.activeElement?.dataset.tag, left = pills.scrollLeft;
        const list = [...all].map(([value, name]) => {
          const pill = button(name, () => { tag = tag === value ? "" : value; filter(); }, "filter-pill");
          pill.dataset.tag = value;
          pill.style.setProperty("--tag",tagColor(name));
          pill.title = name;
          pill.setAttribute("aria-label", "Filter tag · " + name);
          return pill;
        });
        pills.replaceChildren(...list);
        pills.hidden = !list.length;
        pills.scrollLeft = left;
        if (old) (list.find(pill => pill.dataset.tag === old) || search).focus({ preventScroll: true });
        lastTags = key;
      }
      if (changed) clearFilters();
      else filter();
    }
    function keydown(e) {
      if (e.isComposing || e.defaultPrevented || e.altKey || library.hidden) return;
      const target = e.target, code = e.code, modified = e.ctrlKey || e.metaKey;
      const card = target.closest?.("[data-edit-slot]");
      const text = target.matches?.("input,textarea,select,[contenteditable=true]");
      if ((modified && code === "KeyF" && !e.shiftKey) || (!text && !modified && !e.shiftKey && code === "Slash")) {
        search.focus();
        search.select();
      } else if (modified || !library.contains(target)) return;
      else if (code === "Escape" && !clear.hidden) {
        clearFilters();
        search.focus();
      } else if (target === search && ["ArrowDown","ArrowUp","Enter","NumpadEnter"].includes(code)) {
        focusAt(code === "ArrowUp" ? visible.length - 1 : 0);
      } else if (text) return;
      else if (code === "F2" && card) {
        card.click();
        const field = workspace.querySelector(".saved-name input");
        field.focus();
        field.select();
      } else if (code === "KeyF" && (card || e.shiftKey)) {
        if (!e.repeat) {
          if (e.shiftKey) favorites.click();
          else star(card.dataset.editSlot);
        }
      } else if (card && ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(code)) {
        const index = visible.indexOf(card.dataset.editSlot);
        const cols = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(" ").length);
        const next = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - cols,
          ArrowDown: index + cols, Home: 0, End: visible.length - 1 }[code];
        if (code === "ArrowUp" && next < 0) search.focus();
        else focusAt(next);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    }
    return { grid, add, describe, refresh, working, keydown, clearFilters, setCursor };
  }
  return { mount, badges, compact, stack, typeColors, tagColor, alternate };
})();
