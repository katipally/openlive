// Browser-only config for the voice pipeline (VAD · STT · turn · TTS).
// Owned by the renderer because it drives the whole pipeline: the in-browser
// models run here, and the native engines are stateless calls to the local
// agent. Saved in ui.json's voice group (lib/prefs.ts). Read fresh on
// each TTS/turn call so a settings change applies to
// the next spoken sentence with no restart; VAD knobs are baked into MicVAD at
// construction, so they apply on the next session start.

import { LANGUAGE_CODES, type LanguageCode } from "@openlive/shared";
import type { LexiconEntry } from "@openlive/shared/speech/lexicon";
import { PHONON_DEFAULT_VOICE, PHONON_VOICES } from "@openlive/shared/speech/phonon";
import { useVoicePrefs } from "../prefs";

export type WhisperSize = "tiny" | "base" | "small" | "large-v3-turbo";
export const WHISPER_SIZE_IDS: readonly WhisperSize[] = ["tiny", "base", "small", "large-v3-turbo"];
export type VadModel = "v6" | "v5";
export const VAD_MODEL_IDS: readonly VadModel[] = ["v6", "v5"];
/** The voiceprint (voiceprint.ts): "label" tags each turn you or another
 *  voice; "gate" also lets only the enrolled user start turns and barge in. */
export type VoiceprintMode = "off" | "label" | "gate";
export const VOICEPRINT_MODES: readonly VoiceprintMode[] = ["off", "label", "gate"];
/** The agent's speaker embedding model behind it (services/agent/src/voice/native-models.ts). */
export const VOICEPRINT_ENGINE = "speaker-campplus-zh-en";
/** Side talk (addressee.ts): "ignore" drops a sentence the agent judges was
 *  said to someone else in the room, or to no one; "shadow" judges each one
 *  the same and drops none, for the judgment log (`sideTalkLog`). */
export type SideTalk = "off" | "shadow" | "ignore";
/** The agent's sentence embedding model behind it (services/agent/src/voice/native-models.ts). */
export const ADDRESSEE_ENGINE = "addressee-mpnet-multi-int8";
export type TurnEngine = "smart-turn" | "silence";
export type Stage = "stt" | "tts";

/** An engine and the variant of it in use. `variants` remembers the last
 *  variant picked per family, so switching back to a family restores it.
 *  `displaced` is the variant a language switch moved the stage off, which the
 *  next switch to a language it speaks puts back; any pick of the user's clears it. */
export interface StageChoice { family: string; variant: string; variants: Record<string, string>; displaced?: string }

export interface PipelineConfig {
  language: LanguageCode;                                        // what the user speaks, and what every stage (and the reply) follows
  stt: StageChoice & { whisperSize: WhisperSize };               // STT engine; Whisper's size (applies on reload)
  tts: StageChoice & { voice: string; speed: number };           // TTS engine + voice id ("" = the engine's own pick) + speaking rate
  turn: { engine: TurnEngine; threshold: number; holdMs: number; backchannels: boolean }; // Smart-Turn (semantic) vs silence timeout; sigmoid cutoff (0..1); max mid-thought hold before auto-send; say "mm-hmm" at held pauses
  vad: { model: VadModel; speechThreshold: number; redemptionMs: number }; // Silero weights + sensitivity + trailing silence before a turn ends
  voiceprint: VoiceprintMode;                                    // who may start turns: anyone, or only the enrolled user
  sideTalk: SideTalk;                                            // whether a sentence said to someone else is dropped
  sideTalkLog: boolean;                                          // keep each side talk judgment on the agent, to train the user's own head
  pronunciations: LexiconEntry[];                                // the user's dictionary: how the voice says a word or name
  allowRestricted: boolean;                                      // the user's OK to pick models under a restricted license (`restricted`)
}

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  language: "en",
  stt: { family: "whisper", variant: "whisper", variants: { whisper: "whisper" }, whisperSize: "base" },
  tts: { family: "phonon", variant: "phonon-31m-en", variants: { phonon: "phonon-31m-en" }, voice: PHONON_DEFAULT_VOICE, speed: 1 },
  // Backchannels are off by default: they are new to the call (tools/converse measures them).
  turn: { engine: "smart-turn", threshold: 0.5, holdMs: 4000, backchannels: false },
  vad: { model: "v6", speechThreshold: 0.5, redemptionMs: 550 },
  voiceprint: "off",
  // Off by default: on the eval's synthetic set it caught 23% of English side
  // talk, far short of the 60% aimed for (tools/addressee, docs/ARCHITECTURE.md).
  sideTalk: "off",
  sideTalkLog: false,
  pronunciations: [],
  allowRestricted: false,
};

/** The languages a session can run in, named in English and in their own script. */
export const CURATED_LANGUAGES: { code: LanguageCode; name: string; native: string }[] = [
  { code: "en", name: "English", native: "English" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "fr", name: "French", native: "Français" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "zh", name: "Chinese (Mandarin)", native: "中文" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "ar", name: "Arabic", native: "العربية" },
];

// Defaults are tuned for modest devices; the bigger models are opt-in for machines
// that can carry them (WebGPU only — WASM always runs tiny regardless).
export const WHISPER_SIZES: { id: WhisperSize; name: string }[] = [
  { id: "tiny", name: "Tiny: fastest, least accurate" },
  { id: "base", name: "Base: balanced, default" },
  { id: "small", name: "Small: more accurate, heavier" },
  { id: "large-v3-turbo", name: "Large v3 Turbo: best accuracy, multilingual" },
];
// vad-web ships Silero v6.2 as "v6"; same network and frame size as v5, only
// retrained weights, so v5 stays selectable for A/B on hardware where v6 misbehaves.
export const VAD_MODELS: { id: VadModel }[] = [{ id: "v6" }, { id: "v5" }];
export const TURN_ENGINES: { id: TurnEngine }[] = [{ id: "smart-turn" }, { id: "silence" }];

