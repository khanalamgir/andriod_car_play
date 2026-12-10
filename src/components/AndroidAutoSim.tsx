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
}) => {
  const [dashTab, setDashTab] = useState<'now-playing' | 'browse' | 'search'>('now-playing');
  const [showInspector, setShowInspector] = useState(false);

  const playableTracks = tracks.filter((t) => isOnline || t.hasLocalAudioBlob);
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white tracking-tight">Android Auto</h1>
          <p className="mt-1 text-sm text-slate-400">
            Simulated dashboard display · {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x ·{' '}
            {isOnline ? 'Online' : 'Offline Vault'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowInspector((v) => !v)}
          className="min-h-[40px] px-4 rounded-xl border border-slate-800 bg-[#111927] text-xs font-medium text-slate-300 hover:text-white transition-colors self-start sm:self-auto cursor-pointer"
        >
          {showInspector ? 'Hide Steering-Wheel Tester' : 'Steering-Wheel & Lock-Screen Tester'}
        </button>
      </div>

      {/* Widescreen Head-Unit Display */}
      <div className="rounded-3xl border border-slate-800 bg-[#060910] overflow-hidden flex flex-col md:flex-row min-h-[400px]">
        {/* Left Infotainment Dock */}
        <aside className="flex md:flex-col items-center justify-between gap-3 bg-[#090E18] border-b md:border-b-0 md:border-r border-slate-800/80 px-4 py-3 md:py-5 md:w-20 shrink-0">
          <div className="flex md:flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDashTab('now-playing')}
              className={`min-h-[50px] min-w-[50px] rounded-2xl flex items-center justify-center transition-colors cursor-pointer ${
                dashTab === 'now-playing'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-[#111927] text-slate-400 hover:text-white'
              }`}
              title="Now Playing"
              aria-label="Android Auto Now Playing"
            >
              <Radio className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setDashTab('browse')}
              className={`min-h-[50px] min-w-[50px] rounded-2xl flex items-center justify-center transition-colors cursor-pointer ${
                dashTab === 'browse'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-[#111927] text-slate-400 hover:text-white'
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
            className={`min-h-[50px] min-w-[50px] rounded-2xl flex items-center justify-center transition-colors cursor-pointer ${
              dashTab === 'search'
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-[#111927] text-cyan-400 hover:bg-[#182336]'
            }`}
            title="Voice Search YouTube"
            aria-label="Android Auto Voice Search YouTube"
          >
            <Mic className="w-5 h-5" />
          </button>
        </aside>

        {/* Main Screen Content */}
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
                    <p className="text-xs font-medium text-cyan-400">
                      {formatSourceLabel(activeTrack.sourceType)} ·{' '}
                      {activeTrack.hasLocalAudioBlob ? 'Offline' : 'Audio Stream'}
                    </p>
                    <h2 className="text-xl sm:text-2xl font-semibold text-white leading-snug line-clamp-2">
                      {activeTrack.title}
                    </h2>
                    <p className="text-sm text-slate-400 truncate">{activeTrack.creator}</p>

                    <div className="pt-3 space-y-1.5">
                      <div className="h-2 w-full rounded-full bg-[#131C2B] overflow-hidden">
                        <div className="h-full bg-cyan-400" style={{ width: `${progressPct}%` }} />
                      </div>
                      <div className="flex justify-between text-xs font-mono text-slate-400">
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
                    className="min-h-[58px] rounded-2xl bg-[#111927] flex items-center justify-center gap-1 text-xs font-mono text-slate-300 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-cyan-400" />
                    15
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('prev')}
                    className="min-h-[58px] rounded-2xl bg-[#111927] flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
                    aria-label="Auto Previous"
                  >
                    <SkipBack className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('playpause')}
                    className="min-h-[58px] rounded-2xl bg-cyan-500 text-slate-950 flex items-center justify-center hover:bg-cyan-400 cursor-pointer"
                    aria-label="Auto Play or Pause"
                  >
                    {isPlaying ? (
                      <Pause className="w-7 h-7 fill-slate-950" />
                    ) : (
                      <Play className="w-7 h-7 fill-slate-950 ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('next')}
                    className="min-h-[58px] rounded-2xl bg-[#111927] flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
                    aria-label="Auto Next"
                  >
                    <SkipForward className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateMediaAction('seekfwd')}
                    className="min-h-[58px] rounded-2xl bg-[#111927] flex items-center justify-center gap-1 text-xs font-mono text-slate-300 hover:text-white cursor-pointer"
                  >
                    15
                    <RotateCw className="w-4 h-4 text-cyan-400" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
                Select a track from Queue or Voice Search to play.
              </div>
            )
          ) : dashTab === 'browse' ? (
            <div className="flex-1 divide-y divide-slate-800/60 max-h-[340px] overflow-y-auto">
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
                    className={`w-full min-h-[64px] px-3 py-2.5 flex items-center gap-4 text-left transition-colors cursor-pointer ${
                      selected ? 'bg-cyan-500/10' : 'hover:bg-[#111927]'
                    }`}
                  >
                    <CoverArt
                      src={t.artworkUrl}
                      alt={t.title}
                      sourceType={t.sourceType}
                      className="w-11 h-11 rounded-xl shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold truncate ${selected ? 'text-cyan-300' : 'text-white'}`}>
                        {t.title}
                      </p>
                      <p className="text-xs text-slate-400 truncate">{t.creator}</p>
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
          <section className="rounded-2xl border border-slate-800/80 bg-[#111927] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Steering-Wheel Key Tester</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSimulateMediaAction('prev')}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#0B111C] text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => onSimulateMediaAction('playpause')}
                className="min-h-[42px] px-4 rounded-xl bg-cyan-500 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                Play / Pause
              </button>
              <button
                type="button"
                onClick={() => onSimulateMediaAction('next')}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#0B111C] text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
              >
                Next
              </button>
              <button
                type="button"
                onClick={() => onSimulateMediaAction('seekfwd')}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#0B111C] text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
              >
                +15s
              </button>
            </div>

            {mediaEvents.length > 0 && (
              <div className="space-y-1 text-xs text-slate-400 max-h-28 overflow-y-auto pt-2 border-t border-slate-800/70">
                {mediaEvents.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="flex justify-between gap-2">
                    <span className="truncate">
                      <span className="font-mono text-cyan-400">{ev.action}</span> · {ev.detail}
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

          <section className="rounded-2xl border border-slate-800/80 bg-[#111927] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Lock-Screen Notification Preview</h2>
            {activeTrack ? (
              <div className="flex items-center gap-4">
                <CoverArt
                  src={activeTrack.artworkUrl}
                  alt={activeTrack.title}
                  sourceType={activeTrack.sourceType}
                  className="w-14 h-14 rounded-xl shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white truncate">{activeTrack.title}</p>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
                    {activeTrack.creator} · {isPlaying ? 'Playing' : 'Paused'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">No active track.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
