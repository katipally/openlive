import { describe, expect, it } from "vitest";
import type { LivePhase } from "./liveStore";
import { canStop, isStopKey } from "./stopReply";

const PHASES: LivePhase[] = ["off", "connecting", "loading", "reconnecting", "idle", "listening", "thinking", "speaking"];

describe("canStop", () => {
  it("is true only while a reply is being written or spoken", () => {
    expect(PHASES.filter(canStop)).toEqual(["thinking", "speaking"]);
  });
});

describe("isStopKey", () => {
  it("is Esc during a reply", () => {
    expect(isStopKey({ key: "Escape", defaultPrevented: false }, "speaking")).toBe(true);
    expect(isStopKey({ key: "Escape", defaultPrevented: false }, "thinking")).toBe(true);
  });
  it("leaves Esc alone when there is no reply, or a menu or dialog already used it", () => {
    expect(isStopKey({ key: "Escape", defaultPrevented: false }, "idle")).toBe(false);
    expect(isStopKey({ key: "Escape", defaultPrevented: true }, "speaking")).toBe(false);
    expect(isStopKey({ key: "m", defaultPrevented: false }, "speaking")).toBe(false);
  });
});
