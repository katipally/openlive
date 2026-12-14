import { afterEach, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  get: vi.fn(), track: vi.fn(), settings: vi.fn(), providers: vi.fn(), perf: vi.fn(),
}));
vi.mock("../telemetry", () => ({ telemetry: { get: m.get, track: m.track } }));
vi.mock("../api", () => ({ api: { settings: m.settings, providers: m.providers } }));
vi.mock("./models", () => ({ getVoicePerf: m.perf, hasWebGPU: () => true }));
vi.mock("./liveStore", () => ({ useLiveStore: { getState: () => ({ boundAgent: null, agentMeta: null }) } }));
vi.mock("@openlive/harness/registry", () => ({ resolveApiMode: () => ({ provider: { id: "anthropic" }, model: "claude-sonnet-4-5" }) }));

import { DEFAULT_PIPELINE_CONFIG } from "./pipelineConfig";
import { chatBrain, reportVoiceStack } from "./voiceStackReport";

const cfg = DEFAULT_PIPELINE_CONFIG;
const unhandled: unknown[] = [];
const onUnhandled = (e: unknown) => unhandled.push(e);

beforeEach(() => {
  vi.resetAllMocks();
  m.get.mockResolvedValue({ enabled: true });
  m.perf.mockResolvedValue({ engines: {} });
  m.settings.mockResolvedValue({});
  m.providers.mockResolvedValue([]);
  process.on("unhandledRejection", onUnhandled);
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); unhandled.length = 0; });

it("fetches nothing while sharing is off, or when there is no desktop shell", async () => {
  const brain = vi.fn(chatBrain);
  for (const status of [{ enabled: false }, null]) {
    m.get.mockResolvedValue(status);
    await reportVoiceStack("chat", cfg, brain);
  }
  expect(brain).not.toHaveBeenCalled();
  expect([m.settings, m.providers, m.perf, m.track].map((f) => f.mock.calls.length)).toEqual([0, 0, 0, 0]);
});

it("sharing turned on later the same day still reports", async () => {
  m.get.mockResolvedValueOnce({ enabled: false });
  await reportVoiceStack("dictate", cfg);
  await reportVoiceStack("dictate", cfg);
  expect(m.track).toHaveBeenCalledTimes(1);
});

it("asks for the brain only when it will report, and not again once the day is spent", async () => {
  const brain = vi.fn(async () => ({ kind: "api" as const, id: "anthropic", model: "claude-sonnet-4-5" }));
  await reportVoiceStack("chat", cfg, brain);
  await reportVoiceStack("chat", cfg, brain);
  expect(brain).toHaveBeenCalledTimes(1);
  expect(m.track).toHaveBeenCalledTimes(1);
  expect(m.track.mock.calls[0]![1]).toMatchObject({ surface: "chat", brain_kind: "api", brain_id: "anthropic", brain_model: "sonnet", webgpu: true });
});

it("waits for a brain that is not known yet instead of spending the day, and a failing lookup is no unhandled rejection", async () => {
  const known = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ kind: "acp", id: "codex" });
  await reportVoiceStack("flow", cfg, known);
  await reportVoiceStack("flow", cfg, known);
  expect(m.track).not.toHaveBeenCalled();
  await reportVoiceStack("flow", cfg, known);
  expect(m.track).toHaveBeenCalledTimes(1);
  await new Promise((r) => setTimeout(r, 0));
  expect(unhandled).toEqual([]);
});
