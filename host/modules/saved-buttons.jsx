// Legacy markers are read only for migration and project sorting.
var savedPattern = /^AE Tools button v1 (layers|effects) ([0-9]+) ([0-9]+)$/;
function folderChild(parent, name) {
    var i,
        item,
        found = null;
    for (i = 1; i <= parent.numItems; i++) {
        item = parent.item(i);
        if (item.name === name) {
            if (found || !(item instanceof FolderItem)) {
                fail("Ambiguous project folder: " + name);
            }
            found = item;
        }
    }
    return found || parent.items.addFolder(name);
}
function markedComp(item) {
    return item instanceof CompItem && savedPattern.exec(item.comment || "");
}
var lastViewedComp = null;
function projectFileKey(project) {
    try {
        return (project && project.file && project.file.fsName) || "";
    } catch (unavailable) {
        return "";
    }
}
function compositionFields() {
    var project = app.project,
        comp = project && project.activeItem,
        fileKey = projectFileKey(project);
    // A dock click can leave activeItem empty while the same composition viewer remains open.
    var viewer = null,
        compositionView = false;
    try {
        viewer = app.activeViewer;
        compositionView = viewer && typeof ViewerType !== "undefined" && viewer.type === ViewerType.VIEWER_COMPOSITION;
    } catch (unavailableViewer) {}
    if (comp instanceof CompItem) {
        lastViewedComp = compositionView ? { project: project, file: fileKey, viewer: viewer, id: comp.id } : null;
    } else if (
        !comp &&
        compositionView &&
        lastViewedComp &&
        lastViewedComp.project === project &&
        lastViewedComp.file === fileKey &&
        lastViewedComp.viewer === viewer
    ) {
        comp = project.itemByID(lastViewedComp.id);
    } else {
        lastViewedComp = null;
    }
    if (!(comp instanceof CompItem)) {
        return ["ok", 0, 0, 0];
    }
    return ["ok", comp.width, comp.height, comp.frameDuration > 0 ? 1 / comp.frameDuration : comp.frameRate];
}
function deselectLayers(comp) {
    var selected = comp.selectedLayers,
        i;
    for (i = 0; i < selected.length; i++) {
        selected[i].selected = false;
    }
}
function layerGraph(layers) {
    var byId = {},
        i,
        l,
        relations = [];
    layers.sort(function (a, b) {
        return a.index - b.index;
    });
    for (i = 0; i < layers.length; i++) {
        byId[layers[i].index] = i + 1;
    }
    for (i = 0; i < layers.length; i++) {
        l = layers[i];
        var parent = l.parent,
            matte = savedTree.get(l, "trackMatteLayer");
        if ((parent && !byId[parent.index]) || (matte && !byId[matte.index])) {
            fail("Also select the parent and track matte used by " + l.name + ".");
        }
        relations.push({
            parent: parent ? byId[parent.index] : 0,
            matte: matte ? byId[matte.index] : 0,
            type: matte ? Number(l.trackMatteType) : 0
        });
    }
    return relations;
}
function selectedEffects(layer) {
    var fx = layer.property("ADBE Effect Parade"),
        props = layer.selectedProperties,
        indices = {},
        names = [],
        i,
        p;
    if (!fx) {
        return null;
    }
    for (i = 0; i < props.length; i++) {
        p = props[i];
        while (p && p.parentProperty) {
            if (p.parentProperty.matchName === "ADBE Effect Parade") {
                indices[p.propertyIndex] = true;
                break;
            }
            p = p.parentProperty;
        }
    }
    for (i = 1; i <= fx.numProperties; i++) {
        if (indices[i]) {
            names.push(fx.property(i).name);
        }
    }
    return names.length ? { indices: indices, names: names } : null;
}
// Change only copies. Keeping the origin at [0,0] maps both visible frame edges.
function fitSavedLayers(preset, dest, layers, copies, transaction) {
    var sx = dest.width / preset.width,
        sy = dest.height / preset.height;
    if (sx === 1 && sy === 1) {
        return;
    }
    var helper = null,
        i;
    try {
        for (i = 0; i < copies.length; i++) {
            var original = layers[i],
                copy = copies[i];
            if (
                original.parent ||
                original.flags.threeDLayer ||
                original.type === "camera" ||
                original.type === "light"
            ) {
                continue;
            }
            var tr = copy.property("ADBE Transform Group");
            var pos = tr && tr.property("ADBE Position"),
                scale = tr && tr.property("ADBE Scale"),
                rotation = tr && tr.property("ADBE Rotate Z");
            if (!pos || !scale || !rotation) {
                continue;
            }
            var wasLocked = copy.locked;
            copy.locked = false;
            var staticPos = !pos.dimensionsSeparated && !pos.isTimeVarying && !pos.numKeys && !pos.expressionEnabled;
            var staticScale = !scale.isTimeVarying && !scale.numKeys && !scale.expressionEnabled;
            var staticRot = !rotation.isTimeVarying && !rotation.numKeys && !rotation.expressionEnabled;
            var direct = staticPos && staticScale && (sx === sy || (staticRot && rotation.value % 180 === 0));
            var responsive =
                copy.adjustmentLayer &&
                copy.matchName === "ADBE Vector Layer" &&
                !pos.dimensionsSeparated &&
                !pos.numKeys &&
                staticScale &&
                staticRot &&
                rotation.value === 0;
            if (direct || responsive) {
                var xy = pos.value,
                    sc = scale.value,
                    nx = xy[0] * sx,
                    ny = xy[1] * sy,
                    fx = sx,
                    fy = sy;
                // A shape expression can already resize the path or center the layer in the new comp.
                // Compare actual bounds before changing the copied transform, preserving responsive expressions.
                if (responsive && original.rect) {
                    var before = original.rect,
                        after = copy.sourceRectAtTime(dest.time + before.time, true);
                    if (before.width > 0 && before.height > 0 && after.width > 0 && after.height > 0) {
                        var sourceXY = before.pos,
                            sourceAnchor = before.anchor;
                        var ap = tr.property("ADBE Anchor Point").valueAtTime(dest.time + before.time, false);
                        fx *= before.width / after.width;
                        fy *= before.height / after.height;
                        nx =
                            sx * sourceXY[0] +
                            (sc[0] / 100) * (sx * (before.left - sourceAnchor[0]) - fx * (after.left - ap[0]));
                        ny =
                            sy * sourceXY[1] +
                            (sc[1] / 100) * (sy * (before.top - sourceAnchor[1]) - fy * (after.top - ap[1]));
                        if (pos.expressionEnabled) {
                            var evaluated = pos.valueAtTime(dest.time + before.time, false);
                            if (Math.abs(nx - evaluated[0]) < 0.0001 && Math.abs(ny - evaluated[1]) < 0.0001) {
                                direct = true;
                            }
                        }
                    }
                }
            }
            if (direct) {
                var newPos = [nx, ny],
                    newScale = [sc[0] * fx, sc[1] * fy];
                if (xy.length > 2) {
                    newPos.push(xy[2]);
                }
                if (sc.length > 2) {
                    newScale.push(sc[2]);
                }
                if (!pos.expressionEnabled) {
                    pos.setValue(newPos);
                }
                scale.setValue(newScale);
            } else {
                if (!helper) {
                    helper = dest.layers.addNull();
                    transaction.layers.push(helper);
                    if (helper.source) {
                        transaction.items.push(helper.source);
                    }
                    helper.name = "AE Tools · Frame fit";
                    var ht = helper.property("ADBE Transform Group");
                    ht.property("ADBE Position").setValue([0, 0]);
                    ht.property("ADBE Anchor Point").setValue([0, 0]);
                    ht.property("ADBE Scale").setValue([100 * sx, 100 * sy]);
                    helper.moveAfter(copies[copies.length - 1]);
                    helper.shy = true;
                }
                copy.setParentWithJump(helper);
            }
            copy.locked = wasLocked;
        }
    } catch (err) {
        // The outer transaction owns the helper and its source.
        throw err;
    }
}
function savedButtonRows() {
    return savedLibrary.rows();
}
function saveButton(kind) {
    var comp = activeComp(),
        layers = comp.selectedLayers,
        spec = null,
        title,
        steps = [];
    if (!layers.length) {
        fail("Select layers in the active composition.");
    }
    if (kind === "effects") {
        if (layers.length !== 1 || !(spec = selectedEffects(layers[0]))) {
            fail("Select one or more effects on a single source layer.");
        }
        title = spec.names.join(" + ");
    } else {
        title = layers[0].name + (layers.length > 1 ? " + " + (layers.length - 1) : "");
    }
    var payload = savedScene.capture(comp, layers, kind, spec && spec.indices);
    // Disk changes have no AE Undo step. The original project stays untouched.
    savedLibrary.insert(payload, title, "", "");
    steps.message = "Saved globally: " + title + savedScene.warning(payload.warnings);
    return steps;
}
register("saveLayers", function () {
    return saveButton("layers");
});
register("saveEffects", function () {
    return saveButton("effects");
});
register("recallSaved", function (args) {
    var comp = activeComp(),
        p = savedLibrary.load(args[0]);
    if (markedComp(comp)) {
        fail("Choose a destination outside the legacy button library.");
    }
    return savedScene.plan(p, comp, args[1]);
});
