"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { toast } from "./toast";

/** Whether History shows other coding agents' sessions (undefined while settings load),
 *  and whether the one-time notice is due: only for an install that had History before
 *  the switch existed. Answering it, either way, is saved and never asked again. */
export function useAgentHistory() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const save = (patch: Record<string, string>) => {
    // Shown at once, so a second click reads the new state instead of sending the same write twice.
    qc.setQueryData<Record<string, string>>(["settings"], (d) => d && { ...d, ...patch });
    return api.updateSettings(patch)
      .then(() => Promise.all([qc.invalidateQueries({ queryKey: ["settings"] }), qc.invalidateQueries({ queryKey: ["history"] })]))
      .catch(() => { toast("Couldn't save that setting. Try again."); return qc.invalidateQueries({ queryKey: ["settings"] }); });
  };
  return {
    on: data ? data.agentHistory === "on" : undefined,
    notice: data?.agentHistory === "on" && data.agentHistoryNotice === "pending",
    setOn: (on: boolean) => save({ agentHistory: on ? "on" : "off", agentHistoryNotice: "done" }),
    keep: () => save({ agentHistoryNotice: "done" }),
  };
}
