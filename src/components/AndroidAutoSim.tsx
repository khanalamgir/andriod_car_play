import React, { useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Mic,
  ListMusic,
  Radio,
} from 'lucide-react';
import type { MediaSessionEventEntry, MediaTrack, YouTubeSearchResult } from '../types/media';
import { formatDuration, formatSourceLabel } from '../utils/format';
import { CoverArt } from './CoverArt';
import { YouTubeVoiceSearch } from './YouTubeVoiceSearch';

interface AndroidAutoSimProps {
  activeTrack: MediaTrack | null;
  tracks: MediaTrack[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  isOnline: boolean;
  mediaEvents: MediaSessionEventEntry[];
  onSimulateMediaAction: (action: 'playpause' | 'prev' | 'next' | 'seekback' | 'seekfwd') => void;
  onSelectTrack: (track: MediaTrack) => void;
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectYouTubeResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
  onBackToDrive?: () => void;
}

export const AndroidAutoSim: React.FC<AndroidAutoSimProps> = ({
  activeTrack,
  tracks,
  isPlaying,
  currentTime,
  duration,
  playbackRate,
  isOnline,
  mediaEvents,
  onSimulateMediaAction,
  onSelectTrack,
  onSearchYouTube,
  onSelectYouTubeResult,
  onBackToDrive,
}) => {
  const [dashTab, setDashTab] = useState<'now-playing' | 'browse' | 'search'>('now-playing');
  const [showInspector, setShowInspector] = useState(false);

  const playableTracks = tracks.filter((t) => isOnline || t.hasLocalAudioBlob);
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Android Auto
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Widescreen head-unit view · {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x ·{' '}
            {isOnline ? 'Online' : 'Offline Vault'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onBackToDrive && (
            <button
              type="button"
              onClick={onBackToDrive}
              className="min-h-[40px] px-4 rounded-full bg-[#33CCFF] text-xs font-bold text-[#090B0E] hover:bg-[#5CD6FF] transition-colors cursor-pointer whitespace-nowrap"
            >
              Drive Mode
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            className="min-h-[40px] px-4 rounded-full border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181B20] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {showInspector ? 'Hide Steering Tester' : 'Steering-Wheel Tester'}
          </button>
        </div>
      </div>

      {/* Widescreen Head-Unit Display (always crisp automotive display surface) */}
      <div className="rounded-3xl border border-slate-300 dark:border-white/10 bg-[#0B0D10] overflow-hidden flex flex-col md:flex-row min-h-[420px] shadow-2xl">
        {/* Waze-Inspired Infotainment Dock */}
        <aside className="flex md:flex-col items-center justify-between gap-3 bg-[#121418] border-b md:border-b-0 md:border-r border-white/[0.06] px-4 py-3 md:py-5 md:w-20 shrink-0">
          <div className="flex md:flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => setDashTab('now-playing')}
              className={`min-h-[52px] min-w-[52px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                dashTab === 'now-playing'
                  ? 'bg-[#1ED760] text-[#090B0E]'
                  : 'bg-[#1C2026] text-zinc-400 hover:text-white'
              }`}
              title="Now Playing"
              aria-label="Android Auto Now Playing"
            >
              <Radio className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setDashTab('browse')}
              className={`min-h-[52px] min-w-[52px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                dashTab === 'browse'
                  ? 'bg-white text-[#090B0E]'
                  : 'bg-[#1C2026] text-zinc-400 hover:text-white'
              }`}
              title="Queue"
              aria-label="Android Auto Queue"
            >
              <ListMusic className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDashTab('search')}
            className={`min-h-[52px] min-w-[52px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              dashTab === 'search'
                ? 'bg-[#33CCFF] text-[#090B0E]'
                : 'bg-[#1C2026] text-[#33CCFF] hover:bg-[#252A32]'
            }`}
            title="Voice Search YouTube"
            aria-label="Android Auto Voice Search YouTube"
          >
            <Mic className="w-5 h-5" />
          </button>
        </aside>

        {/* Main Head-Unit Canvas */}
        <div className="flex-1 flex flex-col justify-between p-6 sm:p-8">
          {dashTab === 'now-playing' ? (
            activeTrack ? (
              <div className="flex-1 flex flex-col justify-between gap-6">
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
                  <CoverArt
                    src={activeTrack.artworkUrl}
                    alt={activeTrack.title}
                    sourceType={activeTrack.sourceType}
                    className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl shrink-0"
                  />
                  <div className="min-w-0 text-center sm:text-left space-y-2 flex-1">
                    <p className="text-xs font-semibold text-[#1ED760]">
                      {formatSourceLabel(activeTrack.sourceType)} ·{' '}
                      {activeTrack.hasLocalAudioBlob ? 'Offline' : 'Audio Stream'}
                    </p>
                    <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug line-clamp-2">
                      {activeTrack.title}
                    </h2>
                    <p className="text-sm text-zinc-400 truncate">{activeTrack.creator}</p>

                    <div className="pt-3 space-y-1.5">
                      <div className="h-2 w-full rounded-full bg-[#22262E] overflow-hidden">
                        <div className="h-full bg-[#1ED760] rounded-full" style={{ width: `${progressPct}%` }} />
                      </div>
                      <div className="flex justify-between text-xs font-mono text-zinc-400">
                        <span>{formatDuration(currentTime)}</span>
                        <span>{formatDuration(duration)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-3">
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('seekback')}
                    className="min-h-[60px] rounded-2xl bg-[#181B20] flex items-center justify-center gap-1 text-xs font-mono text-zinc-200 hover:bg-[#22262E] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-[#33CCFF]" />
                    15
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('prev')}
                    className="min-h-[60px] rounded-2xl bg-[#181B20] flex items-center justify-center text-white hover:bg-[#22262E] cursor-pointer"
                    aria-label="Auto Previous"
                  >
                    <SkipBack className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('playpause')}
                    className="min-h-[60px] rounded-full bg-[#1ED760] text-[#090B0E] flex items-center justify-center hover:bg-[#3BE477] cursor-pointer"
                    aria-label="Auto Play or Pause"
                  >
                    {isPlaying ? (
                      <Pause className="w-7 h-7 fill-[#090B0E]" />
                    ) : (
                      <Play className="w-7 h-7 fill-[#090B0E] ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('next')}
                    className="min-h-[60px] rounded-2xl bg-[#181B20] flex items-center justify-center text-white hover:bg-[#22262E] cursor-pointer"
                    aria-label="Auto Next"
                  >
                    <SkipForward className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('seekfwd')}
                    className="min-h-[60px] rounded-2xl bg-[#181B20] flex items-center justify-center gap-1 text-xs font-mono text-zinc-200 hover:bg-[#22262E] cursor-pointer"
                  >
                    15
                    <RotateCw className="w-4 h-4 text-[#33CCFF]" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-sm text-zinc-400">
                Select a track from Queue or Voice Search to play.
              </div>
            )
          ) : dashTab === 'browse' ? (
            <div className="flex-1 divide-y divide-white/[0.06] max-h-[340px] overflow-y-auto">
              {playableTracks.map((t) => {
                const selected = t.id === activeTrack?.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onSelectTrack(t);
                      setDashTab('now-playing');
                    }}
                    className={`w-full min-h-[64px] px-3 py-2.5 rounded-xl flex items-center gap-4 text-left transition-colors cursor-pointer ${
                      selected ? 'bg-[#1C2026]' : 'hover:bg-[#181B20]'
                    }`}
                  >
                    <CoverArt
                      src={t.artworkUrl}
                      alt={t.title}
                      sourceType={t.sourceType}
                      className="w-11 h-11 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold truncate ${selected ? 'text-[#1ED760]' : 'text-white'}`}>
                        {t.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">{t.creator}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <YouTubeVoiceSearch
                isOnline={isOnline}
                drivingSize
                onSearchYouTube={onSearchYouTube}
                onSelectResult={(result, autoPlay) => {
                  onSelectYouTubeResult(result, autoPlay);
                  setDashTab('now-playing');
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Steering-Wheel & Lock-Screen Tester */}
      {showInspector && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#14171B] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Steering-Wheel Key Tester
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSimulateMediaAction('prev')}
                className="min-h-[42px] px-4 rounded-full bg-slate-100 dark:bg-[#1C2026] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => onSimulateMediaAction('playpause')}
                className="min-h-[42px] px-5 rounded-full bg-[#1ED760] text-xs font-semibold text-[#090B0E] hover:bg-[#3BE477] cursor-pointer"
              >
                Play / Pause
              </button>
              <button
                type="button"
                onClick={() => onSimulateMediaAction('next')}
                className="min-h-[42px] px-4 rounded-full bg-slate-100 dark:bg-[#1C2026] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Next
              </button>
              <button
                type="button"
                onClick={() => onSimulateMediaAction('seekfwd')}
                className="min-h-[42px] px-4 rounded-full bg-slate-100 dark:bg-[#1C2026] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                +15s
              </button>
            </div>

            {mediaEvents.length > 0 && (
              <div className="space-y-1 text-xs text-slate-500 dark:text-zinc-400 max-h-28 overflow-y-auto pt-2 border-t border-slate-200 dark:border-white/[0.06]">
                {mediaEvents.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="flex justify-between gap-2">
                    <span className="truncate">
                      <span className="font-mono text-sky-600 dark:text-[#33CCFF]">{ev.action}</span> · {ev.detail}
                    </span>
                    <span className="font-mono shrink-0">
                      {new Date(ev.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#14171B] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Lock-Screen Notification Preview
            </h2>
            {activeTrack ? (
              <div className="flex items-center gap-4">
                <CoverArt
                  src={activeTrack.artworkUrl}
                  alt={activeTrack.title}
                  sourceType={activeTrack.sourceType}
                  className="w-14 h-14 rounded-xl shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {activeTrack.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                    {activeTrack.creator} · {isPlaying ? 'Playing' : 'Paused'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-zinc-400">No active track.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
