// The manifest is the commit point. Payloads are immutable and addressed by UUID only.
var savedLibrary = (function () {
    var idPattern = /^saved\.[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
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
    function dir() {
        if (typeof Folder === "undefined" || !Folder.userData) {
            fail("User data folder is unavailable.");
        }
        // Folder["create"] is the ExtendScript directory API (not Object.create).
        var root = Folder.userData.fsName,
            parts = ["Nasaat", "AE Tools", "saved-buttons"],
            i,
            f;
        for (i = 0; i < parts.length; i++) {
            root += "/" + parts[i];
            f = new Folder(root);
            if (!f.exists && !f["create"]()) {
                fail(
                    "Cannot create the saved-buttons folder. Enable Allow Scripts to Write Files and Access Network in AE preferences."
                );
            }
        }
        return root + "/";
    }
    function pathFor(id) {
        if (!valid(id)) {
            fail("Invalid saved button ID.");
        }
        return dir() + id + ".json";
    }
    function fileName(f) {
        return typeof File.decode === "function" ? File.decode(f.name) : f.name;
    }
    function read(path) {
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
        return savedJSON.parse(s);
    }
    function recover(path) {
        var old = new File(path + ".previous"),
            f = new File(path);
        if (!f.exists && old.exists && !old.rename(fileName(f))) {
            fail("Recover " + fileName(f) + ".previous before continuing.");
        }
    }
    function write(path, obj, external) {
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
                if (tmp.read().replace(/^\uFEFF/, "") !== raw) {
                    fail("Incomplete saved button write.");
                }
            } finally {
                tmp.close();
            }
            if (prev.exists && !prev.remove()) {
                fail("Cannot replace old backup.");
            }
            if (file.exists) {
                if (!file.rename(fileName(prev))) {
                    fail("Cannot back up " + name + ".");
                }
                moved = true;
            }
            if (!tmp.rename(name)) {
                fail("Cannot install " + name + ".");
            }
            installed = true;
            if (moved) {
                prev.remove();
            }
        } finally {
            if (!installed) {
                if (moved && !prev.rename(name)) {
                    fail("Recover " + fileName(prev) + " before continuing.");
                }
                if (tmp.exists) {
                    tmp.remove();
                }
            }
        }
    }
    function title(s) {
        if (typeof s !== "string") {
            fail("Invalid saved button title.");
        }
        s = s
            .replace(/[\x00-\x1f]/g, " ")
            .replace(/^\s+|\s+$/g, "")
            .slice(0, 80);
        if (!s) {
            fail("Enter a button name.");
        }
        return s;
    }
    function tags(s) {
        if (typeof s !== "string") {
            fail("Invalid tags.");
        }
        return s
            .replace(/[\x00-\x1f]/g, " ")
            .replace(/^\s+|\s+$/g, "")
            .slice(0, 200);
    }
    function manifest() {
        var path = dir() + "library.json",
            m,
            i,
            b,
            seen = {};
        recover(path);
        m = new File(path).exists ? read(path) : { schema: 1, buttons: [], migrated: {} };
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
            title(b.title);
            tags(b.tags);
            seen[b.id] = true;
        }
        return m;
    }
    function commit(m) {
        write(dir() + "library.json", m);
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
    function load(id) {
        var m = manifest(),
            i = find(m, id);
        if (i < 0) {
            fail("Saved button no longer exists.");
        }
        var p = read(pathFor(id));
        if (p.id !== id || p.kind !== m.buttons[i].kind) {
            fail("Saved button payload does not match the library.");
        }
        savedScene.validate(p);
        return p;
    }
    // Importing an old AEP as a subproject renumbers item IDs. The marker survives.
    function receipt(legacy) {
        return legacy.substring(0, legacy.lastIndexOf("."));
    }
    function insert(p, name, labels, legacy) {
        savedScene.validate(p);
        var m = manifest(),
            id = p.id;
        if (legacy && m.migrated[receipt(legacy)]) {
            return m.migrated[receipt(legacy)];
        }
        while (!valid(id) || find(m, id) >= 0 || new File(pathFor(id)).exists) {
            id = uuid();
        }
        p.id = id;
        m.buttons.push({ id: id, kind: p.kind, title: title(name), tags: tags(labels), legacy: legacy || "" });
        if (legacy) {
            m.migrated[receipt(legacy)] = id;
        }
        write(pathFor(id), p);
        try {
            commit(m);
        } catch (e) {
            new File(pathFor(id)).remove();
            throw e;
        }
        return id;
    }
    function migrate(m) {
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
        scan = { project: project, key: key, revision: project.revision, count: project.numItems };
        lastWarning = errors.length ? "Legacy migration: " + errors.length + " skipped. " + errors[0] : "";
        return changed ? manifest() : m;
    }
    function rows() {
        var m = migrate(manifest()),
            result = [],
            i,
            b;
        for (i = 0; i < m.buttons.length; i++) {
            b = m.buttons[i];
            result.push(b.id, b.kind, b.legacy || "", b.title, b.tags);
        }
        if (lastWarning) {
            result.push("warning", "migration", "", lastWarning, "");
        }
        return result;
    }
    function manage(cmd, raw) {
        var m, i, id, b, path, f, p, fields, old;
        if (cmd === "savedImport") {
            if (raw !== "") {
                fail("Invalid import.");
            }
            f = File.openDialog("Import a trusted AE Tools button (may include expressions)", "*.json");
            if (!f) {
                return ["ok", "Cancelled."];
            }
            p = read(f.fsName);
            if (!p || p.format !== "AE Tools button" || p.schema !== 1 || !p.payload || !valid(p.payload.id)) {
                fail("Invalid button export.");
            }
            return ["ok", "Imported.", insert(p.payload, p.title, p.tags || "", "")];
        }
        fields = raw.split(",");
        id = fields[0];
        m = manifest();
        i = find(m, id);
        if (i < 0) {
            fail("Saved button no longer exists.");
        }
        b = m.buttons[i];
        if (cmd === "savedRename" && fields.length === 3 && raw.length <= 4000) {
            b.title = title(decodeURIComponent(fields[1]));
            b.tags = tags(decodeURIComponent(fields[2]));
            commit(m);
            return ["ok", "Saved."];
        }
        if (cmd === "savedExport" && fields.length === 1) {
            p = load(id);
            f = File.saveDialog("Export AE Tools button as JSON", "*.json");
            if (!f) {
                return ["ok", "Cancelled."];
            }
            path = f.fsName;
            if (!/\.json$/i.test(path)) {
                path += ".json";
                if (new File(path).exists) {
                    fail("Choose a new JSON filename.");
                }
            }
            if (path.replace(/\\/g, "/").toLowerCase().indexOf(dir().replace(/\\/g, "/").toLowerCase()) === 0) {
                fail("Export outside the active library.");
            }
            write(path, { schema: 1, format: "AE Tools button", title: b.title, tags: b.tags, payload: p }, true);
            return ["ok", "Exported."];
        }
        if (cmd === "savedDelete" && fields.length === 1) {
            path = pathFor(id);
            f = new File(path);
            // Keep the legacy receipt, even after deletion, to prevent resurrection on the next scan.
            old = m.buttons.splice(i, 1)[0];
            commit(m);
            if (f.exists && !f.remove()) {
                m.buttons.splice(i, 0, old);
                commit(m);
                fail("Could not remove button file.");
            }
            return ["ok", "Deleted."];
        }
        fail("Invalid library command.");
    }
    return { insert: insert, load: load, valid: valid, rows: rows, manage: manage };
})();
