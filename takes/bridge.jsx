// ExtendScript entry point, built by tools/build-takes.js. Numeric commands only.
var TakeSwitcher = (function () {
    var title = "Take Switcher", legacyTitle = "Mosaic Take Switcher", keys = ["keepExtras", "jump", "audio"];
    /* controller */

    var bound, binding = new Date().getTime(), previous = "", revision = -1, lastTime = -1, skipped = 0;
    function current() {
        var item = app.project && app.project.activeItem;
        return item instanceof CompItem ? item : null;
    }
    function pack(c, message) {
        var rows = scan(c), i, r, layer, fields, result = [];
        for (i = 0; i < rows.length; i++) {
            r = rows[i];
            layer = c.layer(r.index);
            fields = [r.id, r.index, encodeURIComponent(r.name), encodeURIComponent(r.engine),
                r.dur, Number(r.solo), layer.hasAudio ? Number(layer.audioEnabled) : 2,
                layer.source.width, layer.source.height, Number(r.enabled), Number(r.top),
                Math.round(r.inPt * 1000) / 1000, Math.round(r.outPt * 1000) / 1000,
                r.label, r.slot, Number(r.active)];
            result.push(fields.join(","));
        }
        var cTime = c ? Math.round(c.time * 1000) / 1000 : 0;
        var cDur = c ? Math.round(c.duration * 1000) / 1000 : 0;
        var fps = c && c.frameDuration > 0 ? Math.round((1 / c.frameDuration) * 1000) / 1000 : 24;
        var state = [binding, c ? c.id : 0, encodeURIComponent(c ? c.name : ""), result.join(";"),
            cTime, cDur, fps].join("|");
        skipped = 0;
        revision = app.project ? app.project.revision : -1;
        lastTime = c ? Math.round(c.time * 1000) : -1;
        var same = previous === state;
        previous = state;
        return same && message === null ? "=" : state + "|" + encodeURIComponent(message || "");
    }
    function run(op, ticket, id, flags) {
        try {
            var c = current(), changed = c !== bound, note = "", p, tKey;
            if (changed) { binding++; bound = c; }
            tKey = c ? Math.round(c.time * 1000) : -1;
            // Reconcile switches periodically even when AE does not bump revision, and wake immediately on playhead move.
            if (op === 6 && !changed && previous && app.project &&
                    revision === app.project.revision && tKey === lastTime && ++skipped < 4) { return "="; }
            if (op === 0 || op === 6) { return pack(c, op === 6 ? null : ""); }
            if (op === 7) {
                p = settings(app.settings);
                return String(Number(p.keepExtras) + 2 * Number(p.jump) + 4 * Number(p.audio));
            }
            if (ticket !== binding || changed) { return pack(c, "Composition changed. Choose a take again."); }
            if (op === 5) { note = openRender(); }
            else if (op === 8) {
                if (!c) { throw new Error("Open a composition and refresh the panel."); }
                var fd = c.frameDuration > 0 ? c.frameDuration : 1 / 24;
                var maxT = Math.max(0, c.duration - fd);
                var rawT = Math.max(0, Math.min(id / 1000, maxT));
                c.time = Math.max(0, Math.min(Math.round(rawT / fd) * fd, maxT));
            } else {
                if (!c || !/^[1-49]$/.test(String(op)) || !/^[0-7]$/.test(String(flags))) {
                    throw new Error("Open a composition and refresh the panel.");
                }
                p = {keepExtras: !!(flags & 1), jump: !!(flags & 2), audio: !!(flags & 4)};
                var actionName = op === 9 ? "extras" : ["", "solo", "top", "off", "audio"][op];
                var multi = op === 2 && scan(c).slots.length > 1;
                apply(c, op < 3 ? id : null, actionName, p);
                if (op === 2) { note = multi ? "Promoted to top of shot" : "Promoted to layer 1"; }
            }
            c = current();
            if (c !== bound) { binding++; bound = c; }
            return pack(c, note);
        } catch (e) {
            previous = "";
            return "!" + encodeURIComponent(String(e));
        }
    }
    return {run: run};
})();