// Turn-taking presets, the "Wait before answering" of Chat and Flow alike: one
// knob for the three raw values (trailing silence, end-of-turn threshold,
// mid-thought hold). Derived, not stored: the active preset is whichever one
// matches the current values ("custom" otherwise), so editing a raw slider
// naturally drops out of the preset.
export interface TurnPresetValues { redemptionMs: number; threshold: number; holdMs: number }
export type TurnPresetId = "patient" | "even" | "quick";
export const TURN_PRESETS: { id: TurnPresetId; name: string; desc: string; values: TurnPresetValues }[] = [
  { id: "patient", name: "Patient", desc: "Waits you out", values: { redemptionMs: 800, threshold: 0.65, holdMs: 6000 } },
  { id: "even", name: "Even", desc: "Give and take", values: { redemptionMs: 550, threshold: 0.5, holdMs: 4000 } },
  { id: "quick", name: "Quick", desc: "Replies fast", values: { redemptionMs: 350, threshold: 0.35, holdMs: 2500 } },
];
/** The preset `v` matches, or "custom". O(presets). */
export function turnPresetOf(v: TurnPresetValues): TurnPresetId | "custom" {
  const hit = TURN_PRESETS.find((p) => p.values.redemptionMs === v.redemptionMs && p.values.threshold === v.threshold && p.values.holdMs === v.holdMs);
  return hit?.id ?? "custom";
}
/** The shared wait before answering, as the pipeline config holds it. */
export const sharedWait = (c: PipelineConfig): TurnPresetValues =>
  ({ redemptionMs: c.vad.redemptionMs, threshold: c.turn.threshold, holdMs: c.turn.holdMs });
export const activeTurnPreset = (c: PipelineConfig): TurnPresetId | "custom" => turnPresetOf(sharedWait(c));
/** `c` with the shared wait set to `v`. Pure. */
export const withWait = (c: PipelineConfig, v: TurnPresetValues): PipelineConfig =>
  ({ ...c, vad: { ...c.vad, redemptionMs: v.redemptionMs }, turn: { ...c.turn, threshold: v.threshold, holdMs: v.holdMs } });

/** `accent` is an English accent; a voice that is no accent's (a Supertonic style reads every language) has none. */
export interface VoiceOption { id: string; name: string; accent?: string; gender: "Female" | "Male" }

/** A voice's line under its name: "American · Female", or just the gender with no accent. */
export const voiceTag = (v: VoiceOption): string => [v.accent, v.gender].filter(Boolean).join(" · ");

// The 28 English Kokoro voices shipped in kokoro-js 1.2.1 (its `.voices` getter).
// ponytail: hardcoded — stable for this model version; update the list if kokoro-js
// changes its English set. Non-English .bin voices exist but the English-only
// assistant phonemizes them poorly, so they're intentionally omitted.
const VOICE_IDS = [
  "af_heart", "af_alloy", "af_aoede", "af_bella", "af_jessica", "af_kore", "af_nicole", "af_nova", "af_river", "af_sarah", "af_sky",
  "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael", "am_onyx", "am_puck", "am_santa",
  "bf_emma", "bf_isabella", "bf_alice", "bf_lily",
  "bm_george", "bm_lewis", "bm_daniel", "bm_fable",
];
export const KOKORO_VOICES: VoiceOption[] = VOICE_IDS.map((id) => ({
  id,
  name: id.slice(3).replace(/^./, (c) => c.toUpperCase()),
  accent: id[0] === "b" ? "British" : "American",
  gender: id[1] === "f" ? "Female" : "Male",
}));

// Supertonic's ten preset styles (supertonic-3). Faster/lower-latency than Kokoro;
// a style is a speaker, not a language, so each reads every language Supertonic does.
export const SUPERTONIC_VOICES: VoiceOption[] = (["M1", "M2", "M3", "M4", "M5", "F1", "F2", "F3", "F4", "F5"] as const).map((id) => ({
  id,
  name: `${id[0] === "M" ? "Male" : "Female"} ${id[1]}`,
  gender: id[0] === "M" ? "Male" : "Female",
}));

// Pocket TTS clones one of the reference clips its archive ships. Its French
// clip (hibiki) is left out: the assistant speaks English only.
export const POCKET_VOICES: VoiceOption[] = [
  { id: "bria", name: "Bria", accent: "American", gender: "Female" },
  { id: "loona", name: "Loona", accent: "American", gender: "Female" },
];
// Kitten TTS Nano's eight voices, in the agent's speaker-id order.
export const KITTEN_VOICES: VoiceOption[] = ([
  ["jasper", "Male"], ["bella", "Female"], ["bruno", "Male"], ["luna", "Female"],
  ["hugo", "Male"], ["rosie", "Female"], ["leo", "Male"], ["kiki", "Female"],
] as const).map(([id, gender]) => ({ id, name: id[0]!.toUpperCase() + id.slice(1), accent: "American", gender }));

// Phonon's curated voices (speech/phonon.ts), as the agent lists them. A voice
// is a precomputed style: each reads English whatever its own accent.
export const PHONON_VOICE_OPTIONS: VoiceOption[] = PHONON_VOICES.map((v) => ({
  id: v.id, name: v.name, accent: v.accent, gender: v.gender === "female" ? "Female" : "Male",
}));

// ── engine families ──────────────────────────────────────────────────────────
// Whisper, Kokoro, Supertonic run in the browser (one variant each, its id the
// family's); the rest run on the local agent, which lists the same families
// with sizes, licenses, voices and install state (GET /api/voice/engines). The
// native rows below mirror services/agent/src/voice/native-models.ts, cut to
// the curated languages, so a config validates with the agent offline;
// services/agent/src/voice/web-catalog.test.ts keeps the two in step.

/** `restricted`: its license is outside MIT, Apache, BSD and CC BY (engineMenu.ts
 *  licenseTag), so it is picked only once the user allows it. */
