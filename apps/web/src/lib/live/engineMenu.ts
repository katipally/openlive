// What the Voice settings say about engines, languages and licenses: the pure
// half of the Language picker, the Model menus and the switch notice.

import type { LanguageCode } from "@openlive/shared";
import { CURATED_LANGUAGES, variantInfo, isNativeVariant, browserTtsFallback, type EngineChange, type NativeCatalog, type PipelineConfig, type Stage } from "./pipelineConfig";

const LANGUAGE = new Map<string, (typeof CURATED_LANGUAGES)[number]>(CURATED_LANGUAGES.map((l) => [l.code, l]));

/** "English", or a language in its own name with the English one after: "Español (Spanish)". */
export function languageLabel(code: LanguageCode): string {
  const l = LANGUAGE.get(code)!;
  // "Chinese (Mandarin)" reads "中文 (Chinese, Mandarin)", not nested brackets.
  return l.native === l.name ? l.name : `${l.native} (${l.name.replace(/ \((.+)\)$/, ", $1")})`;
}

/** Which curated languages `langs` covers, for a greyed-out engine:
 *  "English only", "English, Spanish, French, German", "All <n> languages". */
export function languagesNote(langs: readonly string[]): string {
  const known = CURATED_LANGUAGES.filter((l) => langs.includes(l.code));
  if (known.length === CURATED_LANGUAGES.length) return `All ${known.length} languages`;
  if (known.length === 1) return `${known[0]!.name} only`;
  return known.map((l) => l.name).join(", ");
}

/** A license as a tag. Open means MIT, Apache, BSD, CC BY or looser, OpenMDW
 *  (as permissive), or the exceptions the user made (Supertonic's OpenRAIL-M,
 *  the NVIDIA Open Model License), with no restricting qualifier anywhere in it;
 *  a Piper voice is judged by its own data's license, not the voice it was
 *  fine-tuned from. Anything else needs the user's OK (pipelineConfig.ts
 *  `restricted`). */
export function licenseTag(license: string): { label: string; kind: "open" | "restricted" | "unknown" } {
  if (/non-commercial|-NC-/i.test(license)) return { label: "Non-commercial", kind: "restricted" };
  if (/research/i.test(license)) return { label: "Research only", kind: "restricted" };
  if (/AGPL/i.test(license)) return { label: "AGPLv3", kind: "restricted" };
  if (/-SA\b/i.test(license)) return { label: "Share-alike", kind: "restricted" };
  if (/unknown|unstated|^see /i.test(license)) return { label: "Unknown license", kind: "unknown" };
  if (/^(MIT|Apache|BSD|CC0|CC[- ]BY[- ]\d|OpenMDW|OpenRAIL-M|NVIDIA Open Model License)/i.test(license)) return { label: license, kind: "open" };
  return { label: license, kind: "restricted" };
}

/** A family's variants for its Model menu: grouped by language when each
 *  speaks one and they span several (Piper), `lang` first, then the curated
 *  order; else one unlabeled group. O(languages · variants). */
export function variantGroups<V extends { languages: readonly string[] }>(variants: readonly V[], lang: LanguageCode): { lang?: LanguageCode; variants: V[] }[] {
  const flat = [{ variants: [...variants] }];
  if (!variants.every((v) => v.languages.length === 1)) return flat;
  const order = [lang, ...CURATED_LANGUAGES.map((l) => l.code).filter((c) => c !== lang)];
  const groups = order.map((code) => ({ lang: code, variants: variants.filter((v) => v.languages[0] === code) })).filter((g) => g.variants.length);
  return groups.length > 1 ? groups : flat;
}

export interface CatalogVoice { id: string; name: string; lang?: string; gender?: "female" | "male" }
export interface MenuVoice { id: string; name: string; group: string; gender?: "Female" | "Male" }

/** The agent-listed voices that speak `lang` (a voice with no language speaks
 *  any), grouped by accent where the id carries one (Kokoro's "af_", "bm_"),
 *  else by language. O(voices). */
export function voiceMenu(voices: readonly CatalogVoice[], lang: LanguageCode): MenuVoice[] {
  return voices.filter((v) => !v.lang || v.lang === lang).map((v) => ({
    id: v.id,
    name: v.name,
    group: v.lang === "en" && /^[ab][fm]_/.test(v.id) ? (v.id[0] === "a" ? "American" : "British") : LANGUAGE.get(v.lang ?? "")?.name ?? "Voices",
    gender: v.gender === "female" ? "Female" : v.gender === "male" ? "Male" : undefined,
  }));
}

