export type SoundCueId = 'cart-add' | 'checkout-success';

export interface SoundToneStep {
  frequencyHz: number;
  offsetSec: number;
  durationSec: number;
  attackSec: number;
  peakGain: number;
  waveform: OscillatorType;
}

export interface SoundCueSpec {
  id: SoundCueId;
  cooldownMs: number;
  steps: SoundToneStep[];
}

export const SOUND_FEEDBACK_STORAGE_KEY = 'omans_sound_feedback_enabled';

const SOUND_CUE_SPECS: Record<SoundCueId, SoundCueSpec> = {
  'cart-add': {
    id: 'cart-add',
    cooldownMs: 140,
    steps: [
      {
        frequencyHz: 587.33, // D5
        offsetSec: 0,
        durationSec: 0.11,
        attackSec: 0.008,
        peakGain: 0.055,
        waveform: 'sine',
      },
      {
        frequencyHz: 880.0, // A5 (warm perfect fifth)
        offsetSec: 0.052,
        durationSec: 0.145,
        attackSec: 0.008,
        peakGain: 0.048,
        waveform: 'sine',
      },
    ],
  },
  'checkout-success': {
    id: 'checkout-success',
    cooldownMs: 600,
    steps: [
      {
        frequencyHz: 523.25, // C5
        offsetSec: 0,
        durationSec: 0.18,
        attackSec: 0.01,
        peakGain: 0.058,
        waveform: 'sine',
      },
      {
        frequencyHz: 659.25, // E5
        offsetSec: 0.075,
        durationSec: 0.21,
        attackSec: 0.01,
        peakGain: 0.062,
        waveform: 'sine',
      },
      {
        frequencyHz: 783.99, // G5
        offsetSec: 0.15,
        durationSec: 0.30,
        attackSec: 0.012,
        peakGain: 0.068,
        waveform: 'sine',
      },
      {
        frequencyHz: 1046.5, // C6 subtle octave shimmer
        offsetSec: 0.16,
        durationSec: 0.32,
        attackSec: 0.02,
        peakGain: 0.022,
        waveform: 'triangle',
      },
    ],
  },
};

export function getSoundCueSpec(cue: SoundCueId): SoundCueSpec {
  const spec = SOUND_CUE_SPECS[cue];
  return {
    ...spec,
    steps: spec.steps.map((step) => ({ ...step })),
  };
}

export function shouldTriggerSoundCue(
  cue: SoundCueId,
  nowMs: number,
  lastPlayedMap: Partial<Record<SoundCueId, number>>
): boolean {
  const cooldown = SOUND_CUE_SPECS[cue].cooldownMs;
  const lastPlayed = lastPlayedMap[cue];
  if (typeof lastPlayed !== 'number' || !Number.isFinite(lastPlayed)) {
    return true;
  }
  return nowMs - lastPlayed >= cooldown;
}

export function isSoundFeedbackEnabled(storage?: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const store = storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
    if (!store) return true;
    const raw = store.getItem(SOUND_FEEDBACK_STORAGE_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setSoundFeedbackEnabled(
  enabled: boolean,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
    if (!store) return;
    store.setItem(SOUND_FEEDBACK_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage write restrictions safely
  }
}

let sharedAudioCtx: AudioContext | null = null;
const lastPlayedByCue: Partial<Record<SoundCueId, number>> = {};

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

function scheduleCueSteps(ctx: AudioContext, spec: SoundCueSpec): void {
  const baseTime = ctx.currentTime + 0.004;
  for (const step of spec.steps) {
    const start = baseTime + step.offsetSec;
    const end = start + step.durationSec;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = step.waveform;
    osc.frequency.setValueAtTime(step.frequencyHz, start);

    // Smooth click-free exponential envelope
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, step.peakGain), start + step.attackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(end + 0.02);
  }
}

export function playSoundFeedback(cue: SoundCueId): boolean {
  try {
    if (!isSoundFeedbackEnabled()) return false;
    const nowMs = Date.now();
    if (!shouldTriggerSoundCue(cue, nowMs, lastPlayedByCue)) return false;

    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    lastPlayedByCue[cue] = nowMs;
    const spec = SOUND_CUE_SPECS[cue];

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          scheduleCueSteps(ctx, spec);
        })
        .catch(() => {
          // Ignore browser autoplay restrictions silently
        });
      return true;
    }

    scheduleCueSteps(ctx, spec);
    return true;
  } catch {
    return false;
  }
}

export function playCartAddSound(): boolean {
  return playSoundFeedback('cart-add');
}

export function playCheckoutSuccessSound(): boolean {
  return playSoundFeedback('checkout-success');
}