export interface EngineVariantInfo { id: string; languages: readonly LanguageCode[]; streaming?: boolean; legacy?: string; restricted?: true }
export interface EngineFamilyInfo {
  id: string;
  stage: Stage;
  name: string;
  native: boolean;
  /** The model's license, shown on its engine card (Piper's differs per voice). */
  note?: string;
  licenseUrl?: string;
  /** What a restricted variant's license limits, said before the user allows it. */
  restriction?: string;
  variants: EngineVariantInfo[];
  defaultVariant: string;
  /** A language whose default is not `defaultVariant` (Piper's voices are one language each). */
  byLanguage?: Partial<Record<LanguageCode, string>>;
  /** Voices known without the agent; a family without them lists its voices in the agent's catalog. */
  voices?: VoiceOption[];
  defaultVoice?: string;
  /** A browser engine the agent can also run on this computer, once downloaded there (models.ts agentCopy). */
  onAgent?: true;
  /** A native engine with no browser build: without the agent, or where it cannot run it, a browser voice stands in (models.ts asRun). */
  agentOnly?: true;
  /** false: the voice has a fixed pace; the speaking speed does not reach it. */
  speed?: false;
}

const ALL = LANGUAGE_CODES;
const EN: readonly LanguageCode[] = ["en"];
const langs = (s: string) => s.split(" ") as LanguageCode[];
const variants = (ids: string, languages: readonly LanguageCode[], extra: Omit<EngineVariantInfo, "id" | "languages"> = {}) =>
  ids.split(" ").map((id) => ({ id, languages, ...extra }));
const one = (id: string, languages: readonly LanguageCode[]): EngineVariantInfo[] => [{ id, languages }];
const restrict = (vs: EngineVariantInfo[]): EngineVariantInfo[] => vs.map((v) => ({ ...v, restricted: true }));
const PIPER_IDS = "en_US-lessac-low-int8 en_US-lessac-medium-int8 en_US-lessac-high-int8 en_US-amy-low-int8 en_US-amy-medium-int8 "
  + "en_US-ryan-low-int8 en_US-ryan-medium-int8 en_US-ryan-high-int8 en_US-libritts_r-medium-int8 es_ES-davefx-medium-int8 "
  + "es_ES-sharvard-medium-int8 es_AR-daniela-high-int8 fr_FR-siwis-low-int8 fr_FR-siwis-medium-int8 fr_FR-tom-medium-int8 "
  + "fr_FR-upmc-medium-int8 de_DE-thorsten-low-int8 de_DE-thorsten-medium-int8 de_DE-thorsten-high-int8 de_DE-kerstin-low-int8 "
  + "de_DE-ramona-low-int8 it_IT-paola-medium-int8 it_IT-riccardo-x_low-int8 pt_BR-faber-medium-int8 pt_BR-cadu-medium-int8 "
  + "pt_PT-tugao-medium-int8 hi_IN-pratham-medium-int8 hi_IN-priyamvada-medium-int8 hi_IN-rohan-medium-int8 "
  + "zh_CN-chaowen-medium-int8 zh_CN-xiao_ya-medium-int8 zh_CN-huayan-medium uk_UA-lada-x_low-int8 "
  + "ru_RU-denis-medium-int8 ru_RU-dmitri-medium-int8";
// Voices whose own data is CC0, CC BY or BSD-style, whatever voice they were
// fine-tuned from; the rest are research-only, non-commercial, share-alike,
// AGPL or unknown (licenses in native-models.ts PIPER).
const PIPER_OPEN = new Set(["en_US-libritts_r", "es_ES-davefx", "es_ES-sharvard", "fr_FR-siwis", "de_DE-thorsten", "de_DE-kerstin",
  "de_DE-ramona", "it_IT-riccardo", "pt_BR-faber", "pt_BR-cadu", "pt_PT-tugao", "zh_CN-chaowen", "uk_UA-lada",
  "ru_RU-denis", "ru_RU-dmitri"]);
const KOKORO_MULTI = langs("en es fr hi it pt zh");

export const STT_FAMILIES: EngineFamilyInfo[] = [
  { id: "whisper", stage: "stt", name: "Whisper", native: false, note: "Apache 2.0", variants: one("whisper", ALL), defaultVariant: "whisper" },
  {
    id: "nemotron", stage: "stt", name: "Nemotron Streaming", native: true, note: "NVIDIA Open Model License",
    licenseUrl: "https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/",
    variants: variants("nemotron-en-80ms-int8 nemotron-en-160ms-int8 nemotron-en-560ms-int8 nemotron-en-1120ms-int8", EN, { streaming: true })
      .map((v) => (v.id === "nemotron-en-160ms-int8" ? { ...v, legacy: "nemotron" } : v)),
    defaultVariant: "nemotron-en-160ms-int8",
  },
  {
    id: "nemotron-3.5", stage: "stt", name: "Nemotron 3.5 Streaming", native: true, note: "OpenMDW-1.1",
    variants: variants("nemotron-3.5-80ms-int8 nemotron-3.5-160ms-int8 nemotron-3.5-320ms-int8 nemotron-3.5-560ms-int8 nemotron-3.5-1120ms-int8", ALL, { streaming: true }),
    defaultVariant: "nemotron-3.5-160ms-int8",
  },
  {
    id: "parakeet", stage: "stt", name: "Parakeet TDT", native: true, note: "CC BY 4.0",
    variants: [
      { id: "parakeet-110m-int8", languages: EN },
      { id: "parakeet-0.6b-v2-int8", languages: EN, legacy: "parakeet" },
      { id: "parakeet-0.6b-v2-fp16", languages: EN },
      { id: "parakeet-0.6b-v3-int8", languages: langs("en es fr de it pt uk ru") },
    ],
    defaultVariant: "parakeet-0.6b-v2-int8",
  },
  {
    id: "moonshine", stage: "stt", name: "Moonshine", native: true, note: "MIT",
    variants: [{ id: "moonshine-tiny-en-int8", languages: EN }, { id: "moonshine-base-en-int8", languages: EN, legacy: "moonshine" }],
    defaultVariant: "moonshine-base-en-int8",
  },
  { id: "canary", stage: "stt", name: "Canary", native: true, note: "CC BY 4.0", variants: one("canary-180m-flash-int8", langs("en es de fr")), defaultVariant: "canary-180m-flash-int8" },
];

