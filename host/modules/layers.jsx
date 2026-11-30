function valueEdit(property,key,before,after) {
    function write(v) {
        if (key) { property.setValueAtKey(key,v); } else { property.setValue(v); }
    }
    return {apply:function(){write(after);},restore:function(){write(before);}};
}
function planPositionEdits(edits,channels,offset,time) {
    for (var axis=0;axis<channels.length;axis++) {
        var p=channels[axis],count=p.numKeys || 0;
        for (var key=count?1:0;key<=count;key++) {
            var value=key?p.keyValue(key):editableOffset(p,time),next;
            if (channels.length===1) {
                next=[value[0]+offset[0],value[1]+offset[1]];
                if (value.length===3) { next.push(value[2]); }
            } else { next=value+offset[axis]; }
            edits.push(valueEdit(p,key,value,next));
        }
    }
}
register("anchor", function (args) {
    var comp = activeComp(), layers = selection(comp, true, true), steps = [];
    var point = args[0];
    function plan(layer) {
        var t = ordinary2D(layer), anchor = t.property("ADBE Anchor Point"), position = t.property("ADBE Position");
        var old = anchor.value, scale = t.property("ADBE Scale").value;
        var rect = layer.sourceRectAtTime && layer.sourceRectAtTime(comp.time, layer.matchName === "ADBE Vector Layer");
        if (!rect) { fail("Invalid layer bounds."); }
        var rad = t.property("ADBE Rotate Z").value * Math.PI / 180;
        var x = rect.left + rect.width * (point % 3) / 2, y = rect.top + rect.height * Math.floor(point / 3) / 2;
        var sourceAspect = (layer.source && layer.source.pixelAspect) || comp.pixelAspect || 1;
        var parentAspect = (layer.parent && layer.parent.source && layer.parent.source.pixelAspect) || comp.pixelAspect || 1;
        var dx = (x - old[0]) * scale[0] / 100 * sourceAspect, dy = (y - old[1]) * scale[1] / 100;
        if (!isFinite(x + y + dx + dy + rad + sourceAspect + parentAspect)) { fail("Invalid layer bounds."); }
        if (x === old[0] && y === old[1]) { return; }
        var offset = [(dx * Math.cos(rad) - dy * Math.sin(rad)) / parentAspect, dx * Math.sin(rad) + dy * Math.cos(rad)];
        var channels = position.dimensionsSeparated ?
            [position.getSeparationFollower(0), position.getSeparationFollower(1)] : [position];
        for (var i = 0; i < channels.length; i++) {
            if (!channels[i] || (channels[i].expressionEnabled && !ownedFaderChannel(channels[i]))) { fail("Position must be editable."); }
        }
        steps.push(valueEdit(anchor,0,old,old.length===3?[x,y,old[2]]:[x,y]));
        planPositionEdits(steps,channels,offset,comp.time);
    }
    var i; for (i = 0; i < layers.length; i++) { plan(layers[i]); }
    return commitEdits(steps);
});
register("parent", function (args) {
    var comp = activeComp(), layers = selection(comp, true, true), steps = [], i;
    function plan(group) {
        var centers = [], owners = {}, topLevel = [], use3D = false, top = group[0], from = Infinity, to = -Infinity, j, l, r, transform, point, ancestor;
        for (j = 0; j < group.length; j++) { owners[group[j].index] = true; }
        for (j = 0; j < group.length; j++) {
            l = group[j];
            if (l.index < top.index) { top = l; }
            var edge = timelineEdges(l);
            from = Math.min(from, edge.lo); to = Math.max(to, edge.hi);
            transform = l.property("ADBE Transform Group");
            if (!transform || !transform.property("ADBE Position")) { fail("Select layers with a Position property."); }
            ancestor = l.parent;
            while (ancestor && !owners[ancestor.index]) { ancestor = ancestor.parent; }
            if (!ancestor) { topLevel.push(l); }
            if (l.threeDLayer || !transform.property("ADBE Anchor Point")) { use3D = true; }
            point = [0, 0, 0];
            if (transform.property("ADBE Anchor Point")) {
                point = transform.property("ADBE Anchor Point").value;
                if (l.hasVideo && !l.nullLayer) {
                    r = l.sourceRectAtTime(comp.time, l.matchName === "ADBE Vector Layer");
                    point = [r.left + r.width / 2, r.top + r.height / 2, 0];
                }
            }
            centers.push([point[0], point[1], point.length > 2 ? point[2] : 0]);
        }
        var shared = topLevel.length ? topLevel[0].parent : null;
        for (j = 1; j < topLevel.length; j++) {
            if (topLevel[j].parent !== shared) { shared = null; break; }
        }
        return function () {
            var control = comp.layers.addNull(to-from), k, pos, center, sum = [], changed = [];
            try {
                control.name = group.length === 1 ? group[0].name + " · Control" : "Selection · Control";
                control.label = 9;
                control.startTime = from;
                control.moveBefore(top);
                control.threeDLayer = use3D;
                if (shared) { control.setParentWithJump(shared); }
                pos = control.property("ADBE Transform Group").property("ADBE Position");
                // Resolve current layer indices after addNull. Sample all children before reparenting any.
                for (k = 0; k < group.length; k++) {
                    sum.push("thisComp.layer(" + group[k].index + ").toWorld([" + centers[k].join(",") + "])");
                }
                pos.expression = "var c = (" + sum.join(" + ") + ") / " + group.length +
                    "; c = hasParent ? parent.fromWorld(c) : c; " +
                    (use3D ? "[c[0],c[1],c.length > 2 ? c[2] : 0]" : "[c[0],c[1]]") + ";";
                center = pos.valueAtTime(comp.time, false);
                if (!pos.expressionEnabled || pos.expressionError || !isFinite(center[0] + center[1]) ||
                    (use3D && !isFinite(center[2]))) { fail(pos.expressionError || "Could not locate the selection center."); }
                pos.expression = "";
                pos.setValue(center);
                writeEdges(control,from,to,comp.frameDuration);
                for (k=0;k<topLevel.length;k++) {
                    changed.push([topLevel[k],topLevel[k].parent]);
                    topLevel[k].parent=control;
                }
                if (!edgesMatch(control,from,to,comp.frameDuration)) { writeEdges(control,from,to,comp.frameDuration); }
            } catch (err) {
                var recovered=true;
                for (k=changed.length-1;k>=0;k--) {
                    try { if (changed[k][0].parent===control) { changed[k][0].parent=changed[k][1]; } }
                    catch (restoreError) { recovered=false; }
                }
                if (recovered) { try { control.remove(); } catch (removeError) { recovered=false; } }
                if (!recovered) { fail(String(err)+" Use Undo to restore the selection."); }
                throw err;
            }
            for (k=0;k<group.length;k++) { group[k].selected=false; }
            control.selected=true;
        };
    }
    if (args[0] === 1) {
        for (i = 0; i < layers.length; i++) { steps.push(plan([layers[i]])); }
    } else { steps.push(plan(layers)); }
    if (steps.length === 1) {
        var bounds=timelineEdges(layers[0]), next;
        for (i=1;i<layers.length;i++) {
            next=timelineEdges(layers[i]);
            bounds.lo=Math.min(bounds.lo,next.lo); bounds.hi=Math.max(bounds.hi,next.hi);
        }
        steps.message="Parent to null: " + bounds.lo.toFixed(4) + "–" + bounds.hi.toFixed(4) + " s.";
    }
    return steps;
});
