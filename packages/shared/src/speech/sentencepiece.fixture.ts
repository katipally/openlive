// A SentencePiece model (the tokenizer.model protobuf) built from a piece list, for tests.
const varint = (n: number): number[] => (n > 0x7f ? [(n & 0x7f) | 0x80, ...varint(Math.floor(n / 128))] : [n]);
const field = (no: number, bytes: number[]) => [...varint((no << 3) | 2), ...varint(bytes.length), ...bytes];

/** `pieces`: [text, score, type]; type 1 normal, 2 unknown, 3 control, 4 user-defined, 6 byte. `model` 2 is BPE. */
export function spModel(pieces: Array<[string, number, number?]>, model = 2): Uint8Array {
  const text = new TextEncoder();
  return Uint8Array.from([
    ...pieces.flatMap(([t, score, type]) => field(1, [...field(1, [...text.encode(t)]), 21, ...new Uint8Array(new Float32Array([score]).buffer), ...(type ? [24, type] : [])])),
    ...field(2, [24, model]),
  ]);
}
