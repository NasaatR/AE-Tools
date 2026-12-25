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
        if (hi<=lo || hi-lo<fd-0.000001) { fail("Layer " + l.index + " does not overlap its neighbor. Choose Match both edges."); }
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
var timelinePropertyGroups = [
    "ADBE Transform Group", "ADBE Text Properties", "ADBE Root Vectors Group",
    "ADBE Effect Parade", "ADBE Mask Parade", "ADBE Time Remapping", "ADBE Audio Group",
    "ADBE Camera Options Group", "ADBE Light Options Group", "ADBE Material Options Group",
    "ADBE Layer Styles", "ADBE Extrsn Options Group", "ADBE Plane Options Group",
    "ADBE Layer Overrides", "ADBE MTrackers"
];
function scanLayerProperties(layer, selectedOnly, visitor) {
    function walk(p) {
        if (!p || p.matchName === "ADBE Marker") { return; }
        if (p.propertyType == PropertyType.PROPERTY) {
            visitor(p);
        } else {
            for (var k = 1; k <= p.numProperties; k++) { walk(p.property(k)); }
        }
    }
    var seen = {}, j, p;
    if (selectedOnly) {
        var sel = layer.selectedProperties || [];
        for (j = 0; j < sel.length; j++) { walk(sel[j]); }
        return;
    }
    for (j = 1; j <= layer.numProperties; j++) {
        p = layer.property(j);
        if (p) { seen[p.matchName] = true; walk(p); }
    }
    for (j = 0; j < timelinePropertyGroups.length; j++) {
        if (!seen[timelinePropertyGroups[j]]) { walk(layer.property(timelinePropertyGroups[j])); }
    }
}
function findKeyAtTime(prop, targetTime, eps) {
    var k;
    if (prop.nearestKeyIndex) {
        try {
            k = prop.nearestKeyIndex(targetTime);
            if (k >= 1 && k <= prop.numKeys && Math.abs(prop.keyTime(k) - targetTime) <= eps) { return k; }
        } catch (nearestErr) {}
    }
    for (k = 1; k <= prop.numKeys; k++) {
        if (Math.abs(prop.keyTime(k) - targetTime) <= eps) { return k; }
    }
    return 0;
}
register("trimKeys", function (args) {
    var comp = activeComp(), layers = selection(comp, true, true), fd = comp.frameDuration, steps = [], found = false;
    var selectedOnly = args[0] === 1, edgeMode = args[1];
    for (var i = 0; i < layers.length; i++) {
        var layer = layers[i], range = { first: Infinity, last: -Infinity };
        scanLayerProperties(layer, selectedOnly, function (p) {
            try {
                if (p.numKeys > 0) {
                    range.first = Math.min(range.first, p.keyTime(1));
                    range.last = Math.max(range.last, p.keyTime(p.numKeys));
                }
            } catch (unreadableProp) {}
        });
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
register("freezeLastFrame", function (args) {
    var comp = activeComp(), layers = selection(comp, true, false), fd = comp.frameDuration, eps = fd * 0.0001;
    var targetMode = args[0] || 0, edits = [];
    var holdInterp = typeof KeyframeInterpolationType !== "undefined" ? KeyframeInterpolationType.HOLD : 6614;
    var linearInterp = typeof KeyframeInterpolationType !== "undefined" ? KeyframeInterpolationType.LINEAR : 6612;
    function planFreeze(layer) {
        if (!layer.canSetTimeRemapEnabled) {
            fail("Freeze last frame supports footage and nested composition layers.");
        }
        var src = layer.source;
        if (!src || !(src instanceof FootageItem || src instanceof CompItem) || !src.hasVideo) {
            fail("Select video or nested composition layers.");
        }
        if (src instanceof FootageItem && src.mainSource && src.mainSource.isStill) {
            fail("Still images do not have motion frames to freeze.");
        }
        if (layer.stretch <= 0 || layer.outPoint - layer.inPoint < fd - eps) {
            fail("Layer " + layer.index + " must span at least one frame.");
        }
        var wasEnabled = !!layer.timeRemapEnabled;
        var existingRemap = layer.property("ADBE Time Remapping");
        if (wasEnabled && (!existingRemap || (existingRemap.expressionEnabled && existingRemap.expression))) {
            fail("Time Remapping on " + layer.name + " has an expression and was preserved.");
        }
        var lastVisible = layer.outPoint - fd;
        var srcFd = (src.frameDuration && src.frameDuration > 0) ? src.frameDuration :
            (src.frameRate > 0 ? 1 / src.frameRate : fd);
        var maxValid = src.duration > srcFd ? src.duration - srcFd : Math.max(0, src.duration - fd * 0.5);
        var rawHold = wasEnabled ? existingRemap.valueAtTime(lastVisible, true) :
            (lastVisible - layer.startTime) * (100 / layer.stretch);
        var holdVal = Math.max(0, Math.min(maxValid, rawHold));
        if (!isFinite(holdVal)) { fail("Could not sample the last visible frame on " + layer.name + "."); }
        var targetOut = targetMode === 1 ? Math.max(layer.outPoint, comp.workAreaStart + comp.workAreaDuration) :
            targetMode === 2 ? layer.outPoint : Math.max(layer.outPoint, comp.duration);
        if (targetOut > 10800) { fail("Target out point exceeds the maximum timeline length."); }
        var oldOut = layer.outPoint, oldStretch = layer.stretch, savedKeys = [], k, trSnap;
        if (wasEnabled && existingRemap) {
            for (k = 1; k <= existingRemap.numKeys; k++) {
                trSnap = {
                    time: existingRemap.keyTime(k),
                    value: existingRemap.keyValue(k),
                    inInterp: existingRemap.keyInInterpolationType ? existingRemap.keyInInterpolationType(k) : linearInterp,
                    outInterp: existingRemap.keyOutInterpolationType ? existingRemap.keyOutInterpolationType(k) : linearInterp,
                    inEase: null,
                    outEase: null,
                    temporalCont: undefined,
                    temporalAuto: undefined,
                    roving: undefined,
                    label: undefined
                };
                try {
                    if (existingRemap.keyInTemporalEase && existingRemap.keyOutTemporalEase) {
                        trSnap.inEase = existingRemap.keyInTemporalEase(k);
                        trSnap.outEase = existingRemap.keyOutTemporalEase(k);
                    }
                } catch (noEase) {}
                try { if (existingRemap.keyTemporalContinuous) { trSnap.temporalCont = existingRemap.keyTemporalContinuous(k); } } catch (noCont) {}
                try { if (existingRemap.keyTemporalAutoBezier) { trSnap.temporalAuto = existingRemap.keyTemporalAutoBezier(k); } } catch (noAuto) {}
                try { if (existingRemap.keyRoving) { trSnap.roving = existingRemap.keyRoving(k); } } catch (noRove) {}
                try { if (existingRemap.keyLabel) { trSnap.label = existingRemap.keyLabel(k); } } catch (noLabel) {}
                savedKeys.push(trSnap);
            }
        }
        edits.push({
            apply: function () {
                if (!wasEnabled) { layer.timeRemapEnabled = true; }
                var tr = layer.property("ADBE Time Remapping");
                if (!tr) { fail("After Effects did not expose Time Remapping on " + layer.name + "."); }
                // Set the freeze keyframe before pruning trailing keys so Time Remap never drops to 0 keys.
                tr.setValueAtTime(lastVisible, holdVal);
                var holdKey = findKeyAtTime(tr, lastVisible, eps);
                if (!holdKey) { fail("Could not set the freeze keyframe on " + layer.name + "."); }
                var idx;
                for (idx = tr.numKeys; idx >= 1; idx--) {
                    if (idx !== holdKey && tr.keyTime(idx) >= lastVisible - eps) {
                        tr.removeKey(idx);
                        if (idx < holdKey) { holdKey--; }
                    }
                }
                if (tr.setInterpolationTypeAtKey) {
                    var inType = tr.keyInInterpolationType ? tr.keyInInterpolationType(holdKey) : linearInterp;
                    tr.setInterpolationTypeAtKey(holdKey, inType, holdInterp);
                }
                if (targetOut > layer.outPoint + eps) {
                    layer.outPoint = targetOut;
                    if (!nearTime(layer.outPoint, targetOut, fd)) {
                        fail("After Effects could not extend layer " + layer.index + " to the target end.");
                    }
                }
            },
            restore: function () {
                layer.outPoint = oldOut;
                if (!wasEnabled) {
                    layer.timeRemapEnabled = false;
                    layer.stretch = oldStretch;
                    return;
                }
                var tr = layer.property("ADBE Time Remapping"), idx, j, keep;
                for (idx = 0; idx < savedKeys.length; idx++) {
                    var s = savedKeys[idx];
                    tr.setValueAtTime(s.time, s.value);
                    var keyIdx = findKeyAtTime(tr, s.time, eps);
                    if (keyIdx) {
                        if (s.roving === false && tr.setRovingAtKey) {
                            try { tr.setRovingAtKey(keyIdx, false); } catch (unroveErr) {}
                        }
                        if (tr.setInterpolationTypeAtKey) {
                            tr.setInterpolationTypeAtKey(keyIdx, s.inInterp, s.outInterp);
                        }
                        if (tr.setTemporalEaseAtKey && s.inEase && s.outEase) {
                            try { tr.setTemporalEaseAtKey(keyIdx, s.inEase, s.outEase); } catch (easeErr) {}
                        }
                        if (s.temporalCont !== undefined && tr.setTemporalContinuousAtKey) {
                            try { tr.setTemporalContinuousAtKey(keyIdx, s.temporalCont); } catch (contErr) {}
                        }
                        if (s.temporalAuto !== undefined && tr.setTemporalAutoBezierAtKey) {
                            try { tr.setTemporalAutoBezierAtKey(keyIdx, s.temporalAuto); } catch (autoErr) {}
                        }
                        if (s.roving === true && tr.setRovingAtKey) {
                            try { tr.setRovingAtKey(keyIdx, true); } catch (roveErr) {}
                        }
                        if (s.label !== undefined && tr.setLabelAtKey) {
                            try { tr.setLabelAtKey(keyIdx, s.label); } catch (labelErr) {}
                        }
                    }
                }
                for (idx = tr.numKeys; idx >= 1; idx--) {
                    keep = false;
                    for (j = 0; j < savedKeys.length; j++) {
                        if (Math.abs(tr.keyTime(idx) - savedKeys[j].time) <= eps) { keep = true; break; }
                    }
                    if (!keep) { tr.removeKey(idx); }
                }
            }
        });
    }
    var i;
    for (i = 0; i < layers.length; i++) { planFreeze(layers[i]); }
    var steps = commitEdits(edits);
    steps.message = "Froze last frame on " + layers.length + (layers.length === 1 ? " layer." : " layers.");
    return steps;
});
register("reverseKeys", function (args) {
    var comp = activeComp(), layers = selection(comp, true, true), fd = comp.frameDuration, eps = fd * 0.0001;
    var selectedOnly = args[0] === 0, edits = [], singleSelected = 0, propCount = 0;
    var visited = [], seenPaths = {};
    function propPath(prop) {
        var parts = [], cur = prop;
        while (cur && cur.parentProperty) {
            parts.unshift((cur.propertyIndex || 0) + ":" + (cur.matchName || ""));
            cur = cur.parentProperty;
        }
        return parts.length ? parts.join(">") : "";
    }
    function alreadyVisited(prop, layerKey) {
        for (var v = 0; v < visited.length; v++) { if (visited[v] === prop) { return true; } }
        var p = propPath(prop);
        if (p) {
            var full = layerKey + "|" + p;
            if (seenPaths[full]) { return true; }
            seenPaths[full] = true;
        }
        visited.push(prop);
        return false;
    }
    function cloneEase(list, invertSpeed) {
        if (!list) { return null; }
        var out = [], d, e, spd;
        for (d = 0; d < list.length; d++) {
            e = list[d];
            if (e && typeof e === "object" && typeof e.speed === "number" && typeof e.influence === "number") {
                spd = invertSpeed ? ((-e.speed) || 0) : e.speed;
                out.push(typeof KeyframeEase !== "undefined" ? new KeyframeEase(spd, e.influence) : { speed: spd, influence: e.influence });
            } else {
                out.push(e);
            }
        }
        return out;
    }
    function captureKey(prop, keyIndex) {
        var entry = {
            index: keyIndex,
            time: prop.keyTime(keyIndex),
            value: prop.keyValue(keyIndex),
            inInterp: prop.keyInInterpolationType ? prop.keyInInterpolationType(keyIndex) : undefined,
            outInterp: prop.keyOutInterpolationType ? prop.keyOutInterpolationType(keyIndex) : undefined,
            inEase: null,
            outEase: null,
            isSpatial: false,
            inTan: null,
            outTan: null,
            spatialAuto: undefined,
            spatialCont: undefined,
            roving: undefined,
            label: undefined
        };
        try {
            if (prop.keyInTemporalEase && prop.keyOutTemporalEase) {
                entry.inEase = prop.keyInTemporalEase(keyIndex);
                entry.outEase = prop.keyOutTemporalEase(keyIndex);
            }
        } catch (noEase) {}
        if (prop.isSpatial) {
            entry.isSpatial = true;
            try {
                if (prop.keyInSpatialTangent && prop.keyOutSpatialTangent) {
                    var inT = prop.keyInSpatialTangent(keyIndex), outT = prop.keyOutSpatialTangent(keyIndex);
                    entry.inTan = inT && inT.slice ? inT.slice(0) : inT;
                    entry.outTan = outT && outT.slice ? outT.slice(0) : outT;
                }
                if (prop.keySpatialAutoBezier) { entry.spatialAuto = prop.keySpatialAutoBezier(keyIndex); }
                if (prop.keySpatialContinuous) { entry.spatialCont = prop.keySpatialContinuous(keyIndex); }
            } catch (noSpatial) {}
        }
        try { if (prop.keyRoving) { entry.roving = prop.keyRoving(keyIndex); } } catch (noRove) {}
        try { if (prop.keyLabel) { entry.label = prop.keyLabel(keyIndex); } } catch (noLabel) {}
        return entry;
    }
    function applySnapshotMeta(prop, targetTime, src, reversed) {
        var k = findKeyAtTime(prop, targetTime, eps);
        if (!k) { fail("Could not write reversed keyframe at " + targetTime.toFixed(4) + " s."); }
        if (src.roving === false && prop.setRovingAtKey) {
            try { prop.setRovingAtKey(k, false); } catch (unroveErr) {}
        }
        if (prop.setInterpolationTypeAtKey && src.inInterp !== undefined && src.outInterp !== undefined) {
            prop.setInterpolationTypeAtKey(k, reversed ? src.outInterp : src.inInterp, reversed ? src.inInterp : src.outInterp);
        }
        if (prop.setTemporalEaseAtKey && src.inEase && src.outEase) {
            var invertSpeed = reversed && !src.isSpatial;
            try {
                prop.setTemporalEaseAtKey(
                    k,
                    cloneEase(reversed ? src.outEase : src.inEase, invertSpeed),
                    cloneEase(reversed ? src.inEase : src.outEase, invertSpeed)
                );
            } catch (easeErr) {}
        }
        if (src.isSpatial && src.inTan && src.outTan && prop.setSpatialTangentsAtKey) {
            try {
                // Reversing a spatial Bezier segment swaps handle offsets without negating them.
                prop.setSpatialTangentsAtKey(k, reversed ? src.outTan : src.inTan, reversed ? src.inTan : src.outTan);
                if (src.spatialAuto !== undefined && prop.setSpatialAutoBezierAtKey) { prop.setSpatialAutoBezierAtKey(k, src.spatialAuto); }
                if (src.spatialCont !== undefined && prop.setSpatialContinuousAtKey) { prop.setSpatialContinuousAtKey(k, src.spatialCont); }
            } catch (spatialErr) {}
        }
        if (src.roving === true && prop.setRovingAtKey) {
            try { prop.setRovingAtKey(k, true); } catch (roveErr) {}
        }
        if (src.label !== undefined && prop.setLabelAtKey) {
            try { prop.setLabelAtKey(k, src.label); } catch (labelErr) {}
        }
    }
    function containsTime(list, t) {
        for (var idx = 0; idx < list.length; idx++) {
            if (Math.abs(list[idx] - t) <= eps) { return true; }
        }
        return false;
    }
    function planProp(prop, layerKey) {
        if (!prop || alreadyVisited(prop, layerKey) || !prop.canVaryOverTime || prop.numKeys < 2) { return; }
        var rawSel = selectedOnly ? (prop.selectedKeys || []) : [];
        if (selectedOnly && rawSel.length === 1) { singleSelected++; return; }
        var indices = [], seenIdx = {}, k;
        if (selectedOnly && rawSel.length >= 2) {
            for (k = 0; k < rawSel.length; k++) {
                if (rawSel[k] >= 1 && rawSel[k] <= prop.numKeys && !seenIdx[rawSel[k]]) {
                    seenIdx[rawSel[k]] = true;
                    indices.push(rawSel[k]);
                }
            }
            indices.sort(function (a, b) { return a - b; });
        } else {
            for (k = 1; k <= prop.numKeys; k++) { indices.push(k); }
        }
        if (indices.length < 2) { return; }
        var snap = [], times = [], mirroredTimes = [], displaced = [], displacedTimes = [];
        for (k = 0; k < indices.length; k++) {
            var entry = captureKey(prop, indices[k]);
            snap.push(entry);
            times.push(entry.time);
        }
        var t0 = times[0], tLast = times[times.length - 1];
        for (k = 0; k < snap.length; k++) {
            var mt = k === 0 ? tLast : (k === snap.length - 1 ? t0 : (t0 + tLast - snap[k].time));
            mirroredTimes.push(mt);
            if (!containsTime(times, mt)) {
                var existing = findKeyAtTime(prop, mt, eps);
                if (existing && !seenIdx[existing]) {
                    fail("Cannot reverse selected keyframes because a mirrored time collides with an unselected keyframe.");
                }
            }
        }
        propCount++;
        // Write mirrored slots before pruning orphaned old times so Time Remap never drops to 0 keys.
        edits.push({
            apply: function () {
                var n, rmIdx;
                for (n = snap.length - 1; n >= 0; n--) {
                    prop.setValueAtTime(mirroredTimes[n], snap[n].value);
                }
                if (prop.removeKey) {
                    for (n = times.length - 1; n >= 0; n--) {
                        if (!containsTime(mirroredTimes, times[n])) {
                            rmIdx = findKeyAtTime(prop, times[n], eps);
                            if (rmIdx) { prop.removeKey(rmIdx); }
                        }
                    }
                }
                for (n = snap.length - 1; n >= 0; n--) {
                    applySnapshotMeta(prop, mirroredTimes[n], snap[n], true);
                }
            },
            restore: function () {
                var n, rmIdx;
                for (n = 0; n < snap.length; n++) {
                    prop.setValueAtTime(times[n], snap[n].value);
                }
                for (n = 0; n < displaced.length; n++) {
                    prop.setValueAtTime(displaced[n].time, displaced[n].value);
                }
                if (prop.removeKey) {
                    for (n = mirroredTimes.length - 1; n >= 0; n--) {
                        if (!containsTime(times, mirroredTimes[n]) && !containsTime(displacedTimes, mirroredTimes[n])) {
                            rmIdx = findKeyAtTime(prop, mirroredTimes[n], eps);
                            if (rmIdx) { prop.removeKey(rmIdx); }
                        }
                    }
                }
                for (n = 0; n < snap.length; n++) {
                    applySnapshotMeta(prop, times[n], snap[n], false);
                }
                for (n = 0; n < displaced.length; n++) {
                    applySnapshotMeta(prop, displaced[n].time, displaced[n], false);
                }
            }
        });
    }
    for (var i = 0; i < layers.length; i++) {
        (function (layerKey) {
            scanLayerProperties(layers[i], selectedOnly, function (p) {
                if (selectedOnly) { planProp(p, layerKey); }
                else { try { planProp(p, layerKey); } catch (unreadableProp) {} }
            });
        }(layers[i].index));
    }
    if (!edits.length) {
        fail(selectedOnly ?
            (singleSelected ? "Select at least two keyframes on a property to reverse." : "Select properties with at least two keyframes.") :
            "No properties with two or more keyframes were found.");
    }
    var steps = commitEdits(edits);
    steps.message = "Reversed keyframes on " + propCount + (propCount === 1 ? " property." : " properties.");
    return steps;
});
