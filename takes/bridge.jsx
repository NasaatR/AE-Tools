// ExtendScript entry point, built by tools/build-takes.js. Numeric commands only.
var MosaicTakes = (function () {
    var title = "Mosaic Take Switcher", keys = ["keepExtras", "jump", "audio"];
    /* controller */

    var bound, binding = new Date().getTime(), previous = "", revision = -1, skipped = 0;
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
                layer.source.width, layer.source.height, Number(layer.enabled), Number(layer.label === 9 && r.index === 1)];
            result.push(fields.join(","));
        }
        var state = [binding, c ? c.id : 0, encodeURIComponent(c ? c.name : ""), result.join(";")].join("|");
        skipped = 0;
        revision = app.project ? app.project.revision : -1;
        var same = previous === state;
        previous = state;
        return same && message === null ? "=" : state + "|" + encodeURIComponent(message || "");
    }
    function run(op, ticket, id, flags) {
        try {
            var c = current(), changed = c !== bound, note = "", p;
            if (changed) { binding++; bound = c; }
            // Even when AE does not increment revision, reconcile the switches periodically.
            if (op === 6 && !changed && previous && app.project &&
                    revision === app.project.revision && ++skipped < 4) { return "="; }
            if (op === 0 || op === 6) { return pack(c, op === 6 ? null : ""); }
            if (op === 7) {
                p = settings(app.settings);
                return String(Number(p.keepExtras) + 2 * Number(p.jump) + 4 * Number(p.audio));
            }
            if (ticket !== binding || changed) { return pack(c, "Composition changed. Choose a take again."); }
            if (op === 5) { note = openRender(); }
            else {
                if (!c || !/^[1-4]$/.test(String(op)) || !/^[0-7]$/.test(String(flags))) {
                    throw new Error("Open a composition and refresh the panel.");
                }
                p = {keepExtras: !!(flags & 1), jump: !!(flags & 2), audio: !!(flags & 4)};
                apply(c, op < 3 ? id : null, ["", "solo", "top", "off", "audio"][op], p);
                if (op === 2) { note = "Promoted to layer 1"; }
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
