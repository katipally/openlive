// MOSS-TTS-Nano-100M (OpenMOSS): a 12-layer global transformer over text and
// the previous frame's 16 RVQ codes, a 1-layer local transformer that samples
// the next frame (one graph, sampling in it), and a codec that turns frames of
// 16 codes (12.5 Hz) into 48 kHz stereo. Every request clones a voice: the
// prompt is the voice's own codes, read as a "user" turn. Ported from the
// Apache-2.0 reference runtime (github.com/OpenMOSS/MOSS-TTS-Nano,
// ort_cpu_runtime.py and onnx_tts_runtime.py at dc75ef9), sample_mode "fixed".
// Model: Apache-2.0, huggingface.co/OpenMOSS-Team/MOSS-TTS-Nano-100M-ONNX and
// MOSS-Audio-Tokenizer-Nano-ONNX. Runs on onnxruntime-node in the agent
// (services/agent/src/voice/native-worker.ts): 770 MB of weights, past what the
// browser's wasm heap holds.
// Not ported: WeTextProcessing and the robust text normalizer (the reference's
// own server turns both off), the unused greedy, full-sampling and uncached
// local graphs, and decode_full (streaming decode returns the same audio).

import { sentencePiece, type SentencePiece } from "./sentencepiece";

interface Tensor { readonly data: unknown; readonly dims: readonly number[]; dispose(): void }
interface Session { run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>> }
// The slice of onnxruntime-node used here. Supertonic's (supertonic.ts) takes no int32.
export interface MossOrt {
  Tensor: new (type: "float32" | "int32", data: Float32Array | Int32Array, dims: readonly number[]) => Tensor;
  InferenceSession: { create(model: string | Uint8Array, options?: object): Promise<Session> };
}
/** Files by their path in the engine dir: the TTS repo's at its root, the codec repo's under "codec/". */
export interface MossFiles {
  json(file: string): Promise<unknown>;
  bytes(file: string): Promise<Uint8Array>;
  model(file: string): Promise<string | Uint8Array>;
}
/** A voice: `frames` x 16 codes of its reference clip, row by row. */
export interface MossVoice { frames: number; codes: Int32Array }

export const MOSS_FILES = { meta: "tts_browser_onnx_meta.json", manifest: "browser_poc_manifest.json", tokenizer: "tokenizer.model", codecMeta: "codec/codec_browser_onnx_meta.json" } as const;

interface Meta { files: Record<"prefill" | "decode_step" | "local_fixed_sampled_frame", string>; onnx: Record<"prefill_output_names" | "decode_output_names", string[]> }
interface Manifest {
  tts_config: Record<"n_vq" | "audio_pad_token_id" | "audio_start_token_id" | "audio_end_token_id" | "audio_user_slot_token_id" | "audio_assistant_slot_token_id", number> & { audio_codebook_sizes: number[] };
  prompt_templates: Record<"user_prompt_prefix_token_ids" | "user_prompt_after_reference_token_ids" | "assistant_prompt_prefix_token_ids", number[]>;
  generation_defaults: { max_new_frames: number };
  builtin_voices: Array<{ voice: string; prompt_audio_codes: number[][] }>;
}
interface CodecMeta {
  files: { encode: string; decode_step: string };
  codec_config: { sample_rate: number; channels: number; num_quantizers: number };
  streaming_decode: {
    transformer_offsets: Array<{ input_name: string; output_name: string; shape: number[] }>;
    attention_caches: Array<Record<"offset_input_name" | "offset_output_name" | "cached_keys_input_name" | "cached_keys_output_name" | "cached_values_input_name"
      | "cached_values_output_name" | "cached_positions_input_name" | "cached_positions_output_name", string> & Record<"offset_shape" | "cache_shape" | "positions_shape", number[]>>;
  };
}

// A reference clip longer than this is cut: the prompt is every frame of it, and
// the prefill costs the square of its length.
const MAX_REFERENCE_S = 20;
// The reference's text chunk (voice_clone_max_text_tokens) and the pause it
// leaves after one (4 words or fewer, else more).
const MAX_TEXT_TOKENS = 75;
const PAUSE_S = [0.4, 0.24] as const;
// The graph's own clamp on a uniform draw: 1 - 2^-24, the largest float32 below 1.
const MAX_U = 0.99999994;

