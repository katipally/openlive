import { expect, test } from "vitest";
import { PHONON_DEFAULT_VOICE, PHONON_VARIANTS, PHONON_VOICES, Phonon, phononEncoder, splitText, type Ort, type PhononVariant } from "./phonon";
import { KEEP_S } from "./trim";

const FRAME = 1920;

/** A stand-in ONNX Runtime that records every graph run, and every tensor made so a test can
 *  check each was freed. The flow graph "generates" 8 frames a call and puts the end-of-speech
 *  logit over the threshold at `eos` = [call, index]; the decoder returns a constant 0.5. */
function fakeOrt(eos?: [call: number, index: number], kvData: () => ArrayBufferView = () => new Float32Array(0)) {
  const made: Array<{ type: string; data: unknown; dims: readonly number[]; disposed: boolean }> = [];
  const flowFeeds: Array<Record<string, (typeof made)[number]>> = [];
  const decoded: number[] = [];
  const created: string[] = [];
  class Tensor {
    disposed = false;
    constructor(readonly type: string, readonly data: unknown, readonly dims: readonly number[]) { made.push(this); }
    dispose() { this.disposed = true; }
  }
  const out = (type: string, data: unknown, dims: number[]) => new Tensor(type, data, dims);
  const flow = {
    async run(feeds: Record<string, Tensor>) {
      const call = flowFeeds.length;
      flowFeeds.push(feeds);
      const frames = (call + 1) * 8;
      const kv = feeds["past_key_values.0.key"]!.type;
      const result: Record<string, Tensor> = {
        audio_latents: out("float32", new Float32Array(frames * 32), [1, frames, 32]),
        eos_logits: out("float32", Float32Array.from({ length: 8 }, (_, i) => (eos?.[0] === call && eos[1] === i ? 5 : 0)), [1, 8]),
        "present.audio_latents": out("float32", new Float32Array(frames * 32), [1, frames, 32]),
      };
      for (let i = 0; i < 6; i++) for (const k of ["key", "value"]) result[`present.${i}.${k}`] = out(kv, kvData(), [1, 8, frames, 64]);
      return result;
    },
  };
  const decoder = {
    async run(feeds: Record<string, Tensor>) {
      const n = feeds.audio_latents!.dims[1]!;
      decoded.push(n);
      expect((feeds.num_frames!.data as BigInt64Array)[0]).toBe(BigInt(n));
      return { audio_values: out("float32", new Float32Array(n * FRAME).fill(0.5), [1, 1, n * FRAME]), audio_lengths: out("int64", BigInt64Array.of(BigInt(n * FRAME)), [1]) };
    },
  };
  const ort = {
    Tensor,
    InferenceSession: { create: async (model: string) => { created.push(model); return model.includes("mimi") ? decoder : flow; } },
  } as unknown as Ort;
  return { ort, made, flowFeeds, decoded, created };
}

const voiceFile = (frames = 125) => {
  const raw = new Float32Array(512 * frames);
  for (let c = 0; c < 512; c++) for (let f = 0; f < frames; f++) raw[c * frames + f] = c * 1000 + f;
  return new Uint8Array(raw.buffer);
};
const words = (text: string) => text.split(" ").map((_, i) => 10 + i);

async function load(variant: PhononVariant = "cpu", eos?: [number, number], voice = voiceFile()) {
  const fake = fakeOrt(eos);
  const phonon = await Phonon.load(fake.ort, { model: async (f) => f, bytes: async () => voice }, words, variant, {});
  return { ...fake, phonon };
}
const collect = async (it: AsyncIterable<Float32Array>) => { const out: Float32Array[] = []; for await (const p of it) out.push(p); return out; };
const SIX = "one two three four five six";

test("a flow model stops at the end-of-speech frame plus one and plays as 1, 2, 4 frames", async () => {
  const { phonon, flowFeeds, decoded } = await load("cpu", [0, 5]);
  const sizes = (await collect(phonon.speak(SIX, "harper"))).map((p) => p.length / FRAME);
  expect(sizes).toEqual([1, 2, 4]); // stops at frame 5 + 1 kept after + 1 itself = 7
  expect(flowFeeds).toHaveLength(1);
  expect(decoded).toEqual([1, 3, 7]);
});

test("later blocks play 8 frames at a time, the last as many as are left, each decoded with its context", async () => {
  const { phonon, flowFeeds, decoded } = await load("cpu", [2, 2]);
  const sizes = (await collect(phonon.speak(SIX, "harper"))).map((p) => p.length / FRAME);
  expect(sizes).toEqual([1, 2, 4, 8, 5]); // stops at 16 + 2 + 1 + 1 = 20
  expect(flowFeeds).toHaveLength(3);
  expect(decoded).toEqual([1, 3, 7, 15, 20]);
});

