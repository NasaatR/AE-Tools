const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pack, readZipEntries } = require("../tools/pack");

test("pack builds deterministic, ES3-verified portable CEP zip matching build/panel", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const result = pack({ skipBuild: fs.existsSync("build/panel/host.jsx") });
  assert.equal(fs.existsSync(result.zipPath), true);
  assert.equal(fs.existsSync(result.shaPath), true);
  assert.match(fs.readFileSync(result.shaPath, "utf8"), new RegExp("^" + result.sha256 + "  " + result.zipName));

  const entries = readZipEntries(fs.readFileSync(result.zipPath));
  assert.equal(entries.size, result.fileCount);
  assert.ok(entries.has("com.nasaat.aetools.panel/CSXS/manifest.xml"));
  assert.ok(entries.has("com.nasaat.aetools.panel/host.jsx"));
  assert.ok(entries.has("com.nasaat.aetools.panel/index.html"));
  assert.ok(entries.has("com.nasaat.aetools.panel/settings.html"));

  const manifest = entries.get("com.nasaat.aetools.panel/CSXS/manifest.xml").toString("utf8");
  assert.ok(manifest.includes('ExtensionBundleVersion="' + pkg.version + '"'));
  assert.equal(
    entries.get("com.nasaat.aetools.panel/host.jsx").equals(fs.readFileSync(path.join("build/panel/host.jsx"))),
    true,
  );
});
