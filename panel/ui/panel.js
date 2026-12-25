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
  PRODUCT_VERSION = window.PRODUCT_VERSION || "3.0.0",
  PRODUCT_LABEL = "AE Tools " + PRODUCT_VERSION.replace(/\.0$/, "");
let favoritesOnly = false,
  busy = false,
  returnTo = null,
  statusMessage = "",
  host = "Browser preview",
  logs = [],
  lastCommand = null,
  recentToolIds = [],
  motionWatchTimer = 0,
  toolbarSignature = "",
  activeOverlay = null,
  overlaySeq = 0,
  pendingNavFocus = false,
  appearanceSaveTimer = 0,
  appearanceDirty = false,
  onSaveStatus = null;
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
const aeLabelColors = [
  null, null,
  "#b53838", "#e4d84c", "#a9cbc7", "#e5bcc9", "#a9a9ca", "#e7c19e", "#b3c7b3", "#677de0",
  "#4aa44c", "#8e2c9a", "#e8920d", "#7f452a", "#f46dd6", "#3fa2a5", "#a89677", "#1e401e",
];
function el(tag, cls, txt) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
}
const svgNamespace = "http://www.w3.org/2000/svg";
const sprite = document.createElementNS(svgNamespace, "svg");
sprite.setAttribute("aria-hidden", "true");
sprite.classList.add("glyph-library");
sprite.innerHTML = Object.values(window.GLYPHS).join("");
document.body.prepend(sprite);
function icon(name) {
  const n = document.createElementNS(svgNamespace, "svg"),
    use = document.createElementNS(svgNamespace, "use");
  n.setAttribute("aria-hidden", "true");
  n.classList.add("icon");
  n.setAttribute("viewBox", "0 0 24 24");
  use.setAttribute("href", "#ae-icon-" + name);
  n.append(use);
  return n;
}
function slotIcon(id, name) {
  const url = DockIcons.source(id),
    override = S.iconOverrides[id],
    ink = S.buttonColors[id]?.ink;
  const glyph = url
    ? DockIcons.picture(url)
    : icon(override?.startsWith("glyph:") ? override.slice(6) : name);
  if (ink) {
    glyph.style.color = ink;
    if (url) glyph.style.filter = tintFilter(ink, url.startsWith("data:"));
  }
  return glyph;
}
// Preserve glass shading. Imported silhouettes take the exact ink even if their source is black.
function tintFilter(hex, solid) {
  const id = (solid ? "ae-ink-" : "ae-tint-") + hex.slice(1);
  if (!tintFilters.has(id)) {
    const filter = document.createElementNS(svgNamespace, "filter"),
      matrix = document.createElementNS(svgNamespace, "feColorMatrix");
    filter.id = id;
    filter.setAttribute("color-interpolation-filters", "sRGB");
    const rows = [1, 3, 5].map((i) => {
      const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
      if (solid) return "0 0 0 0 " + channel;
      return [0.2126 * channel, 0.7152 * channel, 0.0722 * channel, 0, 0].join(" ");
    });
    matrix.setAttribute("values", rows.join(" ") + " 0 0 0 1 0");
    filter.append(matrix);
    sprite.append(filter);
    tintFilters.add(id);
  }
  return "url(#" + id + ")";
}
function slotColors(node, id) {
  const colors = S.buttonColors[id] || {};
  node.style.backgroundColor = colors.fill || "";
  node.style.color = colors.ink || "";
  if (colors.ink) node.style.setProperty("--point-ink", colors.ink);
  else node.style.removeProperty("--point-ink");
}
function glyphButton(name, label, fn, slot) {
  const b = el("button", "mini");
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  if (slot) {
    b.dataset.iconSlot = slot;
    slotColors(b, slot);
  }
  b.append(slot ? slotIcon(slot, name) : icon(name));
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
function cancelAppearanceSave() {
  if (appearanceSaveTimer) {
    clearTimeout(appearanceSaveTimer);
    appearanceSaveTimer = 0;
  }
  appearanceDirty = false;
}
function flushAppearanceSave() {
  if (appearanceSaveTimer) {
    clearTimeout(appearanceSaveTimer);
    appearanceSaveTimer = 0;
  }
  if (!appearanceDirty) return "";
  appearanceDirty = false;
  const err = persist();
  onSaveStatus?.(err ? "error" : "saved", err || uiLabel("Saved"));
  return err;
}
function scheduleAppearanceSave() {
  appearanceDirty = true;
  onSaveStatus?.("pending", uiLabel("Preview…"));
  if (appearanceSaveTimer) clearTimeout(appearanceSaveTimer);
  appearanceSaveTimer = setTimeout(flushAppearanceSave, 140);
}
SettingsWindow.onBeforeClose(flushAppearanceSave);
function toggle(list, id) {
  const i = list.indexOf(id);
  if (i < 0) list.push(id);
  else list.splice(i, 1);
}
function activePalette() {
  return A.theme === "Light" || (A.theme === "System" && lightScheme.matches) ? "Light" : "Dark";
}
function relativeLuminance(hex) {
  const rgb = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrastRatio(hexA, hexB) {
  const la = relativeLuminance(hexA),
    lb = relativeLuminance(hexB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
let lastContrastAccentKey = "",
  lastContrastAccentValue = "";
function contrastSafeAccent(accentHex, palette) {
  const targetBg = palette.raised || palette.surface || palette.bg;
  const cacheKey = accentHex + "|" + targetBg + "|" + palette.bg;
  if (cacheKey === lastContrastAccentKey) return lastContrastAccentValue;
  let result;
  if (contrastRatio(accentHex, targetBg) >= 4.5 && contrastRatio(accentHex, palette.bg) >= 4.5) {
    result = accentHex;
  } else {
    const darkSurface = relativeLuminance(targetBg) < 0.18;
    const [r, g, b] = hexToRgb(accentHex);
    let lo = 0,
      hi = 1;
    for (let step = 0; step < 14; step++) {
      const mid = (lo + hi) / 2;
      const cand = darkSurface
        ? rgbToHex(r + (255 - r) * mid, g + (255 - g) * mid, b + (255 - b) * mid)
        : rgbToHex(r * (1 - mid), g * (1 - mid), b * (1 - mid));
      if (contrastRatio(cand, targetBg) >= 4.5 && contrastRatio(cand, palette.bg) >= 4.5) hi = mid;
      else lo = mid;
    }
    result = darkSurface
      ? rgbToHex(r + (255 - r) * hi, g + (255 - g) * hi, b + (255 - b) * hi)
      : rgbToHex(r * (1 - hi), g * (1 - hi), b * (1 - hi));
  }
  lastContrastAccentKey = cacheKey;
  lastContrastAccentValue = result;
  return result;
}
function appearance() {
  if (!SettingsWindow.child) scheduleFitBoard();
  const root = document.documentElement.style;
  Object.keys(ToolState.bounds).forEach((k) =>
    root.setProperty("--" + k, A[k] + "px"),
  );
  document.body.classList.toggle("auto-fit", A.autoFit);
  document.body.classList.toggle("no-motion", !A.motion);
  const theme = activePalette();
  for (const [key, value] of Object.entries(A.palettes[theme])) document.body.style.setProperty("--" + key, value);
  document.body.style.setProperty("--accent-ui", contrastSafeAccent(A.accent, A.palettes[theme]));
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
  const live=$("appearance-live");
  if(live){
    live.style.setProperty("--demo-size",Math.min(A.tile,58)+"px");
    live.style.setProperty("--demo-icon",Math.min(A.icon,Math.max(9,A.tile-4),46)+"px");
    live.style.setProperty("--demo-gap",Math.min(A.gap,16)+"px");
    live.querySelector("output").textContent=A.tile+" / "+A.icon+" px";
    for(const slot of live.querySelectorAll("[data-sample]")){
      const item=byId.get(slot.dataset.sample);
      if(slot.dataset.variant!==A.iconStyle){
        slot.replaceChildren(slotIcon(item.id,item.icon));slot.dataset.variant=A.iconStyle;
      }
    }
  }
}
function remember(id, p, v) {
  (S.params[id] ||= {})[p.key] = v;
  persist();
}
function ordered() {
  const available = new Map(byId);
  for (const tool of DockIcons.saved) available.set(tool.id,tool);
  return [...new Set([...S.order,...available.keys()])].map(id=>available.get(id)).filter(Boolean);
}
function reconcileLibrary(saved) {
  let changed=false;
  for (const t of saved) {
    if (!t.legacy) continue;
    if (ToolState.remapSaved(t.legacy,t.id)) changed=true;
    // The marker survives AEP imports even when AE has assigned another item ID.
    const marker=t.legacy.slice(0,t.legacy.lastIndexOf(".")+1);
    const slots=new Set([...S.order,...S.favorites,...S.wide,...S.hidden,...Object.keys(S.buttonNames),
      ...Object.keys(S.buttonColors),...Object.keys(S.iconOverrides),...Object.values(S.presets).flatMap(p=>p.ids)]);
    for (const id of slots) if (id.startsWith(marker) && ToolState.remapSaved(id,t.id)) changed=true;
  }
  return changed;
}
function buttonTitle(target) {
  return S.buttonNames[target.id] || target.title;
}
function matchesQuery(haystack, query) {
  if (!query) return true;
  return query.split(/\s+/).filter(Boolean).every((token) => haystack.includes(token));
}
function openQuickTool(t) {
  if (!t) return;
  if (t.id === "anchor") return A.detachedSettings ? SettingsWindow.open("icons/anchor") : iconEditor("anchor");
  if (t.id === "expressionReplace") return expressionEditor();
  if (t.id === "textMotion") return motionEditor();
  if (t.id === "transitionShifter") return transitionShifter();
  if (t.params?.length) return options(t, { quick: true });
  return A.detachedSettings ? SettingsWindow.open("icons/" + t.id) : iconEditor(t.id);
}
function card(t) {
  const tile = el("article", "tile");
  tile.dataset.id = t.id;
  if (S.wide.includes(t.id)) tile.classList.add("wide");
  if (t.id === "anchor") {
    const grid = el("div", "anchor-block");
    const p = t.params[0];
    p.choices.forEach((label, i) => {
      const b = button("", (e) => {
        if (e.altKey) {
          e.preventDefault();
          openQuickTool(t);
          return;
        }
        execute(t, [i]);
      }, "");
      b.title = "Move anchor · " + label + " · Alt+Click for icon";
      b.setAttribute("aria-label", "Move anchor · " + label);
      b.disabled = busy;
      const slot = "anchor." + i;
      b.dataset.iconSlot = slot;
      slotColors(b, slot);
      if (S.iconOverrides[slot]) {
        b.classList.add("custom-point");
        b.append(slotIcon(slot, "scan"));
      }
      grid.append(b);
    });
    grid.dataset.iconSlot = "anchor";
    slotColors(grid, "anchor");
    const hasArtwork = DockIcons.source("anchor") || S.iconOverrides.anchor?.startsWith("glyph:");
    grid.classList.toggle("art-anchor", !!hasArtwork);
    if (hasArtwork) {
      const artwork = slotIcon("anchor", "scan");
      artwork.classList.add("pad-artwork");
      grid.prepend(artwork);
    }
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", t.title);
    tile.append(grid);
  } else if (t.id === "align") {
    tile.classList.add("align-pad");
    const [target, op] = t.params,
      icons = [t.icon, "align-left", "align-h", "align-right", "align-top", "align-v", "align-bottom"];
    function action(i) {
      const b = glyphButton(
        icons[i],
        op.choices[i],
        (e) => {
          if (e.altKey) {
            e.preventDefault();
            openQuickTool(t);
            return;
          }
          execute(t, [ToolState.param(t, target), i]);
        },
        i ? "align." + i : "align",
      );
      b.className = "align-action";
      b.disabled = busy;
      return b;
    }
    const grid = el("div", "align-actions");
    for (const i of [1, 2, 3, 4, 5, 6]) grid.append(action(i));
    const bar = el("div", "align-bar"),
      refs = el("div", "align-refs");
    refs.setAttribute("role", "radiogroup");
    refs.setAttribute("aria-label", "Align to");
    target.choices.forEach((title, i) => {
      const label = el("label", "align-ref"),
        radio = el("input");
      radio.type = "radio";
      radio.name = "align-reference";
      radio.value = i;
      radio.checked = ToolState.param(t, target) === i;
      label.classList.toggle("is-checked", radio.checked);
      radio.setAttribute("aria-label", title);
      radio.onchange = () => {
        if (radio.checked) {
          for (const node of refs.querySelectorAll(".align-ref")) {
            node.classList.toggle("is-checked", node === label);
          }
          remember(t.id, target, i);
        }
      };
      label.title = "Align to " + title;
      slotColors(label, "reference." + i);
      label.append(radio, el("span", "ref-word", i ? "Sel" : "Comp"));
      refs.append(label);
    });
    bar.append(action(0), refs);
    tile.append(grid, bar);
  } else {
    const run = glyphButton(
      t.icon,
      buttonTitle(t),
      (e) => {
        if (e.altKey) {
          e.preventDefault();
          openQuickTool(t);
          return;
        }
        execute(t);
      },
      t.id,
    );
    run.className = "run";
    if (t.saved) {
      run.title = buttonTitle(t) + " · " + formatCommandSummary(t) + " · Alt+click to manage";
      run.setAttribute("aria-description", formatCommandSummary(t));
      const badge = el("span", "dock-badge", SavedLibrary.compact(t));
      if (t.stack?.length) {
        badge.textContent=SavedLibrary.compact({...t,badges:[t.stack[0].type==="adj"?"Adj":t.badges[0]]});
        badge.style.backgroundColor=SavedLibrary.typeColors[t.stack[0].type];
        badge.style.color="#161616";
      }
      badge.setAttribute("aria-hidden", "true");
      run.append(badge);
    }
    run.classList.toggle("has-dock-art", !!run.querySelector(".dock-art"));
    if (t.id === "textReveal") run.title = t.title + " · Characters appear one by one until the In marker. · Alt+Click for options";
    else if (t.params?.length && t.id !== "textMotion" && t.id !== "transitionShifter")
      run.title = buttonTitle(t) + " · Alt+Click for options";
    run.disabled = busy;
    tile.append(run);
  }
  return tile;
}
function directionStrip() {
  const strip = el("div", "direction-strip");
  strip.setAttribute("role", "group");
  strip.setAttribute("aria-label", "Motion direction");
  const ids = ["textMoveIn", "textMoveOut", "textMoveBoth"];
  const selected = ids.map((id) => ToolState.param(byId.get(id), byId.get(id).params[1]));
  for (const [i, glyph] of ["arrow-up", "arrow-down", "arrow-right", "arrow-left"].entries()) {
    const label = ["Bottom to top", "Top to bottom", "Left to right", "Right to left"][i];
    const b = glyphButton(
      glyph,
      label + " · entry & inverted exit",
      () => {
        for (const id of ids) (S.params[id] ||= {})[byId.get(id).params[1].key] = id === "textMoveOut" ? i ^ 1 : i;
        persist();
        [...strip.children].forEach((node, k) => node.setAttribute("aria-pressed", k === i));
      },
      "direction." + i,
    );
    b.setAttribute("aria-pressed", selected[0] === i && selected[1] === (i ^ 1) && selected[2] === i);
    strip.append(b);
  }
  return strip;
}
function formatCommandSummary(t, override) {
  if (!t) return "";
  if (t.saved) return [...(t.badges || [t.kind === "effects" ? "Effects" : "Layers"]), t.tags, "CTI"].filter(Boolean).join(" · ");
  if (t.id === "anchor") {
    const idx = override?.[0] ?? ToolState.param(t, t.params[0]);
    return t.params[0].choices[idx] || "";
  }
  if (t.id === "align") {
    const ref = override?.[0] ?? ToolState.param(t, t.params[0]);
    const op = override?.[1] ?? ToolState.param(t, t.params[1]);
    return (ref ? "Sel" : "Comp") + " · " + (t.params[1].choices[op] || "");
  }
  if (!t.params?.length) return "";
  if (t.id === "sequence") return ToolState.param(t, t.params[0]) + " fr";
  if (t.id === "freezeLastFrame") return t.params[0].choices[ToolState.param(t, t.params[0])] || "";
  if (t.id === "reverseKeys") return ToolState.param(t, t.params[0]) ? "All keyed" : "Selected";
  if (t.id === "trimKeys") {
    return (ToolState.param(t, t.params[0]) ? "Sel" : "All") + " · " + ["Both", "In", "Out"][ToolState.param(t, t.params[1])];
  }
  if (t.id === "trimBelow" || t.id === "trimAbove") return ToolState.param(t, t.params[0]) ? "Overlap" : "Match";
  if (t.id === "parent") return ToolState.param(t, t.params[0]) ? "Per layer" : "Shared";
  if (t.id === "sourceComp") return t.params[0].choices[ToolState.param(t, t.params[0])] || "";
  if (t.id === "textReveal") {
    return ToolState.param(t, t.params[0]) + " fr" + (ToolState.param(t, t.params[1]) ? " + Exit" : "");
  }
  if (t.id === "textMoveIn" || t.id === "textMoveOut" || t.id === "textMoveBoth") {
    const unit = ToolState.param(t, t.params[0]) ? "Words" : "Lines";
    const motionOn = ToolState.param(t, t.params.find((p) => p.key === "motion")) !== 0;
    const distUnit = ToolState.param(t, t.params.find((p) => p.key === "travelUnit"));
    const dist = !motionOn
      ? "Opacity"
      : distUnit
        ? ToolState.param(t, t.params.find((p) => p.key === "travelPercent")) + "%"
        : ToolState.param(t, t.params.find((p) => p.key === "travel")) + " px";
    return unit + " · " + dist;
  }
  if (t.id === "removeMotion") {
    return (t.params[0].choices[ToolState.param(t, t.params[0])] || "") + " · " + ["In", "Out", "In+Out"][ToolState.param(t, t.params[1])];
  }
  if (t.id === "transitionShifter") return t.params[0].choices[ToolState.param(t, t.params[0])] || "";
  if (t.id === "saveLayers") return ToolState.param(t, t.params[0]) ? "Adapt" : "Original";
  return "";
}
function repeatLastCommand() {
  if (busy) return;
  if (!lastCommand) {
    setStatus("Run a tool first to repeat it.");
    return;
  }
  const live = byId.get(lastCommand.id) || DockIcons.saved.find((s) => s.id === lastCommand.id);
  if (!live) {
    lastCommand = null;
    setStatus("Last command is no longer available.", "error");
    return;
  }
  return execute(live, lastCommand.override ? [...lastCommand.override] : undefined);
}
function render() {
  document.body.dataset.iconStyle = A.iconStyle;
  if (SettingsWindow.child) return;
  const barSlots = [
    ["favorites", "star"],
    ["layout", "layout-grid"],
    ["settings", "settings-2"],
    ["report", "list-filter"],
  ];
  const nextToolbarSig =
    A.iconStyle +
    "|" +
    barSlots
      .map(([id]) => {
        const slot = "bar." + id,
          c = S.buttonColors[slot];
        return (S.iconOverrides[slot] || "") + ":" + (c?.ink || "") + ":" + (c?.fill || "");
      })
      .join("|");
  if (nextToolbarSig !== toolbarSignature) {
    toolbarSignature = nextToolbarSig;
    for (const [id, glyph] of barSlots) {
      const btn = dom[id],
        slot = "bar." + id;
      btn.dataset.iconSlot = slot;
      slotColors(btn, slot);
      if (id === "report" && !S.iconOverrides[slot]) btn.textContent = "Details";
      else btn.replaceChildren(slotIcon(slot, glyph));
      if (id === "report") btn.setAttribute("aria-label", "Details");
    }
  }
  const target = dom.groups;
  const rawQuery = dom.search.value.trim();
  const q = rawQuery.toLowerCase();
  const activePreset = ToolState.presetById(S.activePreset);
  dom.favorites.title = "Show favorites · Alt+Click for presets (" + activePreset.name + ")";
  if (q.startsWith(">")) {
    const cq = q.slice(1).trim();
    const list = el("div", "command-list");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Commands");
    const allTools = ordered();
    const recentSet = new Set(recentToolIds);
    const recentTools = recentToolIds
      .map((id) => allTools.find((t) => t.id === id))
      .filter(Boolean);
    const rankedTools = [...recentTools, ...allTools.filter((t) => !recentSet.has(t.id))];
    const repeatLive = lastCommand && (byId.get(lastCommand.id) || DockIcons.saved.find((s) => s.id === lastCommand.id));
    const commands = [
      ...(repeatLive
        ? [
            {
              title: "Repeat · " + lastCommand.title,
              meta: (lastCommand.summary ? lastCommand.summary + " · " : "") + "Alt+Shift+R",
              kind: "Last",
              glyph: lastCommand.icon,
              tool: repeatLive,
              search: "repeat last previous again " + lastCommand.title.toLowerCase() + " " + lastCommand.summary.toLowerCase(),
              run(e) {
                if (e?.altKey) {
                  openQuickTool(repeatLive);
                  return;
                }
                dom.search.value = "";
                render();
                repeatLastCommand();
              },
            },
          ]
        : []),
      ...ToolState.listPresets().map((preset) => ({
        title: "Preset · " + preset.name,
        kind: preset.id === S.activePreset ? "Active" : "Preset",
        glyph: "layout-grid",
        search: "preset " + preset.name.toLowerCase(),
        run() {
          S.activePreset = preset.id;
          persist();
          dom.search.value = "";
          render();
          setStatus("Preset · " + preset.name, "online");
        },
      })),
      {
        title: favoritesOnly ? "Show all tools (exit favorites)" : "Show favorites only",
        kind: "View",
        glyph: "star",
        search: "favorites star filter view",
        run() {
          favoritesOnly = !favoritesOnly;
          dom.search.value = "";
          render();
        },
      },
      {
        title: "Customize layout",
        kind: "Panel",
        glyph: "layout-grid",
        search: "customize layout order hide presets",
        run: () => layout(),
      },
      {
        title: "Settings",
        kind: "Panel",
        glyph: "settings-2",
        search: "settings appearance theme colors",
        run: () => (A.detachedSettings ? SettingsWindow.open("settings") : settings()),
      },
      {
        title: "Manage animations",
        kind: "Panel",
        glyph: "sliders-horizontal",
        search: "manage animations motion fader reveal",
        run: () => motionEditor(),
      },
      {
        title: "Tool guide & shortcuts",
        kind: "Panel · ?",
        glyph: "search",
        search: "tool guide help documentation shortcuts",
        run: () => (A.detachedSettings ? SettingsWindow.open("guide") : guide()),
      },
      {
        title: "Diagnostics",
        kind: "Panel",
        glyph: "list-filter",
        search: "diagnostics error report logs",
        run: () => diagnostics(false),
      },
      ...rankedTools.map((t) => {
        const meta = formatCommandSummary(t);
        return {
          title: buttonTitle(t),
          meta,
          kind: recentSet.has(t.id) ? "Recent · " + t.category : t.category,
          glyph: t.icon,
          tool: t,
          search: (buttonTitle(t) + " " + t.category + " " + t.help + " " + meta).toLowerCase(),
          run(e) {
            if (e?.altKey) {
              openQuickTool(t);
              return;
            }
            dom.search.value = "";
            render();
            execute(t);
          },
        };
      }),
    ];
    for (const cmd of commands) {
      if (cq && !matchesQuery(cmd.search + " " + cmd.title.toLowerCase(), cq)) continue;
      const item = button("", cmd.run, "command-item");
      if (cmd.tool) {
        item._tool = cmd.tool;
        item.title = cmd.title + (cmd.meta ? " (" + cmd.meta + ")" : "") + " · Enter runs · Alt+Enter options";
      }
      item.append(icon(cmd.glyph), el("span", "command-title", cmd.title));
      if (cmd.meta) item.append(el("span", "command-meta", cmd.meta));
      item.append(el("span", "command-kind", cmd.kind));
      list.append(item);
    }
    if (!list.childElementCount) list.append(el("p", "empty", "No matching commands."));
    target.classList.add("is-commands");
    target.style.gridTemplateColumns = "";
    target.style.gridTemplateRows = "";
    target.replaceChildren(list);
    dom.favorites.setAttribute("aria-pressed", favoritesOnly);
    return;
  }
  target.classList.remove("is-commands");
  const hiddenSet = new Set(S.hidden);
  const presetSet = activePreset.ids ? new Set(activePreset.ids) : null;
  const favSet = favoritesOnly ? new Set(S.favorites) : null;
  const byCategory = new Map();
  let total = 0;
  for (const t of ordered()) {
    if (hiddenSet.has(t.id)) continue;
    if (presetSet && !presetSet.has(t.id)) continue;
    if (favSet && !favSet.has(t.id)) continue;
    if (q && !matchesQuery((buttonTitle(t) + " " + t.category + " " + t.help).toLowerCase(), q)) continue;
    let group = byCategory.get(t.category);
    if (!group) {
      group = [];
      byCategory.set(t.category, group);
    }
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
      if (!hasTextMove && (t.id === "textMoveIn" || t.id === "textMoveOut" || t.id === "textMoveBoth")) hasTextMove = true;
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
            : presetSet
              ? "No visible tools in " + activePreset.name + "."
              : "Show tools in Customize layout.",
      ),
    );
  target.replaceChildren(frag);
  dom.favorites.setAttribute("aria-pressed", favoritesOnly);
  fitBoard();
}
function setCommandBusy(value) {
  busy = value;
  document.body.classList.toggle("busy", value);
  document
    .querySelectorAll("#groups .run,#groups .anchor-block button,#groups .align-action")
    .forEach((button) => (button.disabled = value));
}
async function execute(t, override) {
  if (busy) return;
  if (t.id === "expressionReplace") return expressionEditor();
  if (t.id === "textMotion") return motionEditor();
  if (t.id === "transitionShifter") return transitionShifter();
  const savedOverride = override ? [...override] : null;
  setCommandBusy(true);
  setStatus("Running " + buttonTitle(t) + "…");
  const textOpacityOnly = t.params?.some((p) => p.creationOnly && p.key === "motion" && ToolState.param(t, p) === 0);
  const wireParams = (t.params || []).filter((p) => !p.creationOnly);
  const params = override || wireParams.map((p) => (p.key === "travel" && textOpacityOnly ? 0 : ToolState.param(t, p)));
  let logged = params;
  try {
    const unit = t.params?.find((p) => p.key === "travelUnit");
    if (unit && ToolState.param(t, unit) === 1) {
      const slot = wireParams.findIndex((p) => p.key === "travel");
      if (slot >= 0) {
        params[slot] = textOpacityOnly ? 0 : ToolState.param(t, t.params.find((p) => p.key === "travelPercent"));
        params.push(1);
      }
    }
    const layerOptions = byId.get("saveLayers");
    const recall = t.saved && [...t.saved, ToolState.param(layerOptions, layerOptions.params[0])];
    if (t.saved) logged = recall;
    const saving = t.id === "saveLayers" || t.id === "saveEffects";
    const [msg] = t.saved
      ? await AEBridge.run("recallSaved", recall, "", { timeoutMs: 150000 })
      : await AEBridge.run(t.id, params, "", saving ? { timeoutMs: 150000 } : {});
    lastCommand = {
      id: t.id,
      title: buttonTitle(t),
      icon: t.icon,
      override: savedOverride,
      summary: formatCommandSummary(t, savedOverride),
    };
    recentToolIds = [t.id, ...recentToolIds.filter((x) => x !== t.id)].slice(0, 6);
    setStatus(msg, "online");
    addLog(t.id, logged, msg);
    return true;
  } catch (e) {
    setStatus(e.message, "error");
    addLog(t.id, logged, e.message);
    diagnostics(true);
    return false;
  } finally {
    setCommandBusy(false);
    if (t.id === "saveLayers" || t.id === "saveEffects") refreshDockContext();
  }
}
function addLog(id, args, msg) {
  // Report only a bounded excerpt; file names/line numbers are supplied separately by JSX.
  const excerpt = String(msg)
    .replace(/(?:[A-Za-z]:[\\/]|\\\\)[^\r\n"<>|]+/g, "[local path]")
    .replace(/(?:file:\/\/\/|https?:\/\/)[^\s"'<>]+/gi, "[location]")
    .slice(0, 700);
  logs.push([new Date().toISOString(), id, JSON.stringify(args), excerpt].join("  "));
  logs = logs.slice(-12);
}
function clearMotionWatch() {
  if (motionWatchTimer) {
    clearTimeout(motionWatchTimer);
    motionWatchTimer = 0;
  }
}
function closeOverlays(restoreFocus = false) {
  if (!activeOverlay) return;
  const closeFn = activeOverlay.close;
  activeOverlay = null;
  closeFn(restoreFocus);
}
function positionPopover(pop, anchor, minWidth = 0, maxLimit = 280, allowShift = false) {
  const rect = anchor.getBoundingClientRect();
  const margin = 8;
  const gap = 4;
  const maxW = Math.max(160, window.innerWidth - margin * 2);
  pop.style.minWidth = Math.min(maxW, Math.max(minWidth, rect.width)) + "px";
  pop.style.maxWidth = maxW + "px";
  pop.style.maxHeight = "";
  pop.style.left = "0px";
  pop.style.top = "0px";
  const box = pop.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - margin - gap;
  const above = rect.top - margin - gap;
  const viewportMaxH = Math.max(110, window.innerHeight - margin * 2);
  const desiredH = Math.min(box.height, maxLimit);
  let top, left;
  if (allowShift && below < desiredH && above < desiredH && viewportMaxH > Math.max(above, below)) {
    const maxH = Math.max(110, Math.min(maxLimit, viewportMaxH));
    pop.style.maxHeight = maxH + "px";
    const realBox = pop.getBoundingClientRect();
    const rightSpace = window.innerWidth - rect.right - margin - gap;
    const leftSpace = rect.left - margin - gap;
    if (leftSpace >= realBox.width || rightSpace >= realBox.width) {
      left = rightSpace >= realBox.width ? rect.right + gap : rect.left - realBox.width - gap;
    } else {
      left = Math.max(margin, Math.min(rect.left, window.innerWidth - realBox.width - margin));
    }
    const idealTop = rect.top + rect.height / 2 - realBox.height / 2;
    top = Math.max(margin, Math.min(window.innerHeight - margin - realBox.height, idealTop));
  } else {
    const openUp = below < desiredH && above > below;
    const maxH = Math.max(110, Math.min(maxLimit, openUp ? above : below));
    pop.style.maxHeight = maxH + "px";
    const realBox = pop.getBoundingClientRect();
    top = openUp
      ? Math.max(margin, rect.top - realBox.height - gap)
      : Math.max(margin, Math.min(window.innerHeight - margin - realBox.height, rect.bottom + gap));
    left = Math.max(margin, Math.min(rect.left, window.innerWidth - realBox.width - margin));
  }
  pop.style.top = Math.round(top) + "px";
  pop.style.left = Math.round(left) + "px";
}
function openPresetMenu(anchor) {
  if (activeOverlay?.owner === anchor) {
    closeOverlays(true);
    return;
  }
  closeOverlays(false);
  const presets = ToolState.listPresets();
  const currentIdx = Math.max(0, presets.findIndex((p) => p.id === S.activePreset));
  const list = el("ul", "select-popover");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Workflow presets");
  list.tabIndex = -1;
  let activeIdx = currentIdx;
  const optionNodes = [];
  function setActive(idx) {
    activeIdx = Math.max(0, Math.min(presets.length - 1, idx));
    optionNodes.forEach((li, k) => li.classList.toggle("is-active", k === activeIdx));
    optionNodes[activeIdx]?.scrollIntoView({ block: "nearest" });
    list.setAttribute("aria-activedescendant", optionNodes[activeIdx]?.id || "");
  }
  function pick(idx) {
    const preset = presets[idx];
    closeOverlays(true);
    if (!preset) return;
    S.activePreset = preset.id;
    persist();
    render();
    setStatus("Preset · " + preset.name, "online");
  }
  presets.forEach((preset, idx) => {
    const li = el("li", "select-option");
    li.id = "ae-preset-opt-" + idx;
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", String(preset.id === S.activePreset));
    li.append(el("span", "select-opt-label", preset.name));
    if (preset.id === S.activePreset) li.append(icon("check"));
    li.onmouseenter = () => setActive(idx);
    li.onclick = (e) => {
      e.stopPropagation();
      pick(idx);
    };
    optionNodes.push(li);
    list.append(li);
  });
  document.body.append(list);
  positionPopover(list, anchor, 168);
  setActive(activeIdx);
  list.focus({ preventScroll: true });
  function onDocDown(e) {
    if (!list.contains(e.target) && !anchor.contains(e.target)) closeOverlays(false);
  }
  function onWinChange() {
    closeOverlays(false);
  }
  list.onkeydown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((activeIdx + 1) % presets.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((activeIdx - 1 + presets.length) % presets.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(presets.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(activeIdx);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeOverlays(true);
    } else if (e.key === "Tab") {
      e.preventDefault();
      closeOverlays(true);
    }
  };
  document.addEventListener("pointerdown", onDocDown, true);
  dom.workspace.addEventListener("scroll", onWinChange, { passive: true });
  window.addEventListener("resize", onWinChange);
  activeOverlay = {
    owner: anchor,
    close(restoreFocus) {
      document.removeEventListener("pointerdown", onDocDown, true);
      dom.workspace.removeEventListener("scroll", onWinChange);
      window.removeEventListener("resize", onWinChange);
      list.remove();
      if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
    },
  };
}
function openSheet(title, preserveFocus = false, view = "") {
  dismissExpressionReview();
  closeOverlays(false);
  flushAppearanceSave();
  onSaveStatus = null;
  clearMotionWatch();
  const wasHidden = dom.sheet.hidden;
  pendingNavFocus = !wasHidden && !!document.activeElement?.closest("#prefNav");
  if (wasHidden) returnTo = document.activeElement;
  $("prefNav")?.remove();
  dom.sheet.dataset.view = view || title;
  dom.sheetTitle.textContent = title;
  dom.sheetBody.classList.remove("has-guide-search", "has-manager-actions");
  dom.sheetBody.replaceChildren();
  if (!preserveFocus) dom.sheetBody.scrollTop = 0;
  refreshIconTargets = null;
  libraryKeys = null;
  dom.sheet.hidden = false;
  if ((wasHidden || (!preserveFocus && !pendingNavFocus)) && document.activeElement !== dom.close) {
    dom.close.focus({ preventScroll: true });
  }
  for (const n of landmarks) {
    n.inert = true;
    n.setAttribute("aria-hidden", "true");
  }
  return dom.sheetBody;
}
function ensureSheetFocus(target) {
  if (pendingNavFocus) return;
  if (target && target.isConnected && !target.disabled && target.getClientRects().length > 0) target.focus({ preventScroll: true });
  else if (!dom.sheet.contains(document.activeElement)) dom.close.focus({ preventScroll: true });
}
function closeSheet() {
  dismissExpressionReview();
  closeOverlays(false);
  flushAppearanceSave();
  onSaveStatus = null;
  clearMotionWatch();
  if (SettingsWindow.child) {
    SettingsWindow.close();
    return;
  }
  if (dom.sheet.hidden) return;
  dom.sheet.hidden = true;
  for (const n of landmarks) {
    n.inert = false;
    n.removeAttribute("aria-hidden");
  }
  if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
  else dom.search.focus();
}
function choices(parent, label, items, value, onChange, opts = {}) {
  const wrap = el("div", "control");
  if (label) wrap.append(el("div", "sub", label));
  const group = el("div", "choice");
  group.setAttribute("role", "radiogroup");
  if (label) group.setAttribute("aria-label", label);
  const radios = [];
  let current = value;
  function select(i, focusRadio = false) {
    current = i;
    radios.forEach((n, j) => {
      const checked = i === j;
      n.setAttribute("aria-checked", String(checked));
      n.tabIndex = checked || (i < 0 && j === 0) ? 0 : -1;
    });
    if (focusRadio) radios[i]?.focus({ preventScroll: true });
    onChange(i);
  }
  items.forEach((name, i) => {
    const b = button(name, () => select(i, false), "");
    b.setAttribute("role", "radio");
    const checked = i === current;
    b.setAttribute("aria-checked", String(checked));
    b.tabIndex = checked || (current < 0 && i === 0) ? 0 : -1;
    b.onkeydown = (e) => {
      let next = -1;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % items.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = items.length - 1;
      if (next >= 0) {
        e.preventDefault();
        select(next, true);
      }
    };
    radios.push(b);
    group.append(b);
  });
  wrap.append(group);
  parent.append(wrap);
  return {
    wrap,
    group,
    setValue(next) {
      current = next;
      radios.forEach((n, j) => {
        const checked = next === j;
        n.setAttribute("aria-checked", String(checked));
        n.tabIndex = checked || (next < 0 && j === 0) ? 0 : -1;
      });
    },
  };
}
function switchControl(parent, label, checked, onChange, hintText) {
  const row = el("div", "row switch-row");
  let state = !!checked;
  const textWrap = el("div", "switch-text");
  const titleEl = el("span", "switch-label", label);
  textWrap.append(titleEl);
  if (hintText) textWrap.append(el("span", "hint switch-hint", hintText));
  const sw = el("button", "switch");
  sw.type = "button";
  sw.setAttribute("role", "switch");
  sw.setAttribute("aria-label", label);
  sw.setAttribute("aria-checked", String(state));
  sw.append(el("span", "switch-thumb"));
  function setChecked(next) {
    state = !!next;
    sw.setAttribute("aria-checked", String(state));
  }
  function flip() {
    setChecked(!state);
    onChange(state);
  }
  sw.onclick = (e) => {
    e.stopPropagation();
    flip();
  };
  row.onclick = () => {
    sw.focus({ preventScroll: true });
    flip();
  };
  row.append(textWrap, sw);
  parent.append(row);
  return { row, switch: sw, setChecked };
}
function dropdown(parent, label, items, value, onChange, opts = {}) {
  const wrap = el("div", opts.inline ? "shift-field" : "control");
  const lbl = el("span", "sub", label);
  const trigger = el("button", "field select-trigger");
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-label", label);
  const valueWrap = el("span", "select-value");
  const chevron = icon("chevron-down");
  trigger.append(valueWrap, chevron);
  let current = value;
  function paintTrigger() {
    valueWrap.replaceChildren();
    const swatch = opts.swatches?.[current];
    if (swatch) {
      const dot = el("span", "select-swatch");
      dot.style.backgroundColor = swatch;
      valueWrap.append(dot);
    }
    valueWrap.append(el("span", "select-text", items[current] || ""));
  }
  paintTrigger();
  function openList(focusIndex) {
    if (activeOverlay?.owner === trigger) {
      closeOverlays(true);
      return;
    }
    closeOverlays(false);
    const list = el("ul", "select-popover");
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", label);
    list.tabIndex = -1;
    let activeIdx = focusIndex ?? Math.max(0, current);
    const optionsNodes = [];
    let typeBuffer = "",
      typeTimer = 0;
    function setActive(idx) {
      activeIdx = Math.max(0, Math.min(items.length - 1, idx));
      optionsNodes.forEach((li, k) => li.classList.toggle("is-active", k === activeIdx));
      optionsNodes[activeIdx]?.scrollIntoView({ block: "nearest" });
      list.setAttribute("aria-activedescendant", optionsNodes[activeIdx]?.id || "");
    }
    function pick(idx) {
      current = idx;
      paintTrigger();
      closeOverlays(true);
      onChange(idx);
    }
    items.forEach((name, idx) => {
      const li = el("li", "select-option");
      li.id = "ae-opt-" + (++overlaySeq) + "-" + idx;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(idx === current));
      const swatch = opts.swatches?.[idx];
      if (swatch) {
        const dot = el("span", "select-swatch");
        dot.style.backgroundColor = swatch;
        li.append(dot);
      }
      li.append(el("span", "select-opt-label", name));
      if (idx === current) li.append(icon("check"));
      li.onmouseenter = () => setActive(idx);
      li.onclick = (e) => {
        e.stopPropagation();
        pick(idx);
      };
      optionsNodes.push(li);
      list.append(li);
    });
    document.body.append(list);
    trigger.setAttribute("aria-expanded", "true");
    positionPopover(list, trigger, 160);
    setActive(activeIdx);
    list.focus({ preventScroll: true });
    function onDocDown(e) {
      if (!list.contains(e.target) && !trigger.contains(e.target)) closeOverlays(false);
    }
    function onWinChange() {
      closeOverlays(false);
    }
    list.onkeydown = (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((activeIdx + 1) % items.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((activeIdx - 1 + items.length) % items.length);
      } else if (e.key === "Home") {
        e.preventDefault();
        setActive(0);
      } else if (e.key === "End") {
        e.preventDefault();
        setActive(items.length - 1);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        pick(activeIdx);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeOverlays(true);
      } else if (e.key === "Tab") {
        e.preventDefault();
        closeOverlays(true);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        clearTimeout(typeTimer);
        typeBuffer += e.key.toLowerCase();
        typeTimer = setTimeout(() => (typeBuffer = ""), 550);
        const hit = items.findIndex((txt) => txt.toLowerCase().startsWith(typeBuffer));
        if (hit >= 0) setActive(hit);
      }
    };
    document.addEventListener("pointerdown", onDocDown, true);
    dom.sheetBody.addEventListener("scroll", onWinChange, { passive: true });
    window.addEventListener("resize", onWinChange);
    activeOverlay = {
      owner: trigger,
      close(restoreFocus) {
        clearTimeout(typeTimer);
        document.removeEventListener("pointerdown", onDocDown, true);
        dom.sheetBody.removeEventListener("scroll", onWinChange);
        window.removeEventListener("resize", onWinChange);
        list.remove();
        trigger.setAttribute("aria-expanded", "false");
        if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
      },
    };
  }
  trigger.onclick = () => openList(current);
  trigger.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openList(current);
    }
  };
  wrap.append(lbl, trigger);
  parent.append(wrap);
  return { wrap, trigger };
}
// Color conversion helpers (Chromium 99 safe; no oklch).
function normalizeHexColor(raw) {
  const bare = String(raw || "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(bare)) return "#" + bare.toLowerCase();
  if (/^[0-9a-f]{3}$/i.test(bare)) return "#" + Array.from(bare, (c) => c + c).join("").toLowerCase();
  return null;
}
function hexToRgb(hex) {
  const n = normalizeHexColor(hex) || "#000000";
  return [parseInt(n.slice(1, 3), 16), parseInt(n.slice(3, 5), 16), parseInt(n.slice(5, 7), 16)];
}
function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b]
      .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0"))
      .join("")
  );
}
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2,
    d = max - min;
  let h = 0,
    s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h) % 360, Math.round(s * 100), Math.round(l * 100)];
}
function hslToRgb(h, s, l) {
  h = ((Number(h) % 360) + 360) % 360;
  s = Math.max(0, Math.min(100, Number(s))) / 100;
  l = Math.max(0, Math.min(100, Number(l))) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = l - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
function parseColorInput(raw, allowShorthand = true) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (allowShorthand) {
    const hex = normalizeHexColor(s);
    if (hex) return hex;
  } else if (/^#[0-9a-f]{6}$/i.test(s)) {
    return s.toLowerCase();
  }
  const rgbMatch = s.match(/^rgb\(\s*(-?\d+(?:\.\d+)?%?)\s*[,\s]\s*(-?\d+(?:\.\d+)?%?)\s*[,\s]\s*(-?\d+(?:\.\d+)?%?)\s*\)$/i) ||
    (allowShorthand && s.match(/^(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)$/));
  if (rgbMatch) {
    const parts = rgbMatch.slice(1, 4).map((tok) => {
      if (tok.endsWith("%")) {
        const pct = parseFloat(tok);
        return pct >= 0 && pct <= 100 ? (pct / 100) * 255 : NaN;
      }
      const n = Number(tok);
      return n >= 0 && n <= 255 ? n : NaN;
    });
    if (parts.every((n) => Number.isFinite(n))) return rgbToHex(...parts);
  }
  const hslMatch = s.match(/^hsl\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*[,\s]\s*(-?\d+(?:\.\d+)?)%?\s*[,\s]\s*(-?\d+(?:\.\d+)?)%?\s*\)$/i);
  if (hslMatch) {
    const [h, sat, light] = hslMatch.slice(1, 4).map(Number);
    if (Number.isFinite(h) && sat >= 0 && sat <= 100 && light >= 0 && light <= 100) {
      return rgbToHex(...hslToRgb(h, sat, light));
    }
  }
  return null;
}
function formatColor(hex, fmt) {
  const norm = normalizeHexColor(hex) || "#000000";
  if (fmt === "RGB") return "rgb(" + hexToRgb(norm).join(", ") + ")";
  if (fmt === "HSL") {
    const [h, s, l] = rgbToHsl(...hexToRgb(norm));
    return "hsl(" + h + ", " + s + "%, " + l + "%)";
  }
  return norm;
}
function isMonochromeHex(hex) {
  const [r, g, b] = hexToRgb(hex);
  return r === g && g === b;
}
function rgbToHsv(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return [Math.round(h), max ? Math.round((d / max) * 100) : 0, Math.round(max * 100)];
}
function hsvToRgb(h, s, v) {
  s /= 100;
  v /= 100;
  const c = v * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = v - c;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
const pickerPresets = ["#141414", "#191919", "#212121", "#363636", "#616161", "#959595", "#d6d6d6", "#f1f1f1", "#00ff4c", "#64cfff", "#ffba69", "#ef8188"];
function colorControl(parent, opts) {
  const { label, getValue, defaultValue, fallbackPreview, nullable = false, resetLabel = "Reset", onChange, swatches, neutralCheck = false } = opts;
  const row = el("div", opts.rowClass || "row color-row");
  const titleEl = el("span", "color-label", label);
  const hex = el("input", "field hex");
  hex.type = "text";
  hex.maxLength = 32;
  hex.spellcheck = false;
  hex.setAttribute("aria-label", label + " hex");
  hex.title = "Enter HEX (#rrggbb), RGB (rgb(r, g, b)), or HSL (hsl(h, s%, l%))";
  const swatchBtn = el("button", "color-swatch");
  swatchBtn.type = "button";
  swatchBtn.setAttribute("aria-label", label + " color");
  swatchBtn.setAttribute("aria-haspopup", "dialog");
  swatchBtn.setAttribute("aria-expanded", "false");
  const swatchFill = el("span", "color-swatch-fill");
  swatchBtn.append(swatchFill);
  const resetBtn = button(resetLabel === "icon" ? "" : resetLabel, () => {
    const next = nullable ? null : defaultValue;
    onChange(next, true);
    sync();
  }, resetLabel === "icon" ? "mini" : "capsule");
  if (resetLabel === "icon") {
    resetBtn.append(icon("rotate-ccw"));
    resetBtn.setAttribute("aria-label", "Reset " + label);
    resetBtn.title = "Reset " + label + " to " + defaultValue;
  } else {
    resetBtn.title = "Use the theme " + label.toLowerCase();
  }
  const paletteRow = swatches ? el("div", "slot-palette") : null;
  const swatchDots = [];
  if (paletteRow) {
    for (const val of swatches) {
      const dot = button("", () => {
        onChange(val, true);
        sync();
      }, "color-dot");
      dot.style.setProperty("--swatch", val);
      dot.title = label + " " + val;
      dot.setAttribute("aria-label", dot.title);
      swatchDots.push([dot, val]);
      paletteRow.append(dot);
    }
  }
  function effectiveHex() {
    return getValue() || fallbackPreview?.() || defaultValue || "#808080";
  }
  function sync() {
    const val = getValue();
    const preview = effectiveHex();
    swatchFill.style.backgroundColor = preview;
    swatchBtn.classList.toggle("is-auto", !val && nullable);
    swatchBtn.title = (val ? val : "Auto (" + preview + ")") + " · Open picker";
    hex.value = val || "";
    hex.placeholder = nullable ? "Auto" : "";
    hex.removeAttribute("aria-invalid");
    resetBtn.disabled = nullable ? !val : val === defaultValue;
    for (const [dot, c] of swatchDots) dot.setAttribute("aria-pressed", String(val === c));
  }
  hex.oninput = () => {
    const raw = hex.value.trim();
    if (nullable && raw === "") {
      hex.removeAttribute("aria-invalid");
      onChange(null, true);
      sync();
      return;
    }
    const norm = parseColorInput(raw, false);
    if (norm) {
      hex.removeAttribute("aria-invalid");
      onChange(norm, true);
      swatchFill.style.backgroundColor = norm;
      resetBtn.disabled = nullable ? false : norm === defaultValue;
      for (const [dot, c] of swatchDots) dot.setAttribute("aria-pressed", String(norm === c));
    } else {
      resetBtn.disabled = false;
    }
  };
  hex.onchange = () => {
    const raw = hex.value.trim();
    if (nullable && raw === "") {
      onChange(null, true);
      sync();
      return;
    }
    const norm = parseColorInput(raw, true);
    if (!norm) {
      hex.setAttribute("aria-invalid", "true");
      resetBtn.disabled = false;
      opts.onInvalid?.();
      return;
    }
    onChange(norm, true);
    sync();
  };
  hex.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      hex.onchange();
    } else if (e.key === "Escape") {
      if (hex.hasAttribute("aria-invalid") || hex.value !== (getValue() || "")) {
        e.preventDefault();
        e.stopPropagation();
        sync();
      }
    }
  };
  hex.onblur = () => {
    const raw = hex.value.trim();
    if (nullable && raw === "") {
      sync();
      return;
    }
    const norm = parseColorInput(raw, true);
    if (norm) {
      onChange(norm, true);
      sync();
    } else if (!hex.hasAttribute("aria-invalid")) {
      sync();
    }
  };
  function openPicker() {
    if (activeOverlay?.owner === swatchBtn) {
      closeOverlays(true);
      return;
    }
    closeOverlays(false);
    const pop = el("div", "color-popover");
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", label + " color picker");
    const formats = ["HEX", "RGB", "HSL"];
    let activeFormat = 0;
    let exactHex = effectiveHex();
    let [h, s, v] = rgbToHsv(...hexToRgb(exactHex));
    const head = el("div", "cp-head");
    const fmtGroup = choices(head, "", formats, 0, (idx) => {
      activeFormat = idx;
      paintPicker();
    });
    fmtGroup.wrap.className = "";
    fmtGroup.group.classList.add("cp-formats");
    fmtGroup.group.setAttribute("aria-label", "Color format");
    const monoTag = neutralCheck ? el("span", "cp-mono") : null;
    if (monoTag) head.append(monoTag);
    const sv = el("div", "cp-sv");
    sv.tabIndex = 0;
    sv.setAttribute("role", "slider");
    sv.setAttribute("aria-label", "Saturation and brightness");
    sv.setAttribute("aria-valuemin", "0");
    sv.setAttribute("aria-valuemax", "100");
    const thumb = el("span", "cp-thumb");
    sv.append(thumb);
    const hue = el("input", "cp-hue");
    hue.type = "range";
    hue.min = 0;
    hue.max = 360;
    hue.value = h;
    hue.setAttribute("aria-label", "Hue");
    const chips = el("div", "cp-chips");
    for (const chipHex of pickerPresets) {
      const c = button("", () => {
        [h, s, v] = rgbToHsv(...hexToRgb(chipHex));
        hue.value = h;
        applyPicker(chipHex, true);
      }, "color-dot");
      c.style.setProperty("--swatch", chipHex);
      c.title = chipHex;
      c.setAttribute("aria-label", "Pick " + chipHex);
      chips.append(c);
    }
    const formatInput = el("input", "field cp-format-input");
    formatInput.type = "text";
    formatInput.spellcheck = false;
    formatInput.setAttribute("aria-label", label + " formatted color");
    const readout = el("div", "cp-foot");
    const code = el("span", "cp-code");
    const footBtns = el("div", "actions");
    const clearBtn = button(nullable ? "Auto" : "Reset", () => {
      const targetHex = nullable ? null : defaultValue;
      onChange(targetHex, true);
      sync();
      exactHex = effectiveHex();
      [h, s, v] = rgbToHsv(...hexToRgb(exactHex));
      hue.value = h;
      paintPicker();
    });
    const doneBtn = button("Done", () => closeOverlays(true), "primary");
    footBtns.append(clearBtn, doneBtn);
    readout.append(code, footBtns);
    pop.append(head, sv, hue, chips, formatInput, readout);
    document.body.append(pop);
    swatchBtn.setAttribute("aria-expanded", "true");
    function paintPicker(keepInput = false) {
      const currentHex = exactHex || rgbToHex(...hsvToRgb(h, s, v));
      const rgb = hexToRgb(currentHex);
      sv.style.backgroundColor = "hsl(" + h + ", 100%, 50%)";
      thumb.style.left = s + "%";
      thumb.style.top = (100 - v) + "%";
      thumb.style.backgroundColor = currentHex;
      sv.setAttribute("aria-valuenow", String(s));
      sv.setAttribute("aria-valuetext", "Saturation " + s + "%, brightness " + v + "%");
      if (!keepInput) {
        formatInput.value = formatColor(currentHex, formats[activeFormat]);
        formatInput.removeAttribute("aria-invalid");
      }
      if (monoTag) {
        const mono = isMonochromeHex(currentHex);
        monoTag.textContent = mono ? "R=G=B" : "Tinted";
        monoTag.dataset.neutral = String(mono);
      }
      code.textContent = rgb.join(", ");
      clearBtn.disabled = nullable ? !getValue() : getValue() === defaultValue;
    }
    function applyPicker(forcedHex, commitNow, keepInput = false) {
      const nextHex = forcedHex || rgbToHex(...hsvToRgb(h, s, v));
      exactHex = nextHex;
      onChange(nextHex, commitNow);
      sync();
      paintPicker(keepInput);
    }
    formatInput.oninput = () => {
      const raw = formatInput.value.trim();
      const parsed = parseColorInput(raw, false);
      if (parsed) {
        formatInput.removeAttribute("aria-invalid");
        [h, s, v] = rgbToHsv(...hexToRgb(parsed));
        hue.value = h;
        applyPicker(parsed, true, true);
      }
    };
    formatInput.onchange = () => {
      const parsed = parseColorInput(formatInput.value, true);
      if (!parsed) {
        formatInput.setAttribute("aria-invalid", "true");
        return;
      }
      [h, s, v] = rgbToHsv(...hexToRgb(parsed));
      hue.value = h;
      applyPicker(parsed, true);
    };
    formatInput.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        formatInput.onchange();
      } else if (e.key === "Escape") {
        const committed = formatColor(exactHex || rgbToHex(...hsvToRgb(h, s, v)), formats[activeFormat]);
        if (formatInput.hasAttribute("aria-invalid") || formatInput.value !== committed) {
          e.preventDefault();
          e.stopPropagation();
          paintPicker(false);
        }
      }
    };
    formatInput.onblur = () => {
      const parsed = parseColorInput(formatInput.value, true);
      if (parsed) {
        [h, s, v] = rgbToHsv(...hexToRgb(parsed));
        hue.value = h;
        applyPicker(parsed, true);
      } else {
        paintPicker(false);
      }
    };
    function moveSV(e) {
      const box = sv.getBoundingClientRect();
      s = Math.max(0, Math.min(100, Math.round(((e.clientX - box.left) / box.width) * 100)));
      v = Math.max(0, Math.min(100, Math.round((1 - (e.clientY - box.top) / box.height) * 100)));
      applyPicker(null, false);
    }
    let cancelDrag = null;
    sv.onpointerdown = (e) => {
      e.preventDefault();
      sv.focus({ preventScroll: true });
      sv.setPointerCapture?.(e.pointerId);
      cancelDrag?.();
      moveSV(e);
      const onMove = (ev) => moveSV(ev);
      const cleanup = (commitDrag) => {
        sv.removeEventListener("pointermove", onMove);
        sv.removeEventListener("pointerup", onUp);
        sv.removeEventListener("pointercancel", onCancel);
        cancelDrag = null;
        if (commitDrag) applyPicker(null, true);
      };
      const onUp = () => cleanup(true);
      const onCancel = () => cleanup(false);
      cancelDrag = () => cleanup(false);
      sv.addEventListener("pointermove", onMove);
      sv.addEventListener("pointerup", onUp);
      sv.addEventListener("pointercancel", onCancel);
    };
    sv.onkeydown = (e) => {
      const step = e.shiftKey ? 10 : 2;
      if (e.key === "ArrowLeft") s = Math.max(0, s - step);
      else if (e.key === "ArrowRight") s = Math.min(100, s + step);
      else if (e.key === "ArrowUp") v = Math.min(100, v + step);
      else if (e.key === "ArrowDown") v = Math.max(0, v - step);
      else if (e.key === "Home") s = 0;
      else if (e.key === "End") s = 100;
      else if (e.key === "PageUp") v = Math.min(100, v + 10);
      else if (e.key === "PageDown") v = Math.max(0, v - 10);
      else return;
      e.preventDefault();
      applyPicker(null, true);
    };
    hue.oninput = () => {
      h = Number(hue.value);
      applyPicker(null, false);
    };
    hue.onchange = () => applyPicker(null, true);
    pop.onkeydown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeOverlays(true);
      }
    };
    function onDocDown(e) {
      if (!pop.contains(e.target) && !swatchBtn.contains(e.target)) closeOverlays(false);
    }
    function onWinChange() {
      closeOverlays(false);
    }
    document.addEventListener("pointerdown", onDocDown, true);
    dom.sheetBody.addEventListener("scroll", onWinChange, { passive: true });
    window.addEventListener("resize", onWinChange);
    paintPicker();
    positionPopover(pop, swatchBtn, 212, 480, true);
    sv.focus({ preventScroll: true });
    activeOverlay = {
      owner: swatchBtn,
      element: pop,
      trapFocus: true,
      close(restoreFocus) {
        cancelDrag?.();
        document.removeEventListener("pointerdown", onDocDown, true);
        dom.sheetBody.removeEventListener("scroll", onWinChange);
        window.removeEventListener("resize", onWinChange);
        pop.remove();
        swatchBtn.setAttribute("aria-expanded", "false");
        if (restoreFocus && swatchBtn.isConnected) swatchBtn.focus({ preventScroll: true });
      },
    };
  }
  swatchBtn.onclick = openPicker;
  const pair = el("div", "pair color-pair");
  pair.append(hex, swatchBtn, resetBtn);
  row.append(titleEl, pair);
  if (paletteRow) row.append(paletteRow);
  parent.append(row);
  sync();
  return { row, sync };
}
function inferUnit(label) {
  if (/\(px\)/i.test(label)) return "px";
  if (/\(s\)/i.test(label)) return "s";
  if (/\(%\b|\(% of/i.test(label)) return "%";
  if (/\(frames\)|step/i.test(label)) return "fr";
  return "";
}
// Applied rigs store pixel values, including distances derived from large compositions.
function managerField(p) {
  return p.key === "travel" ? { ...p, railMax: 1200, max: 32000 } : p;
}
function slider(parent, label, min, max, value, change, scale = 1, baseline = value, centered = false, opts = {}) {
  const hardMin = opts.hardMin ?? min;
  const hardMax = opts.hardMax ?? max;
  const unit = opts.unit ?? inferUnit(label);
  const wrap = el("div", "control"),
    head = el("div", "slider-head"),
    titleGroup = el("div", "slider-title"),
    row = el("div", "pair"),
    r = el("input"),
    numWrap = el("div", "num-wrap"),
    n = el("input", "field");
  r.type = "range";
  n.type = "number";
  n.inputMode = scale === 1 && hardMin >= 0 ? "numeric" : "decimal";
  n.min = hardMin / scale;
  if (hardMax < Number.MAX_SAFE_INTEGER) n.max = hardMax / scale;
  n.step = 1 / scale;
  n.addEventListener(
    "wheel",
    (e) => {
      if (document.activeElement === n) e.preventDefault();
    },
    { passive: false },
  );
  r.setAttribute("aria-label", label);
  n.setAttribute("aria-label", label + " exact value");
  const extBadge = el("span", "extended-badge", "Extended");
  extBadge.hidden = true;
  function performReset() {
    endDrag();
    resetGuardUntil = performance.now() + 250;
    const wasDirty = opts.isDirty?.() || false;
    opts.onCancel?.();
    if (current === baseline && !wasDirty) draw();
    else commit(baseline, true, wasDirty);
  }
  const resetBtn = button("", performReset, "mini slider-reset");
  resetBtn.append(icon("rotate-ccw"));
  const defaultDisplay = baseline / scale + (unit ? " " + unit : "");
  resetBtn.setAttribute("aria-label", "Reset " + label);
  resetBtn.title = "Reset to " + defaultDisplay;
  let current = value,
    resetGuardUntil = 0,
    dragBounds = null,
    clearDragListener = null;
  function endDrag() {
    dragBounds = null;
    if (clearDragListener) {
      clearDragListener();
      clearDragListener = null;
    }
  }
  function railMetrics() {
    if (dragBounds) return dragBounds;
    const effMin = Math.min(min, current),
      effMax = Math.max(max, current);
    const split = centered && effMin < baseline && baseline < effMax;
    const half = Math.max(baseline - effMin, effMax - baseline);
    return { effMin, effMax, split, half };
  }
  function draw(keepInput = false) {
    const { effMin, effMax, split, half } = railMetrics();
    r.min = split ? -half : effMin;
    r.max = split ? half : effMax;
    r.step = 1;
    if (!keepInput) n.value = current / scale;
    n.removeAttribute("aria-invalid");
    numWrap.classList.remove("is-invalid");
    r.value = split
      ? Math.round(((current - baseline) * half) / (current < baseline ? baseline - effMin : effMax - baseline))
      : current;
    r.setAttribute("aria-valuetext", String(current / scale) + (unit ? " " + unit : ""));
    extBadge.hidden = current >= min && current <= max;
    resetBtn.disabled = current === baseline;
  }
  function commit(v, immediate = true, force = false, keepInput = false) {
    if (!Number.isInteger(v) || v < hardMin || v > hardMax || (v === current && !force)) return;
    current = v;
    draw(keepInput);
    if (!immediate && opts.onPreview) opts.onPreview(v);
    else {
      change(v);
      if (immediate) opts.onCommit?.(v);
    }
  }
  r.addEventListener("pointerdown", () => {
    endDrag();
    dragBounds = railMetrics();
    const finish = () => {
      endDrag();
      draw();
    };
    window.addEventListener("pointerup", finish, { once: true });
    window.addEventListener("pointercancel", finish, { once: true });
    clearDragListener = () => {
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  });
  r.oninput = () => {
    if (performance.now() < resetGuardUntil) {
      draw();
      return;
    }
    const v = r.valueAsNumber;
    const { effMin, effMax, split, half } = railMetrics();
    const next = split
      ? baseline + Math.round((v * (v < 0 ? baseline - effMin : effMax - baseline)) / half)
      : v;
    commit(next, false);
  };
  r.onchange = () => {
    endDrag();
    if (performance.now() < resetGuardUntil) {
      draw();
      return;
    }
    draw();
    opts.onCommit?.(current);
  };
  r.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowDown", "ArrowUp", "ArrowRight", "PageUp", "PageDown", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      if (e.key === "Home" || e.key === "End") {
        const { effMin, effMax } = railMetrics();
        commit(e.key === "Home" ? effMin : effMax, true);
        return;
      }
      const step = e.key === "PageUp" || e.key === "PageDown" ? 10 : e.shiftKey ? 10 : 1;
      const sign = ["ArrowLeft", "ArrowDown", "PageDown"].includes(e.key) ? -1 : 1;
      commit(Math.min(hardMax, Math.max(hardMin, current + sign * step)), true);
    }
  };
  // Preserve native double-click word/number selection inside n; bind slider reset ONLY to r.
  n.oninput = () => {
    const raw = n.value.trim();
    if (raw === "" && !n.validity?.badInput) {
      n.removeAttribute("aria-invalid");
      numWrap.classList.remove("is-invalid");
      resetBtn.disabled = false;
      return;
    }
    const v = n.valueAsNumber * scale;
    const rounded = Math.round(v) || 0;
    if (Number.isFinite(v) && Math.abs(v - rounded) < 0.00001 && rounded >= hardMin && rounded <= hardMax) {
      n.removeAttribute("aria-invalid");
      numWrap.classList.remove("is-invalid");
      commit(rounded, true, false, true);
    } else {
      n.setAttribute("aria-invalid", "true");
      numWrap.classList.add("is-invalid");
      resetBtn.disabled = false;
    }
  };
  n.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const v = n.valueAsNumber * scale;
      const rounded = Math.round(v) || 0;
      if (Number.isFinite(v) && Math.abs(v - rounded) < 0.00001 && rounded >= hardMin && rounded <= hardMax) {
        commit(rounded, true);
        draw();
      } else {
        n.setAttribute("aria-invalid", "true");
        numWrap.classList.add("is-invalid");
        resetBtn.disabled = false;
        n.reportValidity?.();
      }
    } else if (e.key === "Escape") {
      if (n.hasAttribute("aria-invalid") || n.value !== String(current / scale)) {
        e.preventDefault();
        e.stopPropagation();
        draw();
      }
    }
  };
  n.onblur = () => draw();
  r.title = "Double-click to restore " + defaultDisplay;
  r.ondblclick = (e) => {
    e.preventDefault();
    performReset();
  };
  draw();
  titleGroup.append(el("span", "sub", label), extBadge);
  head.append(titleGroup, resetBtn);
  numWrap.append(n);
  if (unit) numWrap.append(el("span", "unit-tag", unit));
  row.append(r, numWrap);
  wrap.append(head, row);
  parent.append(wrap);
  return {
    wrap,
    slider: r,
    input: n,
    setValue(v) {
      endDrag();
      current = v;
      draw();
    },
  };
}
function checkbox(parent, label, checked, fn) {
  const row = el("label", "row");
  const c = el("input", "check");
  c.type = "checkbox";
  c.checked = checked;
  c.onchange = () => fn(c.checked);
  row.append(el("span", "", label), c);
  parent.append(row);
  return c;
}
async function motionEditor(family = 0, phase = 2) {
  refreshPreferences = () => {};
  const body = openSheet("Manage animations"),
    view = el("div", "manager"),
    header = el("div", "manager-head");
  const status = el("p", "hint", "Reading selected layers…"),
    feedback = el("p", "sub");
  for (const n of [status, feedback]) n.setAttribute("role", "status");
  const reload = () => motionEditor(family, phase);
  header.append(status, button("Refresh selection", reload));
  view.append(header);
  body.append(view);
  let snapshot,
    selectionKey,
    dirty = false,
    stale = false;
  const visible = () => !SettingsWindow.closing && view.isConnected && !dom.sheet.hidden;
  function scheduleWatch() {
    clearMotionWatch();
    if (visible() && AEBridge.available && !stale) {
      motionWatchTimer = setTimeout(watch, 1200);
    }
  }
  const issue = el("div", "manager-issue");
  view.append(issue);
  function showError(id, args, error) {
    addLog(id, args, error.message);
    const line = logs[logs.length - 1];
    issue.replaceChildren();
    const ack = el("p", "sub");
    ack.setAttribute("role", "status");
    const copy = button("Copy error report", () => {
      copyText(issue, ack, ["AE Tools " + PRODUCT_VERSION, environment, "Manage animations", line].join("\n"), "Error report");
    });
    let environment = host !== "Browser preview" ? host : AEBridge.available ? "After Effects (CEP)" : host;
    if (AEBridge.available && host === "Browser preview")
      AEBridge.run("ping")
        .then(([, version, build, os]) => {
          if (version) environment = "After Effects " + version + " · build " + build + " · " + os;
        })
        .catch(() => {});
    issue.append(copy, ack);
  }
  async function watch() {
    if (!visible() || !AEBridge.available || stale) return;
    if (!document.hidden && !busy) {
      try {
        const [current] = await AEBridge.run("animationSelection");
        if (!visible() || busy || stale) {
          if (visible() && !stale) scheduleWatch();
          return;
        }
        if (current !== selectionKey && selectionKey !== undefined) {
          if (!dirty) {
            reload();
            return;
          }
          stale = true;
          status.textContent = "Selection changed. Refresh selection to load it and discard these edits.";
          view.querySelectorAll(".manager > div:not(.manager-head):not(.manager-issue) button,.manager input").forEach((n) => (n.disabled = true));
          return;
        }
        selectionKey = current;
      } catch (e) {
        /* Manual refresh remains available if the host is busy. */
      }
    }
    if (visible() && !stale) scheduleWatch();
  }
  try {
    snapshot = await AEBridge.run("inspectAnimations");
  } catch (e) {
    if (!visible()) return;
    status.textContent = e.message;
    status.classList.add("is-error");
    showError("inspectAnimations", [], e);
    try {
      [selectionKey] = await AEBridge.run("animationSelection");
    } catch (unavailable) {}
    if (visible()) scheduleWatch();
    return;
  }
  selectionKey = snapshot[snapshot.length - 1].split(":").slice(0, 2).join(":");
  scheduleWatch();
  if (!visible()) return;
  const [count, textCount, fadeCount, revealCount, fadeData, ins, outs, entry, exit, revealData, scope] = snapshot;
  status.textContent = count + " selected · " + textCount + " text";
  const families = ["All animations", "Text Move", "Layer Motion", "Character Reveal"];
  const layerMotionFields = [
    { key: "phases", title: "Enabled phases", choices: ["In + Out", "In only", "Out only"], default: 0 },
    { key: "inTime", title: "In duration (s)", min: 1, railMax: 120, max: 600, default: 20, displayScale: 10, unit: "s" },
    { key: "outTime", title: "Out duration (s)", min: 1, railMax: 120, max: 600, default: 20, displayScale: 10, unit: "s" },
    { key: "ease", title: "Ease (%)", min: 0, max: 100, default: 100, unit: "%" },
    { key: "motion", title: "Directional movement", type: "switch", choices: ["Off", "On"], default: 1 },
    { key: "inSide", title: "In side", choices: ["Bottom", "Top", "Left", "Right"], default: 2 },
    { key: "outSide", title: "Out side", choices: ["Bottom", "Top", "Left", "Right"], default: 3 },
    { key: "inTravel", title: "In travel (px)", min: 0, railMax: 2000, max: 32000, default: 24, unit: "px" },
    { key: "outTravel", title: "Out travel (px)", min: 0, railMax: 2000, max: 32000, default: 24, unit: "px" },
  ];
  const content = el("div"),
    filters = el("div");
  const navigation = el("div");
  view.append(navigation, filters, content, feedback);
  async function run(id, args) {
    if (busy || stale) return;
    setCommandBusy(true);
    const nodes = [...view.querySelectorAll("input,button")];
    const disabled = nodes.map((n) => n.disabled);
    nodes.forEach((n) => (n.disabled = true));
    try {
      const [msg] = await AEBridge.run(id, args, scope);
      addLog(id, args, msg);
      setStatus(msg, "online");
      if (visible()) await reload();
    } catch (e) {
      feedback.textContent = e.message;
      feedback.classList.add("is-error");
      showError(id, args, e);
      setStatus(e.message, "error");
    } finally {
      setCommandBusy(false);
      nodes.forEach((n, i) => (n.disabled = disabled[i]));
    }
  }
  function draw() {
    dirty = false;
    filters.replaceChildren();
    navigation.replaceChildren();
    content.replaceChildren();
    feedback.textContent = "";
    if (family)
      choices(navigation, "Animation", families, family, (f) => {
        family = f;
        draw();
        (navigation.querySelector('[aria-checked="true"]') || content.querySelector("button"))?.focus();
      });
    choices(filters, family === 2 || family === 0 ? "Remove phase" : "Phase", ["In", "Out", "In + Out"], phase, (p) => {
      phase = p;
      draw();
      filters.querySelector('[aria-checked="true"]')?.focus();
    });
    const footer = el("div", "actions-bar manager-actions");
    body.classList.add("has-manager-actions");
    const remove = button("Remove " + ["In", "Out", "In + Out"][phase], () => run("removeMotion", [family, phase]), "remove-action");
    function note(txt) {
      content.append(el("p", "hint", txt));
    }
    if (family === 0) {
      for (const [idx, detail] of [
        [1, "In " + ins + "  ·  Out " + outs],
        [2, fadeCount + (Number(fadeCount) === 1 ? " layer" : " layers")],
        [3, revealCount + (Number(revealCount) === 1 ? " layer" : " layers")],
      ]) {
        const row = button(
          "",
          () => {
            family = idx;
            draw();
            navigation.querySelector('[aria-checked="true"]')?.focus();
          },
          "animation-row",
        );
        row.setAttribute("aria-label", families[idx]);
        row.append(icon(["", "type-both", "blend", "text-cursor-input"][idx]), el("strong", "", families[idx]), el("span", "sub", detail));
        content.append(row);
      }
      note("Choose an animation to edit it. Remove clears the selected phase across all three types.");
    } else if (family === 1) {
      const t = byId.get("textMoveBoth"),
        params = t.params.filter((p) => !p.creationOnly).map(managerField);
      const pairKey = (s) => {
        if (!s || ["edited", "mixed"].includes(s)) return s;
        const parts = s.split(",").map(Number);
        if (parts.length >= 2) parts[1] = parts[1] ^ 1;
        return parts.join(",");
      };
      let raw = phase === 1 ? exit : entry;
      if (phase === 2) {
        const pairedExit = pairKey(exit);
        raw = entry && pairedExit && entry !== pairedExit ? "mixed" : entry || pairedExit;
      }
      const parsed = raw && !["edited", "mixed"].includes(raw) ? raw.split(",").map(Number) : [];
      const vals = params.map((p, i) =>
        ToolState.valid(p, parsed[i]) ? parsed[i] : p.key === "travel" && S.params[t.id]?.motion === 0 ? 0 : ToolState.param(t, p),
      );
      note(
        raw === "edited"
          ? "This phase has edits. Apply rebuilds its text animator."
          : raw === "mixed"
            ? "Different values across phases or layers. Apply uses the values below on the selected text layers."
            : "In " + ins + " · Out " + outs + " · Duration 0 uses two seconds.",
      );
      params.forEach((p, i) => {
        const set = (v) => {
          dirty = true;
          vals[i] = v;
        };
        if (p.choices)
          choices(content, p.title, i === 1 && phase !== 2 ? byId.get(phase ? "textMoveOut" : "textMoveIn").params[1].choices : p.choices, vals[i], set);
        else
          slider(content, p.title, p.min, p.railMax || p.max, vals[i], set, p.displayScale, p.default, false, {
            hardMax: p.max,
            unit: p.unit,
          });
      });
      const apply = button("Apply / replace", () => run("textMotion", [0, phase, ...vals]), "primary");
      apply.disabled = !Number(textCount);
      footer.append(apply);
    } else if (family === 2) {
      if (fadeData === "edited") {
        note("Layer Motion has unreadable controls. Use Remove In + Out to clear the effect and then apply Move from the dock.");
        footer.append(remove);
        content.append(footer);
        return;
      }
      const parsed = fadeData && fadeData !== "mixed" ? fadeData.split(",").map(Number) : [];
      const fields = layerMotionFields.map(managerField);
      const vals = fields.map((p, i) => (ToolState.valid(p, parsed[i]) ? parsed[i] : p.default));
      let mask = 0;
      note(
        fadeData === "mixed"
          ? "Layers have different values. Only controls you change are applied."
          : fadeData
            ? "Only controls you change are applied. Duration offsets the marker. Phase above selects what Remove clears."
            : Number(fadeCount)
              ? "Legacy Auto Fader detected. Remove below and apply Move In + Out from the dock."
              : "Apply Move In, Move Out or Move In + Out from the dock to animate layers.",
      );
      const apply = button("Apply changes", () => run("editFader", [mask, ...vals]), "primary");
      apply.disabled = true;
      fields.forEach((p, i) => {
        const set = (v) => {
          dirty = true;
          vals[i] = v;
          mask |= 1 << i;
          apply.disabled = !fadeData;
        };
        if (p.type === "switch") switchControl(content, p.title, vals[i] === 1, (on) => set(on ? 1 : 0));
        else if (p.choices) choices(content, p.title, p.choices, i === 0 && parsed[0] === 3 ? -1 : vals[i], set);
        else
          slider(content, p.title, p.min, p.railMax || p.max, vals[i], set, p.displayScale, p.default, false, {
            hardMax: p.max,
            unit: p.unit,
          });
      });
      footer.append(apply);
    } else {
      const parsed = revealData && revealData !== "mixed" ? revealData.split(",").map(Number) : [];
      const validReveal = (v) => Number.isInteger(v) && v >= 1 && v <= 600;
      const t = byId.get("textReveal"),
        vals = [
          validReveal(parsed[0]) ? parsed[0] : ToolState.param(t, t.params[0]),
          validReveal(parsed[1]) ? parsed[1] : ToolState.param(t, t.params[2]),
        ];
      note("Characters appear one by one up to In, then disappear from Out. Apply sets the duration for the chosen phase on existing reveals.");
      for (const i of [0, 1])
        if (phase === 2 || phase === i)
          slider(content, i ? "Out duration (frames)" : "In duration (frames)", 1, 240, vals[i], (v) => {
            dirty = true;
            vals[i] = v;
          }, 1, t.params[i ? 2 : 0].default, false, { hardMax: 600, unit: "fr" });
      const apply = button("Apply timing", () => run("editReveal", [phase, ...vals]), "primary");
      apply.disabled = !Number(revealCount);
      footer.append(apply);
    }
    footer.append(remove);
    content.append(footer);
  }
  draw();
}
function transitionShifter() {
  const tool = byId.get("transitionShifter"),
    params = tool.params;
  const body = openSheet(tool.title),
    view = el("div", "shifter");
  const read = (i) => ToolState.param(tool, params[i]);
  body.append(view);
  function draw(focusMode) {
    closeOverlays(false);
    view.replaceChildren();
    const mode = read(0),
      align = mode === 2,
      stagger = mode === 1;
    const modeGroup = choices(view, "", params[0].choices, mode, (value) => {
      remember(tool.id, params[0], value);
      draw(true);
    });
    modeGroup.group.setAttribute("aria-label", "Timing action");
    modeGroup.group.classList.add("shift-modes");
    if (focusMode) modeGroup.group.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true });
    const fields = el("section", "shift-fields");
    view.append(fields);
    const hint = el("p", "hint");
    function describe() {
      const target = read(mode + 1);
      hint.textContent = align
        ? target % 3 === 2
          ? "Place only the marker at the playhead."
          : "Move the transition as a unit to the playhead."
        : stagger
          ? target === 0
            ? "Space layer starts evenly. Keys and markers travel with each layer."
            : "Space transition starts evenly. The first layer in the chosen order stays in place."
          : target >= 2
            ? "Move only the marker to change the transition duration."
            : "Move the layer edge and marker together to keep the transition duration.";
    }
    function targetField(i) {
      const p = params[i];
      if (p.type === "select" || p.choices.length > 5) {
        dropdown(fields, p.title, p.choices, read(i), (val) => {
          remember(tool.id, p, val);
          describe();
        });
      } else {
        choices(fields, p.title, p.choices, read(i), (val) => {
          remember(tool.id, p, val);
          describe();
        });
      }
    }
    targetField(mode + 1);
    if (stagger) targetField(4);
    describe();
    fields.append(hint);
    const actions = el("div", "shift-actions"),
      status = el("p", "hint");
    status.setAttribute("role", "status");
    let stepControl;
    async function run(later, event) {
      if (busy) return;
      const args = params.map((_, i) => read(i));
      if (!align) {
        const input = stepControl.input;
        if (!input.checkValidity() || !Number.isInteger(input.valueAsNumber)) {
          input.reportValidity();
          return;
        }
        args[5] = input.valueAsNumber * (event.shiftKey ? 5 : 1);
        if (args[5] > params[5].max) {
          status.textContent = "The step exceeds " + params[5].max + " frames.";
          return;
        }
      }
      args[6] = later;
      setCommandBusy(true);
      const buttons = [...view.querySelectorAll("button,input")];
      buttons.forEach((n) => (n.disabled = true));
      status.classList.remove("is-error");
      status.textContent = "Applying…";
      try {
        const [result] = await AEBridge.run(tool.id, args);
        const message =
          result === "Already up to date."
            ? result
            : align
              ? "Aligned to playhead."
              : (stagger ? "Staggered" : "Shifted") + " " + args[5] + " fr " + (later ? "later." : "earlier.");
        status.textContent = message;
        setStatus(message, "online");
        addLog(tool.id, args, message);
      } catch (err) {
        status.textContent = err.message;
        status.classList.add("is-error");
        setStatus(err.message, "error");
        addLog(tool.id, args, err.message);
      } finally {
        setCommandBusy(false);
        buttons.forEach((n) => (n.disabled = false));
      }
    }
    if (align) actions.append(button("Align to playhead", (e) => run(1, e), "primary"));
    else {
      const stepParam = params[5];
      stepControl = slider(
        fields,
        stagger ? "Spacing (frames)" : "Step (frames)",
        stepParam.min,
        stepParam.railMax || stepParam.max,
        read(5),
        (v) => remember(tool.id, stepParam, v),
        1,
        stepParam.default,
        false,
        { hardMin: stepParam.min, hardMax: stepParam.max, unit: "fr" },
      );
      const arrows = [
        ["Earlier", "arrow-left", 0],
        ["Later", "arrow-right", 1],
      ];
      for (const [title, glyph, later] of arrows) {
        const action = button("", (e) => run(later, e), "shift-arrow");
        action.append(icon(glyph), el("span", "", title));
        action.title = title + " · Shift-click for 5×";
        actions.append(action);
      }
    }
    view.append(actions);
    if (!align) view.append(el("p", "shift-tip", "Shift-click for 5× the frame step."));
    view.append(status);
  }
  draw(false);
}

