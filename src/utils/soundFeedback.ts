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
    cooldownMs: 120,
    steps: [
      {
        frequencyHz: 587.33, // D5
        offsetSec: 0,
        durationSec: 0.12,
        attackSec: 0.008,
        peakGain: 0.16,
        waveform: 'sine',
      },
      {
        frequencyHz: 880.0, // A5 (warm perfect fifth)
        offsetSec: 0.055,
        durationSec: 0.16,
        attackSec: 0.008,
        peakGain: 0.14,
        waveform: 'sine',
      },
    ],
  },
  'checkout-success': {
    id: 'checkout-success',
    cooldownMs: 500,
    steps: [
      {
        frequencyHz: 523.25, // C5
        offsetSec: 0,
        durationSec: 0.18,
        attackSec: 0.01,
        peakGain: 0.16,
        waveform: 'sine',
      },
      {
        frequencyHz: 659.25, // E5
        offsetSec: 0.08,
        durationSec: 0.22,
        attackSec: 0.01,
        peakGain: 0.17,
        waveform: 'sine',
      },
      {
        frequencyHz: 783.99, // G5
        offsetSec: 0.16,
        durationSec: 0.32,
        attackSec: 0.012,
        peakGain: 0.19,
        waveform: 'sine',
      },
      {
        frequencyHz: 1046.5, // C6 subtle octave shimmer
        offsetSec: 0.17,
        durationSec: 0.34,
        attackSec: 0.02,
        peakGain: 0.075,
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
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
        ? window.localStorage
        : null;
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
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
        ? window.localStorage
        : null;
    if (!store) return;
    store.setItem(SOUND_FEEDBACK_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage write restrictions safely
  }
}

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockedSilentSample = false;
let globalUnlockerInstalled = false;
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
    audioUnlockedSilentSample = false;
  }
  return sharedAudioCtx;
}

/**
 * Must be called synchronously inside user-gesture handlers (especially before
 * `await` calls such as Firestore transactions in placeOrder) so the browser
 * preserves AudioContext activation across async boundaries.
 */
export function primeAudioContext(): boolean {
  try {
    if (!isSoundFeedbackEnabled()) return false;
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay policies may keep ctx suspended if not called within user gesture
      });
    }

    if (!audioUnlockedSilentSample) {
      try {
        const buffer = ctx.createBuffer(1, 1, Math.min(44100, ctx.sampleRate || 22050));
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
        audioUnlockedSilentSample = true;
      } catch {
        // Ignore silent-sample unlock fallback errors
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function installGlobalAudioUnlocker(): void {
  if (globalUnlockerInstalled) return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  globalUnlockerInstalled = true;

  const unlock = () => {
    primeAudioContext();
  };

  window.addEventListener('pointerdown', unlock, { passive: true, capture: true });
  window.addEventListener('touchstart', unlock, { passive: true, capture: true });
  window.addEventListener('keydown', unlock, { passive: true, capture: true });
  window.addEventListener('click', unlock, { passive: true, capture: true });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  installGlobalAudioUnlocker();
}

function scheduleCueSteps(ctx: AudioContext, spec: SoundCueSpec): void {
  const baseTime = ctx.currentTime + 0.008;
  for (const step of spec.steps) {
    const start = baseTime + step.offsetSec;
    const end = start + step.durationSec;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = step.waveform;
    osc.frequency.setValueAtTime(step.frequencyHz, start);

    // Smooth click-free exponential envelope
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0002, step.peakGain),
      start + step.attackSec
    );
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
