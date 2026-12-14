"use client";

import { ListRow, Switch } from "@/components/ui";
import { useAgentHistory } from "@/lib/useAgentHistory";

/** The switch for other coding agents' sessions in History. Settings > Chat and Settings > Privacy both show it, bound to the same setting. */
export function AgentHistoryRow() {
  const agents = useAgentHistory();
  if (agents.on === undefined) return null;
  return (
    <ListRow asLabel label="Show sessions from other coding agents" detail="Read on this computer, never uploaded"
      info="History lists sessions you started in the CLIs of Claude Code, Codex, OpenCode and the other agents, by reading their titles on this computer (for Claude Code and Codex, your first message, cut short). Off, OpenLive opens none of their files and starts none of their programs to ask for sessions.">
      <Switch on={agents.on} onFlip={() => void agents.setOn(!agents.on)} />
    </ListRow>
  );
}
