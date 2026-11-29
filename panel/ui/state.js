window.ToolState = (() => {
  const key = "com.nasaat.aetools.preferences.v1";
  const userDefaultsKey = "com.nasaat.aetools.userDefaults.v1";
  const palettes = {
    Dark: { bg: "#191919", surface: "#212121", raised: "#363636", edge: "#404040", fg: "#d6d6d6", sub: "#616161", muted: "#959595" },
    Light: { bg: "#f1f1f1", surface: "#fcfcfc", raised: "#e6e6e6", edge: "#c9c9c9", fg: "#242424", sub: "#535353", muted: "#686868" },
  };
  const defaults = {
    theme: "Dark",
    iconStyle: "Line",
    autoFit: true,
    detachedSettings: true,
    accent: "#00ff4c",
    tile: 16,
    height: 16,
    gap: 4,
    round: 6,
    font: 9,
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
    tile: [12, 2000],
    height: [12, 2000],
    gap: [0, 512],
    round: [0, 512],
    font: [6, 256],
    icon: [4, 512],
  };
  const densityPresets = {
    Compact: { tile: defaults.tile, height: defaults.height, gap: defaults.gap },
    Comfortable: { tile: 48, height: 48, gap: 7 },
  };
  const initial = () => ({
    version: 1,
    layoutVersion: 3,
    appearance: { ...defaults, palettes: { Dark: { ...palettes.Dark }, Light: { ...palettes.Light } } },
    order: CATALOG.map((t) => t.id),
    hidden: [],
    wide: [],
    favorites: [],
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
          ...new Set((Array.isArray(a) ? a : []).filter((id) => ids.has(id))),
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
        if (id.startsWith("saved.") && DockIcons.validSlot(id) && typeof name === "string" && name.trim())
          s.buttonNames[id] = name.trim().slice(0, 80);
      }
      const a = x.appearance || {};
      if (["Line", "Frosted"].includes(a.iconStyle)) s.appearance.iconStyle = a.iconStyle;
      for (const k of Object.keys(hardBounds))
        if (Number.isInteger(a[k]))
          s.appearance[k] = Math.max(
            hardBounds[k][0],
            Math.min(hardBounds[k][1], a[k]),
          );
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
      for (const t of CATALOG)
        for (const p of t.params || []) {
          const v = x.params?.[t.id]?.[p.key];
          if (valid(p, v)) (s.params[t.id] ||= {})[p.key] = v;
        }
      for (const id of ["textMoveIn", "textMoveOut", "textMoveBoth", "autoFader"]) {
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
    if (Object.keys(data.iconOverrides).length) {
      out.icons = Object.fromEntries(
        Object.entries(data.iconOverrides).map(([slot, value]) => [slot, value.startsWith("data:") ? "custom image" : value]),
      );
    }
    if (Object.keys(data.buttonColors).length) out.buttonColors = JSON.parse(JSON.stringify(data.buttonColors));
    return out;
  }
  function parseSettingsSnapshot(rawText) {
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
    const iconOverrides = {};
    if (!appearanceOnly && parsed.icons && typeof parsed.icons === "object") {
      for (const [id, value] of Object.entries(parsed.icons)) {
        if (!DockIcons.validSlot(id)) continue;
        if (value === "custom image") {
          if (data.iconOverrides[id]?.startsWith("data:")) iconOverrides[id] = data.iconOverrides[id];
          continue;
        }
        if (typeof value === "string" && !value.startsWith("data:") && DockIcons.valid(value)) {
          iconOverrides[id] = value;
        }
      }
    } else {
      for (const [id, value] of Object.entries(data.iconOverrides || {})) {
        if (appearanceOnly || value.startsWith("data:")) iconOverrides[id] = value;
      }
    }
    const snapshot = {
      version: 1,
      layoutVersion: 3,
      revision: data.revision,
      appearance: parsed.appearance && typeof parsed.appearance === "object" ? parsed.appearance : {},
      order: !appearanceOnly && Array.isArray(layout.order) ? layout.order : data.order,
      hidden: !appearanceOnly && Array.isArray(layout.hidden) ? layout.hidden : appearanceOnly ? data.hidden : [],
      wide: !appearanceOnly && Array.isArray(layout.wide) ? layout.wide : appearanceOnly ? data.wide : [],
      favorites: !appearanceOnly && Array.isArray(layout.favorites) ? layout.favorites : appearanceOnly ? data.favorites : [],
      params: !appearanceOnly && parsed.tools && typeof parsed.tools === "object" ? parsed.tools : appearanceOnly ? data.params : {},
      iconOverrides,
      buttonColors: !appearanceOnly && parsed.buttonColors && typeof parsed.buttonColors === "object" ? parsed.buttonColors : appearanceOnly ? data.buttonColors : {},
      buttonNames: { ...data.buttonNames },
    };
    const next = read(JSON.stringify(snapshot));
    const appearanceChanges = Object.keys(defaults).filter((k) => next.appearance[k] !== data.appearance[k]).length;
    const toolCount = Object.keys(next.params).length;
    const iconCount = Object.keys(parsed.icons || {}).length;
    return {
      parsed,
      next,
      appearanceOnly,
      summary: {
        theme: next.appearance.theme,
        tile: next.appearance.tile,
        appearanceChanges,
        toolCount,
        iconCount,
      },
    };
  }
  function importSettings(rawText) {
    const { next } = parseSettingsSnapshot(rawText);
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
    const payload = rawText !== undefined ? parseSettingsSnapshot(rawText).parsed : exportSnapshot(productVersion);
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
  function resetLayout(mode = "default") {
    const saved = mode === "default" ? getUserDefault() : null;
    if (saved) {
      data.order = [...saved.order];
      data.hidden = [...saved.hidden];
      data.wide = [...saved.wide];
      return "saved";
    }
    data.order = CATALOG.map((t) => t.id);
    data.hidden = [];
    data.wide = [];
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
  return {
    data,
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