function saveTextFile(filename, text) {
  try {
    const fs = window.cep?.fs;
    if (fs) {
      const file = fs.showSaveDialogEx("Save file", "", filename.split(".").pop().split(","), filename);
      if (file.err || !file.data) return "cancelled";
      const written = fs.writeFile(file.data, text);
      return written.err ? "Save failed (" + written.err + ")." : "Saved.";
    }
    const a = el("a");
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return "Download requested.";
  } catch (e) {
    return e.message;
  }
}
function copySettings(container, status) {
  flushAppearanceSave();
  container.querySelector(".import-box")?.remove();
  container.querySelector("textarea")?.remove();
  const data = ToolState.exportSnapshot(PRODUCT_VERSION);
  copyText(container, status, JSON.stringify(data, null, 2), "Settings JSON");
}
function openImportSettings(container, status) {
  container.querySelector("textarea.settings-copy")?.remove();
  const existing = container.querySelector(".import-box");
  if (existing) {
    existing.remove();
    status.textContent = "";
    status.classList.remove("is-error");
    return;
  }
  const box = el("div", "import-box");
  const field = el("textarea", "settings-copy");
  field.placeholder = "Paste AE Tools settings JSON…";
  field.setAttribute("aria-label", "Import settings JSON");
  const preview = el("p", "hint import-preview", "Paste JSON or load a .json file to validate.");
  preview.id = "importPreviewStatus";
  preview.setAttribute("role", "status");
  field.setAttribute("aria-describedby", preview.id);
  status.textContent = "";
  status.classList.remove("is-error");
  let promoteAsDefault = false,
    importMode = "replace";
  const fileInput = el("input");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.hidden = true;
  fileInput.setAttribute("aria-label", "Import settings JSON file");
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    try {
      field.value = await file.text();
      validatePreview();
    } catch (e) {
      preview.textContent = "Could not read file.";
      preview.classList.add("is-error");
    }
  };
  function formatDiffSummary(s) {
    const parts = [];
    if (s.appearanceChanges) parts.push(s.appearanceChanges + " appearance");
    if (s.toolChanges) parts.push(s.toolChanges + " tool" + (s.toolChanges === 1 ? "" : "s"));
    if (s.presetChanges) parts.push(s.presetChanges + " preset" + (s.presetChanges === 1 ? "" : "s"));
    if (s.nameChanges) parts.push(s.nameChanges + " button names");
    if (s.layoutChanges) parts.push(s.layoutChanges + " layout");
    if (s.iconChanges) parts.push(s.iconChanges + " icon" + (s.iconChanges === 1 ? "" : "s"));
    if (s.colorChanges) parts.push(s.colorChanges + " color" + (s.colorChanges === 1 ? "" : "s"));
    const delta = parts.length ? parts.join(", ") : "matches current";
    return (
      "Valid · " +
      s.theme +
      " · " +
      s.tile +
      " px · " +
      delta +
      " (" +
      (importMode === "merge" ? "Merge" : "Replace") +
      ") · " +
      s.toolCount +
      " tool presets"
    );
  }
  function validatePreview() {
    const raw = field.value.trim();
    if (!raw) {
      preview.textContent = "Paste JSON or load a .json file to validate.";
      preview.classList.remove("is-error");
      return null;
    }
    try {
      const info = ToolState.parseSettingsSnapshot(raw, { mode: importMode });
      preview.classList.remove("is-error");
      preview.textContent = formatDiffSummary(info.summary);
      return info;
    } catch (e) {
      preview.classList.add("is-error");
      preview.textContent = e.message;
      return null;
    }
  }
  field.oninput = validatePreview;
  const modeChoice = choices(box, "Import mode", ["Replace all", "Merge into current"], 0, (i) => {
    importMode = i ? "merge" : "replace";
    validatePreview();
  });
  modeChoice.wrap.classList.add("import-mode");
  const promoteCheck = checkbox(box, "Also save as my default reset profile", false, (v) => {
    promoteAsDefault = v;
  });
  promoteCheck.closest("label")?.classList.add("import-promote");
  const bar = el("div", "actions-bar");
  function closeImportBox(restoreFocus = false) {
    box.remove();
    status.textContent = "";
    status.classList.remove("is-error");
    if (restoreFocus) container.querySelector('[data-pref-action="importSettings"]')?.focus({ preventScroll: true });
  }
  box.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeImportBox(true);
    }
  };
  bar.append(
    button(
      "Apply settings",
      () => {
        try {
          ToolState.importSettings(field.value, { mode: importMode });
          reconcileLibrary(DockIcons.saved);
          if (promoteAsDefault) {
            ToolState.saveUserDefault(PRODUCT_VERSION, importMode === "merge" ? undefined : field.value);
          }
          appearance();
          render();
          status.classList.remove("is-error");
          const err = persist();
          settings(
            err ||
              (promoteAsDefault
                ? "Settings imported and saved as default."
                : importMode === "merge"
                  ? "Settings merged into workspace."
                  : "Settings imported."),
            '[data-pref-action="importSettings"]',
          );
        } catch (e) {
          preview.textContent = e.message;
          preview.classList.add("is-error");
          field.focus();
        }
      },
      "primary",
    ),
    button("Load file…", () => fileInput.click()),
    button("Cancel", () => closeImportBox(true)),
  );
  box.append(field, modeChoice.wrap, preview, fileInput, bar);
  const checkRow = box.querySelector(".import-promote");
  if (checkRow) box.insertBefore(checkRow, bar);
  container.append(box);
  field.focus();
}
function copyText(container, status, text, label) {
  container.querySelector("textarea")?.remove();
  const field = el("textarea", "settings-copy");
  field.readOnly = true;
  field.setAttribute("aria-label", label);
  field.value = text;
  container.append(field);
  field.focus();
  field.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (e) {}
  if (ok) {
    field.remove();
    container.querySelector("button").focus();
    status.textContent = "Copied · ready to paste.";
  } else {
    status.textContent = "Press Ctrl+C to copy the selected text.";
    field.focus();
    field.select();
  }
}
function guide() {
  refreshPreferences = guide;
  const body = openSheet("Tool guide", false, "guide");
  tabs("Guide");
  const search = el("input", "guide-search");
  search.type = "search";
  search.placeholder = "Find a tool or workflow";
  search.setAttribute("aria-label", "Search guide");
  const list = el("div", "guide-list");
  body.classList.add("has-guide-search");
  body.append(search, list);
  const guides = [
    ["Keyboard shortcuts", "Dock: / focuses Search (works on EN & RU layouts) · Ctrl+K opens Command Mode (>) · Alt+Shift+R repeats the last command · ? opens this Guide. Search: Enter runs top match · Alt+Enter opens Quick Options. Tiles: Alt+Click opens Quick Options (or Icon Editor on Anchor) · Alt+Click Star switches Workflow Presets · Right-click customizes any icon. Modals: Esc steps back LIFO without losing drafts."],
    ["Update and open", "Close After Effects, run the Windows installer, or extract the portable CEP ZIP into %APPDATA%\\Adobe\\CEP\\extensions\\, then restart AE. Open Window → Extensions → AE Tools and dock the panel."],
    ["Smart Move In / Out", "Move In, Move Out and Move In + Out animate text (by line or word) and visual layers (shapes, footage, solids, precomps) together. Out defaults to the inverted pass-through side. Drag In or Out markers on any layer to retime."],
    ["Global saved buttons", "Save layers or effects to your user library. Click the new button to recall it at the playhead. Right-click it to name, tag, export or delete it. In Settings → Icons → Global Saved Library, choose a synced folder or exchange trusted packs. Ctrl+F finds presets, arrows navigate, Enter selects, F2 renames and F stars. Shift+F filters favorites. Ctrl+K also searches tags in the dock. For footage, keep the original files available."],
    ["Timing multiple layers", "Shift a transition with its layer edge, or move just its marker. Stagger uses the first ordered layer as the reference. Hold Shift on Earlier or Later for five times the displayed step. Out end is the last visible frame."],
    ["Freeze last frame & Reverse keyframes", "Freeze last frame samples the last visible frame cleanly without hitting the empty terminal keyframe and holds to comp end, work area end or current out point. Reverse keyframes swaps temporal ease and inverts spatial tangents across selected keys or properties."],
    ["Edit, remove and reapply", "Select layers and open Manage animations. Choose a family and phase. Remove animations on the dock clears all AE Tools animations by default. Set the button’s family and phase in Tool options."],
    ["Share, merge and promote settings", "Appearance → Copy settings copies your current appearance, layout and tool defaults as portable JSON. Use Import settings in Replace all or Merge into current mode, preview exact diffs, and optionally save the result as your personal reset default. Double-click any slider track or use its Reset button to restore defaults."],
    ["Quick options, presets & command mode", "Alt+Click any parameterized dock tile (or press Alt+Enter in Search or Command Mode) to open Quick Options and run immediately. Press Ctrl+K (or type >) for Command Mode with Repeat Last pinned first, or Alt+Click the Star button to switch Workflow Presets."],
    ...CATALOG.map((t) => [t.title, t.help]),
  ].map(([title, help]) => [title, help, (title + " " + help).toLowerCase()]);
  function draw() {
    const q = search.value.trim().toLowerCase(),
      frag = document.createDocumentFragment();
    for (const [title, help, haystack] of guides) {
      if (q && !matchesQuery(haystack, q)) continue;
      const row = el("section", "guide-item");
      row.append(el("h3", "", title), el("p", "", help));
      frag.append(row);
    }
    if (!frag.childElementCount) frag.append(el("p", "hint", "No matching tools or workflows."));
    list.replaceChildren(frag);
  }
  search.oninput = draw;
  search.onkeydown = (e) => {
    if (e.key === "Escape" && search.value) {
      e.preventDefault();
      e.stopPropagation();
      search.value = "";
      draw();
    }
  };
  draw();
}

