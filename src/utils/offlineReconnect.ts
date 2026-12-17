export const DEFAULT_RECONNECT_INTERVAL_SECONDS = 5;
export const ONLINE_PROBE_PATH = '/manifest.webmanifest';
export const ONLINE_PROBE_PARAM = '__online_probe';

export interface ReconnectCountdownStep {
  nextSeconds: number;
  shouldProbe: boolean;
}

/**
 * Advances the offline reconnection countdown by 1 second.
 * When reaching 0, triggers a connectivity probe and resets to `maxSeconds`.
 */
export function stepReconnectCountdown(
  remainingSeconds: number,
  maxSeconds = DEFAULT_RECONNECT_INTERVAL_SECONDS
): ReconnectCountdownStep {
  const safeMax = Math.max(1, Math.floor(maxSeconds));
  const safeRemaining = Math.max(0, Math.floor(remainingSeconds));
  if (safeRemaining <= 1) {
    return { nextSeconds: safeMax, shouldProbe: true };
  }
  return { nextSeconds: safeRemaining - 1, shouldProbe: false };
}

/**
 * Formats the offline reconnection banner message with countdown seconds.
 */
export function formatOfflineReconnectMessage(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `You are offline, reconnecting (${safeSeconds}s)`;
}

/**
 * Builds a cache-busting connectivity probe URL explicitly bypassed by the Service Worker.
 */
export function buildOnlineProbeUrl(timestamp = Date.now()): string {
  const safeTs = Number.isFinite(timestamp) ? Math.floor(timestamp) : 0;
  return `${ONLINE_PROBE_PATH}?${ONLINE_PROBE_PARAM}=${safeTs}`;
}
