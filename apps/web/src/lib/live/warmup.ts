"use client";

import { listNativeEngines, loadModels, modelsCached, modelsReady, probeWebGPU } from "./models";
import { DEFAULT_PIPELINE_CONFIG, chooseFamily, movePhononDefault, nativeFirst, seedPipelineEngines } from "./pipelineConfig";
import { useVoicePrefs } from "../prefs";
import { log } from "@/lib/log";

// Warm the voice stack in the background right after launch so the FIRST call
// starts instantly: load the already-downloaded models (compiles WebGPU shaders)
// and spin the mic driver once. Strictly quiet — it never triggers a permission
// prompt and never downloads weights that weren't already fetched.
let warmed = false;

export function warmupOnLaunch(): void {
  if (warmed || typeof window === "undefined") return;
  // Flow's orb window is a display-only renderer: the main window and Flow's
  // owner renderer hold the voice stack, and warming in the orb would load a
  // duplicate copy of every model.
  if (window.location.pathname === "/flow") return;
  warmed = true;
  // Let first paint + hydration settle before grabbing CPU/GPU for shaders.
  setTimeout(() => { void moveToPhonon().then(seedNativeDefaults).finally(run); warmOcr(); }, 1500);
}

// Phonon is the English default for everyone: a saved English Kokoro moves to it
// once (movePhononDefault). The agent is asked only when there is something to move.
async function moveToPhonon(): Promise<void> {
  try {
    movePhononDefault(null);
    if (!useVoicePrefs.getState().phonon) movePhononDefault(await listNativeEngines(AbortSignal.timeout(3000)));
  } catch (e) { log.debug("warmup", "phonon move waits for the agent:", e); }
}

// A machine with no usable WebGPU runs the browser models on WASM, ~10x slower
// than the agent's native tier, so once the native engines it needs are
// downloaded they become the engines. A machine where the agent cannot run the
// default voice (Phonon, with no onnxruntime build for it) speaks Kokoro.
// Only while nothing is saved: any engine the user picked is in that saved config.
async function seedNativeDefaults(): Promise<void> {
  try {
    const webgpu = await probeWebGPU(); // also settles hasWebGPU() for the rest of the app
    if (useVoicePrefs.getState().pipeline) return;
    const variants = (await listNativeEngines(AbortSignal.timeout(3000))).flatMap((f) => f.variants);
    if (useVoicePrefs.getState().pipeline) return;
    const installed = new Set(variants.filter((v) => v.installed && v.runnable).map((v) => v.id));
    let next = nativeFirst(DEFAULT_PIPELINE_CONFIG, { webgpu, installed });
    if (variants.find((v) => v.id === next.tts.variant)?.runnable === false) next = chooseFamily(next, "tts", "kokoro");
    if (next !== DEFAULT_PIPELINE_CONFIG) seedPipelineEngines(next);
  } catch (e) { log.debug("warmup", "native defaults skipped:", e); }
}

async function run(): Promise<void> {
  if (!modelsCached() || modelsReady()) return; // nothing cached yet, or already warm
  try {
    // Mic driver spin-up ONLY if permission is already granted (no prompt).
    const perm = await navigator.permissions?.query?.({ name: "microphone" as PermissionName }).catch(() => null);
    if (perm?.state === "granted") {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        setTimeout(() => s.getTracks().forEach((t) => t.stop()), 250);
      } catch { /* device busy — the call will grab it */ }
    }
    await loadModels(() => {}, "launch_warm"); // weights come from the Cache API; this is shader warm-up
    log.debug("warmup", "voice stack warmed before first call");
  } catch (e) { log.debug("warmup", "skipped:", e); }
}

/** The OS text recogniser costs tens of seconds the first time a process asks
 *  it anything. Paying that on a blank tile at launch is what keeps the first
 *  real question about the screen from looking like a hang. Needs no
 *  permission: it reads a bitmap we made, not the screen. */
function warmOcr(): void {
  const flow = (window as { openlive?: { flow?: { warmOcr?: () => Promise<unknown> } } }).openlive?.flow;
  void flow?.warmOcr?.().catch(() => {});
}
