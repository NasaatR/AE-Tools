var savedScene = (function () {
    var roots = [
        "ADBE Marker",
        "ADBE Time Remapping",
        "ADBE Mask Parade",
        "ADBE Effect Parade",
        "ADBE Root Vectors Group",
        "ADBE Text Properties",
        "ADBE Transform Group",
        "ADBE Audio Group",
        "ADBE Material Options Group",
        "ADBE Camera Options Group",
        "ADBE Light Options Group",
        "ADBE Extrsn Options Group",
        "ADBE Plane Options Group",
        "ADBE Layer Styles"
    ];
    var switches = (
        "lightType threeDLayer threeDPerChar adjustmentLayer guideLayer environmentLayer " +
        "collapseTransformation autoOrient blendingMode preserveTransparency motionBlur frameBlendingType " +
        "quality samplingQuality effectsActive audioEnabled solo shy enabled label comment timeRemapEnabled"
    ).split(" ");
    function warning(a) {
        return a.length
            ? " · Check unsupported properties: " + a.slice(0, 4).join(", ") + (a.length > 4 ? "…" : "")
            : "";
    }
    function kind(l) {
        if (l.matchName === "ADBE Text Layer") {
            return "text";
        }
        if (l.matchName === "ADBE Vector Layer") {
            return "shape";
        }
        if (l.matchName === "ADBE Camera Layer") {
            return "camera";
        }
        if (l.matchName === "ADBE Light Layer") {
            return "light";
        }
        if (l.nullLayer) {
            return "null";
        }
        var src = l.source;
        if (src instanceof CompItem) {
            return "comp";
        }
        if (src && src.mainSource && savedTree.get(src.mainSource, "color")) {
            return "solid";
        }
        if (src && (src.file || savedTree.get(src.mainSource, "file"))) {
            return "footage";
        }
        fail("No reusable source for " + l.name + ". Relink footage before saving.");
    }
    function layerData(l, relation, ctx, depth) {
        var type = kind(l),
            a = {
                name: l.name,
                type: type,
                index: l.index,
                parent: relation.parent,
                matte: relation.matte,
                matteType: relation.type,
                start: l.startTime - ctx.origin,
                first: l.inPoint - ctx.origin,
                last: l.outPoint - ctx.origin,
                stretch: l.stretch,
                locked: !!l.locked,
                flags: savedTree.fields(l, switches),
                groups: []
            },
            src = savedTree.get(l, "source"),
            i,
            j,
            p,
            g,
            sub = [],
            doc;
        if (type === "solid") {
            a.solid = {
                name: src.name,
                width: src.width,
                height: src.height,
                aspect: src.pixelAspect,
                color: src.mainSource.color
            };
        }
        if (type === "footage") {
            a.file = (src.file || src.mainSource.file).fsName;
        }
        if (type === "comp") {
            if (depth >= 24) {
                fail("Precomposition nesting exceeds 24 levels.");
            }
            for (j = 1; j <= src.numLayers; j++) {
                sub.push(src.layer(j));
            }
            a.scene = capture(src, sub, "layers", null, depth + 1, ctx.warnings);
            a.scene.name = src.name;
        }
        if (type === "text") {
            doc = l.property("ADBE Text Properties").property("ADBE Text Document").value;
            if (doc.boxText) {
                a.box = doc.boxTextSize;
            }
        }
        if (a.flags.adjustmentLayer && type === "shape" && !a.parent) {
            var tr = l.property("ADBE Transform Group"),
                sample = timelineEdges(l).lo,
                b = l.sourceRectAtTime(sample, true);
            a.rect = {
                left: b.left,
                top: b.top,
                width: b.width,
                height: b.height,
                time: sample - ctx.origin,
                pos: tr.property("ADBE Position").valueAtTime(sample, false),
                anchor: tr.property("ADBE Anchor Point").valueAtTime(sample, false)
            };
        }
        for (i = 0; i < roots.length; i++) {
            if (roots[i] === "ADBE Time Remapping" && !a.flags.timeRemapEnabled) {
                continue;
            }
            p = savedTree.prop(l, roots[i]);
            if (!p || p.matchName !== roots[i]) {
                continue;
            }
            if (
                roots[i] === "ADBE Layer Styles" &&
                !savedTree.get(p, "isModified") &&
                !savedTree.get(p, "enabled") &&
                !p.numProperties
            ) {
                continue;
            }
            g = savedTree.read(p, ctx, null);
            if (g && (!g.children || g.children.length)) {
                a.groups.push(g);
            }
        }
        return a;
    }
    function capture(comp, layers, kindName, indices, depth, warnings) {
        var p = {
            schema: 1,
            kind: kindName,
            width: comp.width,
            height: comp.height,
            aspect: comp.pixelAspect,
            duration: comp.duration,
            fps: comp.frameDuration > 0 ? 1 / comp.frameDuration : comp.frameRate,
            warnings: warnings || []
        };
        if (!layers.length && !depth) {
            fail("The saved button is empty.");
        }
        var ctx = { warnings: p.warnings, origin: 0 },
            i,
            rels,
            fx;
        if (kindName === "effects") {
            fx = layers[0].property("ADBE Effect Parade");
            if (!fx || !fx.numProperties) {
                fail("No effects to save.");
            }
            ctx.origin = timelineEdges(layers[0]).lo;
            p.sourceIndex = layers[0].index;
            p.effects = savedTree.read(fx, ctx, indices);
            if (!p.effects.children.length) {
                fail("No effects selected.");
            }
        } else {
            p.layers = [];
            rels = layerGraph(layers);
            if (!depth) {
                ctx.origin = Infinity;
                for (i = 0; i < layers.length; i++) {
                    ctx.origin = Math.min(ctx.origin, timelineEdges(layers[i]).lo);
                }
            }
            for (i = 0; i < layers.length; i++) {
                p.layers.push(layerData(layers[i], rels[i], ctx, depth || 0));
            }
        }
        return p;
    }
    function numeric(v) {
        return typeof v === "number" && isFinite(v);
    }
    function checkNode(n, depth) {
        var i, k;
        if (
            !n ||
            depth > 60 ||
            typeof n.match !== "string" ||
            !n.match.length ||
            n.match.length > 512 ||
            (n.index !== undefined && (!numeric(n.index) || n.index < 1 || n.index % 1)) ||
            (n.expression !== undefined && typeof n.expression !== "string")
        ) {
            fail("Invalid property tree.");
        }
        if ((n.children ? 1 : 0) + (n.axes ? 1 : 0) + (n.keys ? 1 : 0) + (n.value !== undefined ? 1 : 0) !== 1) {
            fail("Ambiguous property value.");
        }
        if (n.axes && (!n.axes.length || n.axes.length > 3)) {
            fail("Invalid separated Position.");
        }
        if (n.children || n.axes) {
            var list = n.children || n.axes;
            if (!savedJSON.array(list)) {
                fail("Invalid property group.");
            }
            for (i = 0; i < list.length; i++) {
                checkNode(list[i], depth + 1);
                if (n.axes && list[i].axis !== i) {
                    fail("Invalid Position axis.");
                }
            }
        } else if (n.keys) {
            if (!savedJSON.array(n.keys) || !n.keys.length) {
                fail("Invalid keyframes.");
            }
            for (i = 0; i < n.keys.length; i++) {
                k = n.keys[i];
                if (!k || !numeric(k.time) || k.value === undefined || (i && k.time <= n.keys[i - 1].time)) {
                    fail("Invalid keyframe.");
                }
            }
        } else if (n.value === undefined) {
            fail("Missing property value.");
        }
    }
    function validate(p, depth) {
        var i,
            j,
            a,
            g,
            seen = {},
            l,
            k;
        if (
            !p ||
            p.schema !== 1 ||
            !savedJSON.array(p.warnings) ||
            !numeric(p.width) ||
            p.width <= 0 ||
            !numeric(p.height) ||
            p.height <= 0 ||
            depth > 24
        ) {
            fail("Invalid saved payload.");
        }
        if (
            depth &&
            (typeof p.name !== "string" ||
                !numeric(p.fps) ||
                p.fps <= 0 ||
                !numeric(p.aspect) ||
                p.aspect <= 0 ||
                !numeric(p.duration) ||
                p.duration <= 0)
        ) {
            fail("Invalid nested composition.");
        }
        if (!depth && p.kind === "effects") {
            if (!numeric(p.sourceIndex) || p.sourceIndex < 1 || p.sourceIndex % 1) {
                fail("Invalid source layer index.");
            }
            checkNode(p.effects, 0);
            if (p.effects.match !== "ADBE Effect Parade" || !p.effects.children || !p.effects.children.length) {
                fail("Empty effect stack.");
            }
            return;
        }
        if (p.kind !== "layers" || !savedJSON.array(p.layers) || (!depth && !p.layers.length)) {
            fail("Invalid layer list.");
        }
        for (i = 0; i < p.layers.length; i++) {
            a = p.layers[i];
            if (
                !a ||
                !/^(text|shape|null|solid|camera|light|footage|comp)$/.test(a.type) ||
                typeof a.name !== "string" ||
                !numeric(a.first) ||
                !numeric(a.last) ||
                a.first === a.last ||
                !numeric(a.start) ||
                !numeric(a.index) ||
                a.index < 1 ||
                a.index % 1 ||
                seen[a.index] ||
                !numeric(a.stretch) ||
                !a.stretch ||
                !a.flags ||
                !savedJSON.array(a.groups)
            ) {
                fail("Invalid saved layer.");
            }
            seen[a.index] = true;
            for (j = 0; j < 2; j++) {
                k = j ? a.parent : a.matte;
                if (!numeric(k) || k % 1 || k < 0 || k > p.layers.length || k === i + 1) {
                    fail("Invalid layer relationship.");
                }
            }
            if (a.matte && !numeric(a.matteType)) {
                fail("Invalid matte type.");
            }
            if (a.type === "footage" && (typeof a.file !== "string" || !a.file || /\x00/.test(a.file))) {
                fail("Invalid source path.");
            }
            if (
                a.type === "solid" &&
                (!a.solid || !savedJSON.array(a.solid.color) || !numeric(a.solid.width) || !numeric(a.solid.height))
            ) {
                fail("Invalid solid.");
            }
            if (a.type === "comp") {
                validate(a.scene, (depth || 0) + 1);
            }
            for (j = 0; j < a.groups.length; j++) {
                g = a.groups[j];
                checkNode(g, 0);
                for (l = 0; l < roots.length; l++) {
                    if (roots[l] === g.match) {
                        break;
                    }
                }
                if (l === roots.length) {
                    fail("Unknown property group.");
                }
            }
        }
        for (i = 0; i < p.layers.length; i++) {
            for (j = 0, a = p.layers[i]; a.parent; j++, a = p.layers[a.parent - 1]) {
                if (j >= p.layers.length) {
                    fail("Circular parenting.");
                }
            }
        }
    }
    function media(p) {
        for (var i = 0; i < p.layers.length; i++) {
            var a = p.layers[i];
            if (a.type === "footage" && !new File(a.file).exists) {
                fail("Missing footage: " + a.file);
            }
            if (a.type === "comp") {
                media(a.scene);
            }
        }
    }
    function footage(path, tx) {
        var file = new File(path),
            project = app.project,
            item,
            i;
        for (i = 1; i <= project.numItems; i++) {
            item = project.item(i);
            if (item.file && item.file.fsName === file.fsName && !item.footageMissing) {
                return item;
            }
        }
        var options = new ImportOptions(file);
        if (typeof ImportAsType !== "undefined" && options.canImportAs && options.canImportAs(ImportAsType.FOOTAGE)) {
            options.importAs = ImportAsType.FOOTAGE;
        }
        item = project.importFile(options);
        if (!item) {
            fail("Cannot import footage: " + (typeof File.decode === "function" ? File.decode(file.name) : file.name));
        }
        tx.items.push(item);
        return item;
    }
    function createLayer(a, comp, tx) {
        var ls = comp.layers,
            l,
            s = a.solid,
            c = a.scene,
            center = [comp.width / 2, comp.height / 2];
        if (a.type === "text") {
            l = a.box ? ls.addBoxText(a.box) : ls.addText("");
        } else if (a.type === "shape") {
            l = ls.addShape();
        } else if (a.type === "null") {
            l = ls.addNull();
        } else if (a.type === "solid") {
            l = ls.addSolid(s.color, s.name, s.width, s.height, s.aspect);
        } else if (a.type === "camera") {
            l = ls.addCamera(a.name, center);
        } else if (a.type === "light") {
            l = ls.addLight(a.name, center);
        } else if (a.type === "footage") {
            l = ls.add(footage(a.file, tx));
        } else if (a.type === "comp") {
            var sub = app.project.items.addComp(c.name, c.width, c.height, c.aspect, c.duration, c.fps);
            tx.items.push(sub);
            restore(c, sub, 0, false, tx);
            l = ls.add(sub);
        }
        if (!l) {
            fail("Could not create " + a.name + ".");
        }
        tx.layers.push(l);
        if ((a.type === "null" || a.type === "solid") && l.source) {
            tx.items.push(l.source);
        }
        l.locked = false;
        l.name = a.name;
        return l;
    }
    function restore(p, comp, time, adapt, tx) {
        var copies = [],
            i,
            j,
            a,
            l,
            ctx = { comp: comp, time: time, refs: {}, warnings: tx.warnings, expressions: [] },
            n,
            root;
        for (i = p.layers.length - 1; i >= 0; i--) {
            a = p.layers[i];
            l = createLayer(a, comp, tx);
            copies[i] = l;
            ctx.refs[a.index] = l;
        }
        for (i = 0; i < copies.length; i++) {
            a = p.layers[i];
            l = copies[i];
            savedTree.setFields(l, a.flags, switches, ctx);
            if (l.stretch !== a.stretch) {
                l.stretch = a.stretch;
            }
            l.startTime = time + a.start;
            writeEdges(l, time + Math.min(a.first, a.last), time + Math.max(a.first, a.last), comp.frameDuration);
        }
        // Establish the complete graph and create indexed groups before expressions are installed.
        for (i = 0; i < copies.length; i++) {
            a = p.layers[i];
            l = copies[i];
            ctx.layer = l;
            if (a.parent) {
                l.setParentWithJump(copies[a.parent - 1]);
            }
            if (a.matte) {
                l.setTrackMatte(copies[a.matte - 1], savedTree.enumValue("trackMatteType", a.matteType));
            }
            for (j = 0; j < a.groups.length; j++) {
                n = a.groups[j];
                root = savedTree.layerRoot(n, ctx);
                savedTree.prepare(root, n, ctx, false);
            }
        }
        for (i = 0; i < copies.length; i++) {
            a = p.layers[i];
            l = copies[i];
            ctx.layer = l;
            for (j = 0; j < a.groups.length; j++) {
                n = a.groups[j];
                savedTree.apply(l.property(n.match), n, ctx);
            }
        }
        savedTree.finishExpressions(ctx);
        // AE can switch off the source of a track matte when the link is assigned.
        for (i = 0; i < copies.length; i++) {
            savedTree.setFields(copies[i], p.layers[i].flags, ["enabled"], ctx);
        }
        if (adapt) {
            fitSavedLayers(p, comp, p.layers, copies, tx);
        }
        for (i = 0; i < copies.length; i++) {
            copies[i].locked = p.layers[i].locked;
        }
        return copies;
    }
    function plan(p, comp, adapt) {
        var targets = comp.selectedLayers,
            starts = [],
            i,
            j,
            fx,
            children,
            steps = [],
            warn = p.warnings.slice(0);
        if (p.kind === "effects") {
            if (!targets.length) {
                fail("Select destination layers for the saved effects.");
            }
            children = p.effects.children;
            for (i = 0; i < targets.length; i++) {
                fx = targets[i].property("ADBE Effect Parade");
                if (!fx || targets[i].locked) {
                    fail("Unlock the target and select a layer that accepts effects.");
                }
                starts.push(fx.numProperties);
                for (j = 0; j < children.length; j++) {
                    var match = children[j].match;
                    if (!savedTree.canAdd(fx, match)) {
                        if (!savedTree.presetFor(match)) {
                            fail("Effect unavailable: " + match);
                        }
                        faderPresetFile(savedTree.presetFor(match));
                    }
                }
            }
            steps.push(function () {
                var ctx = { comp: comp, time: comp.time, warnings: warn, expressions: [] },
                    k;
                try {
                    for (k = 0; k < targets.length; k++) {
                        ctx.layer = targets[k];
                        ctx.refs = {};
                        ctx.refs[p.sourceIndex] = ctx.layer;
                        fx = ctx.layer.property("ADBE Effect Parade");
                        savedTree.prepare(fx, p.effects, ctx, true);
                        // Never change a target's existing master FX switch.
                        for (j = 0; j < children.length; j++) {
                            savedTree.apply(fx.property(starts[k] + 1 + j), children[j], ctx);
                        }
                    }
                    savedTree.finishExpressions(ctx);
                    steps.message = "Effects applied to " + targets.length + " layer(s)." + warning(warn);
                } catch (e) {
                    for (i = 0; i < targets.length; i++) {
                        fx = targets[i].property("ADBE Effect Parade");
                        for (j = fx.numProperties; j > starts[i]; j--) {
                            fx.property(j).remove();
                        }
                    }
                    throw e;
                }
            });
        } else {
            media(p);
            steps.push(function () {
                var tx = { items: [], layers: [], warnings: warn },
                    copies,
                    k;
                try {
                    copies = restore(p, comp, comp.time, adapt, tx);
                    deselectLayers(comp);
                    for (k = 0; k < copies.length; k++) {
                        if (!copies[k].locked) {
                            copies[k].selected = true;
                        }
                    }
                    steps.message = "Inserted " + copies.length + " layer(s) at the playhead." + warning(warn);
                } catch (e) {
                    for (k = tx.layers.length - 1; k >= 0; k--) {
                        try {
                            tx.layers[k].locked = false;
                            tx.layers[k].remove();
                        } catch (layerCleanup) {}
                    }
                    for (k = tx.items.length - 1; k >= 0; k--) {
                        try {
                            tx.items[k].remove();
                        } catch (itemCleanup) {}
                    }
                    deselectLayers(comp);
                    for (k = 0; k < targets.length; k++) {
                        targets[k].selected = true;
                    }
                    throw e;
                }
            });
        }
        return steps;
    }
    return { capture: capture, validate: validate, plan: plan, warning: warning };
})();
