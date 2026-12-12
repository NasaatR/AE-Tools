/* Numeric commands plus a narrow UUID protocol. User text is percent-encoded data. */
window.AEBridge = (() => {
  const runtime = window.__adobe_cep__;
  const dialogs = ["savedImport", "savedLibraryInfo", "savedChooseFolder", "savedResetFolder",
    "savedExportPack", "savedImportPack"];
  const ids = new Set([
    ...dialogs,
    "savedExport",
    "savedRename",
    "savedDelete",
    "compositionInfo",
    "expressionScan",
    "expressionPage",
    "savedButtonList",
    "recallSaved",
    "ping",
    "animationSelection",
    "inspectMotion",
    "inspectAnimations",
    "editFader",
    "editReveal",
    ...window.CATALOG.map((t) => t.id),
  ]);
  const DEFAULT_TIMEOUT_MS = 30000;
  async function run(id, args = [], scope = "", options = {}) {
    if (!runtime) throw Error("Open AE Tools in After Effects to run this command.");
    if (!ids.has(id) || !Array.isArray(args)) throw Error("Invalid command or parameter.");
    // A folder or pack path never crosses into executable source. AE hosts the native dialogs.
    if (dialogs.includes(id) && args.length) throw Error("Invalid library parameters.");
    if (id === "savedButtonList" && args.length && (args[0] !== 2 || !(args.length === 1 || (args.length === 2 && args[1] === 1))))
      throw Error("Invalid library protocol.");
    let wire;
    if (["expressionScan","expressionPage","expressionReplace"].includes(id)) {
      if (scope || (id === "expressionScan" ? args.length !== 1 || !["active","project"].includes(args[0]) :
        args.length !== 2 || typeof args[0] !== "string" || !/^expr-\d+-\d+$/.test(args[0]) ||
          (id === "expressionPage" ? !Number.isSafeInteger(args[1]) || args[1] < 0 : !Array.isArray(args[1]))))
        throw Error("Invalid expression request.");
      wire = encodeURIComponent(JSON.stringify(args)).replace(/'/g, "%27");
      if (wire.length > 2000000) throw Error("Too many changes. Narrow your search.");
    } else if (["recallSaved", "savedExport", "savedRename", "savedDelete"].includes(id)) {
      if (typeof args[0] !== "string" || !DockIcons.globalId.test(args[0])) throw Error("Invalid saved button ID.");
      const encode = (text) => encodeURIComponent(text).replace(/'/g, "%27");
      if (
        id === "savedRename" &&
        (args.length === 3 || (args.length === 4 && [1, 2].includes(args[3]))) &&
        typeof args[1] === "string" &&
        typeof args[2] === "string" &&
        args[1].length <= 80 &&
        args[2].length <= 200
      )
        wire = args.map(encode).join(",");
      else if (id === "recallSaved" && args.length === 2 && [0, 1].includes(args[1])) wire = args.join(",");
      else if (["savedExport", "savedDelete"].includes(id) && args.length === 1) wire = args[0];
      else throw Error("Invalid saved button parameters.");
    } else {
      if (!args.every((x) => Number.isSafeInteger(x) && x >= 0)) throw Error("Invalid command or parameter.");
      wire = args.join(",");
    }
    if (scope && !/^\d+:\d+(,\d+)*:\d+$/.test(scope)) throw Error("Invalid selection.");
    const rawTimeout = typeof options === "number" ? options : options?.timeoutMs;
    const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : DEFAULT_TIMEOUT_MS;
    const payload = "AETools.run('" + id + "','" + wire + "','" + scope + "')";
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(value);
      };
      const timer = setTimeout(() => {
        finish(
          reject,
          Error(
            "After Effects did not reply within " +
              Math.round(timeoutMs / 1000) +
              "s. Inspect the project before retrying.",
          ),
        );
      }, timeoutMs);
      try {
        runtime.evalScript(payload, (raw) => {
          if (settled) return;
          try {
            const fields = String(raw).split("|").map(decodeURIComponent);
            if (fields[0] === "ok") return finish(resolve, fields.slice(1));
            if (fields[0] !== "error")
              throw Error("Host acknowledgement unavailable. Inspect the project before retrying.");
            const [message, line, file, attempt, cleanup] = fields.slice(1);
            const where = file || line ? " [" + (file || "host.jsx") + ":" + line + "]" : "";
            throw Error(
              message +
                where +
                (+attempt ? " Inspect changes; one Undo group was opened." : "") +
                (cleanup ? " Undo cleanup: " + cleanup : ""),
            );
          } catch (e) {
            finish(reject, e);
          }
        });
      } catch (e) {
        finish(reject, e);
      }
    });
  }
  return { available: !!runtime, DEFAULT_TIMEOUT_MS, run };
})();
