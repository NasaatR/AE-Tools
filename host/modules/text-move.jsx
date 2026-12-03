function markerTags(marker) {
    return (marker.getParameters && marker.getParameters()) || {};
}
var textMatch="Pseudo/NasaatTM-1600", textControlName="AE Tools · Text Motion";
function legacyControlName(actual, wanted) {
    return actual===wanted || (actual && actual.indexOf(wanted+" ")===0 && /^ +(\d+|\(\d+\))$/.test(actual.substring(wanted.length)));
}
function dropdownControl(fx) {
    var item=fx.property(1);
    return fx.matchName==="ADBE Dropdown Control" || !!(item && item.isDropdownEffect) || /^Pseudo\//.test(fx.matchName) && fx.numProperties===1;
}
function oppositeSide(side) { return side ^ 1; }
function textControlField(exit, side) { return (exit?"Out":"In")+(side?" side":" travel (px)"); }
// Motion ownership is based on the animator, its selector and the linked slider.
// Property references inside indexed AE groups are resolved again after structural edits.
function motionLayer(layer, allowRetime) {
    var text = layer.property("ADBE Text Properties"), anims = text && text.property("ADBE Text Animators");
    var effects = layer.property("ADBE Effect Parade"), marks = layer.property("ADBE Marker");
    if (!anims || !marks || !effects || (!allowRetime && layer.stretch !== 100)) { fail("Select text layers with 100% stretch."); }
    return {layer:layer, anims:anims, effects:effects, marks:marks};
}
function motionNames(exit) {
    var title = "AE Tools · Move " + (exit ? "OUT" : "IN");
    return {title:title, travel:title + " travel (px)", direction:title + " side", cue:exit ? "Out" : "In",
        oldStart:exit ? "AE Tools · Move OUT START" : "AE Tools · Move IN END"};
}
function staggerField(exit) { return (exit?"Out":"In")+" stagger (%)"; }
// Capture primitives while reading an effect. AE can return a null property or
// throw while reading a parameter from an incomplete preset saved in a project.
function readAnimationControl(property) {
    if (!property) { return null; }
    try {
        var value=property.value;
        if (typeof value!=="number" || !isFinite(value)) { return null; }
        return {value:value, keys:property.numKeys, expression:property.expression || ""};
    } catch (unavailable) { return null; }
}
function uniqueMotionProperty(group, name) {
    var result = null, i, p;
    for (i = 1; i <= group.numProperties; i++) {
        p = group.property(i);
        if (p.name === name) {
            if (result) { fail("Duplicate motion controls: " + name); }
            result = p;
        }
    }
    return result;
}
function readMotion(ctx, exit, ownershipOnly) {
    var n=motionNames(exit), anims=[], effects=[], selectors=[], linked={}, i, j, animator, group, driver;
    var pos=null, amount=null, slider=null, menu=null, unit=null, expr="", snapshot=[];
    var travelData=null, sideData=null, staggerData=null;
    var phaseTest=exit ? /isExit\s*=\s*true/ : /isExit\s*=\s*false/;
    function rememberLink(code,pattern,type) {
        var found=pattern.exec(code);
        if (found) { linked["$"+found[1]]=type; }
    }
    for (i=1; i<=ctx.anims.numProperties; i++) {
        animator=ctx.anims.property(i); group=animator.property("ADBE Text Selectors");
        var props=animator.property("ADBE Text Animator Properties"), position=props && props.property("ADBE Text Position 3D");
        var posCode=position && position.expression || "", owned=legacyControlName(animator.name,n.title), candidates=[];
        for (j=1; group && j<=group.numProperties; j++) {
            driver=group.property(j);
            var weight=driver.property("ADBE Text Expressible Amount"), code=weight && weight.expression || "";
            if (legacyControlName(driver.name,n.title+" timing") || (phaseTest.test(code) && (code.indexOf("AE Tools motion ")>=0 || code.indexOf(n.oldStart)>=0))) { owned=true; }
            if (weight) { candidates.push({driver:driver,amount:weight,code:code}); }
        }
        if (!owned) { continue; }
        anims.push(i); pos=position;
        snapshot.push(animator.name,posCode,props && props.numProperties,group && group.numProperties);
        if (candidates.length) {
            driver=candidates[0].driver; amount=candidates[0].amount; expr=candidates[0].code;
            unit=driver.property("ADBE Text Range Type2");
        }
        for (j=0;j<candidates.length;j++) { selectors.push(candidates[j]); snapshot.push(candidates[j].code); }
        // AE rewrites these references when the artist renames an effect.
        if (posCode.indexOf("value.length")>=0) {
            rememberLink(posCode,/var d\s*=\s*thisLayer\.effect\("([^"]+)"\)/,"ADBE Slider Control");
            rememberLink(posCode,/var side\s*=\s*Math\.round\(thisLayer\.effect\("([^"]+)"\)/,"ADBE Dropdown Control");
        }
    }
    for (i=1;i<=ctx.effects.numProperties;i++) {
        var fx=ctx.effects.property(i), type=fx.matchName;
        var travel=type==="ADBE Slider Control" && (legacyControlName(fx.name,n.travel) || linked["$"+fx.name]===type);
        var direction=(legacyControlName(fx.name,n.direction) || linked["$"+fx.name]==="ADBE Dropdown Control") && dropdownControl(fx);
        if (!travel && !direction) { continue; }
        var param=fx.property(1);
        var data=ownershipOnly ? null : readAnimationControl(param);
        if (travel) { slider=param; travelData=data; } else { menu=param; sideData=data; }
        effects.push(i); snapshot.push(fx.name,data && data.value,data && data.keys,data && data.expression);
    }
    var markerOnly=false;
    for (i=1;i<=ctx.marks.numKeys;i++) {
        var mark=ctx.marks.keyValue(i), tags=markerTags(mark);
        if ((tags.aeToolsMotion==="1" && (tags.aeToolsPhase===(exit?"out":"in") || mark.comment===n.cue)) || mark.comment===n.oldStart) { if (removableMotionCue(ctx,i,{intact:false,expr:""},false)) { markerOnly=true; } }
    }
    if (!anims.length && !effects.length && !markerOnly) { return null; }
    var rig={animIndices:anims,effectIndices:effects,menu:menu,slider:slider,settings:null,
        expr:expr,intact:false,snapshot:snapshot.join("|")};
    if (ownershipOnly) { return rig; }
    // Inventory is sufficient to remove the phase. Optional editor settings may
    // be unavailable on an edited layer or on a layer restored from an old AEP.
    try {
        var nativeSlider=ctx.effects.property(n.travel), nativeMenu=ctx.effects.property(n.direction);
        var nativeAnim=ctx.anims.property(n.title);
        var intact=anims.length===1 && nativeAnim && nativeAnim.property("ADBE Text Selectors").numProperties===1 && nativeSlider && slider && pos && unit && amount && selectors.length===1 &&
            effects.length===(menu?2:1) && (!menu || nativeMenu) && pos.expression.indexOf(n.travel)>=0 &&
            expr.indexOf("function movementCurve(")>=0 && (!nativeMenu || pos.expression.indexOf(n.direction)>=0) &&
            !!nativeAnim.property("ADBE Text Animator Properties").property("ADBE Text Opacity");
        if (pos && pos.expression.indexOf(n.direction)>=0 && !menu) { intact=false; }
        var control=groupedFader(ctx.effects,textMatch);
        var grouped=control && pos && pos.expression.indexOf(textControlField(exit,false))>=0;
        if (grouped) {
            slider=control.property(textControlField(exit,false)); menu=control.property(textControlField(exit,true));
            travelData=readAnimationControl(slider);
            sideData=readAnimationControl(menu);
            staggerData=readAnimationControl(control.property(staggerField(exit)));
            intact=!!(nativeAnim && anims.length===1 && nativeAnim.property("ADBE Text Selectors").numProperties===1 && selectors.length===1 && amount && unit && slider && menu &&
                expr.indexOf("function movementCurve(")>=0 && nativeAnim.property("ADBE Text Animator Properties").property("ADBE Text Opacity"));
            snapshot.push(control.name,travelData && travelData.value,sideData && sideData.value,staggerData && staggerData.value);
        }
        rig.slider=slider; rig.menu=menu; rig.snapshot=snapshot.join("|");
        if (!intact || !travelData) { return rig; }
        var unitData=readAnimationControl(unit);
        if (!unitData || grouped && (!sideData || !staggerData) || nativeMenu && !sideData) { return rig; }
        var positionCode=pos.expression, directionValue=0, staggerValue=10;
        if (positionCode.indexOf("[d,0")>=0) { directionValue=3; }
        if (/\*\s*-1/.test(positionCode)) { directionValue=directionValue===3?2:1; }
        if (sideData) { directionValue=sideData.value-1; }
        if (staggerData) { staggerValue=Math.round(staggerData.value); }
        else {
            var match=/stagger\s*=\s*([\d.]+)/.exec(expr);
            if (match) { staggerValue=Math.round(Number(match[1])*100); }
        }
        var settings={unit:0, side:directionValue, travel:Math.round(travelData.value), stagger:staggerValue};
        if (unitData.value===3) { settings.unit=1; }
        rig.settings=settings; rig.intact=true;
    } catch (unreadableSettings) { rig.settings=null; rig.intact=false; }
    return rig;
}
function motionCueIndices(ctx, rig, exit) {
    var found = [], n = motionNames(exit), i, key, legacy;
    if (!rig) { return found; }
    legacy = rig.expr.indexOf(n.oldStart) >= 0;
    for (i = 1; i <= ctx.marks.numKeys; i++) {
        key = ctx.marks.keyValue(i);
        var params=markerTags(key);
        if (key.comment===n.oldStart || (exit && key.comment==="AE Tools · Move OUT END") ||
            (!legacy && key.comment===n.cue) || params.aeToolsPhase===(exit?"out":"in")) { found.push(i); }
    }
    return found;
}
function removableMotionCue(ctx, key, rig, removingReveal) {
    var m = ctx.marks.keyValue(key), params = markerTags(m), k;
    if (m.label || m.duration || m.url || m.chapter || m.frameTarget || m.cuePointName || m.protectedRegion) { return false; }
    for (k in params) { if (params.hasOwnProperty(k) && k !== "aeToolsMotion" && k !== "aeToolsReveal" && k !== "aeToolsPhase") { return false; } }
    if (m.comment === "In" || m.comment === "Out") {
        var reveal = ctx.anims.property("AE Tools · Marker Reveal");
        if ((ctx.effects.property(faderName) || groupedFader(ctx.effects))) { return false; }
        if (reveal && !removingReveal) {
            var selectors = reveal.property("ADBE Text Selectors");
            var selector = selectors && selectors.numProperties && selectors.property(1);
            var start = selector && selector.property("ADBE Text Percent Start");
            var revealCode = start && start.expression;
            if (!revealCode || (m.comment === "In" && revealCode.indexOf('"In"') >= 0) ||
                (m.comment === "Out" && revealCode.indexOf('"Out"') >= 0 && /withExit\s*=\s*1/.test(revealCode))) { return false; }
        }
        if (params.aeToolsMotion !== "1" && params.aeToolsReveal !== "1" && (!rig.intact || /AE Tools motion 1\.[3456]/.test(rig.expr))) { return false; }
    }
    return !!(params.aeToolsMotion==="1" || params.aeToolsReveal==="1" || m.comment==="In" || m.comment==="Out" || m.comment.indexOf("AE Tools · Move ")===0);
}
function flagMotionCue(label) {
    var marker = new MarkerValue(label);
    marker.setParameters({aeToolsMotion:"1",aeToolsPhase:label==="In"?"in":"out"});
    return marker;
}
function setMotionExpression(p, code) {
    if (!p || !p.canSetExpression) { fail("After Effects did not expose a required expression property."); }
    p.expression = code;
    if (!p.expressionEnabled || p.expressionError) { fail(p.expressionError || "The expression did not activate."); }
}
function writeMotion(ctx, spec, args, control) {
    var n = motionNames(spec.exit), anim = ctx.anims.property(n.title);
    if (!anim) {
        anim = ctx.anims.addProperty("ADBE Text Animator"); anim.name = n.title;
        var props = anim.property("ADBE Text Animator Properties");
        props.addProperty("ADBE Text Opacity").setValue(0);
        props.addProperty("ADBE Text Position 3D");
        var sels = anim.property("ADBE Text Selectors");
        while (sels.numProperties) { sels.property(sels.numProperties).remove(); }
        sels.addProperty("ADBE Text Expressible Selector");
    }
    var sideField=textControlField(spec.exit,true), travelField=textControlField(spec.exit,false);
    var menu=control.property(sideField), slider=control.property(travelField);
    var delta=args[2]-slider.value, k;
    if (delta && slider.numKeys) {
        for (k=1;k<=slider.numKeys;k++) { slider.setValueAtKey(k,Math.max(0,Math.min(32000,slider.keyValue(k)+delta))); }
    } else if (!slider.numKeys) { slider.setValue(args[2]); }
    if (menu.value!==spec.side+1) { menu.setValue(spec.side+1); }
    var ref="thisLayer.effect("+expressionString(control.name)+")";
    var sideCode="var ctrl=null; try { ctrl="+ref+"; } catch(missing) {}\n"+
        "var enabled=ctrl && ctrl.active, side=enabled ? Math.round(ctrl("+expressionString(sideField)+"))-1 : 0;\n";
    var expr=sideCode+"var d=enabled ? ctrl("+expressionString(travelField)+") : 0, x=side===2?-d:(side===3?d:0), y=side===0?d:(side===1?-d:0);\n"+
        "value.length===3 ? [x,y,0] : [x,y];";
    setMotionExpression(anim.property("ADBE Text Animator Properties").property("ADBE Text Position 3D"), expr);
    var selector = anim.property("ADBE Text Selectors").property(1);
    selector.name=n.title+" timing";
    selector.property("ADBE Text Range Type2").setValue(args[0] === 1 ? 3 : 4);
    var stagger=control.property(staggerField(spec.exit));
    if (stagger.value!==args[4]) { stagger.setValue(args[4]); }
    var header = "// AE Tools motion 1.6\n" + sideCode + "var isExit = " + spec.exit +
        ", reverseOrder = isExit !== (side % 2 === 1)" +
        ", frames = " + spec.frames + ", stagger = enabled ? ctrl("+expressionString(staggerField(spec.exit))+") / 100 : 0;\n";
    if (spec.addCue) { ctx.marks.setValueAtTime(spec.time, flagMotionCue(n.cue)); }
    setMotionExpression(selector.property("ADBE Text Expressible Amount"), header + moveExpression + "\nenabled ? [weight,weight,weight] : [0,0,0];");
}
function planMotion(args, scope, mode) {
    var comp = activeComp(), layers = mode==="add" ? selection(comp,true) : managedTextLayers(comp), steps = [], fd = comp.frameDuration;
    if (!layers.length) { fail("Select layers to edit."); }
    function plan(layer) {
        if (mode==="add" && !layer.property("ADBE Text Properties")) {
            planLayerMotion(comp, layer, args, scope, steps);
            return;
        }
        var ctx = motionLayer(layer,false), specs = [], drop = {}, exit, n, rig, indices, i, j, k, time, label;
        var dropAnims={}, dropEffects={};
        var length = Math.floor((layer.outPoint-layer.inPoint)/fd + 0.000001);
        var limit = scope === 2 ? Math.floor((length-1)/2) : length-1;
        var frames = args[3] || Math.min(Math.round(2/fd), limit);
        if (frames < 1 || frames > limit || (scope === 2 && length < 4)) {
            fail("The requested motion does not fit this layer. Choose fewer frames or use automatic timing.");
        }
        for (i = 0; i <= 1; i++) {
            if (scope !== 2 && i !== scope) { continue; }
            exit = i === 1; n = motionNames(exit); rig = readMotion(ctx,exit);
            var phaseSide = (scope === 2 && exit) ? oppositeSide(args[1]) : args[1];
            if (mode === "add" && rig && rig.animIndices.length) { fail("Motion already exists. Use Manage animations to replace or remove it."); }
            if ((!rig || !rig.intact) && !ctx.anims.canAddProperty("ADBE Text Animator")) {
                fail("After Effects cannot add a motion animator and slider on this layer.");
            }
            var grouped=groupedFader(ctx.effects,textMatch);
            if (grouped) {
                var side=grouped.property(textControlField(exit,true)), distance=grouped.property(textControlField(exit,false));
                var stagger=grouped.property(staggerField(exit));
                if (!side || !distance || !stagger) {
                    fail("The Text Motion effect is incomplete. Remove its animation before applying a new effect.");
                }
                if ((stagger.numKeys || stagger.expression) && stagger.value!==args[4] || (side.expression || side.numKeys) && side.value!==phaseSide+1 || distance.expression && distance.value!==args[2]) {
                    fail("Edit the animated Text Motion control in Effect Controls or remove this phase first.");
                }
            }
            if (rig && rig.effectIndices.length) {
                if (rig.animIndices.length && ((rig.menu && (rig.menu.numKeys || rig.menu.expression)) ||
                    (rig.slider && (rig.slider.numKeys || rig.slider.expression)))) {
                    fail("The legacy motion has animated controls. Remove this phase before replacing it, or edit its keys in Effect Controls.");
                }
                rig.intact=false;
            }
            if (rig && !rig.intact) {
                for (j=0;j<rig.animIndices.length;j++) { dropAnims[rig.animIndices[j]]=true; }
                for (j=0;j<rig.effectIndices.length;j++) { dropEffects[rig.effectIndices[j]]=true; }
            }
            indices = motionCueIndices(ctx,rig,exit);
            for (j = 0; j < indices.length; j++) {
                if (removableMotionCue(ctx,indices[j],rig,false)) { drop[indices[j]] = true; }
            }
            time = exit ? layer.outPoint - Math.max(2,frames)*fd : layer.inPoint + frames*fd;
            specs.push({exit:exit, side:phaseSide, time:time, frames:frames, addCue:true});
        }
        if (layer.locked) { fail("Unlock the selected text layer before editing its animation."); }
        for (i = 0; i < specs.length; i++) {
                var spec = specs[i]; n = motionNames(spec.exit);
                for (k = 1; k <= ctx.marks.numKeys; k++) {
                    if (drop[k]) { continue; }
                    label = ctx.marks.keyValue(k).comment; time = ctx.marks.keyTime(k);
                    if (Math.abs(time-spec.time) < 0.00001 && label === n.cue && spec.addCue) { spec.addCue = false; }
                    else if (label === n.cue || Math.abs(time-spec.time) < 0.00001) {
                        fail("A shared or existing marker conflicts with " + n.cue + ". Keep its timing or move it first.");
                    }
                    if ((spec.exit && (label === "In" || label === motionNames(false).oldStart) && time > spec.time) ||
                        (!spec.exit && (label === "Out" || label === motionNames(true).oldStart) && time < spec.time)) {
                        fail("The entry and exit intervals overlap.");
                    }
                }
            }
        var preset=(!groupedFader(ctx.effects,textMatch) && !ctx.effects.canAddProperty(textMatch))?faderPresetFile("Text-Motion.ffx"):null;
        steps.push(function () {
            var h;
            var control=groupedFader(ctx.effects,textMatch);
            if (!control) {
                control=installFaderControl(comp,layer,ctx.effects,preset,textMatch);
                var label=textControlName, suffix=2;
                while (ctx.effects.property(label) && ctx.effects.property(label).propertyIndex!==control.propertyIndex) { label=textControlName+" "+suffix++; }
                control.name=label;
            }
            for (h=ctx.anims.numProperties;h>=1;h--) { if (dropAnims[h]) { ctx.anims.property(h).remove(); } }
            for (h=ctx.effects.numProperties;h>=1;h--) { if (dropEffects[h]) { ctx.effects.property(h).remove(); } }
            for (h = ctx.marks.numKeys; h >= 1; h--) { if (drop[h]) { ctx.marks.removeKey(h); } }
            for (h = 0; h < specs.length; h++) {
                writeMotion(ctx,specs[h],args,groupedFader(ctx.effects,textMatch));
            }
        });
    }
    for (var i = 0; i < layers.length; i++) { plan(layers[i]); }
    return steps;
}
function managedTextLayers(comp) {
    var layers=[], all=comp.selectedLayers, i;
    for (i=0;i<all.length;i++) { if (all[i].property("ADBE Text Properties")) { layers.push(all[i]); } }
    if (!layers.length) { fail("Select a text layer."); }
    return layers;
}
function inspectMotion(snapshot) {
    var comp=activeComp(), state=snapshot || animationSnapshot(), layers=state.textLayers;
    if (!layers.length) { fail("Select a text layer."); }
    var counts=[0,0], values=["",""], i,j;
    for (i=0; i<layers.length; i++) {
        var ctx=layers[i].ctx;
        for (j=0; j<2; j++) {
            var exit=j===1, rig=layers[i].rigs[j];
            if (!rig) { continue; }
            counts[j]++;
            var settings=rig.settings;
            if (!settings) { values[j]="edited"; continue; }
            var indices = motionCueIndices(ctx,rig,exit), duration = /frames\s*=\s*(\d+)/.exec(rig.expr);
            var frames = duration ? Number(duration[1]) : 0;
            for (var k=0; k<indices.length; k++) {
                var index = indices[k];
                if (ctx.marks.keyValue(index).comment !== "AE Tools · Move OUT END") {
                    frames = Math.round((exit ? ctx.layer.outPoint-ctx.marks.keyTime(index) : ctx.marks.keyTime(index)-ctx.layer.inPoint)/comp.frameDuration);
                }
            }
            var fields = [settings.unit,settings.side,settings.travel,
                frames === Math.round(2/comp.frameDuration) ? 0 : frames, settings.stagger].join(",");
            if (!values[j]) { values[j] = fields; }
            else if (values[j]!=="edited" && values[j]!==fields) { values[j]="mixed"; }
        }
    }
    return reply(["ok",layers.length,counts[0],counts[1],values[0],values[1],state.scope]);
}
register("textMoveIn", function (args) { return planMotion(args,0,"add"); });
register("textMoveOut", function (args) { return planMotion(args,1,"add"); });
register("textMoveBoth", function (args) { return planMotion(args,2,"add"); });
register("textMotion", function (args) { return args[0]===1 ? planAnimationRemoval([1,args[1]]) : planMotion(args.slice(2),args[1],"replace"); });
register("removeMotion",planAnimationRemoval);
