import { afterEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { sync } = createRequire(import.meta.url)("./scripts/sync-update-feed.cjs");
const sha = (data: string) => createHash("sha512").update(data).digest("base64");

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function release(dmg: string) {
  const dir = mkdtempSync(join(tmpdir(), "openlive-feed-"));
  dirs.push(dir);
  writeFileSync(join(dir, "App-mac.zip"), "zip");
  writeFileSync(join(dir, "App-mac.dmg"), dmg);
  writeFileSync(
    join(dir, "latest-mac.yml"),
    `version: 1.0.0\nfiles:\n  - url: App-mac.zip\n    sha512: ${sha("zip")}\n    size: 3\n  - url: App-mac.dmg\n    sha512: ${sha("dmg")}\n    size: 3\npath: App-mac.zip\nsha512: ${sha("zip")}\n`,
  );
  return dir;
}

describe("sync-update-feed", () => {
  it("accepts a feed that matches its files", async () => {
    expect(await sync(release("dmg"), false)).toEqual([]);
  });

  it("reports an installer changed after the feed was written, and a missing one", async () => {
    const dir = release("dmg stapled");
    expect(await sync(dir, false)).toEqual(["latest-mac.yml: App-mac.dmg differs from the listed size or sha512"]);
    rmSync(join(dir, "App-mac.zip"));
    expect(await sync(dir, false)).toContain("latest-mac.yml: App-mac.zip is listed but missing");
  });

  it("rewrites only the changed entry, then passes check", async () => {
    const dir = release("dmg stapled");
    expect(await sync(dir, true)).toEqual([]);
    const feed = readFileSync(join(dir, "latest-mac.yml"), "utf8");
    expect(feed).toContain(`sha512: ${sha("dmg stapled")}\n    size: 11`);
    expect(feed).toContain(`url: App-mac.zip\n    sha512: ${sha("zip")}\n    size: 3`);
    expect(await sync(dir, false)).toEqual([]);
  });

  it("fails a feed that lists no files", async () => {
    const dir = release("dmg");
    writeFileSync(join(dir, "latest-mac.yml"), "version: 1.0.0\n");
    expect(await sync(dir, false)).toEqual(["latest-mac.yml: lists no files"]);
  });
});
