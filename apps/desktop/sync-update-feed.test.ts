import { afterEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

  it("leaves matching files, feed and blockmap untouched", async () => {
    const dir = release("dmg");
    writeFileSync(join(dir, "App-mac.dmg.blockmap"), "old map");
    const before = readFileSync(join(dir, "latest-mac.yml"), "utf8");
    const rebuilt: string[] = [];
    expect(await sync(dir, true, async (f: string) => void rebuilt.push(f))).toEqual([]);
    expect(readFileSync(join(dir, "latest-mac.yml"), "utf8")).toBe(before);
    expect(readFileSync(join(dir, "App-mac.dmg.blockmap"), "utf8")).toBe("old map");
    expect(rebuilt).toEqual([]);
  });

  it("rebuilds the blockmap of only the changed installer", async () => {
    const dir = release("dmg stapled");
    writeFileSync(join(dir, "App-mac.dmg.blockmap"), "old map");
    writeFileSync(join(dir, "App-mac.zip.blockmap"), "zip map");
    const rebuilt: string[] = [];
    await sync(dir, true, async (f: string) => void rebuilt.push(f));
    expect(rebuilt).toEqual([join(dir, "App-mac.dmg")]);
  });

  it("writes a real gzip blockmap beside a changed installer", async () => {
    const dir = release("dmg stapled");
    writeFileSync(join(dir, "App-mac.dmg.blockmap"), "old map");
    expect(await sync(dir, true)).toEqual([]);
    const map = readFileSync(join(dir, "App-mac.dmg.blockmap"));
    expect([map[0], map[1]]).toEqual([0x1f, 0x8b]);
  });

  it("updates the top-level sha512 when the installer it names changed", async () => {
    const dir = release("dmg");
    writeFileSync(join(dir, "App-mac.zip"), "zip changed");
    expect(await sync(dir, true, async () => {})).toEqual([]);
    expect(readFileSync(join(dir, "latest-mac.yml"), "utf8")).toContain(`path: App-mac.zip\nsha512: ${sha("zip changed")}`);
    expect(await sync(dir, false)).toEqual([]);
  });

  it("does not hide a missing file in write mode", async () => {
    const dir = release("dmg");
    rmSync(join(dir, "App-mac.dmg"));
    expect(await sync(dir, true)).toEqual(["latest-mac.yml: App-mac.dmg is listed but missing"]);
  });

  it("checks every latest*.yml in the folder", async () => {
    const dir = release("dmg");
    writeFileSync(join(dir, "App-win.exe"), "exe changed");
    writeFileSync(join(dir, "App-linux.AppImage"), "image");
    const entry = (name: string, data: string, size: number) => `files:\n  - url: ${name}\n    sha512: ${sha(data)}\n    size: ${size}\npath: ${name}\nsha512: ${sha(data)}\n`;
    writeFileSync(join(dir, "latest.yml"), entry("App-win.exe", "exe", 3));
    writeFileSync(join(dir, "latest-linux.yml"), entry("App-linux.AppImage", "image", 5));
    expect((await sync(dir, false)).sort()).toEqual(["latest.yml: App-win.exe differs from the listed size or sha512"]);
    expect(await sync(dir, true, async () => {})).toEqual([]);
    expect(await sync(dir, false)).toEqual([]);
  });
});

// The script runs only on the macOS runner; Git Bash on Windows has no uuidgen.
describe.skipIf(process.platform === "win32")("finalize-mac-dmg.sh fail-safe", () => {
  const script = join(import.meta.dirname, "scripts", "finalize-mac-dmg.sh");

  it("fails on an unusable certificate, leaves the DMG alone and keeps a restorable backup", async () => {
    const dir = release("dmg");
    const temp = mkdtempSync(join(tmpdir(), "openlive-runner-"));
    dirs.push(temp);
    writeFileSync(join(dir, "App-mac.dmg.blockmap"), "map");
    const dmg = join(dir, "App-mac.dmg");
    const env = { ...process.env, RUNNER_TEMP: temp, CSC_LINK: join(temp, "missing.p12"), CSC_KEY_PASSWORD: "x" };

    expect(() => execFileSync("bash", [script, dmg], { env, stdio: "pipe" })).toThrow();
    expect(readFileSync(dmg, "utf8")).toBe("dmg");
    expect(readdirSync(join(temp, "dmg-original")).sort()).toEqual(["App-mac.dmg", "App-mac.dmg.blockmap", "latest-mac.yml"]);
    expect(readdirSync(temp)).not.toContain("dmg-signing.p12");

    // The workflow's restore step after a half-done finalize: signed DMG but old feed.
    writeFileSync(dmg, "dmg signed");
    expect(await sync(dir, false)).toHaveLength(1);
    for (const f of readdirSync(join(temp, "dmg-original"))) copyFileSync(join(temp, "dmg-original", f), join(dir, f));
    expect(await sync(dir, false)).toEqual([]);
  });

  it("fails clearly when no certificate is set", () => {
    const dir = release("dmg");
    const temp = mkdtempSync(join(tmpdir(), "openlive-runner-"));
    dirs.push(temp);
    writeFileSync(join(dir, "App-mac.dmg.blockmap"), "map");
    mkdirSync(temp, { recursive: true });
    const env = { ...process.env, RUNNER_TEMP: temp, CSC_LINK: "" };
    expect(() => execFileSync("bash", [script, join(dir, "App-mac.dmg")], { env, stdio: "pipe" })).toThrow(/MAC_CSC_LINK is not set/);
  });
});
