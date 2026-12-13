// Raw PCM helpers shared by the routes, the ASR socket, and the worker. Pure,
// so the worker bundle stays free of the agent's other imports.

export const SAMPLE_RATE = 16_000;

/** Raw little-endian Float32 PCM bytes as samples (copied, so aligned and
 *  transferable to the worker). Null when the byte count is not whole samples. */
export function pcmFromBytes(bytes: Uint8Array): Float32Array | null {
  if (bytes.byteLength % 4) return null;
  return new Float32Array(new Uint8Array(bytes).buffer); // not bytes.slice(): on a Buffer that is a view into a shared pool
}

export const pcmBytes = (s: Float32Array) => new Uint8Array(s.buffer, s.byteOffset, s.byteLength);

// Measured 2026-09-24: the moonshine export returns nothing for clips of ~9 s
// or more, so longer audio is cut into windows of at most 8 s, each ending at
// the quietest 20 ms frame of its last 3 s. O(n) over the samples.
export function splitAtPauses(samples: Float32Array): Float32Array[] {
  const max = 8 * SAMPLE_RATE;
  const frame = SAMPLE_RATE / 50;
  const search = 3 * SAMPLE_RATE;
  const out: Float32Array[] = [];
  let start = 0;
  while (samples.length - start > max) {
    const end = start + max;
    let cut = end, quietest = Infinity;
    for (let f = end - search; f + frame <= end; f += frame) {
      let energy = 0;
      for (let i = f; i < f + frame; i++) energy += samples[i]! ** 2;
      if (energy < quietest) { quietest = energy; cut = f + frame / 2; }
    }
    out.push(samples.subarray(start, cut));
    start = cut;
  }
  out.push(samples.subarray(start));
  return out;
}

/** A multichannel WAV (16-bit or 24-bit PCM, or float32) as its channels averaged, or null for
 *  anything else, mono included: sherpa's readWave keeps only the left channel of a stereo clip,
 *  which loses a voice recorded on the right. O(samples). */
export function wavMono(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 12 || v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645) return null; // RIFF....WAVE
  let fmt: { tag: number; channels: number; rate: number; bits: number } | undefined;
  for (let at = 12; at + 8 <= bytes.byteLength;) {
    const id = v.getUint32(at), size = v.getUint32(at + 4, true), body = at + 8;
    if (id === 0x666d7420 && size >= 16) { // "fmt "
      const tag = v.getUint16(body, true);
      fmt = { tag: tag === 0xfffe && size >= 26 ? v.getUint16(body + 24, true) : tag, channels: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    } else if (id === 0x64617461 && fmt) { // "data"
      const { tag, channels, rate, bits } = fmt, width = bits / 8;
      const read = tag === 3 && bits === 32 ? (o: number) => v.getFloat32(o, true)
        : tag === 1 && bits === 16 ? (o: number) => v.getInt16(o, true) / 32768
        : tag === 1 && bits === 24 ? (o: number) => (v.getInt16(o + 1, true) * 256 + v.getUint8(o)) / 8388608 : null;
      if (channels < 2 || !read) return null;
      const frames = Math.floor(Math.min(size, bytes.byteLength - body) / (width * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += read(body + (i * channels + c) * width);
        samples[i] = sum / channels;
      }
      return { samples, sampleRate: rate };
    }
    at = body + size + (size & 1);
  }
  return null;
}

// Measured 2026-09-24 over 64 kitten sentences (8 voices): peaks reach 1.08
// (median 0.77), so it clips; pocket stays under 0.92. A streamed chunk cannot
// know the peak of the chunks still to come, so an over-loud chunk is scaled down
// to the ceiling and nothing is ever scaled up: chunks that did not clip keep
// their level, and the rare one that did drops by at most about 1 dB.
const PEAK_CEILING = 0.95;

/** Scale `samples` in place so no sample exceeds PEAK_CEILING. O(n). */
export function limitPeak(samples: Float32Array): Float32Array {
  let peak = 0;
  for (const x of samples) peak = Math.max(peak, Math.abs(x));
  if (peak <= PEAK_CEILING) return samples;
  const gain = PEAK_CEILING / peak;
  for (let i = 0; i < samples.length; i++) samples[i] = samples[i]! * gain;
  return samples;
}

const SILENCE = 10 ** (-50 / 20); // trimSilence's floor (@openlive/shared/speech/trim)

/** `wav` cut to its speech, the first to the last 10 ms frame above -50 dBFS
 *  RMS, with exactly `leadS` seconds before it and `tailS` after: the render's
 *  own samples where it has them, zeros where it has fewer. Frame RMS, not a
 *  sample peak, finds the edge: Piper voices end on a -55 dB hiss whose peaks
 *  cross the floor. Empty when it is all silence. O(n). */
export function fitSilence(wav: Float32Array, sampleRate: number, leadS: number, tailS: number): Float32Array {
  const hop = Math.round(sampleRate / 100);
  const loud = (f: number) => {
    const end = Math.min(wav.length, f + hop);
    let sum = 0;
    for (let i = f; i < end; i++) sum += wav[i]! ** 2;
    return sum / (end - f) >= SILENCE ** 2;
  };
  let first = 0;
  while (first < wav.length && !loud(first)) first += hop;
  if (first >= wav.length) return new Float32Array(0);
  let last = Math.floor((wav.length - 1) / hop) * hop;
  while (!loud(last)) last -= hop;
  const end = Math.min(wav.length, last + hop), lead = Math.round(leadS * sampleRate), from = Math.max(0, first - lead);
  const out = new Float32Array(lead + end - first + Math.round(tailS * sampleRate));
  out.set(wav.subarray(from, Math.min(wav.length, from + out.length - (lead - first + from))), lead - first + from);
  return out;
}
