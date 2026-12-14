import { describe, it, expect } from "vitest";
import { chunkLimit, encodeWav, prepareReference, splitText, wavSamples, ClipError } from "./reference.js";

const RATE = 16_000;
const silence = (s: number) => new Float32Array(Math.round(s * RATE));
const speech = (s: number) => Float32Array.from({ length: Math.round(s * RATE) }, (_, i) => 0.2 * Math.sin(i / 7) * (1 + Math.sin(i / 900)) / 2);
const clip = (...parts: Float32Array[]) => Float32Array.from(parts.flatMap((p) => [...p]));
const transcript = "What files are in this project? Show me the main ones.";

describe("prepareReference", () => {
  it("cuts the silence around the speech, keeping a short pad", () => {
    const out = prepareReference(clip(silence(3), speech(4), silence(3)), RATE, transcript);
    expect(out.length / RATE).toBeGreaterThan(4);
    expect(out.length / RATE).toBeLessThan(4.5);
  });

  it("keeps a clip that is already clean", () => {
    expect(prepareReference(speech(7), RATE, transcript).length / RATE).toBeCloseTo(7, 0);
  });

  it("rejects silence and too little speech", () => {
    expect(() => prepareReference(silence(8), RATE, transcript)).toThrow(ClipError);
    expect(() => prepareReference(clip(silence(4), speech(1), silence(4)), RATE, transcript)).toThrow("clear speech");
    expect(() => prepareReference(new Float32Array(0), RATE, transcript)).toThrow(ClipError);
  });

  it("rejects a transcript that cannot be what the clip says", () => {
    expect(() => prepareReference(speech(10), RATE, "Hi.")).toThrow("transcript");
    expect(() => prepareReference(speech(3), RATE, "word ".repeat(200))).toThrow("transcript");
  });

  it("reads a Han transcript at the slower character rate", () => {
    expect(() => prepareReference(speech(6), RATE, "今天天气很好我们去公园散步吧")).not.toThrow();
    expect(() => prepareReference(speech(6), RATE, "好")).toThrow("transcript");
  });

  it("rejects a recording longer than the cap", () => {
    expect(() => prepareReference(speech(31), RATE, "word ".repeat(120))).toThrow("30 seconds");
  });
});

describe("wavSamples and encodeWav", () => {
  it("round-trips 16-bit mono, skipping extra chunks", () => {
    const wav = encodeWav(speech(1), RATE);
    const list = Buffer.from("LIST\x04\x00\x00\x00abcd", "latin1");
    const withList = Buffer.concat([wav.subarray(0, 36), list, wav.subarray(36)]);
    const out = wavSamples(withList)!;
    expect(out.sampleRate).toBe(RATE);
    expect(out.samples.length).toBe(RATE);
    expect(out.samples[100]).toBeCloseTo(speech(1)[100]!, 3);
  });

  it("averages channels", () => {
    const wav = encodeWav(speech(0.1), RATE);
    const stereo = Buffer.concat([wav.subarray(0, 44), Buffer.alloc(wav.length - 44)]);
    stereo.writeUInt16LE(2, 22);
    for (let i = 0; i < (wav.length - 44) / 2; i++) stereo.writeInt16LE(i % 2 ? 0 : 20_000, 44 + i * 2);
    const out = wavSamples(stereo)!;
    expect(out.samples.length).toBe(RATE / 20);
    expect(out.samples[0]).toBeCloseTo(10_000 / 32768, 4);
  });

  it("refuses other formats and truncated files", () => {
    const wav = encodeWav(speech(0.1), RATE);
    expect(wavSamples(wav.subarray(0, 20))).toBeNull();
    expect(wavSamples(Buffer.from("not a wav at all"))).toBeNull();
    wav.writeUInt16LE(24, 34);
    expect(wavSamples(wav)).toBeNull();
  });
});

describe("splitText", () => {
  it("keeps short text whole and cuts long text at clause ends within the limit", () => {
    expect(splitText("Hello there.", 200)).toEqual(["Hello there."]);
    const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} goes here.`).join(" ");
    const parts = splitText(long, 100);
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.every((p) => p.length <= 100)).toBe(true);
    expect(parts.join(" ")).toBe(long);
  });

  it("splits a run with no punctuation at spaces, and with no spaces at the limit", () => {
    const words = splitText("word ".repeat(100).trim(), 50);
    expect(words.every((p) => p.length <= 50 && !p.startsWith("w w"))).toBe(true);
    expect(splitText("字".repeat(450), 200).map((p) => p.length)).toEqual([200, 200, 50]);
  });

  it("returns nothing for blank text", () => {
    expect(splitText("  ", 50)).toEqual([]);
  });
});

describe("chunkLimit", () => {
  it("bounds a render's estimated audio, between the floor and the ceiling", () => {
    expect(chunkLimit(5, "x".repeat(60), 1)).toBe(200); // 0.083 s per character
    expect(chunkLimit(10, "x".repeat(31), 1)).toBe(77); // 0.32 s per character
    expect(chunkLimit(30, "hi", 1)).toBe(40);
    expect(chunkLimit(10, "x".repeat(31), 2)).toBeGreaterThan(chunkLimit(10, "x".repeat(31), 1));
  });
});
