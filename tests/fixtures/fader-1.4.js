// The two duration sliders offset the marker timings in seconds. With the
// original slider value, each marker is the exact boundary of its phase.
var fd = thisComp.frameDuration, last = Math.max(inPoint,outPoint-fd);
function control(name) { return thisLayer.effect("AF · " + name)(1).value; }
function boundary(name, fallback) {
    try { return thisLayer.marker.key(name).time; } catch (missing) { return fallback; }
}
function progress(elapsed, duration) {
    if (duration <= 0) { return 1; }
    var x = Math.max(0,Math.min(1,elapsed/duration));
    var ease = Math.max(0,Math.min(1,control("Ease (%)")/100));
    return x + (movementCurve(x)-x)*ease;
}
var endIn = boundary("In",inPoint+baseIn) + control("In seconds")-baseIn;
var startOut = boundary("Out",outPoint-baseOut) - control("Out seconds")+baseOut;
var entry = control("Enable In") ? progress(time-inPoint, Math.min(last,endIn)-inPoint) : 1;
var exitVisible = control("Enable Out") ? progress(last-time, last-Math.max(inPoint,startOut)) : 1;
function moved() {
    if (!control("Motion")) { return value; }
    var d = control("Travel (px)")*(2-entry-exitVisible);
    var side = Math.round(control("Side"));
    return [value[0]+(side===3?-d:side===4?d:0), value[1]+(side===1?d:side===2?-d:0)];
}
isPosition ? moved() : value*entry*exitVisible;
