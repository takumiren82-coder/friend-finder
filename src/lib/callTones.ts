// Tiny WebAudio call tones — no audio assets, nothing copyrighted.
//
// Browsers only allow an AudioContext to produce sound after a user gesture,
// so start() also tries resume() on every (re)start; if the context is still
// suspended the tones simply stay silent until the user taps something, and
// the visual ringing UI carries the call on its own.

type ToneKind = "ringtone" | "ringback";

let ctx: AudioContext | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let current: ToneKind | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

// One soft dual-tone beep (440+480 Hz, the classic telephone pair) with a
// gentle attack/decay envelope so it never clicks or blasts.
function beep(ac: AudioContext, durMs: number, gainPeak = 0.035) {
  const t0 = ac.currentTime;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.03);
  gain.gain.setValueAtTime(gainPeak, t0 + durMs / 1000 - 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durMs / 1000);
  gain.connect(ac.destination);
  for (const f of [440, 480]) {
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.value = f;
    osc.connect(gain);
    osc.start(t0);
    osc.stop(t0 + durMs / 1000 + 0.02);
  }
}

export function startCallTone(kind: ToneKind) {
  if (current === kind && timer) return;
  stopCallTone();
  const ac = getCtx();
  if (!ac) return;
  current = kind;
  if (kind === "ringtone") {
    // Incoming: two short rings, pause, repeat (WhatsApp-ish cadence).
    const cycle = () => {
      beep(ac, 420, 0.04);
      setTimeout(() => current === "ringtone" && beep(ac, 420, 0.04), 560);
    };
    cycle();
    timer = setInterval(cycle, 2600);
  } else {
    // Outgoing ringback: one long soft tone every 4 seconds.
    const cycle = () => beep(ac, 1500, 0.028);
    cycle();
    timer = setInterval(cycle, 4000);
  }
}

export function stopCallTone() {
  if (timer) clearInterval(timer);
  timer = null;
  current = null;
}
