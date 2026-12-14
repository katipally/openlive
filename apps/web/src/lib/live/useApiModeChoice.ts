"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
// Pure subpath only: the barrel pulls in catalog/models (node:fs).
import { localDefault, resolveApiMode } from "@openlive/harness/registry";
import { api } from "@/lib/api";

/** The one API-mode pick Chat and Flow share, set in Settings > Models, resolved
 *  by the same function the agent service runs a turn with. An unpicked model is
 *  shown as the one that would run, not as blank. */
export function useApiModeChoice() {
  const { data: providers = [], isLoading: providersLoading } = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const { data: settings, isLoading } = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const { provider, model, ready } = resolveApiMode(settings ?? {}, providers);
  return {
    loading: isLoading || providersLoading,
    providerId: provider.id,
    providerName: provider.name,
    model,
    effort: settings?.liveEffort || "auto",
    usable: ready,
  };
}

/** A local server (Ollama) runs the model it has: with none picked and the recommended one
 *  not on it, the first it lists is saved as the pick, so the button and the turn agree. */
export function useLocalModelDefault(models: readonly { id: string }[]) {
  const qc = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const { data: providers = [] } = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const { provider, model } = resolveApiMode(settings ?? {}, providers);
  const pick = settings ? localDefault(provider, models, settings.liveModel, model) : "";
  useEffect(() => {
    if (pick) void api.updateSettings({ liveModel: pick }).then((s) => qc.setQueryData(["settings"], s), () => {});
  }, [pick, qc]);
}
