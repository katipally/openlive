"use client";

import { Button, Notice } from "@/components/ui";
import { useVoicePrefs } from "@/lib/prefs";
import { backToKokoro, mergePipelineConfig } from "@/lib/live/pipelineConfig";

/** Said once, after English Kokoro moved to Phonon (movePhononDefault), for as long as it is the voice. */
export function PhononMoved() {
  const moved = useVoicePrefs((s) => !!s.phonon?.was);
  const onPhonon = useVoicePrefs((s) => mergePipelineConfig(s.pipeline).tts.family === "phonon");
  if (!moved || !onPhonon) return null;
  return (
    <Notice tone="info" role="status" className="flex-wrap items-center py-1.5">
      <span className="min-w-0 flex-[1_1_12rem]">Your voice is now Phonon, a faster English voice.</span>
      <span className="flex items-center gap-1">
        <Button variant="ghost" size="sm" onClick={backToKokoro}>Switch back to Kokoro</Button>
        <Button variant="ghost" size="sm" onClick={() => useVoicePrefs.setState({ phonon: {} })}>OK</Button>
      </span>
    </Notice>
  );
}
