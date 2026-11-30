// Native project items keep footage references, editable properties and plug-in data.
var savedPattern = /^AE Tools button v1 (layers|effects) ([0-9]+) ([0-9]+)$/;
function folderChild(parent,name) {
    var i,item,found=null;
    for (i=1;i<=parent.numItems;i++) {
        item=parent.item(i);
        if (item.name===name) {
            if (found || !(item instanceof FolderItem)) { fail("Ambiguous project folder: "+name); }
            found=item;
        }
    }
    return found || parent.items.addFolder(name);
}
function markedComp(item) { return item instanceof CompItem && savedPattern.exec(item.comment || ""); }
var lastViewedComp=null;
function projectFileKey(project) {
    try { return (project && project.file && project.file.fsName) || ""; } catch (unavailable) { return ""; }
}
function compositionFields() {
    var project=app.project, comp=project && project.activeItem, fileKey=projectFileKey(project);
    // A dock click can leave activeItem empty while the same composition viewer remains open.
    var viewer=null,compositionView=false;
    try {
        viewer=app.activeViewer;
        compositionView=viewer && typeof ViewerType!=="undefined" && viewer.type===ViewerType.VIEWER_COMPOSITION;
    } catch (unavailableViewer) {}
    if (comp instanceof CompItem) {
        lastViewedComp=compositionView ? {project:project,file:fileKey,viewer:viewer,id:comp.id} : null;
    } else if (!comp && compositionView && lastViewedComp && lastViewedComp.project===project && lastViewedComp.file===fileKey && lastViewedComp.viewer===viewer) {
        comp=project.itemByID(lastViewedComp.id);
    } else { lastViewedComp=null; }
    if (!(comp instanceof CompItem)) { return ["ok",0,0,0]; }
    return ["ok",comp.width,comp.height,comp.frameDuration>0 ? 1/comp.frameDuration : comp.frameRate];
}
var buttonCache={project:null,file:"",revision:-1,numItems:-1,rows:null};
function savedButtonRows() {
    var project=app.project,i,item,m,rows=[];
    if (!project) { buttonCache.rows=null;return rows; }
    var rev=project.revision, fileKey=projectFileKey(project), count=project.numItems;
    if (buttonCache.rows && typeof rev==="number" && buttonCache.project===project &&
        buttonCache.file===fileKey && buttonCache.revision===rev && buttonCache.numItems===count) { return buttonCache.rows; }
    for (i=1;i<=count;i++) {
        item=project.item(i);m=markedComp(item);
        if (m) { rows.push(item.id,m[1],m[2],m[3],item.name); }
    }
    buttonCache={project:project,file:fileKey,revision:typeof rev==="number"?rev:-1,numItems:count,rows:rows};
    return rows;
}
function deselectLayers(comp) {
    var selected=comp.selectedLayers,i;
    for (i=0;i<selected.length;i++) { selected[i].selected=false; }
}
function layerGraph(layers) {
    var byId={},i,l,relations=[];
    layers.sort(function(a,b){return a.index-b.index;});
    for (i=0;i<layers.length;i++) { byId[layers[i].id]=i+1; }
    for (i=0;i<layers.length;i++) {
        l=layers[i];
        var parent=l.parent, matte=l.trackMatteLayer;
        if ((parent && !byId[parent.id]) || (matte && !byId[matte.id])) {
            fail("Also select the parent and track matte used by "+l.name+".");
        }
        relations.push({parent:parent?byId[parent.id]:0,matte:matte?byId[matte.id]:0,type:matte?l.trackMatteType:0});
    }
    return relations;
}
function copyGroup(layers,dest,offset,relations) {
    var copies=[],i,c,r;
    try {
        for (i=layers.length-1;i>=0;i--) {
            layers[i].copyToComp(dest);c=dest.layer(1);copies.unshift(c);
            c.locked=false;
            if (offset) { c.startTime=layers[i].startTime+offset; }
        }
        for (i=0;i<copies.length;i++) {
            c=copies[i];r=relations[i];
            if (r.parent) { c.setParentWithJump(copies[r.parent-1]); }
            if (r.matte) { c.setTrackMatte(copies[r.matte-1],r.type); }
        }
        for (i=0;i<copies.length;i++) { copies[i].locked=layers[i].locked; }
        return copies;
    } catch(err) {
        for (i=copies.length-1;i>=0;i--) { copies[i].locked=false;copies[i].remove(); }
        throw err;
    }
}
function selectedEffects(layer) {
    var fx=layer.property("ADBE Effect Parade"), props=layer.selectedProperties, indices={},names=[],i,p;
    if (!fx) { return null; }
    for (i=0;i<props.length;i++) {
        p=props[i];
        while (p && p.parentProperty) {
            if (p.parentProperty.matchName==="ADBE Effect Parade") { indices[p.propertyIndex]=true;break; }
            p=p.parentProperty;
        }
    }
    for (i=1;i<=fx.numProperties;i++) { if (indices[i]) { names.push(fx.property(i).name); } }
    return names.length ? {indices:indices,names:names} : null;
}
function saveButton(kind) {
    var comp=activeComp(),layers=comp.selectedLayers,fxSpec,graph,title,i;
    if (!layers.length) { fail("Select layers in the active composition."); }
    if (kind==="effects") {
        if (layers.length!==1 || !(fxSpec=selectedEffects(layers[0]))) { fail("Select one or more effects on a single source layer."); }
        title=fxSpec.names.join(" + ");
    } else { graph=layerGraph(layers);title=layers[0].name+(layers.length>1?" + "+(layers.length-1):""); }
    return [function () {
        var bin=folderChild(app.project.rootFolder,"07 BIN"),folder=folderChild(bin,"AE Tools Buttons");
        var rate=comp.frameDuration>0 ? 1/comp.frameDuration : comp.frameRate;
        var preset=folder.items.addComp(title,comp.width,comp.height,comp.pixelAspect,comp.duration,rate);
        try {
            if (fxSpec) {
                layers[0].copyToComp(preset);
                var donor=preset.layer(1);donor.locked=false;
                var effects=donor.property("ADBE Effect Parade");
                for (i=effects.numProperties;i>=1;i--) { if (!fxSpec.indices[i]) { effects.property(i).remove(); } }
            } else { copyGroup(layers,preset,0,graph); }
            preset.comment="AE Tools button v1 "+kind+" "+new Date().getTime()+" "+Math.floor(Math.random()*1000000000);
            buttonCache.rows=null;
        } catch(err) { preset.remove();throw err; }
    }];
}
register("saveLayers",function(){return saveButton("layers");});
register("saveEffects",function(){return saveButton("effects");});

