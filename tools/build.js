const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const acorn = require("acorn");

const root = path.resolve(__dirname, "..");
const dest = path.join(root, "build/panel");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

const es5Globals = new Set([
  "JSON", "Promise", "Set", "Map", "WeakMap", "WeakSet", "Symbol", "Reflect", "Proxy",
  "Intl", "ArrayBuffer", "DataView", "Int8Array", "Uint8Array", "Uint8ClampedArray",
  "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array",
  "BigInt", "globalThis", "console", "fetch", "URL", "TextEncoder", "TextDecoder",
  "AbortController", "queueMicrotask",
]);
const es5Methods = new Set([
  "forEach", "map", "filter", "reduce", "reduceRight", "every", "some", "find", "findIndex",
  "includes", "flat", "flatMap", "from", "isArray", "of", "at", "fill", "copyWithin",
  "keys", "values", "entries", "assign", "create", "defineProperty", "defineProperties",
  "freeze", "seal", "preventExtensions", "getOwnPropertyNames", "getOwnPropertyDescriptor",
  "getOwnPropertyDescriptors", "getPrototypeOf", "setPrototypeOf", "fromEntries", "hasOwn", "is",
  "trim", "trimStart", "trimEnd", "startsWith", "endsWith", "repeat", "padStart", "padEnd",
  "replaceAll", "codePointAt", "fromCodePoint", "raw", "bind",
  "isInteger", "isSafeInteger", "trunc", "sign", "cbrt", "hypot", "clz32",
]);
const es5StaticCalls = new Set([
  "Date.now", "Number.isFinite", "Number.isNaN", "Number.parseInt", "Number.parseFloat",
]);
const es3Reserved = new Set([
  "abstract", "boolean", "break", "byte", "case", "catch", "char", "class",
  "const", "continue", "debugger", "default", "delete", "do", "double", "else",
  "enum", "export", "extends", "final", "finally", "float", "for", "function",
  "goto", "if", "implements", "import", "in", "instanceof", "int", "interface",
  "long", "native", "new", "package", "private", "protected", "public", "return",
  "short", "static", "super", "switch", "synchronized", "this", "throw", "throws",
  "transient", "try", "typeof", "var", "void", "volatile", "while", "with",
]);

