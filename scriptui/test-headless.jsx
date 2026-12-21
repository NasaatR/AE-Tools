// AE_HEADLESS_OWNS_SCOPES: script
// Replace PANEL_PATH with the absolute JSX path in a temporary copy before running ae_headless.
(function () {
    if (typeof Window !== "undefined" || typeof AE_HEADLESS_RESULT === "undefined") {
        throw new Error("Run only with ae_headless on a disposable project copy.");
    }
    var api = $.evalFile(new File("PANEL_PATH"));
    function check(ok, label) { if (!ok) { throw new Error(label); } }
    var comps = 0, count = 0, i, j, k, c, rows, l, id, first, pref = api.defaults(), engines = {};
    var text, guide, adj, muted, originalTime, vo;
    for (i = 1; i <= app.project.numItems; i++) {
        c = app.project.item(i);
        if (!(c instanceof CompItem) || c.parentFolder.name !== "01 RENDER") { continue; }
        rows = api.scan(c);
        check(rows.length >= 2 && rows.length === c.numLayers, "Detection: " + c.name);
        comps++;
        count += rows.length;
        first = c;
        c.time = c.frameDuration * 10;
        originalTime = c.time;
        for (j = 0; j < rows.length; j++) {
            id = rows[j].id;
            engines[rows[j].engine] = true;
            api.apply(c, id, "solo", pref);
            for (k = 1; k <= c.numLayers; k++) {
                l = c.layer(k);
                check(l.solo === (l.id === id), "Wrong solo");
                check(l.enabled && (!l.hasAudio || l.audioEnabled), "Disabled switch");
                if (l.hasAudio) { check(l.audioActive === (l.id === id), "Wrong audio output"); }
            }
            check(c.time === originalTime, "Playhead drift");
        }
        check(api.step(api.scan(c), 1).id === rows[0].id, "Next wrap");
        api.apply(c, id, "top", pref);
        check(c.layer(1).id === id && c.layer(1).label === 9 && c.layer(1).solo, "Promotion");
        check(api.step(api.scan(c), -1).id === rows[rows.length - 2].id, "Previous wrap");
        if (comps === 1) {
            app.executeCommand(16); // Undo in the disposable worker only.
            check(c.layer(1).id === rows[0].id && c.layer(rows.length).id === id, "Undo order");
            check(c.layer(rows.length).solo, "Undo must preserve the previous solo");
        }
        api.apply(c, null, "off", pref);
        for (j = 1; j <= c.numLayers; j++) { check(!c.layer(j).solo, "Solo off"); }
    }
    check(comps > 0, "No review comps");
    check(engines.Seedance && engines.HappyWan && engines["Muse 2"], "Expected engine labels");
    c = first;
    l = c.layer(2);
    l.enabled = false;
    l.audioEnabled = false;
    l.inPoint = 1;
    l.locked = true;
    id = l.id;
    text = c.layers.addText("Overlay");
    text.locked = true;
    guide = c.layers.add(l.source);
    guide.guideLayer = true;
    adj = c.layers.addSolid([1, 1, 1], "Adjustment", 100, 100, 1);
    adj.adjustmentLayer = true;
    muted = c.layers.addNull();
    muted.enabled = false;
    var audioFile = new File(app.project.file.parent.fsName + "/test-vo.wav");
    if (audioFile.exists) {
        vo = c.layers.add(app.project.importFile(new ImportOptions(audioFile)));
        vo.audioEnabled = true;
        vo.locked = true;
    }
    check(api.scan(c).length === rows.length, "Extras listed");
    pref.jump = true;
    api.apply(c, id, "top", pref);
    check(c.layer(1).id === id && l.locked && l.enabled && l.audioEnabled, "Lock restore");
    check(text.solo && text.locked && adj.solo && guide.solo && !muted.enabled, "Pin extras");
    if (vo) { check(vo.audioActive && vo.locked && vo.solo, "Pinned VO"); }
    check(Math.abs(c.time - l.inPoint) < c.frameDuration, "Jump");
    pref.keepExtras = false;
    api.apply(c, id, "solo", pref);
    check(!text.solo && !adj.solo && !guide.solo && text.locked, "Unpin");
    if (vo) { check(!vo.audioActive && vo.audioEnabled && vo.locked, "Unpinned VO"); }
    AE_HEADLESS_RESULT = {ok: true, comps: comps, takes: count, engines: engines, extras: true,
        undo: true, vo: !!vo, render: api.openRender()};
})();
