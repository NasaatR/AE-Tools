const fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path"),
  os = require("node:os");
const code = fs.readFileSync("build/panel/host.jsx", "utf8");
const roots = new Set();
function cleanup() {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}
if (process.env.NODE_TEST_CONTEXT) require("node:test").after(cleanup);
else process.once("exit", cleanup);

class Property {
  constructor(match, value = 0) {
    Object.assign(this, { matchName: match, name: match, value, keys: [], expression: "", expressionEnabled: false });
  }
  get isTimeVarying() {
    return this.numKeys > 0 || this.expressionEnabled;
  }
  get numKeys() {
    return this.keys.length;
  }
  get propertyIndex() {
    return this.parentProperty.children.indexOf(this) + 1;
  }
  setValue(value) {
    if (this.keys.length) throw Error("animated");
    this.value = value;
  }
  setValueAtTime(time, value) {
    const old = this.keys.find((k) => k.time === time);
    if (old) old.value = value;
    else this.keys.push({ value, time });
    this.keys.sort((a, b) => a.time - b.time);
  }
  removeKey(i) {
    this.keys.splice(i - 1, 1);
  }
  valueAtTime() {
    return this.value;
  }
  keyValue(i) {
    return this.keys[i - 1].value;
  }
  keyTime(i) {
    return this.keys[i - 1].time;
  }
  keyInInterpolationType(i) {
    return this.keys[i - 1].inType ?? 1;
  }
  keyOutInterpolationType(i) {
    return this.keys[i - 1].outType ?? 1;
  }
  keyInTemporalEase(i) {
    return this.keys[i - 1].easeIn || [{ speed: 10, influence: 35 }];
  }
  keyOutTemporalEase(i) {
    return this.keys[i - 1].easeOut || [{ speed: 15, influence: 45 }];
  }
  setTemporalEaseAtKey(i, easeIn, easeOut) {
    Object.assign(this.keys[i - 1], { easeIn, easeOut });
  }
  setInterpolationTypeAtKey(i, inType, outType) {
    Object.assign(this.keys[i - 1], { inType, outType });
  }
}
for (const [name, field] of Object.entries({
  TemporalAutoBezier: "auto",
  TemporalContinuous: "smooth",
  SpatialAutoBezier: "autoSpatial",
  SpatialContinuous: "smoothSpatial",
  Roving: "roving",
  Label: "label",
})) {
  Property.prototype["key" + name] = function (i) {
    return this.keys[i - 1][field] ?? (field === "label" ? 0 : false);
  };
  Property.prototype["set" + name + "AtKey"] = function (i, v) {
    this.keys[i - 1][field] = v;
  };
}
Property.prototype.keyInSpatialTangent = function (i) {
  return this.keys[i - 1].input || [0, 0];
};
Property.prototype.keyOutSpatialTangent = function (i) {
  return this.keys[i - 1].output || [0, 0];
};
Property.prototype.setSpatialTangentsAtKey = function (i, input, output) {
  Object.assign(this.keys[i - 1], { input, output });
};
class Group {
  constructor(match, children = [], dynamic = false) {
    this.matchName = this.name = match;
    this.children = children;
    this.propertyType = dynamic ? 2 : 3;
    children.forEach((p) => (p.parentProperty = this));
  }
  get propertyIndex() {
    return this.parentProperty?.children.indexOf(this) + 1;
  }
  get numProperties() {
    return this.children.length;
  }
  property(n) {
    return typeof n === "number" ? this.children[n - 1] : this.children.find((v) => v.matchName === n);
  }
  canAddProperty() {
    return true;
  }
  addProperty(name) {
    if (this.fail) throw Error("AE rejected " + name);
    let p;
    if (name === "ADBE Mask Atom") p = new Group(name, [new Property("ADBE Mask Shape")]);
    else if (name === "ADBE Vector Group") p = new Group(name, [new Group("ADBE Vectors Group", [], true)]);
    else if (name === "ADBE Vector Shape - Group") p = new Group(name, [new Property("ADBE Vector Shape")]);
    else if (name === "ADBE Vector Graphic - Fill") p = new Group(name, [new Property("ADBE Vector Fill Color")]);
    else p = new Group(name, [new Property(name + "-0001")]);
    this.children.push(p);
    p.parentProperty = this;
    p.enabled = true;
    p.canSetEnabled = true;
    p.remove = () => this.children.splice(this.children.indexOf(p), 1);
    Object.defineProperty(p, "value", {
      get() {
        return p.children[0].value;
      },
    });
    return p;
  }
}
class TextDocument {
  constructor(text = "") {
    this.text = text;
    this.font = "Arial";
    this.fontSize = 32;
    this.chars = {};
  }
  characterRange(i, end) {
    if (end === i + 1) return (this.chars[i] ||= { fontSize: this.fontSize });
    return new Proxy(
      {},
      {
        set: (_, k, v) => {
          for (let j = i; j < end; j++) this.characterRange(j, j + 1)[k] = v;
          return true;
        },
      },
    );
  }
}
class Shape {}
class MarkerValue {
  constructor(comment) {
    this.comment = comment;
  }
  getParameters() {
    return this.params || {};
  }
  setParameters(v) {
    this.params = v;
  }
}
class KeyframeEase {
  constructor(speed, influence) {
    Object.assign(this, { speed, influence });
  }
}
class ImportOptions {
  constructor(file) {
    this.file = file;
  }
}
function studio(directory) {
  const root = directory || fs.mkdtempSync(path.join(os.tmpdir(), "aetools-"));
  roots.add(root);
  let serial = 0;
  const items = [],
    faults = {},
    disk = path.join(root, "Nasaat", "AE Tools", "saved-buttons");
  class Folder {
    constructor(name) {
      this.fsName = path.normalize(name);
    }
    get exists() {
      return fs.existsSync(this.fsName);
    }
    create() {
      fs.mkdirSync(this.fsName);
      return true;
    }
    getFiles() {
      return fs.readdirSync(this.fsName);
    }
    static selectDialog() {
      return faults.folder ? new Folder(faults.folder) : null;
    }
  }
  Folder.userData = new Folder(root);
  class File {
    constructor(name) {
      this.fsName = path.normalize(name);
    }
    get name() {
      return path.basename(this.fsName);
    }
    get length() {
      return fs.statSync(this.fsName).size;
    }
    get exists() {
      return fs.existsSync(this.fsName);
    }
    open(mode) {
      this.mode = mode;
      if (mode === "w" && faults.readOnly && this.fsName.startsWith(faults.readOnly)) return false;
      return mode === "w" || this.exists;
    }
    close() {
      return true;
    }
    read() {
      faults.onRead?.(this.fsName);
      return fs.readFileSync(this.fsName, "utf8");
    }
    write(s) {
      fs.writeFileSync(this.fsName, s);
      return true;
    }
    remove() {
      fs.unlinkSync(this.fsName);
      return true;
    }
    rename(name) {
      if (faults.beforeRename) faults.beforeRename(name, this.fsName);
      if (faults.rename === name && this.fsName.endsWith(".tmp")) return false;
      const next = path.join(path.dirname(this.fsName), name);
      fs.renameSync(this.fsName, next);
      this.fsName = next;
      return true;
    }
  }
  File.openDialog = File.saveDialog = () => new File(path.join(root, "exchange.json"));
  class CompItem {
    constructor(name) {
      Object.assign(this, {
        id: ++serial,
        name,
        stack: [],
        width: 1920,
        height: 1080,
        frameRate: 25,
        pixelAspect: 1,
        duration: 12,
        time: 6,
      });
      items.push(this);
    }
    get layers() {
      const make = (name, type) => new Layer(this, name, 0, type);
      return {
        addNull: () => make("Null", "null"),
        addShape: () => make("Shape", "shape"),
        addCamera: (n) => make(n, "camera"),
        addLight: (n) => make(n, "light"),
        addText: () => make("Text", "text"),
        addBoxText: (b) => {
          const l = make("Text", "text");
          Object.assign(l.doc, { boxText: true, boxTextSize: b });
          return l;
        },
        addSolid: (color, name, width, height, pixelAspect) =>
          Object.assign(make(name, "solid"), { source: { mainSource: { color }, width, height, pixelAspect, name } }),
        add: (source) => Object.assign(make(source.name, "av"), { source }),
      };
    }
    get frameDuration() {
      return 1 / this.frameRate;
    }
    get selectedLayers() {
      return this.stack.filter((l) => l.selected);
    }
    get numLayers() {
      return this.stack.length;
    }
    layer(i) {
      return this.stack[i - 1];
    }
    openInViewer() {
      return { setActive: () => true };
    }
    remove() {
      items.splice(items.indexOf(this), 1);
    }
  }
  class Layer {
    constructor(comp, name, start = 0, type = "shape") {
      Object.assign(this, {
        id: ++serial,
        name,
        comp,
        startTime: start,
        stretch: 100,
        selected: true,
        locked: false,
        nullLayer: type === "null",
        matchName:
          {
            shape: "ADBE Vector Layer",
            text: "ADBE Text Layer",
            camera: "ADBE Camera Layer",
            light: "ADBE Light Layer",
          }[type] || "ADBE AV Layer",
      });
      this.fx = new Group("ADBE Effect Parade", [], true);
      this.effects = this.fx.children;
      const props = {
        "ADBE Position": [0, 0],
        "ADBE Scale": [100, 100],
        "ADBE Rotate Z": 0,
        "ADBE Anchor Point": [0, 0],
      };
      this.transform = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, new Property(k, v)]));
      this.transform["ADBE Position"].isSpatial = true;
      this.groups = [
        this.fx,
        new Group("ADBE Transform Group", Object.values(this.transform)),
        new Group("ADBE Mask Parade", [], true),
        new Property("ADBE Marker"),
      ];
      const position = this.transform["ADBE Position"];
      position.isSeparationLeader = true;
      position.getSeparationFollower = (i) => position.followers?.[i];
      Object.defineProperty(position, "dimensionsSeparated", {
        get: () => !!position.followers,
        set: (v) => {
          const tr = position.parentProperty;
          if (!v && position.followers) {
            tr.children.splice(1, position.followers.length);
            delete position.followers;
          }
          if (!v || position.followers) return;
          position.followers = [0, 1].map((i) =>
            Object.assign(new Property("ADBE Position_" + i), { parentProperty: tr, isSeparationFollower: true }),
          );
          tr.children.splice(1, 0, ...position.followers);
        },
      });
      if (faults.separated) position.dimensionsSeparated = true;
      if (type === "text") {
        this.doc = new TextDocument();
        this.groups.push(new Group("ADBE Text Properties", [new Property("ADBE Text Document", this.doc)]));
      }
      if (type === "shape") this.groups.push(new Group("ADBE Root Vectors Group", [], true));
      this.styles = new Group("ADBE Layer Styles");
      this.styles.canAddProperty = () => false;
      if (!faults.lazyStyles) this.groups.push(this.styles);
      comp.stack.unshift(this);
    }
    get index() {
      return this.comp.stack.indexOf(this) + 1;
    }
    get inPoint() {
      return this.first ?? this.startTime + 1;
    }
    set inPoint(v) {
      this.first = v;
    }
    get outPoint() {
      return this.last ?? this.startTime + 4;
    }
    set outPoint(v) {
      this.last = v;
    }
    get selectedProperties() {
      return this.effects.filter((e) => e.selected);
    }
    property(n) {
      return this.groups.find((g) => g.matchName === n);
    }
    sourceRectAtTime() {
      const live = this.transform["ADBE Anchor Point"].expressionEnabled;
      return { left: 0, top: 0, width: live ? this.comp.width : 1280, height: live ? this.comp.height : 720 };
    }
    moveAfter(other) {
      this.remove();
      this.comp.stack.splice(this.comp.stack.indexOf(other) + 1, 0, this);
    }
    setParentWithJump(p) {
      this.parent = p;
    }
    setTrackMatte(m, t) {
      this.trackMatteLayer = m;
      this.trackMatteType = t;
    }
    add(name, val) {
      const f = this.fx.addProperty(name);
      f.property(1).setValue(val);
      return f;
    }
    remove() {
      this.comp.stack.splice(this.comp.stack.indexOf(this), 1);
    }
  }
  const project = {
    revision: 1,
    item: (i) => items[i - 1],
    itemByID: (id) => items.find((x) => x.id === id),
    get numItems() {
      return items.length;
    },
    items: {
      addComp: (name, width, height, pixelAspect, duration, frameRate) =>
        Object.assign(new CompItem(name), { width, height, pixelAspect, duration, frameRate }),
    },
    importFile(options) {
      const item = { file: options.file, name: options.file.name, remove: () => items.splice(items.indexOf(item), 1) };
      items.push(item);
      return item;
    },
  };
  const app = {
    project,
    beginUndoGroup() {},
    endUndoGroup() {
      project.revision++;
    },
    executeCommand(id) {
      throw Error("Unexpected menu command " + id);
    },
  };
  const api = vm.runInNewContext(code + "\nAETools;", {
    app,
    CompItem,
    Folder,
    File,
    TextDocument,
    MarkerValue,
    Shape,
    KeyframeEase,
    ImportOptions,
    PropertyType: { PROPERTY: 1, INDEXED_GROUP: 2 },
    PropertyValueType: { LAYER_INDEX: 17, CUSTOM_VALUE: 18 },
    ViewerType: { VIEWER_COMPOSITION: 1 },
    JSON: undefined,
    eval: undefined,
  });
  const run = (cmd, args = []) => api.run(cmd, args.join(",")).split("|").map(decodeURIComponent);
  const comp = (project.activeItem = new CompItem("Source"));
  return {
    root,
    disk,
    File,
    Layer,
    CompItem,
    app,
    comp,
    project,
    items,
    run,
    faults,
    context: () => run("compositionInfo"),
    handle: () => [run("savedButtonList")[1]],
    setFailure: (l) => {
      l.fx.fail = true;
    },
  };
}
module.exports = { studio, Property, Group, MarkerValue, Shape };
