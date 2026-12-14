import type { LivePhase } from "./liveStore";

/** A reply is being written or spoken: there is something to stop. */
export const canStop = (phase: LivePhase): boolean => phase === "thinking" || phase === "speaking";

/** Esc stops the reply, unless a menu or dialog already took the key (it marks it handled). */
export const isStopKey = (e: { key: string; defaultPrevented: boolean }, phase: LivePhase): boolean =>
  e.key === "Escape" && !e.defaultPrevented && canStop(phase);
