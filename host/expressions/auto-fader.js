// The two duration sliders offset the marker timings in seconds. With the
// original slider value, each marker is the exact boundary of its phase.
var fd = thisComp.frameDuration, last = Math.max(inPoint, outPoint - fd);
var fader = null;
try { fader = thisLayer.effect(typeof effectName === "string" ? effectName : "AE Tools · Auto Fader"); } catch (missingEffect) {}
function control(name, fallback) {
    try { return fader(name).value; } catch (missing) {
        if (!fallback) { return 0; }
        try { return fader(fallback).value; } catch (missingFallback) { return 0; }
    }
}
function boundary(name, fallback) {
    try { return thisLayer.marker.key(name).time; } catch (missing) { return fallback; }
}
function progress(elapsed, duration) {
    if (duration <= 0) { return 1; }
    var x = Math.max(0, Math.min(1, elapsed / duration));
    var ease = Math.max(0, Math.min(1, control("Ease (%)") / 100));
    return x + (movementCurve(x) - x) * ease;
}
function fadedValue() {
if (!fader || !fader.active) { return value; }
var enableIn = control("Enable In"), enableOut = control("Enable Out");
var endIn = boundary("In", inPoint + baseIn) + control("In seconds") - baseIn;
var startOut = boundary("Out", outPoint - baseOut) - control("Out seconds") + baseOut;
var entry = enableIn ? progress(time - inPoint, Math.min(last, endIn) - inPoint) : 1;
var exitVisible = enableOut ? progress(last - time, last - Math.max(inPoint, startOut)) : 1;
if (axis === -2) { return value * entry * exitVisible; }
if (!control("Motion")) { return value; }
var inWeight = enableIn ? 1 - entry : 0;
var outWeight = enableOut ? 1 - exitVisible : 0;
var sIn = Math.round(control("In side", "Side"));
var sOut = Math.round(control("Out side", "Side"));
var dIn = control("In travel (px)", "Travel (px)") * inWeight;
var dOut = control("Out travel (px)", "Travel (px)") * outWeight;
var dx = (sIn === 3 ? -dIn : sIn === 4 ? dIn : 0) + (sOut === 3 ? -dOut : sOut === 4 ? dOut : 0);
var dy = (sIn === 1 ? dIn : sIn === 2 ? -dIn : 0) + (sOut === 1 ? dOut : sOut === 2 ? -dOut : 0);
if (axis === 0 || axis === 1) { return value + (axis === 0 ? dx : dy); }
return value.length === 3 ? [value[0] + dx, value[1] + dy, value[2]] : [value[0] + dx, value[1] + dy];
}
fadedValue();
