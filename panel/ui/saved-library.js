"use strict";
// Shared display vocabulary for dock tooltips, commands and the Settings library.
const SavedLibrary = (() => {
  const types = { text: "Text", shape: "Shape", comp: "Precomp", null: "Null",
    camera: "Camera", light: "Light", solid: "Solid", footage: "Footage" };
  const normalize = s => s.trim().toLowerCase().replace(/ё/g, "е");
  const tags = s => (s || "").split(/[,;#]+/).map(x => x.trim()).filter(Boolean);

  function badges(kind, raw) {
    const fallback = [kind === "effects" ? "Effects" : "Layers"];
    if (!raw) return fallback;
    let data;
    try { data = JSON.parse(raw); } catch { return fallback; }
    if (!data || !Array.isArray(data.types) || !Number.isSafeInteger(data.layers) || data.layers < 0 ||
        !Number.isSafeInteger(data.fx) || data.fx < 0) return fallback;
    const labels = [...new Set(data.types.filter(k => Object.hasOwn(types, k)).map(k => types[k]))];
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
    storage.setAttribute("aria-label", "Global Saved Library");
    const header = el("div", "storage-header"), folder = el("div", "library-folder");
    const title = el("h3", "", "Global Saved Library"), count = el("span", "library-count");
    const path = el("input", "library-path");
    path.readOnly = true;
    path.setAttribute("aria-label", "Saved library folder");
    path.onclick = () => path.select();
    const actions = el("div", "storage-actions pack-actions"), notice = el("div", "library-notice");
    notice.setAttribute("role", "status");
    function action(label, glyph, cmd) {
      const control = button("", () => manage(cmd, []));
      control.append(icon(glyph), el("span", "", label));
      return control;
    }
    const choose = action("Choose folder", "folder-open", "savedChooseFolder");
    const reset = action("Reset to default", "rotate-ccw", "savedResetFolder");
    const exportAll = action("Export All Saved Buttons Pack", "download", "savedExportPack");
    const importPack = action("Import Pack", "upload", "savedImportPack");
    const importOne = action("Import button", "file-video", "savedImport");
    exportAll.title = "Export every saved button, including hidden and filtered cards";
    importPack.title = importOne.title = "Only open trusted presets. They may include expressions and footage paths.";
    const tools = el("div", "storage-actions");
    folder.append(title, count);
    header.append(folder, path);
    tools.append(choose, reset);
    actions.append(exportAll, importPack, importOne);
    const hint = el("p", "library-hint",
      "Choose a dedicated Dropbox or Yandex Disk folder on each PC. Switch folders without moving files. Use a pack to copy buttons.");
    storage.append(header, tools, actions, hint, notice);
    workspace.prepend(storage);

    const library = el("section", "saved-browser"), controls = el("div", "saved-controls");
    library.setAttribute("aria-label", "Saved buttons");
    const search = el("input", "saved-search");
    search.type = "search";
    search.placeholder = "Find name, tag or type";
    search.setAttribute("aria-label", "Find saved buttons");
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
    pills.setAttribute("aria-label", "Filter by tag");
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", "Saved button cards");
    grid.dataset.group = "Saved buttons";
    const empty = el("p", "library-empty", "No matching saved buttons.");
    const keys = el("p", "library-hint", "Arrows to browse · Enter to select · F2 to rename · F to star");
    library.append(controls, pills, grid, empty, keys);
    board.prepend(library);
    let onlyStars = false, tag = "", cursor = "", visible = [], pending = false, lastTags = "";
    let folderPath = "", info = DockIcons.libraryLocation;
    function showPath() {
      const active = info.path || "Folder.userData/Nasaat/AE Tools/saved-buttons/";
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
      const signature = JSON.stringify([name, target.title, target.tags, target.badges]);
      if (cell.signature === signature) return;
      cell.signature = signature;
      pick.title = [name, ...(target.badges || []), target.tags, "Enter to select · F2 to rename · F to star"].filter(Boolean).join(" · ");
      pick.setAttribute("aria-label", "Edit Saved buttons · " + name);
      pick.setAttribute("aria-description", [...(target.badges || []), target.tags].filter(Boolean).join(" · "));
      pick.querySelector(".tool-name").textContent = name;
      cell.star.setAttribute("aria-label", "Favorite saved button · " + name);
      cell.star.title = "Favorite · F";
      const metadata = target.badges || [target.kind === "effects" ? "Effects" : "Layers"];
      cell.badges.replaceChildren(...metadata.map(label => el("span", "saved-badge", label)));
      cell.tags = tags(target.tags).map(normalize);
      cell.tokens = normalize([name, target.title, target.tags, ...metadata].join(" "));
    }
    function add(cell) {
      const { button: pick, target } = cell, id = target.id;
      cell.card = el("div", "saved-card");
      cell.star = glyphButton("star", "", () => star(id));
      cell.star.className = "saved-star";
      cell.badges = el("span", "saved-badges");
      pick.append(cell.badges);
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
      const previous = visible.indexOf(cursor);
      const inGrid = grid.contains(document.activeElement);
      for (const { id } of DockIcons.saved) {
        const cell = cells.get(id);
        if (!cell) continue;
        const starred = stars.has(id);
        cell.star.setAttribute("aria-pressed", starred);
        cell.button.tabIndex = -1;
        cell.star.tabIndex = -1;
        cell.card.hidden = (onlyStars && !starred) || !!(tag && !cell.tags.includes(tag)) || !matchesQuery(cell.tokens, q);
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
  return { mount, badges, compact };
})();
