import { modelFamilyOf, type TelemetryEventProps } from "@openlive/shared";
import { accelOf, brainIdOf, languageOf, sttFamilyOf, ttsFamilyOf, turnEngineOf, vadOf } from "../telemetryIds";
import type { VoicePerf } from "./models";
import type { PipelineConfig } from "./pipelineConfig";

export type StackSurface = TelemetryEventProps<"voice_stack">["surface"];
export interface StackBrain { kind?: "api" | "acp"; id?: string; model?: string }

/** Where the native engine this surface hears with (else the one it speaks with) runs, when it has one. */
export function engineAccel(perf: VoicePerf | null, cfg: PipelineConfig, surface: StackSurface) {
  const on = (variant: string) => perf?.engines[variant]?.provider;
  return accelOf(on(cfg.stt.variant) ?? (surface === "dictate" ? undefined : on(cfg.tts.variant)));
}

/** One surface's voice stack as closed labels: families, never a variant, a voice or a model id. Pure. */
export function voiceStackOf(surface: StackSurface, cfg: PipelineConfig, o: { brain?: StackBrain; perf?: VoicePerf | null; webgpu: boolean }): TelemetryEventProps<"voice_stack"> {
  const stt = sttFamilyOf(cfg.stt.family);
  const tts = surface === "dictate" ? undefined : ttsFamilyOf(cfg.tts.family);
  const vad = vadOf(cfg.vad.model);
  const turn = turnEngineOf(cfg.turn.engine);
  const lang = languageOf(cfg.language);
  const id = brainIdOf(o.brain?.id);
  const model = modelFamilyOf(o.brain?.model);
  const accel = engineAccel(o.perf ?? null, cfg, surface);
  return {
    surface, webgpu: o.webgpu,
    ...(stt && { stt_family: stt }), ...(tts && { tts_family: tts }), ...(vad && { vad }), ...(turn && { turn_engine: turn }), ...(lang && { lang }),
    ...(o.brain?.kind && id && { brain_kind: o.brain.kind, brain_id: id }), ...(model && { brain_model: model }), ...(accel && { accel }),
  };
}