export const TTS_FAMILIES: EngineFamilyInfo[] = [
  { id: "kokoro", stage: "tts", name: "Kokoro", native: false, note: "Apache 2.0", variants: one("kokoro", EN), defaultVariant: "kokoro", voices: KOKORO_VOICES, defaultVoice: "af_heart" },
  // Verified 2026-09-24 against huggingface.co/Supertone/supertonic-3: 31
  // languages, Chinese not among them; the language rides as a tag (supertonic.ts).
  {
    id: "supertonic", stage: "tts", name: "Supertonic", native: false, variants: one("supertonic", langs("en es fr de it pt hi ja ko uk ru ar")),
    note: "OpenRAIL-M, with use restrictions", licenseUrl: "https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE",
    defaultVariant: "supertonic", voices: SUPERTONIC_VOICES, defaultVoice: "M1", onAgent: true,
  },
  // Cloned voices (Voice Studio): synthesis runs in the local agent service
  // (ZipVoice via sherpa-onnx, English and Chinese); `voice` holds a profile
  // id, and the runtime falls back to a browser voice if it is missing.
  // ZipVoice's code is Apache 2.0; its weights state no license (checked 2026-09-25).
  {
    id: "clone", stage: "tts", name: "Your voice", native: false, note: "ZipVoice, weights' license unstated", licenseUrl: "https://github.com/k2-fsa/ZipVoice",
    restriction: "ZipVoice's weights state no license, and it was trained on Emilia, which is for non-commercial use (CC BY-NC 4.0)",
    variants: restrict(one("clone", langs("en zh"))), defaultVariant: "clone", defaultVoice: "",
  },
  // Native engines: synthesized on the local agent and streamed as it goes, so
  // speech starts before the sentence is finished.
  {
    id: "pocket", stage: "tts", name: "Pocket TTS", native: true, note: "Non-commercial use only (the sherpa-onnx package terms)",
    licenseUrl: "https://huggingface.co/KevinAHM/pocket-tts-onnx/blob/main/onnx/LICENSE", restriction: "The ONNX export it runs is for non-commercial use only",
    variants: restrict([{ id: "pocket-int8", languages: EN, legacy: "pocket" }, { id: "pocket-fp32", languages: EN }]),
    defaultVariant: "pocket-int8", voices: POCKET_VOICES, defaultVoice: "bria",
  },
  {
    id: "kitten", stage: "tts", name: "Kitten TTS", native: true, note: "Apache 2.0",
    variants: [{ id: "kitten-nano-int8", languages: EN, legacy: "kitten" }, ...variants("kitten-micro-fp32 kitten-mini-fp32", EN)],
    defaultVariant: "kitten-nano-int8", voices: KITTEN_VOICES, defaultVoice: "bella",
  },
  {
    id: "piper", stage: "tts", name: "Piper", native: true, note: "License per voice, under Model", licenseUrl: "https://huggingface.co/rhasspy/piper-voices",
    restriction: "Some Piper voices were trained on research-only, non-commercial, share-alike or unknown-license data; each voice's terms are under Model",
    variants: PIPER_IDS.split(" ").map((v) => ({
      id: `piper-${v}`, languages: [v.slice(0, 2) as LanguageCode], ...(PIPER_OPEN.has(v.split("-", 2).join("-")) ? {} : { restricted: true as const }),
    })),
    defaultVariant: "piper-en_US-lessac-medium-int8",
    // Each language's pick; a restricted one (it, hi) waits for the user's OK.
    byLanguage: {
      es: "piper-es_ES-davefx-medium-int8", fr: "piper-fr_FR-siwis-medium-int8", de: "piper-de_DE-thorsten-medium-int8",
      it: "piper-it_IT-paola-medium-int8", pt: "piper-pt_BR-faber-medium-int8", hi: "piper-hi_IN-rohan-medium-int8", zh: "piper-zh_CN-chaowen-medium-int8", uk: "piper-uk_UA-lada-x_low-int8", ru: "piper-ru_RU-denis-medium-int8",
    },
  },
  {
    // Default fp32: the int8 build returned all-NaN audio for short lines, and runs 2x slower (measured 2026-09-24, native-models.ts).
    id: "kokoro-native", stage: "tts", name: "Kokoro (CPU)", native: true, note: "Apache 2.0",
    variants: [{ id: "kokoro-en-v0_19-int8", languages: EN }, ...variants("kokoro-multi-v1_0-int8 kokoro-multi-v1_0", KOKORO_MULTI)],
    defaultVariant: "kokoro-multi-v1_0",
  },
  { id: "matcha", stage: "tts", name: "Matcha", native: true, note: "Apache 2.0", variants: one("matcha-en-ljspeech", EN), defaultVariant: "matcha-en-ljspeech" },
  {
    id: "phonon", stage: "tts", name: "Phonon", native: true, note: "Apache 2.0", variants: one("phonon-31m-en", EN), defaultVariant: "phonon-31m-en",
    voices: PHONON_VOICE_OPTIONS, defaultVoice: PHONON_DEFAULT_VOICE, agentOnly: true, speed: false,
  },
  // The agent only (770 MB of weights). It clones a reference clip, so it speaks the languages it has a voice
  // for (native-models.ts MOSS_VOICES), and those are what is listed here.
  { id: "moss", stage: "tts", name: "MOSS-TTS-Nano", native: true, note: "Apache 2.0", variants: one("moss-tts-nano", langs("en zh")), defaultVariant: "moss-tts-nano", agentOnly: true, speed: false },
];

const FAMILIES: Record<Stage, EngineFamilyInfo[]> = { stt: STT_FAMILIES, tts: TTS_FAMILIES };
// Variant id (and a pre-variant engine id) → its family and entry. O(variants), once.
const VARIANTS = new Map<string, { family: EngineFamilyInfo; variant: EngineVariantInfo }>();
for (const family of [...STT_FAMILIES, ...TTS_FAMILIES]) {
  for (const variant of family.variants) for (const id of [variant.id, variant.legacy]) if (id) VARIANTS.set(id, { family, variant });
}

