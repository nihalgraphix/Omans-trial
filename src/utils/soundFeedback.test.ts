import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getSoundCueSpec,
  isSoundFeedbackEnabled,
  playSoundFeedback,
  primeAudioContext,
  setSoundFeedbackEnabled,
  shouldTriggerSoundCue,
  SOUND_FEEDBACK_STORAGE_KEY,
} from './soundFeedback.ts';

describe('soundFeedback', () => {
  it('defines clear subtle ascending envelopes for cart-add and checkout-success cues', () => {
    const cartSpec = getSoundCueSpec('cart-add');
    const checkoutSpec = getSoundCueSpec('checkout-success');

    assert.equal(cartSpec.steps.length, 2);
    assert.ok(cartSpec.steps[0].frequencyHz < cartSpec.steps[1].frequencyHz);
    assert.ok(cartSpec.steps.every((s) => s.peakGain >= 0.05 && s.peakGain <= 0.25));
    assert.ok(cartSpec.steps.every((s) => s.attackSec > 0 && s.durationSec > s.attackSec));

    assert.equal(checkoutSpec.steps.length, 4);
    assert.ok(checkoutSpec.steps[0].frequencyHz < checkoutSpec.steps[1].frequencyHz);
    assert.ok(checkoutSpec.steps[1].frequencyHz < checkoutSpec.steps[2].frequencyHz);
    assert.ok(checkoutSpec.steps.every((s) => s.peakGain >= 0.05 && s.peakGain <= 0.25));
  });

  it('prevents overlapping chimes during rapid bulk cart additions via cooldown', () => {
    const history = { 'cart-add': 1000 };
    assert.equal(shouldTriggerSoundCue('cart-add', 1050, history), false);
    assert.equal(shouldTriggerSoundCue('cart-add', 1120, history), true);
    assert.equal(shouldTriggerSoundCue('checkout-success', 1050, history), true);
  });

  it('reads and writes sound preference safely from storage', () => {
    const mem = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };

    assert.equal(isSoundFeedbackEnabled(mockStorage), true);
    setSoundFeedbackEnabled(false, mockStorage);
    assert.equal(mem.get(SOUND_FEEDBACK_STORAGE_KEY), 'false');
    assert.equal(isSoundFeedbackEnabled(mockStorage), false);

    setSoundFeedbackEnabled(true, mockStorage);
    assert.equal(isSoundFeedbackEnabled(mockStorage), true);
  });

  it('fails gracefully when AudioContext is unavailable in headless/Node environments', () => {
    assert.equal(primeAudioContext(), false);
    assert.equal(playSoundFeedback('cart-add'), false);
    assert.equal(playSoundFeedback('checkout-success'), false);
  });
});
