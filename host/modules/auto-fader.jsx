var faderName="AE Tools · Auto Fader", faderMatch="Pseudo/NasaatAF-1500";
var faderScriptFolder=typeof File!=="undefined" && typeof $!=="undefined" ? File($.fileName).parent : null;
var faderFields=["Enable In","Enable Out","In seconds","Out seconds","Ease (%)","Motion","Side","Travel (px)"];
function ownedFaderChannel(p) {
    return p && p.expression && /^\/\/ AE Tools Auto Fader 1\.5(?:\r\n?|\n)/.test(p.expression);
}
function editableOffset(p,time) { return ownedFaderChannel(p)?p.valueAtTime(time,true):p.value; }
function groupedFader(fx, match) {
    match=match || faderMatch;
    for (var i=1;i<=fx.numProperties;i++) { if (fx.property(i).matchName===match) { return fx.property(i); } }
    return null;
}
function faderPresetFile(name) {
    name=name || "Auto-Fader.ffx";
    var file=faderScriptFolder && File(faderScriptFolder.fsName+"/presets/"+name);
    if (!file || !file.exists) { file=File(Folder.userData.fsName+"/Adobe/CEP/extensions/com.nasaat.aetools.panel/presets/"+name); }
    if (!file.exists) { fail("Reinstall AE Tools. Missing preset: "+name); }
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
    if (!pos || !opacity) { fail("Auto Fader needs layer Opacity and Position."); }
    var channels=[{p:opacity,axis:-2}];
    if (pos.dimensionsSeparated) {
        channels.push({p:pos.getSeparationFollower(0),axis:0},{p:pos.getSeparationFollower(1),axis:1});
    } else { channels.push({p:pos,axis:-1}); }
    for (var i=0;i<channels.length;i++) {
        var p=channels[i].p;
        if (!p || !p.canSetExpression || (p.expression && !ownedFaderChannel(p))) {
            fail("Auto Fader needs editable Opacity and Position. A custom transform expression on "+layer.name+" was preserved.");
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
        fail("This edited 1.4 fader was preserved. New layers use a single Auto Fader effect.");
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
                            var mk=marks.nearestKeyIndex ? marks.nearestKeyIndex(addedMarks[j]) : 0;
                            if (mk && Math.abs(marks.keyTime(mk)-addedMarks[j])<0.00001) { marks.removeKey(mk); }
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
