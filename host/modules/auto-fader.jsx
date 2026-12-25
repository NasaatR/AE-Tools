var faderName="AE Tools · Auto Fader", faderNameV2="AE Tools · Layer Motion";
var faderMatch="Pseudo/NasaatAF-1500", faderMatchV2="Pseudo/NasaatAF-1600";
var faderScriptFolder=typeof File!=="undefined" && typeof $!=="undefined" ? File($.fileName).parent : null;
var faderFields=["Enable In","Enable Out","In seconds","Out seconds","Ease (%)","Motion","Side","Travel (px)"];
var faderFieldsV2=["Enable In","Enable Out","In seconds","Out seconds","Ease (%)","Motion","In side","Out side","In travel (px)","Out travel (px)"];
function isFaderMatch(matchName) {
    return matchName===faderMatchV2 || matchName===faderMatch;
}
function faderSchemaFields(matchName) {
    return matchName===faderMatchV2 ? faderFieldsV2 : faderFields;
}
function ownedFaderChannel(p) {
    return p && p.expression && /^\/\/ AE Tools Auto Fader 1\.[56](?:\r\n?|\n)/.test(p.expression);
}
function unmodifiedFaderExpression(code) {
    if (typeof fadeExpression !== "string" || !fadeExpression) { return true; }
    var normalized = String(code || "").replace(/\r\n?/g, "\n");
    var m = /^\/\/ AE Tools Auto Fader 1\.[56]\n([^\n]*)\n([\s\S]*)$/.exec(normalized);
    if (!m) { return false; }
    if (!/^var baseIn=[0-9.eE+-]+, baseOut=[0-9.eE+-]+, axis=(?:-2|-1|0|1)(?:, effectName="(?:\\.|[^"\\])*")?;$/.test(m[1])) {
        return false;
    }
    return m[2] === fadeExpression.replace(/\r\n?/g, "\n");
}
function editableOffset(p,time) { return ownedFaderChannel(p)?p.valueAtTime(time,true):p.value; }
function groupedFader(fx, match) {
    for (var i=1;i<=fx.numProperties;i++) {
        var m=fx.property(i).matchName;
        if (match ? m===match : isFaderMatch(m)) { return fx.property(i); }
    }
    return null;
}
function faderJoinFile(folder, parts) {
    if (!folder) { return null; }
    var encode=typeof File.encode==="function" ? File.encode : null;
    var base=folder.fullName;
    if (!base && folder.fsName) {
        var segs=String(folder.fsName).replace(/\\/g,"/").split("/"), s;
        for (s=0;s<segs.length;s++) {
            if (encode && segs[s] && !(s===0 && /^[A-Za-z]:$/.test(segs[s]))) { segs[s]=encode(segs[s]); }
        }
        base=segs.join("/");
    }
    if (!base) { return null; }
    var out=[base.replace(/\/+$/,"")], i;
    for (i=0;i<parts.length;i++) { out.push(encode ? encode(parts[i]) : parts[i]); }
    return File(out.join("/"));
}
function faderPresetFile(name) {
    name=name || "Auto-Fader.ffx";
    var file=faderJoinFile(faderScriptFolder, ["presets", name]);
    if ((!file || !file.exists) && typeof Folder!=="undefined" && Folder.userData) {
        file=faderJoinFile(Folder.userData, ["Adobe", "CEP", "extensions", "com.nasaat.aetools.panel", "presets", name]);
    }
    if (!file || !file.exists) { fail("Reinstall AE Tools. Missing preset: "+name); }
    return file;
}
function installFaderControl(comp,layer,fx,preset,match) {
    match=match || faderMatch;
    if (fx.canAddProperty(match)) { return fx.addProperty(match); }
    // applyPreset targets the timeline selection, even when invoked on a specific layer.
    var selected=comp.selectedLayers, i, selectedProps=[], props, j;
    for (i=0;i<selected.length;i++) {
        props=selected[i].selectedProperties || [];
        for (j=0;j<props.length;j++) { selectedProps.push(props[j]); }
    }
    try {
        for (i=0;i<selected.length;i++) { selected[i].selected=false; }
        layer.selected=true; layer.applyPreset(preset);
    } finally {
        layer.selected=false;
        for (i=0;i<selected.length;i++) { selected[i].selected=true; }
        for (j=0;j<selectedProps.length;j++) { try { selectedProps[j].selected=true; } catch (invalidated) {} }
    }
    var result=groupedFader(fx,match);
    if (!result) { fail("After Effects could not load the bundled animation control."); }
    return result;
}
function faderChannels(layer) {
    var tr=layer.property("ADBE Transform Group"), opacity=tr && tr.property("ADBE Opacity"), pos=tr && tr.property("ADBE Position");
    if (!pos || !opacity) { fail("Layer motion needs layer Opacity and Position."); }
    var channels=[{p:opacity,axis:-2}];
    if (pos.dimensionsSeparated) {
        channels.push({p:pos.getSeparationFollower(0),axis:0},{p:pos.getSeparationFollower(1),axis:1});
    } else { channels.push({p:pos,axis:-1}); }
    for (var i=0;i<channels.length;i++) {
        var p=channels[i].p;
        if (!p || !p.canSetExpression || (p.expression && (!ownedFaderChannel(p) || !unmodifiedFaderExpression(p.expression)))) {
            fail("Layer motion needs editable Opacity and Position. A custom transform expression on "+layer.name+" was preserved.");
        }
    }
    return channels;
}
function originalFaderDriver(code) {
    var body=code.replace(/\r\n?/g,"\n").replace(/^.*\n[^\n]*\n/,""), hash=5381, i;
    for (i=0;i<body.length;i++) { hash=((hash*33)^body.charCodeAt(i))>>>0; }
    return body.length===2063 && hash===4193915335;
}
function legacyFader(fx,rig,time) {
    var values=[], names=[], i;
    if (rig.matchName!=="ADBE Geometry2") { fail("The Auto Fader effect name is already in use."); }
    // Migrate a plain 1.4 fade only. A renderer that an artist has modified
    // can change image processing order; preserve that instance intact.
    var opacity=rig.property("ADBE Geometry2-0008"), position=rig.property("ADBE Geometry2-0002");
    var code=opacity && opacity.expression || "", prefix="// AE Tools Auto Fader 1.4";
    var base=/var baseIn=([0-9.eE+-]+), baseOut=([0-9.eE+-]+)/.exec(code);
    if (!base || code.indexOf(prefix)!==0 || !position || position.expression.indexOf(prefix)!==0 ||
        !originalFaderDriver(code) || !originalFaderDriver(position.expression) || !opacity.expressionEnabled || !position.expressionEnabled || rig.enabled===false || rig.propertyIndex!==fx.numProperties) {
        fail("This edited 1.4 fader was preserved. New layers use a single Layer Motion effect.");
    }
    var anchor=rig.property("ADBE Geometry2-0001"), rawPosition=position.valueAtTime(time,true);
    if (opacity.valueAtTime(time,true)!==100 || !anchor || rawPosition[0]!==anchor.value[0] || rawPosition[1]!==anchor.value[1]) {
        fail("The 1.4 Transform has a custom base value. It was preserved.");
    }
    for (i=0;i<faderFields.length;i++) {
        var name="AF · "+faderFields[i], control=uniqueMotionProperty(fx,name);
        var expected=i===6?"ADBE Dropdown Control":(i===0 || i===1 || i===5)?"ADBE Checkbox Control":"ADBE Slider Control";
        var p=control && control.matchName===expected && control.property(1);
        if (!p || p.numKeys || p.expression) { fail("The 1.4 fader has edited or animated controls. It was preserved."); }
        values.push(p.value); names.push(name);
    }
    if (values[5]) { fail("The 1.4 fader uses effect-space movement. It was preserved. New faders use layer Position."); }
    for (i=1;i<=rig.numProperties;i++) {
        var field=rig.property(i);
        if (field.numKeys || (field.matchName!=="ADBE Geometry2-0008" && field.matchName!=="ADBE Geometry2-0002" && (field.isModified || field.expression))) {
            fail("The 1.4 Transform has additional edits. It was preserved.");
        }
    }
    return {values:values,names:names,baseIn:Number(base[1]),baseOut:Number(base[2])};
}
function planLayerMotion(comp, layer, args, scope, steps) {
    var fd=comp.frameDuration, fx=layer.property("ADBE Effect Parade"), marks=layer.property("ADBE Marker");
    if (!fx || !marks || !layer.hasVideo || layer.nullLayer) { fail("Select text or visual layers with a renderable image."); }
    if (layer.locked) { fail("Unlock the selected layers first."); }
    var channels=faderChannels(layer);
    var length=Math.floor((layer.outPoint-layer.inPoint)/fd+0.000001);
    var limit=scope===2 ? Math.floor((length-1)/2) : length-1;
    var frames=args[3] || Math.min(Math.round(2/fd), limit);
    if (frames<1 || frames>limit || (scope===2 && length<4) || (scope===1 && length<3)) {
        fail("The requested motion does not fit this layer. Choose fewer frames or use automatic timing.");
    }
    var existing=groupedFader(fx), old14=!existing && uniqueMotionProperty(fx,faderName);
    if (old14) { fail("This layer has a legacy 1.4 Auto Fader. Remove it in Manage animations before applying Move."); }
    var addIn=scope!==1, addOut=scope!==0;
    var inSide=scope===1 ? oppositeSide(args[1]) : args[1];
    var outSide=scope===1 ? args[1] : oppositeSide(args[1]);
    var isV2=!existing || existing.matchName===faderMatchV2;
    var prevBase=null, updates=[], i, k;
    if (existing) {
        var enIn=existing.property("Enable In"), enOut=existing.property("Enable Out");
        if (!enIn || !enOut) { fail("The Layer Motion effect is incomplete. Remove its animation before applying a new effect."); }
        if ((addIn && phaseEnabled(enIn)) || (addOut && phaseEnabled(enOut))) {
            fail("Motion already exists. Use Manage animations to replace or remove it.");
        }
        prevBase=/var baseIn=([0-9.eE+-]+), baseOut=([0-9.eE+-]+)/.exec(channels[0].p.expression || "");
    }
    var inTime=layer.inPoint+frames*fd, outTime=layer.outPoint-Math.max(2,frames)*fd;
    var specs=[];
    if (addIn) { specs.push({exit:false,label:"In",time:inTime,addCue:true}); }
    if (addOut) { specs.push({exit:true,label:"Out",time:outTime,addCue:true}); }
    for (i=0;i<specs.length;i++) {
        var sp=specs[i];
        for (k=1;k<=marks.numKeys;k++) {
            var mLabel=marks.keyValue(k).comment, mTime=marks.keyTime(k);
            if (Math.abs(mTime-sp.time)<0.00001 && mLabel===sp.label && sp.addCue) { sp.addCue=false; }
            else if (mLabel===sp.label || Math.abs(mTime-sp.time)<0.00001) {
                fail("A shared or existing marker conflicts with "+sp.label+". Keep its timing or move it first.");
            }
            if ((sp.exit && (mLabel==="In" || mLabel===motionNames(false).oldStart) && mTime>=sp.time-0.00001) ||
                (!sp.exit && (mLabel==="Out" || mLabel===motionNames(true).oldStart) && mTime<=sp.time+0.00001)) {
                fail("The entry and exit intervals overlap.");
            }
        }
    }
    var fallbackFrames=Math.min(Math.round(2/fd), Math.max(2, length-1));
    var inSecProp=existing && readAnimationControl(existing.property("In seconds"));
    var outSecProp=existing && readAnimationControl(existing.property("Out seconds"));
    var baseIn=addIn ? (inTime-layer.inPoint) : (prevBase ? Number(prevBase[1]) : (inSecProp ? inSecProp.value : fallbackFrames*fd));
    var baseOut=addOut ? (layer.outPoint-outTime) : (prevBase ? Number(prevBase[2]) : (outSecProp ? outSecProp.value : Math.max(2,fallbackFrames)*fd));
    function queueExisting(field, val) {
        var prop=existing.property(field), data=readAnimationControl(prop);
        if (!data) { fail("The Layer Motion effect is incomplete. Remove its animation before applying a new effect."); }
        if ((data.keys || data.expression) && data.value!==val) {
            fail("Edit the animated Layer Motion control in Effect Controls or remove this phase first.");
        }
        updates.push({p:prop, prev:data.value, next:val});
    }
    if (existing) {
        if (addIn) {
            queueExisting("Enable In", 1);
            queueExisting("In seconds", baseIn);
            queueExisting(isV2 ? "In side" : "Side", inSide+1);
            queueExisting(isV2 ? "In travel (px)" : "Travel (px)", args[2]);
        }
        if (addOut) {
            queueExisting("Enable Out", 1);
            queueExisting("Out seconds", baseOut);
            queueExisting(isV2 ? "Out side" : "Side", outSide+1);
            queueExisting(isV2 ? "Out travel (px)" : "Travel (px)", args[2]);
        }
        if (args[2]>0) { queueExisting("Motion", 1); }
    }
    var preset=(!existing && !fx.canAddProperty(faderMatchV2)) ? faderPresetFile("Layer-Motion.ffx") : null;
    var values=[addIn?1:0, addOut?1:0, baseIn, baseOut, 100, args[2]>0?1:0, inSide+1, outSide+1, args[2], args[2]];
    steps.push(function () {
        var original=fx.numProperties, addedMarks=[], saved=[], savedCtrls=[], j, mark, effect;
        try {
            if (existing) {
                effect=existing;
                for (j=0;j<updates.length;j++) {
                    savedCtrls.push(updates[j]);
                    if (updates[j].prev!==updates[j].next) { updates[j].p.setValue(updates[j].next); }
                }
            } else {
                effect=installFaderControl(comp,layer,fx,preset,faderMatchV2);
                var label=faderNameV2, suffix=2;
                while (fx.property(label) && fx.property(label).propertyIndex!==effect.propertyIndex) { label=faderNameV2+" "+suffix++; }
                effect.name=label;
                for (j=0;j<faderFieldsV2.length;j++) {
                    var param=effect.property(faderFieldsV2[j]);
                    if (!param) { fail("Missing Layer Motion control: "+faderFieldsV2[j]); }
                    param.setValue(values[j]);
                }
            }
            for (j=0;j<specs.length;j++) {
                if (!specs[j].addCue) { continue; }
                mark=new MarkerValue(specs[j].label);
                mark.setParameters({aeToolsFader:"1", aeToolsPhase:specs[j].exit?"out":"in"});
                marks.setValueAtTime(specs[j].time,mark);
                addedMarks.push(specs[j].time);
            }
            for (j=0;j<channels.length;j++) {
                var channel=channels[j].p;
                saved.push({p:channel,code:channel.expression || "",on:channel.expressionEnabled});
                var header="// AE Tools Auto Fader 1.6\nvar baseIn="+baseIn+", baseOut="+baseOut+", axis="+channels[j].axis+", effectName="+expressionString(effect.name)+";\n";
                setMotionExpression(channel,header+fadeExpression);
            }
        } catch (e) {
            try {
                for (j=saved.length-1;j>=0;j--) {
                    saved[j].p.expression=saved[j].code;
                    if (saved[j].code) { saved[j].p.expressionEnabled=saved[j].on; }
                }
                for (j=addedMarks.length-1;j>=0;j--) {
                    if (marks.numKeys) {
                        var mk=findKeyAtTime(marks,addedMarks[j],0.00001);
                        if (mk) { marks.removeKey(mk); }
                    }
                }
                for (j=savedCtrls.length-1;j>=0;j--) { savedCtrls[j].p.setValue(savedCtrls[j].prev); }
                if (!existing) { while (fx.numProperties>original) { fx.property(fx.numProperties).remove(); } }
            } catch (cleanupError) { fail(String(e)+" (cleanup: "+String(cleanupError)+")"); }
            throw e;
        }
    });
}
catalog.autoFader={title:"Auto Fader",params:[[0,2],[1,600],[1,600],[0,100],[0,1],[0,3],[0,32000]]};
register("autoFader", function (args) {
    var comp=activeComp(), layers=selection(comp,true), steps=[],fd=comp.frameDuration;
    function plan(layer) {
        var fx=layer.property("ADBE Effect Parade"), marks=layer.property("ADBE Marker");
        if (!fx || !marks || !layer.hasVideo || layer.nullLayer) { fail("Select layers with a renderable image."); }
        var existing=groupedFader(fx);
        if (existing) { return; }
        var old=uniqueMotionProperty(fx,faderName), legacy=old && legacyFader(fx,old,comp.time);
        var channels=faderChannels(layer), preset=fx.canAddProperty(faderMatch)?null:faderPresetFile();
        var frames=Math.floor((layer.outPoint-layer.inPoint)/fd+0.000001);
        if (frames<4) { fail("Auto Fader needs at least four visible frames."); }
        var requestedIn=Math.max(1,Math.round(args[1]/10/fd)), requestedOut=Math.max(2,Math.round(args[2]/10/fd));
        var fit=Math.min(1,(frames-1)/(requestedIn+requestedOut));
        var outFrames=Math.min(frames-2,Math.max(2,Math.floor(requestedOut*fit)));
        var inFrames=Math.min(frames-1-outFrames,Math.max(1,Math.floor(requestedIn*fit)));
        if (args[0]===1) { inFrames=Math.min(frames-1,requestedIn); }
        if (args[0]===2) { outFrames=Math.min(frames-1,requestedOut); }
        var enabled=[args[0]!==2,args[0]!==1];
        var labels=["In","Out"], times=[layer.inPoint+inFrames*fd,layer.outPoint-outFrames*fd], seen=[false,false],i,k;
        for (k=1;k<=marks.numKeys;k++) {
            for (i=0;i<2;i++) {
                if (enabled[i] && marks.keyValue(k).comment===labels[i]) {
                    if (seen[i]) { fail("Auto Fader needs unique In and Out markers."); }
                    seen[i]=true; times[i]=marks.keyTime(k);
                }
            }
        }
        if (!legacy && ((enabled[0] && (times[0]<=layer.inPoint || times[0]>layer.outPoint-fd+0.000001)) || (enabled[1] && (times[1]<layer.inPoint || times[1]>=layer.outPoint-fd/2)) || enabled[0] && enabled[1] && times[1]<=times[0])) {
            fail("Move the In and Out cues inside the layer in chronological order.");
        }
        var additions=legacy?[]:enabled[0] && enabled[1]?pendingCues(marks,labels,times):pendingCues(marks,[labels[enabled[0]?0:1]],[times[enabled[0]?0:1]]);
        var baseIn=legacy?legacy.baseIn:times[0]-layer.inPoint, baseOut=legacy?legacy.baseOut:layer.outPoint-times[1];
        var values=legacy?legacy.values:[args[0]===2?0:1,args[0]===1?0:1,baseIn,baseOut,args[3],args[4],args[5]+1,args[6]];
        steps.push(function () {
            var original=fx.numProperties, addedMarks=[], saved=[], j, mark, effect;
            try {
                effect=installFaderControl(comp,layer,fx,preset);
                if (legacy) { fx.property(faderName).name=faderName+" (1.4)"; }
                effect.name=faderName;
                for (j=0;j<faderFields.length;j++) {
                    var param=effect.property(faderFields[j]);
                    if (!param) { fail("Missing Auto Fader control: "+faderFields[j]); }
                    param.setValue(values[j]);
                }
                for (j=0;j<additions.length;j++) {
                    mark=new MarkerValue(additions[j].name); mark.setParameters({aeToolsFader:"1"});
                    marks.setValueAtTime(additions[j].time,mark); addedMarks.push(additions[j].time);
                }
                for (j=0;j<channels.length;j++) {
                    var channel=channels[j].p;
                    saved.push({p:channel,code:channel.expression || "",on:channel.expressionEnabled});
                    var header="// AE Tools Auto Fader 1.5\nvar baseIn="+baseIn+", baseOut="+baseOut+", axis="+channels[j].axis+";\n";
                    setMotionExpression(channel,header+fadeExpression);
                }
            } catch (e) {
                try {
                    for (j=saved.length-1;j>=0;j--) {
                        saved[j].p.expression=saved[j].code;
                        if (saved[j].code) { saved[j].p.expressionEnabled=saved[j].on; }
                    }
                    for (j=addedMarks.length-1;j>=0;j--) {
                        if (marks.numKeys) {
                            var mk=findKeyAtTime(marks,addedMarks[j],0.00001);
                            if (mk) { marks.removeKey(mk); }
                        }
                    }
                    while (fx.numProperties>original) { fx.property(fx.numProperties).remove(); }
                    if (legacy && fx.property(faderName+" (1.4)")) { fx.property(faderName+" (1.4)").name=faderName; }
                } catch (cleanupError) { fail(String(e)+" (cleanup: "+String(cleanupError)+")"); }
                throw e;
            }
            if (legacy) {
                fx.property(faderName+" (1.4)").remove();
                for (j=0;j<legacy.names.length;j++) { fx.property(legacy.names[j]).remove(); }
            }
        });
    }
    for (var i=0;i<layers.length;i++) { plan(layers[i]); }
    return steps;
});
