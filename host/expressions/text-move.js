// Per-unit selector amount. The host provides the phase, variant, duration and delay.
function markerTime(label, fallback) {
    try { return thisLayer.marker.key(label).time; } catch (missing) { return fallback; }
}
var fd = thisComp.frameDuration, last = Math.max(inPoint, outPoint - fd);
var end = isExit ? last :
    markerTime("In", inPoint + frames * fd);
end = Math.max(inPoint, Math.min(last, end));
var begin = isExit ? Math.max(inPoint, Math.min(end,
    markerTime("Out", outPoint - Math.max(2, frames) * fd))) : inPoint;
var count = Math.max(1, textTotal);
var rank = reverseOrder ? count - textIndex : textIndex - 1;
var phase = end > begin ? (time - begin) / (end - begin) : (time >= end ? 1 : 0);
var local = Math.max(0, Math.min(1, phase * (1 + (count - 1) * stagger) - rank * stagger));
var weight = 100 * (1 - movementCurve(isExit ? 1 - local : local));
[weight, weight, weight];
