const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { build, checkES3 } = require("./build");

const root = path.resolve(__dirname, "..");

function crc32(buf) {
  if (typeof zlib.crc32 === "function") return zlib.crc32(buf) >>> 0;
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function walkFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, base));
    else if (entry.isFile()) out.push(path.relative(base, full).replace(/\\/g, "/"));
  }
  return out.sort();
}

function buildZip(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  // Deterministic DOS timestamp (2026-11-30 00:00:00) for reproducible builds.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (11 << 5) | 30;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const sum = crc32(data);
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : data;

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localChunks.push(local, payload);
    centralChunks.push(central);
    offset += local.length + payload.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

function readZipEntries(zipBuf) {
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65557); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error("Missing ZIP EOCD.");
  const total = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuf.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > eocdOffset) throw new Error("Corrupt ZIP central directory.");

  const extracted = new Map();
  let cursor = cdOffset;
  for (let i = 0; i < total; i++) {
    if (zipBuf.readUInt32LE(cursor) !== 0x02014b50) throw new Error("Corrupt ZIP central header.");
    const method = zipBuf.readUInt16LE(cursor + 10);
    const expectedCrc = zipBuf.readUInt32LE(cursor + 16);
    const compSize = zipBuf.readUInt32LE(cursor + 20);
    const uncompSize = zipBuf.readUInt32LE(cursor + 24);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const localOffset = zipBuf.readUInt32LE(cursor + 42);
    const name = zipBuf.toString("utf8", cursor + 46, cursor + 46 + nameLen);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (zipBuf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("Corrupt local header for " + name);
    const lNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const lExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = zipBuf.subarray(dataStart, dataStart + compSize);
    const content = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!content) throw new Error("Unsupported compression method " + method + " for " + name);
    if (content.length !== uncompSize) throw new Error("Size mismatch for " + name);
    if (crc32(content) !== expectedCrc) throw new Error("CRC mismatch for " + name);
    extracted.set(name, content);
  }
  return extracted;
}

function pack({ mirrorDir, skipBuild = false, outDir } = {}) {
  if (!skipBuild) build();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const versionTag = pkg.version;
  const panelDir = path.join(root, "build/panel");
  const relFiles = walkFiles(panelDir);
  const prefix = "com.nasaat.aetools.panel/";
  const entries = relFiles.map((rel) => ({
    name: prefix + rel,
    data: fs.readFileSync(path.join(panelDir, rel)),
  }));

  const destDir = outDir || path.join(root, "build");
  fs.mkdirSync(destDir, { recursive: true });
  const zipName = "AE-Tools-" + versionTag + "-CEP.zip";
  const zipPath = path.join(destDir, zipName);
  const shaPath = zipPath + ".sha256";
  const zipBytes = buildZip(entries);
  const sha256 = crypto.createHash("sha256").update(zipBytes).digest("hex");
  const shaLine = sha256 + "  " + zipName + "\n";

  // Verify the in-memory ZIP completely (entries, hashes, manifest, ES3) BEFORE touching disk.
  const verified = readZipEntries(zipBytes);
  if (verified.size !== entries.length) {
    throw new Error("ZIP entry count mismatch: expected " + entries.length + ", got " + verified.size);
  }
  for (const entry of entries) {
    const actual = verified.get(entry.name);
    if (!actual) throw new Error("Missing ZIP entry: " + entry.name);
    const expectedHash = crypto.createHash("sha256").update(entry.data).digest("hex");
    const actualHash = crypto.createHash("sha256").update(actual).digest("hex");
    if (expectedHash !== actualHash) throw new Error("Hash mismatch inside ZIP for " + entry.name);
  }
  const manifestText = verified.get(prefix + "CSXS/manifest.xml").toString("utf8");
  if (!manifestText.includes('ExtensionBundleVersion="' + pkg.version + '"')) {
    throw new Error("Packaged manifest version does not match package.json " + pkg.version);
  }
  checkES3(verified.get(prefix + "host.jsx").toString("utf8"), zipName + " host.jsx");

  // Atomically create without overwriting; allow existing only if identical SHA-256.
  const writeImmutable = (target, bytes) => {
    try {
      fs.writeFileSync(target, bytes, { flag: "wx" });
    } catch (err) {
      if (err && err.code === "EEXIST") {
        const existingHash = crypto.createHash("sha256").update(fs.readFileSync(target)).digest("hex");
        if (existingHash !== sha256) {
          throw new Error(
            "Refusing to overwrite existing " +
              target +
              " with different bytes (" +
              existingHash.slice(0, 12) +
              " != " +
              sha256.slice(0, 12) +
              "). Bump package.json version first.",
          );
        }
        return;
      }
      throw err;
    }
  };
  writeImmutable(zipPath, zipBytes);
  fs.writeFileSync(shaPath, shaLine, "utf8");

  if (mirrorDir) {
    fs.mkdirSync(mirrorDir, { recursive: true });
    writeImmutable(path.join(mirrorDir, zipName), zipBytes);
    fs.writeFileSync(path.join(mirrorDir, zipName + ".sha256"), shaLine, "utf8");
  }

  console.log("Packed " + zipName + " (" + entries.length + " files, SHA256 " + sha256 + ")");
  return { zipName, zipPath, shaPath, sha256, fileCount: entries.length };
}

module.exports = { pack, readZipEntries };
if (require.main === module) {
  const mirrorIdx = process.argv.indexOf("--mirror");
  let mirrorDir = "";
  if (mirrorIdx >= 0) {
    mirrorDir = process.argv[mirrorIdx + 1] && !process.argv[mirrorIdx + 1].startsWith("-")
      ? process.argv[mirrorIdx + 1]
      : (process.env.AE_TOOLS_MIRROR_DIR || "D:\\YandexDisk\\GitHub\\AE-Tools");
  }
  pack({ mirrorDir });
}
