// The two duration sliders offset the marker timings in seconds. With the
// original slider value, each marker is the exact boundary of its phase.
var fd = thisComp.frameDuration, last = Math.max(inPoint,outPoint-fd);
var fader=null;
try { fader=thisLayer.effect("AE Tools · Auto Fader"); } catch (missingEffect) {}
function control(name) { return fader(name).value; }
function boundary(name, fallback) {
    try { return thisLayer.marker.key(name).time; } catch (missing) { return fallback; }
}
function progress(elapsed, duration) {
    if (duration <= 0) { return 1; }
    var x = Math.max(0,Math.min(1,elapsed/duration));
    var ease = Math.max(0,Math.min(1,control("Ease (%)")/100));
    return x + (movementCurve(x)-x)*ease;
}
function fadedValue() {
if (!fader || !fader.active) { return value; }
var endIn = boundary("In",inPoint+baseIn) + control("In seconds")-baseIn;
var startOut = boundary("Out",outPoint-baseOut) - control("Out seconds")+baseOut;
var entry = control("Enable In") ? progress(time-inPoint, Math.min(last,endIn)-inPoint) : 1;
var exitVisible = control("Enable Out") ? progress(last-time, last-Math.max(inPoint,startOut)) : 1;
if (axis===-2) { return value*entry*exitVisible; }
if (!control("Motion")) { return value; }
var d=control("Travel (px)")*(2-entry-exitVisible);
var side=Math.round(control("Side"));
var dx=side===3?-d:side===4?d:0, dy=side===1?d:side===2?-d:0;
if (axis===0 || axis===1) { return value+(axis===0?dx:dy); }
return value.length===3 ? [value[0]+dx,value[1]+dy,value[2]] : [value[0]+dx,value[1]+dy];
}
fadedValue();