// ── text ─────────────────────────────────────────────────────────────────────
// onnx_tts_runtime.py split_voice_clone_text: whole sentences packed into chunks
// of at most `max` tokens; a sentence over it is cut at its clauses, then at a
// space or punctuation within 25 characters of the budget. "؟" ends an Arabic
// sentence (not in the reference's list).
const SENTENCE_END = new Set(".!?。！？；;؟");
const CLAUSE_END = new Set(",，、；;：:");
const CLOSING = new Set("\"'”’)]}）】》」』");
const CJK = /[一-鿿㐀-䶿぀-ヿ가-힯]/;
const isLower = (c: string) => c !== c.toUpperCase();

/** `text` cut after each of `ends` (and the closing quotes behind it), the cuts trimmed. */
function cutAfter(text: string, ends: Set<string>): string[] {
  const out: string[] = [];
  let cur = "";
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    cur += chars[i];
    if (!ends.has(chars[i]!)) continue;
    while (CLOSING.has(chars[i + 1]!)) cur += chars[++i];
    if (cur.trim()) out.push(cur.trim());
    cur = "";
    while (/\s/.test(chars[i + 1] ?? "x")) i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** The longest prefixes of `text` within `max` tokens, each cut back to a boundary where one is near. O(n log n) encodes. */
function byBudget(text: string, count: (t: string) => number, max: number): string[] {
  const pieces: string[] = [];
  let rest = Array.from(text.trim());
  while (rest.length) {
    if (count(rest.join("")) <= max) { pieces.push(rest.join("")); break; }
    let lo = 1, hi = rest.length, best = 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (count(rest.slice(0, mid).join("").trim()) <= max) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    let cut = best;
    for (let i = best - 1; i > Math.max(-1, best - 25); i--) {
      const c = rest[i]!;
      if (CLAUSE_END.has(c) || SENTENCE_END.has(c) || c === " ") { cut = i + 1; break; }
    }
    let piece = rest.slice(0, cut).join("").trim();
    if (!piece) { piece = rest.slice(0, best).join("").trim(); cut = best; }
    pieces.push(piece);
    rest = Array.from(rest.slice(cut).join("").trim());
  }
  return pieces;
}

/** `text` as the chunks one render each takes. `count` is the tokenizer's token count. */
export function splitText(text: string, count: (t: string) => number, max = MAX_TEXT_TOKENS): string[] {
  const plain = text.trim();
  if (!plain) return [];
  let prepared = plain.replace(/[\r\n]/g, " ").replace(/ {2,}/g, " ");
  if (CJK.test(prepared)) {
    if (!SENTENCE_END.has(prepared.at(-1)!)) prepared += "。";
  } else {
    if (isLower(prepared[0]!)) prepared = prepared[0]!.toUpperCase() + prepared.slice(1);
    if (/[\p{L}\p{N}]/u.test(prepared.at(-1)!)) prepared += ".";
  }
  const slices: Array<[tokens: number, text: string]> = [];
  for (const sentence of cutAfter(prepared, SENTENCE_END)) {
    const n = count(sentence);
    if (n <= max) { slices.push([n, sentence]); continue; }
    const clauses = cutAfter(sentence, CLAUSE_END);
    for (const clause of clauses.length > 1 ? clauses : [sentence]) {
      const k = count(clause);
      if (k <= max) slices.push([k, clause]);
      else for (const piece of byBudget(clause, count, max)) slices.push([count(piece), piece]);
    }
  }
  const chunks: string[] = [];
  let cur = "", curTokens = 0;
  for (const [n, s] of slices) {
    if (!cur) { cur = s; curTokens = n; continue; }
    if (curTokens + n > max) { chunks.push(cur); cur = s; curTokens = n; continue; }
    cur = CJK.test(cur) || CJK.test(s) ? cur + s : `${cur} ${s}`;
    curTokens = count(cur);
  }
  if (cur) chunks.push(cur);
  return chunks.length > 1 ? chunks : [plain];
}

// ── audio ────────────────────────────────────────────────────────────────────
/** `x` at rate `to`: each output sample a Hann-windowed sinc sum of the input around it
 *  (16 zero crossings a side, widened by from/to when it lowpasses for a lower rate),
 *  its weights summing to 1. O(out x 32 x max(1, from/to)). */
export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const step = from / to, cutoff = Math.min(1, to / from), reach = 16 / cutoff;
  const out = new Float32Array(Math.round(x.length / step));
  for (let i = 0; i < out.length; i++) {
    const center = i * step;
    let sum = 0, weight = 0;
    for (let j = Math.max(0, Math.ceil(center - reach)); j <= Math.min(x.length - 1, Math.floor(center + reach)); j++) {
      const d = j - center, a = Math.PI * d * cutoff;
      const w = (d === 0 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos((Math.PI * d) / reach));
      sum += w * x[j]!;
      weight += w;
    }
    out[i] = weight ? sum / weight : 0;
  }
  return out;
}

