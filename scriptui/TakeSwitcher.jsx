// Take Switcher | Native ScriptUI & shared ES3 controller, AE 2027. No project edits on load.
(function (host) {
    var title = "Take Switcher", legacyTitle = "Mosaic Take Switcher";
    var keys = ["keepExtras", "jump", "audio"];
    function defaults() { return {keepExtras: true, jump: false, audio: true}; }

    function settings(store, write) {
        var p = write || defaults(), i, k, v, sec;
        for (i = 0; i < keys.length; i++) {
            k = keys[i];
            if (write) { store.saveSetting(title, k, String(p[k])); }
            else {
                sec = store.haveSetting(title, k) ? title : (store.haveSetting(legacyTitle, k) ? legacyTitle : null);
                if (sec) {
                    v = store.getSetting(sec, k);
                    if (v === "true" || v === "false") { p[k] = v === "true"; }
                }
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
        if (/happy[ _-]?wan/i.test(s) || /(?:^|[^a-z0-9])HW(?:[^a-z0-9]|_|\d|$)/i.test(s)) { return "HappyWan"; }
        if (/muse/i.test(s)) { return "Muse 2"; }
        if (/kling/i.test(s)) { return "Kling"; }
        if (/seedance/i.test(s) || /dreamina/i.test(s) ||
                /(?:^|[^a-z0-9])SD(?:2[0-9]|[^a-z0-9]|_|$)/i.test(s) ||
                /(?:^|[^a-z0-9])S2[56](?:[^a-z0-9]|_|$)/i.test(s)) { return "Seedance"; }
        if (/topaz/i.test(s)) { return "Topaz"; }
        if (/magnific/i.test(s)) { return "Magnific"; }
        return "\u2014";
    }

    function take(l) {
        if (!(l instanceof AVLayer) || !l.hasVideo || l.nullLayer || l.adjustmentLayer ||
                l.guideLayer || l.isTrackMatte || !(l.source instanceof FootageItem)) { return false; }
        return l.source.mainSource instanceof FileSource && !l.source.mainSource.isStill;
    }

    function buildSlots(rows, fd, anySolo) {
        var ordered = [], slots = [], spanFlags = [], i, j, k, m, r, s, best, bestScore, ov, durR, durS, durJ, minD, maxD, iou;
        for (i = 0; i < rows.length; i++) { ordered.push(rows[i]); }
        ordered.sort(function (a, b) {
            return (a.effS - b.effS) || (a.effE - b.effE) || (a.index - b.index);
        });
        // Detect multi-shot enclosing reference tracks BEFORE first-pass merging so [0,5]+[5,10]+[0,10] never collapse.
        var covered, pRow, qRow, durP, durQ, ovPQ, isSpan;
        for (i = 0; i < ordered.length; i++) {
            r = ordered[i];
            durR = Math.max(r.effE - r.effS, fd);
            covered = [];
            for (j = 0; j < ordered.length; j++) {
                if (i === j) { continue; }
                s = ordered[j];
                durJ = Math.max(s.effE - s.effS, fd);
                if (durJ >= durR - fd) { continue; }
                ov = Math.min(r.effE, s.effE) - Math.max(r.effS, s.effS);
                if (ov >= fd * 0.5 && ov / durJ >= 0.8) { covered.push(s); }
            }
            isSpan = false;
            for (j = 0; j < covered.length && !isSpan; j++) {
                pRow = covered[j];
                durP = Math.max(pRow.effE - pRow.effS, fd);
                for (k = j + 1; k < covered.length; k++) {
                    qRow = covered[k];
                    durQ = Math.max(qRow.effE - qRow.effS, fd);
                    ovPQ = Math.min(pRow.effE, qRow.effE) - Math.max(pRow.effS, qRow.effS);
                    if (ovPQ < fd * 0.5 || ovPQ / Math.max(Math.min(durP, durQ), fd) < 0.5) {
                        isSpan = true;
                        break;
                    }
                }
            }
            spanFlags.push(isSpan);
        }
        for (i = 0; i < ordered.length; i++) {
            r = ordered[i];
            isSpan = spanFlags[i];
            best = null;
            bestScore = -1;
            durR = Math.max(r.effE - r.effS, fd);
            for (j = 0; j < slots.length; j++) {
                s = slots[j];
                if (!!s.isSpan !== isSpan) { continue; }
                ov = Math.min(r.effE, s.refE) - Math.max(r.effS, s.refS);
                if (ov < fd * 0.5) { continue; }
                durS = Math.max(s.refE - s.refS, fd);
                minD = Math.min(durR, durS);
                maxD = Math.max(durR, durS);
                if (ov / minD >= 0.5 && ov / maxD >= 0.5) {
                    iou = ov / Math.max(durR + durS - ov, fd);
                    if (iou > bestScore) { bestScore = iou; best = s; }
                }
            }
            if (best) {
                best.rows.push(r);
                if (r.effS < best.start) { best.start = r.effS; }
                if (r.effE > best.end) { best.end = r.effE; }
            } else {
                slots.push({refS: r.effS, refE: r.effE, start: r.effS, end: r.effE, isSpan: isSpan, rows: [r]});
            }
        }
        // Coalesce a shorter clip inside a longer stack only when the longer stack does not span multiple shots.
        var merged = true, guard = 0, a, b, durA, durB, durO, ovAB, ovBC, hits, other;
        while (merged && slots.length > 1 && guard++ < 32) {
            merged = false;
            for (i = 0; i < slots.length && !merged; i++) {
                a = slots[i];
                durA = Math.max(a.end - a.start, fd);
                for (j = 0; j < slots.length && !merged; j++) {
                    if (i === j) { continue; }
                    b = slots[j];
                    if (!!a.isSpan !== !!b.isSpan) { continue; }
                    durB = Math.max(b.end - b.start, fd);
                    if (durB < durA) { continue; }
                    ovAB = Math.min(a.end, b.end) - Math.max(a.start, b.start);
                    if (ovAB < fd * 0.5 || ovAB / durA < 0.8) { continue; }
                    hits = 0;
                    for (k = 0; k < slots.length; k++) {
                        if (k === j) { continue; }
                        other = slots[k];
                        if (other.isSpan && !b.isSpan) { continue; }
                        durO = Math.max(other.end - other.start, fd);
                        ovBC = Math.min(b.end, other.end) - Math.max(b.start, other.start);
                        if (durO > durB + fd && ovBC / durB >= 0.8) { continue; }
                        if (ovBC >= fd * 0.5 && ovBC / Math.max(Math.min(durB, durO), fd) >= 0.5) {
                            hits++;
                        }
                    }
                    if (hits === 1) {
                        for (m = 0; m < a.rows.length; m++) { b.rows.push(a.rows[m]); }
                        if (a.start < b.start) { b.start = a.start; }
                        if (a.end > b.end) { b.end = a.end; }
                        slots.splice(i, 1);
                        merged = true;
                    }
                }
            }
        }
        for (i = 0; i < slots.length; i++) {
            slots[i].rows.sort(function (x, y) { return x.index - y.index; });
        }
        slots.sort(function (x, y) {
            return (x.start - y.start) || (x.end - y.end) || (x.rows[0].index - y.rows[0].index);
        });
        for (i = 0; i < slots.length; i++) {
            s = slots[i];
            s.index = i;
            s.topIndex = s.rows[0].index;
            var picked = false, someDisabled = false;
            for (j = 0; j < s.rows.length; j++) {
                if (!s.rows[j].enabled) { someDisabled = true; break; }
            }
            var inferEye = slots.length > 1 || someDisabled;
            for (j = 0; j < s.rows.length; j++) {
                r = s.rows[j];
                r.slot = i;
                if (anySolo) {
                    r.active = !!(r.solo && r.enabled);
                } else if (inferEye && !picked && r.enabled) {
                    r.active = true;
                    picked = true;
                } else {
                    r.active = false;
                }
                r.top = slots.length <= 1 ? (r.label === 9 && r.index === 1) : (r.label === 9 && r.index === s.topIndex);
            }
        }
        return slots;
    }

    function slotAtTime(slots, t, compDur, fd) {
        if (!slots || !slots.length) { return -1; }
        if (slots.length === 1) { return 0; }
        var eps = fd * 0.25, atEnd = compDur > 0 && t >= compDur - fd - eps;
        var best = -1, bestMulti = false, bestDur = 1e12, bestDist = 1e12, i, s, dur, dist, multi;
        for (i = 0; i < slots.length; i++) {
            s = slots[i];
            if (t >= s.start - eps && (t < s.end - eps || (atEnd && t <= s.end + eps))) {
                multi = s.rows.length > 1;
                dur = s.end - s.start;
                dist = Math.abs(t - (s.start + s.end) * 0.5);
                if (best < 0 ||
                        (multi && !bestMulti) ||
                        (multi === bestMulti && dur < bestDur - fd) ||
                        (multi === bestMulti && Math.abs(dur - bestDur) <= fd && dist < bestDist)) {
                    best = i; bestMulti = multi; bestDur = dur; bestDist = dist;
                }
            }
        }
        return best;
    }

    function scan(c) {
        var rows = [], i, l, fd, compDur, anySolo = false, s0, e0, vs, ve, effS, effE;
        if (c) {
            fd = c.frameDuration > 0 ? c.frameDuration : 1 / 24;
            compDur = c.duration > 0 ? c.duration : 0;
            for (i = 1; i <= c.numLayers; i++) {
                l = c.layer(i);
                if (l.solo) { anySolo = true; }
                if (take(l)) {
                    s0 = Math.min(l.inPoint, l.outPoint);
                    e0 = Math.max(l.inPoint, l.outPoint);
                    vs = compDur > 0 ? Math.max(0, Math.min(compDur, s0)) : s0;
                    ve = compDur > 0 ? Math.max(0, Math.min(compDur, e0)) : e0;
                    effS = (ve - vs >= fd * 0.25) ? vs : s0;
                    effE = (ve - vs >= fd * 0.25) ? ve : e0;
                    rows.push({id: l.id, index: i, name: l.name, engine: engine(l),
                        dur: Math.round((e0 - s0) * 100) / 100 + "s", solo: !!l.solo,
                        enabled: !!l.enabled, label: Number(l.label) || 0,
                        inPt: s0, outPt: e0, effS: effS, effE: effE,
                        slot: 0, active: false, top: false});
                }
            }
            rows.slots = buildSlots(rows, fd, anySolo);
        } else {
            rows.slots = [];
        }
        return rows;
    }

    function step(rows, delta, time, compDur, fd) {
        var pool = rows, i, n, si;
        if (typeof time === "number" && rows.slots && rows.slots.length > 1) {
            si = slotAtTime(rows.slots, time, compDur || 0, fd || 1 / 24);
            if (si >= 0) { pool = rows.slots[si].rows; }
        }
        n = pool.length;
        if (!n) { return null; }
        for (i = 0; i < n; i++) {
            if (pool[i].active || pool[i].solo) { return pool[(i + n + delta) % n]; }
        }
        return pool[delta > 0 ? 0 : n - 1];
    }

    // Resolve live layer IDs before touching any switches. Undo invalidates layer references.
    function apply(c, id, action, p) {
        var rows = scan(c), slots = rows.slots, i, j, l, r, s;
        var off = action === "off", soundOnly = action === "audio", extrasOnly = action === "extras";
        var target = null, targetRow = null, targetSlot = null, rowById = {}, wantTakeSolo = {}, anyTakeSolo = false;
        for (i = 0; i < rows.length; i++) {
            r = rows[i];
            rowById[r.id] = r;
            if (r.solo) { anyTakeSolo = true; }
            if (r.id === id) { targetRow = r; targetSlot = slots[r.slot]; }
        }
        function uncoveredGaps(start, end, intervals, eps) {
            var sorted = intervals.slice(0), merged = [], gaps = [], cur, idx, iv;
            sorted.sort(function (a, b) { return (a[0] - b[0]) || (a[1] - b[1]); });
            for (idx = 0; idx < sorted.length; idx++) {
                iv = sorted[idx];
                if (!merged.length || iv[0] > merged[merged.length - 1][1] + eps) {
                    merged.push([iv[0], iv[1]]);
                } else if (iv[1] > merged[merged.length - 1][1]) {
                    merged[merged.length - 1][1] = iv[1];
                }
            }
            cur = start;
            for (idx = 0; idx < merged.length; idx++) {
                if (merged[idx][0] > cur + eps) { gaps.push([cur, Math.min(end, merged[idx][0])]); }
                if (merged[idx][1] > cur) { cur = merged[idx][1]; }
                if (cur >= end - eps) { break; }
            }
            if (end > cur + eps) { gaps.push([cur, end]); }
            return gaps;
        }
        if (extrasOnly && !anyTakeSolo) { return; }
        if (!off && !soundOnly && !extrasOnly) {
            if (!targetRow) { throw new Error("Take changed. Refresh and retry."); }
            var fdEps = (c.frameDuration > 0 ? c.frameDuration : 1 / 24) * 0.5;
            for (i = 0; i < slots.length; i++) {
                s = slots[i];
                if (s === targetSlot) {
                    for (j = 0; j < s.rows.length; j++) {
                        wantTakeSolo[s.rows[j].id] = s.rows[j].id === id;
                    }
                } else {
                    var chosenIntervals = [], gaps, gIdx, added;
                    for (j = 0; j < s.rows.length; j++) {
                        if (s.rows[j].solo && s.rows[j].enabled) {
                            wantTakeSolo[s.rows[j].id] = true;
                            chosenIntervals.push([s.rows[j].effS, s.rows[j].effE]);
                        } else {
                            wantTakeSolo[s.rows[j].id] = false;
                        }
                    }
                    // Preserve full slot coverage so partial-duration soloed takes never leave black gaps.
                    do {
                        added = false;
                        gaps = uncoveredGaps(s.start, s.end, chosenIntervals, fdEps);
                        if (!gaps.length) { break; }
                        for (j = 0; j < s.rows.length; j++) {
                            r = s.rows[j];
                            if (!r.enabled || wantTakeSolo[r.id]) { continue; }
                            for (gIdx = 0; gIdx < gaps.length; gIdx++) {
                                if (Math.min(r.effE, gaps[gIdx][1]) - Math.max(r.effS, gaps[gIdx][0]) > fdEps) {
                                    wantTakeSolo[r.id] = true;
                                    chosenIntervals.push([r.effS, r.effE]);
                                    added = true;
                                    break;
                                }
                            }
                            if (added) { break; }
                        }
                    } while (added);
                }
            }
        }
        var changes = [], video, active, want, eyeNeed, job, lock;
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i);
            video = !!rowById[l.id];
            if (video && l.id === id) { target = l; }
            active = l.enabled || (l instanceof AVLayer && l.hasAudio && l.audioEnabled);
            if (soundOnly || (extrasOnly && video)) { want = l.solo; }
            else if (off) { want = false; }
            else if (video) { want = !!wantTakeSolo[l.id]; }
            else { want = !!(p.keepExtras && active); }
            eyeNeed = video && !l.enabled && !soundOnly && !extrasOnly && (slots.length <= 1 || want);
            job = {layer: l, solo: want, eye: eyeNeed,
                audio: video && p.audio && l.hasAudio && !l.audioEnabled && !extrasOnly};
            if (job.eye || job.audio || l.solo !== want) { changes.push(job); }
        }
        if (!target && !soundOnly && !off && !extrasOnly) { throw new Error("Take changed. Refresh and retry."); }
        var slotTopLayer = null, promoteMove = false, topIdx;
        if (action === "top" && target) {
            if (slots.length <= 1) {
                promoteMove = target.index !== 1;
            } else {
                topIdx = targetSlot.rows[0].index;
                if (target.index !== topIdx) {
                    slotTopLayer = c.layer(topIdx);
                    promoteMove = true;
                }
            }
        }
        var promote = action === "top" && (promoteMove || target.label !== 9);
        var targetStart = target ? Math.min(target.inPoint, target.outPoint) : c.time;
        var time = !extrasOnly && target && p.jump ? Math.max(0, Math.min(targetStart, Math.max(0, c.duration - c.frameDuration))) : c.time;
        if (!changes.length && !promote && Math.abs(time - c.time) < 1e-6) { return; }
        if (!changes.length && !promote) {
            c.time = time;
            return;
        }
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
                var refLock = slotTopLayer ? slotTopLayer.locked : false;
                try {
                    if (lock) { target.locked = false; }
                    if (refLock) { slotTopLayer.locked = false; }
                    if (promoteMove) {
                        if (slotTopLayer) { target.moveBefore(slotTopLayer); }
                        else { target.moveToBeginning(); }
                    }
                    target.label = 9;
                } finally {
                    if (refLock) { slotTopLayer.locked = true; }
                    if (lock) { target.locked = true; }
                }
            }
            if (Math.abs(time - c.time) >= 1e-6) { c.time = time; }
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
        var top = button(nav, "\u2605 Top", 62, "Move to top of shot, set label 9 and solo");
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
                var c = current(), fresh = scan(c), i, r, item, pick = null, shown = fresh, si = -1;
                if (c && fresh.slots && fresh.slots.length > 1) {
                    si = slotAtTime(fresh.slots, c.time, c.duration, c.frameDuration);
                    if (si >= 0) { shown = fresh.slots[si].rows; }
                }
                var rebuild = c !== bound || shown.length !== rows.length || list.items.length !== shown.length;
                for (i = 0; !rebuild && i < shown.length; i++) {
                    if (shown[i].id !== rows[i].id) { rebuild = true; }
                }
                if (rebuild) { list.removeAll(); }
                bound = c;
                rows = shown;
                name.text = c ? c.name : "No active comp";
                name.helpTip = name.text;
                for (i = 0; i < rows.length; i++) {
                    r = rows[i];
                    item = rebuild ? list.add("item", String(r.index)) : list.items[i];
                    item.text = String(r.index);
                    item.subItems[0].text = r.name;
                    item.subItems[1].text = r.engine;
                    item.subItems[2].text = r.dur;
                    item.subItems[3].text = r.active ? "\u25cf" : "";
                    if (r.active && !pick) { pick = item; }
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
                if (delta) { row = step(scan(c), delta, c.time, c.duration, c.frameDuration); }
                else if (action !== "off" && action !== "audio" && action !== "extras" && (bound !== c || !row)) { return; }
                if (delta && !row) { return; }
                apply(c, action === "off" || action === "audio" || action === "extras" ? null : row.id, action, p);
            } catch (e) { err = String(e); }
            finally {
                sync();
                if (err) { message(err); }
            }
        }
        function save() {
            var prevExtras = p.keepExtras, prevAudio = p.audio;
            p = {audio: audio.value, keepExtras: extras.value, jump: jump.value};
            try { settings(store, p); }
            catch (e) { message("Cannot save settings: " + e); return; }
            var c = current();
            if (c && c === bound && prevExtras !== p.keepExtras) {
                run("extras");
            }
            if (c && c === bound && p.audio && !prevAudio) {
                run("audio");
            }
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
        reset.onClick = function () {
            var d = defaults();
            audio.value = d.audio;
            extras.value = d.keepExtras;
            jump.value = d.jump;
            save();
        };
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
        return {scan: scan, buildSlots: buildSlots, slotAtTime: slotAtTime, apply: apply, step: step,
            defaults: defaults, settings: settings, snapshot: snapshot, build: build, openRender: openRender};
    }
    var docked = host instanceof Panel;
    var panel = build(docked ? host : new Window("palette", title, undefined, {resizeable: true}), app.settings);
    if (!docked) { panel.center(); panel.show(); }
})(this);
