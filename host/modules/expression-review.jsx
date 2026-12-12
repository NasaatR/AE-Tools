// Read-only enumeration and one-shot, exact-text change sets. Never eval search data.
var expressionReview = (function () {
    var pending = null, serial = 0;
    var named = ["ADBE Transform Group","ADBE Text Properties","ADBE Root Vectors Group",
        "ADBE Effect Parade","ADBE Mask Parade","ADBE Time Remapping","ADBE Audio Group",
        "ADBE Camera Options Group","ADBE Light Options Group","ADBE Material Options Group",
        "ADBE Extrsn Options Group","ADBE Plane Options Group","ADBE Layer Styles",
        "ADBE Layer Overrides","ADBE MTrackers","ADBE Marker"];
    function inspect(scope) {
        var project = app.project, comps = [], rows = [], refs = [], seen = 0, bytes = 0;
        var i, j, item, layer, engine = project && project.expressionEngine;
        if (!project) { fail("Open an After Effects project."); }
        if (scope === "active") { comps.push(activeComp()); }
        else if (scope === "project") {
            for (i = 1; i <= project.numItems; i++) {
                item = project.item(i);
                if (item instanceof CompItem) { comps.push(item); }
            }
        } else { fail("Invalid expression scope."); }
        function visit(p, path, key, depth) {
            var a, child, text, n, track, indexed = {};
            if (!p || depth > 80 || ++seen > 500000) { fail("Expression scan incomplete. Use a smaller scope."); }
            if (depth && (p.propertyType === PropertyType.PROPERTY || typeof p.numProperties !== "number")) {
                if (!p.canSetExpression) { return; }
                text = p.expression;
                if (typeof text !== "string" || !text.length) { return; }
                bytes += text.length + path.length;
                if (text.length > 32768 || rows.length >= 10000 || bytes > 4000000) {
                    fail("Expression review limit exceeded. Use a smaller scope.");
                }
                rows.push({comp:item.name, compId:item.id, layer:layer.name, layerId:layer.id, index:layer.index,
                    path:path, key:key, before:text, enabled:p.expressionEnabled === true, locked:layer.locked === true,
                    invalid:!!p.expressionError});
                refs.push(p);
                return;
            }
            n = p.numProperties;
            for (a = 1; a <= n; a++) {
                child = p.property(a);
                if (!child) { fail("Cannot inspect a property. Preview again."); }
                indexed["m:" + child.matchName] = true;
                track = (path ? path + " / " : "") + child.name;
                visit(child, track, key + "/" + a + ":" + child.matchName, depth + 1);
            }
            // Layer.numProperties exposes only indexed groups. Also visit named layer roots once.
            if (depth === 0) {
                for (a = 0; a < named.length; a++) {
                    if (indexed["m:" + named[a]]) { continue; }
                    child = p.property(named[a]);
                    if (child) { visit(child, String(child.name), "/" + named[a], 1); }
                }
            }
        }
        for (i = 0; i < comps.length; i++) {
            item = comps[i];
            for (j = 1; j <= item.numLayers; j++) {
                layer = item.layer(j);
                visit(layer, "", "", 0);
            }
        }
        return {root:project.rootFolder, scope:scope, engine:String(engine || ""), comps:comps,
            rows:rows, refs:refs};
    }
    function check(id) {
        if (!pending || pending.id !== id || new Date().getTime() - pending.time > 600000) {
            fail("Expression preview expired. Preview again.");
        }
        return pending;
    }
    function scan(scope) {
        var i, data, page = [], size = 0;
        pending = null;
        data = inspect(scope);
        data.pages = [];
        for (i = 0; i < data.rows.length; i++) {
            size += data.rows[i].before.length + data.rows[i].path.length + 256;
            if (size > 32000 && page.length) {
                data.pages.push(savedJSON.stringify(page));
                page = []; size = data.rows[i].before.length;
            }
            page.push(data.rows[i]);
        }
        if (page.length) { data.pages.push(savedJSON.stringify(page)); }
        data.time = new Date().getTime();
        data.id = "expr-" + data.time + "-" + (++serial);
        pending = data;
        return ["ok", data.id, data.pages.length, data.rows.length, data.comps.length, data.engine];
    }
    function page(id, n) {
        var data = check(id);
        if (typeof n !== "number" || n !== Math.floor(n) || n < 0 || n >= data.pages.length) { fail("Invalid page."); }
        return ["ok", data.pages[n]];
    }
    function write(prop, text, enabled, verify) {
        prop.expression = text;
        if (verify && text && prop.expressionError) { fail("AE rejected expression: " + prop.expressionError); }
        if (prop.expressionEnabled !== enabled) { prop.expressionEnabled = enabled; }
        if (prop.expression !== text || prop.expressionEnabled !== enabled) { fail("Expression readback mismatch."); }
    }
    function prepare(args) {
        var captured = check(args[0]), changes = args[1], now, i, entry, index, prev = -1;
        var steps = [], stale = "Expressions or project changed. Preview again.";
        pending = null;
        if (!savedJSON.array(changes) || !changes.length || changes.length > captured.rows.length) { fail("Invalid change set."); }
        now = inspect(captured.scope);
        if (now.root !== captured.root || now.engine !== captured.engine ||
                now.comps.length !== captured.comps.length || now.rows.length !== captured.rows.length) { fail(stale); }
        for (i = 0; i < now.comps.length; i++) { if (now.comps[i] !== captured.comps[i]) { fail(stale); } }
        for (i = 0; i < now.rows.length; i++) {
            if (savedJSON.stringify(now.rows[i]) !== savedJSON.stringify(captured.rows[i])) { fail(stale); }
        }
        for (i = 0; i < changes.length; i++) {
            entry = changes[i];
            if (!savedJSON.array(entry) || entry.length !== 2) { fail("Invalid expression change."); }
            index = entry[0];
            if (typeof index !== "number" || Math.floor(index) !== index || index <= prev || index >= now.rows.length ||
                    typeof entry[1] !== "string" || entry[1].length > 32768 || entry[1].indexOf("\x00") >= 0 ||
                    entry[1] === now.rows[index].before || now.rows[index].locked) { fail("Invalid or locked expression target."); }
            prev = index;
        }
        steps.push(function () {
            var j, k, row, prop, text, touched = 0, failures = 0, reason;
            try {
                for (j = 0; j < changes.length; j++) {
                    k = changes[j][0]; text = changes[j][1]; row = now.rows[k]; prop = now.refs[k];
                    if (!prop.canSetExpression || prop.expression !== row.before) { fail(stale); }
                    touched++;
                    write(prop, text, !!text && row.enabled, true);
                }
                for (j = 0; j < changes.length; j++) {
                    k = changes[j][0]; prop = now.refs[k]; row = now.rows[k]; text = changes[j][1];
                    if (prop.expression !== text || prop.expressionEnabled !== (!!text && row.enabled) || (text && prop.expressionError)) {
                        fail("Final validation failed. " + (prop.expressionError || ""));
                    }
                }
            } catch (e) {
                reason = (row ? row.comp + " / " + row.layer + " / " + row.path + ": " : "") + String(e);
                for (j = touched - 1; j >= 0; j--) {
                    k = changes[j][0]; row = now.rows[k];
                    try { write(now.refs[k], row.before, row.enabled, false); } catch (restoreError) { failures++; }
                }
                e.message = reason + (failures ? " Recovery unconfirmed for " + failures + " properties. Inspect and Undo." : " Original text restored.");
                throw e;
            }
        });
        steps.message = "Updated expressions: " + changes.length;
        return steps;
    }
    return {scan:scan, page:page, prepare:prepare};
}());
register("expressionReplace", expressionReview.prepare);