// The reference runtime's `_resolve_stream_decode_frame_budget`.
const frameBudget = (leadS: number | null) => leadS === null || leadS < 0.2 ? 1 : leadS < 0.55 ? 2 : leadS < 1.1 ? 4 : 8;
/** What has played out: samples sent, and when the first went. */
interface Pace { samples: number; firstAt: number | null }

const zeros = (ort: MossOrt, type: "float32" | "int32", dims: readonly number[], fill = 0) => {
  const n = dims.reduce((a, b) => a * b, 1);
  return new ort.Tensor(type, (type === "float32" ? new Float32Array(n) : new Int32Array(n)).fill(fill), dims);
};
const drop = (tensors: Record<string, Tensor>) => { for (const t of Object.values(tensors)) t.dispose(); };

/** The codec's streaming decode: its attention and offset state rides from call to call. */
class CodecStream {
  private initial: Record<string, Tensor> = {};
  private pairs: Array<[input: string, output: string]> = [];
  private state: Record<string, Tensor>;
  constructor(private ort: MossOrt, private session: Session, private meta: CodecMeta) {
    const { transformer_offsets, attention_caches } = meta.streaming_decode;
    for (const s of transformer_offsets) {
      this.pairs.push([s.input_name, s.output_name]);
      this.initial[s.input_name] = zeros(ort, "int32", s.shape);
    }
    for (const a of attention_caches) {
      this.pairs.push([a.offset_input_name, a.offset_output_name], [a.cached_keys_input_name, a.cached_keys_output_name],
        [a.cached_values_input_name, a.cached_values_output_name], [a.cached_positions_input_name, a.cached_positions_output_name]);
      this.initial[a.offset_input_name] = zeros(ort, "int32", a.offset_shape);
      this.initial[a.cached_keys_input_name] = zeros(ort, "float32", a.cache_shape);
      this.initial[a.cached_values_input_name] = zeros(ort, "float32", a.cache_shape);
      this.initial[a.cached_positions_input_name] = zeros(ort, "int32", a.positions_shape, -1);
    }
    this.state = this.initial;
  }

  /** The state of a fresh stream. The zeroed one is never written, so every reset reuses it. */
  reset() {
    if (this.state !== this.initial) drop(this.state);
    this.state = this.initial;
  }

  /** `frames` decoded to mono: the channels averaged. O(frames x codec cost + samples). */
  async run(frames: number[][]): Promise<Float32Array> {
    const { Tensor } = this.ort, q = this.meta.codec_config.num_quantizers;
    const codes = new Int32Array(frames.length * q);
    frames.forEach((f, i) => codes.set(f, i * q));
    const out = await this.session.run({
      audio_codes: new Tensor("int32", codes, [1, frames.length, q]),
      audio_code_lengths: new Tensor("int32", Int32Array.of(frames.length), [1]),
      ...this.state,
    });
    const next: Record<string, Tensor> = {};
    for (const [input, output] of this.pairs) next[input] = out[output]!;
    if (this.state !== this.initial) drop(this.state);
    this.state = next;
    const audio = out.audio!, [, channels, total] = audio.dims as [number, number, number];
    const length = Math.min(total, Number((out.audio_lengths!.data as ArrayLike<number | bigint>)[0]));
    const data = audio.data as Float32Array, mono = new Float32Array(length);
    for (let c = 0; c < channels; c++) for (let i = 0; i < length; i++) mono[i]! += data[c * total + i]! / channels;
    audio.dispose();
    out.audio_lengths!.dispose();
    return mono;
  }
}

const num = (t: Tensor, i = 0) => Number((t.data as ArrayLike<number | bigint>)[i]);

export class Moss {
  private voices = new Map<string, Promise<MossVoice>>();
  private encoder?: Promise<Session>;
  private constructor(
    private ort: MossOrt, private files: MossFiles, private options: object, private random: () => number,
    private meta: Meta, private manifest: Manifest, private codecMeta: CodecMeta, private tokenizer: SentencePiece,
    private prefill: Session, private decode: Session, private frame: Session, private codec: CodecStream,
    private builtin: Map<string, MossVoice>,
  ) {}

  get sampleRate() { return this.codecMeta.codec_config.sample_rate; }

