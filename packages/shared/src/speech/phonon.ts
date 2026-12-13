// Phonon 31M English (Gradium, Apache-2.0): a causal transformer that reads a
// voice's precomputed latents, then the text, and emits eight 32-dim latents
// (80 ms each) per call plus an end-of-speech logit for each; a stateless Mimi
// decoder turns latents into 24 kHz audio. Runs on onnxruntime-node in the
// agent (native-worker.ts) and takes the same ONNX Runtime surface the browser
// has. Graphs and voices: onnx-community/phonon-31m-en-ONNX at PHONON_REVISION,
// ported from the Transformers.js generate() of that export (huggingface/transformers.js
// #1825) with the decode moved from one call per chunk to a ramp per emission.
// Every graph input and output name below was read from the .onnx files.

import { KEEP_S, trimSilence } from "./trim";

interface Tensor { readonly data: unknown; readonly dims: readonly number[]; dispose?(): void }
interface Session { run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>> }
type Dtype = "float32" | "float16" | "int64";
export interface Ort {
  Tensor: new (type: Dtype, data: Float32Array | Uint16Array | BigInt64Array, dims: readonly number[]) => Tensor;
  InferenceSession: { create(model: Uint8Array | string, options?: object): Promise<Session> };
}
/** Where the files come from, by their path in the Hugging Face repo: a model
 *  as bytes or a local path (its .onnx_data sidecar must sit next to it), and
 *  any other file as bytes. */
export interface PhononFiles { model(file: string): Promise<Uint8Array | string>; bytes(file: string): Promise<Uint8Array> }

export const PHONON_REPO = "onnx-community/phonon-31m-en-ONNX";
export const PHONON_REVISION = "f0f522a750bf515227cb478abb97b2ffca7e6d8c";
export const SAMPLE_RATE = 24000;
// The decoder is fp32 everywhere: the card's 4-bit and fp16 builds of it either
// copy fp32 or halve it for 12 MB, and the flow model is where the time goes.
export const PHONON_DECODER = "onnx/mimi_decoder.onnx";
/** The flow model by where it runs, and the dtype of its key/value cache, which
 *  the graph fixes: int8 (dynamic quantization) is the CPU's, 4-bit weights with
 *  fp16 activations the accelerators' (needs shader-f16 on WebGPU; a provider
 *  without it fails its benchmark and the engine stays on CPU, accel.ts). */
export const PHONON_VARIANTS = {
  cpu: { flow: "onnx/model_int8.onnx", kv: "float32" },
  gpu: { flow: "onnx/model_q4f16.onnx", kv: "float16" },
} as const;
export type PhononVariant = keyof typeof PHONON_VARIANTS;
/** Every file a variant needs besides its graphs, which keep their weights in a sidecar. */
export const withSidecar = (graph: string) => [graph, `${graph}_data`];
export const PHONON_TOKENIZER_FILES = ["tokenizer.json", "tokenizer_config.json"];

/** The curated voices of gradium/phonon-voices (Apache-2.0) as the export lists
 *  them (voices/voices.jsonl), the American and British adults and young adults
 *  with the most even delivery. Each file is 125 frames of float32 [512, frames]. */
export const PHONON_VOICES = [
  { id: "harper", name: "Harper", gender: "female", accent: "American", file: "voices/4SZHfMpw-p46Ywgs.bin" },
  { id: "zoey", name: "Zoey", gender: "female", accent: "American", file: "voices/NbpkqMVS3CJeq2j8.bin" },
  { id: "juniper", name: "Juniper", gender: "female", accent: "American", file: "voices/NIWIOv5vTi5eRMj8.bin" },
  { id: "hadley", name: "Hadley", gender: "female", accent: "American", file: "voices/bXwrkHhURL1VFJdG.bin" },
  { id: "easton", name: "Easton", gender: "male", accent: "American", file: "voices/LMDIYE0Oa377Qh6Z.bin" },
  { id: "micah", name: "Micah", gender: "male", accent: "American", file: "voices/40QrMVgAxFiUnP9f.bin" },
  { id: "trevor", name: "Trevor", gender: "male", accent: "American", file: "voices/0zLApsZfVLLNaEGl.bin" },
  { id: "miles", name: "Miles", gender: "male", accent: "American", file: "voices/d9XCyhjo4JhkHF1d.bin" },
  { id: "maeve", name: "Maeve", gender: "female", accent: "British", file: "voices/6PWnV0Nq4wu7RVBT.bin" },
  { id: "pippa", name: "Pippa", gender: "female", accent: "British", file: "voices/uem82D50GRv2Dwma.bin" },
  { id: "alfie", name: "Alfie", gender: "male", accent: "British", file: "voices/X6NceqF285Gr04gb.bin" },
  { id: "hugh", name: "Hugh", gender: "male", accent: "British", file: "voices/YyKcxPG7iIgS3jsK.bin" },
] as const;
export const PHONON_DEFAULT_VOICE = "harper";
export const PHONON_VOICE_BYTES = 256_000;

