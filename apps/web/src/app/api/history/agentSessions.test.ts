import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergeListed, readExternalAgentSessions, readListedAgentSessions } from "./agentSessions";

const s = (id: string, title: string, updatedAt: string, cwd = "/w") => ({ id, title, updatedAt, cwd });

describe("mergeListed", () => {
  it("lets the agent's own list win, keeps disk-only sessions, newest first", () => {
    const disk = [s("a", "From disk", "2026-09-01T00:00:00.000Z"), s("b", "Only on disk", "2026-09-02T00:00:00.000Z")];
    const listed = [s("a", "Agent title", "2026-09-05T00:00:00.000Z"), s("c", "New", "2026-09-03T00:00:00.000Z")];
    expect(mergeListed(disk, listed, "Codex session").map((x) => [x.id, x.title])).toEqual([["a", "Agent title"], ["c", "New"], ["b", "Only on disk"]]);
  });

  it("falls back to the disk title, then the agent name, for a missing or boilerplate title", () => {
    const disk = [s("a", "Fix login", "2026-09-01T00:00:00.000Z")];
    const listed = [s("a", "[You're being used through OpenLive...", ""), s("b", "", "2026-09-02T00:00:00.000Z")];
    const out = mergeListed(disk, listed, "Codex session");
    expect(out.map((x) => [x.id, x.title, x.updatedAt])).toEqual([
      ["b", "Codex session", "2026-09-02T00:00:00.000Z"],
      ["a", "Fix login", "2026-09-01T00:00:00.000Z"],
    ]);
  });

  it("drops sessions with no folder or time, and caps the list", () => {
    expect(mergeListed([], [s("a", "x", "2026-09-01T00:00:00.000Z", ""), s("b", "y", "")], "S")).toEqual([]);
    const many = Array.from({ length: 80 }, (_, i) => s(`s${i}`, "t", new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()));
    const out = mergeListed([], many, "S");
    expect(out).toHaveLength(60);
    expect(out[0]!.id).toBe("s79");
  });
});

describe("reading other agents' stores", () => {
  let home: string;
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "openlive-agents-"));
    process.env.HOME = process.env.USERPROFILE = home;
    const claude = join(home, ".claude", "projects", "p");
    mkdirSync(claude, { recursive: true });
    writeFileSync(join(claude, "c1.jsonl"), `${JSON.stringify({ type: "user", cwd: "/w", message: { role: "user", content: "fix the login" } })}\n`);
    const codex = join(home, ".codex", "sessions", "2026", "01", "01");
    mkdirSync(codex, { recursive: true });
    writeFileSync(join(codex, "rollout-x.jsonl"), [
      { type: "session_meta", payload: { id: "x1", cwd: "/w" } },
      { payload: { type: "message", role: "user", content: [{ type: "input_text", text: "add tests" }] } },
    ].map((l) => JSON.stringify(l)).join("\n"));
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(home, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  it("opens only the stores of the agents it is asked for", () => {
    expect(readExternalAgentSessions(["codex"]).map((a) => a.agentId)).toEqual(["codex"]);
    expect(readExternalAgentSessions(["claude-code", "codex"]).map((a) => a.agentId).sort()).toEqual(["claude-code", "codex"]);
  });

  it("reads nothing when no agent is named, as with every agent hidden or the switch off", () => {
    expect(readExternalAgentSessions([])).toEqual([]);
  });

  it("asks no agent service for sessions when no agent is named", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await readListedAgentSessions([])).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