test("a decode looks back 32 frames and no further", async () => {
  const { phonon, decoded } = await load("cpu", [5, 0]); // stops at 40 + 0 + 1 + 1 = 42
  await collect(phonon.speak(SIX, "harper"));
  expect(decoded).toEqual([1, 3, 7, 15, 23, 31, 39, 35]); // the 8 frames after 31 would reach back before 0; the last 3 after 39 are 32 + 3
});

test("a short text keeps three frames after the end of speech, a longer one keeps one", async () => {
  const short = await load("cpu", [0, 1]);
  const a = (await collect(short.phonon.speak("one two three", "harper"))).reduce((n, p) => n + p.length, 0) / FRAME;
  const long = await load("cpu", [0, 1]);
  const b = (await collect(long.phonon.speak(SIX, "harper"))).reduce((n, p) => n + p.length, 0) / FRAME;
  expect([a, b]).toEqual([1 + 1 + 3, 1 + 1 + 1]);
});

test("the first call carries the voice, the text and the block, the next ones only the block, with positions that continue", async () => {
  const { phonon, flowFeeds } = await load("cpu", [1, 0]);
  await collect(phonon.speak(SIX, "harper"));
  const [first, second] = flowFeeds;
  expect(first!.input_ids!.dims).toEqual([1, 6]);
  expect(first!.audio_prompt_latents!.dims).toEqual([1, 125, 512]);
  const step = 8 + 125 + 6;
  expect(first!.attention_mask!.dims).toEqual([1, step]);
  expect((first!.position_ids!.data as BigInt64Array)[step - 1]).toBe(BigInt(step - 1));
  expect(second!.input_ids!.dims).toEqual([1, 0]);
  expect(second!.audio_prompt_latents!.dims).toEqual([1, 0, 512]);
  expect(second!.attention_mask!.dims).toEqual([1, step + 8]);
  expect((second!.position_ids!.data as BigInt64Array)[0]).toBe(BigInt(step));
  expect(second!.noise!.dims).toEqual([1, 8, 32]);
  expect(second!["past_key_values.0.key"]!.dims).toEqual([1, 8, 8, 64]); // the first call's present, fed back
});

test("every tensor made is freed, but the voice's, on a whole speech and on one stopped part way", async () => {
  const whole = await load("cpu", [2, 2]);
  await collect(whole.phonon.speak(SIX, "harper"));
  expect(whole.made.filter((t) => !t.disposed)).toHaveLength(1); // the voice, kept for the next sentence
  const cut = await load("cpu", [2, 2]);
  let stop = false;
  const heard: number[] = [];
  for await (const p of cut.phonon.speak(SIX, "harper", () => stop)) { heard.push(p.length); if (heard.length === 4) stop = true; }
  expect(heard).toHaveLength(4);
  expect(cut.flowFeeds).toHaveLength(2); // the third block never ran
  expect(cut.made.filter((t) => !t.disposed)).toHaveLength(1);
});

test("a speech stopped before it starts runs nothing", async () => {
  const { phonon, flowFeeds, decoded } = await load();
  expect(await collect(phonon.speak(SIX, "harper", () => true))).toEqual([]);
  expect([flowFeeds.length, decoded.length]).toEqual([0, 0]);
});

test("a voice is read as [frames, 512] from the [512, frames] file, once", async () => {
  const { phonon, flowFeeds } = await load("cpu", [0, 0], voiceFile(2));
  await collect(phonon.speak(SIX, "harper"));
  await collect(phonon.speak(SIX, "harper"));
  const voice = flowFeeds[0]!.audio_prompt_latents!;
  expect(voice.dims).toEqual([1, 2, 512]);
  const rows = voice.data as Float32Array;
  expect([rows[3], rows[512 + 3]]).toEqual([3000, 3001]); // channel 3 of frame 0 and of frame 1
  expect(flowFeeds[1]!.audio_prompt_latents).toBe(voice);
});

test("an unknown voice or a file that is not [512, frames] float32 is refused", async () => {
  await expect((await load()).phonon.speak("Hi.", "nobody").next()).rejects.toThrow("unknown Phonon voice");
  const odd = await load("cpu", undefined, new Uint8Array(4 * 100));
  await expect(odd.phonon.speak("Hi.", "harper").next()).rejects.toThrow("[512, frames]");
});

