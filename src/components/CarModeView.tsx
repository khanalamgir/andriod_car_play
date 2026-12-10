import React, { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  ArrowLeft,
  Sun,
  ListMusic,
  Mic,
  X,
} from 'lucide-react';
import type { MediaTrack, YouTubeSearchResult } from '../types/media';
import { formatDuration, formatSourceLabel } from '../utils/format';
import { CoverArt } from './CoverArt';
import { YouTubeVoiceSearch } from './YouTubeVoiceSearch';

interface CarModeViewProps {
  activeTrack: MediaTrack | null;
  tracks: MediaTrack[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  isOnline: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeekRelative: (deltaSeconds: number) => void;
  onSeekTo: (timeSeconds: number) => void;
  onCycleSpeed: () => void;
  onSelectTrack: (track: MediaTrack) => void;
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectYouTubeResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
  onExit: () => void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export const CarModeView: React.FC<CarModeViewProps> = ({
  activeTrack,
  tracks,
  isPlaying,
  currentTime,
  duration,
  playbackRate,
  isOnline,
  onTogglePlay,
  onPrev,
  onNext,
  onSeekRelative,
  onSeekTo,
  onCycleSpeed,
  onSelectTrack,
  onSearchYouTube,
  onSelectYouTubeResult,
  onExit,
}) => {
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [showVoiceSearch, setShowVoiceSearch] = useState(false);

  useEffect(() => {
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };

    if (wakeLockActive && nav.wakeLock?.request) {
      nav.wakeLock
        .request('screen')
        .then((s) => {
          if (cancelled) void s.release();
          else sentinel = s;
        })
        .catch(() => setWakeLockActive(false));
    }

    return () => {
      cancelled = true;
      if (sentinel) void sentinel.release();
    };
  }, [wakeLockActive]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const playableTracks = tracks.filter((t) => isOnline || t.hasLocalAudioBlob);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#070B12] text-slate-100 select-none overflow-hidden">
      {/* Minimal Driving Top Bar */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-8 py-4 border-b border-slate-800/60">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[48px] px-4 rounded-2xl bg-[#111927] flex items-center gap-2 text-sm font-medium text-slate-200 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5 text-cyan-400" />
          <span>Exit</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVoiceSearch(true)}
            className="min-h-[48px] px-4 rounded-2xl bg-[#111927] text-cyan-300 flex items-center gap-2 text-sm font-medium hover:bg-[#182336] cursor-pointer"
          >
            <Mic className="w-5 h-5" />
            <span>Voice</span>
          </button>

          <button
            type="button"
            onClick={() => setWakeLockActive((v) => !v)}
            className={`min-h-[48px] min-w-[48px] px-3 rounded-2xl flex items-center justify-center gap-1.5 text-xs font-mono transition-colors cursor-pointer ${
              wakeLockActive ? 'bg-cyan-500/20 text-cyan-300' : 'bg-[#111927] text-slate-400 hover:text-white'
            }`}
            title="Keep screen awake"
            aria-label="Toggle keep screen awake"
          >
            <Sun className="w-4 h-4" />
            <span className="hidden sm:inline">{wakeLockActive ? 'Awake' : 'Auto'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQueueDrawer(true)}
            className="min-h-[48px] px-4 rounded-2xl bg-[#111927] flex items-center gap-2 text-sm font-medium text-slate-200 hover:text-white cursor-pointer"
          >
            <ListMusic className="w-5 h-5 text-cyan-400" />
            <span>Queue</span>
          </button>
        </div>
      </div>

      {/* Serene Driving Playback Stage */}
      <div className="flex-1 flex flex-col justify-between max-w-3xl w-full mx-auto px-6 sm:px-10 py-8 overflow-y-auto">
        {activeTrack ? (
          <>
            <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8 text-center sm:text-left">
              <CoverArt
                src={activeTrack.artworkUrl}
                alt={activeTrack.title}
                sourceType={activeTrack.sourceType}
                className="w-32 h-32 sm:w-40 sm:h-40 rounded-3xl shrink-0"
              />
              <div className="min-w-0 space-y-2">
                <p className="text-xs font-medium text-cyan-400">
                  {formatSourceLabel(activeTrack.sourceType)} ·{' '}
                  {activeTrack.hasLocalAudioBlob ? 'Offline' : 'Audio Stream'}
                </p>
                <h1 className="text-2xl sm:text-4xl font-semibold text-white tracking-tight leading-tight line-clamp-2 text-balance">
                  {activeTrack.title}
                </h1>
                <p className="text-base sm:text-lg text-slate-400 truncate">
                  {activeTrack.creator}
                </p>
              </div>
            </div>

            <div className="space-y-3 my-6">
              <input
                type="range"
                min={0}
                max={Math.max(1, duration)}
                value={Math.min(currentTime, Math.max(1, duration))}
                onChange={(e) => onSeekTo(Number(e.target.value))}
                aria-label="Track playback position"
                className="w-full ev-scrubber ev-scrubber-lg"
                style={{
                  background: `linear-gradient(to right, #22d3ee ${progressPct}%, #1e293b ${progressPct}%)`,
                  borderRadius: '9999px',
                }}
              />
              <div className="flex items-center justify-between text-sm font-mono text-slate-400">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-4 items-center">
                <button
                  type="button"
                  onClick={onPrev}
                  className="min-h-[76px] rounded-2xl bg-[#111927] flex items-center justify-center text-slate-200 active:scale-[0.98] hover:bg-[#172235] transition-all cursor-pointer"
                  aria-label="Previous track"
                >
                  <SkipBack className="w-8 h-8" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="min-h-[88px] rounded-2xl bg-cyan-500 text-slate-950 flex items-center justify-center active:scale-[0.98] hover:bg-cyan-400 transition-all cursor-pointer"
                  aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
                >
                  {isPlaying ? (
                    <Pause className="w-11 h-11 fill-slate-950" />
                  ) : (
                    <Play className="w-11 h-11 fill-slate-950 ml-1" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  className="min-h-[76px] rounded-2xl bg-[#111927] flex items-center justify-center text-slate-200 active:scale-[0.98] hover:bg-[#172235] transition-all cursor-pointer"
                  aria-label="Next track"
                >
                  <SkipForward className="w-8 h-8" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => onSeekRelative(-15)}
                  className="min-h-[60px] rounded-2xl bg-[#0D131F] flex items-center justify-center gap-2 text-sm font-mono text-slate-300 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-cyan-400" />
                  <span>-15s</span>
                </button>

                <button
                  type="button"
                  onClick={onCycleSpeed}
                  className="min-h-[60px] rounded-2xl bg-[#0D131F] flex items-center justify-center text-sm font-mono text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
                </button>

                <button
                  type="button"
                  onClick={() => onSeekRelative(15)}
                  className="min-h-[60px] rounded-2xl bg-[#0D131F] flex items-center justify-center gap-2 text-sm font-mono text-slate-300 hover:text-white cursor-pointer"
                >
                  <span>+15s</span>
                  <RotateCw className="w-4 h-4 text-cyan-400" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-4">
            <p className="text-lg font-medium text-white">No Track Selected</p>
            <button
              type="button"
              onClick={() => setShowQueueDrawer(true)}
              className="min-h-[56px] px-8 rounded-2xl bg-cyan-500 text-slate-950 font-semibold text-base cursor-pointer"
            >
              Open Queue
            </button>
          </div>
        )}
      </div>

      {/* Queue Drawer */}
      {showQueueDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Driving Queue"
        >
          <div className="w-full max-w-2xl max-h-[82vh] rounded-t-3xl sm:rounded-3xl bg-[#0E1522] border border-slate-800 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h2 className="text-base font-semibold text-white">Queue</h2>
              <button
                type="button"
                onClick={() => setShowQueueDrawer(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close queue"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 p-3">
              {playableTracks.map((t) => {
                const selected = t.id === activeTrack?.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onSelectTrack(t);
                      setShowQueueDrawer(false);
                    }}
                    className={`w-full min-h-[68px] px-4 py-3 rounded-xl flex items-center gap-4 text-left transition-colors cursor-pointer ${
                      selected ? 'bg-cyan-500/15' : 'hover:bg-[#141E2E]'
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
                      <p className="text-xs text-slate-400 truncate mt-0.5">{t.creator}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Voice Search Overlay */}
      {showVoiceSearch && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Voice Search YouTube"
        >
          <div className="w-full max-w-2xl max-h-[86vh] rounded-t-3xl sm:rounded-3xl bg-[#0E1522] border border-slate-800 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h2 className="text-base font-semibold text-white">Voice Search YouTube</h2>
              <button
                type="button"
                onClick={() => setShowVoiceSearch(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close voice search"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              <YouTubeVoiceSearch
                isOnline={isOnline}
                drivingSize
                onSearchYouTube={onSearchYouTube}
                onSelectResult={(result, autoPlay) => {
                  onSelectYouTubeResult(result, autoPlay);
                  setShowVoiceSearch(false);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
