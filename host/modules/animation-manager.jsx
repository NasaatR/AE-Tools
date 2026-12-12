// The layer owns the animator and effect groups. Keep indices only until that
// group changes, then resolve children again. Never delete a Layer Transform key.
function expressionString(name) {
    return savedJSON.stringify(String(name));
}
function animationContext(l) {
    var text=l.property("ADBE Text Properties"), tr=l.property("ADBE Transform Group");
    var pos=tr && tr.property("ADBE Position"), opacity=tr && tr.property("ADBE Opacity"), channels=[];
    if (opacity) { channels.push(opacity); }
    if (pos && pos.dimensionsSeparated) { channels.push(pos,pos.getSeparationFollower(0),pos.getSeparationFollower(1)); }
    else if (pos) { channels.push(pos); }
    return {layer:l,anims:text && text.property("ADBE Text Animators"),effects:l.property("ADBE Effect Parade"),
        marks:l.property("ADBE Marker"),channels:channels};
}
function animationInventory(ctx,ownershipOnly) {
    var r={move:[null,null],texts:[],faders:[],oldFaders:[],oldFields:[],reveals:[],drivers:[]}, i,j,p,sel,start;
    var fx=ctx.effects;
    if (fx && ctx.marks) {
        var scan=ctx.anims ? ctx : {anims:{numProperties:0,property:function(){return null;}},effects:fx,marks:ctx.marks};
        r.move=[readMotion(scan,false,ownershipOnly),readMotion(scan,true,ownershipOnly)];
    }
    for (i=1;fx && i<=fx.numProperties;i++) {
        p=fx.property(i);
        if (p.matchName===textMatch) { r.texts.push(i); }
        if (isFaderMatch(p.matchName)) { r.faders.push(i); }
        if (p.matchName==="ADBE Geometry2" && ((legacyControlName(p.name,faderName) && fx.property("AF · Enable In")) ||
            /^\/\/ AE Tools Auto Fader 1\.4/.test((p.property("ADBE Geometry2-0008") || {}).expression || ""))) { r.oldFaders.push(i); }
        for (j=0;j<faderFields.length;j++) {
            if (legacyControlName(p.name,"AF · "+faderFields[j]) &&
                (j===6 ? dropdownControl(p) : p.matchName===((j===0 || j===1 || j===5)?"ADBE Checkbox Control":"ADBE Slider Control"))) {
                r.oldFields.push({i:i,field:j});
            }
        }
    }
    for (i=1;ctx.anims && i<=ctx.anims.numProperties;i++) {
        p=ctx.anims.property(i); sel=p.property("ADBE Text Selectors");
        start=sel && sel.numProperties && sel.property(1).property("ADBE Text Percent Start");
        var code=start && start.expression || "";
        if (legacyControlName(p.name,"AE Tools · Marker Reveal") || (code.indexOf("introFrames")>=0 && code.indexOf("var exitStart")>=0 && code.indexOf('cue("In"')>=0)) {
            r.reveals.push({i:i,start:start,entry:!(/introFrames\s*=\s*0\b/.test(code)),exit:/withExit\s*=\s*1/.test(code)});
        }
    }
    for (i=0;i<ctx.channels.length;i++) { if (ownedFaderChannel(ctx.channels[i])) { r.drivers.push(ctx.channels[i]); } }
    return r;
}
function phaseEnabled(p) { return !!(p && (p.value || p.numKeys || p.expressionEnabled && p.expression)); }
function clearControl(p,value) {
    if (!p) { return; }
    if (p.expression) { p.expression=""; }
    for (var k=p.numKeys;k>0;k--) { p.removeKey(k); }
    p.setValue(value);
}
function cleanCue(m) {
    if (m.label || m.duration || m.url || m.chapter || m.frameTarget || m.cuePointName || m.protectedRegion) { return false; }
    var tags=markerTags(m), key;
    for (key in tags) { if (Object.prototype.hasOwnProperty.call(tags,key) && !/^aeTools(Motion|Reveal|Fader|Phase)$/.test(key)) { return false; } }
    return true;
}
function cuePhase(m) {
    var t=markerTags(m);
    if (m.comment==="In" || m.comment==="AE Tools · Move IN END" || t.aeToolsPhase==="in") { return 0; }
    if (m.comment==="Out" || /^AE Tools · Move OUT (END|START)$/.test(m.comment) || t.aeToolsPhase==="out") { return 1; }
    return -1;
}
function managedLayers() {
    var ls=activeComp().selectedLayers;
    if (!ls.length) { fail("Select at least one timeline layer."); }
    return ls;
}
function planAnimationRemoval(args) {
    var family=args[0], phase=args[1], layers=managedLayers(), steps=[];
    function plan(l) {
        var ctx=animationContext(l), r=animationInventory(ctx,true), fx=ctx.effects, anims=ctx.anims, marks=ctx.marks;
        var delFx={}, delAnim={}, delMarks={}, ops=[], touched=false, keep=[false,false], involved=[false,false], i,j,k,p;
        function mark(list,ids) { for (var x=0;x<ids.length;x++) { list[ids[x]]=true; touched=true; } }
        function set(p,v) {
            if (!p) { return; }
            // Removing one phase must not erase a user's animation on a shared effect.
            if (p.numKeys || p.expression || p.isTimeVarying) {
                fail("A shared motion control is animated. Edit it in Effect Controls before removing one phase.");
            }
            ops.push(function(){clearControl(p,v);}); touched=true;
        }
        function selected(f,j) {return (!family || family===f) && (phase===2 || phase===j);}
        var keepText=false;
        for (j=0;j<2;j++) {
            var m=r.move[j];
            if (m && selected(1,j)) {
                mark(delAnim,m.animIndices); mark(delFx,m.effectIndices);
                involved[j]=!!(m.animIndices.length || m.effectIndices.length);
            } else if (m && m.animIndices.length) { keep[j]=keepText=true; }
        }
        if (!family || family===1) {
            if (!keepText) { mark(delFx,r.texts); }
            else if (phase!==2 && involved[phase]) {
                for (i=0;i<r.texts.length;i++) {
                    p=fx.property(r.texts[i]);
                    set(p.property(textControlField(phase===1,false)),24); set(p.property(textControlField(phase===1,true)),1); set(p.property(staggerField(phase===1)),10);
                }
            }
        }
        var keepFader=false;
        function fader(index,entry,exit) {
            var flags=[entry,exit], retained=false, f;
            for (f=0;f<2;f++) {
                if (selected(2,f)) { involved[f]=true; }
                else if (phaseEnabled(flags[f]) || !flags[f]) { keep[f]=retained=true; }
            }
            if (family && family!==2) { return; }
            if (!retained) { if(index) { mark(delFx,[index]); } }
            else { keepFader=true; if (phase!==2 && phaseEnabled(flags[phase])) { set(flags[phase],0); } }
        }
        for (i=0;i<r.faders.length;i++) { p=fx.property(r.faders[i]); fader(r.faders[i],p.property(faderFields[0]),p.property(faderFields[1])); }
        if (r.oldFaders.length || r.oldFields.length) {
            var old=[];
            for (i=0;i<r.oldFields.length;i++) { p=r.oldFields[i]; old[p.field]=fx.property(p.i).property(1); }
            fader(0,old[0],old[1]);
            if ((!family || family===2) && (!keepFader || phase===2)) {
                mark(delFx,r.oldFaders);
                for (i=0;i<r.oldFields.length;i++) { mark(delFx,[r.oldFields[i].i]); }
            }
        }
        if ((!family || family===2) && !keepFader) {
            for (i=0;i<r.drivers.length;i++) {
                (function(driver){ops.push(function(){driver.expression="";});}(r.drivers[i])); touched=true;
            }
        }
        for (i=0;i<r.reveals.length;i++) {
            var reveal=r.reveals[i], active=[reveal.entry,reveal.exit], retained=false;
            for (j=0;j<2;j++) {
                if (selected(3,j)) { if (active[j]) { involved[j]=true; } }
                else if (active[j]) { keep[j]=retained=true; }
            }
            if ((!family || family===3) && !retained) { mark(delAnim,[reveal.i]); }
            else if ((!family || family===3) && active[phase] && reveal.start) {
                (function(start,exit){
                    var code=start.expression;
                    if (!/introFrames\s*=\s*\d+/.test(code) || !/withExit\s*=\s*\d+/.test(code)) {
                        fail("This character reveal has custom timing. Remove both phases to clear it.");
                    }
                    code=exit ? code.replace(/withExit\s*=\s*\d+/,"withExit = 0") :
                        code.replace(/introFrames\s*=\s*\d+/,"introFrames = 0").replace(/var entryEnd\s*=[^;]+;/,"var entryEnd = inPoint;");
                    ops.push(function(){setMotionExpression(start,code);});
                }(reveal.start,phase===1)); touched=true;
            }
        }
        for (k=1;marks && k<=marks.numKeys;k++) {
            var marker=marks.keyValue(k), t=markerTags(marker), ph=cuePhase(marker);
            var lastFader=(!family || family===2) && !keepFader && (r.faders.length || r.oldFaders.length || r.drivers.length);
            if (!/^(In|Out|AE Tools · Move (IN END|OUT START|OUT END))$/.test(marker.comment) || ph<0 ||
                (phase!==2 && ph!==phase && !(lastFader && t.aeToolsFader==="1")) || keep[ph] || !cleanCue(marker)) { continue; }
            var legacy=/^AE Tools · Move (IN END|OUT START|OUT END)$/.test(marker.comment);
            var tagged=t.aeToolsMotion==="1" || t.aeToolsReveal==="1" || t.aeToolsFader==="1";
            if ((tagged && (!family || involved[ph] || (family===1 && t.aeToolsMotion==="1") ||
                (family===2 && t.aeToolsFader==="1") || (family===3 && t.aeToolsReveal==="1"))) || (legacy && (!family || family===1))) { mark(delMarks,[k]); }
        }
        if (!touched) { return; }
        if (l.locked) { fail("Unlock the selected layer before removing its animations."); }
        steps.push(function(){
            var h;
            for (h=0;h<ops.length;h++) { ops[h](); }
            for (h=anims && anims.numProperties;h>0;h--) { if (delAnim[h]) { anims.property(h).remove(); } }
            for (h=fx && fx.numProperties;h>0;h--) { if (delFx[h]) { fx.property(h).remove(); } }
            for (h=marks && marks.numKeys;h>0;h--) { if (delMarks[h]) { marks.removeKey(h); } }
        });
    }
    for (var i=0;i<layers.length;i++) { plan(layers[i]); }
    return steps;
}
function animationSnapshot() {
    var ls=managedLayers(), comp=activeComp(), states=[],ids=[], textLayers=[], faders=0,reveals=0,texts=0, faderData="",revealData="",i,j,k;
    for (i=0;i<ls.length;i++) {
        var l=ls[i],ctx=animationContext(l),r=animationInventory(ctx),fields=[l.id,l.inPoint,l.outPoint,l.locked,l.stretch], fx=ctx.effects;
        ids.push(l.id);
        if (ctx.anims) { texts++; textLayers.push({ctx:ctx,rigs:r.move}); }
        for (j=0;j<2;j++) { var m=r.move[j]; if(m){fields.push(j,m.snapshot,m.expr,m.settings && m.settings.unit);} }
        for (j=0;fx && j<fx.numProperties;j++) {
            var e=fx.property(j+1); fields.push(e.matchName,e.name);
            if (e.matchName===textMatch || isFaderMatch(e.matchName)) {
                var isFaderV2=e.matchName===faderMatchV2;
                var names=e.matchName===textMatch?[textControlField(false,false),textControlField(false,true),textControlField(true,false),textControlField(true,true),staggerField(false),staggerField(true)]:faderSchemaFields(e.matchName), values=[];
                var complete=true;
                for(k=0;k<names.length;k++){
                    var data=null;
                    try { data=readAnimationControl(e.property(names[k])); } catch (missingParameter) {}
                    if (!data) { complete=false; fields.push("unavailable"); continue; }
                    values[k]=data.value;
                    fields.push(data.value,data.keys,data.expression);
                }
                if (isFaderMatch(e.matchName)) {
                    if (!complete) { faderData="edited"; continue; }
                    if (faderData==="edited") { continue; }
                    var v=isFaderV2
                        ?[values[0]?(values[1]?0:1):(values[1]?2:3),Math.round(values[2]*10),Math.round(values[3]*10),Math.round(values[4]),values[5],values[6]-1,values[7]-1,Math.round(values[8]),Math.round(values[9])].join(",")
                        :[values[0]?(values[1]?0:1):(values[1]?2:3),Math.round(values[2]*10),Math.round(values[3]*10),Math.round(values[4]),values[5],values[6]-1,values[6]-1,Math.round(values[7]),Math.round(values[7])].join(",");
                    faderData=faderData && v!==faderData?"mixed":v;
                }
            }
        }
        if(r.faders.length || r.oldFaders.length || r.oldFields.length || r.drivers.length) {faders++;}
        if(r.reveals.length){reveals++;
            var rv=revealFrames(ctx,r.reveals[0],comp.frameDuration).join(",");
            revealData=revealData && rv!==revealData?"mixed":rv;
        }
        for(j=0;j<r.reveals.length;j++){fields.push(r.reveals[j].i,r.reveals[j].start && r.reveals[j].start.expression);}
        for(j=0;j<ctx.channels.length;j++){fields.push(ctx.channels[j] && ctx.channels[j].expression || "");}
        for(j=1;ctx.marks && j<=ctx.marks.numKeys;j++){
            var mark=ctx.marks.keyValue(j), tags=markerTags(mark);
            fields.push(ctx.marks.keyTime(j),mark.comment,cleanCue(mark),tags.aeToolsReveal,tags.aeToolsMotion,
                tags.aeToolsFader,tags.aeToolsPhase);
        }
        // Include boundaries so names or expressions containing "|" cannot alias adjacent fields.
        var signature = "";
        for (j=0; j<fields.length; j++) {
            var part = String(fields[j]);
            signature += part.length + ":" + part;
        }
        states.push(signature);
    }
    var data=comp.frameDuration+"|"+states.sort().join(";"), hash=5381;
    for(i=0;i<data.length;i++){hash=((hash*33)^data.charCodeAt(i))>>>0;}
    return {count:ls.length,text:texts,textLayers:textLayers,fade:faders,reveal:reveals,values:faderData,revealData:revealData,scope:comp.id+":"+ids.sort().join(",")+":"+hash};
}
function inspectAnimations() {
    var s=animationSnapshot(), text=s.text ? inspectMotion(s).split("|") : ["",0,0,0,"",""];
    return reply(["ok",s.count,s.text,s.fade,s.reveal,s.values,decodeURIComponent(text[2]),decodeURIComponent(text[3]),decodeURIComponent(text[4]),decodeURIComponent(text[5]),s.revealData,s.scope]);
}
catalog.editFader={title:"Edit Layer Motion",params:[[0,511],[0,2],[1,600],[1,600],[0,100],[0,1],[0,3],[0,3],[0,32000],[0,32000]]};
register("editFader",function(args){
    var fd=activeComp().frameDuration, ls=managedLayers(), steps=[], mask=args[0];
    var valsV2=[args[1]!==2?1:0,args[1]!==1?1:0,args[2]/10,args[3]/10,args[4],args[5],args[6]+1,args[7]+1,args[8],args[9]];
    function plan(l){
        var ctx=animationContext(l),r=animationInventory(ctx),i,j;
        if(!r.faders.length && (r.oldFaders.length || r.oldFields.length)){fail("Remove this legacy 1.4 Auto Fader before applying Layer Motion.");}
        if (mask && r.faders.length > 1) { fail("Resolve duplicate Layer Motion effects before editing."); }
        for(i=0;i<r.faders.length;i++){
            var fx=ctx.effects.property(r.faders[i]), isV2=fx.matchName===faderMatchV2, cueNames=[], cueTimes=[];
            var schema=isV2?faderFieldsV2:faderFields;
            var vals=isV2?valsV2:[valsV2[0],valsV2[1],valsV2[2],valsV2[3],valsV2[4],valsV2[5],(mask&(1<<5))?valsV2[6]:valsV2[7],(mask&(1<<7))?valsV2[8]:valsV2[9]];
            var bits=isV2?[0,0,1,2,3,4,5,6,7,8]:[0,0,1,2,3,4,-1,-2];
            var existingCue=[null,null], finalCue=[null,null], mIdx;
            for(mIdx=1;ctx.marks && mIdx<=ctx.marks.numKeys;mIdx++){
                var mc=ctx.marks.keyValue(mIdx).comment;
                if (mc === "In" || mc === "Out") {
                    var phaseIndex = mc === "In" ? 0 : 1;
                    if ((mask & 1) && existingCue[phaseIndex] !== null) {
                        fail("Resolve duplicate " + mc + " markers before changing phases.");
                    }
                    existingCue[phaseIndex] = ctx.marks.keyTime(mIdx);
                }
            }
            finalCue[0]=existingCue[0]; finalCue[1]=existingCue[1];
            for(j=0;j<schema.length;j++){
                var bit=bits[j];
                var active=bit===-1?!!(mask&((1<<5)|(1<<6))):bit===-2?!!(mask&((1<<7)|(1<<8))):!!(mask&(1<<bit));
                if(!active){continue;}
                var p=savedTree.prop(fx, schema[j]), control=readAnimationControl(p);
                if (!control) { fail("The Layer Motion effect is incomplete. Remove its animation before applying a new effect."); }
                if(l.locked || control.keys || control.expression || p.isTimeVarying){fail("This control is locked or animated. Edit it in Effect Controls.");}
                if (j < 2 && vals[j] && !ctx.marks) { fail("The target has no marker channel."); }
                if (j<2 && vals[j] && ctx.marks) {
                    var label=j?"Out":"In";
                    if(existingCue[j]===null){
                        var driver=r.drivers.length?r.drivers[0].expression:"";
                        var base=/var baseIn=([0-9.eE+-]+), baseOut=([0-9.eE+-]+)/.exec(driver);
                        var fallback=readAnimationControl(fx.property(schema[2+j]));
                        var duration=base?Number(base[j+1]):(fallback?fallback.value:vals[2+j]);
                        var minT=Math.min(l.inPoint,l.outPoint), maxT=Math.max(l.inPoint,l.outPoint);
                        var low=minT+fd, high=maxT-fd;
                        if (high<low-0.00001) { fail("This layer is too short to restore its "+label+" marker."); }
                        var boundary=Math.max(low,Math.min(high,j?maxT-duration:minT+duration));
                        cueNames.push(label); cueTimes.push(boundary); finalCue[j]=boundary;
                    }
                }
                if (control.value !== vals[j]) {
                    (function(p,v){steps.push(function(){p.setValue(v);});}(p,vals[j]));
                }
            }
            if ((mask & 1) && vals[0] && vals[1] && finalCue[0]!==null && finalCue[1]!==null && finalCue[0]>=finalCue[1]-0.00001) {
                fail("The restored In and Out markers would overlap on this layer.");
            }
            if (cueNames.length) {
                var added=pendingCues(ctx.marks,cueNames,cueTimes);
                for (var c=0;c<added.length;c++) {
                    (function(marks,name,time){steps.push(function(){
                        var marker=new MarkerValue(name);marker.setParameters({aeToolsFader:"1",aeToolsPhase:name==="Out"?"out":"in"});marks.setValueAtTime(time,marker);
                    });}(ctx.marks,added[c].name,added[c].time));
                }
            }
        }
    }
    for(var i=0;i<ls.length;i++){plan(ls[i]);}
    return steps;
});
function revealFrames(ctx,r,fd) {
    var code=r.start && r.start.expression || "", entry=/introFrames\s*=\s*(\d+)/.exec(code), exit=/exitFrames\s*=\s*(\d+)/.exec(code);
    var a=entry?Number(entry[1]):12,b=exit?Number(exit[1]):12;
    for(var i=1;ctx.marks && i<=ctx.marks.numKeys;i++){
        var name=ctx.marks.keyValue(i).comment, t=ctx.marks.keyTime(i);
        if(name==="In"){a=Math.round((t-ctx.layer.inPoint)/fd);}
        if(name==="Out"){b=Math.round((ctx.layer.outPoint-fd-t)/fd);}
    }
    return [r.entry?Math.max(1,Math.min(600,a)):0,r.exit?Math.max(1,Math.min(600,b)):0];
}
catalog.editReveal={title:"Retime character reveal",params:[[0,2],[1,600],[1,600]]};
register("editReveal",function(args){
    var ls=managedLayers(),steps=[],fd=activeComp().frameDuration;
    function plan(l) {
        var ctx=animationContext(l),r=animationInventory(ctx), marks=ctx.marks;
        if(!r.reveals.length){return;}
        if(l.locked || r.reveals.length!==1){fail("Unlock the layer and select a single character reveal per layer.");}
        if (!marks || l.outPoint <= l.inPoint || l.stretch < 0) { fail("Retime a forward reveal with an available marker channel."); }
        var selector = r.reveals[0].start, markers = {};
        if (!selector || !selector.canSetExpression || selector.numKeys ||
            !/^var introFrames\s*=\s*\d+,\s*withExit\s*=\s*[01],\s*exitFrames\s*=\s*\d+;/.test(selector.expression || "")) {
            fail("This reveal is incomplete or customized. Its selector was preserved.");
        }
        var originalBody = selector.expression.replace(/^[^;]+;\s*/, "").replace(/\r\n?/g, "\n").replace(/\s+$/, "");
        var normalBody = revealExpression.replace(/\r\n?/g, "\n").replace(/\s+$/, "");
        if (originalBody !== normalBody && originalBody !== normalBody.replace(/var entryEnd\s*=[^;]+;/,"var entryEnd = inPoint;")) {
            fail("The reveal expression was customized. Edit its markers directly.");
        }
        for (var mi=1; mi<=marks.numKeys; mi++) {
            var caption = marks.keyValue(mi).comment;
            if (caption !== "In" && caption !== "Out") { continue; }
            if (markers[caption]) { fail("The reveal has duplicate " + caption + " markers."); }
            markers[caption]=true;
        }
        var existing=r.reveals[0],newFrames=revealFrames(ctx,existing,fd), ends=[l.inPoint, l.outPoint-fd],moves=[], moved={}, additions=[], planned=[], j, k;
        for(j=0;j<2;j++){
            if(args[0]!==2 && j!==args[0]){continue;}
            newFrames[j]=args[j+1];
            var t=j?ends[1]-newFrames[j]*fd:ends[0]+newFrames[j]*fd, label=j?"Out":"In", found=0;
            for(k=1;k<=marks.numKeys;k++){
                var m=marks.keyValue(k);
                if(m.comment===label){
                    if(found){fail("The reveal has duplicate "+label+" markers.");} found=k;
                    if(Math.abs(marks.keyTime(k)-t)<0.00001){continue;}
                    var tags=markerTags(m);
                    if(tags.aeToolsReveal!=="1" || !cleanCue(m) || r.faders.length || r.oldFaders.length || (r.move[j] && r.move[j].animIndices.length)){
                        fail("Drag the shared or annotated "+label+" marker on the timeline to retime it.");
                    }
                    moves.push(k);moved[k]=true;additions.push({time:t,mark:m});planned.push(t);
                }
            }
            if(!found){var cue=new MarkerValue(label);cue.setParameters({aeToolsReveal:"1"});additions.push({time:t,mark:cue});planned.push(t);}
        }
        var totalSpan=ends[1]-ends[0], both=newFrames[0]>0 && newFrames[1]>0;
        if((both && (newFrames[0]+newFrames[1])*fd>=totalSpan-0.000001) ||
            (!both && (newFrames[0]+newFrames[1])*fd>totalSpan+0.000001)){
            fail("Choose shorter reveal phases to fit the layer.");
        }
        for(j=0;j<planned.length;j++){
            for(k=1;k<=marks.numKeys;k++){
                if(moved[k]){continue;}
                if(Math.abs(marks.keyTime(k)-planned[j])<0.00001){fail("Another marker occupies the requested reveal boundary.");}
            }
        }
        steps.push(function(){
            var h; moves.sort(function(a,b){return b-a;});
            for(h=0;h<moves.length;h++){marks.removeKey(moves[h]);}
            for(h=0;h<additions.length;h++){marks.setValueAtTime(additions[h].time,additions[h].mark);}
            var body=newFrames[0]?revealExpression:revealExpression.replace(/var entryEnd\s*=[^;]+;/,"var entryEnd = inPoint;");
            setMotionExpression(existing.start,"var introFrames = "+newFrames[0]+", withExit = "+(newFrames[1]?1:0)+", exitFrames = "+newFrames[1]+";\n"+body);
        });
    }
    for(var i=0;i<ls.length;i++){plan(ls[i]);}
    return steps;
});