function applySavedEffects(preset,comp,targets) {
    var source=preset.layer(1),fx=source.property("ADBE Effect Parade"),names=[],starts=[],i,j;
    if (!fx || !fx.numProperties) { fail("The saved button has no effects."); }
    if (!targets.length) { fail("Select destination layers for the saved effects."); }
    for (j=1;j<=fx.numProperties;j++) { names.push(fx.property(j).matchName); }
    for (i=0;i<targets.length;i++) {
        var group=targets[i].property("ADBE Effect Parade");
        if (!group || targets[i].locked) { fail("Layer "+targets[i].index+" cannot receive effects."); }
        for (j=0;j<names.length;j++) { if (!group.canAddProperty(names[j])) { fail("Effect unavailable on layer "+targets[i].index+": "+names[j]); } }
        starts.push(group.numProperties);
    }
    return [function () {
        var donor,original={},applied=-1,idx,extra,layer;
        for (idx=1;idx<=comp.numLayers;idx++) { original[comp.layer(idx).id]=true; }
        try {
            var viewer=comp.openInViewer();if (!viewer || !viewer.setActive()) { fail("Activate the destination composition."); }
            source.copyToComp(comp);donor=comp.layer(1);donor.locked=false;
            deselectLayers(comp);donor.selected=true;
            // Effects are pasted using AE's native effect clipboard, including custom plug-in properties.
            var selected=donor.selectedProperties;
            for (j=selected.length-1;j>=0;j--) { selected[j].selected=false; }
            group=donor.property("ADBE Effect Parade");
            for (j=1;j<=group.numProperties;j++) { group.property(j).selected=true; }
            app.executeCommand(19);
            for (i=0;i<targets.length;i++) {
                deselectLayers(comp);targets[i].selected=true;
                selected=targets[i].selectedProperties;
                for (j=selected.length-1;j>=0;j--) { selected[j].selected=false; }
                applied=i;app.executeCommand(20);
                group=targets[i].property("ADBE Effect Parade");
                if (group.numProperties!==starts[i]+names.length) { fail("AE did not paste the saved effects onto layer "+targets[i].index+"."); }
                for (j=0;j<names.length;j++) {
                    if (group.property(starts[i]+j+1).matchName!==names[j]) { fail("AE returned a different effect order."); }
                }
            }
        } catch(err) {
            for (i=0;i<=applied;i++) {
                group=targets[i].property("ADBE Effect Parade");
                for (j=group.numProperties;j>starts[i];j--) { group.property(j).remove(); }
            }
            throw err;
        } finally {
            for (idx=comp.numLayers;idx>=1;idx--) {
                layer=comp.layer(idx);if (!original[layer.id]) { layer.locked=false;layer.remove(); }
            }
            deselectLayers(comp);for (i=0;i<targets.length;i++) { targets[i].selected=true; }
        }
    }];
}
// Change only copies. Keeping the origin at [0,0] maps both visible frame edges.
function fitSavedLayers(preset,dest,layers,copies,offset) {
    var sx=dest.width/preset.width,sy=dest.height/preset.height;
    if (sx===1 && sy===1) { return; }
    var helper=null,i;
    try {
        for (i=0;i<copies.length;i++) {
            var original=layers[i],copy=copies[i];
            if (original.parent) { continue; }
            var tr=copy.property("ADBE Transform Group");
            var pos=tr && tr.property("ADBE Position"),scale=tr && tr.property("ADBE Scale"),rotation=tr && tr.property("ADBE Rotate Z");
            if (!pos || !scale || !rotation) { continue; }
            var wasLocked=copy.locked;
            copy.locked=false;
            var staticPos=!pos.dimensionsSeparated && !pos.isTimeVarying && !pos.numKeys;
            var staticScale=!scale.isTimeVarying && !scale.numKeys && !scale.expressionEnabled;
            var staticRot=!rotation.isTimeVarying && !rotation.numKeys && !rotation.expressionEnabled;
            var direct=staticPos && staticScale && (sx===sy || (staticRot && rotation.value%180===0));
            var responsive=copy.adjustmentLayer && copy.matchName==="ADBE Vector Layer" &&
                !pos.dimensionsSeparated && !pos.numKeys && staticScale && staticRot && rotation.value===0;
            if (direct || responsive) {
                var xy=pos.value, sc=scale.value, nx=xy[0]*sx,ny=xy[1]*sy,fx=sx,fy=sy;
                // A shape expression can already resize the path or center the layer in the new comp.
                // Compare actual bounds before changing the copied transform, preserving responsive expressions.
                if (responsive) {
                    var sample=Math.max(timelineEdges(original).lo,Math.min(timelineEdges(original).hi-preset.frameDuration,dest.time-offset));
                    var before=original.sourceRectAtTime(sample,true), after=copy.sourceRectAtTime(sample+offset,true);
                    if (before.width>0 && before.height>0 && after.width>0 && after.height>0) {
                        var sourceTr=original.property("ADBE Transform Group");
                        var sourceXY=sourceTr.property("ADBE Position").valueAtTime(sample,false);
                        var sourceAnchor=sourceTr.property("ADBE Anchor Point").valueAtTime(sample,false);
                        var ap=tr.property("ADBE Anchor Point").valueAtTime(sample+offset,false);
                        fx*=before.width/after.width;fy*=before.height/after.height;
                        nx=sx*sourceXY[0]+sc[0]/100*(sx*(before.left-sourceAnchor[0])-fx*(after.left-ap[0]));
                        ny=sy*sourceXY[1]+sc[1]/100*(sy*(before.top-sourceAnchor[1])-fy*(after.top-ap[1]));
                        if (pos.expressionEnabled) {
                            var evaluated=pos.valueAtTime(sample+offset,false);
                            if (Math.abs(nx-evaluated[0])<0.0001 && Math.abs(ny-evaluated[1])<0.0001) { direct=true; }
                        }
                    }
                }
            }
            if (direct) {
                var newPos=[nx,ny],newScale=[sc[0]*fx,sc[1]*fy];
                if (xy.length>2) { newPos.push(xy[2]); }
                if (sc.length>2) { newScale.push(sc[2]); }
                if (!pos.expressionEnabled) { pos.setValue(newPos); }
                scale.setValue(newScale);
            } else {
                if (!helper) {
                    helper=dest.layers.addNull();helper.name="AE Tools · Frame fit";
                    var ht=helper.property("ADBE Transform Group");
                    ht.property("ADBE Position").setValue([0,0]);
                    ht.property("ADBE Anchor Point").setValue([0,0]);
                    ht.property("ADBE Scale").setValue([100*sx,100*sy]);
                    helper.moveAfter(copies[copies.length-1]);helper.shy=true;
                }
                copy.setParentWithJump(helper);
            }
            copy.locked=wasLocked;
        }
    } catch(err) {
        if (helper) { helper.remove(); }
        throw err;
    }
}
function recallButton(args) {
    var comp=activeComp(),preset=app.project.itemByID(args[0]),m=markedComp(preset),layers=[],i,first=Infinity;
    if (!m || Number(m[2])!==args[1] || Number(m[3])!==args[2]) { fail("This button belongs to a different or closed project."); }
    if (markedComp(comp)) { fail("Choose a destination composition outside the button library."); }
    if (!preset.numLayers) { fail("The saved button is empty."); }
    if (m[1]==="effects") { return applySavedEffects(preset,comp,comp.selectedLayers); }
    for (i=1;i<=preset.numLayers;i++) {
        var l=preset.layer(i);layers.push(l);first=Math.min(first,timelineEdges(l).lo);
    }
    if (args[3] && (comp.width!==preset.width || comp.height!==preset.height)) {
        for (i=0;i<layers.length;i++) {
            if (layers[i].threeDLayer || layers[i].matchName==="ADBE Camera Layer" || layers[i].matchName==="ADBE Light Layer") {
                fail("Frame adaptation supports 2D layers. Choose Keep original size to insert this 3D scene.");
            }
        }
    }
    var graph=layerGraph(layers),offset=comp.time-first;
    return [function () {
        var selectedBefore=comp.selectedLayers,copies=copyGroup(layers,comp,offset,graph);
        try {
            if (args[3]) { fitSavedLayers(preset,comp,layers,copies,offset); }
        } catch(err) {
            for (i=copies.length-1;i>=0;i--) { copies[i].locked=false;copies[i].remove(); }
            deselectLayers(comp);
            for (i=0;i<selectedBefore.length;i++) { selectedBefore[i].selected=true; }
            throw err;
        }
        deselectLayers(comp);
        for (i=0;i<copies.length;i++) { if (!copies[i].locked) { copies[i].selected=true; } }
    }];
}

register("recallSaved",recallButton);