/** A variant, by its id or the engine id a config saved before variants existed. */
export const variantInfo = (id: string | undefined) => (id ? VARIANTS.get(id) : undefined);
export const familyInfo = (stage: Stage, id: string | undefined) => FAMILIES[stage].find((f) => f.id === id);
/** Runs on the local agent (the browser loads nothing for it). */
export const isNativeVariant = (id: string | undefined) => !!variantInfo(id)?.family.native;
const speaks = (id: string | undefined, lang: LanguageCode) => !!variantInfo(id)?.variant.languages.includes(lang);
export const isRestricted = (id: string | undefined) => !!variantInfo(id)?.variant.restricted;
/** Whether `c` may switch to `id`: open, or restricted and the user allowed those. */
export const permitted = (c: Pick<PipelineConfig, "allowRestricted">, id: string) => c.allowRestricted || !isRestricted(id);

/** The variant a family starts on in `lang`: its language pick, else its
 *  default, else the first variant that speaks `lang`, each only when
 *  unrestricted or `allowRestricted`; else a restricted one that speaks it,
 *  else its default. Only a pick the user confirms reaches a restricted one
 *  (chooseVariant). Pure, O(variants). */
export function defaultVariant(family: EngineFamilyInfo, lang: LanguageCode, allowRestricted = false): string {
  const picks = [family.byLanguage?.[lang], family.defaultVariant, ...family.variants.map((v) => v.id)].filter((id): id is string => !!id && speaks(id, lang));
  return picks.find((id) => permitted({ allowRestricted }, id)) ?? picks[0] ?? family.defaultVariant;
}

/** The variant a click on `family` switches to: the one last picked there if
 *  it speaks the session language and is permitted, else its default for it. Pure. */
export function familyVariant(c: PipelineConfig, stage: Stage, family: EngineFamilyInfo): string {
  const last = c[stage].variants[family.id];
  return last && speaks(last, c.language) && permitted(c, last) ? last : defaultVariant(family, c.language, c.allowRestricted);
}

/** Whether `lang` can be spoken: for a config, per stage; for a variant id, by
 *  that variant; for a family id, by any of its variants. Pure. */
export function languageSupport(target: PipelineConfig, lang: LanguageCode): { stt: boolean; tts: boolean };
export function languageSupport(target: string, lang: LanguageCode): boolean;
export function languageSupport(target: PipelineConfig | string, lang: LanguageCode): boolean | { stt: boolean; tts: boolean } {
  if (typeof target !== "string") return { stt: speaks(target.stt.variant, lang), tts: speaks(target.tts.variant, lang) };
  const family = familyInfo("stt", target) ?? familyInfo("tts", target);
  return family ? family.variants.some((v) => v.languages.includes(lang)) : speaks(target, lang);
}

/** The recommended engines per language: fast and good, on the agent where a
 *  native engine does it better than the browser, and never a restricted one.
 *  Kokoro in the browser is English only, and nothing speaks Japanese or
 *  Korean but Supertonic. */
export const LANGUAGE_DEFAULTS: Record<LanguageCode, Record<Stage, string>> = {
  en: { stt: "parakeet-0.6b-v2-int8", tts: "phonon-31m-en" },
  es: { stt: "parakeet-0.6b-v3-int8", tts: "kokoro-multi-v1_0" },
  fr: { stt: "parakeet-0.6b-v3-int8", tts: "kokoro-multi-v1_0" },
  de: { stt: "parakeet-0.6b-v3-int8", tts: "piper-de_DE-thorsten-medium-int8" },
  it: { stt: "parakeet-0.6b-v3-int8", tts: "kokoro-multi-v1_0" },
  pt: { stt: "parakeet-0.6b-v3-int8", tts: "kokoro-multi-v1_0" },
  hi: { stt: "nemotron-3.5-160ms-int8", tts: "kokoro-multi-v1_0" },
  zh: { stt: "nemotron-3.5-160ms-int8", tts: "kokoro-multi-v1_0" },
  ja: { stt: "nemotron-3.5-160ms-int8", tts: "supertonic" },
  ko: { stt: "nemotron-3.5-160ms-int8", tts: "supertonic" },
  uk: { stt: "parakeet-0.6b-v3-int8", tts: "supertonic" },
  ru: { stt: "parakeet-0.6b-v3-int8", tts: "supertonic" },
  ar: { stt: "nemotron-3.5-160ms-int8", tts: "supertonic" },
};

const PHONON = "phonon-31m-en";
const speaksKokoro = (c: PipelineConfig) => c.tts.family === "kokoro" || c.tts.family === "kokoro-native";

/** Once per home, an English session on Kokoro moves to Phonon, the English
 *  default, and keeps the voice it left (`phonon.was`) for the notice that
 *  offers it back. Every other saved config is decided on the spot (a language
 *  or engine the person chose stays), and so is a computer whose agent says it
 *  cannot run Phonon. Only an agent that has not answered, or does not list
 *  Phonon, leaves it for the next launch (`catalog` null). A pick made after
 *  the move is never undone: the marker stays. O(variants). */
export function movePhononDefault(catalog: NativeCatalog | null): void {
  const { pipeline, phonon } = useVoicePrefs.getState();
  if (phonon) return;
  const decided = (): void => { useVoicePrefs.setState({ phonon: {} }); };
  if (!pipeline) return decided();
  const c = mergePipelineConfig(pipeline);
  if (c.language !== "en" || !speaksKokoro(c)) return decided();
  const status = catalog?.flatMap((f) => f.variants).find((v) => v.id === PHONON);
  if (!status) return;
  if (status.runnable === false) return decided();
  const { tts } = chooseVariant(c, "tts", PHONON);
  // Only the engine fields change, so the rest of what was saved keeps following the defaults.
  useVoicePrefs.setState({
    phonon: { was: { variant: c.tts.variant, voice: c.tts.voice } },
    pipeline: { ...pipeline, tts: { ...obj(pipeline.tts), family: tts.family, variant: tts.variant, variants: tts.variants, voice: tts.voice, displaced: undefined } },
  });
  settled();
}

