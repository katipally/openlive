import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { HEAD } from "@openlive/shared/speech/addressee-head";
import { PHONON_VOICES } from "@openlive/shared/speech/phonon";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

// DATA_DIR is resolved when @openlive/db loads, so point it at a temp dir first.
let dir: string;
let m: typeof import("./native-models.js");

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "ol-native-"));
  process.env.OPENLIVE_HOME = dir;
  // Engines as a build from before variants left them on disk.
  for (const f of ["parakeet/tokens.txt", "kitten.part/stale", "pocket/old.txt", "pocket-int8/new.txt"]) {
    mkdirSync(dirname(join(dir, "models", f)), { recursive: true });
    writeFileSync(join(dir, "models", f), "x");
  }
  vi.resetModules();
  m = await import("./native-models.js");
});
afterAll(() => {
  delete process.env.OPENLIVE_HOME;
  rmSync(dir, { recursive: true, force: true });
});
afterEach(() => vi.unstubAllGlobals());

describe("native engine catalog", () => {
  it("gives every variant a unique id, a pinned URL, a size, files, languages and a license", () => {
    const ids = m.NATIVE_ENGINES.flatMap((e) => [e.id, e.legacyId ?? []].flat());
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of m.NATIVE_ENGINES.filter((x) => x.kind !== "speaker")) {
      expect(e.sizeBytes).toBeGreaterThan(1_000_000);
      expect(e.files.length).toBeGreaterThan(0);
      expect(e.languages.length).toBeGreaterThan(0);
      for (const l of e.languages) expect(l).toMatch(/^[a-z]{2}$/);
      expect(e.license).toBeTruthy();
      // An onnxruntime engine's files come one by one from a Hugging Face revision.
      if (m.onOrt(e)) { expect(e.url).toMatch(/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}$/); continue; }
      expect(e.url).toMatch(/^https:\/\/github\.com\/k2-fsa\/sherpa-onnx\/releases\/download\/(asr|tts)-models\/.+\.tar\.bz2$/);
      expect(e.url).toContain(`/${e.kind}-models/`);
      expect(e.files.some((f) => /^tokens\.txt$|^vocab\.json$/.test(f))).toBe(true);
    }
  });

  it("gives the voiceprint one speaker embedding model, a bare .onnx under an open license, on any language", () => {
    const [e, ...rest] = m.NATIVE_ENGINES.filter((x) => x.kind === "speaker");
    expect(rest).toEqual([]);
    expect(e!.url).toMatch(/^https:\/\/github\.com\/k2-fsa\/sherpa-onnx\/releases\/download\/speaker-recongition-models\/[\w.+-]+\.onnx$/);
    expect(e!.files).toEqual([e!.url.split("/").pop()]);
    expect(e!.languages).toEqual([]);
    expect(["Apache-2.0", "CC-BY-4.0", "MIT"]).toContain(e!.license);
  });

  it("gives Phonon one English variant on onnxruntime, pinned to its revision, with both flow builds and every voice's file", () => {
    const e = m.nativeEngine("phonon-31m-en")!;
    expect([e.family, e.kind, e.type, e.license, e.languages]).toEqual(["phonon", "tts", "phonon", "Apache-2.0", ["en"]]);
    expect(m.onOrt(e)).toBe(true);
    expect(e.url).toMatch(/\/onnx-community\/phonon-31m-en-ONNX\/resolve\/[0-9a-f]{40}$/);
    for (const graph of ["onnx/model_int8.onnx", "onnx/model_q4f16.onnx", "onnx/mimi_decoder.onnx"]) expect(e.files).toEqual(expect.arrayContaining([graph, `${graph}_data`]));
    expect(e.files).toEqual(expect.arrayContaining(["tokenizer.json", "tokenizer_config.json"]));
    expect(e.voices!.map((v) => v.id)).toEqual(PHONON_VOICES.map((v) => v.id));
    for (const v of PHONON_VOICES) expect(e.files).toContain(v.file);
    expect(e.voices!.every((v) => v.lang === "en")).toBe(true);
    expect(e.sizeBytes).toBe(39_093_385 + 21_668_170 + 43_703_959 + 171_445 + 12 * 256_000);
  });

  it("gives the side talk check one sentence embedding model on onnxruntime, its tokenizer, and every app language", () => {
    const [e, ...rest] = m.NATIVE_ENGINES.filter((x) => x.kind === "addressee");
    expect(rest).toEqual([]);
    expect(m.onOrt(e!)).toBe(true);
    expect(e!.files).toEqual(["onnx/model_quantized.onnx", "tokenizer.json", "tokenizer_config.json"]);
    expect(e!.languages).toEqual(["en", "es", "fr", "de", "it", "pt", "hi", "zh", "ja", "ko", "uk", "ru", "ar"]);
    expect(["Apache-2.0", "MIT"]).toContain(e!.license);
    expect(e!.id).toBe(HEAD.model); // the head was fitted on this model's embeddings
  });

  it("groups variants into families of one kind", () => {
    expect(m.NATIVE_FAMILIES.map((f) => f.id)).toEqual(["nemotron", "nemotron-3.5", "parakeet", "moonshine", "canary", "pocket", "kitten", "piper", "kokoro-native", "supertonic", "matcha", "phonon", "moss", "voiceprint", "addressee"]);
    // Supertonic is the browser's voice, run here; not a pick of its own.
    expect(m.NATIVE_FAMILIES.filter((f) => f.browser).map((f) => [f.id, f.browser])).toEqual([["supertonic", "supertonic"]]);
    for (const f of m.NATIVE_FAMILIES) {
      expect(f.variants.length).toBeGreaterThan(0);
      for (const v of f.variants) expect([v.family, v.kind]).toEqual([f.id, f.kind]);
    }
  });

  it("streams only on the Nemotron variants, each with its chunk latency", () => {
    const streaming = m.NATIVE_ENGINES.filter((e) => e.streaming);
    expect(streaming.map((e) => e.family)).toEqual([...Array(4).fill("nemotron"), ...Array(5).fill("nemotron-3.5")]);
    expect(streaming.map((e) => e.latencyMs)).toEqual([80, 160, 560, 1120, 80, 160, 320, 560, 1120]);
    expect(streaming.every((e) => e.type === "online-transducer" && e.kind === "asr")).toBe(true);
  });

  it("maps every pre-variant engine id to the variant it downloaded", () => {
    const legacy = Object.fromEntries(m.NATIVE_ENGINES.filter((e) => e.legacyId).map((e) => [e.legacyId, e.id]));
    expect(legacy).toEqual({
      nemotron: "nemotron-en-160ms-int8", parakeet: "parakeet-0.6b-v2-int8", moonshine: "moonshine-base-en-int8", pocket: "pocket-int8", kitten: "kitten-nano-int8",
    });
    expect(m.nativeEngine("nemotron")!.url).toContain("nemotron-speech-streaming-en-0.6b-160ms-int8-2026-04-25");
    expect(m.nativeEngine("kitten")!.url).toContain("kitten-nano-en-v0_8-int8");
  });

  it("gives every TTS voice a language the variant lists, and every language a voice", () => {
    // A voice without a language speaks every one of the variant's.
    for (const e of m.NATIVE_ENGINES.filter((x) => x.kind === "tts")) {
      expect(new Set(e.voices!.flatMap((v) => v.lang ?? e.languages))).toEqual(new Set(e.languages));
    }
    const kokoro = m.nativeEngine("kokoro-multi-v1_0-int8")!;
    expect(kokoro.languages).toEqual(["en", "es", "fr", "hi", "it", "pt", "zh"]);
    expect(kokoro.voices!.find((v) => v.id === "pf_dora")!.sid).toBe(42);
    expect(kokoro.voices!.find((v) => v.id === "ef_dora")).toMatchObject({ lang: "es", espeak: "es", gender: "female", sid: 28 });
    expect(kokoro.voices!.at(-1)).toMatchObject({ id: "zm_yunyang", sid: 52 });
  });

  it("covers every curated language with a streaming ASR and a TTS variant", () => {
    for (const lang of ["en", "es", "fr", "de", "it", "pt", "hi", "zh", "ja", "ko", "uk", "ru", "ar"]) {
      expect(m.NATIVE_ENGINES.some((e) => e.streaming && e.languages.includes(lang))).toBe(true);
      if (lang !== "ko" && lang !== "ja" && lang !== "ar") expect(m.NATIVE_ENGINES.some((e) => e.kind === "tts" && e.languages.includes(lang))).toBe(true);
    }
  });

  it("names the Piper model file after the archive's voice and tier", () => {
    const p = m.nativeEngine("piper-en_US-lessac-medium-int8")!;
    expect(p.url).toMatch(/\/tts-models\/vits-piper-en_US-lessac-medium-int8\.tar\.bz2$/);
    expect(p.files).toEqual(["en_US-lessac-medium.onnx", "tokens.txt", "espeak-ng-data/phontab"]);
    expect(m.nativeEngine("piper-zh_CN-huayan-medium")!.url).toMatch(/vits-piper-zh_CN-huayan-medium\.tar\.bz2$/);
    expect(m.nativeEngine("piper-zh_CN-chaowen-medium-int8")!.files).toContain("lexicon.txt");
    const denis = m.nativeEngine("piper-ru_RU-denis-medium-int8")!;
    expect(denis.url).toMatch(/\/tts-models\/vits-piper-ru_RU-denis-medium-int8\.tar\.bz2$/);
    expect(denis.files).toEqual(["ru_RU-denis-medium.onnx", "tokens.txt", "espeak-ng-data/phontab"]);
    const perLang = new Map<string, Set<string>>();
    for (const e of m.NATIVE_ENGINES.filter((x) => x.family === "piper")) {
      const speaker = e.id.split("-")[2]!;
      perLang.set(e.languages[0]!, (perLang.get(e.languages[0]!) ?? new Set()).add(speaker));
    }
    for (const [lang, speakers] of perLang) expect(speakers.size, lang).toBeLessThanOrEqual(lang === "en" ? 4 : 3);
  });

  it("gives every TTS engine unique voices that resolve to a speaker id, a shipped wav, a style file, a Phonon voice file or a MOSS manifest name", () => {
    for (const e of m.NATIVE_ENGINES.filter((x) => x.kind === "tts")) {
      const ids = e.voices!.map((v) => v.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const v of e.voices!) {
        const phonon = PHONON_VOICES.find((p) => p.id === v.id);
        expect(v.sid !== undefined || (v.wav !== undefined && e.files.includes(v.wav)) || e.type === "moss" || (e.type === "phonon" && !!phonon && e.files.includes(phonon.file)) || (m.onOrt(e) && e.files.includes(`voice_styles/${v.id}.json`))).toBe(true);
      }
    }
    expect(m.nativeEngine("kitten")!.voices!.map((v) => v.sid)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("looks engines up by variant id or pre-variant id", () => {
    expect(m.nativeEngine("parakeet")?.id).toBe("parakeet-0.6b-v2-int8");
    expect(m.nativeEngine("parakeet-0.6b-v3-int8")?.kind).toBe("asr");
    expect(m.nativeEngine("nope")).toBeUndefined();
    expect(m.nativeEngine(undefined)).toBeUndefined();
  });

  it("reads a language code from a tag or any case, and nothing from blank", () => {
    expect(m.langCode("en-US")).toBe("en");
    expect(m.langCode(" PT_br ")).toBe("pt");
    expect(m.langCode("")).toBeNull();
    expect(m.langCode(undefined)).toBeNull();
  });
});

describe("sherpaConfig", () => {
  it("builds each model type from the variant's own file names", () => {
    const cfg = (id: string) => JSON.parse(JSON.stringify(m.sherpaConfig(m.nativeEngine(id)!, { provider: "cpu", numThreads: 2 })));
    const dir = (id: string) => m.engineDir(m.nativeEngine(id)!.id);
    expect(cfg("parakeet-0.6b-v2-fp16").modelConfig).toMatchObject({ modelType: "nemo_transducer", transducer: { encoder: join(dir("parakeet-0.6b-v2-fp16"), "encoder.fp16.onnx") } });
    expect(cfg("nemotron").modelConfig.transducer.joiner).toBe(join(dir("nemotron"), "joiner.int8.onnx"));
    expect(cfg("canary-180m-flash-int8").modelConfig.canary).toMatchObject({ srcLang: "en", tgtLang: "en", decoder: join(dir("canary-180m-flash-int8"), "decoder.int8.onnx") });
    expect(cfg("pocket-fp32").model.pocket.lmMain).toBe(join(dir("pocket-fp32"), "lm_main.onnx"));
    expect(cfg("kitten-mini-fp32").model.kitten.model).toBe(join(dir("kitten-mini-fp32"), "model.onnx"));
    expect(cfg("kokoro-multi-v1_0-int8").model.kokoro.lexicon).toBe(["lexicon-us-en.txt", "lexicon-zh.txt"].map((f) => join(dir("kokoro-multi-v1_0-int8"), f)).join(","));
    expect(cfg("kokoro-en-v0_19-int8").model.kokoro.lexicon).toBe("");
    expect(cfg("piper-de_DE-thorsten-high-int8")).toMatchObject({ ruleFsts: "", model: { vits: { lexicon: "", dataDir: join(dir("piper-de_DE-thorsten-high-int8"), "espeak-ng-data") } } });
    expect(cfg("piper-zh_CN-xiao_ya-medium-int8")).toMatchObject({ model: { vits: { dataDir: "", lexicon: join(dir("piper-zh_CN-xiao_ya-medium-int8"), "lexicon.txt") } } });
    expect(cfg("piper-zh_CN-xiao_ya-medium-int8").ruleFsts.split(",")).toHaveLength(3);
    expect(cfg("matcha-en-ljspeech").model.matcha.vocoder).toBe(join(dir("matcha-en-ljspeech"), "vocos-22khz-univ.onnx"));
    expect(cfg("supertonic-3")).toEqual({ dir: dir("supertonic-3"), provider: "cpu", numThreads: 2 });
    expect(cfg("phonon-31m-en")).toEqual({ dir: dir("phonon-31m-en"), provider: "cpu", numThreads: 2 });
    expect(cfg("moss-tts-nano")).toEqual({ dir: dir("moss-tts-nano"), provider: "cpu", numThreads: 2 });
    expect(cfg("addressee-mpnet-multi-int8")).toEqual({ dir: dir("addressee-mpnet-multi-int8"), provider: "cpu", numThreads: 2 });
  });

  it("runs every model type where accel.ts chose, on its thread count", () => {
    for (const e of m.NATIVE_ENGINES) {
      // A speaker embedding model's config is flat: its `model` is the file.
      const cfg = m.sherpaConfig(e, { provider: "coreml", numThreads: 3 }) as { modelConfig?: object; model?: object };
      expect(cfg.modelConfig ?? (e.kind === "speaker" ? cfg : cfg.model) ?? cfg).toMatchObject({ provider: "coreml", numThreads: 3 });
    }
  });
});

describe("engines downloaded before variants existed", () => {
  it("move to their variant's dir once, and never over one already there", () => {
    // Seeded in the old flat layout: the home's move put them under data/ first.
    const models = join(dir, "data", "models");
    expect(existsSync(join(models, "parakeet-0.6b-v2-int8", "tokens.txt"))).toBe(true);
    expect(existsSync(join(models, "parakeet"))).toBe(false);
    expect(existsSync(join(models, "kitten.part"))).toBe(false);
    expect(existsSync(join(models, "pocket", "old.txt"))).toBe(true);
    expect(existsSync(join(models, "pocket-int8", "new.txt"))).toBe(true);
  });
});

describe("install state", () => {
  it("is installed only when every expected file exists", () => {
    const e = m.nativeEngine("moonshine")!;
    expect(m.engineInstalled(e)).toBe(false);
    expect(m.engineDiskBytes(e.id)).toBe(0);
    for (const f of e.files.slice(1)) { const p = join(m.engineDir(e.id), f); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, "xx"); }
    expect(m.engineInstalled(e)).toBe(false);
    writeFileSync(join(m.engineDir(e.id), e.files[0]!), "xx");
    expect(m.engineInstalled(e)).toBe(true);
    expect(m.engineDiskBytes(e.id)).toBe(2 * e.files.length);
    rmSync(m.engineDir(e.id), { recursive: true });
  });
});

