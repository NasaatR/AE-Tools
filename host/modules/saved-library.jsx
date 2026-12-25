// The manifest is the commit point. Payloads are immutable and addressed by UUID only.
var savedLibrary = (function () {
    var idPattern = /^saved\.[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    var legacyPattern = /^saved\.\d+\.\d+\.\d+$/;
    var scan = null,
        lastWarning = "",
        maxBytes = 64 * 1024 * 1024;
    function valid(id) {
        return typeof id === "string" && idPattern.test(id);
    }
    function uuid() {
        var stamp = new Date().getTime();
        return "saved.xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
            var n = (stamp + Math.floor(Math.random() * 16)) % 16;
            stamp = Math.floor(stamp / 16);
            return (c === "x" ? n : 8 + (n % 4)).toString(16);
        });
    }
    // Keep this machine's location out of the synced directory, packs and CEP snapshots.
    function home() {
        if (typeof Folder === "undefined" || !Folder.userData) {
            fail("User data folder is unavailable.");
        }
        var root = Folder.userData.fsName, parts = ["Nasaat", "AE Tools"], i;
        for (i = 0; i < parts.length; i++) {
            root += "/" + parts[i];
            ensure(new Folder(root));
        }
        return root + "/";
    }
    function ensure(folder) {
        if (!folder.exists && !folder["create"]() && !folder.exists) {
            fail("Cannot create the library folder. Enable Allow Scripts to Write Files and Access Network in AE preferences.");
        }
    }
    function base(folder) {
        return folder.fsName.replace(/[\\\/]+$/, "") + "/";
    }
    function normalized(path) {
        return String(path).replace(/\\/g, "/").toLowerCase();
    }
    function configFile() {
        return home() + "saved-library-location.json";
    }
    function locationInfo() {
        var path = configFile(), pref, standard = base(new Folder(home() + "saved-buttons"));
        recover(path);
        if (!new File(path).exists) { return [standard, standard]; }
        pref = read(path);
        if (!pref || pref.schema !== 1 || typeof pref.folder !== "string" ||
            (pref.folder && (!/^(?:[a-z]:[\\\/]|[\\\/]{2}|\/)/i.test(pref.folder) ||
                /[\x00-\x1f]/.test(pref.folder) || pref.folder.length > 4096))) {
            fail("Invalid saved library location. Choose a folder or reset to default.");
        }
        return [pref.folder ? base(new Folder(pref.folder)) : standard, standard];
    }
    function dir() {
        var info = locationInfo(), f = new Folder(info[0]);
        if (info[0] === info[1]) {
            ensure(f);
        } else if (!f.exists) {
            fail("Saved library offline. Reconnect the folder or reset to default in Icons.");
        }
        return info[0];
    }
    function pathFor(root, id) {
        if (!valid(id)) { fail("Invalid saved button ID."); }
        return root + id + ".json";
    }
    function fileName(f) {
        return typeof File.decode === "function" ? File.decode(f.name) : f.name;
    }
    function readText(path) {
        var f = new File(path),
            s;
        if (!f.exists) {
            fail("A saved file is missing: " + fileName(f));
        }
        if (f.length > maxBytes) {
            fail("Saved file exceeds 64 MB.");
        }
        f.encoding = "UTF-8";
        if (!f.open("r")) {
            fail("Cannot read " + fileName(f) + ".");
        }
        try {
            s = f.read();
            if (f.error) {
                fail(f.error);
            }
        } finally {
            f.close();
        }
        return s;
    }
    function read(path) {
        return savedJSON.parse(readText(path));
    }
    function recover(path) {
        var old = new File(path + ".previous"),
            f = new File(path);
        if (!f.exists && old.exists && !old.rename(fileName(f))) {
            fail("Recover " + fileName(f) + ".previous before continuing.");
        }
    }
    function write(path, obj, external, guard) {
        if (!external) {
            recover(path);
        }
        // Never reuse or remove a user's adjacent .previous file in an export directory.
        var suffix = external ? "." + uuid() + ".previous" : ".previous";
        var file = new File(path),
            prev = new File(path + suffix),
            tmp = new File(path + "." + uuid() + ".tmp");
        var raw = savedJSON.stringify(obj),
            name = fileName(file),
            moved = false,
            installed = false;
        try {
            tmp.encoding = "UTF-8";
            if (!tmp.open("w")) {
                fail("Cannot save. Enable Allow Scripts to Write Files and Access Network in AE preferences.");
            }
            try {
                if (!tmp.write(raw) || tmp.error) {
                    fail("Could not write saved button data.");
                }
            } finally {
                if (!tmp.close()) {
                    fail("Failed to finish writing saved button data.");
                }
            }
            if (tmp.length > maxBytes) {
                fail("Saved file exceeds 64 MB.");
            }
            tmp.encoding = "UTF-8";
            if (!tmp.open("r")) {
                fail("Could not verify temporary file.");
            }
            try {
                if (tmp.read().replace(/^\uFEFF/, "") !== raw || tmp.error) {
                    fail("Incomplete saved button write.");
                }
            } finally {
                tmp.close();
            }
            if (guard) { guard(); }
            if (prev.exists) {
                fail("A backup already exists. Check " + fileName(prev) + " before saving.");
            }
            if (file.exists) {
                if (!file.rename(fileName(prev))) {
                    fail("Cannot back up " + name + ".");
                }
                moved = true;
                // Re-verify the moved backup itself to close the check-to-rename race window.
                if (guard) {
                    guard(path + suffix);
                }
            }
            if (!tmp.rename(name)) {
                fail("Cannot install " + name + ".");
            }
            installed = true;
            if (moved) {
                // Publication already succeeded. Never undo new payloads if backup cleanup throws.
                try { prev.remove(); } catch (backupBusy) {}
            }
        } finally {
            if (!installed) {
                if (moved && (new File(path).exists || !prev.rename(name))) {
                    fail("Recover " + fileName(prev) + " before continuing.");
                }
                if (tmp.exists) {
                    tmp.remove();
                }
            }
        }
    }
    function clean(s, length) {
        // Never send an unpaired surrogate through encodeURIComponent in the CEP reply.
        return s.replace(/[\x00-\x1f]/g, " ").replace(/^\s+|\s+$/g, "")
            .slice(0, length).replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, function (v) {
                return v.length === 2 ? v : "\ufffd";
            });
    }
    function title(s) {
        if (typeof s !== "string") {
            fail("Invalid saved button title.");
        }
        s = clean(s, 80);
        if (!s) {
            fail("Enter a button name.");
        }
        return s;
    }
    function tags(s) {
        if (typeof s !== "string") {
            fail("Invalid tags.");
        }
        return clean(s, 200);
    }
    function openLibrary(root, allowEmpty) {
        var path = root + "library.json",
            raw, m, i, b, seen = {};
        recover(path);
        raw = new File(path).exists ? readText(path) : null;
        if (raw === null && !allowEmpty && normalized(root) !== normalized(home() + "saved-buttons/")) {
            fail("Synced library.json is missing. Wait for sync or choose a library folder.");
        }
        m = raw === null ? { schema: 1, buttons: [], migrated: {} } : savedJSON.parse(raw);
        if (
            !m ||
            m.schema !== 1 ||
            !savedJSON.array(m.buttons) ||
            !m.migrated ||
            typeof m.migrated !== "object" ||
            savedJSON.array(m.migrated)
        ) {
            fail("Invalid library.json. Restore the manifest from backup.");
        }
        for (i = 0; i < m.buttons.length; i++) {
            b = m.buttons[i];
            if (!b || !valid(b.id) || seen[b.id] || (b.kind !== "effects" && b.kind !== "layers")) {
                fail("Invalid library entry.");
            }
            b.title = title(b.title);
            b.tags = tags(b.tags);
            if (b.legacy && (typeof b.legacy !== "string" || !legacyPattern.test(b.legacy))) {
                fail("Invalid migration marker.");
            }
            if (b.packSource && !valid(b.packSource)) { fail("Invalid pack source ID."); }
            seen[b.id] = b;
        }
        return { root: root, path: path, raw: raw, data: m, byId: seen };
    }
    function unchanged(tx, overridePath) {
        var checkPath = overridePath || tx.path;
        var now = new File(checkPath).exists ? readText(checkPath) : null;
        if (now !== tx.raw) { fail("Library changed during this operation. Let sync finish and retry."); }
    }
    function commit(tx) {
        write(tx.path, tx.data, false, function (movedPath) {
            if (dir() !== tx.root) { fail("Library folder changed. Refresh and retry."); }
            unchanged(tx, movedPath);
        });
    }
    function selectLocation(reset) {
        var normal = new Folder(home() + "saved-buttons"),
            choice = reset ? normal : Folder.selectDialog("Choose a dedicated AE Tools saved buttons folder"),
            root, tx, probe, tmp, i, fresh, custom;
        if (!choice) { return ["ok", "Cancelled."]; }
        if (reset) { ensure(normal); }
        if (!(choice instanceof Folder) || !choice.exists) { fail("Choose an existing folder available on this PC."); }
        root = base(choice);
        custom = normalized(root) !== normalized(base(normal));
        if (normalized(root) === normalized(home())) { fail("Choose a dedicated subfolder for saved buttons."); }
        if (custom && !new File(root + "library.json").exists && choice.getFiles) {
            // Never adopt or rename an unverified .previous file in a newly selected folder.
            var entries = choice.getFiles(), leaf;
            if (!entries) { fail("Cannot inspect the selected folder."); }
            for (i = 0; i < entries.length; i++) {
                leaf = entries[i].name || String(entries[i]);
                if (/^(library\.json|saved\.)/i.test(leaf)) {
                    fail("Choose an empty folder or wait for the existing library to finish syncing.");
                }
            }
        }
        tx = openLibrary(root, true);
        fresh = tx.raw === null;
        for (i = 0; i < tx.data.buttons.length; i++) {
            if (!new File(pathFor(root, tx.data.buttons[i].id)).exists) {
                fail("This library is incomplete. Wait for all button files to sync.");
            }
        }
        // Verify read, write, rename and removal in the destination before switching.
        probe = root + uuid() + ".probe";
        write(probe, { schema: 1 }, true);
        tmp = new File(probe);
        if (!tmp.remove()) { fail("Cannot remove the library write test. Check folder permissions."); }
        if (fresh) {
            write(tx.path, tx.data, false, function () { unchanged(tx); });
        }
        if (custom && (choice.fsName.length > 4096 || /[\x00-\x1f]/.test(choice.fsName))) {
            fail("Choose a shorter library path without control characters.");
        }
        write(configFile(), { schema: 1, folder: custom ? choice.fsName : "" });
        scan = null;
        lastWarning = "";
        summaryCache = {};
        return ["ok", reset ? "Default library restored." : "Library folder changed.", "", root, base(normal)];
    }
    function find(m, id) {
        if (!valid(id)) {
            fail("Invalid saved button ID.");
        }
        for (var i = 0; i < m.buttons.length; i++) {
            if (m.buttons[i].id === id) {
                return i;
            }
        }
        return -1;
    }
    function payload(root, b) {
        var p = read(pathFor(root, b.id));
        if (!p || p.id !== b.id || p.kind !== b.kind) {
            fail("Saved button payload does not match the library.");
        }
        savedScene.validate(p);
        return p;
    }
    function load(id) {
        var tx = openLibrary(dir()), i = find(tx.data, id);
        if (i < 0) { fail("Saved button no longer exists."); }
        return payload(tx.root, tx.data.buttons[i]);
    }
    // Importing an old AEP as a subproject renumbers item IDs. The marker survives.
    function receipt(legacy) {
        return legacy.substring(0, legacy.lastIndexOf("."));
    }
    function stage(tx, pending, p, name, labels, legacy, source) {
        var m = tx.data, id = p.id, path, entry;
        while (!valid(id) || tx.byId[id] || new File(pathFor(tx.root, id)).exists ||
            new File(pathFor(tx.root, id) + ".previous").exists) {
            id = uuid();
        }
        path = pathFor(tx.root, id);
        p.id = id;
        entry = { id: id, kind: p.kind, title: title(name), tags: tags(labels), legacy: legacy || "",
            summary: savedScene.summary(p), stack:savedScene.previewStack(p) };
        if (source && source !== id) { entry.packSource = source; }
        tx.byId[id] = entry;
        m.buttons.push(entry);
        if (legacy) { m.migrated[receipt(legacy)] = id; }
        pending.push({ path: path, data: p });
        return id;
    }
    // A single manifest swap makes the entire batch visible. Never replace existing payloads.
    function publish(tx, pending) {
        var i, done = 0, path, leftovers = 0;
        function checkNew() {
            if (new File(path).exists) { fail("A button file appeared during import. Retry after sync."); }
        }
        if (!pending.length) { return; }
        try {
            for (i = 0; i < pending.length; i++) {
                path = pending[i].path;
                write(path, pending[i].data, false, checkNew);
                done++;
            }
            commit(tx);
        } catch (e) {
            // A peer may have just imported the same pack. Keep any UUID now in its manifest.
            var live = null, staged;
            if (done) {
                try { live = openLibrary(tx.root, true).data; } catch (unreadable) {}
            }
            while (done > 0) {
                staged = pending[--done];
                try {
                    if (!live) { leftovers++; continue; }
                    if (find(live, staged.data.id) >= 0) { continue; }
                    if (!new File(staged.path).remove()) { leftovers++; }
                } catch (cleanup) { leftovers++; }
            }
            if (leftovers) { fail(String(e) + " Check " + leftovers + " unlisted payload file(s)."); }
            throw e;
        }
    }
    function insert(p, name, labels, legacy) {
        savedScene.validate(p);
        var tx = openLibrary(dir()), pending = [], id;
        if (legacy && tx.data.migrated[receipt(legacy)]) {
            return tx.data.migrated[receipt(legacy)];
        }
        id = stage(tx, pending, p, name, labels, legacy);
        publish(tx, pending);
        return id;
    }
    function migrate(tx) {
        var m = tx.data;
        var project = app.project,
            i,
            c,
            match,
            legacy,
            key,
            layers,
            j,
            errors = [],
            changed = false;
        if (!project) {
            scan = null;
            lastWarning = "";
            return m;
        }
        key = projectFileKey(project);
        if (
            scan &&
            scan.root === tx.root &&
            scan.project === project &&
            scan.key === key &&
            typeof project.revision === "number" &&
            scan.revision === project.revision &&
            scan.count === project.numItems
        ) {
            return m;
        }
        for (i = 1; i <= project.numItems; i++) {
            try {
                c = project.item(i);
                match = markedComp(c);
                if (!match) {
                    continue;
                }
                legacy = "saved." + match[2] + "." + match[3] + "." + c.id;
                if (m.migrated[receipt(legacy)]) {
                    continue;
                }
                layers = [];
                for (j = 1; j <= c.numLayers; j++) {
                    layers.push(c.layer(j));
                }
                m.migrated[receipt(legacy)] = insert(savedScene.capture(c, layers, match[1], null), c.name, "", legacy);
                changed = true;
            } catch (e) {
                errors.push(String(e));
            }
        }
        scan = { root: tx.root, project: project, key: key, revision: project.revision, count: project.numItems };
        lastWarning = errors.length ? "Legacy migration: " + errors.length + " skipped. " + errors[0] : "";
        return changed ? openLibrary(tx.root).data : m;
    }
    var summaryCache = {}, cacheRoot = "";
    function rows(extended, withStack) {
        var root = dir(), m = migrate(openLibrary(root)),
            result = extended ? ["library-v2", root, base(new Folder(home() + "saved-buttons"))] : [],
            i, b, summary, keep = {};
        if (cacheRoot !== root) { summaryCache = {}; cacheRoot = root; }
        for (i = 0; i < m.buttons.length; i++) {
            b = m.buttons[i];
            result.push(b.id, b.kind, b.legacy || "", b.title, b.tags);
            if (extended) {
                // Older manifests gain badges in memory. A poll never rewrites a synced manifest.
                var cached = summaryCache[b.id] || {}, stack = b.stack || cached.stack, content;
                summary = b.summary || cached.summary;
                if (!summary || (withStack && !stack)) {
                    try {
                        content = payload(root, b);
                        summary = savedScene.summary(content);
                        stack = savedScene.previewStack(content);
                    } catch (unavailable) {
                        result.push(summary ? savedJSON.stringify(summary) : "");
                        continue;
                    }
                }
                keep[b.id] = {summary:summary,stack:stack};
                result.push(savedJSON.stringify(withStack ? {types:summary.types,layers:summary.layers,fx:summary.fx,
                    threeD:summary.threeD,keyed:summary.keyed,stack:stack} : summary));
            }
        }
        if (extended) { summaryCache = keep; }
        if (lastWarning) {
            result.push("warning", "migration", "", lastWarning, "");
            if (extended) { result.push(""); }
        }
        return result;
    }
    function destination(prompt, root) {
        var f = File.saveDialog(prompt, "*.json"), path, key, stock;
        if (!f) { return ""; }
        path = f.fsName;
        if (!/\.json$/i.test(path)) {
            path += ".json";
            if (new File(path).exists) { fail("Choose a new JSON filename."); }
        }
        key = normalized(new File(path).fsName);
        stock = normalized(home() + "saved-buttons/");
        if (key.indexOf(normalized(root)) === 0 || key.indexOf(stock) === 0 ||
            key === normalized(configFile()) || /\/(library|saved\.[\da-f-]{36})\.json$/.test(key)) {
            fail("Export outside the library using a different filename.");
        }
        return path;
    }
    function exported(root, b) {
        return { title: b.title, tags: b.tags, payload: payload(root, b) };
    }
    var packFormat = "AE Tools saved buttons pack";
    function exportPack() {
        var root = dir(), buttons = migrate(openLibrary(root)).buttons, i, total = 0,
            pack = { schema: 1, format: packFormat, buttons: [] }, path;
        if (!buttons.length) { fail("No saved buttons to export."); }
        path = destination("Export all AE Tools saved buttons as a JSON pack", root);
        if (!path) { return ["ok", "Cancelled."]; }
        // Bound memory before parsing a library made up of many large payloads.
        for (i = 0; i < buttons.length; i++) {
            var part = new File(pathFor(root, buttons[i].id));
            if (!part.exists) { fail("A saved file is missing: " + fileName(part)); }
            total += part.length;
            if (total > maxBytes) { fail("The pack exceeds 64 MB. Copy the library folder instead."); }
        }
        for (i = 0; i < buttons.length; i++) {
            var item = exported(root, buttons[i]);
            // Reopening a legacy AEP on another PC must not migrate the same donor a second time.
            if (buttons[i].legacy) { item.legacy = buttons[i].legacy; }
            pack.buttons.push(item);
        }
        write(path, pack, true);
        return ["ok", "Exported " + buttons.length + " saved button(s)."];
    }
    function identical(tx, b, item) {
        var old;
        if (b.title !== item.title || b.tags !== item.tags || b.kind !== item.payload.kind) { return false; }
        old = payload(tx.root, b);
        old.id = item.payload.id;
        return savedJSON.stringify(old) === savedJSON.stringify(item.payload);
    }
    function importPack() {
        var f = File.openDialog("Import a trusted AE Tools pack (may contain expressions)", "*.json"),
            pack, tx, pending = [], seen = {}, item, i, j, b, id, first = "", duplicates = 0,
            bySource = {}, candidates, legacy, migratedId, same, next;
        if (!f) { return ["ok", "Cancelled."]; }
        pack = read(f.fsName);
        if (!pack || pack.schema !== 1 || pack.format !== packFormat ||
            !savedJSON.array(pack.buttons) || !pack.buttons.length) {
            fail("Invalid or empty AE Tools saved buttons pack.");
        }
        tx = openLibrary(dir());
        for (i = 0; i < tx.data.buttons.length; i++) {
            b = tx.data.buttons[i];
            if (b.packSource) {
                if (!bySource[b.packSource]) { bySource[b.packSource] = []; }
                bySource[b.packSource].push(b);
            }
        }
        for (i = 0; i < pack.buttons.length; i++) {
            item = pack.buttons[i];
            if (!item || !item.payload || !valid(item.payload.id) || seen[item.payload.id]) {
                fail("Invalid or duplicate button in pack.");
            }
            id = item.payload.id;
            seen[id] = true;
            item.title = title(item.title);
            item.tags = tags(item.tags);
            savedScene.validate(item.payload);
            legacy = item.legacy;
            if (legacy !== undefined && (typeof legacy !== "string" || !legacyPattern.test(legacy))) {
                fail("Invalid pack migration marker.");
            }
            if (legacy) {
                if (seen[receipt(legacy)]) { fail("Duplicate pack migration marker."); }
                seen[receipt(legacy)] = true;
            }
            migratedId = legacy ? tx.data.migrated[receipt(legacy)] : "";
            // A live AEP can migrate between Choose Folder and Import Pack, assigning a new UUID.
            // Compare the actual payload and metadata as well as the stable migration marker.
            candidates = bySource[id] || [];
            b = tx.byId[id];
            same = b && identical(tx, b, item);
            if (!same && valid(migratedId) && tx.byId[migratedId]) {
                b = tx.byId[migratedId];
                if (b.legacy && receipt(b.legacy) === receipt(legacy)) { same = identical(tx, b, item); }
            }
            for (j = 0; !same && j < candidates.length; j++) {
                same = identical(tx, candidates[j], item);
            }
            if (same) { duplicates++; continue; }
            next = stage(tx, pending, item.payload, item.title, item.tags, migratedId ? "" : legacy, id);
            if (!first) { first = next; }
        }
        publish(tx, pending);
        return ["ok", "Imported " + pending.length + " · Skipped " + duplicates + " identical.", first];
    }
    function manage(cmd, raw) {
        var tx, m, i, id, b, path, f, p, fields, old;
        if (cmd === "savedLibraryInfo" || cmd === "savedChooseFolder" || cmd === "savedResetFolder" ||
            cmd === "savedExportPack" || cmd === "savedImportPack" || cmd === "savedImport") {
            if (raw !== "") { fail("Invalid library parameters."); }
            if (cmd === "savedLibraryInfo") { return ["ok"].concat(locationInfo()); }
            if (cmd === "savedChooseFolder" || cmd === "savedResetFolder") {
                return selectLocation(cmd === "savedResetFolder");
            }
            if (cmd === "savedExportPack") { return exportPack(); }
            if (cmd === "savedImportPack") { return importPack(); }
            f = File.openDialog("Import a trusted AE Tools button (may include expressions)", "*.json");
            if (!f) { return ["ok", "Cancelled."]; }
            p = read(f.fsName);
            if (!p || p.format !== "AE Tools button" || p.schema !== 1 || !p.payload || !valid(p.payload.id)) {
                fail("Invalid button export.");
            }
            return ["ok", "Imported.", insert(p.payload, p.title, p.tags || "", "")];
        }
        fields = raw.split(",");
        id = fields[0];
        tx = openLibrary(dir());
        m = tx.data;
        i = find(m, id);
        if (i < 0) { fail("Saved button no longer exists."); }
        b = m.buttons[i];
        if (cmd === "savedRename" && raw.length <= 4000 &&
            (fields.length === 3 || (fields.length === 4 && /^[12]$/.test(fields[3])))) {
            // An edit to one field must preserve concurrent edits to the other field.
            if (fields[3] !== "2") { b.title = title(decodeURIComponent(fields[1])); }
            if (fields[3] !== "1") { b.tags = tags(decodeURIComponent(fields[2])); }
            commit(tx);
            return ["ok", "Saved."];
        }
        if (cmd === "savedExport" && fields.length === 1) {
            p = exported(tx.root, b);
            p.format = "AE Tools button";
            p.schema = 1;
            path = destination("Export AE Tools button as JSON", tx.root);
            if (!path) { return ["ok", "Cancelled."]; }
            write(path, p, true);
            return ["ok", "Exported."];
        }
        if (cmd === "savedDelete" && fields.length === 1) {
            f = new File(pathFor(tx.root, id));
            // Keep the migration receipt so an old AEP cannot resurrect this button.
            old = m.buttons.splice(i, 1)[0];
            commit(tx);
            if (f.exists && !f.remove()) {
                tx.raw = savedJSON.stringify(m);
                m.buttons.splice(i, 0, old);
                commit(tx);
                fail("Could not remove button file.");
            }
            return ["ok", "Deleted."];
        }
        fail("Invalid library command.");
    }
    return { insert: insert, load: load, valid: valid, rows: rows, manage: manage };
})();