/** Put the voice `movePhononDefault` left back, variant and voice as they were, and close its notice. */
export function backToKokoro(): void {
  const { pipeline, phonon } = useVoicePrefs.getState();
  const was = phonon?.was;
  if (was && pipeline) {
    const back = chooseVariant(mergePipelineConfig(pipeline), "tts", was.variant);
    savePipelineConfig({ ...back, tts: { ...back.tts, voice: was.voice } });
  }
  useVoicePrefs.setState({ phonon: {} });
}

/** The in-browser voice that stands in for a failed native or cloned one in
 *  `lang`, or null when none speaks it. Pure. */
export const browserTtsFallback = (lang: LanguageCode): string | null => ["kokoro", "supertonic"].find((id) => speaks(id, lang)) ?? null;

// The light native engines a machine without WebGPU runs instead of the
// in-browser models (WASM, single-threaded: ~10x slower than the agent's
// sherpa-onnx, #18). Only each family's own pick: Piper's high tier took 42 s
// to a first sentence where medium took 2.5 s, and the 0.6B models are not
// light. Whisper stands in where none speaks the language.
const LIGHT_NATIVE: Record<Stage, string[]> = { stt: ["moonshine", "canary"], tts: ["piper"] };

/** `c` with each stage moved to a light native engine, for a machine without
 *  WebGPU whose agent (`installed`, null when unreachable) has one for the
 *  language downloaded and permitted. Anything else comes back as `c` itself,
 *  so the caller can tell nothing changed. Pure, O(families x variants). */
export function nativeFirst(c: PipelineConfig, m: { webgpu: boolean; installed: ReadonlySet<string> | null }): PipelineConfig {
  const { installed } = m;
  if (m.webgpu || !installed) return c;
  let out = c;
  for (const stage of ["stt", "tts"] as const) {
    const pick = LIGHT_NATIVE[stage].map((id) => defaultVariant(familyInfo(stage, id)!, c.language, c.allowRestricted))
      .find((id) => speaks(id, c.language) && permitted(c, id) && installed.has(id));
    if (pick) out = chooseVariant(out, stage, pick);
  }
  return out;
}

/** Make `variant` the stage's engine, remembering it for its family. A voice
 *  that the new engine does not have gives way to its default (a native engine
 *  without a static list: "", the agent picks one that speaks the language).
 *  A restricted variant the user has not allowed changes nothing. Pure. */
export function chooseVariant(c: PipelineConfig, stage: Stage, variant: string): PipelineConfig {
  const hit = variantInfo(variant);
  if (hit?.family.stage !== stage || !permitted(c, hit.variant.id)) return c;
  const { family } = hit;
  const id = hit.variant.id;
  const variants = { ...c[stage].variants, [family.id]: id };
  if (stage === "stt") { const { displaced: _, ...stt } = c.stt; return { ...c, stt: { ...stt, family: family.id, variant: id, variants } }; }
  const keep = family.voices ? family.voices.some((v) => v.id === c.tts.voice) : family.id === c.tts.family && id === c.tts.variant;
  const { displaced: _, ...tts } = c.tts;
  return { ...c, tts: { ...tts, family: family.id, variant: id, variants, voice: keep ? c.tts.voice : family.defaultVoice ?? "" } };
}

/** Switch the stage to `family`, on familyVariant. Pure. */
export function chooseFamily(c: PipelineConfig, stage: Stage, family: string): PipelineConfig {
  const f = familyInfo(stage, family);
  return f ? chooseVariant(c, stage, familyVariant(c, stage, f)) : c;
}

/** What the agent says about its engines, as far as picking one needs. */
export type NativeCatalog = readonly { variants: readonly { id: string; installed: boolean; runnable?: boolean }[] }[];
export interface EngineChange { stage: Stage; from: string; to: string; needsDownload: boolean }

/**
 * `c` switched to `lang`, with any engine that cannot speak it swapped for one
 * that can, and what was swapped (for the notice). The user's place is kept:
 * another variant of the same family first, then (from a browser engine) the
 * browser, or (from a native one) the language's recommended engine, then the
 * other (any variant of the recommended engine's family counts); with the
 * agent's `catalog`, only downloaded native engines, and a
 * download only when nothing downloaded speaks it (`needsDownload`); a
 * restricted engine only when the user allowed those.
 * An engine an earlier switch displaced comes back, whatever it was swapped
 * for, once `lang` is one it speaks (never a download the user did not pick).
 * `unsupported` names a stage nothing can do in `lang`. O(variants).
 */
export function pickCompatible(c: PipelineConfig, lang: LanguageCode, catalog?: NativeCatalog): { cfg: PipelineConfig; changes: EngineChange[]; unsupported: Stage[] } {
  const installed = catalog && new Set(catalog.flatMap((f) => f.variants.filter((v) => v.installed).map((v) => v.id)));
  const ready = (id: string) => !installed || !isNativeVariant(id) || installed.has(id);
  let cfg: PipelineConfig = { ...c, language: lang };
  const changes: EngineChange[] = [];
  const unsupported: Stage[] = [];
  for (const stage of ["stt", "tts"] as const) {
    const cur = c[stage].variant;
    const back = c[stage].displaced;
    if (back && speaks(back, lang) && permitted(c, back)) {
      cfg = chooseVariant(cfg, stage, back);
      if (back !== cur) changes.push({ stage, from: cur, to: back, needsDownload: false });
      continue;
    }
    if (speaks(cur, lang)) continue;
    const family = familyInfo(stage, c[stage].family);
    const browser = stage === "stt" ? "whisper" : browserTtsFallback(lang);
    const recommended = LANGUAGE_DEFAULTS[lang][stage];
    // Phonon is the default, not a pick: leaving English lands where Kokoro in the browser did.
    const fromNative = isNativeVariant(cur) && family?.id !== "phonon";
    // An installed sibling of the recommended engine beats a browser model that needs a download.
    const recommendedFamily = [recommended, ...(variantInfo(recommended)?.family.variants.map((v) => v.id) ?? [])];
    const candidates = [
      ...(family ? [defaultVariant(family, lang, c.allowRestricted), ...family.variants.map((v) => v.id)] : []),
      ...(fromNative ? [...recommendedFamily, browser] : [browser, ...recommendedFamily]),
      ...FAMILIES[stage].filter((f) => f.native).flatMap((f) => f.variants.map((v) => v.id)),
    ].filter((id): id is string => !!id && speaks(id, lang) && permitted(c, id));
    const to = candidates.find(ready) ?? candidates[0];
    if (!to) { unsupported.push(stage); continue; }
    cfg = chooseVariant(cfg, stage, to);
    cfg = { ...cfg, [stage]: { ...cfg[stage], displaced: back ?? cur } };
    changes.push({ stage, from: cur, to, needsDownload: !ready(to) });
  }
  return { cfg, changes, unsupported };
}