let refreshPreferences = () => settings();
function tabs(active) {
  const nav = el("nav", "pref-nav");
  nav.id = "prefNav";
  nav.setAttribute("aria-label", uiLabel("Settings sections"));
  const items = [
    ["Appearance", () => settings(), "settings-2"],
    ["Icons", () => iconEditor(), "picture-in-picture-2"],
    ["Animation", () => animationDefaults(), "type-both"],
    ["Tool options", toolSettings, "sliders-horizontal"],
    ["Layout", () => layout(), "layout-grid"],
    ["Guide", guide, "search"],
  ];
  const tabButtons = [];
  for (const [name, fn, glyph] of items) {
    const tab = button("", fn, "pref-tab");
    tab.title = uiLabel(name);
    tab.setAttribute("aria-label", uiLabel(name));
    tab.append(icon(glyph), el("span", "", uiLabel(name)));
    if (name === active) tab.setAttribute("aria-current", "page");
    tab.onkeydown = (e) => {
      const idx = tabButtons.indexOf(tab);
      let next = -1;
      if (e.key === "ArrowRight") next = (idx + 1) % tabButtons.length;
      else if (e.key === "ArrowLeft") next = (idx - 1 + tabButtons.length) % tabButtons.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabButtons.length - 1;
      if (next >= 0) {
        e.preventDefault();
        tabButtons[next].focus();
      }
    };
    tabButtons.push(tab);
    nav.append(tab);
  }
  $("sheet").insertBefore(nav, $("sheetBody"));
  if (pendingNavFocus) {
    pendingNavFocus = false;
    nav.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
  }
}
let selectedIcon = "parent", refreshIconTargets = null, libraryKeys = null;
function iconEditor(slot = selectedIcon) {
  if (!DockIcons.targets.has(slot)) slot = "parent";
  selectedIcon = slot;
  refreshPreferences = () => refreshIconTargets?.();
  const body = openSheet(uiLabel("Button icons"), false, "icons");
  tabs("Icons");
  const workspace = el("div", "icon-workspace"),
    board = el("section", "tool-canvas"),
    page = el("section", "icon-editor");
  board.setAttribute("aria-label", "Editable buttons");
  page.setAttribute("aria-label", "Selected button settings");
  body.append(workspace);
  workspace.append(board, page);
  const toolsGrid = el("div", "tool-picker"),
    pads = el("div", "pad-picker");
  board.append(el("h3", "canvas-heading", "Tools"), toolsGrid, pads);
  const names = {
    anchor: "Move anchor",
    align: "Align layers",
    parent: "Parent to null",
    trimKeys: "Trim to keys",
    trimBelow: "Trim below",
    trimAbove: "Trim above",
    workArea: "Work area",
    sequence: "Sequence",
    freezeLastFrame: "Freeze last frame",
    reverseKeys: "Reverse keys",
    sourceComp: "Source precomp",
    trimComp: "Trim comp",
    folders: "Create folders",
    sortItems: "Sort root",
    textMoveIn: "Move in",
    textMoveOut: "Move out",
    textMoveBoth: "Move in + out",
    textReveal: "Text reveal",
    textMotion: "Manage motion",
    removeMotion: "Remove motion",
    transitionShifter: "Transition Shifter",
  };
  const cells = new Map(),
    panels = new Map();
  const library = SavedLibrary.mount(workspace, board, cells, manage);
  panels.set("Saved buttons", library.grid);
  libraryKeys = library.keydown;
  function canvasGlyph(target) {
    if (target.id === "anchor" && !DockIcons.source("anchor") && !S.iconOverrides.anchor?.startsWith("glyph:")) {
      const points = el("span", "anchor-mini");
      for (let i = 0; i < 9; i++) points.append(el("i"));
      return points;
    }
    if (target.group === "Anchor points" && !S.iconOverrides[target.id]) return el("span", "point-mini");
    return slotIcon(target.id, target.glyph);
  }
  function paintCell(id) {
    const cell = cells.get(id), { face, target } = cell;
    const appearanceKey = JSON.stringify([target.glyph, A.iconStyle, S.iconOverrides[id], S.buttonColors[id]]);
    if (cell.appearanceKey === appearanceKey) return;
    cell.appearanceKey = appearanceKey;
    face.replaceChildren(canvasGlyph(target));
    slotColors(face, id);
  }
  function addCell(id) {
    const target = DockIcons.targets.get(id),
      main = target.group === "Tools";
    let grid = toolsGrid;
    if (!main) {
      if (!panels.has(target.group)) {
        const section = el("section", "pad-group"),
          heading = el("h4", "", target.group),
          buttons = el("div", "pad-buttons");
        section.append(heading, buttons);
        pads.append(section);
        panels.set(target.group, buttons);
        buttons.dataset.group = target.group;
      }
      grid = panels.get(target.group);
    }
    const b = button("", () => {
      choose(id);
      if (target.saved && window.innerWidth <= 640) page.scrollIntoView({ block: "start" });
    }, "tool-pick"),
      face = el("span", "tool-face");
    b.dataset.editSlot = id;
    b.title = buttonTitle(target);
    b.setAttribute("aria-label", "Edit " + target.group + " · " + b.title);
    b.append(face);
    if (main || target.group === "Saved buttons") b.append(el("span", "tool-name", names[id] || buttonTitle(target)));
    cells.set(id, { button: b, face, target });
    paintCell(id);
    if (target.saved) library.add(cells.get(id));
    else grid.append(b);
  }
  for (const category of categories)
    ordered().filter((t) => !t.saved && t.category === category).forEach((t) => addCell(t.id));
  for (const t of DockIcons.saved) addCell(t.id);
  for (const target of DockIcons.targets.values())
    if (target.group !== "Tools" && target.group !== "Saved buttons") addCell(target.id);
  library.refresh();
  if (DockIcons.targets.get(slot)?.saved) library.setCursor(slot);
  const inspectorHead = el("div", "inspector-head");
  const heading = el("h3", "inspector-name");
  const jumpOptions = button(uiLabel("Tool options…"), () => {
    const tool = byId.get(selectedIcon);
    if (tool) options(tool);
  });
  jumpOptions.hidden = true;
  inspectorHead.append(heading, jumpOptions);
  const nameRow = el("label", "saved-name"),
    nameInput = el("input", "field");
  nameInput.maxLength = 80;
  nameInput.setAttribute("aria-label", uiLabel("Button name"));
  nameRow.append(el("span", "", uiLabel("Button name")), nameInput);
  const tagRow=el("label","saved-name"), tagInput=el("input","field");
  tagInput.maxLength=200;
  tagInput.placeholder="Titles, client, intro…";
  tagInput.setAttribute("aria-label",uiLabel("Button tags"));
  tagRow.append(el("span","",uiLabel("Tags")),tagInput);
  const manageRow=el("div","library-actions");
  const exportButton=button(uiLabel("Export button"),()=>manage("savedExport",[selectedIcon]));
  let deleting="";
  const removeButton=button(uiLabel("Delete"),()=>{
    if(deleting!==selectedIcon) {
      deleting=selectedIcon;removeButton.textContent="Confirm delete";
      status.textContent="This removes the global button from every project.";
      return;
    }
    manage("savedDelete",[selectedIcon]);
  });
  manageRow.append(exportButton,removeButton);
  let operations = 0;
  async function manage(command, args) {
    operations++;
    library.working(true, "Working…");
    let feedback = "";
    try {
      const [message,id] = await SettingsWindow.library(command,args);
      if (!page.isConnected) return;
      if (id && cells.has(id)) {
        library.clearFilters();
        choose(id);
        cells.get(id).button.focus();
      }
      feedback = message;
      status.textContent = message;
    } catch (e) {
      feedback = e.message;
      status.textContent = feedback;
    } finally {
      library.working(--operations > 0, feedback);
      deleting = "";
      removeButton.textContent = uiLabel("Delete");
    }
  }
  function saveMetadata(field) {
    const current = DockIcons.targets.get(selectedIcon);
    if (!current?.saved) return;
    const value = nameInput.value.trim() || current.title;
    const labels = tagInput.value.trim();
    if (field === 1 ? value !== current.title : labels !== current.tags) {
      const args = [selectedIcon, value, labels];
      if (DockIcons.libraryLocation.path) args.push(field);
      manage("savedRename", args);
    }
  }
  tagInput.onchange = () => saveMetadata(2);
  tagInput.onkeydown = (e) => {
    if (e.key === "Escape") {
      const savedTags = DockIcons.saved.find((t) => t.id === selectedIcon)?.tags || "";
      if (tagInput.value !== savedTags) {
        e.preventDefault();
        e.stopPropagation();
        tagInput.value = savedTags;
      }
    }
  };
  nameInput.onchange = () => {
    const value = nameInput.value.trim(),
      target = DockIcons.targets.get(selectedIcon);
    if (!target?.saved) return;
    // v2 uses the manifest as the shared name. Keep legacy local aliases and snapshots compatible.
    if (!DockIcons.libraryLocation.path && value && value !== target.title) S.buttonNames[selectedIcon] = value;
    else delete S.buttonNames[selectedIcon];
    saveMetadata(1);
    library.describe(cells.get(selectedIcon));
    library.refresh();
    update(operations ? "Saving name…" : "Using the library name.");
  };
  nameInput.onkeydown = (e) => {
    if (e.key === "Escape") {
      const savedName = S.buttonNames[selectedIcon] || (DockIcons.libraryLocation.path ? DockIcons.targets.get(selectedIcon)?.title : "") || "";
      if (nameInput.value !== savedName) {
        e.preventDefault();
        e.stopPropagation();
        nameInput.value = savedName;
      }
    }
  };
  page.append(inspectorHead, nameRow,tagRow,manageRow);
  const drop = el("div", "icon-drop"),
    sample = el("div", "icon-sample"),
    actions = el("div", "icon-actions");
  const file = el("input");
  file.type = "file";
  file.accept = "image/png,image/webp,image/jpeg,image/svg+xml";
  file.hidden = true;
  file.setAttribute("aria-label", "Custom icon file");
  const status = el("p", "hint");
  status.setAttribute("role", "status");
  const reset = button(uiLabel("Use pack default"), () => setIcon(null));
  const upload = button(uiLabel("Choose image…"), () => file.click());
  upload.title = "Choose or drop a PNG, SVG, WebP or JPEG";
  actions.append(upload, reset);
  drop.append(sample, actions, file);
  page.append(drop);
  const quick = el("div", "icon-quick"),
    more = el("section", "icon-more");
  const search = el("input", "guide-search");
  search.type = "search";
  search.placeholder = uiLabel("Search icons · камера, ease, mask…");
  search.setAttribute("aria-label", uiLabel("Find an icon"));
  search.onkeydown = (e) => {
    if (e.key === "Escape" && search.value) {
      e.preventDefault();
      e.stopPropagation();
      search.value = "";
      drawLibrary();
    }
  };
  const gallery = el("div", "icon-gallery");
  const filters=el("div","icon-filters"), count=el("span","gallery-count");
  filters.setAttribute("role","group");
  filters.setAttribute("aria-label",uiLabel("Icon categories"));
  let category="All";
  for (const categoryName of ["All",...DockIcons.categories,...(DockIcons.art.size?["Frosted"]:[])]) {
    const pill=button(uiLabel(categoryName),()=>{
      category=categoryName;
      for(const child of filters.children) child.setAttribute("aria-pressed",child===pill);
      drawLibrary();
    },"filter-pill");
    pill.setAttribute("aria-pressed",category===categoryName);
    pill.setAttribute("aria-label",uiLabel("Filter icons · ")+uiLabel(categoryName));
    filters.append(pill);
  }
  const galleryTitle=el("h4","canvas-heading",uiLabel("Icon library"));
  galleryTitle.append(count);
  more.append(galleryTitle,search,filters,gallery);
  page.append(el("h4", "canvas-heading", uiLabel("Suggested icons")), quick);
  const sizes = el("div", "icon-sizes");
  drop.after(sizes);
  const colorUpdates = [];
  const swatches = ["#ffffff", "#dedede", "#bcbcbc", "#999999", "#777777", "#555555", "#222222"];
  const accents = ["#ff887b","#ffc270","#c8dc72","#60d6be","#78b7ff","#b99bfa","#f699d0"];
  const inks=el("div","ink-palette");
  const chooseInk=value=>{
    const current={...S.buttonColors[selectedIcon]};
    if(value)current.ink=value;else delete current.ink;
    if(Object.keys(current).length)S.buttonColors[selectedIcon]=current;else delete S.buttonColors[selectedIcon];
    update(uiLabel("Icon updated."));
  };
  for(const [key,tones] of [["Monochrome",swatches],["Accents",accents]]){
    const row=el("div","ink-row");
    row.setAttribute("role","group");row.setAttribute("aria-label",uiLabel(key));
    row.append(el("span","sub",uiLabel(key)));
    for(const hex of tones){
      const pick=button("",()=>chooseInk(hex),"ink-swatch");
      pick.dataset.ink=hex;
      pick.title=uiLabel(key)+" · "+uiLabel("Icon color")+" "+hex;
      pick.setAttribute("aria-label",pick.title);
      pick.style.setProperty("--ink-sample",hex);
      row.append(pick);
    }
    inks.append(row);
  }
  const autoInk=button(uiLabel("Reset icon color"),()=>chooseInk(null),"capsule");
  inks.append(autoInk);
  sizes.after(inks);
  colorUpdates.push(()=>{
    const ink=S.buttonColors[selectedIcon]?.ink;
    autoInk.disabled=!ink;
    for(const pick of inks.querySelectorAll("[data-ink]"))pick.setAttribute("aria-pressed",pick.dataset.ink===ink);
    for(const grid of [quick,gallery])grid.style.color=ink||"";
  });
  for (const [key, label] of [
    ["ink", uiLabel("Icon color")],
    ["fill", uiLabel("Button color")],
  ]) {
    const ctrl = colorControl(page, {
      label,
      rowClass: "button-color",
      nullable: true,
      resetLabel: "Auto",
      swatches,
      getValue: () => S.buttonColors[selectedIcon]?.[key] || null,
      defaultValue: null,
      fallbackPreview: () => A.palettes[activePalette()][key === "ink" ? "fg" : "surface"],
      onChange(value) {
        const entry = S.buttonColors[selectedIcon] || {};
        if ((value || undefined) === entry[key]) return;
        if (value) entry[key] = value;
        else delete entry[key];
        if (Object.keys(entry).length) S.buttonColors[selectedIcon] = entry;
        else delete S.buttonColors[selectedIcon];
        update(label + " updated.");
      },
      onInvalid() {
        status.textContent = "Enter HEX (#rrggbb), RGB (rgb(r, g, b)), or HSL (hsl(h, s%, l%)).";
      },
    });
    colorUpdates.push(ctrl.sync);
  }
  choices(board, uiLabel("Dock icon style"), ["Line", "Frosted"].map(uiLabel), A.iconStyle === "Frosted" ? 1 : 0, (i) => {
    A.iconStyle = i ? "Frosted" : "Line";
    cells.forEach((_, id) => paintCell(id));
    update("Dock icon style updated.");
  });
  quick.after(more);
  page.append(status);
  const pretty = (id) => id.replace(/-/g, " ").replace(/^./, (s) => s.toUpperCase());
  const artItems = Array.from(DockIcons.art, ([id, label]) => [id, label, label.toLowerCase()]);
  function option(value, label, visual) {
    const b = button("", () => setIcon(value), "art-option");
    b.title = label;
    b.setAttribute("aria-label", uiLabel("Use ") + label);
    b.dataset.art = value;
    const showCandidate=()=>{ sample.replaceChildren(visual.cloneNode(true));sample.title=label; };
    const restoreSelected=()=>{
      const target=DockIcons.targets.get(selectedIcon);
      if(target){ sample.replaceChildren(canvasGlyph(target));sample.title=buttonTitle(target); }
    };
    b.onmouseenter=b.onfocus=showCandidate;
    b.onmouseleave=b.onblur=restoreSelected;
    b.append(visual);
    return b;
  }
  function drawLibrary() {
    const q = search.value.trim().toLowerCase(),
      frag = document.createDocumentFragment();
    for (const glyph of DockIcons.searchGlyphs(q,category)) {
      frag.append(option("glyph:"+glyph,pretty(glyph),icon(glyph)));
    }
    if (category==="All" || category==="Frosted") {
      for (const [id,label,lower] of artItems) {
        if (matchesQuery(lower+" frosted стекло матовый",q))
          frag.append(option(id,label,DockIcons.picture("icons/glass/"+id+".webp")));
      }
    }
    count.textContent=String(frag.childElementCount);
    gallery.scrollTop=0;
    if (!frag.childElementCount) frag.append(el("p", "hint", uiLabel("No matching icons.")));
    gallery.replaceChildren(frag);
    markOptions();
  }
  function suggestions() {
    quick.replaceChildren();
    for (const glyph of DockIcons.recommended(selectedIcon)) quick.append(option("glyph:" + glyph, pretty(glyph), icon(glyph)));
    if (DockIcons.art.has(selectedIcon))
      quick.append(option(selectedIcon, "Frosted · " + DockIcons.art.get(selectedIcon), DockIcons.picture("icons/glass/" + selectedIcon + ".webp")));
  }
  function markOptions() {
    const current = S.iconOverrides[selectedIcon];
    const fallback =
      A.iconStyle === "Frosted" && DockIcons.art.has(selectedIcon)
        ? selectedIcon
        : "glyph:" + DockIcons.targets.get(selectedIcon).glyph;
    const active = current === "line" ? "glyph:" + DockIcons.targets.get(selectedIcon).glyph : current || fallback;
    for (const b of page.querySelectorAll("[data-art]")) b.setAttribute("aria-pressed", b.dataset.art === active);
  }
  function preview() {
    const target = DockIcons.targets.get(selectedIcon);
    heading.textContent = buttonTitle(target);
    const tool = byId.get(selectedIcon);
    jumpOptions.hidden = !(tool && tool.id !== "textMotion" && tool.params?.length);
    nameRow.hidden = tagRow.hidden = manageRow.hidden = target.group !== "Saved buttons";
    if (document.activeElement!==tagInput) tagInput.value=DockIcons.saved.find(t=>t.id===selectedIcon)?.tags || "";
    nameInput.placeholder = target.title;
    if (document.activeElement !== nameInput)
      nameInput.value = S.buttonNames[selectedIcon] || (target.saved && DockIcons.libraryLocation.path ? target.title : "");
    sample.replaceChildren(canvasGlyph(target));
    slotColors(sample, selectedIcon);
    sizes.replaceChildren();
    for (const size of [16, 24, 32]) {
      const pair = el("span"),
        thumb = canvasGlyph(target);
      thumb.style.width = thumb.style.height = size + "px";
      slotColors(pair, selectedIcon);
      pair.append(thumb, el("small", "", size + " px"));
      sizes.append(pair);
    }
    reset.disabled = !S.iconOverrides[selectedIcon];
    colorUpdates.forEach((draw) => draw());
    markOptions();
  }
  function update(message) {
    const err = persist();
    render();
    paintCell(selectedIcon);
    preview();
    status.textContent = err || message;
  }
  let generation = 0;
  function setIcon(value) {
    generation++;
    if (value === null) delete S.iconOverrides[selectedIcon];
    else S.iconOverrides[selectedIcon] = value;
    update(value === null ? uiLabel("Pack default restored.") : "Icon updated.");
  }
  async function accept(f) {
    if (!f) return;
    const work = ++generation,
      id = selectedIcon;
    status.textContent = "Reading image…";
    try {
      const data = await DockIcons.importFile(f);
      if (work === generation && id === selectedIcon && page.isConnected && !$("sheet").hidden) setIcon(data);
    } catch (e) {
      if (work === generation && page.isConnected) status.textContent = e.message;
    }
  }
  file.onchange = () => {
    accept(file.files[0]);
    file.value = "";
  };
  function choose(id) {
    cells.get(selectedIcon)?.button.setAttribute("aria-pressed", "false");
    generation++;
    selectedIcon = id;
    deleting="";removeButton.textContent=uiLabel("Delete");
    cells.get(id).button.setAttribute("aria-pressed", "true");
    if (cells.get(id).card) library.setCursor(id);
    status.textContent = "";
    suggestions();
    preview();
  }
  search.oninput = drawLibrary;
  let hoverDrop;
  function highlightDrop(next) {
    if (next === hoverDrop) return;
    hoverDrop?.classList.remove("over");
    hoverDrop = next;
    hoverDrop?.classList.add("over");
  }
  workspace.addEventListener("dragover", (e) => {
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    highlightDrop(e.target.closest("[data-edit-slot]") || (page.contains(e.target) ? drop : null));
  });
  workspace.addEventListener("dragleave", (e) => {
    if (!workspace.contains(e.relatedTarget)) highlightDrop(null);
  });
  workspace.addEventListener("drop", (e) => {
    e.preventDefault();
    highlightDrop(null);
    const cell = e.target.closest("[data-edit-slot]");
    if (!cell && !page.contains(e.target)) return;
    if (cell) choose(cell.dataset.editSlot);
    accept(e.dataTransfer.files[0]);
  });
  // Patch only changed saved cells. Keep search, filters, focus and both scroll containers alive.
  refreshIconTargets = () => {
    const lostFocus = document.activeElement?.closest?.(".saved-card");
    const focusBefore = document.activeElement;
    for (const [id, cell] of cells) {
      if (!DockIcons.targets.has(id)) {
        (cell.card || cell.button).remove();
        cells.delete(id);
        continue;
      }
      cell.target = DockIcons.targets.get(id);
      if (cell.card) library.describe(cell);
      paintCell(id);
    }
    let position = 0;
    for (const t of DockIcons.saved) {
      if (!cells.has(t.id)) addCell(t.id);
      const card = cells.get(t.id).card;
      const at = library.grid.children[position++];
      if (at !== card) library.grid.insertBefore(card, at || null);
    }
    library.refresh();
    if (lostFocus && !lostFocus.isConnected)
      (library.grid.querySelector('[tabindex="0"]') || cells.get("parent").button).focus();
    else if (lostFocus && focusBefore.isConnected && !lostFocus.hidden && document.activeElement !== focusBefore)
      focusBefore.focus({ preventScroll: true });
    if (!cells.has(selectedIcon)) choose("parent");
    else if (!activeOverlay && !document.activeElement?.closest?.(".button-color,.art-option")) preview();
  };
  for (const { button } of cells.values()) button.setAttribute("aria-pressed", "false");
  choose(slot);
  drawLibrary();
}

