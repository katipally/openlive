// The style row the browser Kokoro pins to (apps/web/src/lib/live/kokoroStyle.ts). Kokoro picks a
// voice's row by each text's phoneme count, so unpinned chunks of different lengths
// sound like different voices. A mid-range row indexed by phoneme count.
export const KOKORO_STYLE_TOKENS = 128;
