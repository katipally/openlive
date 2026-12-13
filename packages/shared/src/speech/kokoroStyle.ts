// The style row both Kokoro paths pin to: the browser (apps/web/src/lib/live/kokoroStyle.ts)
// and the native voices.bin (services/agent/src/voice/kokoro-style.ts). Kokoro picks a
// voice's row by each text's phoneme count, so unpinned chunks of different lengths
// sound like different voices. A mid-range row; both runtimes index rows by phoneme count.
export const KOKORO_STYLE_TOKENS = 128;