// From the export's config.json and generation_config.json.
const LAYERS = 6, HEADS = 8, HEAD_DIM = 64, LATENT = 32, VOICE_DIM = 512;
const BLOCK = 8; // frames per flow call: the noise input's second dimension
const FRAME_SAMPLES = 1920, FRAME_RATE = 12.5;
const TEMPERATURE = 0.3, EOS_THRESHOLD = 4;
// Frames kept after the one the end-of-speech logit crossed on: the processor's
// frames_after_eos, and its frames_after_eos_short_text for up to four words.
const TAIL_FRAMES = 1, TAIL_FRAMES_SHORT = 3, SHORT_WORDS = 4;
// The first emission of a chunk is one frame and each next doubles, so playback
// starts after one decode of 80 ms, not of a whole block.
const RAMP = [1, 2, 4, 8] as const;
// Latents decoded before an emission, to give the stateless decoder its history.
// Measured 2026-12-13 (M4, windowed vs whole-chunk decode, 5 runs of 3 sentences):
// max abs error 5e-2 at 16 frames, 1.3e-2 at 28, 2.6e-4 at 32, 1e-5 at 40.
const CONTEXT_FRAMES = 32;
/** The model's own cap per call: a longer chunk is split at sentence, then clause ends. */
export const MAX_CHUNK_TOKENS = 50;

/** `text` in chunks of at most `max` tokens (`count` of a piece), cut after a
 *  sentence end, a long sentence also after a clause end, and grouped greedily,
 *  as the processor's split_text does. A single clause past `max` stays whole.
 *  Pure, O(tokens). */
