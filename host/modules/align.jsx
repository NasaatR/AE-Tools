// Measure and translate 2D layer bounds at the playhead. An offset is applied to
// every Position key so that existing animation and key interpolation survive.
register("align", function (args) {
    var comp = activeComp(), layers = selection(comp,true,true), target = args[0], operation = args[1], records = [], steps = [];
    var union = [Infinity,Infinity,-Infinity,-Infinity], i, j, time = comp.time;
    var matrices={},selectedRecords={};
    function identity() { return [1,0,0,1,0,0]; }
    function point(m,x,y) { return [m[0]*x + m[2]*y + m[4],m[1]*x + m[3]*y + m[5]]; }
    function basis(layer) {
        if (!layer) { return identity(); }
        var index=layer.index;
        if (matrices[index]) { return matrices[index]; }
        var orient=layer.autoOrient;
        if (layer.threeDLayer || (orient != null && (orient == AutoOrientType.ALONG_PATH || orient == AutoOrientType.CAMERA_OR_POINT_OF_INTEREST || orient == AutoOrientType.CHARACTERS_TOWARD_CAMERA))) {
            fail("Center layers supports 2D layers and parents with auto-orient off.");
        }
        var tr = layer.property("ADBE Transform Group"), pos = tr && tr.property("ADBE Position");
        var apProp = tr && tr.property("ADBE Anchor Point"), scProp = tr && tr.property("ADBE Scale"), rotProp = tr && tr.property("ADBE Rotate Z");
        if (!pos || !apProp || !scProp || !rotProp) { fail("Select visual layers with Position."); }
        var parent = basis(layer.parent), a = apProp.valueAtTime(time,false);
        var s = scProp.valueAtTime(time,false), p = pos.valueAtTime(time,false);
        var r = rotProp.valueAtTime(time,false)*Math.PI/180;
        var sourceAspect = (layer.source && layer.source.pixelAspect) || comp.pixelAspect || 1;
        var parentAspect = (layer.parent && layer.parent.source && layer.parent.source.pixelAspect) || comp.pixelAspect || 1;
        var sx = s[0]/100, sy = s[1]/100, cos = Math.cos(r), sin = Math.sin(r);
        var ax = sx*cos*sourceAspect/parentAspect, ay = sx*sin*sourceAspect;
        var bx = -sy*sin/parentAspect, by = sy*cos;
        var origin = point(parent,p[0]-a[0]*ax-a[1]*bx,p[1]-a[0]*ay-a[1]*by);
        matrices[index]=[parent[0]*ax+parent[2]*ay,parent[1]*ax+parent[3]*ay,
            parent[0]*bx+parent[2]*by,parent[1]*bx+parent[3]*by,origin[0],origin[1]];
        return matrices[index];
    }
    function extend(box,p) {
        box[0]=Math.min(box[0],p[0]); box[1]=Math.min(box[1],p[1]);
        box[2]=Math.max(box[2],p[0]); box[3]=Math.max(box[3],p[1]);
    }
    for (i=0; i<layers.length; i++) {
        var layer = layers[i], m = basis(layer), parent = basis(layer.parent);
        if (!layer.hasVideo || layer.threeDPerChar) { fail("Select visual 2D layers."); }
        var rect = layer.sourceRectAtTime(time,layer.matchName === "ADBE Vector Layer");
        var box = [Infinity,Infinity,-Infinity,-Infinity], corners = [[0,0],[1,0],[1,1],[0,1]];
        for (j=0; j<4; j++) {
            var corner = point(m,rect.left+corners[j][0]*rect.width,rect.top+corners[j][1]*rect.height);
            extend(box,corner); extend(union,corner);
        }
        var pos = layer.property("ADBE Transform Group").property("ADBE Position");
        var channels = pos.dimensionsSeparated ? [pos.getSeparationFollower(0),pos.getSeparationFollower(1)] : [pos];
        for (j=0; j<channels.length; j++) { if (!channels[j] || (channels[j].expressionEnabled && !ownedFaderChannel(channels[j]))) { fail("Position is driven by an expression."); } }
        var det = parent[0]*parent[3]-parent[1]*parent[2];
        if (!isFinite(box[0]+box[1]+box[2]+box[3]+det) || Math.abs(det)<0.0000001) { fail("The layer bounds or parent scale cannot be resolved."); }
        var record={layer:layer, channels:channels, parent:parent, det:det, box:box};
        records.push(record);selectedRecords[layer.index]=record;
    }
    var reference = target === 1 ? union : [0,0,comp.width,comp.height];
    function offsetFor(box) {
        var dx = (reference[0]+reference[2]-box[0]-box[2])/2;
        var dy = (reference[1]+reference[3]-box[1]-box[3])/2;
        if (operation >= 1 && operation <= 3) {
            dy = 0;
            if (operation !== 2) { var edgeX = operation === 1 ? 0 : 2; dx = reference[edgeX]-box[edgeX]; }
        } else if (operation >= 4) {
            dx = 0;
            if (operation !== 5) { var edgeY = operation === 4 ? 1 : 3; dy = reference[edgeY]-box[edgeY]; }
        }
        return [dx,dy];
    }
    function plan(record) {
        var shift=offsetFor(record.box), dx=shift[0], dy=shift[1], ancestor=record.layer.parent;
        while (ancestor) {
            var selected=selectedRecords[ancestor.index];
            if (selected) {
                var inherited=offsetFor(selected.box);
                dx-=inherited[0];dy-=inherited[1];break;
            }
            ancestor=ancestor.parent;
        }
        if (Math.abs(dx)+Math.abs(dy)<0.000001) { return; }
        var m=record.parent, offset=[(m[3]*dx-m[2]*dy)/record.det,(m[0]*dy-m[1]*dx)/record.det];
        planPositionEdits(steps,record.channels,offset,time);
    }
    for (i=0; i<records.length; i++) { plan(records[i]); }
    return commitEdits(steps);
});
