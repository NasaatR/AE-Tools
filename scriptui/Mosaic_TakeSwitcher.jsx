// Mosaic Take Switcher | Native ScriptUI, AE 2027. No project edits on load.
(function (host) {
    var title = "Mosaic Take Switcher";
    var keys = ["keepExtras", "jump", "audio"];
    function defaults() { return {keepExtras: true, jump: false, audio: true}; }

    function settings(store, write) {
        var p = write || defaults(), i, k, v;
        for (i = 0; i < keys.length; i++) {
            k = keys[i];
            if (write) { store.saveSetting(title, k, String(p[k])); }
            else if (store.haveSetting(title, k)) {
                v = store.getSetting(title, k);
                if (v === "true" || v === "false") { p[k] = v === "true"; }
            }
        }
        return p;
    }

    function snapshot(p) {
        return '{"keepExtras":' + !!p.keepExtras + ',"jump":' + !!p.jump + ',"audio":' + !!p.audio + '}';
    }

    function engine(l) {
        var s = l.name + " " + l.source.name;
        if (/draft/i.test(s)) { return "Draft"; }
        if (/happy[ _-]?wan/i.test(s) || /\bHW\b/i.test(s)) { return "HappyWan"; }
        if (/muse/i.test(s)) { return "Muse 2"; }
        if (/kling/i.test(s)) { return "Kling"; }
        if (/seedance/i.test(s) || /dreamina/i.test(s) || /\bSD\b/i.test(s) || /S2[56]/i.test(s)) { return "Seedance"; }
        if (/topaz/i.test(s)) { return "Topaz"; }
        if (/magnific/i.test(s)) { return "Magnific"; }
        return "\u2014";
    }

    function take(l) {
        if (!(l instanceof AVLayer) || !l.hasVideo || l.nullLayer || l.adjustmentLayer ||
                l.guideLayer || l.isTrackMatte || !(l.source instanceof FootageItem)) { return false; }
        return l.source.mainSource instanceof FileSource && !l.source.mainSource.isStill;
    }

    function scan(c) {
        var rows = [], i, l;
        if (c) {
            for (i = 1; i <= c.numLayers; i++) {
                l = c.layer(i);
                if (take(l)) {
                    rows.push({id: l.id, index: i, name: l.name, engine: engine(l),
                        dur: Math.round(Math.abs(l.outPoint - l.inPoint) * 100) / 100 + "s", solo: l.solo});
                }
            }
        }
        return rows;
    }

    function step(rows, delta) {
        var i, n = rows.length;
        for (i = 0; i < n; i++) {
            if (rows[i].solo) { return rows[(i + n + delta) % n]; }
        }
        return rows[delta > 0 ? 0 : n - 1];
    }

    // Resolve the live layer ID before touching any switches. Undo invalidates layer references.
    function apply(c, id, action, p) {
        var i, l, video, active, want, target = null, changes = [], job, lock;
        var off = action === "off", soundOnly = action === "audio";
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i);
            video = take(l);
            if (video && l.id === id) { target = l; }
            active = l.enabled || (l instanceof AVLayer && l.hasAudio && l.audioEnabled);
            want = soundOnly ? l.solo : !off && (video ? l.id === id : p.keepExtras && active);
            job = {layer: l, solo: want, eye: video && !l.enabled && !soundOnly,
                audio: video && p.audio && l.hasAudio && !l.audioEnabled};
            if (job.eye || job.audio || l.solo !== want) { changes.push(job); }
        }
        if (!target && !soundOnly && !off) { throw new Error("Take changed. Refresh and retry."); }
        var promote = action === "top" && (target.index !== 1 || target.label !== 9);
        var time = target && p.jump ? Math.max(0, Math.min(target.inPoint, c.duration - c.frameDuration)) : c.time;
        if (!changes.length && !promote && time === c.time) { return; }
        app.beginUndoGroup(title);
        try {
            for (i = 0; i < changes.length; i++) {
                job = changes[i];
                l = job.layer;
                lock = l.locked;
                try {
                    if (lock) { l.locked = false; }
                    if (job.eye) { l.enabled = true; }
                    if (job.audio) { l.audioEnabled = true; }
                    if (l.solo !== job.solo) { l.solo = job.solo; }
                } finally { if (lock) { l.locked = true; } }
            }
            if (promote) {
                lock = target.locked;
                try {
                    if (lock) { target.locked = false; }
                    if (target.index !== 1) { target.moveToBeginning(); }
                    target.label = 9;
                } finally { if (lock) { target.locked = true; } }
            }
            if (time !== c.time) { c.time = time; }
        } finally { app.endUndoGroup(); }
    }

    function openRender() {
        var i, item, folder, count = 0, failed = 0;
        for (i = 1; i <= app.project.numItems; i++) {
            item = app.project.item(i);
            if (!(item instanceof CompItem)) { continue; }
            folder = item.parentFolder;
            while (folder && folder.id !== app.project.rootFolder.id) {
                if (/^01 RENDER$/i.test(folder.name)) {
                    try {
                        if (item.openInViewer()) { count++; } else { failed++; }
                    } catch (e) { failed++; }
                    break;
                }
                folder = folder.parentFolder;
            }
        }
        return "01 RENDER: " + count + " opened" + (failed ? ", " + failed + " unavailable" : "");
    }

    function showSnapshot(p) {
        var d = new Window("dialog", "Copy Snapshot");
        d.add("statictext", undefined, "Select all and press Ctrl+C to copy preferences.");
        var field = d.add("edittext", undefined, snapshot(p));
        field.characters = 55;
        d.add("button", undefined, "Close", {name: "ok"});
        field.active = true;
        d.show();
    }

    function build(w, store) {
        var p = settings(store), busy = false, bound = null, rows = [], list, lastWidth = 0;
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.spacing = 4;
        w.margins = 6;
        w.minimumSize = [300, 290];

        function strip() {
            var g = w.add("group");
            g.spacing = 3;
            g.alignChildren = ["fill", "center"];
            return g;
        }
        function button(g, label, width, tip) {
            var b = g.add("button", undefined, label);
            b.preferredSize = [width, 24];
            b.minimumSize = [width, 23];
            b.helpTip = tip;
            return b;
        }
        var header = strip(), name = header.add("statictext", undefined, "", {truncate: "end"});
        name.preferredSize.width = 160;
        name.minimumSize.width = 60;
        var refresh = button(header, "Refresh", 68, "Read the active composition");
        var nav = strip();
        var prev = button(nav, "Prev \u25b2", 66, "Previous take (Up)");
        var next = button(nav, "Next \u25bc", 66, "Next take (Down)");
        var off = button(nav, "Solo Off", 72, "Clear all solos. All enabled audio will play together.");
        var top = button(nav, "\u2605 Top", 62, "Move to layer 1, set label 9 and solo");
        var audio = w.add("checkbox", undefined, "Keep All Audio ON");
        audio.helpTip = "Lock audio ON for all takes. Turning this off leaves existing switches alone.";
        var area = w.add("group");
        area.alignment = ["fill", "fill"];
        area.alignChildren = ["fill", "fill"];
        area.minimumSize = [280, 68];
        var status = w.add("statictext", undefined, "", {truncate: "end"});
        status.preferredSize.width = 260;
        var extras = w.add("checkbox", undefined, "Keep audio, text and guides soloed");
        extras.helpTip = "Include active non-take layers, including VO, music and adjustments.";
        var jump = w.add("checkbox", undefined, "Jump to take in-point");
        var render = button(w, "Open All 01 RENDER", 190, "Open every composition under 01 RENDER");
        var prefs = strip();
        var reset = button(prefs, "Reset Settings", 120, "Restore default preferences");
        var copy = button(prefs, "Copy Snapshot", 120, "Show preferences as JSON for copying");

        function message(s) { status.text = s; status.helpTip = s; }
        function reflect() {
            audio.value = p.audio;
            extras.value = p.keepExtras;
            jump.value = p.jump;
        }
        function current() {
            var c = app.project && app.project.activeItem;
            return c instanceof CompItem ? c : null;
        }
        function selected() {
            return list.selection ? rows[list.selection.index] : null;
        }
        function sync() {
            if (busy) { return; }
            busy = true;
            try {
                var c = current(), fresh = scan(c), i, r, item, pick = null;
                var rebuild = c !== bound || fresh.length !== rows.length || list.items.length !== fresh.length;
                for (i = 0; !rebuild && i < fresh.length; i++) {
                    if (fresh[i].id !== rows[i].id) { rebuild = true; }
                }
                if (rebuild) { list.removeAll(); }
                bound = c;
                rows = fresh;
                name.text = c ? c.name : "No active comp";
                name.helpTip = name.text;
                for (i = 0; i < rows.length; i++) {
                    r = rows[i];
                    item = rebuild ? list.add("item", String(r.index)) : list.items[i];
                    item.text = String(r.index);
                    item.subItems[0].text = r.name;
                    item.subItems[1].text = r.engine;
                    item.subItems[2].text = r.dur;
                    item.subItems[3].text = r.solo ? "\u25cf" : "";
                    if (r.solo && !pick) { pick = item; }
                }
                if (list.selection !== pick) { list.selection = pick; }
                prev.enabled = next.enabled = rows.length > 0;
                off.enabled = !!c;
                top.enabled = !!pick;
                message(!c ? "Open a composition to compare takes." : !rows.length ? "No video takes in this comp." :
                    pick ? "#" + pick.text + "   " + pick.subItems[0].text : rows.length + " takes   /   Click to solo");
            } catch (e) { bound = null; message(String(e)); }
            finally { busy = false; }
        }
        function run(action, delta) {
            if (busy) { return; }
            var c = current(), row = selected(), err = "";
            try {
                if (!c) { return; }
                if (delta) { row = step(scan(c), delta); }
                else if (action !== "off" && action !== "audio" && (bound !== c || !row)) { return; }
                if (delta && !row) { return; }
                apply(c, action === "off" || action === "audio" ? null : row.id, action, p);
            } catch (e) { err = String(e); }
            finally {
                sync();
                if (err) { message(err); }
            }
        }
        function save() {
            p = {audio: audio.value, keepExtras: extras.value, jump: jump.value};
            try { settings(store, p); }
            catch (e) { message("Cannot save settings: " + e); return; }
            if (selected() && current() === bound) {
                var stay = p.jump;
                p.jump = false;
                try { run("solo"); } finally { p.jump = stay; }
            } else if (p.audio) { run("audio"); }
        }

        function makeList(width) {
            busy = true;
            try {
                if (list) { area.remove(list); }
                lastWidth = width;
                list = area.add("listbox", undefined, [], {numberOfColumns: 5, showHeaders: true,
                    columnTitles: ["#", "Take / Layer Name", "Engine", "Dur", "Solo"],
                    columnWidths: [28, Math.max(70, width - 210), 70, 50, 38], multiselect: false});
                list.minimumSize = [270, 66];
                list.preferredSize = [280, 174];
                list.helpTip = "Click to solo. Double-click to promote. Up / Down to step.";
                list.onChange = function () { if (!busy && list.selection) { run("solo"); } };
                // Reselecting a row does not fire onChange. Reconcile manually edited
                // switches on click too. The controller skips an unchanged undo group.
                list.addEventListener("click", function () {
                    if (!busy && list.selection) { run("solo"); }
                });
                list.onDoubleClick = function () { run("top"); };
                list.addEventListener("keydown", function (event) {
                    if (event.keyName === "Up" || event.keyName === "Down") {
                        event.preventDefault();
                        event.stopPropagation();
                        run("solo", event.keyName === "Up" ? -1 : 1);
                    }
                });
            } finally { busy = false; }
            sync();
        }
        refresh.onClick = sync;
        prev.onClick = function () { run("solo", -1); };
        next.onClick = function () { run("solo", 1); };
        top.onClick = function () { run("top"); };
        off.onClick = function () { run("off"); };
        render.onClick = function () { var result = openRender(); sync(); message(result); };
        extras.onClick = audio.onClick = save;
        jump.onClick = function () {
            p.jump = jump.value;
            try { settings(store, p); } catch (e) { message(String(e)); }
        };
        reset.onClick = function () { p = defaults(); reflect(); save(); };
        copy.onClick = function () { showSnapshot(p); };
        reflect();
        makeList(288);
        w.onActivate = sync;
        w.addEventListener("focus", sync, true);
        w.addEventListener("mousedown", sync, true);
        w.onResizing = function () { w.layout.resize(); };
        w.onResize = function () {
            if (busy) { return; }
            w.layout.resize();
            var width = Math.max(280, area.size.width);
            if (Math.abs(width - lastWidth) >= 12) {
                makeList(width);
                area.layout.layout(true);
                w.layout.resize();
            }
        };
        w.layout.layout(true);
        w.onResize();
        return w;
    }

    // The isolated -noui worker has no ScriptUI globals. Return the same controller for tests.
    if (typeof Window === "undefined") {
        return {scan: scan, apply: apply, step: step, defaults: defaults, settings: settings,
            snapshot: snapshot, build: build, openRender: openRender};
    }
    var docked = host instanceof Panel;
    var panel = build(docked ? host : new Window("palette", title, undefined, {resizeable: true}), app.settings);
    if (!docked) { panel.center(); panel.show(); }
})(this);