test("the flow model and its key/value dtype follow where it runs; the decoder is the same", async () => {
  for (const variant of ["cpu", "gpu"] as const) {
    const { phonon, created, flowFeeds } = await load(variant, [0, 0]);
    await collect(phonon.speak(SIX, "harper"));
    expect(created).toEqual([PHONON_VARIANTS[variant].flow, "onnx/mimi_decoder.onnx"]);
    expect(flowFeeds[0]!["past_key_values.3.value"]!.type).toBe(PHONON_VARIANTS[variant].kv);
    expect(flowFeeds[0]!["past_key_values.audio_latents"]!.type).toBe("float32");
  }
  expect([PHONON_VARIANTS.cpu.kv, PHONON_VARIANTS.gpu.kv]).toEqual(["float32", "float16"]);
});

test("a half-precision cache goes back in as a Uint16Array over the same bytes, a float32 one untouched", async () => {
  // Node 24 hands fp16 out as a Float16Array, which onnxruntime-node 1.31 reads as 0 bytes.
  const Half: typeof Uint16Array = (globalThis as { Float16Array?: never }).Float16Array ?? class extends Uint16Array {};
  const made: ArrayBufferView[] = [];
  const fake = fakeOrt([1, 0], () => { const h = new Half(8); made.push(h); return h; });
  const phonon = await Phonon.load(fake.ort, { model: async (f) => f, bytes: async () => voiceFile() }, words, "gpu", {});
  await collect(phonon.speak(SIX, "harper"));
  const past = fake.flowFeeds[1]!["past_key_values.0.key"]! as unknown as { type: string; data: Uint16Array; cpuData: Uint16Array };
  expect(past.type).toBe("float16");
  expect(past.data.constructor).toBe(Uint16Array);
  expect(past.data.buffer).toBe(made[0]!.buffer);
  expect(past.cpuData).toBe(past.data);

  const cpu = fakeOrt([1, 0], () => new Float32Array(8));
  await collect((await Phonon.load(cpu.ort, { model: async (f) => f, bytes: async () => voiceFile() }, words, "cpu", {})).speak(SIX, "harper"));
  expect(cpu.flowFeeds[1]!["past_key_values.0.key"]!.data).toBeInstanceOf(Float32Array);
});

test("a long text is spoken chunk by chunk, each from a fresh cache", async () => {
  const { phonon, flowFeeds } = await load("cpu", [0, 0]);
  const sentence = `${Array(30).fill("a").join(" ")}.`;
  await collect(phonon.speak(`${sentence} ${sentence}`, "harper")); // 60 tokens: two chunks
  expect(flowFeeds[0]!.input_ids!.dims).toEqual([1, 30]);
  expect(flowFeeds[1]!.input_ids!.dims).toEqual([1, 30]);
  expect(flowFeeds[1]!.attention_mask!.dims).toEqual([1, 8 + 125 + 30]);
  expect(flowFeeds[1]!["past_key_values.0.key"]!.dims).toEqual([1, 8, 0, 64]);
});

test("splitText: whole sentences up to the token cap, a long sentence at its clause ends, a long clause whole", () => {
  const count = (s: string) => s.split(" ").length;
  expect(splitText("A b. C d! E f?", count, 6)).toEqual(["A b. C d! E f?"]);
  expect(splitText("A b c. D e f. G h i.", count, 6)).toEqual(["A b c. D e f.", "G h i."]);
  expect(splitText("A b c d e f g, h i j k l m n.", count, 8)).toEqual(["A b c d e f g,", "h i j k l m n."]);
  expect(splitText("A b c d e f g h i j", count, 4)).toEqual(["A b c d e f g h i j"]);
  expect(splitText("It costs 3.50 today.", count, 50)).toEqual(["It costs 3.50 today."]);
  expect(splitText("  ", count)).toEqual([]);
});

test("phononEncoder: a piece the vocabulary lacks becomes its byte tokens, one it has stays", () => {
  const vocab = new Map([["H", 0], ["<0xC3>", 1], ["<0xA9>", 2]]);
  const model = { tokens_to_ids: vocab, encode: (pieces: string[]) => pieces };
  const encode = phononEncoder({ model, encode: (text) => ({ ids: model.encode([...text]).map((p) => vocab.get(p) ?? 99) }) });
  expect(encode("Hé")).toEqual([0, 1, 2]);
  expect(encode("☃")).toEqual([99]); // no byte tokens for it either: left as it was, unknown
});

test("the default voice is one of the curated twelve, each a 256,000-byte file of the pinned repo", () => {
  expect(PHONON_VOICES).toHaveLength(12);
  expect(PHONON_VOICES.some((v) => v.id === PHONON_DEFAULT_VOICE)).toBe(true);
  expect(new Set(PHONON_VOICES.map((v) => v.file)).size).toBe(12);
  expect(PHONON_VOICES.every((v) => /^voices\/[\w-]{16}\.bin$/.test(v.file))).toBe(true);
});

test("Phonon is trimmed as Supertonic is", () => {
  expect(KEEP_S.phonon).toEqual(KEEP_S.supertonic);
});
