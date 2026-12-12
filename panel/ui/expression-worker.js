/* Runs only in a dedicated CEP browser worker. The UI can terminate a pathological regex.
   The AE host never compiles a search pattern or evaluates a search/replacement as script. */
"use strict";
function expressionDiff(rows, query) {
  const { find, replacement, regex, sensitive } = query;
  if (!find || find.length > 1024 || replacement.length > 8192) throw Error("Invalid search or replacement length.");
  const source = regex ? find : find.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(source, sensitive ? "g" : "gi");
  const changes = [];
  let total = 0, bytes = 0;
  for (let i = 0; i < rows.length; i++) {
    const before = rows[i].before;
    let count = 0;
    pattern.lastIndex = 0;
    // Bound the expanded string before replace() can allocate it, including prefix/suffix substitutions.
    const multiplier = regex ? (replacement.match(/\$(?:[1-9&'\x60]|<)/g) || []).length : 0;
    for (const match of before.matchAll(pattern)) {
      count++;
      if (++total > 100000 || count * (replacement.length + before.length * multiplier) > 4000000)
        throw Error("Too many matches. Narrow your search.");
    }
    if (!count) continue;
    const after = before.replace(pattern, regex ? replacement : () => replacement);
    if (after.length > 32768 || (bytes += after.length) > 4000000)
      throw Error("Replacement too large. Narrow your search.");
    changes.push({ i, count, after });
  }
  return { changes, total };
}
if (typeof module !== "undefined" && module.exports) module.exports = { expressionDiff };
function expressionJob({data}) {
  try { self.postMessage(expressionDiff(data.rows, data.query)); }
  catch (e) { self.postMessage({ error: e.message }); }
}
