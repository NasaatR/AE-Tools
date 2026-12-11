/* Only an allowlisted command ID and validated integers cross into JSX. */
window.AEBridge = (() => {
  const runtime = window.__adobe_cep__;
  const ids = new Set(["compositionInfo","savedButtonList","recallSaved","ping", "animationSelection", "inspectMotion", "inspectAnimations", "editFader", "editReveal", ...window.CATALOG.map((t) => t.id)]);
  const DEFAULT_TIMEOUT_MS = 30000;
  async function run(id, args = [], scope = "", options = {}) {
    if (!runtime)
      throw Error("Open AE Tools in After Effects to run this command.");
    if (!ids.has(id) || !args.every((x) => Number.isSafeInteger(x) && x >= 0))
      throw Error("Invalid command or parameter.");
    if (scope && !/^\d+:\d+(,\d+)*:\d+$/.test(scope)) throw Error("Invalid selection.");
    const rawTimeout = typeof options === "number" ? options : options?.timeoutMs;
    const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : DEFAULT_TIMEOUT_MS;
    const payload = "AETools.run('" + id + "','" + args.join(",") + "','" + scope + "')";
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
              throw Error(
                "Host acknowledgement unavailable. Inspect the project before retrying.",
              );
            const [message, line, file, attempt, cleanup] = fields.slice(1);
            const where =
              file || line ? " [" + (file || "host.jsx") + ":" + line + "]" : "";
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
