"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { agentLabel } from "@openlive/shared";
import { api } from "@/lib/api";
import { flowBridge } from "@/lib/flow/bridge";
import { useFlowCapabilities } from "@/lib/flow/useCapabilities";
import { useUi } from "@/lib/uiStore";
import { useVoicePrefs } from "@/lib/prefs";
import { desktopPlatform } from "@/lib/platform";
import { modelsCached, modelsCachedSettled, voiceDownloadPlan } from "./models";
import { isNativeVariant, loadPipelineConfig } from "./pipelineConfig";
import { aboutSize, voiceModels } from "./weights";
import { missingEngineRows, offerBytes } from "./engineMenu";
import { useDefaultAgentPending } from "@/components/settings/WhoAnswers";
import { useNativeEngines } from "@/components/settings/PipelineSettings";
import { useApiModeChoice } from "./useApiModeChoice";
import { useLiveStore } from "./liveStore";

// Whether a new call would start, as Chat's home chip and Settings > Chat say
// it, and the one fix for what is missing, in the order the lobby asks: who
// answers first, then the models Start would download, then the microphone.

export type ChatGap = "agent_install" | "agent_signin" | "key" | "models" | "mic";

export interface ChatReadiness {
  /** Null while ready, or while it is still being read. */
  gap: ChatGap | null;
  loading: boolean;
  /** What the chip says. */
  label: string;
  /** What fixing it does, for the tooltip. */
  tip: string;
  fix: () => void;
}

/** Whether the microphone was refused. Never asks: a call asks when it starts. */
function useMicRefused(): boolean {
  const desktop = useFlowCapabilities().caps?.permissions?.microphone;
  const [browser, setBrowser] = useState<PermissionState | null>(null);
  useEffect(() => {
    if (flowBridge() || !navigator.permissions?.query) return;
    let status: PermissionStatus | null = null;
    void navigator.permissions.query({ name: "microphone" as PermissionName }).then((s) => {
      status = s;
      setBrowser(s.state);
      s.onchange = () => setBrowser(s.state);
    }, () => {});
    return () => { if (status) status.onchange = null; };
  }, []);
  return desktop === "denied" || desktop === "restricted" || browser === "denied";
}

export function useChatReadiness(): ChatReadiness {
  const agent = useLiveStore((s) => s.boundAgent);
  // The bound agent is the default until settings say which, so the chip waits for them.
  const defaultPending = useDefaultAgentPending();
  const choice = useApiModeChoice();
  const { data: agents, isLoading: agentsLoading } = useQuery({ queryKey: ["agents"], queryFn: api.agents, enabled: !!agent });
  const row = agent ? agents?.find((r) => r.id === agent) : undefined;
  const saved = useVoicePrefs((s) => s.pipeline);
  const cfg = useMemo(() => loadPipelineConfig(), [saved]);
  const engines = [cfg.stt.variant, cfg.stt.whisperSize, cfg.tts.variant, cfg.language].join(":");
  const settledRead = useQuery({ queryKey: ["models-settled", engines], queryFn: () => modelsCachedSettled(true, cfg), staleTime: Infinity });
  const settled = settledRead.isSuccess || settledRead.isError;
  const cached = typeof window !== "undefined" && settled && modelsCached(true, cfg);
  const micRefused = useMicRefused();
  const open = useUi.getState().openSettingsTab;
  const name = agentLabel(agent);

  const first: ChatGap | null = defaultPending ? null : agent && row && !row.installed ? "agent_install"
    : agent && row?.credState === "login_required" ? "agent_signin"
    : !agent && !choice.loading && !choice.usable ? "key" : null;
  // The size is asked of the hub only when the download is what the chip would say.
  const { data: plan, isError: planFailed } = useQuery({ queryKey: ["voice-download-plan", engines], queryFn: () => voiceDownloadPlan(true, cfg), enabled: settled && !cached && !first, staleTime: 60_000 });
  // Start asks for the agent's native engines too, so a missing one is a gap as well.
  const { data: nativeEngines, isLoading: enginesLoading } = useNativeEngines();
  const engineRows = missingEngineRows(cfg, nativeEngines);
  const weights = voiceModels(settled, cached, plan, planFailed);
  const models = engineRows.length ? "missing" : weights;
  const reading = defaultPending || choice.loading || (!!agent && agentsLoading) || models === "reading" || (enginesLoading && (isNativeVariant(cfg.stt.variant) || isNativeVariant(cfg.tts.variant)));
  const gap: ChatGap | null = first
    ?? (reading ? null : models === "missing" ? "models" : micRefused ? "mic" : null);
  // The same total Start's offer asks for: the browser weights plus the engines the agent downloads.
  const size = aboutSize(offerBytes(cached ? 0 : plan?.bytes, engineRows));

  switch (gap) {
    case "agent_install": return { gap, loading: false, label: `Install ${name}`, tip: `Chat answers with ${name}, which isn't installed yet`, fix: () => open("agents") };
    case "agent_signin": return { gap, loading: false, label: `Sign in to ${name}`, tip: `${name} needs you to sign in`, fix: () => open("agents") };
    case "key": return { gap, loading: false, label: "Add an API key", tip: "Chat needs a key, or a coding agent, to answer", fix: () => open("models", { anchor: "set-models-provider" }) };
    case "models": return { gap, loading: false, label: size ? `Download voice models, ${size}` : "Download voice models", tip: "Speech recognition and voice run on this device once they're downloaded", fix: () => open("engine", { anchor: "set-engine-stage-stt" }) };
    case "mic": return {
      gap, loading: false, label: "Allow microphone", tip: flowBridge() ? "Chat hears you through the microphone" : "Allow the microphone in your browser's site settings",
      // Refused once, the OS no longer asks, so the fix is its settings page where it has one.
      fix: () => { const b = flowBridge(); if (b) void (desktopPlatform === "linux" ? b.request("microphone", "other") : b.openSettings("microphone")); },
    };
    default: return { gap: null, loading: reading, label: "Ready", tip: "A new call can start", fix: () => {} };
  }
}
