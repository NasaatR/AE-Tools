function rangeEdit(layer, lo, hi, fd) {
    var old = timelineEdges(layer);
    return {apply:function () { writeEdges(layer,lo,hi,fd); },
        restore:function () { writeEdges(layer,old.lo,old.hi,fd); }};
}
function commitEdits(edits) {
    if (!edits.length) { return []; }
    return [function () {
        var i, recovery = "";
        try { for (i=0; i<edits.length; i++) { edits[i].apply(); } }
        catch (err) {
            for (; i>=0; i--) {
                try { edits[i].restore(); } catch (restoreError) { recovery = " Use Undo to restore the full selection."; }
            }
            if (recovery) { fail(String(err) + recovery); }
            throw err;
        }
    }];
}
function trimNeighbor(direction, overlap) {
    var comp=activeComp(), layers=selection(comp,true,true), fd=comp.frameDuration, edits=[];
    var i,l,ref,current,target,lo,hi,edge=0,same=0;
    for (i=0; i<layers.length; i++) {
        l=layers[i];
        if (l.index+direction<1 || l.index+direction>comp.numLayers) { edge++; continue; }
        ref=comp.layer(l.index+direction);
        current=timelineEdges(l); target=timelineEdges(ref);
        lo=overlap ? Math.max(current.lo,target.lo) : target.lo;
        hi=overlap ? Math.min(current.hi,target.hi) : target.hi;
        if (hi<=lo) { fail("Layer " + l.index + " does not overlap its neighbor. Choose Match both edges."); }
        if (edgesMatch(l,lo,hi,fd)) { same++; } else { edits.push(rangeEdit(l,lo,hi,fd)); }
    }
    if (edge===layers.length) { fail("The selected layer has no neighbor " + (direction>0?"below.":"above.")); }
    var steps=commitEdits(edits);
    steps.message="Trim: " + edits.length + " changed, " + same + " already matched" +
        (edge ? ", " + edge + " without a neighbor" : "") + ".";
    return steps;
}
register("trimBelow", function (args) { return trimNeighbor(1,args[0]===1); });
register("trimAbove", function (args) { return trimNeighbor(-1,args[0]===1); });
register("trimKeys", function (args) {
    var comp = activeComp(), layers = selection(comp, true, true), fd = comp.frameDuration, steps = [], found = false;
    var selectedOnly = args[0] === 1, edgeMode = args[1];
    // Layers expose several top-level groups only by match name, including Transform and Contents.
    var named = ["ADBE Transform Group", "ADBE Text Properties", "ADBE Root Vectors Group",
        "ADBE Effect Parade", "ADBE Mask Parade", "ADBE Time Remapping", "ADBE Audio Group",
        "ADBE Camera Options Group", "ADBE Light Options Group", "ADBE Material Options Group",
        "ADBE Layer Styles", "ADBE Extrsn Options Group", "ADBE Plane Options Group",
        "ADBE Layer Overrides", "ADBE MTrackers"];
    function scan(p, range) {
        if (!p || p.matchName === "ADBE Marker") { return; }
        if (p.propertyType == PropertyType.PROPERTY) {
            try {
                if (p.numKeys > 0) {
                    range.first = Math.min(range.first, p.keyTime(1));
                    range.last = Math.max(range.last, p.keyTime(p.numKeys));
                }
            } catch (unreadableProp) {}
        } else {
            for (var k = 1; k <= p.numProperties; k++) { scan(p.property(k), range); }
        }
    }
    for (var i = 0; i < layers.length; i++) {
        var layer = layers[i], range = { first: Infinity, last: -Infinity }, seen = {}, j, p;
        if (selectedOnly) {
            var sel = layer.selectedProperties || [];
            for (j = 0; j < sel.length; j++) { scan(sel[j], range); }
        } else {
            for (j = 1; j <= layer.numProperties; j++) {
                p = layer.property(j);
                if (p) { seen[p.matchName] = true; scan(p, range); }
            }
            for (j = 0; j < named.length; j++) {
                if (!seen[named[j]]) { scan(layer.property(named[j]), range); }
            }
        }
        if (range.first === Infinity) { continue; }
        var edges = timelineEdges(layer);
        var a = edgeMode === 2 ? edges.lo : Math.max(edges.lo, Math.floor(range.first / fd + 0.000001) * fd);
        var b = edgeMode === 1 ? edges.hi : Math.min(edges.hi, (Math.floor(range.last / fd + 0.000001) + 1) * fd);
        if (b - a < fd - 0.000001) { continue; }
        found = true;
        if (!edgesMatch(layer,a,b,fd)) { steps.push(rangeEdit(layer,a,b,fd)); }
    }
    if (!found) { fail(selectedOnly ? "No keys on selected properties intersect the selected layers." : "No animation keys intersect the selected layers."); }
    return commitEdits(steps);
});
register("workArea", function () {
    var comp=activeComp(), ls=selection(comp,false,true), fd=comp.frameDuration, lo=Infinity, hi=-Infinity, i,e;
    for (i=0;i<ls.length;i++) { e=timelineEdges(ls[i]); lo=Math.min(lo,e.lo); hi=Math.max(hi,e.hi); }
    // Cover subframe edges, with tolerance only for floating-point noise at an existing frame.
    var a=Math.max(0,Math.floor(lo/fd+0.000001)*fd);
    var b=Math.min(comp.duration,Math.ceil(hi/fd-0.000001)*fd);
    span(a,b,fd);
    var old=comp.workAreaStart, oldDuration=comp.workAreaDuration;
    function matches(start,duration) {
        return nearTime(comp.workAreaStart,start,fd) && nearTime(comp.workAreaDuration,duration,fd);
    }
    function setRange(start,duration) {
        // A short legal intermediate span can move to either end of the composition.
        comp.workAreaDuration=fd;
        comp.workAreaStart=start;
        comp.workAreaDuration=duration;
        if (!matches(start,duration)) { comp.workAreaStart=start; comp.workAreaDuration=duration; }
        if (!matches(start,duration)) { fail("AE kept work area " + comp.workAreaStart + " + " + comp.workAreaDuration + " s."); }
    }
    var steps=[];
    if (!matches(a,b-a)) { steps.push(function () {
        try { setRange(a,b-a); } catch (err) {
            try { setRange(old,oldDuration); } catch (restoreError) { fail(String(err)+" Use Undo to restore the work area."); }
            throw err;
        }
    }); }
    steps.message="Work area " + (steps.length?"set":"already matched") + ": " + Math.round((b-a)/fd) + " frames (" +
        a.toFixed(4) + "–" + b.toFixed(4) + " s).";
    return steps;
});
register("sequence", function (args) {
    var comp = activeComp(), ls = selection(comp, true, true), fd = comp.frameDuration, steps = [], i, cursor, start, delta;
    if (ls.length < 2) { fail("Select at least two layers."); }
    ls.sort(function (a,b) { return a.index-b.index; });
    var firstEdges = timelineEdges(ls[0]), overlap = (args[0] || 0) * fd, prevSpan = firstEdges.hi - firstEdges.lo;
    cursor = firstEdges.hi;
    function move(l, t, expected) {
        var previous=l.startTime, e=timelineEdges(l);
        return {apply:function () {
            l.startTime=t;
            if (!nearTime(l.startTime,t,fd) ||
                !edgesMatch(l,expected,expected+e.hi-e.lo,fd)) {
                fail("AE could not sequence layer " + l.index + " at " + expected.toFixed(4) + " s.");
            }
        },restore:function () { l.startTime=previous; }};
    }
    for (i = 1; i < ls.length; i++) {
        var edges = timelineEdges(ls[i]), spanLen = edges.hi - edges.lo;
        if (overlap > 0 && (overlap >= prevSpan - 0.000001 || overlap >= spanLen - 0.000001)) {
            fail("Overlap must be shorter than each selected layer.");
        }
        var targetLo = cursor - overlap;
        delta = targetLo - edges.lo; start = ls[i].startTime + delta; cursor = targetLo + spanLen; prevSpan = spanLen;
        if (cursor > comp.duration + 0.000001 || Math.abs(start) > 10800 || Math.abs(targetLo) > 10800) { fail("Sequence would exceed the composition or timeline bounds."); }
        if (Math.abs(delta) > 0.000001) { steps.push(move(ls[i],start,targetLo)); }
    }
    return commitEdits(steps);
});
register("trimComp", function () {
    var comp = activeComp(), duration = comp.workAreaDuration;
    if (Math.abs(comp.workAreaStart) < 0.000001 && Math.abs(duration - comp.duration) < 0.000001) { return []; }
    return [function () {
        var viewer = comp.openInViewer();
        if (!viewer) { fail("Could not open the composition viewer."); }
        viewer.setActive();
        if (app.project.activeItem !== comp) { fail("Could not activate the target composition."); }
        // AE's native Trim Comp to Work Area command, independent of localized menu labels.
        app.executeCommand(2360);
        if (Math.abs(duration - comp.duration) > comp.frameDuration * 0.01) {
            fail("After Effects did not trim the active composition. Check its work area.");
        }
    }];
});
