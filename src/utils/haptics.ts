/**
 * Mobile & Desktop Haptic Vibration + Optional Subtle Tone Utilities
 */

let sharedAudioCtx: AudioContext | null = null;

function playTone(freq: number, durationMs: number, type: OscillatorType = 'sawtooth', gainVal = 0.04) {
  try {
    if (typeof window === 'undefined') return;
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioContextClass();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => undefined);
    }
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, sharedAudioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, sharedAudioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, sharedAudioCtx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    osc.start();
    osc.stop(sharedAudioCtx.currentTime + durationMs / 1000);
  } catch {
    // Audio playback may be restricted by browser autoplay policy
  }
}

export function triggerErrorHaptic(withTone = true): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([85, 45, 110]);
    }
  } catch {
    // Ignore unsupported devices
  }
  if (withTone) {
    playTone(170, 140, 'triangle', 0.045);
  }
}

export function triggerSuccessHaptic(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(35);
    }
  } catch {
    // Ignore unsupported devices
  }
}