export function splitText(text: string, count: (piece: string) => number, max = MAX_CHUNK_TOKENS): string[] {
  const pieces = text.trim().split(/(?<=[.!?…])\s+/).filter(Boolean)
    .flatMap((s) => (count(s) > max ? s.split(/(?<=[,;:])\s+/).filter(Boolean) : [s]));
  const chunks: string[] = [];
  let chunk = "", tokens = 0;
  for (const piece of pieces) {
    const n = count(piece);
    if (chunk && tokens + n > max) { chunks.push(chunk); chunk = ""; tokens = 0; }
    chunk = chunk ? `${chunk} ${piece}` : piece;
    tokens += n;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

/** The slice of an @huggingface/tokenizers Tokenizer (0.2.0) this needs. */
export interface TokenizerLike {
  model: { encode(pieces: string[]): string[]; tokens_to_ids: Map<string, number> };
  encode(text: string, options: { add_special_tokens: boolean }): { ids: number[] };
}
/** Text to token ids. The vocabulary is Unigram with byte fallback, which
 *  0.2.0 does not apply to Unigram (only to BPE): a piece the vocabulary lacks
 *  becomes its <0xXX> byte tokens here, as the export's card does. The
 *  tokenizer's own normalizer folds quotes and accents, capitalizes the first
 *  letter and ends the text with a period. */
export function phononEncoder(tok: TokenizerLike): (text: string) => number[] {
  const { model } = tok;
  const pieces = model.encode.bind(model);
  const utf8 = new TextEncoder();
  model.encode = (tokens) => pieces(tokens).flatMap((piece) => {
    if (model.tokens_to_ids.has(piece)) return [piece];
    const bytes = Array.from(utf8.encode(piece), (b) => `<0x${b.toString(16).toUpperCase().padStart(2, "0")}>`);
    return bytes.every((b) => model.tokens_to_ids.has(b)) ? bytes : [piece];
  });
  return (text) => tok.encode(text, { add_special_tokens: false }).ids;
}

const release = (...tensors: Array<Tensor | undefined>) => { for (const t of tensors) t?.dispose?.(); };

/** One chunk's progress: all its latents, how many were decoded, the ramp step, and
 *  whether speech has begun (the audio is cut before its first voiced sample and after its last). */
interface Render { latents: Float32Array; emitted: number; ramp: number; voiced: boolean }

export class Phonon {
  private constructor(
    private ort: Ort,
    private flow: Session,
    private decoder: Session,
    private files: PhononFiles,
    private kv: "float32" | "float16",
    private encode: (text: string) => number[],
  ) {}
  private voices = new Map<string, Tensor>();
  readonly sampleRate = SAMPLE_RATE;

  /** `options` are the runtime's session options: its execution providers and threads.
   *  `variant` follows the provider that will run it (PHONON_VARIANTS). */
  static async load(ort: Ort, files: PhononFiles, encode: (text: string) => number[], variant: PhononVariant, options: object): Promise<Phonon> {
    const session = async (file: string) => ort.InferenceSession.create(await files.model(file), options);
    const [flow, decoder] = [await session(PHONON_VARIANTS[variant].flow), await session(PHONON_DECODER)];
    return new Phonon(ort, flow, decoder, files, PHONON_VARIANTS[variant].kv, encode);
  }

  private f32 = (data: Float32Array, dims: number[]) => new this.ort.Tensor("float32", data, dims);
  private i64 = (data: number[], dims: number[]) => new this.ort.Tensor("int64", BigInt64Array.from(data, BigInt), dims);

  /** [512, frames] on disk, [frames, 512] for the graph; cached per voice. O(frames x 512), once. */
  private async voice(id: string): Promise<Tensor> {
    const cached = this.voices.get(id);
    if (cached) return cached;
    const file = PHONON_VOICES.find((v) => v.id === id)?.file;
    if (!file) throw new Error(`unknown Phonon voice ${id}`);
    const bytes = await this.files.bytes(file);
    const raw = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const frames = raw.length / VOICE_DIM;
    if (!Number.isInteger(frames) || !frames) throw new Error(`${file} is not [${VOICE_DIM}, frames] float32`);
    const rows = new Float32Array(raw.length);
    for (let c = 0; c < VOICE_DIM; c++) for (let f = 0; f < frames; f++) rows[f * VOICE_DIM + c] = raw[c * frames + f]!;
    const t = this.f32(rows, [1, frames, VOICE_DIM]);
    this.voices.set(id, t);
    return t;
  }

  private emptyCache(): Record<string, Tensor> {
    const empty = (dims: number[]) => this.kv === "float16" ? new this.ort.Tensor("float16", new Uint16Array(0), dims) : this.f32(new Float32Array(0), dims);
    return {
      "past_key_values.audio_latents": this.f32(new Float32Array(0), [1, 0, LATENT]),
      ...Object.fromEntries(Array.from({ length: LAYERS }, (_, i) => (["key", "value"] as const).map((k) => [`past_key_values.${i}.${k}`, empty([1, HEADS, 0, HEAD_DIM])] as const)).flat()),
    };
  }

  /** onnxruntime-node 1.31 reads a Float16Array input (what Node 24 makes of fp16) as 0 bytes: hand it a Uint16Array cpuData. */
  private kvIn = (t: Tensor): Tensor => {
    if (this.kv !== "float16") return t;
    const { buffer, byteOffset, length } = t.data as Uint16Array;
    const u = new Uint16Array(buffer, byteOffset, length);
    return Object.defineProperty(new this.ort.Tensor("float16", u, t.dims), "cpuData", { value: u });
  };

  private noise(): Float32Array {
    const scale = Math.sqrt(TEMPERATURE);
    return Float32Array.from({ length: BLOCK * LATENT }, () => scale * Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));
  }

  /** Tokens of `text` as the model counts them, for splitText. */
  tokens = (text: string) => this.encode(text).length;

  /** Speaks `text` in `voice` (a PHONON_VOICES id), yielding 24 kHz PCM as it
   *  is decoded: one frame first, then 2, 4, then 8 at a time. Text past
   *  MAX_CHUNK_TOKENS is split and spoken chunk after chunk. `stop` is asked
   *  before every graph run; true ends the speech and frees its state.
   *
   *  Cost per 80 ms frame: one eighth of a flow run (6 layers over 8 new
   *  positions that attend the voice's 125 frames, the text and the frames so
   *  far, and the 8 flow-head steps), plus the decoder over CONTEXT_FRAMES plus
   *  the emission's frames, run once per emission (3x the frames at steady state). A chunk's first run also reads
   *  the voice and text: 125 + tokens positions, once per chunk. */
  async *speak(text: string, voice: string, stop: () => boolean = () => false): AsyncGenerator<Float32Array> {
    const prompt = await this.voice(voice);
    for (const chunk of splitText(text, this.tokens)) {
      if (stop()) return;
      yield* this.chunk(chunk, prompt, stop);
    }
  }

  private async *chunk(text: string, prompt: Tensor, stop: () => boolean): AsyncGenerator<Float32Array> {
    const ids = this.encode(text);
    const maxFrames = Math.ceil((ids.length / 3 + 2) * FRAME_RATE);
    const tail = text.trim().split(/\s+/).length <= SHORT_WORDS ? TAIL_FRAMES_SHORT : TAIL_FRAMES;
    const voiceFrames = prompt.dims[1]!;
    const noText = { input_ids: this.i64([], [1, 0]), audio_prompt_latents: this.f32(new Float32Array(0), [1, 0, VOICE_DIM]) };
    const r: Render = { latents: new Float32Array(0), emitted: 0, ramp: 0, voiced: false };
    let cache = this.emptyCache(), past = 0, frames = 0, stopAt = Infinity;
    try {
      while (frames < Math.min(stopAt, maxFrames)) {
        if (stop()) return;
        const first = frames === 0;
        const step = BLOCK + (first ? voiceFrames + ids.length : 0);
        const feeds = {
          attention_mask: this.i64(new Array(past + step).fill(1), [1, past + step]),
          position_ids: this.i64(Array.from({ length: step }, (_, i) => past + i), [1, step]),
          noise: this.f32(this.noise(), [1, BLOCK, LATENT]),
        };
        const lead = first ? { input_ids: this.i64(ids, [1, ids.length]), audio_prompt_latents: prompt } : noText;
        const spent = [...Object.values(feeds), ...(first ? [lead.input_ids] : [])];
        const out = await this.flow.run({ ...lead, ...feeds, ...cache }).catch((e) => { release(...spent); throw e; }); // the finally below frees the cache
        release(...spent, ...Object.values(cache));
        cache = Object.fromEntries(Object.entries(out).filter(([n]) => n.startsWith("present."))
          .map(([n, t]) => [n.replace("present.", "past_key_values."), this.kvIn(t)] as const));
        past += step;
        // Every latent so far, not just this block's.
        r.latents = (out.audio_latents!.data as Float32Array).slice();
        if (stopAt === Infinity) {
          const eos = (out.eos_logits!.data as Float32Array).findIndex((v) => v > EOS_THRESHOLD);
          if (eos !== -1) stopAt = frames + eos + tail + 1;
        }
        release(out.audio_latents, out.eos_logits);
        frames += BLOCK;
        const end = Math.min(stopAt, maxFrames);
        yield* this.emit(r, Math.min(frames, end), frames >= end, stop);
      }
    } finally { release(...Object.values(cache), ...Object.values(noText)); }
  }

  /** Decodes and yields the latents up to `limit` that no emission has yet: in ramp-sized
   *  pieces, and with `last` (the speech ends at `limit`) down to the last frame. */
  private async *emit(r: Render, limit: number, last: boolean, stop: () => boolean): AsyncGenerator<Float32Array> {
    while (r.emitted < limit && !stop()) {
      const size = RAMP[Math.min(r.ramp, RAMP.length - 1)]!;
      if (limit - r.emitted < size && !last) return;
      const upto = Math.min(r.emitted + size, limit);
      const final = last && upto === limit;
      let pcm = await this.decode(r.latents, r.emitted, upto);
      r.emitted = upto;
      r.ramp++;
      if (!r.voiced || final) {
        pcm = trimSilence(pcm, SAMPLE_RATE, r.voiced ? Infinity : KEEP_S.phonon[0], final ? KEEP_S.phonon[1] : Infinity);
        if (!pcm.length) continue;
        r.voiced = true;
      }
      yield pcm;
    }
  }

  /** The audio of latent frames [from, to), decoded from CONTEXT_FRAMES before. */
  private async decode(latents: Float32Array, from: number, to: number): Promise<Float32Array> {
    const start = Math.max(0, from - CONTEXT_FRAMES), n = to - start;
    const input = this.f32(latents.subarray(start * LATENT, to * LATENT), [1, n, LATENT]);
    const count = this.i64([n], [1]);
    const out = await this.decoder.run({ audio_latents: input, num_frames: count }).finally(() => release(input, count));
    const wav = out.audio_values!.data as Float32Array;
    const pcm = wav.slice((from - start) * FRAME_SAMPLES, Math.min(wav.length, n * FRAME_SAMPLES));
    release(out.audio_values, out.audio_lengths);
    // As for Kokoro's int8 (native-worker.ts): NaN would reach the speakers as noise.
    if (pcm.some(Number.isNaN)) pcm.fill(0);
    return pcm;
  }
}
