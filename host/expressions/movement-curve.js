function bezierCoordinate(t, a, b) {
    var u = 1 - t;
    return 3 * u * t * (u * a + t * b) + t * t * t;
}
// Invert the x component before sampling y. The input is time, not the cubic parameter.
function movementCurve(x) {
    if (x <= 0 || x >= 1) { return x <= 0 ? 0 : 1; }
    var lo = 0, hi = 1, t = x, i, err, slope, candidate;
    for (i = 0; i < 12; i++) {
        err = bezierCoordinate(t, 0.23, 0.16) - x;
        if (Math.abs(err) < 0.000001) { break; }
        if (err < 0) { lo = t; } else { hi = t; }
        slope = 3 * (0.23 * (1-t)*(1-t) - 0.14 * (1-t)*t + 0.84*t*t);
        candidate = t - err / slope;
        t = candidate > lo && candidate < hi ? candidate : (lo + hi) / 2;
    }
    return bezierCoordinate(t, 0.69, 1);
}
