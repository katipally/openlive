import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { KOKORO_STYLE_TOKENS } from "@openlive/shared/speech/kokoroStyle";

const ROW_BYTES = 256 * 4;

/**
 * Overwrites every row of each speaker in a sherpa Kokoro voices.bin (raw float32,
 * `rows` rows of 256 per speaker) with that speaker's pinned row, so sherpa's
 * lookup by phoneme count always lands on one style. Swapped in by rename; a file
 * already flat is left alone. O(file size).
 */
export function flattenKokoroStyles(path: string, rows: number): void {
  const speakerBytes = rows * ROW_BYTES;
  const data = readFileSync(path);
  if (data.length === 0 || data.length % speakerBytes) throw new Error(`${path}: ${data.length} bytes is not a whole number of ${rows}-row voices`);
  const row = (speaker: number, r: number) => data.subarray(speaker * speakerBytes + r * ROW_BYTES, speaker * speakerBytes + (r + 1) * ROW_BYTES);
  const speakers = data.length / speakerBytes;
  let flat = true;
  for (let s = 0; s < speakers && flat; s++) flat = row(s, 0).equals(row(s, KOKORO_STYLE_TOKENS)) && row(s, rows - 1).equals(row(s, KOKORO_STYLE_TOKENS));
  if (flat) return;
  for (let s = 0; s < speakers; s++) {
    const pinned = Buffer.from(row(s, KOKORO_STYLE_TOKENS));
    for (let r = 0; r < rows; r++) data.set(pinned, s * speakerBytes + r * ROW_BYTES);
  }
  const tmp = `${path}.flat`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}
