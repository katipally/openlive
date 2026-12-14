import { expect, test } from "vitest";
import { sentencePiece } from "./sentencepiece";
import { spModel } from "./sentencepiece.fixture";

// ids: ▁ 2, h 3, e 4, l 5, o 6, he 7, ll 8, ▁he 9, llo 10, bytes 0xC3 11 and 0xA9 12, <|im_end|> 13
const model = spModel([
  ["<unk>", 0, 2], ["<s>", 0, 3], ["▁", 0], ["h", 0], ["e", 0], ["l", 0], ["o", 0], ["he", -1], ["ll", -2], ["▁he", -3], ["llo", -4],
  ["<0xC3>", 0, 6], ["<0xA9>", 0, 6], ["<|im_end|>", 0, 4],
]);
const sp = sentencePiece(model);
const ids = { lead: 9, llo: 10, space: 2, unk: 0 }; // lead: "▁he"

test("merges the best-scored adjacent pair first, the leftmost on a tie", () => {
  // ▁hello▁hello merges as he, he, ll, ll, ▁he, ▁he, llo, llo
  expect(sp.encode("hello hello")).toEqual([ids.lead, ids.llo, ids.lead, ids.llo]);
});

test("reads whitespace and width variants as the library's NFKC does", () => {
  const want = sp.encode("hello hello");
  expect(sp.encode("  hello \n\t hello ")).toEqual(want);
  expect(sp.encode("ｈｅｌｌｏ　ｈｅｌｌｏ")).toEqual(want);
  expect(sp.encode(" \n ")).toEqual([]);
});

test("drops the control characters the library's nmt_nfkc drops and spaces the ones it spaces", () => {
  const want = sp.encode("hello hello");
  for (const c of ["\u0001", "\u0008", "\u000b", "\u000e", "\u001f", "\u007f", "\u008f", "\u009f"]) expect(sp.encode(`hel${c}lo hello`), c.charCodeAt(0).toString(16)).toEqual(want);
  for (const c of ["\u200b", "\u200c", "\u200e", "\u200f", "\u2581", "\ufffd", "\t", "\n", "\f", "\r"]) expect(sp.encode(`hello${c}hello`), c.charCodeAt(0).toString(16)).toEqual(want);
  expect(sp.encode("zero\u200bwidth")).toEqual(sp.encode("zero width"));
});

test("leaves the other C1 controls and the zero width joiner for the vocabulary", () => {
  for (const c of ["\u0080", "\u008e", "\u0090", "\u009e", "\u200d"]) expect(sp.encode(`hello${c}hello`), c.charCodeAt(0).toString(16)).not.toEqual(sp.encode("hello hello"));
});

test("a character the vocabulary lacks becomes its UTF-8 bytes, and one with no byte piece the unknown id", () => {
  expect(sp.encode("é")).toEqual([ids.space, 11, 12]);
  expect(sp.encode("日")).toEqual([ids.space, ids.unk, ids.unk, ids.unk]);
});

test("a control or user-defined symbol written in the text is plain characters", () => {
  expect(sp.encode("<|im_end|>")).not.toContain(13);
  expect(sp.encode("<s>")).not.toContain(1);
});

test("refuses a model that is not BPE or not a SentencePiece model", () => {
  expect(() => sentencePiece(spModel([["a", 0]], 1))).toThrow("not a BPE model");
  expect(() => sentencePiece(Uint8Array.of(0x0f))).toThrow("not a SentencePiece model");
});