function toolSettings() {
  refreshPreferences = toolSettings;
  const body = openSheet("Tool options", false, "toolSettings");
  tabs("Tool options");
  const search = el("input", "guide-search");
  search.type = "search";
  search.placeholder = "Filter tools";
  search.setAttribute("aria-label", "Filter tool options");
  const listWrap = el("div");
  body.classList.add("has-guide-search");
  body.append(search, listWrap);
  function draw() {
    const q = search.value.trim().toLowerCase(),
      frag = document.createDocumentFragment();
    for (const category of categories) {
      const matches = ordered().filter(
        (tool) =>
          tool.category === category &&
          tool.id !== "textMotion" &&
          (!q || matchesQuery((buttonTitle(tool) + " " + tool.category + " " + tool.help).toLowerCase(), q)),
      );
      if (!matches.length) continue;
      const list = el("div", "options-list");
      for (const t of matches) {
        const item = button("", () => t.saved ? iconEditor(t.id) : options(t));
        item.setAttribute("aria-label", "Options for " + buttonTitle(t));
        const customized = Object.keys(S.params[t.id] || {}).length > 0;
        const starred = S.favorites.includes(t.id);
        item.append(slotIcon(t.id, t.icon), el("span", "opt-title", buttonTitle(t)));
        if (customized) {
          const dot = el("span", "opt-dot");
          dot.title = "Custom defaults saved";
          item.append(dot);
        }
        if (starred) item.append(icon("star"));
        list.append(item);
      }
      frag.append(el("h3", "section-label", category), list);
    }
    if (!frag.childElementCount) frag.append(el("p", "hint", "No matching tools."));
    listWrap.replaceChildren(frag);
  }
  search.oninput = draw;
  search.onkeydown = (e) => {
    if (e.key === "Escape" && search.value) {
      e.preventDefault();
      e.stopPropagation();
      search.value = "";
      draw();
    }
  };
  draw();
}
function parameterControls(body, t, onRedraw) {
  const textMotionHidden = t.id.startsWith("textMove") && ToolState.param(t, t.params.find((f) => f.key === "motion")) === 0;
  const revealExitHidden = t.id === "textReveal" && ToolState.param(t, t.params.find((f) => f.key === "exit")) === 0;
  for (const p of t.params || []) {
    if (t.id === "transitionShifter") continue;
    const unit = t.params.find((field) => field.key === "travelUnit");
    if (unit && ((p.key === "travelPercent" && !ToolState.param(t, unit)) || (p.key === "travel" && ToolState.param(t, unit)))) continue;
    if (textMotionHidden && ["travelUnit", "travel", "travelPercent"].includes(p.key)) continue;
    if (revealExitHidden && p.key === "outFrames") continue;
    if (t.id === "align" && p.key === "operation") continue;
    const change = (v) => {
      remember(t.id, p, v);
      if (p.key === "travelUnit" || p.key === "motion" || p.key === "exit") onRedraw(p.key);
      render();
    };
    let ctrl;
    if (p.type === "switch") {
      ctrl = switchControl(body, p.title, ToolState.param(t, p) === 1, (on) => change(on ? 1 : 0));
    } else if (p.type === "select" || (p.choices && p.choices.length > 5)) {
      ctrl = dropdown(body, p.title, p.choices, ToolState.param(t, p), change, {
        swatches: t.id === "sourceComp" && p.key === "label" ? aeLabelColors : undefined,
      });
    } else if (p.choices) {
      ctrl = choices(body, p.title, t.id === "align" && p.key === "reference" ? ["Comp", "Sel"] : p.choices, ToolState.param(t, p), change);
    } else {
      ctrl = slider(body, p.title, p.min, p.railMax || p.max, ToolState.param(t, p), change, p.displayScale, p.default, false, {
        hardMax: p.max,
        unit: p.unit,
      });
    }
    const holder = ctrl?.wrap || ctrl?.row;
    if (holder) holder.dataset.paramKey = p.key;
  }
}
function animationDefaults(index = 0, focusSelector = "") {
  const inPlace = !$("sheet").hidden && $("sheet").dataset.view === "animation";
  const scroll = inPlace ? $("sheetBody").scrollTop : 0;
  refreshPreferences = () => animationDefaults(index);
  const body = openSheet("Animation defaults", inPlace, "animation");
  tabs("Animation");
  const ids = ["textMoveIn", "textMoveOut", "textMoveBoth"],
    safeIndex = Math.max(0, Math.min(ids.length - 1, index)),
    t = byId.get(ids[safeIndex]);
  const defaultsChoice = choices(body, "Defaults for new animations", ["Move In", "Move Out", "Move In + Out"], safeIndex, (i) =>
    animationDefaults(i, '[data-pref-section="animDefaults"] [aria-checked="true"]'),
  );
  defaultsChoice.group.dataset.prefSection = "animDefaults";
  const distance = ToolState.param(t, t.params.find((p) => p.key === "travelUnit")) ? "travelPercent" : "travel";
  const groups = [
    ["Timing", ["unit", "frames", "delay"]],
    ["Movement", ["motion", "variant", "travelUnit", distance]],
  ];
  for (const [title, keys] of groups) {
    const section = el("section", "pref-section");
    section.append(el("h3", "section-label", title));
    body.append(section);
    for (const key of keys) {
      const param = t.params.find((p) => p.key === key),
        current = ToolState.param(t, param);
      if ((key === "side" || key === "variant" || key === distance || key === "travelUnit") && ToolState.param(t, t.params.find((p) => p.key === "motion")) === 0)
        continue;
      const update = (value) => {
        remember(t.id, param, value);
        if (key === "motion" || key === "travelUnit") {
          animationDefaults(
            index,
            '[data-pref-key="' + key + '"] [role="radio"][aria-checked="true"], [data-pref-key="' + key + '"] [role="switch"]',
          );
        }
      };
      const row = el("div");
      row.dataset.prefKey = key;
      section.append(row);
      if (param.type === "switch") switchControl(row, param.title, current === 1, (on) => update(on ? 1 : 0));
      else if (param.choices) choices(row, param.title, param.choices, current, update);
      else
        slider(row, param.title, param.min, param.railMax || param.max, current, update, param.displayScale, param.default, false, {
          hardMax: param.max,
          unit: param.unit,
        });
      if (key === "frames") row.append(el("p", "hint", "0 uses two seconds at the composition frame rate."));
    }
  }
  const resetBar = el("div", "actions-bar");
  const resetBtn = button("Reset these defaults", () => {
    ToolState.resetTool(t.id, "default");
    persist();
    animationDefaults(index, '[data-pref-action="resetAnim"]');
  });
  resetBtn.dataset.prefAction = "resetAnim";
  resetBar.append(resetBtn);
  if (ToolState.hasUserDefault()) {
    const factoryBtn = button("Factory defaults", () => {
      ToolState.resetTool(t.id, "factory");
      persist();
      animationDefaults(index, '[data-pref-action="factoryAnim"]');
    });
    factoryBtn.dataset.prefAction = "factoryAnim";
    resetBar.append(factoryBtn);
  }
  body.append(resetBar);
  $("sheetBody").scrollTop = scroll;
  if (inPlace) ensureSheetFocus(focusSelector ? body.querySelector(focusSelector) : null);
}
function options(t, opts = {}, focusSelector = "") {
  const inPlace = !$("sheet").hidden && $("sheetTitle").textContent === t.title;
  const scroll = inPlace ? $("sheetBody").scrollTop : 0;
  refreshPreferences = () => options(t, opts);
  const body = openSheet(t.title, inPlace);
  if (!opts.quick) tabs("Tool options");
  body.append(el("p", "hint", t.help));
  parameterControls(body, t, (key) =>
    options(
      t,
      opts,
      key
        ? '[data-param-key="' + key + '"] [role="radio"][aria-checked="true"], [data-param-key="' + key + '"] [role="switch"], [data-param-key="' + key + '"] .select-trigger'
        : "",
    ),
  );
  switchControl(body, "Favorite", S.favorites.includes(t.id), () => {
    toggle(S.favorites, t.id);
    persist();
    render();
  });
  const bar = el("div", "actions-bar");
  if (!SettingsWindow.child && t.id !== "align" && t.id !== "anchor") {
    bar.append(
      button(
        "Run " + t.title,
        async () => {
          const ok = await execute(t);
          if (ok && opts.quick) closeSheet();
        },
        "primary",
      ),
    );
  }
  if (opts.quick) {
    bar.append(
      button("Customize icon", () => (A.detachedSettings ? SettingsWindow.open("icons/" + t.id) : iconEditor(t.id))),
    );
  } else {
    bar.append(button("Back to tools", toolSettings));
  }
  if (t.params?.length) {
    const resetBtn = button("Reset tool defaults", () => {
      ToolState.resetTool(t.id, "default");
      persist();
      options(t, opts, '[data-pref-action="resetTool"]');
    });
    resetBtn.dataset.prefAction = "resetTool";
    bar.append(resetBtn);
    if (ToolState.hasUserDefault()) {
      const factoryBtn = button("Factory defaults", () => {
        ToolState.resetTool(t.id, "factory");
        persist();
        options(t, opts, '[data-pref-action="factoryTool"]');
      });
      factoryBtn.dataset.prefAction = "factoryTool";
      bar.append(factoryBtn);
    }
  }
  body.append(bar);
  $("sheetBody").scrollTop = scroll;
  if (inPlace) ensureSheetFocus(focusSelector ? body.querySelector(focusSelector) : null);
}
function settings(statusText = "", focusSelector = "") {
  const inPlace = !$("sheet").hidden && $("sheet").dataset.view === "settings";
  const scroll = inPlace ? $("sheetBody").scrollTop : 0;
  refreshPreferences = () => settings();
  const body = openSheet(uiLabel("Settings · Appearance"), inPlace, "settings");
  tabs("Appearance");
  const grid=el("div","settings-cards");
  function card(title,glyph,where=grid) {
    const group=el("section","settings-card");
    const heading=el("h3","card-title");
    heading.append(icon(glyph),el("span","",title));
    group.append(heading);where.append(group);
    return group;
  }
  const themeCard=card(uiLabel("Theme & icons"),"palette");
  const layoutCard=card(uiLabel("Button layout"),"layout-grid");
  const typeCard=card(uiLabel("Text & size"),"type");
  const behaviorCard=card(uiLabel("Panel behavior"),"settings-2");
  const snapshotCard=card(uiLabel("Snapshot"),"copy");
  const left=el("div","settings-stack"), right=el("div","settings-stack");
  left.append(themeCard,typeCard,snapshotCard);
  right.append(layoutCard,behaviorCard);
  grid.append(left,right);
  const actions = el("div", "actions-bar copy-settings"),
    result = el("span", "sub", typeof statusText === "string" ? statusText : ""),
    saveBadge = el("span", "save-badge");
  result.setAttribute("role", "status");
  saveBadge.setAttribute("role", "status");
  onSaveStatus = (kind, text) => {
    saveBadge.textContent = text || "";
    saveBadge.dataset.state = kind || "";
  };
  const importBtn = button(uiLabel("Import settings"), () => openImportSettings(actions, result));
  importBtn.dataset.prefAction = "importSettings";
  const saveDefaultBtn = button(uiLabel("Save as default"), () => {
    flushAppearanceSave();
    ToolState.saveUserDefault(PRODUCT_VERSION);
    settings(uiLabel("Current settings saved as your default."), '[data-pref-action="saveDefault"]');
  });
  saveDefaultBtn.dataset.prefAction = "saveDefault";
  const pasteButton=button(uiLabel("Paste snapshot"), async () => {
    try {
      if(!navigator.clipboard?.readText) throw Error("Paste settings JSON below.");
      const raw=await navigator.clipboard.readText();
      if(!actions.isConnected) return;
      ToolState.parseSettingsSnapshot(raw);
      flushAppearanceSave();
      ToolState.importSettings(raw);
      reconcileLibrary(DockIcons.saved);
      appearance();render();
      const err=persist();
      settings(err || uiLabel("Settings imported."),'[data-pref-action="pasteSnapshot"]');
    } catch (e) {
      if (!actions.querySelector(".import-box")) openImportSettings(actions,result);
      result.textContent="Paste settings JSON below or choose a file.";
    }
  });
  pasteButton.dataset.prefAction="pasteSnapshot";
  actions.append(
    button(uiLabel("Copy settings"), () => copySettings(actions, result), "primary"),
    pasteButton,
    importBtn,
    saveDefaultBtn,
    button(uiLabel("Export JSON"), () => {
      flushAppearanceSave();
      const text = JSON.stringify(ToolState.exportSnapshot(PRODUCT_VERSION), null, 2);
      result.classList.remove("is-error");
      result.textContent = saveTextFile("ae-tools-settings.json", text);
    }),
    saveBadge,
    result,
  );
  snapshotCard.append(actions);
  body.append(grid);
  switchControl(behaviorCard, uiLabel("Open Settings in a separate window"), A.detachedSettings, (v) => change("detachedSettings", v));

  function change(k, v, immediate = true) {
    A[k] = v;
    if (k === "tile") A.height = v;
    appearance();
    updateDensityUI?.();
    if (immediate) {
      cancelAppearanceSave();
      const err = persist();
      onSaveStatus?.(err ? "error" : "saved", err || uiLabel("Saved"));
    } else {
      scheduleAppearanceSave();
    }
  }
  const lang=choices(themeCard,uiLabel("Settings language"),["English","Русский"],A.language==="ru"?1:0,i=>{
    change("language",i?"ru":"en");
    settings("", '[data-pref-key="language"] [aria-checked="true"]');
  });
  lang.wrap.dataset.prefKey="language";
  const live=el("div","appearance-live"),row=el("div","appearance-strip");
  live.id="appearance-live";
  for(const id of ["parent","sequence","expressionReplace"]){
    const sample=el("span");sample.dataset.sample=id;sample.title=buttonTitle(byId.get(id));row.append(sample);
  }
  live.append(el("span","sub",uiLabel("Live preview")),row,el("output"));
  layoutCard.append(live);
  appearance();
  const themeChoice = choices(
    themeCard,
    uiLabel("Color scheme"),
    ["Dark", "Light", "System"].map(uiLabel),
    ["Dark", "Light", "System"].indexOf(A.theme),
    (i) => {
      change("theme", ["Dark", "Light", "System"][i]);
      settings("", '[data-pref-key="theme"] [aria-checked="true"]');
    },
  );
  themeChoice.wrap.dataset.prefKey = "theme";
  const palette = el("details", "palette-controls");
  palette.append(el("summary", "", uiLabel("Colors · ") + uiLabel(activePalette())));
  const colorLabels = {
    bg: uiLabel("Background"),
    surface: uiLabel("Buttons"),
    raised: uiLabel("Hover and selection"),
    edge: uiLabel("Borders"),
    fg: uiLabel("Icons and text"),
    sub: uiLabel("Secondary text"),
    muted: uiLabel("Muted text"),
    accent: uiLabel("Accent"),
  };
  const colorRows = [];
  for (const [key, label] of Object.entries(colorLabels)) {
    const colors = () => (key === "accent" ? A : A.palettes[activePalette()]);
    const defHex = () => (key === "accent" ? ToolState.defaults.accent : ToolState.palettes[activePalette()][key]);
    const rowCtrl = colorControl(palette, {
      label,
      resetLabel: "icon",
      neutralCheck: key !== "accent",
      getValue: () => colors()[key],
      defaultValue: defHex(),
      onChange(nextHex, commitNow) {
        if (!nextHex || (colors()[key] === nextHex && !(commitNow && appearanceDirty))) return;
        colors()[key] = nextHex;
        appearance();
        if (commitNow) {
          cancelAppearanceSave();
          const err = persist();
          onSaveStatus?.(err ? "error" : "saved", err || uiLabel("Saved"));
        } else {
          scheduleAppearanceSave();
        }
      },
    });
    colorRows.push(rowCtrl);
  }
  const resetPaletteBtn = button(uiLabel("Reset palette"), () => {
    cancelAppearanceSave();
    Object.assign(A.palettes[activePalette()], ToolState.palettes[activePalette()]);
    A.accent = ToolState.defaults.accent;
    appearance();
    persist();
    settings("", ".palette-controls summary");
  });
  resetPaletteBtn.dataset.prefAction = "resetPalette";
  palette.append(resetPaletteBtn);
  choices(themeCard, uiLabel("Dock icon style"), ["Line","Frosted"].map(uiLabel), A.iconStyle==="Frosted"?1:0, (i)=>{
    change("iconStyle",i?"Frosted":"Line");render();
  });
  themeCard.append(palette);
  switchControl(layoutCard, uiLabel("Fit tools to panel size"), A.autoFit, (v) => change("autoFit", v));
  const presetNames = ["Compact", "Comfortable"];
  const presetWrap = el("div", "density-row");
  let presetCustomTag = el("span", "custom-pill", uiLabel("Custom"));
  const presetGroup = choices(
    presetWrap,
    uiLabel("Density preset"),
    presetNames.map(uiLabel),
    presetNames.indexOf(ToolState.densityPreset(A)),
    (i) => {
      cancelAppearanceSave();
      Object.assign(A, ToolState.densityPresets[presetNames[i]]);
      appearance();
      persist();
      for (const [k, ctrl] of Object.entries(sliderCtrls)) ctrl.setValue(A[k]);
      updateDensityUI();
    },
  );
  presetGroup.group.append(presetCustomTag);
  layoutCard.append(presetWrap);
  function updateDensityUI() {
    const currentPreset = ToolState.densityPreset(A);
    presetGroup.setValue(presetNames.indexOf(currentPreset));
    presetCustomTag.hidden = currentPreset !== "Custom";
  }
  updateDensityUI();

  const labels = {
    tile: uiLabel("Button size"),
    gap: uiLabel("Grid gap"),
    round: uiLabel("Corner radius"),
    icon: uiLabel("Icon size"),
    font: uiLabel("Text size"),
  };
  const sliderCtrls = {};
  for (const k of Object.keys(labels)) {
    sliderCtrls[k] = slider(
      ["icon","font"].includes(k)?typeCard:layoutCard,
      labels[k] + " (px)",
      ToolState.bounds[k][0],
      ToolState.bounds[k][1],
      A[k],
      (v) => change(k, v, true),
      1,
      ToolState.defaultAppearanceValue(k),
      true,
      {
        hardMin: ToolState.hardBounds[k][0],
        hardMax: ToolState.hardBounds[k][1],
        unit: "px",
        onPreview: (v) => change(k, v, false),
        onCommit: () => flushAppearanceSave(),
        onCancel: () => cancelAppearanceSave(),
        isDirty: () => appearanceDirty,
      },
    );
  }
  choices(
    typeCard,
    uiLabel("Typeface"),
    ["System", "Arial", "Mono"].map(uiLabel),
    ["System", "Arial", "Mono"].indexOf(A.family),
    (i) => change("family", ["System", "Arial", "Mono"][i]),
  );
  switchControl(behaviorCard, uiLabel("Interface motion"), A.motion, (v) => change("motion", v));
  behaviorCard.append(el("p","hint",uiLabel("Double-click a slider to reset it. Type a value to extend its range.")));
  const shortcuts=el("div","shortcut-row");
  shortcuts.append(el("kbd","","Ctrl K"),el("span","",uiLabel("Search commands and saved tags")));
  behaviorCard.append(shortcuts);
  const bar = el("div", "actions-bar");
  const hasSavedDefault = ToolState.hasUserDefault();
  if (hasSavedDefault) {
    const resetMyBtn = button(uiLabel("Reset to my default"), () => {
      cancelAppearanceSave();
      ToolState.resetAppearance("default");
      appearance();
      render();
      persist();
      settings("Restored saved default appearance.", '[data-pref-action="resetMyDefault"]');
    });
    resetMyBtn.dataset.prefAction = "resetMyDefault";
    const factoryBtn = button(uiLabel("Factory defaults"), () => {
      cancelAppearanceSave();
      ToolState.resetAppearance("factory");
      appearance();
      render();
      persist();
      settings("Restored factory appearance.", '[data-pref-action="factoryDefaults"]');
    });
    factoryBtn.dataset.prefAction = "factoryDefaults";
    const clearBtn = button(uiLabel("Clear saved default"), () => {
      ToolState.clearUserDefault();
      settings("Cleared saved default profile.", '[data-pref-action="resetAppearance"]');
    });
    clearBtn.dataset.prefAction = "clearDefault";
    bar.append(resetMyBtn, factoryBtn, clearBtn);
  } else {
    const resetAppBtn = button(uiLabel("Reset appearance"), () => {
      cancelAppearanceSave();
      ToolState.resetAppearance("factory");
      appearance();
      render();
      persist();
      settings("", '[data-pref-action="resetAppearance"]');
    });
    resetAppBtn.dataset.prefAction = "resetAppearance";
    bar.append(resetAppBtn);
  }
  bar.append(button(uiLabel("Diagnostics"), () => diagnostics(false)));
  behaviorCard.append(bar);
  body.append(el("p","settings-credit",PRODUCT_LABEL + " · Made by Nasaat"));
  $("sheetBody").scrollTop = scroll;
  if (inPlace) ensureSheetFocus(focusSelector ? body.querySelector(focusSelector) : null);
}
function layout(focusId, focusAction, focusSelector = "") {
  const inPlace = !$("sheet").hidden && $("sheetTitle").textContent === "Customize layout";
  const scroll = inPlace ? $("sheetBody").scrollTop : 0;
  refreshPreferences = () => layout();
  const body = openSheet("Customize layout", inPlace);
  tabs("Layout");
  const presets = ToolState.listPresets();
  const activePreset = ToolState.presetById(S.activePreset);
  const presetBar = el("div", "preset-bar");
  const presetIdx = Math.max(0, presets.findIndex((p) => p.id === activePreset.id));
  dropdown(
    presetBar,
    "Workflow preset",
    presets.map((p) => p.name),
    presetIdx,
    (idx) => {
      const next = presets[idx];
      if (!next) return;
      S.activePreset = next.id;
      persist();
      render();
      layout(undefined, undefined, ".preset-bar .select-trigger");
    },
  );
  let saveOpen = false;
  const saveRow = el("div", "preset-save-row");
  saveRow.hidden = true;
  const saveInput = el("input", "field");
  saveInput.type = "text";
  saveInput.maxLength = 40;
  saveInput.placeholder = "Preset name (e.g. Title Rig)";
  saveInput.setAttribute("aria-label", "New preset name");
  const presetMsg = el("p", "hint");
  presetMsg.setAttribute("role", "status");
  function doSavePreset() {
    const visibleIds = ordered()
      .filter((t) => !S.hidden.includes(t.id) && (!activePreset.ids || activePreset.ids.includes(t.id)))
      .map((t) => t.id);
    try {
      ToolState.savePreset(saveInput.value, visibleIds);
      persist();
      render();
      layout(undefined, undefined, ".preset-bar .select-trigger");
    } catch (e) {
      presetMsg.textContent = e.message;
      presetMsg.classList.add("is-error");
      saveInput.focus();
    }
  }
  function cancelSavePreset() {
    saveOpen = false;
    saveRow.hidden = true;
    presetMsg.textContent = "";
    body.querySelector('[data-pref-action="savePreset"]')?.focus({ preventScroll: true });
  }
  saveInput.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      doSavePreset();
    }
  };
  saveRow.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancelSavePreset();
    }
  };
  saveRow.append(
    saveInput,
    button("Save", doSavePreset, "primary"),
    button("Cancel", cancelSavePreset),
  );
  const topBar = el("div", "actions-bar layout-bar");
  const savePresetBtn = button("Save preset…", () => {
    saveOpen = !saveOpen;
    saveRow.hidden = !saveOpen;
    presetMsg.textContent = "";
    presetMsg.classList.remove("is-error");
    if (saveOpen) saveInput.focus();
  });
  savePresetBtn.dataset.prefAction = "savePreset";
  topBar.append(savePresetBtn);
  if (activePreset.custom) {
    topBar.append(
      button("Delete preset", () => {
        ToolState.deletePreset(activePreset.id);
        persist();
        render();
        layout(undefined, undefined, ".preset-bar .select-trigger");
      }),
    );
  }
  const resetLayoutBtn = button("Reset layout", () => {
    ToolState.resetLayout("default");
    persist();
    render();
    layout(undefined, undefined, '[data-pref-action="resetLayout"]');
  });
  resetLayoutBtn.dataset.prefAction = "resetLayout";
  topBar.append(resetLayoutBtn);
  if (ToolState.hasUserDefault()) {
    const factoryLayoutBtn = button("Factory layout", () => {
      ToolState.resetLayout("factory");
      persist();
      render();
      layout(undefined, undefined, '[data-pref-action="factoryLayout"]');
    });
    factoryLayoutBtn.dataset.prefAction = "factoryLayout";
    topBar.append(factoryLayoutBtn);
  }
  let dragged = null;
  function move(id, target) {
    const tools = ordered();
    const source=tools.find(t=>t.id===id),destination=tools.find(t=>t.id===target);
    if (id===target || !source || !destination || source.category!==destination.category) return;
    S.order=[...new Set([...S.order,...tools.map(t=>t.id)])];
    const pos = S.order.indexOf(target);
    S.order.splice(S.order.indexOf(id), 1);
    S.order.splice(pos, 0, id);
    persist();
    render();
    layout(id, focusAction);
  }
  const frag = document.createDocumentFragment();
  frag.append(presetBar, saveRow, presetMsg, topBar);
  for (const category of categories) {
    const group = ordered().filter((t) => t.category === category);
    frag.append(el("h3", "section-label", category));
    group.forEach((t, i) => {
      const row = el("div", "layout-row");
      row.draggable = true;
      row.dataset.layoutId = t.id;
      row.ondragstart = () => {
        dragged = t.id;
        row.classList.add("dragging");
      };
      row.ondragend = () => {
        row.classList.remove("dragging");
        body.querySelectorAll(".layout-row.drag-over").forEach((n) => n.classList.remove("drag-over"));
      };
      row.ondragover = (e) => {
        if (!dragged || dragged === t.id || ordered().find(tool=>tool.id===dragged)?.category !== t.category) return;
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
      identity.title = buttonTitle(t);
      identity.setAttribute("role", "img");
      identity.setAttribute("aria-label", buttonTitle(t));
      identity.append(slotIcon(t.id, t.icon));
      const name = el("span", "tool-identity");
      name.append(identity, el("span", "tool-title-text", buttonTitle(t)));
      row.append(name, buttons);
      function control(action, glyph, fn, on, disabled = false) {
        const b = glyphButton(glyph, action + " · " + buttonTitle(t), fn);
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
        if (key === "wide" && (t.id === "align" || t.id === "anchor")) continue;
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
  } else if (inPlace) {
    ensureSheetFocus(focusSelector ? body.querySelector(focusSelector) : null);
  }
}
function diagnosticReportText() {
  const activePreset = ToolState.presetById(S.activePreset);
  const comp = dom.compositionInfo?.textContent || "No active composition";
  const overrides = [];
  for (const t of CATALOG) {
    const entry = S.params[t.id];
    if (!entry) continue;
    for (const p of t.params || []) {
      if (Object.hasOwn(entry, p.key) && entry[p.key] !== p.default) {
        overrides.push(t.id + "." + p.key + "=" + entry[p.key]);
      }
    }
  }
  const lines = [
    "AE Tools " + PRODUCT_VERSION,
    "Host: " + host,
    "Comp: " + comp,
    "State: " +
      A.theme +
      " (" +
      activePalette() +
      ") · " +
      A.tile +
      " px (" +
      ToolState.densityPreset(A) +
      ") · Auto-fit " +
      (A.autoFit ? "on" : "off") +
      " · Detached " +
      (A.detachedSettings ? "on" : "off") +
      " · Preset: " +
      activePreset.name +
      " · User default: " +
      (ToolState.hasUserDefault() ? "yes" : "no") +
      " · Saved buttons: " +
      DockIcons.saved.length,
    "Overrides: " +
      (overrides.length
        ? overrides.slice(0, 20).join(", ") + (overrides.length > 20 ? " (+" + (overrides.length - 20) + " more)" : "")
        : "none"),
  ];
  if (lastCommand) lines.push("Last command: " + lastCommand.id + (lastCommand.summary ? " (" + lastCommand.summary + ")" : ""));
  if (ToolState.error) lines.push("Settings: " + ToolState.error);
  if (logs.length) lines.push("Logs:\n" + logs.join("\n"));
  return lines.join("\n");
}
function diagnostics(error) {
  const body = openSheet(error ? "Command details" : "Diagnostics");
  if (error) body.append(el("p", "hint", statusMessage));
  const report = diagnosticReportText();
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
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch (e) {}
      if (copied) {
        ack.textContent = "Copied.";
      } else if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(report)
          .then(() => {
            ack.textContent = "Copied.";
          })
          .catch(() => {
            ack.textContent = "Select and copy the report.";
          });
      } else {
        ack.textContent = "Select and copy the report.";
      }
    }),
    button("Save TXT", () => {
      try {
        const fs = window.cep?.fs;
        if (fs) {
          const file = fs.showSaveDialogEx("Save diagnostic report", "", "txt".split(","), "AE-Tools-diagnostics.txt");
          if (file.err || !file.data) return;
          const written = fs.writeFile(file.data, report);
          ack.textContent = written.err ? "Save failed (" + written.err + ")." : "Saved.";
        } else {
          const a = el("a");
          const url = URL.createObjectURL(new Blob([report], { type: "text/plain" }));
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
dom.favorites.onclick = (e) => {
  if (e.altKey) {
    e.preventDefault();
    openPresetMenu(dom.favorites);
    return;
  }
  favoritesOnly = !favoritesOnly;
  render();
};
dom.settings.onclick = () => (A.detachedSettings ? SettingsWindow.open("settings") : settings());
dom.layout.onclick = () => layout();
dom.close.append(icon("x"));
dom.close.onclick = closeSheet;
dom.search.oninput = render;
dom.search.onkeydown = (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (!dom.sheet.hidden) return;
  if (e.key === "ArrowDown") {
    const first = dom.groups.querySelector("button:not(:disabled), input:not(:disabled)");
    if (first) {
      e.preventDefault();
      first.focus();
    }
  } else if (e.key === "Enter" && dom.search.value.trim()) {
    const q = dom.search.value.trim();
    if (q.startsWith(">")) {
      const firstCmd = dom.groups.querySelector(".command-item:not(:disabled)");
      if (firstCmd) {
        e.preventDefault();
        if (e.altKey && firstCmd._tool) openQuickTool(firstCmd._tool);
        else firstCmd.click();
      }
      return;
    }
    if (e.altKey) {
      const firstTile = dom.groups.querySelector(".tile[data-id]");
      const tool =
        firstTile &&
        (byId.get(firstTile.dataset.id) || DockIcons.saved.find((s) => s.id === firstTile.dataset.id));
      if (tool) {
        e.preventDefault();
        openQuickTool(tool);
        return;
      }
    }
    const firstRun = dom.groups.querySelector(".run:not(:disabled)");
    if (firstRun) {
      e.preventDefault();
      firstRun.click();
    } else {
      const firstControl = dom.groups.querySelector("button:not(:disabled)");
      if (firstControl) {
        e.preventDefault();
        firstControl.focus();
      }
    }
  }
};
dom.groups.onkeydown = (e) => {
  if (!dom.sheet.hidden || e.target.closest(".align-refs")) return;
  const cmdList = dom.groups.querySelector(".command-list");
  if (cmdList && e.key === "Enter" && e.altKey && e.target._tool) {
    e.preventDefault();
    openQuickTool(e.target._tool);
    return;
  }
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
  if (cmdList) {
    const cmds = [...cmdList.querySelectorAll(".command-item:not(:disabled)")];
    const idx = cmds.indexOf(e.target);
    if (idx < 0) return;
    e.preventDefault();
    if (e.key === "ArrowDown") cmds[(idx + 1) % cmds.length]?.focus();
    else if (e.key === "ArrowUp") (idx === 0 ? dom.search : cmds[idx - 1])?.focus();
    else if (e.key === "Home") cmds[0]?.focus();
    else if (e.key === "End") cmds[cmds.length - 1]?.focus();
    return;
  }
  const items = [...dom.groups.querySelectorAll("button:not(:disabled)")];
  const idx = items.indexOf(e.target);
  if (idx < 0) return;
  const anchorGrid = e.target.closest(".anchor-block");
  if (anchorGrid) {
    const pts = [...anchorGrid.querySelectorAll("button:not(:disabled)")];
    const k = pts.indexOf(e.target);
    if (k >= 0 && pts.length === 9) {
      const col = k % 3,
        row = Math.floor(k / 3);
      if (e.key === "ArrowRight" && col < 2) {
        e.preventDefault();
        pts[k + 1].focus();
        return;
      }
      if (e.key === "ArrowLeft" && col > 0) {
        e.preventDefault();
        pts[k - 1].focus();
        return;
      }
      if (e.key === "ArrowDown" && row < 2) {
        e.preventDefault();
        pts[k + 3].focus();
        return;
      }
      if (e.key === "ArrowUp" && row > 0) {
        e.preventDefault();
        pts[k - 3].focus();
        return;
      }
    }
  }
  e.preventDefault();
  if (e.key === "Home") {
    items[0]?.focus();
    return;
  }
  if (e.key === "End") {
    items[items.length - 1]?.focus();
    return;
  }
  if (e.key === "ArrowRight") {
    items[(idx + 1) % items.length]?.focus();
    return;
  }
  if (e.key === "ArrowLeft") {
    if (idx > 0) items[idx - 1].focus();
    else dom.search.focus();
    return;
  }
  const cur = e.target.getBoundingClientRect();
  const curX = cur.left + cur.width / 2,
    curY = cur.top + cur.height / 2;
  const down = e.key === "ArrowDown";
  const candidates = items
    .filter((n) => n !== e.target)
    .map((n) => {
      const r = n.getBoundingClientRect();
      return { n, x: r.left + r.width / 2, y: r.top + r.height / 2, dy: r.top + r.height / 2 - curY };
    })
    .filter((c) => (down ? c.dy > 8 : c.dy < -8))
    .sort((a, b) => Math.abs(a.dy) - Math.abs(b.dy) || Math.abs(a.x - curX) - Math.abs(b.x - curX));
  if (!candidates.length) {
    if (!down) dom.search.focus();
    return;
  }
  const bestRowY = candidates[0].y;
  const rowMatch = candidates
    .filter((c) => Math.abs(c.y - bestRowY) <= 10)
    .sort((a, b) => Math.abs(a.x - curX) - Math.abs(b.x - curX));
  (rowMatch[0] || candidates[0]).n.focus();
};
dom.report.onclick = () => diagnostics(false);
document.addEventListener("contextmenu", (e) => {
  const slot = e.target.closest("[data-icon-slot]")?.dataset.iconSlot;
  if (slot && DockIcons.targets.has(slot) && dom.sheet.hidden) {
    e.preventDefault();
    if (A.detachedSettings) SettingsWindow.open("icons/" + slot);
    else iconEditor(slot);
  }
});
const searchIcon = icon("search");
searchIcon.dataset.icon = "search";
document.querySelector("[data-icon=search]").replaceWith(searchIcon);
document.addEventListener("keydown", (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (!dom.sheet.hidden && !activeOverlay && libraryKeys) {
    libraryKeys(e);
    if (e.defaultPrevented) return;
  }
  if (e.key === "Escape") {
    if (activeOverlay) {
      e.preventDefault();
      closeOverlays(true);
      return;
    }
    if (!dom.sheet.hidden) closeSheet();
    else if (dom.search.value) {
      dom.search.value = "";
      render();
    }
  }
  if (
    !SettingsWindow.child &&
    !activeOverlay &&
    dom.sheet.hidden &&
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    !e.shiftKey &&
    !e.repeat &&
    e.code === "KeyK"
  ) {
    e.preventDefault();
    if (!dom.search.value.trim().startsWith(">")) {
      dom.search.value = ">";
      render();
    }
    dom.search.focus();
    const len = dom.search.value.length;
    dom.search.setSelectionRange?.(len, len);
    return;
  }
  if (
    !SettingsWindow.child &&
    !activeOverlay &&
    dom.sheet.hidden &&
    e.altKey &&
    e.shiftKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    e.code === "KeyR"
  ) {
    e.preventDefault();
    repeatLastCommand();
    return;
  }
  if (
    !SettingsWindow.child &&
    !activeOverlay &&
    dom.sheet.hidden &&
    (e.code === "Slash" && e.shiftKey) &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")
  ) {
    e.preventDefault();
    if (A.detachedSettings) SettingsWindow.open("guide");
    else guide();
    return;
  }
  if (
    !SettingsWindow.child &&
    !activeOverlay &&
    (e.code === "Slash" && !e.shiftKey) &&
    dom.sheet.hidden &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")
  ) {
    e.preventDefault();
    dom.search.focus();
  }
  const visibleControl = (n) => n.getClientRects().length > 0 && !n.closest("[hidden]");
  if (e.key === "Tab" && activeOverlay?.trapFocus && activeOverlay.element) {
    const controls = [
      ...activeOverlay.element.querySelectorAll(
        'button:not(:disabled):not([tabindex="-1"]),input:not(:disabled):not([hidden]),[tabindex]:not([tabindex="-1"])',
      ),
    ].filter(visibleControl);
    if (controls.length) {
      const first = controls[0],
        last = controls[controls.length - 1];
      if (!activeOverlay.element.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    return;
  }
  if (e.key === "Tab" && !dom.sheet.hidden && !activeOverlay) {
    const controls = [
      ...dom.sheet.querySelectorAll(
        'button:not(:disabled):not([tabindex="-1"]),input:not(:disabled):not([hidden]),select:not(:disabled),textarea:not(:disabled),summary,[tabindex]:not([tabindex="-1"])',
      ),
    ].filter(visibleControl);
    if (!controls.length) return;
    const first = controls[0],
      last = controls[controls.length - 1];
    if (!dom.sheet.contains(document.activeElement)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});
lightScheme.addEventListener("change", appearance);
let boardObserver = null,
  contextTimer = 0;
if (!SettingsWindow.child) {
  boardObserver = new ResizeObserver(scheduleFitBoard);
  boardObserver.observe(dom.workspace);
}
appearance();
render();
if (SettingsWindow.child) {
  document.title = "AE Tools Settings";
  document.body.classList.add("settings-window");
  openSheet("Settings").append(el("p", "sub", "Connecting to the dock…"));
}
SettingsWindow.init(
  (rebuild = true) => {
    $("settingsError")?.remove();
    appearance();
    if (rebuild) render();
  },
  (view) => {
    $("settingsError")?.remove();
    if (view.startsWith("icons/") && DockIcons.targets.has(view.slice(6))) iconEditor(view.slice(6));
    else if (view.startsWith("tool/") && byId.has(view.slice(5))) options(byId.get(view.slice(5)));
    else if (view === "layout") layout();
    else if (view === "guide") guide();
    else if (view === "library") {
      if (refreshIconTargets) refreshIconTargets();
      else if (dom.sheetTitle.textContent==="Customize layout" && !dom.sheetBody.contains(document.activeElement)) layout();
    }
    else if (view === "refresh") refreshPreferences();
    else settings();
  },
  (msg) => {
    setStatus(msg, "error");
    if (SettingsWindow.child) {
      let status = $("settingsError");
      if (!status) {
        status = el("p", "hint");
        status.id = "settingsError";
        status.setAttribute("role", "alert");
        dom.sheet.prepend(status);
      }
      status.textContent = msg;
    }
  },
);
let contextPending = false,
  contextSignature = "",
  contextError = "";
function logContextFailure(command, error) {
  const text = command + " " + error.message;
  if (text !== contextError) {
    addLog(command, [], error.message);
    contextError = text;
  }
}
let listGeneration = 0;
async function refreshSavedButtons() {
  const generation=++listGeneration;
  let rows;
  try {
    rows = await AEBridge.run("savedButtonList", [2,1], "", { timeoutMs: 150000 });
  } catch (error) {
    if (generation !== listGeneration) return;
    if (DockIcons.libraryLocation.error !== error.message) {
      contextSignature = "";
      const info = { ...DockIcons.libraryLocation, error: error.message };
      try {
        const [path, standard] = await AEBridge.run("savedLibraryInfo");
        if (path && standard) Object.assign(info, {path, standard});
      } catch { /* Reset stays available even if the preference file is damaged. */ }
      if (generation !== listGeneration) return;
      DockIcons.setSaved([], info);
      render();
      SettingsWindow.sync();
      if (!dom.sheet.hidden) refreshIconTargets?.();
    }
    throw error;
  }
  if (generation!==listGeneration) return;
  const extended = rows[0] === "library-v2", width = extended ? 6 : 5, offset = extended ? 3 : 0;
  if ((rows.length - offset) % width) throw Error("Incomplete saved button list.");
  const signature=JSON.stringify(rows);
  if (signature===contextSignature) return;
  const saved=[];
  for (let i=offset;i<rows.length;i+=width) {
    const [id,kind,legacy,title,tags,metadata]=rows.slice(i,i+width);
    if (id==="warning") { logContextFailure("Migration", Error(title));continue; }
    if (!DockIcons.globalId.test(id) || !["layers","effects"].includes(kind)) throw Error("Invalid saved button.");
    const badges = SavedLibrary.badges(kind, metadata);
    saved.push({id,title,kind,legacy,tags,badges,stack:SavedLibrary.stack(metadata),category:"Saved buttons",help:"Insert at playhead "+title+" "+tags+" "+badges.join(" "),
      icon:kind==="effects"?"sliders-horizontal":"layers-2",saved:[id]});
  }
  contextSignature=signature;
  if (extended && DockIcons.libraryLocation.path && DockIcons.libraryLocation.path !== rows[1] &&
      lastCommand?.id.startsWith("saved.")) lastCommand = null;
  DockIcons.setSaved(saved, extended ? { path: rows[1], standard: rows[2] } : {});
  if (reconcileLibrary(saved)) persist();
  render();
  SettingsWindow.sync();
  if (!dom.sheet.hidden) {
    if (refreshIconTargets) refreshIconTargets();
    else if (dom.sheetTitle.textContent==="Customize layout" && !dom.sheetBody.contains(document.activeElement)) layout();
  }
}
let libraryQueue = Promise.resolve(), libraryPending = 0;
SettingsWindow.onLibrary((command,args)=>{
  libraryPending++;
  const job = libraryQueue.then(() => runLibraryCommand(command,args));
  libraryQueue = job.catch(() => {}).finally(() => { libraryPending--; });
  return job;
});
async function runLibraryCommand(command,args) {
  const reply=await AEBridge.run(command,args,"",{timeoutMs:150000});
  if (command==="savedDelete") {
    if (ToolState.remapSaved(args[0],null)) persist();
    if (lastCommand?.id===args[0]) lastCommand=null;
  }
  if (!["savedExport","savedLibraryInfo","savedExportPack"].includes(command) && reply[0] !== "Cancelled.") {
    try { await refreshSavedButtons(); }
    catch (error) { throw Error(reply[0] + " Refresh failed. " + error.message); }
  }
  return reply;
}
async function refreshDockContext() {
  if (contextPending || libraryPending || busy || document.hidden || SettingsWindow.child || !AEBridge.available) return;
  contextPending = true;
  try {
    const [width, height, fps] = await AEBridge.run("compositionInfo");
    const info = dom.compositionInfo,
      rate = Number(fps);
    const nextInfo =
      Number(width) > 0 && Number(height) > 0 && rate > 0
        ? width + " × " + height + " · " + Number(rate.toFixed(3)) + " fps"
        : "No active composition";
    if (info.textContent !== nextInfo) info.textContent = nextInfo;
    if (info.title) info.title = "";
  } catch (e) {
    dom.compositionInfo.title = e.message;
    logContextFailure("compositionInfo", e);
  }
  try {
    await refreshSavedButtons();
  } catch (e) {
    logContextFailure("savedButtonList", e);
  } finally {
    contextPending = false;
  }
}
if (!SettingsWindow.child && AEBridge.available) {
  refreshDockContext();
  contextTimer = setInterval(refreshDockContext, 1800);
  window.addEventListener("focus", refreshDockContext);
  document.addEventListener("visibilitychange", refreshDockContext);
}
window.addEventListener(
  "pagehide",
  () => {
    closeOverlays(false);
    flushAppearanceSave();
    clearMotionWatch();
    cancelFitBoard();
    if (contextTimer) {
      clearInterval(contextTimer);
      contextTimer = 0;
    }
    boardObserver?.disconnect();
    lightScheme.removeEventListener("change", appearance);
    window.removeEventListener("focus", refreshDockContext);
    document.removeEventListener("visibilitychange", refreshDockContext);
  },
  { once: true },
);
if (SettingsWindow.child) {
  /* Preferences never require a host command. */
} else if (!AEBridge.available) setStatus("Browser preview · After Effects offline");
else
  AEBridge.run("ping")
    .then((fields) => {
      host = "After Effects " + fields[1] + " · build " + fields[2] + " · " + fields[3];
      setStatus(ToolState.error || "", ToolState.error ? "error" : "online");
    })
    .catch((e) => {
      addLog("ping", [], e.message);
      setStatus(e.message, "error");
    });
