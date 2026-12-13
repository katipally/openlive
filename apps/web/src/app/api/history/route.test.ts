import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HistoryWorkspace } from "@openlive/shared";

// One home per test: the settings, the chat database and the agents' own stores
// (under HOME) are all temporary, and every call to an agent service is recorded.
let home: string;
let asked: string[];
const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, OPENLIVE_HOME: process.env.OPENLIVE_HOME };

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "openlive-history-"));
  process.env.HOME = process.env.USERPROFILE = home;
  process.env.OPENLIVE_HOME = join(home, ".openlive");
  const claude = join(home, ".claude", "projects", "p");
  mkdirSync(claude, { recursive: true });
  writeFileSync(join(claude, "c1.jsonl"), `${JSON.stringify({ type: "user", cwd: "/w", message: { role: "user", content: "fix the login" } })}\n`);
  asked = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(new URL(url).searchParams.get("agent") ?? "");
    return Response.json({ supported: false, sessions: [] });
  }));
  vi.resetModules();
});

afterEach(async () => {
  (await import("@openlive/db")).closeDbForTests();
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  rmSync(home, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

const load = async () => ({ route: await import("./route"), db: await import("@openlive/db") });
const list = async (get: (r: Request) => Promise<Response>, query = "") =>
  (await (await get(new Request(`http://x/api/history${query}`))).json()) as HistoryWorkspace[];
const titles = (ws: HistoryWorkspace[]) => ws.flatMap((w) => w.chats.map((c) => c.title));

describe("GET /api/history and other coding agents", () => {
  it("a fresh install reads none of their files and starts none of their programs", async () => {
    const { route } = await load();
    expect(titles(await list(route.GET))).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("an install that already had settings keeps showing them, and asks each shown agent", async () => {
    const { route, db } = await load();
    await db.setSetting("chatHistory", "forever");
    expect(titles(await list(route.GET))).toEqual(["fix the login"]);
    expect(asked.length).toBeGreaterThan(0);
  });

  it("turned off, shows OpenLive's own chats only", async () => {
    const { route, db } = await load();
    await db.setSetting("agentHistory", "off");
    const chat = await db.createChat("mine", "Mine");
    await db.addMessage(chat.id, "user", [{ type: "text", text: "hi" }]);
    expect(titles(await list(route.GET))).toEqual(["Mine"]);
    expect(asked).toEqual([]);
  });

  it("turned on, never reads or asks a hidden agent", async () => {
    const { route, db } = await load();
    await db.setSetting("agentHistory", "on");
    await db.setSetting("agentHidden:claude-code", "1");
    expect(titles(await list(route.GET))).toEqual([]);
    expect(asked).not.toContain("claude-code");
    expect(asked.length).toBeGreaterThan(0);
  });

  it("?own=1 leaves them out even when on", async () => {
    const { route, db } = await load();
    await db.setSetting("agentHistory", "on");
    expect(titles(await list(route.GET, "?own=1"))).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe("DELETE /api/history/session", () => {
  const del = async () => (await import("./session/route")).DELETE(
    new Request("http://x/api/history/session", { method: "DELETE", body: JSON.stringify({ agentId: "claude-code", id: "c1" }) }));
  const file = () => join(home, ".claude", "projects", "p", "c1.jsonl");

  it("refuses while other agents' sessions are off, and leaves their file alone", async () => {
    const { db } = await load();
    await db.setSetting("agentHistory", "off");
    expect((await del()).status).toBe(403);
    expect(existsSync(file())).toBe(true);
  });

  it("deletes while on", async () => {
    const { db } = await load();
    await db.setSetting("agentHistory", "on");
    expect((await del()).status).toBe(200);
    expect(existsSync(file())).toBe(false);
  });
});
