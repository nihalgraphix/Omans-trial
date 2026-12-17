import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildOnlineProbeUrl,
  DEFAULT_RECONNECT_INTERVAL_SECONDS,
  formatOfflineReconnectMessage,
  ONLINE_PROBE_PARAM,
  stepReconnectCountdown,
} from './offlineReconnect.ts';

test('stepReconnectCountdown counts down and resets cleanly on reconnect probe', () => {
  assert.equal(DEFAULT_RECONNECT_INTERVAL_SECONDS, 5);

  const s4 = stepReconnectCountdown(5);
  assert.deepEqual(s4, { nextSeconds: 4, shouldProbe: false });

  const s1 = stepReconnectCountdown(2);
  assert.deepEqual(s1, { nextSeconds: 1, shouldProbe: false });

  const reset = stepReconnectCountdown(1);
  assert.deepEqual(reset, { nextSeconds: 5, shouldProbe: true });

  const zeroReset = stepReconnectCountdown(0, 7);
  assert.deepEqual(zeroReset, { nextSeconds: 7, shouldProbe: true });
});

test('formatOfflineReconnectMessage outputs clear user-facing countdown copy', () => {
  assert.equal(
    formatOfflineReconnectMessage(5),
    'You are offline, reconnecting (5s)'
  );
  assert.equal(
    formatOfflineReconnectMessage(1),
    'You are offline, reconnecting (1s)'
  );
  assert.equal(
    formatOfflineReconnectMessage(-3),
    'You are offline, reconnecting (0s)'
  );
});

test('buildOnlineProbeUrl attaches the SW-bypass query parameter', () => {
  const url = buildOnlineProbeUrl(1700000000123);
  assert.equal(url, `/manifest.webmanifest?${ONLINE_PROBE_PARAM}=1700000000123`);
});
