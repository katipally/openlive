// Whether a native engine's failure would repeat on every call, so the session
// should stop trying that engine: it is not downloaded, cannot run here or
// failed to load on the CPU (409), the request can never be served (400), what
// it names is gone (404: a deleted voice profile), or no agent answers behind
// the web proxy (502). A timeout or a 500 is a one-off, tried again. Pure.
export function failureIsLasting(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return status === 400 || status === 404 || status === 409 || status === 502;
}

/** The engine is not downloaded (the agent's 409): an expected fallback that
 *  Settings and the call lobby offer to fix, not an error. A 409 that
 *  says the engine failed to load or cannot run here is a real failure. Pure. */
export const notDownloaded = (err: unknown): boolean => {
  const e = err as { status?: unknown; message?: unknown } | null;
  return e?.status === 409 && !/^engine-(failed|not-runnable)$/.test(String(e.message));
};
