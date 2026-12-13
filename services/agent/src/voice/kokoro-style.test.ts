import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KOKORO_STYLE_TOKENS } from "@openlive/shared/speech/kokoroStyle";
import { flattenKokoroStyles } from "./kokoro-style.js";

const ROWS = 200, SPEAKERS = 3;
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

// Each speaker's row r holds the value speaker * 1000 + r, so a row says where it came from.
function voicesBin(rows = ROWS, bytesOff = 0) {
  const dir = mkdtempSync(join(tmpdir(), "kokoro-style-"));
  dirs.push(dir);
  const f = new Float32Array(SPEAKERS * rows * 256);
  for (let s = 0; s < SPEAKERS; s++) for (let r = 0; r < rows; r++) f.fill(s * 1000 + r, (s * rows + r) * 256, (s * rows + r + 1) * 256);
  const path = join(dir, "voices.bin");
  writeFileSync(path, Buffer.from(f.buffer).subarray(0, f.byteLength - bytesOff));
  return path;
}
const read = (path: string) => new Float32Array(new Uint8Array(readFileSync(path)).buffer);

describe("flattenKokoroStyles", () => {
  it("makes every row of a speaker equal that speaker's pinned row", () => {
    const path = voicesBin();
    flattenKokoroStyles(path, ROWS);
    const f = read(path);
    expect(f).toHaveLength(SPEAKERS * ROWS * 256);
    for (let s = 0; s < SPEAKERS; s++) for (let r = 0; r < ROWS; r++) expect(f[(s * ROWS + r) * 256 + 255]).toBe(s * 1000 + KOKORO_STYLE_TOKENS);
  });

  it("leaves an already flat file alone", () => {
    const path = voicesBin();
    flattenKokoroStyles(path, ROWS);
    const before = statSync(path).mtimeMs, bytes = readFileSync(path);
    flattenKokoroStyles(path, ROWS);
    expect(statSync(path).mtimeMs).toBe(before);
    expect(readFileSync(path).equals(bytes)).toBe(true);
  });

  it("rejects a file that is not a whole number of voices, and leaves it as it was", () => {
    const path = voicesBin(ROWS, 4);
    const bytes = readFileSync(path);
    expect(() => flattenKokoroStyles(path, ROWS)).toThrow("not a whole number");
    expect(readFileSync(path).equals(bytes)).toBe(true);
  });
});
