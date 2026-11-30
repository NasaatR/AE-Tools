// Coordinates are composition seconds. A layer's outPoint is exclusive.
function shifterCues(layer) {
    var marks=layer.property("ADBE Marker"), cues={}, i, value, role, name;
    for (i=1;marks && i<=marks.numKeys;i++) {
        value=marks.keyValue(i); name=value.comment; role="";
        if (/^(In|TR In|AE Tools · Move IN END)$/i.test(name)) { role="entry"; }
        else if (/^(Out|TR Out|AE Tools · Move OUT START)$/i.test(name)) { role="exit"; }
        else if (name==="AE Tools · Move OUT END") { role="tail"; }
        if (!role) { continue; }
        if (cues[role]) { fail("Layer "+layer.index+" has multiple "+role+" markers."); }
        var label=0;
        try { if (marks.keyLabel) { label=marks.keyLabel(i); } } catch (unsupportedLabel) {}
        cues[role]={index:i,time:marks.keyTime(i),value:value,label:label};
    }
    return {marks:marks,cues:cues};
}
// For a grouped Auto Fader the seconds controls offset its marker boundary.
function shifterBoundary(layer,cue,exit,fd) {
    var fx=layer.property("ADBE Effect Parade"), fader=fx && groupedFader(fx);
    if (!fader || fader.enabled===false) { return cue.time; }
    var tr=layer.property("ADBE Transform Group"), opacity=tr && tr.property("ADBE Opacity");
    var flag=readAnimationControl(fader.property(exit?"Enable Out":"Enable In"));
    var secondsProp=fader.property(exit?"Out seconds":"In seconds"), seconds=readAnimationControl(secondsProp);
    if (!ownedFaderChannel(opacity) || opacity.expressionEnabled===false || !flag || !flag.value || !seconds) { return cue.time; }
    var base=/var baseIn=([0-9.eE+-]+), baseOut=([0-9.eE+-]+)/.exec(opacity.expression);
    if (!base || seconds.keys || (secondsProp.expressionEnabled && seconds.expression)) {
        fail("Layer "+layer.index+" has custom fader timing. Choose the marker target.");
    }
    var offset=(seconds.value-Number(base[exit?2:1]))*(exit?-1:1);
    if (Math.abs(offset)<fd*0.0001) { return cue.time; }
    var ctx=animationContext(layer);
    if (ctx.anims && ctx.anims.numProperties) {
        var inventory=animationInventory(ctx,true);
        if (inventory.move[exit?1:0] && inventory.move[exit?1:0].animIndices.length || inventory.reveals.length) {
            fail("Layer "+layer.index+" has different text and fader boundaries. Choose the marker target.");
        }
    }
    var end=cue.time+offset;
    if (end<layer.inPoint || end>layer.outPoint-fd) { fail("The fader duration is clipped by the layer. Choose the marker target."); }
    return end;
}
register("transitionShifter",function(args) {
    var comp=activeComp(), fd=comp.frameDuration;
    var mode=args[0], target=args[mode+1], order=args[4], step=args[5]*fd*(args[6]?1:-1);
    var stagger=mode===1, align=mode===2, wholeLayer=stagger && target===0;
    var layers=wholeLayer ? managedLayers() : selection(comp,true);
    var exit=mode===0 ? target%2===1 : stagger ? target===2 : target>=3;
    var markerOnly=mode===0 ? target>=2 : align && target%3===2;
    var first, steps=[], eps=fd*0.0001, i;
    if (stagger && layers.length<2) { fail("Select at least two layers to stagger."); }
    if (stagger && order!==3) {
        layers.sort(function(a,b){return order===1?b.index-a.index:a.index-b.index;});
        if (order===2) {
            for (i=layers.length-1;i>0;i--) {
                var k=Math.floor(Math.random()*(i+1)), swap=layers[k];layers[k]=layers[i];layers[i]=swap;
            }
        }
    }
    function delta(anchor,rank) {
        if (!stagger) { return align ? comp.time-anchor : step; }
        if (rank===0) { first=anchor; }
        return first+rank*step-anchor;
    }
    function plan(layer,rank) {
        if (wholeLayer) {
            if (layer.locked) { fail("Unlock layer "+layer.index+" before staggering."); }
            var shift=delta(timelineEdges(layer).lo,rank), oldStart=layer.startTime, start=oldStart+shift;
            if (Math.abs(start)>10800 || Math.abs(layer.inPoint+shift)>10800 || Math.abs(layer.outPoint+shift)>10800) { fail("Layer stagger exceeds the timeline range."); }
            if (Math.abs(shift)>eps) { steps.push({apply:function(){
                layer.startTime=start;
                if (!nearTime(layer.startTime,start,fd)) { fail("After Effects could not stagger layer "+layer.index+" to the target time."); }
            },restore:function(){layer.startTime=oldStart;}}); }
            return;
        }
        var scan=shifterCues(layer), marks=scan.marks, cues=scan.cues;
        var cue=exit ? cues.exit : cues.entry, tail=exit && cues.tail;
        if (!cue) { fail("Layer "+layer.index+" needs a unique "+(exit?"Out":"In")+" transition marker."); }
        var a=layer.inPoint, b=layer.outPoint, last=tail ? tail.time : b-fd;
        var anchor=exit ? cue.time : a;
        if (align) {
            if (markerOnly) { anchor=cue.time; }
            else if (target%3===1) { anchor=exit?last:cue.time; }
        }
        var effective=(align && (target===1 || target===3)) || stagger && exit;
        if (effective) {
            anchor=shifterBoundary(layer,cue,exit,fd);
        }
        var d=delta(anchor,rank);
        if (Math.abs(d)<=eps) { return; }
        var newA=!exit && !markerOnly?a+d:a, newB=exit && !markerOnly?b+d:b;
        var dest=cue.time+d, finalTail=tail ? tail.time+(markerOnly?0:d) : newB-fd;
        if (Math.abs(newA)>10800 || Math.abs(newB)>10800 || newB-newA<fd-eps ||
            dest<newA-eps || dest>newB-fd+eps || exit && dest>finalTail+eps ||
            effective && (anchor+d<newA-eps || anchor+d>newB-fd+eps) ||
            exit && cues.entry && dest<cues.entry.time-eps || !exit && cues.exit && dest>cues.exit.time+eps) {
            fail("Layer "+layer.index+": the transition would cross a layer edge or the opposite transition.");
        }
        var moves=[cue], j, n;
        if (tail && !markerOnly) { moves.push(tail); }
        for (j=1;j<=marks.numKeys;j++) {
            if (j===cue.index || moves.length===2 && j===tail.index) { continue; }
            for (n=0;n<moves.length;n++) {
                if (Math.abs(marks.keyTime(j)-moves[n].time-d)<eps) { fail("Layer "+layer.index+": a marker already occupies the target frame."); }
            }
        }
        moves.sort(function(x,y){return y.index-x.index;});
        var removed=[], inserted=[];
        function write(item,time) {
            marks.setValueAtTime(time,item.value);
            if (item.label && marks.setLabelAtKey) {
                var mk=findKeyAtTime(marks,time,eps);
                if (mk) { marks.setLabelAtKey(mk,item.label); }
            }
        }
        steps.push({apply:function(){
            if (newA!==a) { layer.inPoint=newA; }
            if (newB!==b) { layer.outPoint=newB; }
            if (Math.abs(layer.inPoint-newA)>eps || Math.abs(layer.outPoint-newB)>eps) { fail("After Effects could not extend layer "+layer.index+" to the target."); }
            var m,t;
            for (m=0;m<moves.length;m++) { marks.removeKey(moves[m].index); removed.push(moves[m]); }
            for (m=0;m<moves.length;m++) {
                t=moves[m].time+d; inserted.push(t); write(moves[m],t);
            }
        },restore:function(){
            var m,h;
            for (m=0;m<inserted.length;m++) {
                for (h=marks.numKeys;h>0;h--) {
                    if (Math.abs(marks.keyTime(h)-inserted[m])<eps) { marks.removeKey(h); break; }
                }
            }
            if (layer.inPoint!==a) { layer.inPoint=a; }
            if (layer.outPoint!==b) { layer.outPoint=b; }
            for (m=0;m<removed.length;m++) { write(removed[m],removed[m].time); }
        }});
    }
    for (i=0;i<layers.length;i++) { plan(layers[i],i); }
    if (!steps.length) { return []; }
    return [function(){
        var n, recovery="";
        try { for (n=0;n<steps.length;n++) { steps[n].apply(); } }
        catch (err) {
            for (;n>=0;n--) {
                try { steps[n].restore(); } catch (restoreError) { recovery=" Recovery was incomplete. Inspect the selection before retrying."; }
            }
            fail(String(err)+recovery);
        }
    }];
});
