import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { mergePipelineConfig, whisperCheckpoint, WHISPER_SIZE_IDS } from "./pipelineConfig";
import { aboutSize, engineBytes, KOKORO_REPO, listed, missingWeights, planModels, revisionOf, sizeLabel, voiceModels, weightFiles } from "./weights";

const cfg = (stt: string, tts: string, whisperSize = "base", language = "en") =>
  mergePipelineConfig({ language, stt: { engine: stt, whisperSize }, tts: { engine: tts } });
const paths = (fs: { repo: string; path: string }[]) => fs.map((f) => `${f.repo}/${f.path}`);

describe("weightFiles", () => {
  it("lists the files the worker loads, in the dtype each tier asks for", () => {
    expect(paths(weightFiles(cfg("whisper", "kokoro"), "webgpu", "kokoro"))).toEqual([
      "onnx-community/whisper-base.en/onnx/encoder_model.onnx",
      "onnx-community/whisper-base.en/onnx/decoder_model_merged.onnx",
      "onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model.onnx",
      "pipecat-ai/smart-turn-v3/smart-turn-v3.2-cpu.onnx",
    ]);
    expect(paths(weightFiles(cfg("whisper", "kokoro", "small", "fr"), "wasm", "kokoro")).slice(0, 3)).toEqual([
      "onnx-community/whisper-tiny/onnx/encoder_model_quantized.onnx",
      "onnx-community/whisper-tiny/onnx/decoder_model_merged_quantized.onnx",
      "onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model_quantized.onnx",
    ]);
  });

  it("splits large-v3-turbo into an fp16 encoder and a q4 decoder", () => {
    expect(paths(weightFiles(cfg("whisper", "kokoro", "large-v3-turbo"), "webgpu", null))).toEqual([
      "onnx-community/whisper-large-v3-turbo/onnx/encoder_model_fp16.onnx",
      "onnx-community/whisper-large-v3-turbo/onnx/decoder_model_merged_q4.onnx",
      "pipecat-ai/smart-turn-v3/smart-turn-v3.2-cpu.onnx",
    ]);
  });

  it("downloads nothing for a native engine, and Supertonic's four parts for it", () => {
    const files = weightFiles(cfg("parakeet", "supertonic"), "webgpu", "supertonic");
    expect(files.map((f) => f.key)).toEqual(["tts", "tts", "tts", "tts", "turn"]);
    expect(weightFiles(cfg("parakeet", "pocket"), "webgpu", null).map((f) => f.key)).toEqual(["turn"]);
  });
});

describe("missingWeights", () => {
  it("keeps what the cache lacks, and everything without a Cache API", async () => {
    const files = weightFiles(cfg("whisper", "kokoro"), "webgpu", "kokoro");
    expect(await missingWeights(files)).toEqual(files);
    const g = globalThis as { caches?: unknown };
    g.caches = { match: async (url: string) => (url.includes("smart-turn") ? new Response("") : undefined) };
    try { expect((await missingWeights(files)).map((f) => f.key)).toEqual(["stt", "stt", "tts"]); }
    finally { delete g.caches; }
  });
});

describe("the offer's words", () => {
  it("names each model once, in the UI's words", () => {
    const missing = weightFiles(cfg("whisper", "kokoro"), "webgpu", "kokoro");
    expect(listed(planModels({ missing, bytes: 0 }))).toBe("speech recognition, voice and turn-taking");
  });

  it("rounds a size to what reads at a glance, and says nothing for an unknown one", () => {
    expect(aboutSize(212_400_000)).toBe("about 212 MB");
    expect(aboutSize(400_000)).toBe("about 1 MB");
    expect(aboutSize(1_644_000_000)).toBe("about 1.6 GB");
    expect(aboutSize(null)).toBeNull();
  });
});

describe("engine sizes", () => {
  it("reads each browser engine by the files the download plan fetches", async () => {
    const sizes: Record<string, number> = {
      "onnx/encoder_model.onnx": 30e6, "onnx/decoder_model_merged.onnx": 120e6, "onnx/model.onnx": 326e6,
      "onnx/encoder_model_quantized.onnx": 10e6, "onnx/decoder_model_merged_quantized.onnx": 30e6,
    };
    const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const dir = String(url).split("/tree/")[1]!.split("/").slice(1).join("/");
      return Response.json(Object.entries(sizes).filter(([p]) => p.startsWith(`${dir}/`)).map(([path, size]) => ({ path, size })));
    });
    try {
      const gpu = await engineBytes("en", "webgpu");
      expect(gpu.whisper.tiny).toBe(150e6);
      expect(gpu.kokoro).toBe(326e6);
      expect(gpu.supertonic).toBeNull();
      expect((await engineBytes("en", "wasm")).kokoro).toBeNull();
    } finally { fetched.mockRestore(); }
  });

  it("labels a size without a prefix", () => {
    expect(sizeLabel(151_400_000)).toBe("151 MB");
    expect(sizeLabel(null)).toBeNull();
  });
});

describe("voice models, as the Chat chip reads them", () => {
  const some = { missing: weightFiles(cfg("whisper", "kokoro"), "webgpu", "kokoro"), bytes: 1e6 };
  const none = { missing: [], bytes: 0 };

  it("is still being read until the agent has said which voice it runs", () => {
    expect(voiceModels(false, false, undefined)).toBe("reading");
    expect(voiceModels(false, false, some)).toBe("reading");
  });

  it("is still being read while the cache falls short and the hub has not answered", () => {
    expect(voiceModels(true, false, undefined)).toBe("reading");
  });

  it("is ready when the cache holds the weights, whatever a plan says", () => {
    expect(voiceModels(true, true, undefined)).toBe("ready");
    expect(voiceModels(true, true, some)).toBe("ready");
  });

  it("is missing only when the plan names weights that are not there", () => {
    expect(voiceModels(true, false, some)).toBe("missing");
    expect(voiceModels(true, false, none)).toBe("ready");
  });

  it("is missing, not reading forever, when the plan could not be made", () => {
    expect(voiceModels(true, false, undefined, true)).toBe("missing");
    expect(voiceModels(true, true, undefined, true)).toBe("ready");
    expect(voiceModels(false, false, undefined, true)).toBe("reading");
  });
});

describe("revisionOf", () => {
  it("pins every Whisper checkpoint and the turn processor", () => {
    const repos = WHISPER_SIZE_IDS.flatMap((size) => ["en", "es"].flatMap((lang) => (["webgpu", "wasm"] as const).map((tier) => whisperCheckpoint(size, lang, tier))));
    for (const repo of [...repos, "onnx-community/whisper-tiny.en"]) expect(() => revisionOf(repo), repo).not.toThrow();
  });

  it("matches the commit the kokoro-js patch pins", () => {
    const patch = readFileSync(new URL("../../../../../patches/kokoro-js@1.2.1.patch", import.meta.url), "utf8");
    expect(patch).toContain(revisionOf(KOKORO_REPO));
  });
});
