// AE_HEADLESS_OWNS_SCOPES: script
(function () {
    if (typeof Window !== "undefined" || typeof AE_HEADLESS_RESULT === "undefined") {
        throw new Error("Run in ae_headless only, on a disposable copy.");
    }
    $.evalFile(new File("HOST_PATH"));
    function check(ok, msg) { if (!ok) { throw new Error(msg); } }
    function run(op, ticket, id, flags) {
        var result = TakeSwitcher.run(op, ticket, id, flags);
        if (result.charAt(0) === "!") { throw new Error(decodeURIComponent(result.substr(1))); }
        return result.split("|");
    }
    var comps = [], i, j, k, c, data, ticket, prev, before, rows, l, id, count = 0, start, old, r, stale = 0;
    for (i = 1; i <= app.project.numItems; i++) {
        c = app.project.item(i);
        if (c instanceof CompItem && c.parentFolder.name === "01 RENDER") { comps.push(c); }
    }
    check(comps.length > 1, "Need multiple 01 RENDER review stacks");
    for (i = 0; i < comps.length; i++) {
        c = comps[i];
        c.openInViewer();
        before = app.project.revision;
        data = run(6, 0, 0, 5);
        check(data.length === 8 && +data[1] === c.id && decodeURIComponent(data[2]) === c.name, "Tab detection");
        ticket = +data[0];
        check(run(6, 0, 0, 5)[0] === "=" && app.project.revision === before, "Read changed project");
        if (prev) {
            check(run(3, prev, 0, 5)[7] && app.project.revision === before, "Stale action executed");
            stale++;
        }
        prev = ticket;
        rows = data[3].split(";");
        check(rows.length === c.numLayers && rows.length >= 2, "Take count");
        start = c.time;
        for (j = 0; j < rows.length; j++) {
            id = +rows[j].split(",")[0];
            r = run(1, ticket, id, 5);
            check(+r[0] === ticket && c.time === start, "Drift");
            for (k = 1; k <= c.numLayers; k++) {
                l = c.layer(k);
                check(l.solo === (l.id === id) && l.enabled && (!l.hasAudio || l.audioEnabled), "Switches");
                if (l.hasAudio && start >= l.inPoint && start < l.outPoint) {
                    check(l.audioActive === l.solo, "Audio output");
                }
            }
            count++;
        }
        old = c.layer(1).id;
        run(2, ticket, id, 5);
        check(c.layer(1).id === id && c.layer(1).label === 9, "Promote");
        if (i === 0) {
            app.executeCommand(16);
            check(c.layer(1).id === old && c.layer(c.numLayers).solo, "Undo");
            ticket = +run(0, 0, 0, 5)[0];
        }
        run(3, ticket, 0, 5);
        for (k = 1; k <= c.numLayers; k++) { check(!c.layer(k).solo, "Solo off"); }
    }
    AE_HEADLESS_RESULT = {ok:true, comps:comps.length, takes:count, rejected:stale,
        opened:decodeURIComponent(run(5,ticket,0,5)[7]), undo:true};
})();
