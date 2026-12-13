// Encoder for a SentencePiece BPE model (the tokenizer.model protobuf), enough
// for MOSS-TTS-Nano's: NFKC, a dummy "▁" prefix, whitespace collapsed to "▁",
// merges by piece score, bytes for a character the vocabulary lacks. Its
// 16384 pieces: this algorithm gave the library's ids on both sample texts of the
// model's manifest (checked in Python, 2026-12-13). The library itself needs a wasm
// or native build; this reads the one format the model ships directly.
// Pieces the library matches in raw text (<|im_end|> and the other user-defined
// symbols) are plain characters here, so spoken text can never write a control token.

const NORMAL = 1;
const UNKNOWN = 2;
const BYTE = 6;
const BPE = 2;

// The library's nmt_nfkc rules, before NFKC: these control and format characters are dropped, these
// become a space (a literal ▁ too, as the library reads it), everything else (U+0080-008E, U+0090-009E, U+200D) is left alone (measured against it).
const CONTROLS = /[\u0001-\u0008\u000b\u000e-\u001f\u007f\u008f\u009f]/g;
const SPACED = /[\t\n\f\r\u200b\u200c\u200e\u200f\u2581\ufffd]/g;

/** The fields of one protobuf message: varints as numbers, anything else as its bytes. */
function* fields(b: Uint8Array): Generator<[field: number, value: number | Uint8Array]> {
  let i = 0;
  const varint = () => {
    let r = 0;
    for (let s = 0; ; s += 7) {
      const c = b[i++]!;
      r += (c & 0x7f) * 2 ** s;
      if (c < 0x80) return r;
    }
  };
  while (i < b.length) {
    const key = varint(), field = Math.floor(key / 8);
    switch (key & 7) {
      case 0: yield [field, varint()]; break;
      case 1: i += 8; break;
      case 2: { const n = varint(); yield [field, b.subarray(i, i += n)]; break; }
      case 5: yield [field, b.subarray(i, i += 4)]; break;
      default: throw new Error("tokenizer.model is not a SentencePiece model");
    }
  }
}

export interface SentencePiece { encode(text: string): number[] }

/** O(pieces) to parse. */
export function sentencePiece(model: Uint8Array): SentencePiece {
  const utf8 = new TextDecoder(), bytesOf = new TextEncoder();
  const score: number[] = [];
  const ids = new Map<string, number>(); // the merge candidates: normal pieces only
  const byteId: number[] = [];
  let unk = 0, type: unknown;
  for (const [field, v] of fields(model)) {
    if (field === 2) for (const [f, x] of fields(v as Uint8Array)) if (f === 3) type = x;
    if (field !== 1) continue;
    let text = "", kind = NORMAL, s = 0;
    for (const [f, x] of fields(v as Uint8Array)) {
      if (f === 1) text = utf8.decode(x as Uint8Array);
      else if (f === 2) s = new DataView((x as Uint8Array).buffer, (x as Uint8Array).byteOffset).getFloat32(0, true);
      else if (f === 3) kind = x as number;
    }
    const id = score.push(s) - 1;
    if (kind === NORMAL) ids.set(text, id);
    else if (kind === UNKNOWN) unk = id;
    else if (kind === BYTE) byteId[parseInt(text.slice(3, 5), 16)] = id;
  }
  if (type !== BPE) throw new Error("tokenizer.model is not a BPE model");

  return {
    /** O(n log n) in the characters of `text`: a heap of adjacent pairs, best score first, leftmost on a tie. */
    encode(text) {
      const norm = text.replace(CONTROLS, "").replace(SPACED, " ").normalize("NFKC").trim().replace(/\s+/g, " ");
      if (!norm) return [];
      const sym: Array<string | null> = Array.from(`▁${norm.replaceAll(" ", "▁")}`);
      const n = sym.length, next = Array.from(sym, (_, i) => i + 1), prev = Array.from(sym, (_, i) => i - 1);
      const heap: Array<{ s: number; l: number; r: number; text: string }> = [];
      const before = (a: (typeof heap)[number], b: (typeof heap)[number]) => a.s > b.s || (a.s === b.s && a.l < b.l);
      const push = (l: number, r: number) => {
        const merged = sym[l]! + sym[r]!, id = ids.get(merged);
        if (id === undefined) return;
        let i = heap.push({ s: score[id]!, l, r, text: merged }) - 1;
        while (i > 0 && before(heap[i]!, heap[(i - 1) >> 1]!)) { const p = (i - 1) >> 1; [heap[i], heap[p]] = [heap[p]!, heap[i]!]; i = p; }
      };
      const pop = () => {
        const top = heap[0]!, last = heap.pop()!;
        if (heap.length) {
          heap[0] = last;
          for (let i = 0; ;) {
            let m = i;
            for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && before(heap[c]!, heap[m]!)) m = c;
            if (m === i) break;
            [heap[i], heap[m]] = [heap[m]!, heap[i]!];
            i = m;
          }
        }
        return top;
      };
      for (let i = 0; i + 1 < n; i++) push(i, i + 1);
      while (heap.length) {
        const { l, r, text: merged } = pop();
        if (sym[l] === null || sym[r] === null || next[l] !== r || sym[l]! + sym[r]! !== merged) continue; // a stale pair
        sym[l] = merged;
        sym[r] = null;
        next[l] = next[r]!;
        if (next[r]! < n) prev[next[r]!] = l;
        if (prev[l]! >= 0) push(prev[l]!, l);
        if (next[l]! < n) push(l, next[l]!);
      }
      const out: number[] = [];
      for (let i = 0; i < n; i = next[i]!) {
        const piece = sym[i]!, id = ids.get(piece);
        if (id !== undefined) out.push(id);
        else for (const byte of bytesOf.encode(piece)) out.push(byteId[byte] ?? unk);
      }
      return out;
    },
  };
}
