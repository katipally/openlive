// The claim this file exists to keep honest: history costs a page, not an
// archive. Filenames sort chronologically, so recency needs no stat and no
// open; only the listed page is read, and search is capped by its own scan
// rather than by how much the person has ever said.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { listSessions, loadSession, searchSessions } from "./history";
import { sessionsDir } from "./paths";

// Every file open the code under test makes, counted. Cost is asserted as work
// done, because wall time on a loaded runner says nothing about whether files were opened.
const opened = vi.hoisted(() => ({ n: 0 }));
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return { ...fs, openSync: (...args: Parameters<typeof fs.openSync>) => { opened.n++; return fs.openSync(...args); } };
});

const COUNT = 20_000;
const dir = mkdtempSync(join(tmpdir(), "flow-scale-"));
beforeAll(() => { process.env.OPENLIVE_FLOW_HOME = dir; });
// Removing 20,000 files takes far longer on Windows than the default 10 s.
afterAll(() => { delete process.env.OPENLIVE_FLOW_HOME; rmSync(dir, { recursive: true, force: true }); }, 120_000);

test("an empty store lists nothing rather than failing", () => {
  expect(listSessions()).toEqual([]);
  expect(searchSessions("anything")).toEqual([]);
  expect(loadSession("nothing")).toBeNull();
});

// Windows NTFS with Defender takes 20 to 30 s to create 20,000 files, so they are written
// concurrently to overlap the per-file scan, and the test gets room for the slow case.
test("twenty thousand sessions still cost one page", async () => {
  mkdirSync(sessionsDir(), { recursive: true });
  // One of them is a forty-minute session, so the bounded head read is exercised
  // against a file far longer than the window it is given.
  const long = "and then I said ".repeat(4000);
  const write = (i: number) => {
    const at = new Date(Date.UTC(2026, i % 9, 1 + (i % 28), i % 24, i % 60, i % 60)).toISOString();
    const stamp = at.replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "$1Z");
    return writeFile(join(sessionsDir(), `${stamp}_id${i}.jsonl`),
      `${JSON.stringify({ v: 1, kind: "header", id: `id${i}`, createdAt: at })}\n` +
      `${JSON.stringify({ id: "a", parentId: null, seq: 0, timestamp: at, type: "message", role: "user", text: i === 7 ? `${long}needle` : "hi" })}\n`);
  };
  for (let i = 0; i < COUNT; i += 500) {
    await Promise.all(Array.from({ length: Math.min(500, COUNT - i) }, (_, k) => write(i + k)));
  }

  opened.n = 0;
  expect(listSessions(40)).toHaveLength(40);
  const listOpens = opened.n;

  opened.n = 0;
  expect(searchSessions("needle", 40).length).toBeLessThanOrEqual(40);
  const searchOpens = opened.n;

  // One read per listed file, a few spare for state probes; search is capped by its scan of 200.
  // This fails when someone starts opening every file, whatever the machine's speed.
  expect(listOpens).toBeLessThanOrEqual(40 * 3);
  expect(searchOpens).toBeLessThanOrEqual(200 + 40 * 3);
}, 60_000);
