// Only the dock commits preferences. The Settings panel sends a versioned edit
// and keeps subsequent local input until the previous save is acknowledged.
const SettingsWindow = (() => {
  const mainId = "com.nasaat.aetools.panel",
    childId = "com.nasaat.aetools.settings";
  const eventName = "com.nasaat.aetools.preferences.1",
    cep = window.__adobe_cep__;
  const child =
    cep?.getExtensionId?.() === childId ||
    location.search === "?view=settings" ||
    location.pathname.endsWith("/settings.html");
  let popup,
    route = "settings",
    sent = null,
    edits = 0,
    ready = false,
    revision = 0,
    active = false;
  let closing = false,
    discardOffered = false,
    helloTimer,
    closeTimer;
  let launch = 0,
    displayedLaunch = -1;
  let closed = false;
  function acknowledgeClose() {
    if (closed) return;
    closed = true;
    clearInterval(helloTimer);
    if (closeTimer) clearTimeout(closeTimer);
    closing = true;
    setTimeout(finishClose, 0);
  }
  function finishClose() {
    if (cep?.closeExtension) cep.closeExtension();
    else window.close();
  }
  let changed = () => {},
    show = () => {},
    report = () => {},
    beforeClose = () => {};
  let confirmedIcons = "",
    acknowledgedIcons = {};
  let libraryHandler = null,
    pendingLibrary = false;
  const requests = new Map();
  function library(command, args = []) {
    if (!child) return libraryHandler(command, args);
    return new Promise((resolve, reject) => {
      const token = ++transfer;
      const timer = setTimeout(() => {
        requests.delete(token);
        reject(Error("The dock did not confirm the change. Check the library before retrying."));
      }, 155000);
      requests.set(token, { resolve, reject, timer });
      send({ kind: "library", token, command, args });
    });
  }
  let transfer = Math.floor(Math.random() * 1e9) * 1000;
  const partial = new Map(),
    chunkSize = 12000,
    maxParts = 2048;
  function nativeEvent(data) {
    cep.dispatchEvent({
      type: eventName,
      scope: "APPLICATION",
      appId: "AEFT",
      extensionId: child ? childId : mainId,
      data,
    });
  }
  function send(msg) {
    if (cep?.dispatchEvent) {
      const from = child ? childId : mainId,
        raw = JSON.stringify({ ...msg, from });
      if (raw.length <= chunkSize) {
        nativeEvent(raw);
        return;
      }
      const token = ++transfer,
        count = Math.ceil(raw.length / chunkSize);
      if (count > maxParts) throw Error("Settings payload is too large to send to the detached window.");
      for (let i = 0; i < count; i++)
        nativeEvent(
          JSON.stringify({ from, kind: "part", token, i, count, text: raw.slice(i * chunkSize, (i + 1) * chunkSize) }),
        );
    } else (child ? window.opener : popup)?.postMessage({ channel: eventName, ...msg }, "*");
  }
  function unpack(m) {
    if (m.kind !== "part") return m;
    if (
      !Number.isSafeInteger(m.token) ||
      !Number.isInteger(m.count) ||
      m.count < 1 ||
      m.count > maxParts ||
      !Number.isInteger(m.i) ||
      m.i < 0 ||
      m.i >= m.count ||
      typeof m.text !== "string" ||
      m.text.length > chunkSize
    )
      return;
    let packet = partial.get(m.token);
    if (!packet) {
      if (partial.size >= 8) partial.delete(partial.keys().next().value);
      packet = { parts: new Array(m.count), received: 0 };
      partial.set(m.token, packet);
    }
    if (packet.parts.length !== m.count || packet.parts[m.i] !== undefined) return;
    packet.parts[m.i] = m.text;
    if (++packet.received !== m.count) return;
    partial.delete(m.token);
    const out = JSON.parse(packet.parts.join(""));
    return out.from === m.from ? out : null;
  }
  function snapshot(extra = {}) {
    const state = { ...ToolState.data };
    if (extra.ack) delete state.iconOverrides;
    const icons = !extra.ack && window.DockIconsForSettings;
    send({ kind: "state", state, buttons: icons?.saved, location: icons?.libraryLocation, ...extra });
  }
  function flush() {
    if (sent || !ready || !edits) return;
    const state = { ...ToolState.data },
      icons = state.iconOverrides || {};
    sent = { seq: edits, base: revision, icons: { ...icons } };
    if (JSON.stringify(icons) === confirmedIcons) delete state.iconOverrides;
    try {
      send({ kind: "edit", seq: sent.seq, base: revision, state });
    } catch (err) {
      sent = null;
      edits = 0;
      onError?.(err.message || String(err));
    }
  }
  function receive(m) {
    if (closed || !m || typeof m !== "object") return;
    if (!child) {
      if (
        m.kind === "library" &&
        libraryHandler &&
        Number.isSafeInteger(m.token) &&
        ["savedRename", "savedExport", "savedImport", "savedDelete", "savedLibraryInfo",
          "savedChooseFolder", "savedResetFolder", "savedExportPack", "savedImportPack"].includes(m.command) &&
        Array.isArray(m.args)
      ) {
        libraryHandler(m.command, m.args).then(
          (result) => send({ kind: "libraryResult", token: m.token, result }),
          (e) => send({ kind: "libraryResult", token: m.token, error: e.message }),
        );
        return;
      }
      if (m.kind === "hello") {
        partial.clear();
        pendingLibrary = false;
        active = true;
        snapshot({ route, launch });
      }
      if (m.kind === "listening") {
        active = true;
        if (m.revision !== ToolState.data.revision) {
          active = false;
          pendingLibrary = false;
          snapshot({ notify: true });
        } else if (pendingLibrary) {
          active = false;
          pendingLibrary = false;
          snapshot({ notify: true, libraryOnly: true });
        }
      }
      if (m.kind === "edit") {
        if (m.base !== ToolState.data.revision) {
          snapshot({ reject: "The dock changed. Reopen Settings to load its current values." });
          return;
        }
        const before = JSON.parse(JSON.stringify(ToolState.data));
        ToolState.adopt({ iconOverrides: ToolState.data.iconOverrides, ...m.state, revision: m.base });
        const error = ToolState.save();
        if (error) {
          ToolState.adopt(before);
          snapshot({ reject: error });
          return;
        }
        const next = ToolState.data;
        const rebuild =
          before.appearance?.iconStyle !== next.appearance?.iconStyle ||
          [
            "order",
            "hidden",
            "favorites",
            "wide",
            "activePreset",
            "presets",
            "params",
            "iconOverrides",
            "buttonColors",
            "buttonNames",
          ].some((k) => JSON.stringify(before[k]) !== JSON.stringify(next[k]));
        changed(rebuild);
        snapshot({ ack: m.seq });
      }
      return;
    }
    if (m.kind === "libraryResult") {
      const job = requests.get(m.token);
      if (job) {
        clearTimeout(job.timer);
        requests.delete(m.token);
        if (m.error) job.reject(Error(m.error));
        else job.resolve(m.result);
      }
      return;
    }
    if (m.kind !== "state" || !m.state) return;
    // A library poll is independent of the preference revision and in-flight edits.
    if (m.libraryOnly && ready && !closing) {
      if (Array.isArray(m.buttons)) window.DockIconsForSettings?.setSaved(m.buttons, m.location);
      send({ kind: "listening", revision });
      show("library");
      return;
    }
    if (m.notify && !closing) send({ kind: "listening", revision: m.state.revision });
    if (ready && m.route && displayedLaunch === m.launch && revision === m.state.revision && !m.ack && !m.reject)
      return;
    if (m.reject) {
      ready = false;
      closing = false;
      discardOffered = false;
      clearTimeout(closeTimer);
      sent = null;
      edits = 0;
      report(m.reject);
      return;
    }
    if (sent && m.ack !== sent.seq) return;
    clearInterval(helloTimer);
    acknowledgedIcons = m.state.iconOverrides || sent?.icons || acknowledgedIcons;
    confirmedIcons = JSON.stringify(acknowledgedIcons);
    const pending = sent && edits > sent.seq;
    if (sent && !pending) edits = 0;
    sent = null;
    revision = m.state.revision;
    ready = true;
    if (!pending) {
      if (Array.isArray(m.buttons)) window.DockIconsForSettings?.setSaved(m.buttons, m.location);
      ToolState.adopt({ iconOverrides: acknowledgedIcons, ...m.state });
      if (!m.ack) changed();
      if (m.route && displayedLaunch !== m.launch) {
        displayedLaunch = m.launch;
        show(m.route);
      } else if (!m.route && !m.ack && !m.libraryOnly) show("refresh");
    }
    flush();
    if (closing && !sent && !edits) acknowledgeClose();
  }
  const onCepEvent = (e) => {
    try {
      const m = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      if (m.from === (child ? mainId : childId) && (!e.extensionId || e.extensionId === m.from)) {
        const message = unpack(m);
        if (message) setTimeout(() => receive(message), 0);
      }
    } catch (err) {
      report(err.message);
    }
  };
  const onWindowMessage = (e) => {
    if (e.source === (child ? window.opener : popup) && e.data?.channel === eventName) receive(e.data);
  };
  if (cep?.addEventListener) cep.addEventListener(eventName, onCepEvent);
  else window.addEventListener("message", onWindowMessage);
  return {
    child,
    library,
    onLibrary(fn) {
      libraryHandler = fn;
    },
    get closing() {
      return closing;
    },
    init(onChange, onShow, onError) {
      changed = onChange;
      show = (v) => {
        if (v !== "refresh" && v !== "library") route = v;
        onShow(v);
      };
      report = onError;
      if (child) {
        // Opening the dock from during a settings panel startup can synchronously
        // re-enter AE while the dock is still opening this window.
        let attempts = 0;
        function hello() {
          if (ready || ++attempts > 8) {
            clearInterval(helloTimer);
            if (!ready) report("Open the AE Tools dock, then click Settings to reconnect.");
            return;
          }
          send({ kind: "hello" });
        }
        helloTimer = setInterval(hello, 350);
        hello();
      }
      window.addEventListener(
        "pagehide",
        () => {
          closed = true;
          clearInterval(helloTimer);
          clearTimeout(closeTimer);
          partial.clear();
          for (const job of requests.values()) clearTimeout(job.timer);
          requests.clear();
          if (cep?.removeEventListener) cep.removeEventListener(eventName, onCepEvent);
          else window.removeEventListener?.("message", onWindowMessage);
          if (child) {
            beforeClose();
            closing = true;
          }
        },
        { once: true },
      );
    },
    onBeforeClose(fn) {
      beforeClose = typeof fn === "function" ? fn : () => {};
    },
    save() {
      if (child) {
        edits++;
        flush();
        return ready ? "" : "Settings are waiting for the dock.";
      }
      const error = ToolState.save();
      // The OS close button can destroy a pane without a final message. Send
      // at most one unacknowledged update to a window which is no longer open.
      if (!error && active) {
        active = false;
        snapshot({ notify: true });
      }
      return error;
    },
    sync() {
      if (child) return;
      pendingLibrary = !active;
      if (active) {
        active = false;
        snapshot({ notify: true, libraryOnly: true });
      }
    },
    open(view) {
      route = view;
      launch++;
      if (cep?.requestOpenExtension) cep.requestOpenExtension(childId, "");
      else {
        if (!popup || popup.closed)
          popup = window.open(
            "index.html?view=settings",
            "aeToolsSettings",
            "popup,width=780,height=650,resizable=yes",
          );
        if (!popup) {
          report("Allow the settings window to open.");
          return;
        }
        popup.focus();
      }
      // A warm window may already be listening. A cold window independently
      // requests this same launch when its event listener becomes ready.
      const requested = launch;
      setTimeout(() => {
        if (requested === launch) snapshot({ route, launch });
      }, 0);
    },
    close() {
      if (closing && !discardOffered) return;
      beforeClose();
      if (!ready || (!edits && !sent) || discardOffered) {
        acknowledgeClose();
        return;
      }
      closing = true;
      flush();
      closeTimer = setTimeout(() => {
        if (closing) {
          discardOffered = true;
          report("The dock has not confirmed the last change. Close again to discard pending edits.");
        }
      }, 1500);
    },
  };
})();