  /** `options` are the runtime's session options. The sessions load one after another: each
   *  reads its weights file in full, so together they never peak above the sum. `random` is the
   *  uniform draw behind the graph's sampling. */
  static async load(ort: MossOrt, files: MossFiles, options: object, random = Math.random): Promise<Moss> {
    const [meta, manifest, codecMeta, model] = await Promise.all([
      files.json(MOSS_FILES.meta) as Promise<Meta>, files.json(MOSS_FILES.manifest) as Promise<Manifest>,
      files.json(MOSS_FILES.codecMeta) as Promise<CodecMeta>, files.bytes(MOSS_FILES.tokenizer),
    ]);
    const session = async (file: string, extra?: object) => ort.InferenceSession.create(await files.model(file), { ...options, ...extra });
    // decode_step prepacks its own copy of the weights prefill shares; prefill's wide matmuls don't need one (-400 MB, same CPU)
    const prefill = await session(meta.files.prefill, { extra: { session: { disable_prepacking: "1" } } });
    const decode = await session(meta.files.decode_step);
    const frame = await session(meta.files.local_fixed_sampled_frame);
    const codec = new CodecStream(ort, await session(`codec/${codecMeta.files.decode_step}`), codecMeta);
    const builtin = new Map(manifest.builtin_voices.map((v) => [v.voice, { frames: v.prompt_audio_codes.length, codes: Int32Array.from(v.prompt_audio_codes.flat()) }]));
    return new Moss(ort, files, options, random, meta, manifest, codecMeta, sentencePiece(model), prefill, decode, frame, codec, builtin);
  }

  /** The voice `id`: one of the model's own prompts, else what `load` makes of it, once. */
  voice(id: string, load?: () => Promise<MossVoice>): Promise<MossVoice> {
    let v = this.voices.get(id);
    if (!v) {
      const own = this.builtin.get(id);
      v = own ? Promise.resolve(own) : load ? load() : Promise.reject(new Error(`unknown voice ${id}`));
      this.voices.set(id, v);
      v.catch(() => this.voices.delete(id));
    }
    return v;
  }

  /** A voice from a clip of speech, mono at any rate: 48 kHz, both channels the same, through the codec's encoder
   *  (loaded on first use). */
  async encodeVoice(samples: Float32Array, rate: number): Promise<MossVoice> {
    const { sample_rate, channels, num_quantizers: q } = this.codecMeta.codec_config, { Tensor } = this.ort;
    const mono = resample(samples.subarray(0, Math.floor(MAX_REFERENCE_S * rate)), rate, sample_rate);
    if (!mono.length) throw new Error("the reference clip is empty");
    const wave = new Float32Array(channels * mono.length);
    for (let c = 0; c < channels; c++) wave.set(mono, c * mono.length);
    this.encoder ??= (async () => this.ort.InferenceSession.create(await this.files.model(`codec/${this.codecMeta.files.encode}`), this.options))();
    const out = await (await this.encoder).run({
      waveform: new Tensor("float32", wave, [1, channels, mono.length]),
      input_lengths: new Tensor("int32", Int32Array.of(mono.length), [1]),
    });
    const frames = num(out.audio_code_lengths!), data = out.audio_codes!.data as ArrayLike<number | bigint>;
    const codes = Int32Array.from({ length: frames * q }, (_, i) => Number(data[i]));
    drop(out);
    return { frames, codes };
  }

  /** The request: the voice's prompt as audio rows, the text around it as text rows
   *  (column 0 the token, the 16 after it that frame's codes, padded). */
  private rows(voice: MossVoice, text: number[]): Int32Array {
    const { tts_config: c, prompt_templates: t } = this.manifest, q = c.n_vq, w = q + 1;
    const head = [...t.user_prompt_prefix_token_ids, c.audio_start_token_id];
    const tail = [c.audio_end_token_id, ...t.user_prompt_after_reference_token_ids, ...text, ...t.assistant_prompt_prefix_token_ids, c.audio_start_token_id];
    const rows = new Int32Array((head.length + voice.frames + tail.length) * w).fill(c.audio_pad_token_id);
    head.forEach((id, i) => { rows[i * w] = id; });
    for (let f = 0; f < voice.frames; f++) {
      rows[(head.length + f) * w] = c.audio_user_slot_token_id;
      rows.set(voice.codes.subarray(f * q, (f + 1) * q), (head.length + f) * w + 1);
    }
    tail.forEach((id, i) => { rows[(head.length + voice.frames + i) * w] = id; });
    return rows;
  }

  /** The last position of a hidden state, as the [1, hidden] the local graph takes. */
  private last(t: Tensor): Tensor {
    if (t.dims.length === 2) return t;
    const [, n, h] = t.dims as [number, number, number];
    const row = new this.ort.Tensor("float32", (t.data as Float32Array).slice((n - 1) * h, n * h), [1, h]);
    t.dispose();
    return row;
  }

