import { KOKORO_STYLE_TOKENS } from "@openlive/shared/speech/kokoroStyle";

// kokoro-js picks a voice's style row by each text's phoneme count, so chunks of
// different lengths sound like different voices. Pin every chunk to one row.

type Inputs = { input_ids: object; style: unknown; [k: string]: unknown };
type Opts = { voice?: string; speed?: number };
interface KokoroLike {
  model: (inputs: Inputs) => Promise<unknown>;
  generate_from_ids: (ids: { dims: number[] }, opts?: Opts) => Promise<unknown>;
  _validate_voice: (voice: string) => unknown;
}

/**
 * Replaces the style row kokoro-js chose for every model call (generate and
 * stream alike) with one fixed row per voice. The row is read through kokoro-js's
 * own voice loader and cache, by running it on ids of KOKORO_STYLE_TOKENS phonemes and
 * stopping at the model call. The voice rides on the ids object, so overlapping
 * calls share no state.
 */
export function pinKokoroStyle(tts: KokoroLike): void {
  const run = tts.model, fromIds = tts.generate_from_ids.bind(tts);
  const voices = new WeakMap<object, string>();
  const probes = new WeakMap<object, (style: unknown) => void>();
  const rows = new Map<string, Promise<unknown>>();
  const rowOf = (voice: string) => {
    let row = rows.get(voice);
    if (!row) {
      tts._validate_voice(voice);
      const ids = { dims: [1, KOKORO_STYLE_TOKENS + 2] };
      row = new Promise((resolve, reject) => {
        probes.set(ids, resolve);
        voices.set(ids, voice);
        Promise.resolve(fromIds(ids, { voice })).catch(reject);
      });
      rows.set(voice, row);
      row.catch(() => rows.delete(voice));
    }
    return row;
  };
  tts.generate_from_ids = (ids, opts) => (voices.set(ids, opts?.voice ?? "af_heart"), fromIds(ids, opts));
  tts.model = async (inputs) => {
    const probe = probes.get(inputs.input_ids);
    if (probe) { probe(inputs.style); return { waveform: { data: new Float32Array(0) } }; }
    return run({ ...inputs, style: await rowOf(voices.get(inputs.input_ids)!) });
  };
}
