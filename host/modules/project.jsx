// A source wrapper samples the same source seconds as the original layer.
// Keep the timeline layer (and its Time Remap property) in place.
function sourceWrapperSpec(layer, comp) {
    var source = layer.source;
    if (!(source instanceof FootageItem) && !(source instanceof CompItem)) { return null; }
    var still = source instanceof FootageItem && source.mainSource && source.mainSource.isStill;
    var duration = source.duration, rate = source.frameRate, parentRate = 1 / comp.frameDuration;
    var audioOnly = !source.hasVideo && source.hasAudio;
    var width = audioOnly ? comp.width : source.width, height = audioOnly ? comp.height : source.height;
    var aspect = audioOnly ? comp.pixelAspect : source.pixelAspect;
    if (still) {
        // Stills have no source duration. Cover the source-time range used by trims and stretch.
        if (!layer.stretch || layer.timeRemapEnabled) { return null; }
        var scale = 100 / layer.stretch, a = (layer.inPoint-layer.startTime)*scale, b = (layer.outPoint-layer.startTime)*scale;
        if (Math.min(a,b) < -0.000001) { return null; }
        duration = Math.max(comp.duration, Math.ceil(Math.max(a,b)*parentRate)/parentRate);
        rate = parentRate;
    } else if (audioOnly) { rate = parentRate; }
    // Native precompose keeps the layer intact when its source cannot fit an AE composition.
    if (!(width >= 4 && width <= 30000 && height >= 4 && height <= 30000 &&
        aspect >= 0.01 && aspect <= 100 && duration > 0 && duration <= 10800 && rate >= 1 && rate <= 99)) { return null; }
    return {source:source, width:width, height:height, aspect:aspect, duration:duration, rate:rate};
}
function checkFolderChild(parent,name) {
    var i,item,found=null;
    for (i=1;parent && i<=parent.numItems;i++) {
        item=parent.item(i);
        if (item.name===name) {
            if (found || !(item instanceof FolderItem)) { fail("Ambiguous project folder: "+name); }
            found=item;
        }
    }
    return found;
}
function sourceFolder() {
    return folderChild(folderChild(app.project.rootFolder,"02 COMPS"),"03 PRE COMPS");
}
function checkSourceFolder() {
    var comps = checkFolderChild(app.project.rootFolder,"02 COMPS");
    if (comps) { checkFolderChild(comps,"03 PRE COMPS"); }
}
function sourceCompLabel(inner, outer, previous, mode) {
    if (mode > 1) { inner.label = mode - 1; }
    outer.label = mode === 1 ? previous : inner.label;
}
function restoreEdges(layer, ip, op) {
    var left = ip > op ? "outPoint" : "inPoint", right = left === "inPoint" ? "outPoint" : "inPoint";
    var lo = Math.min(ip, op), hi = Math.max(ip, op);
    if (lo < layer[left]) { layer[left] = lo; }
    if (layer[right] !== hi) { layer[right] = hi; }
    if (layer[left] !== lo) { layer[left] = lo; }
}
function wrapSourceStep(layer, spec, mode) {
    var name = layer.name, label = layer.label, start = layer.startTime, ip = layer.inPoint, op = layer.outPoint;
    return function () {
        var folder=sourceFolder(), source = spec.source, inner = app.project.items.addComp(source.name + " · Source",
            spec.width,spec.height,spec.aspect,spec.duration,spec.rate);
        try {
            inner.parentFolder = folder;
            inner.preserveNestedFrameRate = true;
            var child = inner.layers.add(source);
            child.startTime = 0; child.inPoint = 0; child.outPoint = spec.duration;
            if (layer.collapseTransformation && child.canSetCollapseTransformation) { child.collapseTransformation = true; }
            layer.replaceSource(inner,false);
        } catch (e) {
            // Only discard an unattached, newly created wrapper. Keep the original host error.
            try { if (layer.source === source) { inner.remove(); } } catch (cleanupError) {}
            throw e;
        }
        if (layer.startTime !== start) { layer.startTime = start; }
        restoreEdges(layer, ip, op);
        layer.name = name;
        sourceCompLabel(inner,layer,label,mode);
    };
}
function nativeSourceStep(comp, layers, mode) {
    var first = layers[0], low = Math.min(first.inPoint,first.outPoint), high = Math.max(first.inPoint,first.outPoint), n;
    for (n = 1; n < layers.length; n++) {
        if (layers[n].index < first.index) { first = layers[n]; }
        low = Math.min(low,layers[n].inPoint,layers[n].outPoint);
        high = Math.max(high,layers[n].inPoint,layers[n].outPoint);
    }
    var label = first.label, name = first.name, single = layers.length === 1;
    return function () {
        var indices = [], i, outer;
        for (i = 0; i < layers.length; i++) { indices.push(layers[i].index); }
        indices.sort(function(a,b) { return a-b; });
        var folder=sourceFolder();
        var inner = comp.layers.precompose(indices,name + " · Source",true);
        inner.parentFolder=folder;
        // Find the actual replacement, including when AE nests nonadjacent layers.
        for (i = 1; i <= comp.numLayers; i++) {
            if (comp.layer(i).source === inner) { outer = comp.layer(i); break; }
        }
        if (!outer) { fail("After Effects created the precomp but its timeline layer could not be located."); }
        restoreEdges(outer, low, high);
        if (single) { outer.name = name; }
        sourceCompLabel(inner,outer,label,mode);
    };
}
register("sourceComp", function (args) {
    var comp = activeComp(), layers = comp.selectedLayers, steps = [], i, layer, spec, scene = false;
    if (!layers.length) { fail("Select at least one timeline layer."); }
    for (i = 0; i < layers.length; i++) {
        layer = layers[i];
        if (layer.locked) { fail("Unlock " + layer.name + " before creating its precomp."); }
        if (layer.matchName === "ADBE Camera Layer" || layer.matchName === "ADBE Light Layer") { scene = true; }
    }
    checkSourceFolder();
    // A selected camera/light must travel with the selected scene, not into an isolated wrapper for each layer.
    if (scene) { return [nativeSourceStep(comp,layers,args[0])]; }
    for (i = 0; i < layers.length; i++) {
        layer = layers[i]; spec = sourceWrapperSpec(layer,comp);
        steps.push(spec ? wrapSourceStep(layer,spec,args[0]) : nativeSourceStep(comp,[layer],args[0]));
    }
    return steps;
});
var projectTree = [
    ["01 RENDER",""], ["02 COMPS",""], ["03 PRE COMPS","02 COMPS"], ["07 BIN",""],
    ["04 VIDEO","07 BIN"], ["05 AUDIO","07 BIN"], ["06 STILLS","07 BIN"]
];
function projectFolderPlan(entries, looseTemplate) {
    var root = app.project.rootFolder, byName = {"":root}, steps = [], i, j, node, parent, item;
    if (!root) { fail("Open a project first."); }
    function create(name, parentName) {
        return function () { byName[name] = byName[parentName].items.addFolder(name); };
    }
    function move(entry) { return function () { entry[0].parentFolder = byName[entry[1]]; }; }
    for (i = 0; i < projectTree.length; i++) {
        node = projectTree[i]; parent = byName[node[1]];
        if (parent) {
            for (j = 1; j <= parent.numItems; j++) {
                item = parent.item(j);
                if (item.name !== node[0]) { continue; }
                if (byName[node[0]] || !(item instanceof FolderItem)) { fail("Destination name is ambiguous: " + node[0]); }
                byName[node[0]] = item;
            }
        }
        var displaced=looseTemplate && looseTemplate[node[0]];
        if (!byName[node[0]] && displaced && displaced.length) {
            byName[node[0]]=displaced[0];
            steps.push(move([displaced[0],node[1]]));
        }
        if (!byName[node[0]]) { steps.push(create(node[0],node[1])); }
        if (displaced) {
            for (j=0;j<displaced.length;j++) {
                if (displaced[j]!==byName[node[0]]) { steps.push(move([displaced[j],node[0]])); }
            }
        }
    }
    for (i = 0; i < entries.length; i++) { steps.push(move(entries[i])); }
    return steps;
}
function compDepths(project) {
    // Breadth-first traversal gives shared sources their shortest path from a final composition.
    var children = {}, referenced = {}, comps = [], queue = [], depth = {}, i, j, c, source, list;
    for (i = 1; i <= project.numItems; i++) {
        c = project.item(i);
        if (!(c instanceof CompItem) || markedComp(c)) { continue; }
        comps.push(c.id); list = []; children[c.id] = list;
        for (j = 1; j <= c.numLayers; j++) {
            source = c.layer(j).source;
            if (source instanceof CompItem && !markedComp(source)) { list.push(source.id); referenced[source.id] = true; }
        }
    }
    for (i = 0; i < comps.length; i++) {
        if (!referenced[comps[i]]) { queue.push(comps[i]); depth[comps[i]] = 0; }
    }
    for (i = 0; i < queue.length; i++) {
        list = children[queue[i]];
        for (j = 0; j < list.length; j++) {
            if (depth[list[j]] === undefined) { depth[list[j]] = depth[queue[i]] + 1; queue.push(list[j]); }
        }
    }
    return depth;
}
register("folders", function () {
    if (!app.project) { fail("Open a project first."); }
    return projectFolderPlan([]);
});
register("sortItems", function () {
    var project = app.project, entries = [], looseTemplate={}, i, item, type, depth;
    if (!project) { fail("Open a project first."); }
    for (i=0;i<projectTree.length;i++) { if (projectTree[i][1]) { looseTemplate[projectTree[i][0]]=[]; } }
    for (i = 1; i <= project.rootFolder.numItems; i++) {
        item = project.rootFolder.item(i); type = "07 BIN";
        if (item instanceof FolderItem) {
            if (looseTemplate.hasOwnProperty(item.name)) { looseTemplate[item.name].push(item); }
            else if (item.name !== "01 RENDER" && item.name !== "02 COMPS" && item.name !== "07 BIN") {
                entries.push([item,"07 BIN"]);
            }
            continue;
        }
        if (item instanceof CompItem) {
            if (!depth) { depth=compDepths(project); }
            type = depth[item.id] === 0 ? "01 RENDER" : depth[item.id] === 1 ? "02 COMPS" : "03 PRE COMPS";
        } else if (item instanceof FootageItem) {
            if (!item.hasVideo && item.hasAudio) { type = "05 AUDIO"; }
            else if (item.mainSource instanceof FileSource && item.hasVideo) {
                type = item.mainSource.isStill ? "06 STILLS" : "04 VIDEO";
            }
        }
        entries.push([item,type]);
    }
    return projectFolderPlan(entries,looseTemplate);
});
