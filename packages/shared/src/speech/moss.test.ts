import { describe, expect, test } from "vitest";
import { Moss, resample, splitText, MOSS_FILES, type MossOrt } from "./moss";
import { spModel } from "./sentencepiece.fixture";

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

describe("splitText", () => {
  test("keeps a text that fits whole, as it was written", () => {
    expect(splitText("  hello there  ", words)).toEqual(["hello there"]);
    expect(splitText("one two three. four five six", words, 100)).toEqual(["one two three. four five six"]);
    expect(splitText("   ", words)).toEqual([]);
  });

  test("packs whole sentences into chunks of at most `max` tokens, capitalizing and closing the text first", () => {
    expect(splitText("one two three. four five six", words, 4)).toEqual(["One two three.", "four five six."]);
    expect(splitText("A b. C d. E f.", words, 4)).toEqual(["A b. C d.", "E f."]);
  });

  test("joins Chinese and Japanese sentences with no space, and ends them with a full stop", () => {
    const chars = (t: string) => Array.from(t).length;
    expect(splitText("你好。再见。谢谢。", chars, 6)).toEqual(["你好。再见。", "谢谢。"]);
    expect(splitText("你好。再见。谢谢", chars, 3)).toEqual(["你好。", "再见。", "谢谢。"]);
  });

  test("cuts a sentence over the budget at its clauses, then at a space", () => {
    expect(splitText("one two three, four five six, seven eight", words, 3)).toEqual(["One two three,", "four five six,", "seven eight."]);
    expect(splitText("alpha beta gamma delta epsilon zeta", words, 2)).toEqual(["Alpha beta", "gamma delta", "epsilon zeta."]);
  });

  test("an Arabic question mark ends a sentence", () => {
    expect(splitText("مرحبا بك؟ كيف حالك؟", words, 2)).toEqual(["مرحبا بك؟", "كيف حالك؟"]);
  });
});

describe("resample", () => {
  const tone = (hz: number, rate: number, seconds: number) => Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
  const worst = (got: Float32Array, want: Float32Array, margin: number) => Math.max(...Array.from(got.subarray(margin, got.length - margin), (v, i) => Math.abs(v - want[margin + i]!)));
  const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

  test("returns the same samples at the same rate", () => {
    const x = tone(440, 8000, 1);
    expect(resample(x, 8000, 8000)).toBe(x);
  });

  test("a tone keeps its pitch and level going up", () => {
    const up = resample(tone(440, 24000, 1), 24000, 48000);
    expect(up.length).toBe(48000);
    expect(worst(up, tone(440, 48000, 1), 1000)).toBeLessThan(0.01);
  });

  test("a tone keeps its pitch going down, one past the new Nyquist is gone, and the length is the ratio's", () => {
    const down = resample(tone(440, 48000, 1), 48000, 16000);
    expect(down.length).toBe(16000);
    expect(worst(down, tone(440, 16000, 1), 1000)).toBeLessThan(0.02);
    expect(rms(resample(tone(12000, 48000, 1), 48000, 16000))).toBeLessThan(0.02);
  });

  test("a constant stays constant, edges included, and nothing in gives nothing out", () => {
    const flat = resample(new Float32Array(100).fill(0.5), 16000, 48000);
    expect(Math.max(...flat.map((v) => Math.abs(v - 0.5)))).toBeLessThan(1e-5);
    expect(resample(new Float32Array(0), 16000, 48000).length).toBe(0);
  });
});

// ── a fake onnxruntime ───────────────────────────────────────────────────────
// Two codes a frame over a codebook of 4; frames come out as [n, n + 1], three of them, then the stop.
class T {
  disposed = false;
  constructor(readonly type: string, readonly data: any, readonly dims: readonly number[]) {}
  dispose() { this.disposed = true; }
}
type Feeds = Record<string, T>;
const tokenizer = spModel([["<unk>", 0, 2], ["▁", 0], ["h", 0], ["i", 0], [".", 0], ["▁h", -1], ["▁hi", -2], ["hi", -2]]);
const codecMeta = {
  files: { encode: "enc.onnx", decode_step: "dec.onnx" },
  codec_config: { sample_rate: 48000, channels: 2, num_quantizers: 2 },
  streaming_decode: {
    transformer_offsets: [{ input_name: "to", output_name: "to_out", shape: [1] }],
    attention_caches: [{
      offset_input_name: "ao", offset_output_name: "ao_out", cached_keys_input_name: "k", cached_keys_output_name: "k_out", cached_values_input_name: "v",
      cached_values_output_name: "v_out", cached_positions_input_name: "p", cached_positions_output_name: "p_out", offset_shape: [1], cache_shape: [1, 1, 2, 2], positions_shape: [1, 2],
    }],
  },
};
const meta = {
  files: { prefill: "p.onnx", decode_step: "d.onnx", local_fixed_sampled_frame: "f.onnx" },
  onnx: { prefill_output_names: ["global_hidden", "present_key_0", "present_value_0"], decode_output_names: ["global_hidden", "present_key_0", "present_value_0"] },
};
const manifest = {
  tts_config: { n_vq: 2, audio_pad_token_id: 99, audio_start_token_id: 6, audio_end_token_id: 7, audio_user_slot_token_id: 8, audio_assistant_slot_token_id: 9, audio_codebook_sizes: [4, 4] },
  prompt_templates: { user_prompt_prefix_token_ids: [11], user_prompt_after_reference_token_ids: [12, 13], assistant_prompt_prefix_token_ids: [14] },
  generation_defaults: { max_new_frames: 5 },
  builtin_voices: [{ voice: "V", prompt_audio_codes: [[1, 2], [3, 0]] }],
};

