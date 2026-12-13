import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A fresh home per test, so what the first call finds is the install's own state.
let home: string;
const saved = process.env.OPENLIVE_HOME;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "openlive-agent-history-"));
  process.env.OPENLIVE_HOME = home;
  vi.resetModules();
});

afterEach(async () => {
  (await import("@openlive/db")).closeDbForTests();
  if (saved === undefined) delete process.env.OPENLIVE_HOME; else process.env.OPENLIVE_HOME = saved;
  rmSync(home, { recursive: true, force: true });
});

const put = (route: typeof import("./route"), body: Record<string, string>) =>
  route.PUT(new Request("http://x/api/settings", { method: "PUT", body: JSON.stringify(body) }));
const read = async (route: typeof import("./route")) => (await (await route.GET()).json()) as Record<string, string>;

describe("agentHistory on a new install", () => {
  it("a first write before any read does not make it look like an old install", async () => {
    const route = await import("./route");
    expect((await put(route, { narrateProgress: "1" })).status).toBe(200);
    const got = await read(route);
    expect(got.agentHistory).toBe("off");
    expect(got.agentHistoryNotice).toBeUndefined();
  });

  it("takes only on or off", async () => {
    const route = await import("./route");
    expect((await put(route, { agentHistory: "" })).status).toBe(400);
    expect((await put(route, { agentHistory: "maybe" })).status).toBe(400);
    expect((await put(route, { agentHistory: "on" })).status).toBe(200);
    expect((await read(route)).agentHistory).toBe("on");
  });

  it("a settings file that is not valid JSON does not fail the read, and stays off", async () => {
    writeFileSync(join(home, "settings.json"), "{ not json");
    const route = await import("./route");
    const res = await route.GET();
    expect(res.status).toBe(200);
    const { agentHistoryOn } = await import("@openlive/db");
    expect(agentHistoryOn()).toBe(false);
    expect(existsSync(join(home, "settings.json"))).toBe(true);
  });
});
