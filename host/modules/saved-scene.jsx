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
            var sceneKey = (src.id !== undefined && src.id !== null) ? ("c" + src.id) : null;
            if (sceneKey && ctx.compSeen && ctx.compSeen[sceneKey]) {
                a.sceneRef = sceneKey;
            } else {
                if (sceneKey && ctx.compSeen) { ctx.compSeen[sceneKey] = true; }
                for (j = 1; j <= src.numLayers; j++) {
                    sub.push(src.layer(j));
                }
                a.scene = capture(src, sub, "layers", null, depth + 1, ctx.warnings, ctx.compSeen);
                a.scene.name = src.name;
                if (sceneKey) { a.sceneId = sceneKey; }
            }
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
    function capture(comp, layers, kindName, indices, depth, warnings, compSeen) {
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
        var ctx = { warnings: p.warnings, origin: 0, compSeen: compSeen || {} },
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
    // Count inserted layers once. Content badges include the contents of nested comps.
    // Bound the preview to the front of the stack, including duplicates. No asset paths.
    function previewStack(p) {
        var stack = [], i, a, flags;
        if (p.layers) {
            for (i = 0; i < p.layers.length && i < 8; i++) {
                a = p.layers[i]; flags = a.flags || {};
                stack.push({type:flags.adjustmentLayer ? "adj" : a.type,
                    name:String(a.name || "").slice(0,64), label:typeof flags.label === "number" ? flags.label : 0,
                    first:a.first, last:a.last});
            }
        }
        return stack;
    }
    function summary(p) {
        var out = { layers: p.layers ? p.layers.length : 0, types: [], fx: 0, keyed: false, threeD: false },
            seen = {};
        function visit(n) {
            var list = n.children || n.axes, i;
            if (n.match === "ADBE Marker") { return; }
            if (n.keys && n.keys.length) { out.keyed = true; }
            if (n.match === "ADBE Effect Parade" && n.children) { out.fx += n.children.length; }
            for (i = 0; list && i < list.length; i++) { visit(list[i]); }
        }
        function scene(data) {
            var i, j, a;
            if (data.kind === "effects") { visit(data.effects); return; }
            for (i = 0; i < data.layers.length; i++) {
                a = data.layers[i];
                if (!seen[a.type]) { out.types.push(a.type); seen[a.type] = true; }
                if (a.flags.threeDLayer || a.flags.threeDPerChar || a.type === "light" || a.type === "camera") {
                    out.threeD = true;
                }
                for (j = 0; j < a.groups.length; j++) { visit(a.groups[j]); }
                if (a.type === "comp" && a.scene) { scene(a.scene); }
            }
        }
        scene(p);
        return out;
    }
    function numeric(v) {
        return typeof v === "number" && isFinite(v);
    }
    function vector(a, length) {
        if (!savedJSON.array(a) || a.length !== length) { return false; }
        for (var i = 0; i < a.length; i++) { if (!numeric(a[i])) { return false; } }
        return true;
    }
    function checkValue(v, layerRef) {
        var i, r, end = 0;
        if (layerRef && (!numeric(v) || v < 0 || v % 1)) { fail("Invalid Layer Control index."); }
        if (numeric(v) || typeof v === "string" || typeof v === "boolean") { return; }
        if (savedJSON.array(v) && v.length && vector(v, v.length)) { return; }
        if (v && v.type === "text" && typeof v.text === "string" && savedJSON.array(v.runs)) {
            for (i = 0; i < v.runs.length; i++) {
                r = v.runs[i];
                if (!r || r.from !== end || !numeric(r.to) || r.to % 1 || r.to <= end || r.to > v.text.length) {
                    fail("Invalid saved text range.");
                }
                end = r.to;
            }
            return;
        }
        if (v && v.type === "marker" && v.data && typeof v.data.comment === "string") { return; }
        if (v && v.type === "shape" && v.data && savedJSON.array(v.data.vertices)) {
            for (i = 0; i < v.data.vertices.length; i++) {
                if (!vector(v.data.vertices[i], 2)) { fail("Invalid shape vertex."); }
            }
            return;
        }
        fail("Invalid saved property value.");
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
            (n.name !== undefined && typeof n.name !== "string") ||
            (n.expression !== undefined && typeof n.expression !== "string")
        ) {
            fail("Invalid property tree.");
        }
        if ((n.children ? 1 : 0) + (n.axes ? 1 : 0) + (n.keys ? 1 : 0) + (n.value !== undefined ? 1 : 0) !== 1) {
            fail("Ambiguous property value.");
        }
        if (n.axes && (n.axes.length < 2 || n.axes.length > 3)) {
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
                checkValue(k.value, n.layerRef);
            }
        } else {
            checkValue(n.value, n.layerRef);
        }
    }
    function validate(p, depth, seenScenes) {
        var i,
            j,
            a,
            g,
            seen = {},
            l,
            k,
            sceneMap = seenScenes || {};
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
        for (i = 0; i < p.warnings.length; i++) {
            if (typeof p.warnings[i] !== "string") { fail("Invalid saved warning."); }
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
                Math.abs(a.stretch) < 1 || Math.abs(a.stretch) > 9900 ||
                !a.flags || typeof a.flags !== "object" || savedJSON.array(a.flags) ||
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
                (!a.solid || !vector(a.solid.color, 3) || !numeric(a.solid.width) || a.solid.width <= 0 ||
                    !numeric(a.solid.height) || a.solid.height <= 0 || !numeric(a.solid.aspect) || a.solid.aspect <= 0)
            ) {
                fail("Invalid solid.");
            }
            if (a.box && (!vector(a.box, 2) || a.box[0] <= 0 || a.box[1] <= 0)) {
                fail("Invalid box text size.");
            }
            if (a.type === "comp") {
                if (a.sceneRef !== undefined) {
                    if (
                        typeof a.sceneRef !== "string" ||
                        !/^c[0-9A-Za-z_-]+$/.test(a.sceneRef) ||
                        a.scene !== undefined ||
                        !sceneMap[a.sceneRef]
                    ) {
                        fail("Invalid shared precomposition reference.");
                    }
                } else {
                    validate(a.scene, (depth || 0) + 1, sceneMap);
                    if (a.sceneId !== undefined) {
                        if (
                            typeof a.sceneId !== "string" ||
                            !/^c[0-9A-Za-z_-]+$/.test(a.sceneId) ||
                            sceneMap[a.sceneId]
                        ) {
                            fail("Invalid shared precomposition ID.");
                        }
                        sceneMap[a.sceneId] = true;
                    }
                }
            }
            var groupSeen = {};
            for (j = 0; j < a.groups.length; j++) {
                g = a.groups[j];
                checkNode(g, 0);
                if (groupSeen[g.match]) { fail("Duplicate layer property group."); }
                groupSeen[g.match] = true;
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
        // A shared matte is legal, a cycle in either directed graph is not.
        checkLinks(p.layers, "parent", "Circular parenting.");
        checkLinks(p.layers, "matte", "Circular track matte.");
    }
    function checkLinks(layers, field, message) {
        var visited = {}, i, pos;
        for (i = 1; i <= layers.length; i++) {
            pos = i;
            while (pos && !visited[pos]) {
                visited[pos] = i;
                pos = layers[pos - 1][field];
            }
            if (pos && visited[pos] === i) { fail(message); }
        }
    }
    function media(p) {
        for (var i = 0; i < p.layers.length; i++) {
            var a = p.layers[i];
            if (a.type === "footage" && !new File(a.file).exists) {
                fail("Missing footage: " + a.file);
            }
            if (a.type === "comp" && a.scene) {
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
            var sourceFile = savedTree.get(item, "file");
            if (sourceFile && sourceFile.fsName === file.fsName && !item.footageMissing) {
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
            tx.sharedComps = tx.sharedComps || {};
            tx.sceneDefs = tx.sceneDefs || {};
            var sub, defKey = a.sceneRef || a.sceneId, defScene = a.scene || (defKey ? tx.sceneDefs[defKey] : null);
            if (defKey && tx.sharedComps[defKey]) {
                sub = tx.sharedComps[defKey];
            } else {
                if (!defScene) { fail("Missing shared precomposition: " + defKey); }
                sub = app.project.items.addComp(defScene.name, defScene.width, defScene.height, defScene.aspect, defScene.duration, defScene.fps);
                tx.items.push(sub);
                if (defKey) { tx.sharedComps[defKey] = sub; }
                restore(defScene, sub, 0, false, tx);
            }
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
    function collectSceneDefs(p, map) {
        var i, a;
        if (!p || !p.layers) { return; }
        for (i = 0; i < p.layers.length; i++) {
            a = p.layers[i];
            if (a.type === "comp" && a.scene) {
                if (a.sceneId) { map[a.sceneId] = a.scene; }
                collectSceneDefs(a.scene, map);
            }
        }
    }
    function stripExprLiterals(code) {
        return String(code || "").replace(
            /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g,
            function (tok) {
                var ch = tok.charAt(0);
                return (ch === '"' || ch === "'") ? '""' : " ";
            }
        );
    }
    function checkNumericLayerRefs(expressions, refs) {
        var i, item, clean, re, m, idx, mapped;
        for (i = 0; i < expressions.length; i++) {
            item = expressions[i];
            if (!item || !item.node || !item.node.active || !item.node.expression) { continue; }
            clean = stripExprLiterals(item.node.expression);
            re = /(?:thisComp\s*\.\s*|^|[^\w$.])layer\s*\(\s*(\d+)\s*\)/g;
            while ((m = re.exec(clean))) {
                idx = parseInt(m[1], 10);
                if (refs[idx] && refs[idx].index !== idx) {
                    fail("Saved expression references numeric layer(" + idx + "), which changed index on paste. Use layer names instead.");
                }
            }
        }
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
        tx.sceneDefs = tx.sceneDefs || {};
        collectSceneDefs(p, tx.sceneDefs);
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
        checkNumericLayerRefs(ctx.expressions, ctx.refs);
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
                        var prevExprLen = ctx.expressions.length;
                        fx = ctx.layer.property("ADBE Effect Parade");
                        savedTree.prepare(fx, p.effects, ctx, true);
                        // Reacquire after addProperty / applyPreset. Preserve the target's master FX switch.
                        fx = ctx.layer.property("ADBE Effect Parade");
                        for (j = 0; j < children.length; j++) {
                            var added = fx.property(starts[k] + 1 + j);
                            if (!added || added.matchName !== children[j].match) { fail("Unexpected effect order."); }
                            savedTree.apply(added, children[j], ctx);
                        }
                        checkNumericLayerRefs(ctx.expressions.slice(prevExprLen), ctx.refs);
                    }
                    savedTree.finishExpressions(ctx);
                    steps.message = "Effects applied to " + targets.length + " layer(s)." + warning(warn);
                } catch (e) {
                    var incomplete = false;
                    for (i = targets.length - 1; i >= 0; i--) {
                        try {
                            fx = targets[i].property("ADBE Effect Parade");
                            for (j = fx.numProperties; j > starts[i]; j--) {
                                try { fx.property(j).remove(); } catch (cannotRemove) { incomplete = true; }
                            }
                        } catch (unavailable) { incomplete = true; }
                    }
                    if (incomplete) { fail(String(e) + " Cleanup was incomplete. Use Undo."); }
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
    return { capture: capture, validate: validate, previewStack:previewStack, summary: summary, plan: plan, warning: warning };
})();
