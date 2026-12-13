// Short countdown beep for the TV screen, synthesised with Web Audio so
// there is no sound file to host or preload.
//
// Autoplay: browsers keep audio locked until the page gets a click or key
// press. The host drives the TV page with SPACE / clicks (or presses the
// "unlock sound" button when it's opened on its own), so the first such
// gesture creates and resumes the AudioContext; later beeps just play.

type AudioContextCtor = typeof AudioContext;

let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (context) return context;
  const Ctor: AudioContextCtor | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

function resume(ctx: AudioContext) {
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
}

function unlockOnGesture() {
  const ctx = getContext();
  if (!ctx) return;
  resume(ctx);
  if (ctx.state === "running") {
    window.removeEventListener("pointerdown", unlockOnGesture, true);
    window.removeEventListener("keydown", unlockOnGesture, true);
  }
}

let unlockInstalled = false;

/** Listens for the first user gesture to unlock audio. Idempotent. */
export function installBeepUnlock() {
  if (unlockInstalled || typeof window === "undefined") return;
  unlockInstalled = true;
  window.addEventListener("pointerdown", unlockOnGesture, true);
  window.addEventListener("keydown", unlockOnGesture, true);
}

const BEEP_HZ = 880;
const BEEP_SECONDS = 0.18;
const BEEP_VOLUME = 0.5;

/** One short beep. Silently does nothing if audio is unavailable. */
export function playCountdownBeep() {
  const ctx = getContext();
  if (!ctx) return;
  resume(ctx);
  try {
    const start = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = BEEP_HZ;
    // Quick fade in/out: a hard start/stop clicks on most speakers.
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(BEEP_VOLUME, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + BEEP_SECONDS);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + BEEP_SECONDS + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  } catch {
    // A broken audio device must never break the quiz screen.
  }
}