function checkES3(code, file) {
  let ast;
  try {
    ast = acorn.parse(code, {
      ecmaVersion: 3,
      sourceType: "script",
      allowReserved: "never",
      locations: true,
    });
  } catch (e) {
    throw new Error(file + ": " + e.message);
  }
  (function walk(node, parent, key) {
    if (!node || typeof node !== "object") return;
    if (node.type === "DebuggerStatement") {
      throw new Error(file + ":" + node.loc.start.line + ": Non-ES3 debugger statement");
    }
    if (node.type === "Property" && node.kind && node.kind !== "init") {
      throw new Error(file + ":" + node.loc.start.line + ": Non-ES3 property accessor " + node.kind);
    }
    if (node.type === "Identifier" && es3Reserved.has(node.name)) {
      throw new Error(file + ":" + node.loc.start.line + ": Reserved ES3 identifier " + node.name);
    }
    if (
      node.type === "Identifier" &&
      es5Globals.has(node.name) &&
      !(parent && parent.type === "MemberExpression" && !parent.computed && key === "property") &&
      !(parent && parent.type === "Property" && key === "key")
    ) {
      throw new Error(file + ":" + node.loc.start.line + ": Non-ES3 global " + node.name);
    }
    if (
      node.type === "CallExpression" &&
      node.callee &&
      node.callee.type === "MemberExpression" &&
      !node.callee.computed &&
      node.callee.property &&
      (es5Methods.has(node.callee.property.name) ||
        (node.callee.object &&
          node.callee.object.type === "Identifier" &&
          es5StaticCalls.has(node.callee.object.name + "." + node.callee.property.name)))
    ) {
      const prefix =
        node.callee.object && node.callee.object.type === "Identifier"
          ? node.callee.object.name + "."
          : ".";
      throw new Error(file + ":" + node.loc.start.line + ": Non-ES3 method " + prefix + node.callee.property.name + "()");
    }
    for (const prop of Object.keys(node)) {
      const child = node[prop];
      if (Array.isArray(child)) {
        for (const item of child) walk(item, node, prop);
      } else if (child && typeof child === "object" && child.type) {
        walk(child, node, prop);
      }
    }
  })(ast, null, null);
}
function build() {
  const pkg = JSON.parse(read("package.json"));
  const catalog = JSON.parse(read("panel/catalog.json"));
  const meta = {};
  for (const tool of catalog) {
    if (!/^[a-z][a-zA-Z0-9]*$/.test(tool.id) || Object.hasOwn(meta, tool.id))
      throw Error("Invalid ID " + tool.id);
    if (!fs.existsSync(path.join(root, "panel/icons", tool.icon + ".svg")))
      throw Error("Missing icon " + tool.icon);
    meta[tool.id] = {
      title: tool.title,
      params: (tool.params || []).filter(p=>!p.creationOnly).map((p) =>
        p.choices ? [0, p.choices.length - 1] : [p.min, p.max],
      ),
    };
  }
  // Check every JSX source independently, including future nested helpers.
  function verifyHost(dir) {
    for (const entry of fs.readdirSync(path.join(root,dir), {withFileTypes:true})) {
      const file=dir+"/"+entry.name;
      if(entry.isDirectory()) verifyHost(file);
      else if(file.endsWith(".jsx")) checkES3(read(file),file);
    }
  }
  verifyHost("host");
  const modules = fs
    .readdirSync(path.join(root, "host/modules"))
    .filter((x) => x.endsWith(".jsx"))
    .sort()
    .map((name) => read("host/modules/" + name))
    .join("\n");
  const expr = read("host/expressions/reveal.js");
  const curve = read("host/expressions/movement-curve.js");
  const move = curve + read("host/expressions/text-move.js");
  const fade = curve + read("host/expressions/auto-fader.js");
  for (const [file, expression] of Object.entries({move, fade, reveal: expr}))
    checkES3(expression, file + " expression");
  const jsx = read("host/core.jsx")
    .replace(
      "/* GENERATED_CATALOG */",
      () =>
        "var catalog = " +
        JSON.stringify(meta) +
        ";\nvar revealExpression = " +
        JSON.stringify(expr) +
        ";\nvar moveExpression = " +
        JSON.stringify(move) + ";\nvar fadeExpression = " + JSON.stringify(fade) +
        ";",
    )
    .replace("/* REGISTER_MODULES */", () => modules);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(path.join(root, "panel"), dest, { recursive: true });
  const settingsPage = read("panel/index.html")
    .replace("<title>AE Tools</title>", "<title>AE Tools Settings</title>")
    .replace("<body>", '<body class="settings-window">');
  fs.writeFileSync(path.join(dest, "settings.html"), settingsPage);
  fs.copyFileSync(path.join(root, "LICENSE"), path.join(dest, "LICENSE.txt"));
  fs.writeFileSync(path.join(dest, "host.jsx"), "\uFEFF" + jsx);
  // Trusted, shipped vector assets. Reuse one SVG symbol per icon in the document.
  const icons = {};
  for (const file of fs.readdirSync(path.join(root,"panel/icons")).filter(x=>x.endsWith(".svg"))) {
    const id=path.basename(file,".svg");
    const svg=read("panel/icons/"+file).trim();
    icons[id]=svg.replace(/<svg\b/, '<symbol id="ae-icon-'+id+'"').replace("</svg>","</symbol>");
  }
  const keywords = JSON.parse(read("panel/icon-keywords.json"));
  const indexed = new Set();
  for (const {icons:group} of Object.values(keywords)) {
    for (const id of Object.keys(group)) {
      if (!icons[id] || indexed.has(id)) throw Error("Invalid or duplicate gallery entry: "+id);
      indexed.add(id);
    }
  }
  for(const id of Object.keys(icons)) if(!indexed.has(id)) throw Error("Missing icon category: "+id);
  const glass = !fs.existsSync(path.join(root,"panel/icons/glass")) ? [] : fs
    .readdirSync(path.join(root, "panel/icons/glass"))
    .filter((x) => x.endsWith(".webp"))
    .sort()
    .map((x) => path.basename(x, ".webp"));
  fs.writeFileSync(
    path.join(dest, "catalog.js"),
    "window.PRODUCT_VERSION = " +
      JSON.stringify(pkg.version) +
      ";\nwindow.CATALOG = " +
      JSON.stringify(catalog) +
      ";\nwindow.GLYPHS = " +
      JSON.stringify(icons) +
      ";\nwindow.ICON_KEYWORDS = " + JSON.stringify(keywords) + ";\nwindow.GLASS_ICONS = " +
      JSON.stringify(glass) +
      ";\n",
  );
  const shipped = fs.readFileSync(path.join(dest, "host.jsx"));
  checkES3(shipped.toString(), "build/panel/host.jsx");
  console.log(
    "Host ES3 · Acorn " +
      acorn.version +
      " · script / allowReserved=never · SHA256 " +
      hash(shipped),
  );
}
module.exports = { build, checkES3 };
if (require.main === module) build();