/** A variant's display name: the agent's, else (the agent unreachable) its
 *  family's, plus the id's own part when the family has several: "Piper zh_CN-chaowen-medium-int8". */
export function engineName(id: string, catalog?: readonly { variants: readonly { id: string; name: string }[] }[]): string {
  const listed = catalog?.flatMap((f) => f.variants).find((v) => v.id === id)?.name;
  const family = variantInfo(id)?.family;
  if (listed || !family) return listed ?? id;
  return family.variants.length > 1 ? `${family.name} ${id.replace(`${family.id}-`, "")}` : family.name;
}

const STAGE_NAME: Record<Stage, string> = { stt: "Speech-to-text", tts: "Text-to-speech" };

/** The notice after a language switch: a line per engine swapped (with the
 *  variant to download when it is not on disk yet) and per stage nothing covers. */
export function switchNotice(lang: LanguageCode, changes: readonly EngineChange[], unsupported: readonly Stage[], name: (id: string) => string): { text: string; download?: string }[] {
  const language = LANGUAGE.get(lang)!.name;
  return [
    ...changes.map((c) => ({
      text: `${STAGE_NAME[c.stage]} switched from ${name(c.from)} to ${name(c.to)} for ${language}.${c.needsDownload ? " It needs a one-time download." : ""}`,
      download: c.needsDownload ? c.to : undefined,
    })),
    ...unsupported.map((s) => ({ text: `No ${STAGE_NAME[s].toLowerCase()} engine speaks ${language} yet.` })),
  ];
}

/** The selected native engines the agent lists as not downloaded and able to
 *  run here (one that cannot is not worth a download), each with the name of
 *  what a call uses instead (null: nothing speaks the language).
 *  None while the agent's catalog is unknown. O(variants). */
export function missingEngines(c: PipelineConfig, catalog?: NativeCatalog): { stage: Stage; id: string; standIn: string | null }[] {
  const listed = new Map(catalog?.flatMap((f) => f.variants.map((v) => [v.id, v.runnable !== false && !v.installed] as const)));
  return (["stt", "tts"] as const).flatMap((stage) => {
    const id = c[stage].variant;
    if (!isNativeVariant(id) || !listed.get(id)) return [];
    const standIn = stage === "stt" ? "whisper" : browserTtsFallback(c.language);
    return [{ stage, id, standIn: standIn && (variantInfo(standIn)?.family.name ?? standIn) }];
  });
}

/** `missingEngines` with each one's name and download size: what Start's offer lists. O(variants). */
export function missingEngineRows(c: PipelineConfig, catalog?: readonly { variants: readonly { id: string; name: string; installed: boolean; runnable?: boolean; sizeBytes: number }[] }[]): { name: string; bytes: number }[] {
  const sizes = new Map(catalog?.flatMap((f) => f.variants.map((v) => [v.id, v.sizeBytes] as const)));
  return missingEngines(c, catalog).map((m) => ({ name: engineName(m.id, catalog), bytes: sizes.get(m.id) ?? 0 }));
}

/** The size Start asks for: the hub weights plus the engines the agent downloads.
 *  Null when the hub's listing could not be read. Pure. */
export const offerBytes = (weights: number | null | undefined, engines: readonly { bytes: number }[]): number | null =>
  weights == null ? null : engines.reduce((sum, e) => sum + e.bytes, weights);

/** Why an engine is a poor pick on this computer, for a badge on its card, or
 *  undefined. A measured real-time factor (the agent's benchmark, 1 or more is
 *  slower than the audio) decides alone; with none, a cloned voice on a low
 *  tier machine and a browser voice without WebGPU are marked from what is
 *  known of them (ZipVoice and Supertonic ran 10 to 100 s to a first sentence on a 2-core CPU, #18).
 *  Marked, never blocked: the pick stays the user's. Pure. */
export function slowHere(family: string, here: { rtf?: number; tier?: "low" | "mid" | "high"; inBrowser: boolean; webgpu: boolean }): string | undefined {
  if (here.rtf !== undefined) return here.rtf >= 1 ? `Slower than real time here (RTF ${here.rtf})` : undefined;
  if (family === "clone" && here.tier === "low") return "Too slow for live speech on this computer";
  if (family === "supertonic" && here.inBrowser && !here.webgpu) return "Slow without WebGPU";
  return undefined;
}
