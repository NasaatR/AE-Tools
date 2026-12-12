window.ToolState = (() => {
  const key = "com.nasaat.aetools.preferences.v1";
  const userDefaultsKey = "com.nasaat.aetools.userDefaults.v1";
  const palettes = {
    Dark: { bg: "#191919", surface: "#212121", raised: "#363636", edge: "#404040", fg: "#d6d6d6", sub: "#616161", muted: "#959595" },
    Light: { bg: "#f1f1f1", surface: "#fcfcfc", raised: "#e6e6e6", edge: "#c9c9c9", fg: "#242424", sub: "#535353", muted: "#686868" },
  };
  const defaults = {
    theme: "Dark",
    language: "en",
    iconStyle: "Line",
    autoFit: true,
    detachedSettings: true,
    accent: "#dedede",
    tile: 16,
    height: 16,
    gap: 4,
    round: 6,
    font: 12,
    icon: 9,
    motion: true,
    family: "System",
  };
  // Comfortable slider rail intervals vs genuine layout/DOM limits for exact numeric entry.
  const bounds = {
    tile: [12, 160],
    height: [12, 160],
    gap: [0, 32],
    round: [0, 40],
    font: [8, 32],
    icon: [6, 72],
  };
  const hardBounds = {
    tile: [12, Number.MAX_SAFE_INTEGER],
    height: [12, Number.MAX_SAFE_INTEGER],
    gap: [0, Number.MAX_SAFE_INTEGER],
    round: [0, Number.MAX_SAFE_INTEGER],
    font: [6, Number.MAX_SAFE_INTEGER],
    icon: [4, Number.MAX_SAFE_INTEGER],
  };
  const densityPresets = {
    Compact: { tile: defaults.tile, height: defaults.height, gap: defaults.gap },
    Comfortable: { tile: 48, height: 48, gap: 7 },
  };
  const builtinPresets = [
    { id: "all", name: "All tools", ids: null },
    {
      id: "text-motion",
      name: "Text & Motion",
      ids: ["textMoveIn", "textMoveOut", "textMoveBoth", "textReveal", "textMotion", "removeMotion", "transitionShifter"],
    },
    {
      id: "timeline-cut",
      name: "Timeline & Cut",
      ids: ["trimKeys", "trimBelow", "trimAbove", "workArea", "sequence", "freezeLastFrame", "reverseKeys", "transitionShifter"],
    },
    {
      id: "layers-comp",
      name: "Layers & Comp",
      ids: ["anchor", "align", "parent", "sourceComp", "trimComp", "folders", "sortItems"],
    },
  ];
  const initial = () => ({
    version: 1,
    layoutVersion: 4,
    appearance: { ...defaults, palettes: { Dark: { ...palettes.Dark }, Light: { ...palettes.Light } } },
    order: CATALOG.map((t) => t.id),
    hidden: [],
    wide: [],
    favorites: [],
    activePreset: "all",
    presets: {},
    params: {},
    revision: 0,
    iconOverrides: {},
    buttonColors: {},
    buttonNames: {},
  });
  let error = "",
    blocked = false;
  function read(raw) {
    try {
      const s = initial();
      if (raw === undefined) raw = localStorage.getItem(key);
      if (!raw) return s;
      const x = JSON.parse(raw);
      if (x.version !== 1) throw Error("Unsupported settings version.");
      const ids = new Set(s.order),
        list = (a) => [
          ...new Set((Array.isArray(a) ? a : []).filter((id) => ids.has(id) || DockIcons.savedId(id))),
        ];
      for (const k of ["hidden", "wide", "favorites"]) s[k] = list(x[k]);
      s.order = [...new Set([...list(x.order), ...s.order])];
      if (!list(x.order).includes("align")) {
        s.order.splice(s.order.indexOf("align"), 1);
        s.order.splice(s.order.indexOf("anchor") + 1, 0, "align");
      }
      s.revision = Number.isSafeInteger(x.revision) ? x.revision : 0;
      for (const [id, value] of Object.entries(x.iconOverrides || {})) {
        if (DockIcons.validSlot(id) && DockIcons.valid(value)) s.iconOverrides[id] = value;
      }
      for (const [id, entry] of Object.entries(x.buttonColors || {})) {
        if (!DockIcons.validSlot(id) || !entry) continue;
        for (const colorKey of ["ink", "fill"]) {
          if (typeof entry[colorKey] === "string" && /^#[0-9a-f]{6}$/i.test(entry[colorKey]))
            (s.buttonColors[id] ||= {})[colorKey] = entry[colorKey].toLowerCase();
        }
      }
      for (const [id, name] of Object.entries(x.buttonNames || {})) {
        if (DockIcons.savedId(id) && typeof name === "string" && name.trim())
          s.buttonNames[id] = name.trim().slice(0, 80);
      }
      const validPresetTool = (id) => ids.has(id) || DockIcons.savedId(id);
      if (x.presets && typeof x.presets === "object" && !Array.isArray(x.presets)) {
        for (const [pid, entry] of Object.entries(x.presets).slice(0, 16)) {
          if (!/^custom\.[a-z0-9-]+$/.test(pid) || !entry || typeof entry !== "object") continue;
          const pname = typeof entry.name === "string" ? entry.name.trim().slice(0, 40) : "";
          const pids = [...new Set((Array.isArray(entry.ids) ? entry.ids : []).filter(validPresetTool))];
          if (pname && pids.length) s.presets[pid] = { name: pname, ids: pids };
        }
      }
      if (typeof x.activePreset === "string" && (builtinPresets.some((p) => p.id === x.activePreset) || Object.hasOwn(s.presets, x.activePreset))) {
        s.activePreset = x.activePreset;
      }
      const a = x.appearance || {};
      if (["en","ru"].includes(a.language)) s.appearance.language=a.language;
      if (["Line", "Frosted"].includes(a.iconStyle)) s.appearance.iconStyle = a.iconStyle;
      for (const k of Object.keys(hardBounds))
        if (Number.isSafeInteger(a[k]))
          s.appearance[k] = Math.max(
            hardBounds[k][0],
            Math.min(hardBounds[k][1], a[k]),
          );
      if ((x.layoutVersion || 0)<4 && a.font===9) s.appearance.font=defaults.font;
      if (!x.layoutVersion || x.layoutVersion < 2) {
        if (a.tile === 132) s.appearance.tile = defaults.tile;
        if (a.height === 43) s.appearance.height = defaults.height;
      }
      for (const k of ["motion", "autoFit", "detachedSettings"])
        if (typeof a[k] === "boolean") s.appearance[k] = a[k];
      if (["Dark", "Light", "System"].includes(a.theme))
        s.appearance.theme = a.theme;
      if (["System", "Arial", "Mono"].includes(a.family))
        s.appearance.family = a.family;
      for (const theme of ["Dark", "Light"]) {
        for (const name of Object.keys(palettes[theme])) {
          const color = a.palettes?.[theme]?.[name];
          if (/^#[0-9a-f]{6}$/i.test(color)) s.appearance.palettes[theme][name] = color.toLowerCase();
        }
      }
      if (/^#[0-9a-f]{6}$/i.test(a.accent)) s.appearance.accent = a.accent.toLowerCase();
      if (!x.layoutVersion || x.layoutVersion < 3) {
        // Older versions stored a fully materialized appearance, including factory values.
        const old = { tile: 40, height: 36, gap: 5, icon: 18, font: 13, accent: "#e8bd84" };
        for (const [name, value] of Object.entries(old)) {
          if (s.appearance[name] === value) s.appearance[name] = defaults[name];
        }
      }
      if ((x.layoutVersion || 0)<4 && a.accent==="#00ff4c") s.appearance.accent=defaults.accent;
      for (const t of CATALOG)
        for (const p of t.params || []) {
          const v = x.params?.[t.id]?.[p.key];
          if (valid(p, v)) (s.params[t.id] ||= {})[p.key] = v;
        }
      for (const id of ["textMoveIn", "textMoveOut", "textMoveBoth"]) {
        const old = x.params?.[id];
        if (old && Number.isInteger(old.travel) && old.travelUnit === undefined) (s.params[id] ||= {}).travelUnit = 0;
      }
      const oldTarget = x.params?.align?.target;
      if (oldTarget !== undefined && x.params?.align?.reference === undefined)
        (s.params.align ||= {}).reference = oldTarget === 2 ? 1 : 0;
      return s;
    } catch (e) {
      error = "Settings could not be loaded: " + e.message;
      blocked = true;
      return initial();
    }
  }
  function valid(p, v) {
    return (
      Number.isInteger(v) &&
      v >= (p.min ?? 0) &&
      v <= (p.max ?? p.choices.length - 1)
    );
  }
  const data = read();
  function save() {
    try {
      if (blocked)
        throw Error(
          "Stored settings need review. This session retains your edits.",
        );
      const raw = localStorage.getItem(key),
        previous = raw ? JSON.parse(raw) : null;
      if ((previous?.revision ?? 0) !== data.revision)
        throw Error("Settings changed in another panel. Reopen to load them.");
      const next = { ...data, revision: data.revision + 1 };
      localStorage.setItem(key, JSON.stringify(next));
      data.revision = next.revision;
      error = "";
    } catch (e) {
      error = e.message;
    }
    return error;
  }
  function param(t, p) {
    return data.params[t.id]?.[p.key] ?? p.default;
  }
  function densityPreset(a = data.appearance) {
    for (const [name, values] of Object.entries(densityPresets)) {
      if (a.tile === values.tile && a.height === values.height && a.gap === values.gap) return name;
    }
    return "Custom";
  }
  function exportSnapshot(productVersion, { appearanceOnly = false } = {}) {
    const appearanceCopy = {
      ...data.appearance,
      palettes: {
        Dark: { ...data.appearance.palettes.Dark },
        Light: { ...data.appearance.palettes.Light },
      },
    };
    if (appearanceOnly) {
      return {
        format: "AE Tools settings",
        schema: 1,
        productVersion,
        scope: "appearance",
        appearance: appearanceCopy,
      };
    }
    const tools = {};
    for (const t of CATALOG.filter((t) => t.id !== "textMotion")) {
      tools[t.id] = Object.fromEntries((t.params || []).map((p) => [p.key, param(t, p)]));
    }
    const out = {
      format: "AE Tools settings",
      schema: 1,
      productVersion,
      appearance: appearanceCopy,
      layout: { order: [...data.order], hidden: [...data.hidden], wide: [...data.wide], favorites: [...data.favorites] },
      tools,
    };
    if (data.activePreset && data.activePreset !== "all") out.layout.preset = data.activePreset;
    if (Object.keys(data.presets).length) out.presets = JSON.parse(JSON.stringify(data.presets));
    if (Object.keys(data.iconOverrides).length) {
      out.icons = Object.fromEntries(
        Object.entries(data.iconOverrides).map(([slot, value]) => [slot, value.startsWith("data:") ? "custom image" : value]),
      );
    }
    if (Object.keys(data.buttonColors).length) out.buttonColors = JSON.parse(JSON.stringify(data.buttonColors));
    out.buttonNames = { ...data.buttonNames };
    return out;
  }
  function parseSettingsSnapshot(rawText, opts = {}) {
    const merge = opts?.mode === "merge";
    let parsed;
    try {
      parsed = JSON.parse(String(rawText || "").trim());
    } catch (e) {
      throw Error("Paste valid AE Tools settings JSON.");
    }
    if (!parsed || typeof parsed !== "object" || parsed.format !== "AE Tools settings" || parsed.schema !== 1) {
      throw Error("Unsupported settings format or schema.");
    }
    const appearanceOnly = parsed.scope === "appearance";
    const layout = !appearanceOnly && parsed.layout && typeof parsed.layout === "object" ? parsed.layout : {};
    const iconOverrides = merge ? { ...data.iconOverrides } : {};
    if (!appearanceOnly && parsed.icons && typeof parsed.icons === "object") {
      for (const [id, value] of Object.entries(parsed.icons)) {
        if (id === "__proto__" || !DockIcons.validSlot(id)) continue;
        if (value === "custom image") {
          if (data.iconOverrides[id]?.startsWith("data:")) iconOverrides[id] = data.iconOverrides[id];
          continue;
        }
        if (typeof value === "string" && !value.startsWith("data:") && DockIcons.valid(value)) {
          iconOverrides[id] = value;
        }
      }
    } else if (!merge) {
      for (const [id, value] of Object.entries(data.iconOverrides || {})) {
        if (appearanceOnly || value.startsWith("data:")) iconOverrides[id] = value;
      }
    }
    let nextAppearance = parsed.appearance && typeof parsed.appearance === "object" ? parsed.appearance : {};
    if (merge) {
      const mergedAppearance = {
        ...data.appearance,
        palettes: {
          Dark: { ...data.appearance.palettes.Dark },
          Light: { ...data.appearance.palettes.Light },
        },
      };
      for (const [k, v] of Object.entries(nextAppearance)) {
        if (k === "__proto__" || k === "palettes") continue;
        mergedAppearance[k] = v;
      }
      if (nextAppearance.palettes && typeof nextAppearance.palettes === "object") {
        for (const theme of ["Dark", "Light"]) {
          const incomingPalette = nextAppearance.palettes[theme];
          if (incomingPalette && typeof incomingPalette === "object") {
            Object.assign(mergedAppearance.palettes[theme], incomingPalette);
          }
        }
      }
      nextAppearance = mergedAppearance;
    }
    let nextParams = !appearanceOnly && parsed.tools && typeof parsed.tools === "object" ? parsed.tools : appearanceOnly ? data.params : {};
    if (merge && !appearanceOnly) {
      const mergedParams = JSON.parse(JSON.stringify(data.params || {}));
      if (parsed.tools && typeof parsed.tools === "object") {
        for (const t of CATALOG) {
          const incomingTool = Object.hasOwn(parsed.tools, t.id) ? parsed.tools[t.id] : null;
          if (!incomingTool || typeof incomingTool !== "object") continue;
          for (const p of t.params || []) {
            if (Object.hasOwn(incomingTool, p.key) && valid(p, incomingTool[p.key])) {
              (mergedParams[t.id] ||= {})[p.key] = incomingTool[p.key];
            }
          }
        }
      }
      nextParams = mergedParams;
    }
    let nextPresets = !appearanceOnly && parsed.presets && typeof parsed.presets === "object" ? parsed.presets : appearanceOnly ? data.presets : {};
    if (merge && !appearanceOnly) {
      const mergedPresets = JSON.parse(JSON.stringify(data.presets || {}));
      if (parsed.presets && typeof parsed.presets === "object") {
        for (const [pid, entry] of Object.entries(parsed.presets)) {
          if (pid === "__proto__" || pid === "constructor" || pid === "prototype") continue;
          mergedPresets[pid] = entry;
        }
      }
      nextPresets = mergedPresets;
    }
    let nextButtonColors = !appearanceOnly && parsed.buttonColors && typeof parsed.buttonColors === "object" ? parsed.buttonColors : appearanceOnly ? data.buttonColors : {};
    if (merge && !appearanceOnly) {
      const mergedColors = JSON.parse(JSON.stringify(data.buttonColors || {}));
      if (parsed.buttonColors && typeof parsed.buttonColors === "object") {
        for (const [id, entry] of Object.entries(parsed.buttonColors)) {
          if (id === "__proto__" || !DockIcons.validSlot(id) || !entry || typeof entry !== "object") continue;
          mergedColors[id] = { ...(mergedColors[id] || {}), ...entry };
        }
      }
      nextButtonColors = mergedColors;
    }
    const mergedFavorites = merge && !appearanceOnly
      ? [...data.favorites, ...(Array.isArray(layout.favorites) ? layout.favorites : [])]
      : !appearanceOnly && Array.isArray(layout.favorites)
        ? layout.favorites
        : appearanceOnly
          ? data.favorites
          : [];
    const snapshot = {
      version: 1,
      layoutVersion: 4,
      revision: data.revision,
      appearance: nextAppearance,
      order: !merge && !appearanceOnly && Array.isArray(layout.order) ? layout.order : data.order,
      hidden: !merge && !appearanceOnly && Array.isArray(layout.hidden) ? layout.hidden : merge || appearanceOnly ? data.hidden : [],
      wide: !merge && !appearanceOnly && Array.isArray(layout.wide) ? layout.wide : merge || appearanceOnly ? data.wide : [],
      favorites: mergedFavorites,
      activePreset:
        !appearanceOnly && typeof layout.preset === "string" && (!merge || layout.preset !== "all")
          ? layout.preset
          : appearanceOnly || merge
            ? data.activePreset
            : "all",
      presets: nextPresets,
      params: nextParams,
      iconOverrides,
      buttonColors: nextButtonColors,
      buttonNames: appearanceOnly ? data.buttonNames : {
        ...(merge || !Object.hasOwn(parsed, "buttonNames") ? data.buttonNames : {}),
        ...(parsed.buttonNames || {}),
      },
    };
    const next = read(JSON.stringify(snapshot));
    let appearanceChanges = Object.keys(defaults).filter((k) => next.appearance[k] !== data.appearance[k]).length;
    for (const theme of ["Dark", "Light"]) {
      for (const name of Object.keys(palettes[theme])) {
        if (next.appearance.palettes[theme][name] !== data.appearance.palettes[theme][name]) appearanceChanges++;
      }
    }
    const toolChanges = CATALOG.filter((t) =>
      (t.params || []).some((p) => (next.params[t.id]?.[p.key] ?? p.default) !== param(t, p)),
    ).length;
    const allPresetKeys = new Set([...Object.keys(data.presets || {}), ...Object.keys(next.presets || {})]);
    let presetChanges = next.activePreset !== data.activePreset ? 1 : 0;
    for (const k of allPresetKeys) {
      if (JSON.stringify(next.presets[k]) !== JSON.stringify(data.presets[k])) presetChanges++;
    }
    const layoutChanges = ["order", "hidden", "wide", "favorites"].filter(
      (k) => JSON.stringify(next[k]) !== JSON.stringify(data[k]),
    ).length;
    const allIconKeys = new Set([...Object.keys(data.iconOverrides || {}), ...Object.keys(next.iconOverrides || {})]);
    let iconChanges = 0;
    for (const k of allIconKeys) {
      if (next.iconOverrides[k] !== data.iconOverrides[k]) iconChanges++;
    }
    const allColorKeys = new Set([...Object.keys(data.buttonColors || {}), ...Object.keys(next.buttonColors || {})]);
    let colorChanges = 0;
    for (const k of allColorKeys) {
      if (JSON.stringify(next.buttonColors[k]) !== JSON.stringify(data.buttonColors[k])) colorChanges++;
    }
    const toolCount = Object.keys(next.params).length;
    const iconCount = Object.keys(parsed.icons || {}).length;
    return {
      parsed,
      next,
      appearanceOnly,
      mode: merge ? "merge" : "replace",
      summary: {
        theme: next.appearance.theme,
        tile: next.appearance.tile,
        appearanceChanges,
        toolChanges,
        presetChanges,
        layoutChanges,
        nameChanges: [...new Set([...Object.keys(data.buttonNames), ...Object.keys(next.buttonNames)])]
          .filter(id => data.buttonNames[id] !== next.buttonNames[id]).length,
        iconChanges,
        colorChanges,
        toolCount,
        iconCount,
        presetCount: Object.keys(next.presets).length,
      },
    };
  }
  function importSettings(rawText, opts = {}) {
    const { next } = parseSettingsSnapshot(rawText, opts);
    const appearance = data.appearance;
    Object.assign(appearance, next.appearance);
    Object.assign(data, next, { appearance });
  }
  function getUserDefault() {
    try {
      const raw = localStorage.getItem(userDefaultsKey);
      if (!raw) return null;
      return parseSettingsSnapshot(raw).next;
    } catch (e) {
      return null;
    }
  }
  function hasUserDefault() {
    return !!getUserDefault();
  }
  function saveUserDefault(productVersion, rawText) {
    let payload;
    if (rawText !== undefined) {
      const info = parseSettingsSnapshot(rawText);
      if (info.appearanceOnly) {
        const base = exportSnapshot(productVersion);
        payload = {
          ...base,
          productVersion: info.parsed.productVersion || productVersion,
          appearance: {
            ...info.next.appearance,
            palettes: {
              Dark: { ...info.next.appearance.palettes.Dark },
              Light: { ...info.next.appearance.palettes.Light },
            },
          },
        };
      } else {
        payload = info.parsed;
      }
    } else {
      payload = exportSnapshot(productVersion);
    }
    const portable = {
      ...payload,
      format: "AE Tools settings",
      schema: 1,
      productVersion: payload.productVersion || productVersion,
    };
    if (portable.icons) {
      for (const [id, value] of Object.entries(portable.icons)) {
        if (typeof value === "string" && value.startsWith("data:")) portable.icons[id] = "custom image";
      }
    }
    localStorage.setItem(userDefaultsKey, JSON.stringify(portable));
    return portable;
  }
  function clearUserDefault() {
    localStorage.removeItem(userDefaultsKey);
  }
  function resetAppearance(mode = "default") {
    const saved = mode === "default" ? getUserDefault() : null;
    if (saved) {
      Object.assign(data.appearance, saved.appearance, {
        palettes: {
          Dark: { ...saved.appearance.palettes.Dark },
          Light: { ...saved.appearance.palettes.Light },
        },
      });
      return "saved";
    }
    Object.assign(data.appearance, defaults, {
      palettes: { Dark: { ...palettes.Dark }, Light: { ...palettes.Light } },
    });
    return "factory";
  }
  function defaultAppearanceValue(k) {
    const saved = getUserDefault();
    return saved?.appearance?.[k] ?? defaults[k];
  }
  function listPresets() {
    return [
      ...builtinPresets.map((p) => ({ ...p, custom: false })),
      ...Object.entries(data.presets).map(([id, p]) => ({ id, name: p.name, ids: [...p.ids], custom: true })),
    ];
  }
  function presetById(id) {
    return listPresets().find((p) => p.id === id) || builtinPresets[0];
  }
  function savePreset(rawName, toolIds) {
    const name = String(rawName || "").trim().slice(0, 40);
    if (!name) throw Error("Enter a preset name.");
    const ids = [...new Set((toolIds || []).filter(id => CATALOG.some(t=>t.id===id) || DockIcons.savedId(id)))];
    if (!ids.length) throw Error("Show at least one tool before saving a preset.");
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "preset";
    const existing = Object.entries(data.presets).find(([, p]) => p.name.toLowerCase() === name.toLowerCase());
    let id = existing?.[0] || "custom." + slug;
    if (!existing && Object.keys(data.presets).length >= 16) throw Error("Preset limit reached (16 custom presets).");
    if (!existing && data.presets[id]) {
      let n = 2;
      while (data.presets["custom." + slug + "-" + n]) n++;
      id = "custom." + slug + "-" + n;
    }
    data.presets[id] = { name, ids };
    data.activePreset = id;
    return id;
  }
  function deletePreset(id) {
    if (!Object.hasOwn(data.presets, id)) return false;
    delete data.presets[id];
    if (data.activePreset === id) data.activePreset = "all";
    return true;
  }
  function resetLayout(mode = "default") {
    const saved = mode === "default" ? getUserDefault() : null;
    if (saved) {
      data.order = [...saved.order];
      data.hidden = [...saved.hidden];
      data.wide = [...saved.wide];
      data.activePreset = saved.activePreset || "all";
      return "saved";
    }
    data.order = CATALOG.map((t) => t.id);
    data.hidden = [];
    data.wide = [];
    data.activePreset = "all";
    return "factory";
  }
  function resetTool(id, mode = "default") {
    const saved = mode === "default" ? getUserDefault() : null;
    if (saved && saved.params[id]) {
      data.params[id] = { ...saved.params[id] };
      return "saved";
    }
    delete data.params[id];
    return "factory";
  }
  // Remap old item IDs even if a snapshot was imported after the library first loaded.
  function remapSaved(from,to) {
    if (!DockIcons.savedId(from) || (to && !DockIcons.globalId.test(to)) || from===to) return false;
    let changed=false;
    function remapList(obj,key) {
      if (!Array.isArray(obj[key]) || !obj[key].includes(from)) return;
      obj[key]=[...new Set(obj[key].map(id=>id===from?to:id).filter(Boolean))];
      changed=true;
    }
    function remapProfile(profile) {
      for (const key of ["order","favorites","hidden","wide"]) remapList(profile.layout || profile,key);
      for (const [id,p] of Object.entries(profile.presets || {})) {
        remapList(p,"ids");
        if (!p.ids?.length) {
          delete profile.presets[id];
          if (profile.activePreset===id) profile.activePreset="all";
          if (profile.layout?.preset===id) delete profile.layout.preset;
        }
      }
      for (const key of ["buttonNames","iconOverrides","icons","buttonColors"]) {
        const map=profile[key];
        if (!map || !Object.hasOwn(map,from)) continue;
        if (to && !Object.hasOwn(map,to)) map[to]=map[from];
        delete map[from];changed=true;
      }
    }
    remapProfile(data);
    try {
      const raw=localStorage.getItem(userDefaultsKey);
      if (raw?.includes(from)) {
        const profile=JSON.parse(raw);
        remapProfile(profile);
        localStorage.setItem(userDefaultsKey,JSON.stringify(profile));
      }
    } catch (e) { error="Unable to update saved defaults. "+e.message; }
    return changed;
  }
  return {
    data,
    remapSaved,
    adopt(snapshot) {
      const next = read(JSON.stringify(snapshot));
      const appearance = data.appearance;
      Object.assign(appearance, next.appearance);
      Object.assign(data, next, { appearance });
    },
    exportSnapshot,
    parseSettingsSnapshot,
    importSettings,
    getUserDefault,
    hasUserDefault,
    saveUserDefault,
    clearUserDefault,
    defaultAppearanceValue,
    listPresets,
    presetById,
    savePreset,
    deletePreset,
    resetAppearance,
    resetLayout,
    resetTool,
    densityPreset,
    densityPresets,
    defaults,
    palettes,
    bounds,
    hardBounds,
    valid,
    save,
    param,
    get error() {
      return error;
    },
  };
})();