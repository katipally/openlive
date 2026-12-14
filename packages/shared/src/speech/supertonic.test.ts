import { expect, test } from "vitest";
import { preprocess, textIds } from "./supertonic";

test("every apostrophe the indexer lacks folds to the ASCII one, Ukrainian's modifier letter included", () => {
  expect(preprocess("пʼять, п’ять, п‘ять", "uk")).toBe("<uk>п'ять, п'ять, п'ять.</uk>");
});

test("Russian text is tagged with its language", () => {
  expect(preprocess("Привет, мир", "ru")).toBe("<ru>Привет, мир.</ru>");
});

test("Arabic semicolon and decimal and thousands separators never reach the indexer", () => {
  expect(preprocess("قال؛ نعم ١٢٫٥ و ١٬٢٣٤", "ar")).toBe("<ar>قال, نعم ١٢.٥ و ١٢٣٤.</ar>");
});

test("characters the indexer lacks are skipped, not sent as -1", () => {
  expect(textIds("\u0000\u0001\u0002\u{1F600}", [-1, 5, 6])).toEqual([5n, 6n]);
});