/** The Whisper build for `size` in `lang`: English-only below large (more
 *  accurate on English), the multilingual build of the same size for any other
 *  language; large-v3-turbo is multilingual only. WASM always runs tiny. Pure. */
export function whisperCheckpoint(size: WhisperSize, lang: LanguageCode, tier: "webgpu" | "wasm"): string {
  const s = tier === "wasm" ? "tiny" : size;
  return `onnx-community/whisper-${s}${lang === "en" && s !== "large-v3-turbo" ? ".en" : ""}`;
}

/** The most tokens Whisper may decode from `samples` of 16 kHz audio: 16 plus
 *  32 a second, about twice the densest curated language (Hindi, measured 15
 *  a second), under the model's 448-token window. A hallucination loop on a
 *  short clip otherwise runs to that window and holds the worker for seconds. Pure. */
export const whisperMaxTokens = (samples: number): number => Math.min(440, Math.ceil(16 + (32 * samples) / 16000));

/** The weights the in-browser model worker loads for `c`, as a cache tag. A
 *  native engine loads nothing there, so moving between native engines neither
 *  reloads the worker nor asks for a download; nor does a browser voice the
 *  agent runs on this computer (`ttsOnAgent`, models.ts agentCopy). A
 *  multilingual Whisper build is another download from the English one, so it
 *  tags as "<size>-ml". Pure. */
export function workerTag(c: PipelineConfig, tier: "webgpu" | "wasm", ttsOnAgent = false): string {
  const ck = whisperCheckpoint(c.stt.whisperSize, c.language, tier).replace("onnx-community/whisper-", "");
  const whisper = ck.endsWith(".en") || ck === "large-v3-turbo" ? ck.replace(".en", "") : `${ck}-ml`;
  return `${tier}:${isNativeVariant(c.stt.variant) ? "native" : whisper}:${isNativeVariant(c.tts.variant) || ttsOnAgent ? "native" : c.tts.family}`;
}

/** Whether everything `tag` needs in the browser was already loaded under one of
 *  `loaded`, part by part and on the same tier: a switch to a native engine needs
 *  nothing new, and Smart-Turn comes with every load. Pure, O(loaded). */
export function tagCached(tag: string, loaded: string[]): boolean {
  const [tier, stt, tts] = tag.split(":");
  const same = loaded.map((t) => t.split(":")).filter((p) => p[0] === tier);
  return same.length > 0
    && (stt === "native" || same.some((p) => p[1] === stt))
    && (tts === "native" || same.some((p) => p[2] === tts));
}

const num = (x: unknown, d: number): number => (typeof x === "number" && Number.isFinite(x) ? x : d);
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

const oneOf = <T extends string>(x: unknown, allowed: readonly T[], d: T): T => (allowed.includes(x as T) ? (x as T) : d);
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

// Caps keep a pasted or corrupted list from filling ui.json; a thousand
// entries compile in well under a millisecond.
export const PRONUNCIATION_LIMITS = { entries: 1000, from: 100, to: 200 } as const;
/** Saved dictionary entries, each trimmed and capped; one without a word is dropped. O(entries). */
function pronunciations(x: unknown): LexiconEntry[] {
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  return (Array.isArray(x) ? x : []).slice(0, PRONUNCIATION_LIMITS.entries).map(obj).map((e) => ({
    from: str(e.from, PRONUNCIATION_LIMITS.from), to: str(e.to, PRONUNCIATION_LIMITS.to),
    lang: oneOf(e.lang, ["", ...LANGUAGE_CODES], ""), matchCase: e.matchCase === true, wholeWord: e.wholeWord !== false,
  })).filter((e) => e.from);
}

/** A stage's engine from anything saved: the variant (or a pre-variant engine
 *  id in `engine`, the shape before variants), else the family on its
 *  remembered or default variant, else the stage default. Remembered picks
 *  that name no variant of their family are dropped. O(variants). */
function stageChoice(stage: Stage, raw: Record<string, unknown>, lang: LanguageCode): StageChoice {
  const remembered = Object.fromEntries(Object.entries(obj(raw.variants)).flatMap(([fam, id]) => {
    const hit = typeof id === "string" ? variantInfo(id) : undefined;
    return hit?.family.id === fam && hit.family.stage === stage ? [[fam, hit.variant.id] as const] : [];
  }));
  const saved = [raw.variant, raw.engine].map((x) => variantInfo(typeof x === "string" ? x : undefined)).find((h) => h?.family.stage === stage);
  const family = saved?.family ?? familyInfo(stage, typeof raw.family === "string" ? raw.family : undefined) ?? familyInfo(stage, DEFAULT_PIPELINE_CONFIG[stage].family)!;
  const variant = saved?.variant.id ?? remembered[family.id] ?? defaultVariant(family, lang);
  const displaced = typeof raw.displaced === "string" ? variantInfo(raw.displaced) : undefined;
  return { family: family.id, variant, variants: { ...remembered, [family.id]: variant }, ...(displaced?.family.stage === stage && { displaced: displaced.variant.id }) };
}

/** Merge an untrusted value (parsed JSON, any saved shape) over the defaults and
 *  clamp every field into range; unknown enums, engines and voices fall back to
 *  defaults. Configs saved before variants existed (`stt.engine`,
 *  `tts.engine`) migrate here. Pure. */
