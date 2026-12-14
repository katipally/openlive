"use strict";
// Keeps each latest*.yml honest about the installers beside it.
//   check <dir>  exits 1 if a listed file is missing or differs in size or sha512.
//   write <dir>  rewrites those entries from the files, and rebuilds the file's .blockmap, for an
//                installer changed after electron-builder wrote the feed (a stapled DMG).
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ENTRY = /(- url: (\S+)\n\s+sha512: )(\S+)(\n\s+size: )(\d+)/g;
const TOP = /^(path: (\S+)\nsha512: )(\S+)/m;

async function digest(file) {
  const hash = crypto.createHash("sha512");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return { sha512: hash.digest("base64"), size: fs.statSync(file).size };
}

async function rebuildBlockmap(file) {
  const lib = path.dirname(require.resolve("app-builder-lib/package.json", { paths: [require.resolve("electron-builder/package.json")] }));
  await require(path.join(lib, "out", "targets", "blockmap", "blockmap")).buildBlockMap(file, "gzip", `${file}.blockmap`);
}

/** Returns the problems found; with `write`, differing entries are fixed instead of reported. */
async function sync(dir, write, blockmap = rebuildBlockmap) {
  const problems = [];
  for (const feed of fs.readdirSync(dir).filter((f) => /^latest.*\.yml$/.test(f))) {
    const feedFile = path.join(dir, feed);
    const text = fs.readFileSync(feedFile, "utf8");
    const names = new Set([...text.matchAll(ENTRY), text.match(TOP)].filter(Boolean).map((m) => m[2]));
    if (names.size === 0) problems.push(`${feed}: lists no files`);

    const actual = new Map();
    for (const name of names) {
      const file = path.join(dir, name);
      actual.set(name, fs.existsSync(file) ? await digest(file) : null);
    }
    const stale = new Set();
    const current = (name, sha512, size) => {
      const a = actual.get(name);
      const ok = a !== null && a.sha512 === sha512 && (size === undefined || a.size === Number(size));
      if (!ok) stale.add(name);
      return ok || a === null;
    };
    const next = text
      .replace(ENTRY, (all, head, name, sha512, mid, size) => (current(name, sha512, size) ? all : `${head}${actual.get(name).sha512}${mid}${actual.get(name).size}`))
      .replace(TOP, (all, head, name, sha512) => (current(name, sha512) ? all : `${head}${actual.get(name).sha512}`));

    for (const name of stale) {
      if (actual.get(name) === null) problems.push(`${feed}: ${name} is listed but missing`);
      else if (!write) problems.push(`${feed}: ${name} differs from the listed size or sha512`);
    }
    if (write && next !== text) {
      fs.writeFileSync(feedFile, next);
      for (const name of stale) {
        const file = path.join(dir, name);
        if (actual.get(name) && fs.existsSync(`${file}.blockmap`)) await blockmap(file);
      }
    }
  }
  return problems;
}

if (require.main === module) {
  const [mode, dir] = process.argv.slice(2);
  if (!["check", "write"].includes(mode) || !dir) {
    console.error("usage: sync-update-feed.cjs <check|write> <dir>");
    process.exit(2);
  }
  sync(dir, mode === "write").then((problems) => {
    problems.forEach((p) => console.error(`::error::${p}`));
    console.log(problems.length ? "[sync-update-feed] mismatch" : `[sync-update-feed] ${mode}: every update feed matches its files`);
    process.exit(problems.length ? 1 : 0);
  });
}

module.exports = { sync };
