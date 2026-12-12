// Built as one ES3 script. Modules register preflight functions in this closure.
var AETools = (function () {
    var handlers = {};
    function fail(message) { throw new Error(message); }
    function activeComp() {
        var item = app.project && app.project.activeItem;
        if (!(item instanceof CompItem)) { fail("Activate a composition first."); }
        return item;
    }
    function selection(comp, writable, allowReverse) {
        var layers = comp.selectedLayers, i;
        if (!layers.length) { fail("Select at least one timeline layer."); }
        for (i = 0; i < layers.length; i++) {
            if (writable && layers[i].locked) { fail("Unlock the selected layers first."); }
            if (!allowReverse && (layers[i].outPoint <= layers[i].inPoint || layers[i].stretch < 0)) {
                fail("Reversed layers are unsupported for this command.");
            }
        }
        return layers;
    }
    function span(a, b, fd) {
        if (b - a < fd - 0.000001) { fail("The target must span at least one frame."); }
    }
    function timelineEdges(layer) {
        var a = layer.inPoint, b = layer.outPoint;
        if (!isFinite(a) || !isFinite(b) || a === b) { fail("Layer " + layer.index + " has no usable timeline range."); }
        return {lo:Math.min(a,b), hi:Math.max(a,b)};
    }
    function nearTime(a,b,fd) { return Math.abs(a-b) <= fd * 0.0001; }
    function edgesMatch(layer,lo,hi,fd) {
        var e = timelineEdges(layer);
        return nearTime(e.lo,lo,fd) && nearTime(e.hi,hi,fd);
    }
    function writeEdges(layer,lo,hi,fd) {
        // Grow the interval first so neither assignment crosses the opposite edge.
        var left = layer.inPoint > layer.outPoint ? "outPoint" : "inPoint";
        var right = left === "inPoint" ? "outPoint" : "inPoint";
        if (lo < layer[left]) { layer[left] = lo; }
        if (!nearTime(layer[right],hi,fd)) { layer[right] = hi; }
        if (!nearTime(layer[left],lo,fd)) { layer[left] = lo; }
        if (!edgesMatch(layer,lo,hi,fd)) {
            fail("AE could not set layer " + layer.index + " to " + lo.toFixed(4) + "–" + hi.toFixed(4) +
                " s. Actual edges: " + layer.inPoint + ", " + layer.outPoint + " s. Check the available layer range.");
        }
    }
    function ordinary2D(layer) {
        if (layer.threeDLayer || (layer.property("ADBE Text Properties") && layer.threeDPerChar)) {
            fail("Move anchor supports 2D layers.");
        }
        var orient = layer.autoOrient;
        if (orient != null && (orient == AutoOrientType.ALONG_PATH ||
            orient == AutoOrientType.CAMERA_OR_POINT_OF_INTEREST || orient == AutoOrientType.CHARACTERS_TOWARD_CAMERA)) {
            fail("Turn off auto-orient before moving this anchor.");
        }
        var transform = layer.property("ADBE Transform Group");
        if (!transform) {
            fail("Move anchor needs static Anchor Point, Scale and Rotation, and editable Position.");
        }
        var names = ["ADBE Position", "ADBE Anchor Point", "ADBE Scale", "ADBE Rotate Z"], i, p;
        for (i = 0; i < names.length; i++) {
            p = transform.property(names[i]);
            if (!p || (i !== 0 && (p.isTimeVarying || p.numKeys > 0)) || (p.expressionEnabled && !(i===0 && ownedFaderChannel(p)))) {
                fail("Move anchor needs static Anchor Point, Scale and Rotation, and editable Position.");
            }
        }
        return transform;
    }
    function pendingCues(markers, names, times) {
        var additions = [], i, j, matches, name, time, sameTime;
        for (i = 0; i < names.length; i++) {
            matches = 0;
            for (j = 1; j <= markers.numKeys; j++) {
                name = markers.keyValue(j).comment;
                time = markers.keyTime(j);
                sameTime = Math.abs(times[i] - time) < 0.00001;
                if (name === names[i] && sameTime && matches === 0) { matches++; }
                else if (name === names[i] || sameTime) {
                    fail("An existing marker conflicts with " + names[i] + ". Match its timing or move it first.");
                }
            }
            if (!matches) { additions.push({time: times[i], name: names[i]}); }
        }
        return additions;
    }
    function register(id, fn) { handlers[id] = fn; }
    function reply(parts) {
        var out = [], i;
        for (i = 0; i < parts.length; i++) { out.push(encodeURIComponent(String(parts[i]))); }
        return out.join("|");
    }
    function dispatch(id, raw, scope) {
        var steps, args = [], i, meta, bits, n, p, opened = false, attempted = 0, error = null, cleanup = "";
        try {
            if (id === "expressionScan" || id === "expressionPage" || id === "expressionReplace") {
                if (raw === "") { activeComp(); fail("Preview expression changes first."); }
                if (scope || typeof raw !== "string" || raw.length > 2000000) { fail("Invalid expression request."); }
                args = savedJSON.parse(decodeURIComponent(raw));
                if (!savedJSON.array(args)) { fail("Invalid expression request."); }
                if (id === "expressionScan" && args.length === 1) { return reply(expressionReview.scan(args[0])); }
                if (id === "expressionPage" && args.length === 2) { return reply(expressionReview.page(args[0],args[1])); }
                if (id !== "expressionReplace" || args.length !== 2) { fail("Invalid expression request."); }
                meta = catalog[id];
                steps = handlers[id](args);
            } else {
            if (id === "animationSelection" && raw === "") {
                var item=app.project && app.project.activeItem, ids=[];
                if (!(item instanceof CompItem)) { return reply(["ok",""]); }
                var selected=item.selectedLayers;
                for (i=0;i<selected.length;i++) { ids.push(selected[i].id); }
                return reply(["ok",item.id+":"+ids.sort().join(",")]);
            }
            if (id === "inspectMotion" && raw === "") { return inspectMotion(); }
            if (id === "inspectAnimations" && raw === "") { return inspectAnimations(); }
            if (id === "removeMotion" && raw === "") { raw="0,2"; }
            if ((id==="editFader" || id==="editReveal" || id==="removeMotion" && scope) && scope!==animationSnapshot().scope) {
                fail("The selection or animation changed. Refresh the manager.");
            }
            if (id === "textMotion" && (!scope || (scope !== animationSnapshot().scope))) {
                fail("The selection or its motion changed. Refresh the motion editor.");
            }
            if (id === "compositionInfo" && raw === "") { return reply(compositionFields()); }
            if (id === "savedButtonList" && (raw === "" || raw === "2" || raw === "2,1")) { return reply(["ok"].concat(savedLibrary.rows(raw !== "",raw === "2,1"))); }
            if (/^saved(Import|Export|Rename|Delete|LibraryInfo|ChooseFolder|ResetFolder|ExportPack|ImportPack)$/.test(id)) { return reply(savedLibrary.manage(id,raw)); }
            if (id === "ping") { return reply(["ok", "Connected", app.version, app.buildNumber, $.os]); }
            if ((id === "sourceComp" || id === "trimAbove" || id === "trimBelow" || id === "sequence" || id === "freezeLastFrame" || id === "reverseKeys") && raw === "") { raw = "0"; }
            if (id === "trimKeys" && raw === "") { raw = "0,0"; }
            if (id === "align" && /^[0-2]$/.test(raw)) {
                raw = ((raw === "2" || (raw === "0" && activeComp().selectedLayers.length > 1)) ? "1" : "0") + ",0";
            }
            if (!catalog.hasOwnProperty(id) || !handlers.hasOwnProperty(id)) { fail("Unknown command."); }
            meta = catalog[id]; bits = raw === "" ? [] : raw.split(",");
            var relative=false, fader=id==="autoFader";
            if ((fader || id==="textMoveIn" || id==="textMoveOut" || id==="textMoveBoth") &&
                bits.length===meta.params.length+1 && bits[bits.length-1]==="1") { bits.pop();relative=true; }
            if (id==="recallSaved" && bits.length===1) { bits.push("1"); }
            if (bits.length !== meta.params.length) { fail("Invalid parameter count."); }
            for (i = 0; i < bits.length; i++) {
                if (id==="recallSaved" && i===0) {
                    if (!savedLibrary.valid(bits[0])) { fail("Invalid saved button ID."); }
                    args.push(bits[0]);continue;
                }
                n = Number(bits[i]); p = meta.params[i];
                if (!/^[0-9]+$/.test(bits[i]) || n < p[0] || n > p[1]) { fail("Parameter outside allowed range."); }
                args.push(n);
            }
            if (relative) {
                var distanceIndex=fader?6:2,side=args[fader?5:1],reference=activeComp();
                if (args[distanceIndex]>100) { fail("Distance exceeds 100% of the composition."); }
                args[distanceIndex]=Math.round(args[distanceIndex]*(side<2?reference.height:reference.width)/100);
            }
            steps = handlers[id](args);
            }
            if (!steps.length) { return reply(["ok", steps.message || "Already up to date."]); }
            app.beginUndoGroup("AE Tools · " + meta.title); opened = true;
            for (i = 0; i < steps.length; i++) { attempted++; steps[i](); }
        } catch (e) { error = e; }
        finally {
            if (opened) {
                try { app.endUndoGroup(); } catch (endError) { cleanup = String(endError); }
            }
        }
        if (error || cleanup) {
            return reply(["error", error ? String(error) : "Could not close Undo group.", error ? (error.line || "") : "",
                error && error.fileName ? String(error.fileName).split(/[\\\/]/).pop() : "", attempted, cleanup]);
        }
        return reply(["ok", steps.message || meta.title + " complete."]);
    }
    /* GENERATED_CATALOG */
    catalog.recallSaved = {title:"Insert saved button",params:[null,[0,1]]};
    /* REGISTER_MODULES */
    return {run: dispatch};
}());