describe("downloadEngine", () => {
  const e = () => m.nativeEngine("kitten")!;
  const leftovers = () => [m.engineDir(e().id), `${m.engineDir(e().id)}.part`].filter(existsSync);

  it("fails cleanly on an HTTP error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 404 })));
    await expect(m.downloadEngine(e(), () => {}, new AbortController().signal)).rejects.toThrow("HTTP 404");
    expect(leftovers()).toEqual([]);
  });

  it("fails cleanly when offline", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(m.downloadEngine(e(), () => {}, new AbortController().signal)).rejects.toThrow("fetch failed");
    expect(leftovers()).toEqual([]);
  });

  it("clears a stale .part from a killed download and fails cleanly on a corrupt archive", async () => {
    mkdirSync(`${m.engineDir(e().id)}.part`, { recursive: true });
    writeFileSync(join(`${m.engineDir(e().id)}.part`, "stale"), "x");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 4]))));
    let bytes = 0;
    await expect(m.downloadEngine(e(), (n) => { bytes += n; }, new AbortController().signal)).rejects.toThrow();
    expect(bytes).toBe(4);
    expect(leftovers()).toEqual([]);
  });

  it("saves a bare .onnx as it is, without unpacking", async () => {
    const f = m.nativeEngine("speaker-campplus-zh-en")!;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(url.split("/").pop())));
    await m.downloadEngine(f, () => {}, new AbortController().signal);
    expect(m.engineInstalled(f)).toBe(true);
    expect(readFileSync(join(m.engineDir(f.id), f.files[0]!), "utf8")).toBe(f.files[0]);
  });
});

