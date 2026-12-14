import { describe, it, expect } from "vitest";
import { KOKORO_STYLE_TOKENS as STYLE_TOKENS } from "@openlive/shared/speech/kokoroStyle";
import { pinKokoroStyle } from "./kokoroStyle";

// A stand-in for kokoro-js 1.2.1: generate_from_ids reads row
// min(max(tokens - 2, 0), 509) of the voice's table, as the real one does, and
// each row is filled with its own index so a style says which row it came from.
const ROWS = 510;
const row = (voice: string, n: number) => new Float32Array(256).fill(n + (voice === "bm_george" ? 1000 : 0));
const gate = () => { let open!: () => void; const wait = new Promise<void>((r) => { open = r; }); return { wait, open }; };

function fakeKokoro(slowVoice?: Promise<void>) {
  const heard: { style: Float32Array; input_ids: object; speed: number }[] = [];
  const tts = {
    model: async (i: { style: Float32Array; input_ids: object; speed: number }) => { heard.push(i); return { waveform: { data: new Float32Array(1) } }; },
    _validate_voice: (v: string) => { if (!["af_heart", "bm_george"].includes(v)) throw new Error(`no voice ${v}`); },
    async generate(text: string, o: { voice?: string; speed?: number } = {}) {
      this._validate_voice(o.voice ?? "af_heart");
      return this.generate_from_ids({ dims: [1, text.length + 2] }, o);
    },
    async generate_from_ids(ids: { dims: number[] }, { voice = "af_heart", speed = 1 }: { voice?: string; speed?: number } = {}) {
      if (slowVoice) await slowVoice;
      const n = Math.min(Math.max(ids.dims.at(-1)! - 2, 0), ROWS - 1);
      return this.model({ input_ids: ids, style: row(voice, n), speed });
    },
  };
  return { tts, heard, rows: () => heard.map((h) => h.style[0]) };
}
const chunks = ["Sure.", "That works for me, and here is why it does.", "x".repeat(200)];

describe("Kokoro style row", () => {
  it("drifts with chunk length unpinned", async () => {
    const { tts, rows } = fakeKokoro();
    for (const c of chunks) await tts.generate(c);
    expect(new Set(rows()).size).toBe(chunks.length);
  });

  it("stays on one row for every chunk length once pinned", async () => {
    const { tts, rows } = fakeKokoro();
    pinKokoroStyle(tts as never);
    for (const c of chunks) await tts.generate(c, { voice: "af_heart" });
    expect(rows()).toEqual(chunks.map(() => STYLE_TOKENS));
  });

  it("reuses the one style object and leaves ids and speed alone", async () => {
    const { tts, heard } = fakeKokoro();
    pinKokoroStyle(tts as never);
    await tts.generate(chunks[0]!, { speed: 1.25 });
    await tts.generate(chunks[2]!, { speed: 0.9 });
    expect(heard).toHaveLength(2);
    expect(heard[0]!.style).toBe(heard[1]!.style);
    expect(heard.map((h) => h.speed)).toEqual([1.25, 0.9]);
    expect(heard.map((h) => (h.input_ids as { dims: number[] }).dims[1])).toEqual([chunks[0]!.length + 2, chunks[2]!.length + 2]);
  });

  it("runs the model only for real text, not to find the row", async () => {
    const { tts, heard } = fakeKokoro();
    pinKokoroStyle(tts as never);
    await tts.generate("Hi.", { voice: "af_heart" });
    expect(heard).toHaveLength(1);
  });

  it("keeps a row per voice and defaults to af_heart", async () => {
    const { tts, rows } = fakeKokoro();
    pinKokoroStyle(tts as never);
    await tts.generate("Short.", { voice: "bm_george" });
    await tts.generate("A much longer sentence than the last one was.");
    await tts.generate("Short again.", { voice: "bm_george" });
    expect(rows()).toEqual([1000 + STYLE_TOKENS, STYLE_TOKENS, 1000 + STYLE_TOKENS]);
  });

  it("pins both of two overlapping calls, as a warmup and a reply can overlap", async () => {
    const g = gate();
    const { tts, rows } = fakeKokoro(g.wait);
    pinKokoroStyle(tts as never);
    const calls = Promise.all([tts.generate("Hi.", { voice: "af_heart" }), tts.generate("x".repeat(150), { voice: "bm_george" }), tts.generate("x".repeat(90), { voice: "af_heart" })]);
    g.open();
    await calls;
    expect([...rows()].sort((a, b) => a! - b!)).toEqual([STYLE_TOKENS, STYLE_TOKENS, 1000 + STYLE_TOKENS]);
  });

  it("does not load the row of a voice kokoro-js would refuse", async () => {
    const { tts, heard } = fakeKokoro();
    pinKokoroStyle(tts as never);
    await expect(tts.generate_from_ids({ dims: [1, 12] }, { voice: "nope" })).rejects.toThrow("no voice");
    expect(heard).toHaveLength(0);
  });

  it("recovers when finding the row throws", async () => {
    const { tts, rows } = fakeKokoro();
    const real = tts.generate_from_ids.bind(tts);
    let fail = true;
    tts.generate_from_ids = (ids, o) => { if (fail && ids.dims[1] === STYLE_TOKENS + 2) { fail = false; throw new Error("offline"); } return real(ids, o); };
    pinKokoroStyle(tts as never);
    await expect(tts.generate("Hi.", { voice: "af_heart" })).rejects.toThrow("offline");
    await tts.generate("Hi.", { voice: "af_heart" });
    expect(rows()).toEqual([STYLE_TOKENS]);
  });
});