function rig(opts: { frames?: number; max?: number; random?: () => number } = {}) {
  type Outs = Record<string, T>;
  const made: T[] = [];
  const log = { prefill: [] as Feeds[], decode: [] as Feeds[], frame: [] as Array<{ feeds: Feeds; seen: number[] }>, codec: [] as Feeds[], encode: [] as Feeds[], prefillOut: [] as Outs[], decodeOut: [] as Outs[], codecOut: [] as Outs[] };
  const out = (type: string, data: any, dims: number[]) => { const t = new T(type, data, dims); made.push(t); return t; };
  let left = 0, created = 0;
  const options: Record<string, object | undefined> = {};
  const sessions: Record<string, { run(f: Feeds): Promise<Feeds> }> = {
    "p.onnx": { async run(f) {
      log.prefill.push(f); left = opts.frames ?? 3;
      const n = f.input_ids!.dims[1]!;
      const o = { global_hidden: out("float32", Float32Array.from({ length: n * 3 }, (_, i) => i), [1, n, 3]), present_key_0: out("float32", [1], [1, n]), present_value_0: out("float32", [2], [1, n]) };
      log.prefillOut.push(o);
      return o;
    } },
    "d.onnx": { async run(f) {
      log.decode.push(f);
      const o = { global_hidden: out("float32", Float32Array.of(0, 0, log.decode.length), [1, 1, 3]), present_key_0: out("float32", [log.decode.length], [1, 1]), present_value_0: out("float32", [0], [1, 1]) };
      log.decodeOut.push(o);
      return o;
    } },
    "f.onnx": { async run(f) {
      log.frame.push({ feeds: f, seen: Array.from(f.repetition_seen_mask!.data as Int32Array) });
      const n = log.frame.length, go = left-- > 0;
      return { should_continue: out("int32", Int32Array.of(go ? 1 : 0), [1]), frame_token_ids: out("int64", BigInt64Array.of(BigInt(n % 4), BigInt((n + 1) % 4)), [2]) };
    } },
    "codec/dec.onnx": { async run(f) {
      log.codec.push(f);
      const n = f.audio_codes!.dims[1]! * 4, audio = new Float32Array(2 * n);
      audio.fill(1, 0, n); audio.fill(3, n);
      const o = {
        audio: out("float32", audio, [1, 2, n]), audio_lengths: out("int32", Int32Array.of(n), [1]),
        to_out: out("int32", [1], [1]), ao_out: out("int32", [1], [1]), k_out: out("float32", [1], [1]), v_out: out("float32", [1], [1]), p_out: out("int32", [1], [1]),
      };
      log.codecOut.push(o);
      return o;
    } },
    "codec/enc.onnx": { async run(f) {
      log.encode.push(f);
      return { audio_codes: out("int64", BigInt64Array.from([5, 6, 7, 8, 9, 10, 11, 12, 13, 14], BigInt), [1, 5, 2]), audio_code_lengths: out("int32", Int32Array.of(3), [1]) };
    } },
  };
  const ort = { Tensor: T, InferenceSession: { create: async (model: string, o?: object) => { created++; options[model] = o; return sessions[model]!; } } } as unknown as MossOrt;
  const json: Record<string, unknown> = { [MOSS_FILES.meta]: meta, [MOSS_FILES.manifest]: { ...manifest, generation_defaults: { max_new_frames: opts.max ?? 5 } }, [MOSS_FILES.codecMeta]: codecMeta };
  const files = { json: async (f: string) => json[f], bytes: async () => tokenizer, model: async (f: string) => f };
  return { made, log, options, created: () => created, load: () => Moss.load(ort, files, { threads: 2 }, opts.random) };
}