describe("downloadEngine, file by file", () => {
  const e = () => m.nativeEngine("supertonic-3")!;

  it("fetches every file of a variant without an archive from its pinned revision, then moves them into place", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { urls.push(url); return new Response(new Uint8Array([1, 2, 3])); }));
    let bytes = 0;
    await m.downloadEngine(e(), (n) => { bytes += n; }, new AbortController().signal);
    expect(urls).toEqual(e().files.map((f) => `${e().url}/${f}`));
    expect(bytes).toBe(3 * e().files.length);
    expect(m.engineInstalled(e())).toBe(true);
    expect(existsSync(`${m.engineDir(e().id)}.part`)).toBe(false);
    rmSync(m.engineDir(e().id), { recursive: true });
  });

  it("leaves nothing behind when one file fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("vocoder.onnx") ? new Response("", { status: 503 }) : new Response(new Uint8Array([1])))));
    await expect(m.downloadEngine(e(), () => {}, new AbortController().signal)).rejects.toThrow("HTTP 503");
    expect([m.engineDir(e().id), `${m.engineDir(e().id)}.part`].filter(existsSync)).toEqual([]);
  });
});

describe("MOSS-TTS-Nano", () => {
  const e = () => m.nativeEngine("moss-tts-nano")!;

  it("runs on onnxruntime, and every file the runtime reads is one it downloads", async () => {
    const { MOSS_FILES } = await import("@openlive/shared/speech/moss");
    expect(m.onOrt(e())).toBe(true);
    expect(e().files).toEqual(expect.arrayContaining(Object.values(MOSS_FILES)));
    expect(e().files.filter((f) => f.endsWith(".onnx") || f.endsWith(".data")).length).toBe(9);
    expect(new Set(e().files).size).toBe(e().files.length);
  });

  it("speaks the languages it has a voice for, and every voice is one the model's manifest knows or a clip the app ships", () => {
    expect(e().languages).toEqual([...new Set(e().voices!.map((v) => v.lang))]);
    expect(e().languages).toEqual(["en", "zh"]);
    expect(e().voices).toHaveLength(7);
    for (const v of e().voices!) {
      expect(v.lang).toBeTruthy();
      if (v.bundled) expect(existsSync(join(m.bundledVoicesDir(), v.bundled)), v.bundled).toBe(true);
    }
    for (const left of ["Trump", "Xiaoyu", "Soyo", "Saki", "Arisa"]) expect(e().voices!.map((v) => v.id)).not.toContain(left);
  });

  it("finds a bundled clip in services/agent/voices in dev and beside agent.mjs when packaged", () => {
    expect(m.bundledVoicesDir()).toMatch(/services[\\/]agent[\\/]voices[\\/]$/);
    const agent = join(tmpdir(), "resources", "agent");
    expect(m.bundledVoicesDir(pathToFileURL(join(agent, "agent.mjs")).href).replace(/[\\/]$/, "")).toBe(join(agent, "voices"));
  });

  it("takes the codec's files from the codec repo, both pinned, and the size is their sum", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { urls.push(url); return new Response(new Uint8Array([1])); }));
    await m.downloadEngine(e(), () => {}, new AbortController().signal);
    const tts = "https://huggingface.co/OpenMOSS-Team/MOSS-TTS-Nano-100M-ONNX/resolve/1a901c370ea95b087bb36ed0b6e227c51c9801ef";
    const codec = "https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX/resolve/ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae";
    expect(urls).toEqual(e().files.map((f) => (f.startsWith("codec/") ? `${codec}/${f.slice(6)}` : `${tts}/${f}`)));
    expect(urls).toContain(`${tts}/tokenizer.model`);
    expect(urls).toContain(`${codec}/moss_audio_tokenizer_decode_step.onnx`);
    expect(m.engineInstalled(e())).toBe(true);
    expect(e().sizeBytes).toBe(762_406_695);
    rmSync(m.engineDir(e().id), { recursive: true });
  });
});

describe("speakable", () => {
  it("drops emoji and code symbols the native voices would read out by name", () => {
    expect(m.speakable("Nice work 🎉 that fixed it ✅ and 👍🏽 👨‍👩‍👧 🇺🇸 1️⃣")).toBe("Nice work that fixed it and 1");
    expect(m.speakable("Run const x = a => b; then if (x != null) { y++ } done.")).toBe("Run const x = a b; then if (x null) y++ done.");
    expect(m.speakable("my_file `code` <tag> a|b c\\d x^2 ~ok *bold* [1]")).toBe("my file code tag a b c d x 2 ok bold 1");
  });

  it("keeps prose, numbers and the symbols that read naturally", () => {
    const prose = "It costs $5.99, about 50% & more: 2 + 2 = 4, email me @user. Wow! Café naïve, v0.2.4 (really)?";
    expect(m.speakable(prose)).toBe(prose);
    expect(m.speakable("🎉 ✅")).toBe("");
  });
});
