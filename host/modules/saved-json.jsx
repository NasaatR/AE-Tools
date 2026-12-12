// ExtendScript does not guarantee a JSON global. Parse data without executing it.
var savedJSON = (function () {
    function array(v) {
        return Object.prototype.toString.call(v) === "[object Array]";
    }
    function quote(s) {
        return (
            '"' +
            s.replace(/["\\\x00-\x1f\u2028\u2029\ud800-\udfff]/g, function (c) {
                return "\\u" + ("0000" + c.charCodeAt(0).toString(16)).slice(-4);
            }) +
            '"'
        );
    }
    function encode(v, depth) {
        var i,
            out = [],
            t = typeof v;
        if (depth > 160) {
            fail("Saved property tree too deep.");
        }
        if (v === null) {
            return "null";
        }
        if (t === "string") {
            return quote(v);
        }
        if (t === "boolean" || (t === "number" && isFinite(v))) {
            return String(v);
        }
        if (array(v)) {
            for (i = 0; i < v.length; i++) {
                out.push(encode(v[i], depth + 1));
            }
            return "[" + out.join(",") + "]";
        }
        if (t !== "object") {
            fail("Unsupported value in saved button.");
        }
        for (i in v) {
            if (Object.prototype.hasOwnProperty.call(v, i) && typeof v[i] !== "undefined") {
                out.push(quote(i) + ":" + encode(v[i], depth + 1));
            }
        }
        return "{" + out.join(",") + "}";
    }
    function parse(s) {
        s = String(s).replace(/^\uFEFF/, "");
        var at = 0,
            escapes = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
        function bad() {
            fail("Invalid saved button JSON at character " + at + ".");
        }
        function space() {
            while (/[ \n\t\r]/.test(s.charAt(at))) {
                at++;
            }
        }
        function str() {
            if (s.charAt(at++) !== '"') {
                bad();
            }
            var part = at,
                out = "",
                c,
                h;
            while (at < s.length) {
                c = s.charAt(at++);
                if (c === '"') {
                    return out + s.substring(part, at - 1);
                }
                if (c === "\\") {
                    out += s.substring(part, at - 1);
                    c = s.charAt(at++);
                    if (c === "u") {
                        h = s.substr(at, 4);
                        if (!/^[\da-fA-F]{4}$/.test(h)) {
                            bad();
                        }
                        out += String.fromCharCode(parseInt(h, 16));
                        at += 4;
                    } else if (escapes[c] !== undefined) {
                        out += escapes[c];
                    } else {
                        bad();
                    }
                    part = at;
                } else if (c < " ") {
                    bad();
                }
            }
            bad();
        }
        function value(depth) {
            if (depth > 160) {
                bad();
            }
            space();
            var c = s.charAt(at),
                k,
                out,
                end,
                token,
                start;
            if (c === '"') {
                return str();
            }
            if (c === "[" || c === "{") {
                at++;
                out = c === "[" ? [] : {};
                end = c === "[" ? "]" : "}";
                space();
                if (s.charAt(at) === end) {
                    at++;
                    return out;
                }
                while (at < s.length) {
                    if (c === "{") {
                        space();
                        k = str();
                        space();
                        if (
                            /^(__proto__|constructor|prototype)$/.test(k) ||
                            Object.prototype.hasOwnProperty.call(out, k) ||
                            s.charAt(at++) !== ":"
                        ) {
                            bad();
                        }
                        out[k] = value(depth + 1);
                    } else {
                        out.push(value(depth + 1));
                    }
                    space();
                    if (s.charAt(at) === end) {
                        at++;
                        return out;
                    }
                    if (s.charAt(at++) !== ",") {
                        bad();
                    }
                }
                bad();
            }
            start = at;
            while (/[a-z0-9+.\-E]/.test(s.charAt(at))) {
                at++;
            }
            token = s.substring(start, at);
            if (token === "null") {
                return null;
            }
            if (token === "true" || token === "false") {
                return token === "true";
            }
            if (!/^-?(0|[1-9]\d*)(\.\d+)?([Ee][+\-]?\d+)?$/.test(token) || !isFinite(Number(token))) {
                bad();
            }
            return Number(token);
        }
        var result = value(0);
        space();
        if (at !== s.length) {
            bad();
        }
        return result;
    }
    return {
        parse: parse,
        stringify: function (v) {
            return encode(v, 0);
        },
        array: array
    };
})();
