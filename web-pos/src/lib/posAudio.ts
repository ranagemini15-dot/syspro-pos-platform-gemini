/**
 * Lightweight zero-dependency Web Audio synthesizer for instant POS cashier feedback
 * (crisp high beep on valid barcode scan, dual-tone chime on checkout success, low tone on error).
 */
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, durationSec: number, type: OscillatorType = 'sine', gain = 0.08, delaySec = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec);
}

export function playScanSuccess(muted: boolean) {
  if (muted) return;
  playTone(1320, 0.075, 'sine', 0.09);
}

export function playScanError(muted: boolean) {
  if (muted) return;
  playTone(220, 0.16, 'sawtooth', 0.08);
}

export function playCheckoutSuccess(muted: boolean) {
  if (muted) return;
  playTone(880, 0.09, 'sine', 0.08, 0);
  playTone(1320, 0.14, 'sine', 0.09, 0.09);
}
