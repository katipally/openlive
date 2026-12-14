import { afterEach, expect, it } from "vitest";
import { parseFlowConfig } from "@openlive/flow-store";
import { surfaceVoice } from "../flow/voice";
import { useVoicePrefs } from "../prefs";
import { configFor, DEFAULT_PIPELINE_CONFIG, loadPipelineConfig, setSurfaceVoice, TURN_ENGINES, VAD_MODELS } from "./pipelineConfig";
import { engineAccel, voiceStackOf, type StackSurface } from "./voiceStack";
import type { VoicePerf } from "./models";
import { telemetrySchema } from "@openlive/shared";

const own = parseFlowConfig({
  voice: { stt: { override: true, variant: "parakeet-0.6b-v2-int8", whisperSize: "" }, tts: { override: true, variant: "kitten-nano-int8", voice: "luna" } },
  dictate: { stt: { override: true, variant: "moonshine-base-en-int8", whisperSize: "" } },
});
const perf = (engines: Record<string, string>) =>
  ({ engines: Object.fromEntries(Object.entries(engines).map(([id, provider]) => [id, { provider }])) }) as unknown as VoicePerf;
const stack = (surface: StackSurface, over: Parameters<typeof voiceStackOf>[2] = { webgpu: false }) =>
  voiceStackOf(surface, configFor(surface === "chat" ? null : surfaceVoice(own, surface)), over);

afterEach(() => { setSurfaceVoice(null); useVoicePrefs.setState({ pipeline: null }); });

it("lists the models and turn engines the schema allows", () => {
  const { vad, turn_engine } = telemetrySchema.events.voice_stack.props;
  expect(VAD_MODELS.map((m) => m.id)).toEqual(vad.values);
  expect(TURN_ENGINES.map((m) => m.id)).toEqual(turn_engine.values);
});

it("reports Chat's shared stack, and Flow's and Dictate's own engines over it", () => {
  expect(stack("chat")).toEqual({ surface: "chat", webgpu: false, stt_family: "whisper", tts_family: "phonon", vad: "v6", turn_engine: "smart-turn", lang: "en" });
  expect(stack("flow")).toMatchObject({ stt_family: "parakeet", tts_family: "kitten", vad: "v6" });
  expect(stack("dictate")).toMatchObject({ stt_family: "moonshine" });
});

it("gives Dictate no voice, and never a variant, a voice or a model id", () => {
  expect(stack("dictate")).not.toHaveProperty("tts_family");
  const sent = JSON.stringify(stack("flow", { webgpu: true, brain: { kind: "api", id: "anthropic", model: "claude-sonnet-4-5-20250929" } }));
  for (const leak of ["parakeet-0.6b", "kitten-nano", "luna", "4-5", "20250929"]) expect(sent).not.toContain(leak);
  expect(JSON.parse(sent)).toMatchObject({ brain_kind: "api", brain_id: "anthropic", brain_model: "sonnet" });
});

it("leaves out a brain that is not a closed id, and a kind with no id", () => {
  expect(stack("flow", { webgpu: false, brain: { kind: "acp", id: "some-new-agent", model: "" } })).not.toHaveProperty("brain_kind");
  expect(stack("flow", { webgpu: false, brain: { kind: "acp" } })).not.toHaveProperty("brain_id");
});

it("reports where the surface's native engine runs, else the voice's, and nothing for Dictate's voice", () => {
  const cfg = configFor(surfaceVoice(own, "flow"));
  expect(engineAccel(perf({ "parakeet-0.6b-v2-int8": "coreml", "kitten-nano-int8": "cpu" }), cfg, "flow")).toBe("coreml");
  expect(engineAccel(perf({ "kitten-nano-int8": "cpu" }), cfg, "flow")).toBe("cpu");
  expect(engineAccel(perf({ "kitten-nano-int8": "cpu" }), cfg, "dictate")).toBeUndefined();
  expect(engineAccel(perf({ "parakeet-0.6b-v2-int8": "tpu" }), cfg, "flow")).toBeUndefined();
  expect(engineAccel(null, cfg, "flow")).toBeUndefined();
});

it("makes every read of the config, speechFacts' included, follow the open surface's own engines", () => {
  expect(loadPipelineConfig().stt.family).toBe(DEFAULT_PIPELINE_CONFIG.stt.family);
  setSurfaceVoice(() => surfaceVoice(own, "flow"));
  expect(loadPipelineConfig()).toMatchObject({ stt: { family: "parakeet" }, tts: { family: "kitten" } });
  setSurfaceVoice(() => surfaceVoice(own, "dictate"));
  expect(loadPipelineConfig()).toMatchObject({ stt: { family: "moonshine" }, tts: { family: "phonon" } });
});
