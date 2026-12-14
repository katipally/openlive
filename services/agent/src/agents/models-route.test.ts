import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

const started = vi.fn();
vi.mock("./acp-agent.js", () => ({ AcpAgent: class { constructor() { started(); } } }));

const dir = mkdtempSync(join(tmpdir(), "ol-models-route-"));
process.env.OPENLIVE_HOME = dir;
const { agentRoutes } = await import("./models-route.ts");
const { closeDbForTests, setSetting, settleAgentHistory } = await import("@openlive/db");

afterAll(() => {
  delete process.env.OPENLIVE_HOME;
  closeDbForTests();
  rmSync(dir, { recursive: true, force: true });
});

const sessions = async (agent: string) => (await agentRoutes.request(`/sessions?agent=${agent}`)).json();

describe("GET /sessions", () => {
  it("lists nothing and starts no agent before the setting is decided", async () => {
    expect(await sessions("opencode")).toEqual({ supported: false, sessions: [] });
    expect(started).not.toHaveBeenCalled();
  });

  it("lists nothing and starts no agent while other agents' sessions are off", async () => {
    await settleAgentHistory();
    expect(await sessions("opencode")).toEqual({ supported: false, sessions: [] });
    await setSetting("agentHistory", "off");
    expect(await sessions("claude-code")).toEqual({ supported: false, sessions: [] });
    expect(started).not.toHaveBeenCalled();
  });
});