describe("Moss", () => {
  test("loads the four graphs of a render, and the encoder only when a voice is encoded", async () => {
    const r = rig();
    const moss = await r.load();
    expect(r.created()).toBe(4);
    expect(moss.sampleRate).toBe(48000);
    await moss.encodeVoice(new Float32Array(800), 8000);
    await moss.encodeVoice(new Float32Array(800), 8000);
    expect(r.created()).toBe(5);
  });

  test("turns weight prepacking off for prefill alone, which decode_step prepacks its own copy of", async () => {
    const r = rig();
    await r.load();
    expect(r.options["p.onnx"]).toEqual({ threads: 2, extra: { session: { disable_prepacking: "1" } } });
    for (const f of ["d.onnx", "f.onnx", "codec/dec.onnx"]) expect(r.options[f]).toEqual({ threads: 2 });
  });

  test("prompts with the voice's codes between the text rows, then one decode_step per frame, and stops where the graph says", async () => {
    const r = rig();
    const moss = await r.load();
    const pcm: Float32Array[] = [];
    await moss.speak("hi", await moss.voice("V"), (c) => pcm.push(c));

    // "hi" is one token (▁hi, id 6): 1 + 1 head rows, 2 voice rows, then 1 + 2 + 1 + 1 + 1 tail rows.
    const ids = r.log.prefill[0]!.input_ids!;
    expect(ids.dims).toEqual([1, 10, 3]);
    expect(Array.from(ids.data as Int32Array)).toEqual([
      11, 99, 99, 6, 99, 99, // the prefix, audio start
      8, 1, 2, 8, 3, 0, // the voice, a row a frame
      7, 99, 99, 12, 99, 99, 13, 99, 99, 6, 99, 99, 14, 99, 99, 6, 99, 99, // audio end, the template, the text, the assistant prefix, audio start
    ]);
    expect(r.log.prefill[0]!.attention_mask!.dims).toEqual([1, 10]);

    expect(r.log.frame).toHaveLength(4);
    expect(r.log.frame[0]!.feeds.global_hidden!.dims).toEqual([1, 3]);
    expect(Array.from(r.log.frame[0]!.feeds.global_hidden!.data as Float32Array)).toEqual([27, 28, 29]); // the last row of the prefill
    expect(r.log.frame[0]!.feeds.repetition_seen_mask!.dims).toEqual([1, 2, 4]);
    expect(r.log.frame.map((f) => f.seen.filter(Boolean).length)).toEqual([0, 2, 4, 6]); // each frame's codes, one per channel
    expect(r.log.frame[1]!.seen).toEqual([0, 1, 0, 0, 0, 0, 1, 0]); // frame 1 was [1, 2]

    // Each decode_step takes the frame as a row after the assistant slot, the length so far, and the K and V it gave last.
    expect(r.log.decode).toHaveLength(3);
    expect(r.log.decode.map((d) => Array.from(d.input_ids!.data as Int32Array))).toEqual([[9, 1, 2], [9, 2, 3], [9, 3, 0]]);
    expect(r.log.decode.map((d) => Array.from(d.past_valid_lengths!.data as Int32Array))).toEqual([[10], [11], [12]]);
    expect(r.log.decode[0]!.past_key_0).toBe(r.log.prefillOut[0]!.present_key_0);
    expect(r.log.decode[1]!.past_key_0).toBe(r.log.decodeOut[0]!.present_key_0);
    expect(r.log.decode[2]!.past_value_0).toBe(r.log.decodeOut[1]!.present_value_0);

    // Three frames, one codec step each; both channels averaged to mono.
    expect(r.log.codec.map((c) => c.audio_codes!.dims)).toEqual([[1, 1, 2], [1, 1, 2], [1, 1, 2]]);
    expect(pcm.map((c) => c.length)).toEqual([4, 4, 4]);
    expect(Array.from(pcm[0]!)).toEqual([2, 2, 2, 2]);
  });

  test("starts the codec from zeroed state and carries each call's state into the next", async () => {
    const r = rig();
    const moss = await r.load();
    await moss.speak("hi", await moss.voice("V"), () => {});
    const [first, second] = r.log.codec;
    expect(Array.from(first!.p!.data as Int32Array)).toEqual([-1, -1]);
    expect(first!.k!.dims).toEqual([1, 1, 2, 2]);
    expect(second!.k).toBe(r.log.codecOut[0]!.k_out);
    expect(second!.to).toBe(r.log.codecOut[0]!.to_out);
    expect(second!.ao).not.toBe(first!.ao);
  });

  test("clamps the draws it hands the sampler to just under 1", async () => {
    const r = rig({ random: () => 1 });
    const moss = await r.load();
    await moss.speak("hi", await moss.voice("V"), () => {});
    for (const { feeds } of r.log.frame) {
      expect(Array.from(feeds.assistant_random_u!.data as Float32Array)).toEqual([Math.fround(0.99999994)]);
      expect(feeds.audio_random_u!.dims).toEqual([1, 2]);
    }
  });

  test("stops at max_new_frames when the graph never does", async () => {
    const r = rig({ frames: 99, max: 5 });
    const moss = await r.load();
    await moss.speak("hi", await moss.voice("V"), () => {});
    expect(r.log.frame).toHaveLength(5);
  });

  test("stops between frames once cancelled, with nothing decoded after and every tensor released", async () => {
    const r = rig({ frames: 99 });
    const moss = await r.load();
    const pcm: Float32Array[] = [];
    await moss.speak("hi", await moss.voice("V"), (c) => pcm.push(c), () => r.log.frame.length >= 2);
    expect(r.log.frame).toHaveLength(2);
    expect(r.log.decode).toHaveLength(1);
    expect(r.made.filter((t) => !t.disposed)).toEqual([]);
  });

  test("releases every tensor the graphs returned", async () => {
    const r = rig();
    const moss = await r.load();
    await moss.speak("hi", await moss.voice("V"), () => {});
    expect(r.made.length).toBeGreaterThan(20);
    expect(r.made.filter((t) => !t.disposed)).toEqual([]);
  });

  test("renders a long text a chunk at a time, a pause between, each on a fresh codec", async () => {
    const r = rig();
    const moss = await r.load();
    const pcm: Float32Array[] = [];
    await moss.speak("Hi. ".repeat(60), await moss.voice("V"), (c) => pcm.push(c));
    expect(r.log.prefill.length).toBeGreaterThan(1);
    const pauses = pcm.filter((c) => c.length > 100);
    expect(pauses).toHaveLength(r.log.prefill.length - 1);
    expect(pauses.every((c) => c.length === Math.round(48000 * 0.24) && c.every((v) => v === 0))).toBe(true);
    expect(r.log.codec.filter((c) => c.p!.data.every((v: number) => v === -1))).toHaveLength(r.log.prefill.length); // a stream's first call starts from the zeroed state
  });

  test("an empty request renders nothing", async () => {
    const r = rig();
    const moss = await r.load();
    await moss.speak("   ", await moss.voice("V"), () => { throw new Error("no audio expected"); });
    expect(r.log.prefill).toEqual([]);
  });

  test("a voice is a manifest prompt or what its loader makes, made once", async () => {
    const moss = await rig().load();
    const own = await moss.voice("V");
    expect(own).toEqual({ frames: 2, codes: Int32Array.of(1, 2, 3, 0) });
    await expect(moss.voice("ar-1")).rejects.toThrow("unknown voice ar-1");
    let loads = 0;
    const clip = { frames: 1, codes: Int32Array.of(4, 5) };
    const load = async () => { loads++; return clip; };
    expect(await moss.voice("ar-1", load)).toBe(clip);
    expect(await moss.voice("ar-1", load)).toBe(clip);
    expect(loads).toBe(1);
    await expect(moss.voice("bad", async () => { throw new Error("no clip"); })).rejects.toThrow("no clip");
    expect(await moss.voice("bad", load)).toBe(clip); // a failure is not remembered
  });

  test("encodes a clip at 48 kHz, both channels the same, cut at 20 s, and reads the codes the encoder gives", async () => {
    const r = rig();
    const moss = await r.load();
    const voice = await moss.encodeVoice(new Float32Array(48000 * 25).fill(0.25), 48000);
    const feeds = r.log.encode[0]!;
    expect(feeds.waveform!.dims).toEqual([1, 2, 48000 * 20]);
    const wave = feeds.waveform!.data as Float32Array;
    expect(wave.subarray(0, 48000 * 20)).toEqual(wave.subarray(48000 * 20));
    expect(Array.from(feeds.input_lengths!.data as Int32Array)).toEqual([48000 * 20]);
    expect(voice).toEqual({ frames: 3, codes: Int32Array.of(5, 6, 7, 8, 9, 10) });
    await expect(moss.encodeVoice(new Float32Array(0), 8000)).rejects.toThrow("empty");
  });
});
