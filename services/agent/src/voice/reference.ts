// Guards for the ZipVoice cloning path. ZipVoice sizes its output as
// text length x (reference seconds / reference characters), so a reference with
// silence in it or a transcript that does not match it inflates every render:
// 3 s of speech in a 10 s clip made 580 characters run 107 s instead of ~35
// (measured 2026-12-13), and onnxruntime aborts the whole agent once the
// allocation gets large enough. Pure, so the routes and the engine share it.

export class ClipError extends Error {}

export const MIN_VOICED_S = 2;
export const MAX_REFERENCE_S = 30; // the Voice Studio recorder's own cap
const MAX_OUTPUT_S = 25; // estimated audio per synth call
const MAX_CHUNK_CHARS = 200;
const MIN_CHUNK_CHARS = 40;
const FRAME_S = 0.02;
const PAD_S = 0.15;
// Non-space characters per second of recording. Speech sits near 12 (Latin) and
// 4 (CJK); the bounds only catch a transcript of another clip or of nothing.
const CHARS_PER_S = { latin: [3, 35], cjk: [0.8, 12] } as const;
const CJK = /[぀-ヿ㐀-鿿가-힯]/g;

const tooQuiet = new ClipError("Record a few seconds of clear speech.");

/** The mono samples of a 16-bit PCM WAV (channels averaged), or null for any other format. O(samples). */
export function wavSamples(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 12 || v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645) return null; // RIFF....WAVE
  let fmt: { tag: number; channels: number; rate: number; bits: number } | undefined;
  for (let at = 12; at + 8 <= bytes.byteLength;) {
    const id = v.getUint32(at), size = v.getUint32(at + 4, true), body = at + 8;
    if (id === 0x666d7420 && size >= 16 && body + 16 <= bytes.byteLength) fmt = { tag: v.getUint16(body, true), channels: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    else if (id === 0x64617461) {
      if (!fmt || fmt.tag !== 1 || fmt.bits !== 16 || !fmt.channels || !fmt.rate) return null;
      const { channels, rate } = fmt;
      const frames = Math.floor(Math.min(size, bytes.byteLength - body) / (2 * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += v.getInt16(body + (i * channels + c) * 2, true);
        samples[i] = sum / channels / 32768;
      }
      return { samples, sampleRate: rate };
    }
    at = body + size + (size & 1);
  }
  return null;
}

export function encodeWav(samples: Float32Array, sampleRate: number): Buffer {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write("RIFF", 0); out.writeUInt32LE(36 + samples.length * 2, 4); out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sampleRate, 24); out.writeUInt32LE(sampleRate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write("data", 36); out.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), 44 + i * 2);
  return out;
}

/** `samples` cut to their speech (padded a little), after checking there is
 *  enough of it and that `transcript` can be what was said. O(n + frames log frames). */
export function prepareReference(samples: Float32Array, sampleRate: number, transcript: string): Float32Array {
  const hop = Math.max(1, Math.round(sampleRate * FRAME_S));
  const rms: number[] = [];
  for (let at = 0; at < samples.length; at += hop) {
    const end = Math.min(samples.length, at + hop);
    let sum = 0;
    for (let i = at; i < end; i++) sum += samples[i]! ** 2;
    rms.push(Math.sqrt(sum / (end - at)));
  }
  if (!rms.length) throw tooQuiet;
  const sorted = [...rms].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))]!;
  // Above the room's noise floor and a fraction of the loud frames; never below -48 dBFS.
  const floor = Math.max(0.004, at(0.1) * 4, at(0.95) * 0.1);
  const voiced = rms.filter((r) => r >= floor).length;
  if (voiced * FRAME_S < MIN_VOICED_S) throw tooQuiet;

  const pad = Math.round(PAD_S / FRAME_S);
  const first = Math.max(0, rms.findIndex((r) => r >= floor) - pad);
  const last = Math.min(rms.length - 1, rms.findLastIndex((r) => r >= floor) + pad);
  const trimmed = samples.subarray(first * hop, Math.min(samples.length, (last + 1) * hop));
  const seconds = trimmed.length / sampleRate;
  if (seconds > MAX_REFERENCE_S) throw new ClipError(`Keep the recording under ${MAX_REFERENCE_S} seconds of speech.`);

  const chars = transcript.replace(/\s/g, "").length;
  const [lo, hi] = CHARS_PER_S[(transcript.match(CJK)?.length ?? 0) > chars / 3 ? "cjk" : "latin"];
  if (chars / seconds < lo || chars / seconds > hi) throw new ClipError("The transcript does not match the recording. Record again, or correct the transcript.");
  return trimmed;
}

/** `text` in pieces of at most `max` characters, cut at sentence or clause ends, else at a space. O(n). */
export function splitText(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  const flush = () => { if (cur) out.push(cur); cur = ""; };
  for (let piece of text.match(/[^.!?;,。！？；，、\n]+[.!?;,。！？；，、]*\s*/g) ?? [text]) {
    while (piece.length > max) {
      const cut = piece.lastIndexOf(" ", max);
      const head = piece.slice(0, cut > 0 ? cut : max);
      flush();
      out.push(head);
      piece = piece.slice(head.length);
    }
    if (cur.length + piece.length > max) flush();
    cur += piece;
  }
  flush();
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The longest piece of text one render may take: its estimated audio (characters x the
 *  reference's seconds per character, over the speed) stays under MAX_OUTPUT_S. */
export function chunkLimit(referenceSeconds: number, transcript: string, speed: number): number {
  const secondsPerChar = referenceSeconds / Math.max(1, transcript.length);
  return Math.max(MIN_CHUNK_CHARS, Math.min(MAX_CHUNK_CHARS, Math.floor((MAX_OUTPUT_S * speed) / secondsPerChar)));
}