  /** Speaks `text` as `voice`, calling `emit` with mono PCM at `sampleRate` as it is
   *  generated. Stops between frames once `cancelled()` is true. Cost per frame: one
   *  global decode_step (12 layers, attention over the prompt and the frames so far, whose
   *  K and V the graph returns whole, O(L) copied), one local frame (16 codes, sampling
   *  in-graph) and a codec step per 1 to 8 frames; a chunk adds one prefill. */
  async speak(text: string, voice: MossVoice, emit: (pcm: Float32Array) => void, cancelled: () => boolean = () => false): Promise<void> {
    const pace: Pace = { samples: 0, firstAt: null };
    const chunks = splitText(text, (t) => this.tokenizer.encode(t).length);
    for (let i = 0; i < chunks.length && !cancelled(); i++) {
      await this.render(chunks[i]!, voice, (pcm) => {
        pace.firstAt ??= performance.now();
        pace.samples += pcm.length;
        emit(pcm);
      }, cancelled, pace);
      if (i < chunks.length - 1 && !cancelled()) {
        const gap = new Float32Array(Math.round(this.sampleRate * PAUSE_S[chunks[i]!.split(/\s+/).filter(Boolean).length <= 4 ? 0 : 1]));
        pace.samples += gap.length;
        emit(gap);
      }
    }
  }

  private async render(text: string, voice: MossVoice, emit: (pcm: Float32Array) => void, cancelled: () => boolean, pace: Pace): Promise<void> {
    const { Tensor } = this.ort, { tts_config: c, generation_defaults } = this.manifest, q = c.n_vq, w = q + 1, card = c.audio_codebook_sizes[0]!;
    const rows = this.rows(voice, this.tokenizer.encode(text)), n = rows.length / w;
    const kv = (out: Record<string, Tensor>, names: string[]) => Object.fromEntries(names.map((name) => [name.replace("present_", "past_"), out[name]!]));
    const first = await this.prefill.run({ input_ids: new Tensor("int32", rows, [1, n, w]), attention_mask: new Tensor("int32", new Int32Array(n).fill(1), [1, n]) });
    let hidden = this.last(first.global_hidden!);
    let past = kv(first, this.meta.onnx.prefill_output_names.slice(1));
    let length = n;
    const seen = new Int32Array(q * card); // codes each channel has used, for the graph's repetition penalty
    const pending: number[][] = [];
    const u = () => Math.min(MAX_U, Math.max(0, this.random()));
    const decodePending = async (force: boolean) => {
      const lead = pace.firstAt === null ? null : pace.samples / this.sampleRate - (performance.now() - pace.firstAt) / 1000;
      const take = force ? pending.length : frameBudget(lead);
      if (!pending.length || pending.length < take) return;
      const pcm = await this.codec.run(pending.splice(0, take));
      if (pcm.length) emit(pcm);
    };
    try {
      for (let step = 0; step < generation_defaults.max_new_frames && !cancelled(); step++) {
        const out = await this.frame.run({
          global_hidden: hidden,
          repetition_seen_mask: new Tensor("int32", seen, [1, q, card]),
          assistant_random_u: new Tensor("float32", Float32Array.of(u()), [1]),
          audio_random_u: new Tensor("float32", Float32Array.from({ length: q }, u), [1, q]),
        });
        const more = num(out.should_continue!) !== 0, frame = Array.from({ length: q }, (_, i) => num(out.frame_token_ids!, i));
        drop(out);
        if (!more) break;
        frame.forEach((token, ch) => { if (token >= 0 && token < card) seen[ch * card + token] = 1; });
        pending.push(frame);
        await decodePending(false);
        if (cancelled()) break;
        const row = new Int32Array(w).fill(c.audio_pad_token_id);
        row[0] = c.audio_assistant_slot_token_id;
        row.set(frame, 1);
        const next = await this.decode.run({
          input_ids: new Tensor("int32", row, [1, 1, w]),
          past_valid_lengths: new Tensor("int32", Int32Array.of(length++), [1]),
          ...past,
        });
        drop(past);
        hidden.dispose();
        hidden = this.last(next.global_hidden!);
        past = kv(next, this.meta.onnx.decode_output_names.slice(1));
      }
      if (!cancelled()) await decodePending(true);
    } finally {
      hidden.dispose();
      drop(past);
      this.codec.reset();
    }
  }
}
