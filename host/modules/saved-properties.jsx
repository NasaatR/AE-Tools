// Plain values only cross the disk boundary. Never hold a live AE child while adding siblings.
var savedTree = (function () {
    var textFields = (
        "font fontSize fontCapsOption fontBaselineOption fauxBold fauxItalic horizontalScale verticalScale " +
        "tracking autoKernType kerning baselineShift baselineDirection digitSet tsume ligature noBreak " +
        "lineJoinType strokeWidth strokeOverFill strokeColor fillColor applyStroke applyFill " +
        "leading leadingType autoLeading justification direction composerEngine everyLineComposer " +
        "firstLineIndent startIndent endIndent spaceBefore spaceAfter hangingRoman autoHyphenate"
    ).split(" ");
    var boxFields = (
        "lineOrientation boxTextSize boxTextPos boxAutoFitPolicy boxFirstBaselineAlignment " +
        "boxFirstBaselineAlignmentMinimum boxInsetSpacing boxVerticalAlignment"
    ).split(" ");
    var shapeFields = (
        "vertices inTangents outTangents closed featherSegLocs featherRelSegLocs featherRadii " +
        "featherInterps featherTensions featherTypes featherRelCornerAngles"
    ).split(" ");
    var markerFields =
        "comment chapter url frameTarget cuePointName eventCuePoint duration label protectedRegion".split(" ");
    var maskFields = "maskMode inverted rotoBezier maskFeatherFalloff maskMotionBlur color locked".split(" ");
    var styleNames = [
        "dropShadow",
        "innerShadow",
        "outerGlow",
        "innerGlow",
        "bevelEmboss",
        "chromeFX",
        "solidFill",
        "gradientFill",
        "frameFX"
    ];
    function get(o, k) {
        try {
            return o[k];
        } catch (ignore) {
            return undefined;
        }
    }
    function prop(o, k) {
        try {
            return o.property(k);
        } catch (ignore) {
            return null;
        }
    }
    function note(ctx, text) {
        if (!ctx || !ctx.warnings) {
            return;
        }
        for (var i = 0; i < ctx.warnings.length; i++) {
            if (ctx.warnings[i] === text) {
                return;
            }
        }
        if (ctx.warnings.length < 30) {
            ctx.warnings.push(text);
        }
    }
    function plain(v) {
        var out = [],
            i;
        if (v === null || v === undefined) {
            return undefined;
        }
        if (typeof v === "string" || typeof v === "boolean") {
            return v;
        }
        if (savedJSON.array(v)) {
            for (i = 0; i < v.length; i++) {
                out.push(plain(v[i]));
            }
            return out;
        }
        try {
            var n = Number(v);
            if (isFinite(n)) {
                return n;
            }
        } catch (notNumber) {}
        return undefined;
    }
    function fields(o, names) {
        var r = {},
            i,
            k,
            v;
        for (i = 0; i < names.length; i++) {
            k = names[i];
            v = plain(get(o, k));
            if (v !== undefined) {
                r[k] = v;
            }
        }
        return r;
    }
    // Where a host requires a typed Enumerator, look it up by its saved numeric value.
    // Only these known AE types may be resolved. Imported data cannot select a global.
    var enumTypes = {
            blendingMode: "BlendingMode",
            trackMatteType: "TrackMatteType",
            lightType: "LightType",
            quality: "LayerQuality",
            samplingQuality: "LayerSamplingQuality",
            autoOrient: "AutoOrientType",
            frameBlendingType: "FrameBlendingType",
            maskMode: "MaskMode",
            maskFeatherFalloff: "MaskFeatherFalloff",
            maskMotionBlur: "MaskMotionBlur",
            justification: "ParagraphJustification",
            direction: "ParagraphDirection",
            fontCapsOption: "FontCapsOption",
            fontBaselineOption: "FontBaselineOption",
            autoKernType: "AutoKernType",
            baselineDirection: "BaselineDirection",
            digitSet: "DigitSet",
            lineJoinType: "LineJoinType",
            leadingType: "LeadingType",
            composerEngine: "ComposerEngine",
            lineOrientation: "LineOrientation",
            boxAutoFitPolicy: "BoxAutoFitPolicy",
            boxFirstBaselineAlignment: "BoxFirstBaselineAlignment",
            boxVerticalAlignment: "BoxVerticalAlignment"
        },
        enumCache = {};
    function enumValue(k, v) {
        var type = enumTypes[k],
            obj,
            fields,
            i,
            name,
            values;
        if (typeof v !== "number" || !type || typeof $ === "undefined") {
            return v;
        }
        if (!enumCache[type]) {
            values = enumCache[type] = {};
            try {
                obj = $.global[type];
                if (obj) {
                    fields = obj.reflect && obj.reflect.properties;
                    if (fields) {
                        for (i = 0; i < fields.length; i++) {
                            name = fields[i].name;
                            if (/^[A-Z][A-Z_0-9]+$/.test(name)) {
                                values[Number(obj[name])] = obj[name];
                            }
                        }
                    }
                    for (name in obj) {
                        if (/^[A-Z][A-Z_0-9]+$/.test(name)) {
                            values[Number(obj[name])] = obj[name];
                        }
                    }
                }
            } catch (noReflection) {}
        }
        return enumCache[type][v] !== undefined ? enumCache[type][v] : v;
    }
    function setFields(o, r, names, ctx) {
        if (!r) {
            return;
        }
        for (var i = 0; i < names.length; i++) {
            var k = names[i],
                v = r[k];
            if (v === undefined || k === "locked") {
                continue;
            }
            try {
                var old = get(o, k);
                if (old === v || (typeof v === "number" && old != null && Number(old) === v)) {
                    continue;
                }
                o[k] = enumValue(k, v);
            } catch (unavailable) {
                note(ctx, k);
            }
        }
    }
    function packText(d) {
        var value = {
            type: "text",
            text: d.text,
            box: !!d.boxText,
            style: fields(d, textFields),
            layout: fields(d, boxFields),
            runs: []
        };
        if (d.characterRange && d.text.length) {
            var i,
                styles,
                prev = "",
                key,
                end;
            for (i = 0; i < d.text.length; i = end) {
                end = i + 1;
                if (/[\uD800-\uDBFF]/.test(d.text.charAt(i)) && /[\uDC00-\uDFFF]/.test(d.text.charAt(end))) {
                    end++;
                }
                styles = fields(d.characterRange(i, end), textFields);
                key = savedJSON.stringify(styles);
                if (key === prev) {
                    value.runs[value.runs.length - 1].to = end;
                } else {
                    value.runs.push({ from: i, to: end, style: styles });
                    prev = key;
                }
            }
        }
        return value;
    }
    function pack(v, ctx) {
        var out, k, params;
        if (v && typeof v === "object") {
            if (typeof v.text === "string") {
                return packText(v);
            }
            if (v.vertices !== undefined) {
                return { type: "shape", data: fields(v, shapeFields) };
            }
            if (typeof v.comment === "string") {
                out = { type: "marker", data: fields(v, markerFields), params: {} };
                params = v.getParameters ? v.getParameters() : {};
                for (k in params) {
                    if (
                        Object.prototype.hasOwnProperty.call(params, k) &&
                        !/^(__proto__|constructor|prototype)$/.test(k)
                    ) {
                        out.params[k] = String(params[k]);
                    }
                }
                return out;
            }
        }
        return plain(v);
    }
    function unpack(v, p, ctx) {
        var d, i, run;
        if (!v || typeof v !== "object" || savedJSON.array(v)) {
            return v;
        }
        if (v.type === "text") {
            // A fresh descriptor from the destination preserves paragraph/point text kind.
            d = p.value;
            if (!d || typeof d.text !== "string") {
                d = new TextDocument(v.text);
            }
            if (d.resetCharStyle) {
                d.resetCharStyle();
            }
            if (d.resetParagraphStyle) {
                d.resetParagraphStyle();
            }
            d.text = v.text;
            setFields(d, v.layout, boxFields, ctx);
            setFields(d, v.style, textFields, ctx);
            for (i = 0; i < v.runs.length; i++) {
                run = v.runs[i];
                if (!d.characterRange) {
                    if (v.runs.length > 1) {
                        note(ctx, "mixed text styles");
                    }
                    break;
                }
                setFields(d.characterRange(run.from, run.to), run.style, textFields, ctx);
            }
            return d;
        }
        if (v.type === "shape") {
            d = new Shape();
            setFields(d, v.data, shapeFields, ctx);
            return d;
        }
        if (v.type === "marker") {
            d = new MarkerValue(v.data.comment);
            setFields(d, v.data, markerFields, ctx);
            if (d.setParameters) {
                d.setParameters(v.params);
            }
            return d;
        }
        fail("Unsupported property value.");
    }
    function ease(list, restore) {
        var a = [],
            i;
        for (i = 0; i < list.length; i++) {
            a.push(
                restore
                    ? new KeyframeEase(list[i].speed, list[i].influence)
                    : { speed: list[i].speed, influence: list[i].influence }
            );
        }
        return a;
    }
    function isNonInterpolated(p) {
        return (
            p.matchName === "ADBE Marker" ||
            p.matchName === "ADBE Text Document" ||
            isValue(p, "MARKER") ||
            isValue(p, "TEXT_DOCUMENT")
        );
    }
    function readKey(p, i, ctx) {
        var k = { time: p.keyTime(i) - ctx.origin, value: pack(p.keyValue(i), ctx) };
        // Source Text supports colored key labels even though interpolation is unavailable.
        try { k.label = p.keyLabel(i); } catch (noLabel) {}
        if (isNonInterpolated(p)) {
            return k;
        }
        try {
            k.before = Number(p.keyInInterpolationType(i));
            k.after = Number(p.keyOutInterpolationType(i));
        } catch (noInterp) {}
        try {
            k.easeIn = ease(p.keyInTemporalEase(i), false);
            k.easeOut = ease(p.keyOutTemporalEase(i), false);
        } catch (noEase) {}
        try {
            k.continuous = p.keyTemporalContinuous(i);
            k.auto = p.keyTemporalAutoBezier(i);
        } catch (noBezier) {}
        if (p.isSpatial) {
            k.spatialIn = p.keyInSpatialTangent(i);
            k.spatialOut = p.keyOutSpatialTangent(i);
            k.spatialContinuous = p.keySpatialContinuous(i);
            k.spatialAuto = p.keySpatialAutoBezier(i);
            k.roving = p.keyRoving(i);
        }
        return k;
    }
    function interp(n) {
        if (typeof KeyframeInterpolationType !== "undefined") {
            var t = KeyframeInterpolationType;
            if (n == t.LINEAR) {
                return t.LINEAR;
            }
            if (n == t.HOLD) {
                return t.HOLD;
            }
            if (n == t.BEZIER) {
                return t.BEZIER;
            }
        }
        return n;
    }
    function writeKey(p, i, k, ctx) {
        if (k.label !== undefined && p.setLabelAtKey && p.matchName !== "ADBE Marker") {
            try { p.setLabelAtKey(i, k.label); } catch (noLabel) { note(ctx, "key label"); }
        }
        if (isNonInterpolated(p)) {
            return;
        }
        var inType = k.before !== undefined ? interp(k.before) : undefined,
            outType = k.after !== undefined ? interp(k.after) : undefined;
        if (
            inType !== undefined &&
            outType !== undefined &&
            (!p.isInterpolationTypeValid || (p.isInterpolationTypeValid(inType) && p.isInterpolationTypeValid(outType)))
        ) {
            try {
                if (p.keyInInterpolationType(i) != inType || p.keyOutInterpolationType(i) != outType) {
                    p.setInterpolationTypeAtKey(i, inType, outType);
                }
            } catch (noSetInterp) {
                p.setInterpolationTypeAtKey(i, inType, outType);
            }
        }
        var hold =
            typeof KeyframeInterpolationType !== "undefined" &&
            (k.before == KeyframeInterpolationType.HOLD || k.after == KeyframeInterpolationType.HOLD);
        if (!hold && k.easeIn && k.easeOut) {
            p.setTemporalEaseAtKey(i, ease(k.easeIn, true), ease(k.easeOut, true));
            if (
                inType !== undefined &&
                outType !== undefined &&
                (!p.isInterpolationTypeValid ||
                    (p.isInterpolationTypeValid(inType) && p.isInterpolationTypeValid(outType)))
            ) {
                p.setInterpolationTypeAtKey(i, inType, outType);
            }
        }
        var temporalBezier = !hold && (typeof KeyframeInterpolationType === "undefined" ||
            (inType == KeyframeInterpolationType.BEZIER && outType == KeyframeInterpolationType.BEZIER));
        if (temporalBezier && k.continuous !== undefined && (k.continuous || p.keyTemporalContinuous(i))) {
            p.setTemporalContinuousAtKey(i, k.continuous);
        }
        if (temporalBezier && k.auto !== undefined && (k.auto || p.keyTemporalAutoBezier(i))) {
            p.setTemporalAutoBezierAtKey(i, k.auto);
        }
        if (k.spatialIn) {
            if (!k.spatialAuto) { p.setSpatialAutoBezierAtKey(i, false); }
            p.setSpatialContinuousAtKey(i, k.spatialContinuous);
            if (k.spatialAuto) { p.setSpatialAutoBezierAtKey(i, true); }
            else { p.setSpatialTangentsAtKey(i, k.spatialIn, k.spatialOut); }
        }
    }
    function isValue(p, t) {
        return (
            typeof PropertyValueType !== "undefined" &&
            PropertyValueType[t] !== undefined &&
            p.propertyValueType == PropertyValueType[t]
        );
    }
    function read(p, ctx, selectionMask) {
        var name = p.matchName,
            i,
            node = { match: name },
            n,
            c,
            child;
        if (!name) {
            return null;
        }
        if (get(p, "canSetEnabled") || get(p, "isEffect") || name === "ADBE Mask Atom" || /\/enabled$/.test(name)) {
            node.enabled = get(p, "enabled");
        }
        if (name === "ADBE Mask Atom") {
            node.mask = fields(p, maskFields);
        }
        if (name === "ADBE Vector Group") {
            node.blend = plain(get(p, "blendingMode"));
        }
        if (
            typeof p.numProperties === "number" &&
            !(typeof PropertyType !== "undefined" && p.propertyType == PropertyType.PROPERTY)
        ) {
            node.children = [];
            for (i = 1; i <= p.numProperties; i++) {
                if (selectionMask && !selectionMask[i]) {
                    continue;
                }
                c = prop(p, i);
                if (!c) {
                    continue;
                }
                if (
                    name === "ADBE Layer Styles" &&
                    /\/enabled$/.test(c.matchName) &&
                    !get(c, "enabled") &&
                    !get(c, "isModified")
                ) {
                    continue;
                }
                child = read(c, ctx, null);
                if (child) {
                    child.index = i;
                    if (
                        (typeof PropertyType !== "undefined" && p.propertyType == PropertyType.INDEXED_GROUP) ||
                        /^(ADBE (Effect Parade|Mask Parade|Root Vectors Group|Vectors Group|Text Animators|Text Selectors|Text Animator Properties))$/.test(
                            name
                        )
                    ) {
                        child.dynamic = true;
                        child.name = String(c.name || c.matchName);
                    }
                    node.children.push(child);
                }
            }
            return node;
        }
        if (isValue(p, "NO_VALUE")) {
            return null;
        }
        if (isValue(p, "CUSTOM_VALUE")) {
            if (get(p, "isModified") || p.numKeys) {
                note(ctx, name);
            }
            return null;
        }
        if (get(p, "isSeparationFollower")) {
            return null;
        }
        if (get(p, "isSeparationLeader") && p.dimensionsSeparated) {
            node.axes = [];
            for (i = 0; i < 3; i++) {
                try {
                    c = p.getSeparationFollower(i);
                } catch (noAxis) {
                    break;
                }
                if (!c) {
                    break;
                }
                child = readLeaf(c, ctx, { match: c.matchName });
                if (child) {
                    child.axis = i;
                    node.axes.push(child);
                }
            }
            return node;
        }
        return readLeaf(p, ctx, node);
    }
    function readLeaf(p, ctx, node) {
        var i,
            v,
            expression = get(p, "expression");
        if (get(p, "isModified")) {
            node.modified = true;
        }
        if (expression) {
            node.expression = expression;
            node.active = !!p.expressionEnabled;
        }
        if (isValue(p, "LAYER_INDEX")) {
            node.layerRef = true;
        }
        if (p.numKeys) {
            node.keys = [];
            for (i = 1; i <= p.numKeys; i++) {
                node.keys.push(readKey(p, i, ctx));
            }
        } else {
            if (p.matchName === "ADBE Marker") {
                return null;
            }
            try {
                v = expression ? p.valueAtTime(ctx.origin, true) : p.value;
            } catch (e) {
                if (get(p, "isModified") || expression) {
                    note(ctx, p.matchName);
                }
                return null;
            }
            node.value = pack(v, ctx);
            if (node.value === undefined) {
                if (get(p, "isModified")) {
                    note(ctx, p.matchName);
                }
                return null;
            }
        }
        return node;
    }
    function converted(v, p, node, ctx) {
        if (node.layerRef && v) {
            if (ctx.refs[v]) {
                return ctx.refs[v].index;
            }
            note(ctx, "unselected Layer Control reference");
            return 0;
        }
        return unpack(v, p, ctx);
    }
    function setLeaf(p, node, ctx) {
        var i,
            j,
            k,
            keys = node.keys,
            old;
        // New layers can inherit AE's "Default Position Properties to Separated Dimensions".
        if (get(p, "isSeparationLeader") && !!p.dimensionsSeparated !== !!node.axes) {
            var parent = p.parentProperty;
            p.dimensionsSeparated = !!node.axes;
            p = prop(parent, node.match);
            if (!p || !!p.dimensionsSeparated !== !!node.axes) { fail("Cannot restore " + node.match + " dimensions."); }
        }
        if (node.axes) {
            for (i = 0; i < node.axes.length; i++) {
                var axis = p.getSeparationFollower(i);
                if (!axis) { fail("Missing Position axis " + i + "."); }
                setLeaf(axis, node.axes[i], ctx);
            }
            return;
        }
        if (keys) {
            // Keep at least one key on Time Remap. A new enabled remap already has two.
            for (i = 0; i < keys.length; i++) {
                k = keys[i];
                p.setValueAtTime(ctx.time + k.time, converted(k.value, p, node, ctx));
            }
            // Match in time order. Re-reading every key for every default remap key was quadratic.
            j = keys.length - 1;
            for (i = p.numKeys; i >= 1; i--) {
                var actual = p.keyTime(i) - ctx.time;
                if (j >= 0 && Math.abs(actual - keys[j].time) < 0.000001) {
                    j--;
                } else if (j < 0 || actual > keys[j].time) {
                    p.removeKey(i);
                } else {
                    fail("AE changed the key time on " + node.match + ".");
                }
            }
            if (j >= 0 || p.numKeys !== keys.length) { fail("Unexpected key count on " + node.match); }
            for (i = 0; i < keys.length; i++) {
                writeKey(p, i + 1, keys[i], ctx);
            }
            for (i = 1; i < keys.length - 1; i++) {
                if (keys[i].roving) {
                    p.setRovingAtKey(i + 1, true);
                }
            }
        } else if (node.value !== undefined) {
            var v = converted(node.value, p, node, ctx),
                typed = !!(node.value && typeof node.value === "object" && !savedJSON.array(node.value));
            old = typed ? undefined : get(p, "value");
            if (
                typed ||
                (old !== v &&
                    !(savedJSON.array(v) && savedJSON.array(old) && savedJSON.stringify(v) === savedJSON.stringify(old)))
            ) {
                try {
                    p.setValue(v);
                } catch (e) {
                    // AE exposes hidden/read-only subcontrols on some effect versions.
                    if (
                        node.modified ||
                        node.match === "ADBE Text Document" ||
                        node.match === "ADBE Mask Shape" ||
                        node.match === "ADBE Vector Shape"
                    ) {
                        throw e;
                    }
                    note(ctx, node.match);
                }
            }
        }
        if (node.expression) {
            ctx.expressions.push({ property: p, node: node });
        }
    }
    function finishExpressions(ctx) {
        // Expressions may reference another effect or layer. Install after all base values and keys.
        var i, p, node;
        for (i = 0; i < ctx.expressions.length; i++) {
            p = ctx.expressions[i].property;
            node = ctx.expressions[i].node;
            p.expression = node.expression;
            if (p.expressionEnabled !== !!node.active) {
                p.expressionEnabled = !!node.active;
            }
        }
        for (i = 0; i < ctx.expressions.length; i++) {
            p = ctx.expressions[i].property;
            node = ctx.expressions[i].node;
            if (node.active && p.expressionError) {
                note(ctx, "expression on " + node.match);
            }
        }
        ctx.expressions = [];
        // A locked mask may refuse writes to its expression-bearing children.
        for (i = 0; ctx.lockMasks && i < ctx.lockMasks.length; i++) {
            ctx.lockMasks[i].locked = true;
        }
        ctx.lockMasks = [];
    }
    function presetFor(m) {
        return m === faderMatch
            ? "Auto-Fader.ffx"
            : m === faderMatchV2
              ? "Layer-Motion.ffx"
              : m === textMatch
                ? "Text-Motion.ffx"
                : "";
    }
    function canAdd(g, m) {
        try {
            return !g.canAddProperty || g.canAddProperty(m);
        } catch (e) {
            return false;
        }
    }
    function installStyle(layer, comp, m) {
        for (var i = 0; i < styleNames.length; i++) {
            if (m === styleNames[i] + "/enabled") {
                var view = comp.openInViewer();
                if (!view || !view.setActive()) {
                    fail("Activate destination for Layer Styles.");
                }
                deselectLayers(comp);
                layer.selected = true;
                // AE Layer > Layer Styles. Only the nine known style menu entries are allowed.
                app.executeCommand(9000 + i);
                return;
            }
        }
    }
    function layerRoot(node, ctx) {
        var root = prop(ctx.layer, node.match), i;
        // Some layer types expose the group only after their first native style is added.
        if (!root && node.match === "ADBE Layer Styles" && node.children) {
            for (i = 0; i < node.children.length && !root; i++) {
                installStyle(ctx.layer, ctx.comp, node.children[i].match);
                root = prop(ctx.layer, node.match);
            }
        }
        if (!root || root.matchName !== node.match) {
            fail("Missing layer group: " + node.match);
        }
        return root;
    }
    function prepare(p, node, ctx, append) {
        if (!node.children) {
            return;
        }
        var i,
            n,
            found,
            count,
            fx = node.match === "ADBE Effect Parade",
            base = append ? p.numProperties : 0;
        for (i = 0; i < node.children.length; i++) {
            n = node.children[i];
            count = p.numProperties;
            found = n.index && !append ? prop(p, n.index) : null;
            if (found && found.matchName !== n.match) {
                found = null;
            }
            if (!found && !n.dynamic) {
                found = prop(p, n.match);
            }
            if (
                node.match === "ADBE Layer Styles" &&
                /\/enabled$/.test(n.match) &&
                (!found || get(found, "canSetEnabled") === false)
            ) {
                installStyle(ctx.layer, ctx.comp, n.match);
                p = ctx.layer.property(node.match);
                found = prop(p, n.match);
                if (found && get(found, "canSetEnabled") === false && !get(found, "enabled")) {
                    fail("Unavailable style: " + n.match);
                }
            }
            if (!found && canAdd(p, n.match) && p.addProperty) {
                try {
                    found = p.addProperty(n.match);
                } catch (addError) {
                    if (n.dynamic || fx) {
                        throw addError;
                    }
                }
            }
            if (!found && fx && presetFor(n.match)) {
                installFaderControl(ctx.comp, ctx.layer, p, faderPresetFile(presetFor(n.match)), n.match);
                p = ctx.layer.property(node.match);
                found = prop(p, count + 1);
            }
            if (!found || found.matchName !== n.match || (append && p.numProperties !== base + i + 1)) {
                if (fx || n.dynamic || node.match === "ADBE Mask Parade" || node.match === "ADBE Layer Styles") {
                    fail("Unavailable: " + n.match);
                }
                n.slot = 0;
                note(ctx, n.match);
                continue;
            }
            n.slot = get(found, "propertyIndex") || n.match;
            if (n.name && found.name !== n.name) {
                try {
                    found.name = n.name;
                } catch (fixedName) {
                    note(ctx, "name of " + n.match);
                }
            }
        }
        for (i = 0; i < node.children.length; i++) {
            n = node.children[i];
            if (n.slot) {
                prepare(resolve(p, n), n, ctx, false);
            }
        }
    }
    function resolve(p, n) {
        var c = prop(p, n.slot);
        // Position separation can insert follower properties before Scale / Rotation.
        if ((!c || c.matchName !== n.match) && !n.dynamic) {
            c = prop(p, n.match);
        }
        if (!c || c.matchName !== n.match) {
            fail("Changed property order: " + n.match);
        }
        return c;
    }
    function apply(p, node, ctx) {
        var i, n, c;
        if (node.mask) {
            setFields(p, node.mask, maskFields, ctx);
        }
        if (node.blend !== undefined) {
            setFields(p, { blendingMode: node.blend }, ["blendingMode"], ctx);
        }
        if (node.children) {
            for (i = 0; i < node.children.length; i++) {
                n = node.children[i];
                if (!n.slot) {
                    continue;
                }
                c = resolve(p, n);
                apply(c, n, ctx);
            }
        } else {
            setLeaf(p, node, ctx);
        }
        if (node.enabled !== undefined && p.enabled !== node.enabled) {
            p.enabled = node.enabled;
        }
        if (node.mask && node.mask.locked) {
            if (!ctx.lockMasks) { ctx.lockMasks = []; }
            ctx.lockMasks.push(p);
        }
    }
    return {
        get: get,
        enumValue: enumValue,
        prop: prop,
        fields: fields,
        setFields: setFields,
        note: note,
        read: read,
        layerRoot: layerRoot,
        prepare: prepare,
        apply: apply,
        finishExpressions: finishExpressions,
        canAdd: canAdd,
        presetFor: presetFor
    };
})();
