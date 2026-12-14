import { telemetry } from "../telemetry";
import { api } from "../api";
// Pure subpath only: the barrel pulls in catalog/models (node:fs).
import { resolveApiMode } from "@openlive/harness/registry";
import { useLiveStore } from "./liveStore";
import { getVoicePerf, hasWebGPU } from "./models";
import type { PipelineConfig } from "./pipelineConfig";
import { voiceStackOf, type StackBrain, type StackSurface } from "./voiceStack";

const ACCEL_WAIT_MS = 2000;

/** Chat thinks with the coding agent bound to the chat, else the API provider and model Settings picks. */
export async function chatBrain(): Promise<StackBrain | undefined> {
  const { boundAgent, agentMeta } = useLiveStore.getState();
  if (boundAgent) return { kind: "acp", id: boundAgent, model: agentMeta?.currentModelId ?? undefined };
  const [settings, providers] = await Promise.all([api.settings(), api.providers()]);
  const { provider, model } = resolveApiMode(settings, providers);
  return { kind: "api", id: provider.id, model };
}

const sentOn = new Map<StackSurface, string>();

/** The first use of `surface` each local day reports its stack; main caps it the same way, this only spares the lookups. Never throws. */
export async function reportVoiceStack(surface: StackSurface, cfg: PipelineConfig, brain?: StackBrain | Promise<StackBrain | undefined>): Promise<void> {
  const day = new Date().toDateString();
  if (sentOn.get(surface) === day) return;
  sentOn.set(surface, day);
  try {
    const slow = new Promise<null>((done) => setTimeout(done, ACCEL_WAIT_MS, null));
    const [perf, b] = await Promise.all([Promise.race([getVoicePerf(), slow]).catch(() => null), Promise.resolve(brain).catch(() => undefined)]);
    telemetry.track("voice_stack", voiceStackOf(surface, cfg, { brain: b, perf, webgpu: hasWebGPU() }));
  } catch {}
}
