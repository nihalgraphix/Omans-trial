import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  FileAudio,
  FileText,
  Film,
  MapPin,
  Mic,
  Pause,
  Phone,
  Play,
  UserRound,
} from 'lucide-react';
import type { ChatMessage } from '../../types';
import {
  formatBytesSize,
  formatDurationSeconds,
  generateWaveformBars,
  getEventRsvpStats,
  getPollStats,
  isVoiceNoteAttachment,
  parseChatAttachmentPayload,
  parseVoiceNoteDurationSec,
} from '../../utils/chatUtils';

const VOICE_PLAY_EVENT = 'omans-voice-note-play';

function VoiceNotePlayer({
  msg,
  isMineBubble,
}: {
  msg: ChatMessage;
  isMineBubble: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    () => parseVoiceNoteDurationSec(msg.attachmentName, msg.text) || 0
  );
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);

  const bars = useMemo(() => generateWaveformBars(msg.id || msg.attachmentName || 'voice', 26), [
    msg.id,
    msg.attachmentName,
  ]);

  useEffect(() => {
    const handleOtherPlay = (ev: Event) => {
      const detail = (ev as CustomEvent<{ id: string }>).detail;
      if (detail?.id !== msg.id && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };
    window.addEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
    return () => window.removeEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
  }, [msg.id]);

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: { id: msg.id } }));
      el.playbackRate = speed;
      void el.play().catch(() => setPlaying(false));
    }
  };

  const cycleSpeed = () => {
    const next: 1 | 1.5 | 2 = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    const effectiveDur =
      el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    if (!el || effectiveDur <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * effectiveDur;
    setCurrentTime(el.currentTime);
  };

  return (
    <div
      data-testid="voice-note-player"
      className="flex items-center gap-2.5 min-w-[220px] sm:min-w-[250px] py-0.5"
    >
      <audio
        ref={audioRef}
        src={msg.attachmentUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        className="hidden"
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-opacity hover:opacity-90 ${
          isMineBubble
            ? 'bg-white/20 text-white'
            : 'bg-[var(--accent)] text-[var(--accent-foreground)]'
        }`}
      >
        {playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Voice message progress"
          aria-valuemin={0}
          aria-valuemax={Math.max(1, Math.round(duration))}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className="flex items-center gap-[2.5px] h-6 cursor-pointer"
        >
          {bars.map((h, idx) => {
            const passed = progress > 0 && idx / bars.length <= progress;
            return (
              <span
                key={idx}
                className={`flex-1 max-w-[4px] min-w-[2px] rounded-full transition-all duration-150 ${
                  passed
                    ? isMineBubble
                      ? 'bg-white'
                      : 'bg-[var(--accent)]'
                    : isMineBubble
                    ? 'bg-white/35'
                    : 'bg-[#CBD2DC] dark:bg-[#3A3F4B]'
                } ${playing && !passed ? 'animate-pulse' : ''}`}
                style={{
                  height: `${Math.round(h * 100)}%`,
                  animationDelay: `${(idx % 6) * 90}ms`,
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono-num opacity-80">
          <span className="inline-flex items-center gap-1">
            <Mic className="w-3 h-3 shrink-0" />
            <span>
              {playing || currentTime > 0
                ? formatDurationSeconds(currentTime)
                : formatDurationSeconds(duration) || '0:01'}
            </span>
          </span>

          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Playback speed ${speed}x`}
            title="Change playback speed"
            className={`px-1.5 py-0.5 rounded-md font-semibold text-[10px] leading-none transition-colors ${
              isMineBubble
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20'
            }`}
          >
            {speed}×
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChatAttachmentMessageContent({
  msg,
  isMineBubble,
  currentUid,
  onOpenLightbox,
  onVotePoll,
  onToggleEventRsvp,
  onCopyText,
}: {
  msg: ChatMessage;
  isMineBubble: boolean;
  currentUid?: string;
  onOpenLightbox: (img: { url: string; name: string }) => void;
  onVotePoll: (optionIndex: number, allowMultiple: boolean) => void;
  onToggleEventRsvp: () => void;
  onCopyText: (value: string, label?: string) => void;
}) {
  const payload = parseChatAttachmentPayload(msg.attachmentUrl);

  // 1. Inline Image or Camera Snapshot
  if (
    msg.attachmentUrl &&
    (msg.attachmentType === 'image' || msg.attachmentType === 'camera') &&
    msg.attachmentUrl.startsWith('data:image/')
  ) {
    return (
      <button
        type="button"
        onClick={() =>
          onOpenLightbox({
            url: msg.attachmentUrl!,
            name: msg.attachmentName || 'Shared photo',
          })
        }
        className="block rounded-xl overflow-hidden border border-black/10 max-w-[260px] hover:opacity-95 transition-opacity"
        aria-label={`Preview image ${msg.attachmentName || 'attachment'}`}
      >
        <img
          src={msg.attachmentUrl}
          alt={msg.attachmentName || 'Shared photo'}
          referrerPolicy="no-referrer"
          className="w-full max-h-56 object-cover"
        />
      </button>
    );
  }

  // 2. Inline Video Data URL or Video Metadata Card
  if (msg.attachmentType === 'video') {
    if (msg.attachmentUrl?.startsWith('data:video/')) {
      return (
        <div className="rounded-xl overflow-hidden border border-black/10 max-w-[280px] bg-black">
          <video controls src={msg.attachmentUrl} className="w-full max-h-56" />
        </div>
      );
    }
    if (payload?.kind === 'filemeta') {
      return (
        <div
          className={`rounded-xl overflow-hidden border max-w-[260px] ${
            isMineBubble
              ? 'border-white/15 bg-white/10'
              : 'border-[#E5E7EB] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]'
          }`}
        >
          {payload.posterUrl && (
            <img
              src={payload.posterUrl}
              alt={payload.name}
              className="w-full max-h-40 object-cover opacity-90"
            />
          )}
          <div className="px-3 py-2 flex items-center gap-2.5 text-xs">
            <Film className="w-4 h-4 text-[#007BFC] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold truncate">{payload.name}</div>
              <div className="text-[11px] opacity-75 font-mono-num">
                Video · {formatBytesSize(payload.sizeBytes)}
                {payload.durationSec ? ` · ${formatDurationSeconds(payload.durationSec)}` : ''}
              </div>
            </div>
          </div>
        </div>
      );
    }
  }

  // 3. Inline Voice Note Player, Audio Clip, or Audio Metadata Card
  if (msg.attachmentType === 'audio') {
    if (msg.attachmentUrl?.startsWith('data:audio/')) {
      if (isVoiceNoteAttachment(msg.attachmentName, msg.text)) {
        return <VoiceNotePlayer msg={msg} isMineBubble={isMineBubble} />;
      }
      return (
        <div
          className={`rounded-xl px-3 py-2.5 border space-y-1.5 min-w-[220px] ${
            isMineBubble
              ? 'border-white/15 bg-white/10'
              : 'border-[#E5E7EB] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium">
            <span className="inline-flex items-center gap-2 min-w-0">
              <FileAudio className="w-4 h-4 text-[#FA6533] shrink-0" />
              <span className="truncate">{msg.attachmentName || 'Audio clip'}</span>
            </span>
            <a
              href={msg.attachmentUrl}
              download={msg.attachmentName || 'audio-clip'}
              aria-label={`Download ${msg.attachmentName || 'audio clip'}`}
              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          </div>
          <audio controls src={msg.attachmentUrl} className="w-full h-8" />
        </div>
      );
    }
    if (payload?.kind === 'filemeta') {
      return (
        <div
          className={`rounded-xl px-3 py-2.5 border flex items-center gap-2.5 text-xs ${
            isMineBubble
              ? 'border-white/15 bg-white/10'
              : 'border-[#E5E7EB] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]'
          }`}
        >
          <FileAudio className="w-4 h-4 text-[#FA6533] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold truncate">{payload.name}</div>
            <div className="text-[11px] opacity-75 font-mono-num">
              Audio · {formatBytesSize(payload.sizeBytes)}
            </div>
          </div>
        </div>
      );
    }
  }

  // 4. Document / PDF Attachment
  if (msg.attachmentType === 'pdf' || msg.attachmentType === 'document') {
    const inlineDownloadable = Boolean(msg.attachmentUrl?.startsWith('data:'));
    const sizeBytes = payload?.kind === 'filemeta' ? payload.sizeBytes : undefined;
    return (
      <div
        className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2.5 text-xs ${
          isMineBubble
            ? 'border-white/15 bg-white/10'
            : 'border-[#E5E7EB] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#7F66FF]/20 text-[#7F66FF] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold truncate max-w-[180px]">
              {msg.attachmentName || 'Document'}
            </div>
            <div className="text-[11px] opacity-75 font-mono-num">
              {msg.attachmentType === 'pdf' ? 'PDF Document' : 'Document'}
              {sizeBytes ? ` · ${formatBytesSize(sizeBytes)}` : ''}
            </div>
          </div>
        </div>
        {inlineDownloadable && (
          <a
            href={msg.attachmentUrl}
            download={msg.attachmentName || 'document'}
            aria-label={`Download ${msg.attachmentName || 'document'}`}
            className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    );
  }

  // 5. Contact Card
  if (msg.attachmentType === 'contact' && payload?.kind === 'contact') {
    return (
      <div
        className={`rounded-xl p-3 border space-y-2 min-w-[210px] ${
          isMineBubble
            ? 'border-white/15 bg-white/10'
            : 'border-[#E5E7EB] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-[#009DE2]/20 text-[#009DE2] flex items-center justify-center shrink-0">
            <UserRound className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate">{payload.name}</div>
            {payload.org && (
              <div className="text-[11px] opacity-75 truncate">{payload.org}</div>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-current/10 text-xs">
          <span className="inline-flex items-center gap-1.5 font-mono-num truncate">
            <Phone className="w-3 h-3 text-[#009DE2] shrink-0" />
            <span>{payload.phone}</span>
          </span>
          <button
            type="button"
            onClick={() => onCopyText(payload.phone, `Copied ${payload.phone}`)}
            aria-label={`Copy ${payload.phone}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/10 dark:bg-white/10 hover:opacity-85 text-[11px] font-medium shrink-0"
          >
            <Copy className="w-3 h-3" />
            <span>Copy</span>
          </button>
        </div>
        {payload.email && (
          <div className="text-[11px] opacity-80 truncate">{payload.email}</div>
        )}
      </div>
    );
  }

  // 6. Interactive Live Poll Card
  if (msg.attachmentType === 'poll' && payload?.kind === 'poll') {
    const stats = getPollStats(msg.reactions, payload.options.length, currentUid);
    const maxVotes = Math.max(1, ...stats.counts);

    return (
      <div
        className={`rounded-xl p-3 border space-y-2.5 min-w-[230px] ${
          isMineBubble
            ? 'border-white/15 bg-white/10'
            : 'border-[#E5E7EB] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]'
        }`}
      >
        <div>
          <div className="text-[13px] font-semibold leading-snug">{payload.question}</div>
          <div className="text-[10.5px] opacity-75 mt-0.5">
            {payload.allowMultiple ? 'Select one or more' : 'Select one'} ·{' '}
            <span className="font-mono-num">{stats.totalVotes}</span>{' '}
            {stats.totalVotes === 1 ? 'vote' : 'votes'}
          </div>
        </div>

        <div className="space-y-1.5">
          {payload.options.map((opt, idx) => {
            const count = stats.counts[idx] ?? 0;
            const voted = stats.votedByMe[idx] ?? false;
            const pct = stats.totalVotes > 0 ? Math.round((count / maxVotes) * 100) : 0;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onVotePoll(idx, payload.allowMultiple)}
                className={`w-full relative overflow-hidden text-left px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                  voted
                    ? 'border-[#FFBC38] bg-[#FFBC38]/15 font-semibold'
                    : isMineBubble
                    ? 'border-white/15 hover:border-white/35'
                    : 'border-[#E5E7EB] dark:border-[#30333A] hover:border-[#FFBC38]'
                }`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-[#FFBC38]/20 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
                <div className="relative flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        voted
                          ? 'bg-[#FFBC38] border-[#FFBC38] text-[#17191C]'
                          : 'border-current/40'
                      }`}
                    >
                      {voted && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                    <span className="truncate">{opt}</span>
                  </div>
                  <span className="text-[11px] font-mono-num opacity-80 shrink-0">{count}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 7. Calendar Event Card
  if (msg.attachmentType === 'event' && payload?.kind === 'event') {
    const parsedDate = new Date(`${payload.date}T00:00:00`);
    const monthLabel = Number.isNaN(parsedDate.getTime())
      ? 'EVT'
      : parsedDate.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
    const dayLabel = Number.isNaN(parsedDate.getTime())
      ? '—'
      : String(parsedDate.getDate());
    const rsvp = getEventRsvpStats(msg.reactions, currentUid);

    return (
      <div
        className={`rounded-xl p-3 border space-y-2.5 min-w-[225px] ${
          isMineBubble
            ? 'border-white/15 bg-white/10'
            : 'border-[#E5E7EB] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div className="w-10 h-11 rounded-xl overflow-hidden border border-[#FF2E74]/30 flex flex-col shrink-0 text-center bg-white dark:bg-[#181A20] text-[#17191C] dark:text-white">
            <span className="bg-[#FF2E74] text-white text-[9px] font-bold py-0.5 tracking-wider">
              {monthLabel}
            </span>
            <span className="text-sm font-bold font-mono-num leading-6">{dayLabel}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold leading-snug">{payload.title}</div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] opacity-80 mt-0.5 font-mono-num">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3 text-[#FF2E74]" />
                <span>{payload.date}</span>
              </span>
              {payload.time && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#FF2E74]" />
                  <span>{payload.time}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {payload.location && (
          <div className="flex items-center gap-1.5 text-[11px] opacity-85">
            <MapPin className="w-3.5 h-3.5 text-[#FF2E74] shrink-0" />
            <span className="truncate">{payload.location}</span>
          </div>
        )}
        {payload.notes && <p className="text-[11px] opacity-80 leading-relaxed">{payload.notes}</p>}

        <button
          type="button"
          onClick={onToggleEventRsvp}
          className={`w-full py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            rsvp.goingByMe
              ? 'bg-[#FF2E74] text-white'
              : isMineBubble
              ? 'bg-white/15 hover:bg-white/25'
              : 'bg-white dark:bg-[#191B20] border border-[#E5E7EB] dark:border-[#30333A] hover:border-[#FF2E74]'
          }`}
        >
          <Check className="w-3.5 h-3.5" />
          <span>
            {rsvp.goingByMe ? 'Going' : 'Confirm Attendance'}
            {rsvp.goingCount > 0 ? ` (${rsvp.goingCount})` : ''}
          </span>
        </button>
      </div>
    );
  }

  // 8. Sticker Card
  if (msg.attachmentType === 'sticker' && payload?.kind === 'sticker') {
    if (payload.imageUrl) {
      return (
        <div className="flex flex-col items-center gap-1 py-1">
          <img
            src={payload.imageUrl}
            alt={payload.label}
            className="w-28 h-28 object-contain rounded-2xl"
          />
          <span className="text-[11px] font-medium opacity-75">{payload.label}</span>
        </div>
      );
    }
    return (
      <div
        className="inline-flex flex-col items-center gap-1.5 px-4 py-3 rounded-2xl border"
        style={{
          backgroundColor: `${payload.accent || '#00D98B'}18`,
          borderColor: `${payload.accent || '#00D98B'}44`,
        }}
      >
        <span className="text-4xl leading-none">{payload.emoji || '✨'}</span>
        <span className="text-xs font-bold tracking-tight">{payload.label}</span>
      </div>
    );
  }

  return null;
}

export function shouldRenderFallbackMessageText(msg: ChatMessage): boolean {
  if (!msg.text) return false;
  if (
    msg.attachmentType === 'poll' ||
    msg.attachmentType === 'event' ||
    msg.attachmentType === 'contact' ||
    msg.attachmentType === 'sticker'
  ) {
    // Rich cards already display full question/title/contact/sticker details natively
    return false;
  }
  if (
    msg.attachmentType === 'audio' &&
    msg.attachmentUrl?.startsWith('data:audio/') &&
    /^voice message(?:\s*\(\d+:\d{2}\))?$/i.test(msg.text.trim())
  ) {
    return false;
  }
  return true;
}
