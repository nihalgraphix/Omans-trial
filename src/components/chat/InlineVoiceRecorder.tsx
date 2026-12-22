import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2, Pause, Play, Square, Trash2 } from 'lucide-react';
import {
  MAX_CHAT_VOICE_DATA_URL_CHARS,
  MAX_VOICE_NOTE_SECONDS,
  VOICE_NOTE_AUDIO_BITRATE,
  buildVoiceNoteFilename,
  buildVoiceNoteLabel,
  formatDurationSeconds,
  pickSupportedAudioMimeType,
} from '../../utils/chatUtils';

export interface VoiceNotePayload {
  text: string;
  attachmentName: string;
  attachmentType: 'audio';
  attachmentUrl: string;
}

const LIVE_BAR_COUNT = 26;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not process voice recording.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

export function InlineVoiceRecorderBar({
  onCancel,
  onSend,
  onError,
  disabled = false,
  resetKey,
}: {
  onCancel: () => void;
  onSend: (payload: VoiceNotePayload) => Promise<void>;
  onError?: (message: string) => void;
  disabled?: boolean;
  resetKey?: string;
}) {
  const [phase, setPhase] = useState<'starting' | 'recording' | 'processing' | 'preview'>(
    'starting'
  );
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(LIVE_BAR_COUNT).fill(0.18));
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [audioMime, setAudioMime] = useState<string>('audio/webm');
  const [recordedDuration, setRecordedDuration] = useState<number>(1);
  const [sending, setSending] = useState(false);

  // Preview playback state
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewCurrentSec, setPreviewCurrentSec] = useState(0);

  // Recorder & Web Audio refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const startedAtMsRef = useRef<number>(0);
  const secondsRef = useRef<number>(0);
  const actionAfterStopRef = useRef<'preview' | 'send' | 'discard'>('preview');
  const mountedRef = useRef<boolean>(true);
  const onSendRef = useRef(onSend);
  const onCancelRef = useRef(onCancel);
  const onErrorRef = useRef(onError);
  onSendRef.current = onSend;
  onCancelRef.current = onCancel;
  onErrorRef.current = onError;

  const stopMeteringAndTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      analyserRef.current = null;
      void ctx.close().catch(() => {
        // Ignore close errors
      });
    }
  }, []);

  const stopTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const cleanupAll = useCallback(() => {
    stopMeteringAndTimer();
    const rec = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (rec && rec.state !== 'inactive') {
      actionAfterStopRef.current = 'discard';
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    stopTracks();
  }, [stopMeteringAndTimer, stopTracks]);

  const sendPackagedVoice = useCallback(async (url: string, duration: number, mime: string) => {
    const safeDuration = Math.max(1, Math.round(duration || 1));
    setSending(true);
    try {
      await onSendRef.current({
        text: buildVoiceNoteLabel(safeDuration),
        attachmentName: buildVoiceNoteFilename(safeDuration, mime),
        attachmentType: 'audio',
        attachmentUrl: url,
      });
      if (mountedRef.current) {
        onCancelRef.current();
      }
    } catch (err) {
      if (mountedRef.current) {
        onErrorRef.current?.(
          err instanceof Error ? err.message : 'Unable to send voice message.'
        );
        setSending(false);
        setPhase('preview');
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    const startRecording = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        onErrorRef.current?.(
          'Voice recording is not supported in this browser. You can attach an audio file from the + menu.'
        );
        onCancelRef.current();
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;

        const mimeType = pickSupportedAudioMimeType();
        const options: MediaRecorderOptions = {
          audioBitsPerSecond: VOICE_NOTE_AUDIO_BITRATE,
          ...(mimeType ? { mimeType } : {}),
        };
        let recorder: MediaRecorder;
        try {
          recorder = new MediaRecorder(stream, options);
        } catch {
          recorder = new MediaRecorder(stream);
        }

        const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
        setAudioMime(resolvedMime);
        chunksRef.current = [];
        actionAfterStopRef.current = 'preview';

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          const action = actionAfterStopRef.current;
          const elapsed = Math.max(
            1,
            Math.round(
              Math.max(
                secondsRef.current,
                startedAtMsRef.current > 0 ? (Date.now() - startedAtMsRef.current) / 1000 : 1
              )
            )
          );
          stopMeteringAndTimer();
          stopTracks();
          mediaRecorderRef.current = null;

          if (action === 'discard' || !mountedRef.current) {
            return;
          }

          const blob = new Blob(chunksRef.current, { type: resolvedMime });
          if (blob.size < 120) {
            onErrorRef.current?.('Recording was too short. Hold or speak for at least 1 second.');
            onCancelRef.current();
            return;
          }

          setPhase('processing');
          void blobToDataUrl(blob)
            .then(async (dataUrl) => {
              if (!mountedRef.current) return;
              if (dataUrl.length > MAX_CHAT_VOICE_DATA_URL_CHARS) {
                onErrorRef.current?.(
                  `Voice clip is too large to send inline. Please keep voice messages under ${MAX_VOICE_NOTE_SECONDS} seconds.`
                );
                onCancelRef.current();
                return;
              }
              setAudioDataUrl(dataUrl);
              setRecordedDuration(elapsed);
              if (action === 'send') {
                await sendPackagedVoice(dataUrl, elapsed, resolvedMime);
              } else {
                setPhase('preview');
              }
            })
            .catch(() => {
              if (!mountedRef.current) return;
              onErrorRef.current?.('Could not encode your voice message. Please try again.');
              onCancelRef.current();
            });
        };

        mediaRecorderRef.current = recorder;
        startedAtMsRef.current = Date.now();
        secondsRef.current = 0;
        setElapsedSec(0);
        recorder.start(250);
        setPhase('recording');

        // Start elapsed timer with auto-stop at MAX_VOICE_NOTE_SECONDS
        timerRef.current = window.setInterval(() => {
          const next = Math.min(
            MAX_VOICE_NOTE_SECONDS,
            Math.floor((Date.now() - startedAtMsRef.current) / 1000)
          );
          secondsRef.current = next;
          setElapsedSec(next);
          if (next >= MAX_VOICE_NOTE_SECONDS && mediaRecorderRef.current?.state === 'recording') {
            actionAfterStopRef.current = 'preview';
            mediaRecorderRef.current.stop();
          }
        }, 250);

        // Start live microphone waveform metering (graceful fallback if blocked)
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            audioCtxRef.current = ctx;
            analyserRef.current = analyser;
            const data = new Uint8Array(analyser.frequencyBinCount);
            let lastUpdate = 0;
            const tick = (now: number) => {
              if (cancelled || !analyserRef.current) return;
              if (now - lastUpdate >= 70) {
                lastUpdate = now;
                analyserRef.current.getByteTimeDomainData(data);
                let sumSq = 0;
                for (let i = 0; i < data.length; i++) {
                  const v = (data[i] - 128) / 128;
                  sumSq += v * v;
                }
                const rms = Math.sqrt(sumSq / data.length);
                const level = Math.max(0.14, Math.min(1, rms * 3.8 + 0.08));
                setLevels((prev) => [...prev.slice(1), level]);
              }
              rafRef.current = window.requestAnimationFrame(tick);
            };
            rafRef.current = window.requestAnimationFrame(tick);
          }
        } catch {
          // Graceful fallback with static pulse bars
        }
      } catch {
        if (!cancelled) {
          onErrorRef.current?.(
            'Microphone permission denied or no microphone detected. Allow mic access to send voice messages.'
          );
          onCancelRef.current();
        }
      }
    };

    void startRecording();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      cleanupAll();
    };
    // Intentionally tied to resetKey so switching threads restarts/cleans up cleanly
  }, [resetKey, cleanupAll, sendPackagedVoice, stopMeteringAndTimer, stopTracks]);

  const handleDiscard = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    actionAfterStopRef.current = 'discard';
    cleanupAll();
    onCancel();
  };

  const handleStopToPreview = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      actionAfterStopRef.current = 'preview';
      mediaRecorderRef.current.stop();
    }
  };

  const handleSendClick = () => {
    if (sending || disabled) return;
    if (phase === 'recording' && mediaRecorderRef.current?.state === 'recording') {
      actionAfterStopRef.current = 'send';
      mediaRecorderRef.current.stop();
      return;
    }
    if (phase === 'preview' && audioDataUrl) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      void sendPackagedVoice(audioDataUrl, recordedDuration, audioMime);
    }
  };

  const togglePreviewPlay = () => {
    const el = previewAudioRef.current;
    if (!el || !audioDataUrl) return;
    if (previewPlaying) {
      el.pause();
    } else {
      void el.play().catch(() => {
        setPreviewPlaying(false);
      });
    }
  };

  const seekPreview = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = previewAudioRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * el.duration;
    setPreviewProgress(ratio);
    setPreviewCurrentSec(el.currentTime);
  };

  return (
    <div
      data-testid="inline-voice-recorder"
      role="region"
      aria-label="Voice message recorder"
      className="flex items-center gap-2 w-full"
    >
      {/* Discard button */}
      <button
        type="button"
        onClick={handleDiscard}
        disabled={sending}
        aria-label="Discard voice recording"
        title="Discard voice message"
        className="w-11 h-11 rounded-full border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#6B7280] hover:text-red-500 hover:border-red-300 dark:hover:border-red-800 flex items-center justify-center shrink-0 transition-colors disabled:opacity-40"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      {/* Center recording / preview capsule */}
      <div className="flex-1 min-w-0 flex items-center gap-2.5 rounded-full border border-red-200 dark:border-red-900/50 bg-white dark:bg-[#191B20] px-3.5 h-[44px]">
        {phase === 'starting' && (
          <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#A1A5AE]">
            <Loader2 className="w-4 h-4 animate-spin text-red-500" />
            <span>Starting microphone...</span>
          </div>
        )}

        {phase === 'processing' && (
          <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#A1A5AE]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            <span>{sending ? 'Sending voice note...' : 'Preparing voice note...'}</span>
          </div>
        )}

        {phase === 'recording' && (
          <>
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0"
            />
            <span className="text-xs font-semibold font-mono-num text-red-600 dark:text-red-400 shrink-0 tabular-nums">
              {formatDurationSeconds(elapsedSec)}
            </span>

            {/* Live Waveform Bars */}
            <div
              aria-hidden="true"
              className="flex-1 min-w-0 flex items-center justify-between gap-[2px] h-6 overflow-hidden"
            >
              {levels.map((lvl, idx) => (
                <span
                  key={idx}
                  className="w-[3px] rounded-full bg-red-500/80 dark:bg-red-400/85 transition-[height] duration-75 shrink-0"
                  style={{ height: `${Math.max(18, Math.round(lvl * 100))}%` }}
                />
              ))}
            </div>

            <span className="hidden sm:inline text-[10.5px] font-mono-num text-[#858B95] shrink-0">
              / {formatDurationSeconds(MAX_VOICE_NOTE_SECONDS)}
            </span>

            <button
              type="button"
              onClick={handleStopToPreview}
              aria-label="Stop and preview voice recording"
              title="Stop & preview"
              className="w-8 h-8 rounded-full bg-[#F4F5F7] dark:bg-[#262932] hover:bg-[#E8EAEE] dark:hover:bg-[#323642] text-[#17191C] dark:text-[#F5F5F5] flex items-center justify-center shrink-0 transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          </>
        )}

        {phase === 'preview' && audioDataUrl && (
          <>
            <audio
              ref={previewAudioRef}
              src={audioDataUrl}
              preload="metadata"
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) {
                  setRecordedDuration(Math.max(1, Math.round(dur)));
                }
              }}
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  setPreviewProgress(Math.min(1, el.currentTime / el.duration));
                  setPreviewCurrentSec(el.currentTime);
                }
              }}
              onPlay={() => setPreviewPlaying(true)}
              onPause={() => setPreviewPlaying(false)}
              onEnded={() => {
                setPreviewPlaying(false);
                setPreviewProgress(0);
                setPreviewCurrentSec(0);
              }}
              className="hidden"
            />

            <button
              type="button"
              onClick={togglePreviewPlay}
              aria-label={previewPlaying ? 'Pause voice preview' : 'Play voice preview'}
              className="w-8 h-8 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
            >
              {previewPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>

            <div
              onClick={seekPreview}
              role="slider"
              aria-label="Voice preview seek bar"
              aria-valuemin={0}
              aria-valuemax={recordedDuration}
              aria-valuenow={Math.round(previewCurrentSec)}
              tabIndex={0}
              className="flex-1 min-w-0 flex items-center gap-[2.5px] h-6 cursor-pointer overflow-hidden"
            >
              {levels.map((lvl, idx) => {
                const active = idx / levels.length <= previewProgress && previewProgress > 0;
                return (
                  <span
                    key={idx}
                    className={`flex-1 max-w-[4px] min-w-[2px] rounded-full transition-colors ${
                      active
                        ? 'bg-[var(--accent)]'
                        : 'bg-[#CBD2DC] dark:bg-[#3A3F4B]'
                    }`}
                    style={{ height: `${Math.max(22, Math.round(lvl * 100))}%` }}
                  />
                );
              })}
            </div>

            <span className="text-xs font-medium font-mono-num text-[#374151] dark:text-[#D1D5DB] shrink-0 tabular-nums">
              {previewPlaying
                ? formatDurationSeconds(previewCurrentSec)
                : formatDurationSeconds(recordedDuration)}
            </span>
          </>
        )}
      </div>

      {/* Send Voice Note Button */}
      <button
        type="button"
        onClick={handleSendClick}
        disabled={disabled || sending || phase === 'starting' || phase === 'processing'}
        aria-label="Send voice message"
        title="Send voice message"
        className="h-11 min-w-[54px] px-4 rounded-full bg-[#17191C] dark:bg-[var(--accent)] text-white dark:text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-45 flex items-center justify-center shrink-0 transition-opacity shadow-xs"
      >
        {sending ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <ArrowUp className="w-[18px] h-[18px]" strokeWidth={2.4} />
        )}
      </button>
    </div>
  );
}
