import { expect, test } from "vitest";
import { chatsLost, clearAllRow } from "./clearAll";

test("Clear all shows only with something kept, and is disabled when the one in use is all there is", () => {
  expect(clearAllRow(undefined, "conversations")).toBeNull();
  expect(clearAllRow(0, "dictations")).toBeNull();
  expect(clearAllRow(1, "dictations")).toEqual({ detail: "Deletes every kept dictation", confirm: "Delete it", disabled: false });
  expect(clearAllRow(3, "dictations")).toMatchObject({ confirm: "Delete all 3", disabled: false });
  expect(clearAllRow(1, "conversations", "open")).toEqual({ detail: "Only the open conversation is left, and it stays", confirm: "", disabled: true });
  expect(clearAllRow(1, "sessions", "running")).toMatchObject({ disabled: true });
  expect(clearAllRow(2, "sessions", "running")).toEqual({ detail: "Deletes every kept session but the running one", confirm: "Delete it", disabled: false });
  expect(clearAllRow(5, "conversations", "open")).toMatchObject({ confirm: "Delete all 4" });
});

test("a shorter retention counts the chats it would delete, never the open one", () => {
  const now = Date.parse("2026-06-10T12:00:00Z");
  const chats = [
    { id: "a", updatedAt: "2026-06-10T11:00:00Z" },
    { id: "b", updatedAt: "2026-06-08T12:00:00Z" },
    { id: "c", updatedAt: "2026-05-01T12:00:00Z" },
  ];
  expect(chatsLost(chats, "forever", now)).toBe(0);
  expect(chatsLost(chats, "off", now)).toBe(3);
  expect(chatsLost(chats, "off", now, "a")).toBe(2);
  expect(chatsLost(chats, "day", now)).toBe(2);
  expect(chatsLost(chats, "week", now)).toBe(1);
  expect(chatsLost(chats, "month", now)).toBe(1);
  expect(chatsLost([], "off", now)).toBe(0);
});