export function mergePipelineConfig(partial: unknown): PipelineConfig {
  const p = obj(partial);
  const [stt, tts, turn, vad] = [p.stt, p.tts, p.turn, p.vad].map(obj) as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>, Record<string, unknown>];
  const d = DEFAULT_PIPELINE_CONFIG;
  const language = oneOf(p.language, LANGUAGE_CODES, d.language);
  const ttsChoice = stageChoice("tts", tts, language);
  const family = familyInfo("tts", ttsChoice.family)!;
  const voice = typeof tts.voice === "string" ? tts.voice : d.tts.voice;
  return {
    language,
    stt: { ...stageChoice("stt", stt, language), whisperSize: oneOf(stt.whisperSize, WHISPER_SIZE_IDS, d.stt.whisperSize) },
    tts: {
      ...ttsChoice,
      // The voice must belong to the selected engine; a stale/foreign id falls
      // back to that engine's default (e.g. after an engine switch). Clone
      // voices are profile ids and a native engine without a static list names
      // its voices in the agent's catalog: both are checked at synth time instead.
      voice: !family.voices || family.voices.some((v) => v.id === voice) ? voice : family.defaultVoice!,
      speed: clamp(num(tts.speed, d.tts.speed), 0.5, 2),
    },
    turn: {
      engine: oneOf(turn.engine, ["smart-turn", "silence"], d.turn.engine),
      threshold: clamp(num(turn.threshold, d.turn.threshold), 0, 1),
      holdMs: clamp(Math.round(num(turn.holdMs, d.turn.holdMs)), 1000, 8000),
      backchannels: turn.backchannels === true,
    },
    vad: {
      model: oneOf(vad.model, VAD_MODEL_IDS, d.vad.model),
      speechThreshold: clamp(num(vad.speechThreshold, d.vad.speechThreshold), 0.1, 0.9),
      redemptionMs: clamp(Math.round(num(vad.redemptionMs, d.vad.redemptionMs)), 200, 1500),
    },
    voiceprint: oneOf(p.voiceprint, VOICEPRINT_MODES, d.voiceprint),
    sideTalk: oneOf(p.sideTalk, ["off", "shadow", "ignore"], d.sideTalk),
    sideTalkLog: p.sideTalkLog === true,
    pronunciations: pronunciations(p.pronunciations),
    allowRestricted: p.allowRestricted === true,
  };
}

/** Clamp a typed config the same way (it may hold a stale engine or voice). Pure. */
export const clampPipelineConfig = (c: PipelineConfig): PipelineConfig => mergePipelineConfig(c);

/** The engines a surface (Flow, Dictate) picked for itself over the shared ones. */
export interface SurfaceVoice {
  stt?: { variant: string; whisperSize: string };
  tts?: { variant: string; voice: string };
}

/** `c` with a surface's own engines on top. A pick that no longer fits (an
 *  unknown or restricted engine, one that does not speak the session language,
 *  a voice the engine does not have) leaves that part of the shared config as
 *  it was, so a language switch in Chat never leaves Flow hearing the wrong one. Pure. */
export function withSurfaceVoice(c: PipelineConfig, own: SurfaceVoice | null | undefined): PipelineConfig {
  const fits = (stage: Stage, variant: string) => variantInfo(variant)?.family.stage === stage && speaks(variant, c.language) && permitted(c, variant);
  let out = c;
  if (own?.stt && fits("stt", own.stt.variant)) {
    out = chooseVariant(out, "stt", own.stt.variant);
    out = { ...out, stt: { ...out.stt, whisperSize: oneOf(own.stt.whisperSize, WHISPER_SIZE_IDS, c.stt.whisperSize) } };
  }
  if (own?.tts && fits("tts", own.tts.variant)) {
    const next = chooseVariant(out, "tts", own.tts.variant);
    out = mergePipelineConfig({ ...next, tts: { ...next.tts, voice: own.tts.voice } });
  }
  return out;
}

// Flow and Dictate run in one renderer of their own, which says here whose
// engines the open session uses. Every read of the config below then follows,
// so the models, the downloads and the engine all agree on one set.
let surface: (() => SurfaceVoice | null) | null = null;
export const setSurfaceVoice = (fn: (() => SurfaceVoice | null) | null): void => { surface = fn; };

function sharedConfig(): PipelineConfig {
  const saved = useVoicePrefs.getState().pipeline;
  return saved ? mergePipelineConfig(saved) : DEFAULT_PIPELINE_CONFIG;
}

export function loadPipelineConfig(): PipelineConfig {
  return surface ? withSurfaceVoice(sharedConfig(), surface()) : sharedConfig();
}

/** The config as `own` would run it, whichever surface is open now. */
export const configFor = (own: SurfaceVoice | null | undefined): PipelineConfig => withSurfaceVoice(sharedConfig(), own);

// The Voice and Speech engine tabs edit this config from several places (speed, engine,
// cloned voice). Each holds a copy in state; without a change signal one saving
// its stale copy would silently undo another's edit.
// `settle` marks a write the person never made (the slow-machine seed).
const listeners = new Set<(c: PipelineConfig, settle?: boolean) => void>();
export function onPipelineConfig(fn: (c: PipelineConfig, settle?: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function savePipelineConfig(c: PipelineConfig): PipelineConfig {
  const clamped = clampPipelineConfig(c);
  useVoicePrefs.setState({ pipeline: clamped as unknown as Record<string, unknown> });
  for (const fn of listeners) fn(clamped);
  return clamped;
}

/** Saves only `c`'s engines for a person who picked none, so every other field
 *  keeps following the defaults until they change it. Listeners hear a settle. */
export function seedPipelineEngines(c: PipelineConfig): void {
  const { stt, tts } = c;
  useVoicePrefs.setState({ pipeline: {
    stt: { family: stt.family, variant: stt.variant, variants: stt.variants },
    tts: { family: tts.family, variant: tts.variant, variants: tts.variants, voice: tts.voice },
  } });
  settled();
}

function settled(): void {
  const merged = loadPipelineConfig();
  for (const fn of listeners) fn(merged, true);
}
