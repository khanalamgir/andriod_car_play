import React, { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  ArrowLeft,
  ListMusic,
  Mic,
  X,
  Gauge,
  Monitor,
  Music,
} from 'lucide-react';
import type {
  MediaTrack,
  SpotifyPlaylistTrack,
  ThemePreference,
  YouTubeSearchResult,
} from '../types/media';
import { formatDuration, formatSourceLabel } from '../utils/format';
import { CoverArt } from './CoverArt';
import { YouTubeVoiceSearch } from './YouTubeVoiceSearch';
import { SpotifyPanel, type SpotifyAuthState } from './SpotifyPanel';

interface CarModeViewProps {
  activeTrack: MediaTrack | null;
  tracks: MediaTrack[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  isOnline: boolean;
  themePreference: ThemePreference;
  resolvedTheme: 'light' | 'dark' | 'dim';
  onChangeTheme: (theme: ThemePreference) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeekRelative: (deltaSeconds: number) => void;
  onSeekTo: (timeSeconds: number) => void;
  onCycleSpeed: () => void;
  onSelectTrack: (track: MediaTrack) => void;
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectYouTubeResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
  onSpotifyAuthChange: (auth: SpotifyAuthState) => void;
  onAddSpotifyTracks: (
    tracks: SpotifyPlaylistTrack[],
    playlistName: string,
    autoPlayFirst?: boolean
  ) => Promise<void>;
  onOpenAutoView: () => void;
  onExit: () => void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

const THEME_OPTIONS: { id: ThemePreference; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'dim', label: 'Dim' },
];

export const CarModeView: React.FC<CarModeViewProps> = ({
  activeTrack,
  tracks,
  isPlaying,
  currentTime,
  duration,
  playbackRate,
  isOnline,
  themePreference,
  resolvedTheme,
  onChangeTheme,
  onTogglePlay,
  onPrev,
  onNext,
  onSeekRelative,
  onSeekTo,
  onCycleSpeed,
  onSelectTrack,
  onSearchYouTube,
  onSelectYouTubeResult,
  onSpotifyAuthChange,
  onAddSpotifyTracks,
  onOpenAutoView,
  onExit,
}) => {
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [showVoiceSearch, setShowVoiceSearch] = useState(false);
  const [showSpotifyDrawer, setShowSpotifyDrawer] = useState(false);

  // Automatically keep screen awake while actively in Drive Mode
  useEffect(() => {
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };

    if (nav.wakeLock?.request) {
      nav.wakeLock
        .request('screen')
        .then((s) => {
          if (cancelled) void s.release();
          else sentinel = s;
        })
        .catch(() => {
          // Ignore environments that block screen wake lock without gesture
        });
    }

    return () => {
      cancelled = true;
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, []);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const playableTracks = tracks.filter((t) => isOnline || t.hasLocalAudioBlob);
  const trackBg = resolvedTheme === 'light' ? '#CBD5E1' : '#272B33';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#F4F6F9] dark:bg-[#090B0E] text-slate-900 dark:text-white select-none overflow-hidden transition-colors duration-200">
      {/* Minimal Clean Top Bar: Back on left + Unified Auto/Light/Dark/Dim selector on right */}
      <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-8 h-16 border-b border-slate-200 dark:border-white/[0.06]">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[44px] px-4 rounded-full bg-white dark:bg-[#181B20] border border-slate-200 dark:border-transparent flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-[#22262E] cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit</span>
        </button>

        {/* Single Segmented Brightness / Theme Control */}
        <div
          role="group"
          aria-label="Display brightness mode"
          className="flex items-center gap-1 rounded-full bg-slate-200/80 dark:bg-[#181B20] p-1"
        >
          {THEME_OPTIONS.map((opt) => {
            const active = themePreference === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTheme(opt.id)}
                className={`min-h-[36px] px-3 sm:px-3.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-[#1ED760] dark:text-[#090B0E]'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Centered Driving Stage */}
      <div className="flex-1 flex flex-col justify-between max-w-2xl w-full mx-auto px-6 sm:px-10 py-6 sm:py-10 overflow-y-auto">
        {activeTrack ? (
          <>
            <div className="flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left pt-2">
              <CoverArt
                src={activeTrack.artworkUrl}
                alt={activeTrack.title}
                sourceType={activeTrack.sourceType}
                className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl shrink-0 shadow-xl"
              />
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-semibold text-emerald-600 dark:text-[#1ED760]">
                  {formatSourceLabel(activeTrack.sourceType)} ·{' '}
                  {activeTrack.hasLocalAudioBlob ? 'Saved Offline' : 'Streaming'}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight leading-tight line-clamp-2 text-balance">
                  {activeTrack.title}
                </h1>
                <p className="text-base text-slate-600 dark:text-zinc-400 truncate">
                  {activeTrack.creator}
                </p>
              </div>
            </div>

            {/* Scrubber */}
            <div className="space-y-2.5 my-6">
              <input
                type="range"
                min={0}
                max={Math.max(1, duration)}
                value={Math.min(currentTime, Math.max(1, duration))}
                onChange={(e) => onSeekTo(Number(e.target.value))}
                aria-label="Track playback position"
                className="w-full ev-scrubber ev-scrubber-lg"
                style={{
                  background: `linear-gradient(to right, #1ED760 ${progressPct}%, ${trackBg} ${progressPct}%)`,
                  borderRadius: '9999px',
                }}
              />
              <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-zinc-400">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            {/* Single Unified Primary Transport Row */}
            <div className="flex items-center justify-between gap-2 sm:gap-5">
              <button
                type="button"
                onClick={() => onSeekRelative(-15)}
                className="min-h-[56px] min-w-[56px] rounded-full bg-white dark:bg-[#181B20] border border-slate-200 dark:border-transparent flex items-center justify-center gap-1 text-xs font-mono font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#23272F] cursor-pointer"
                aria-label="Rewind 15 seconds"
              >
                <RotateCcw className="w-4 h-4 text-sky-600 dark:text-[#33CCFF]" />
                <span>15</span>
              </button>

              <button
                type="button"
                onClick={onPrev}
                className="min-h-[64px] min-w-[64px] rounded-full bg-white dark:bg-[#181B20] border border-slate-200 dark:border-transparent flex items-center justify-center text-slate-900 dark:text-white active:scale-[0.97] hover:bg-slate-100 dark:hover:bg-[#23272F] transition-all cursor-pointer"
                aria-label="Previous track"
              >
                <SkipBack className="w-7 h-7" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className="min-h-[84px] min-w-[84px] rounded-full bg-[#1ED760] text-[#090B0E] flex items-center justify-center active:scale-[0.97] hover:bg-[#3BE477] transition-all cursor-pointer shadow-xl shrink-0"
                aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
              >
                {isPlaying ? (
                  <Pause className="w-10 h-10 fill-[#090B0E]" />
                ) : (
                  <Play className="w-10 h-10 fill-[#090B0E] ml-1" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                className="min-h-[64px] min-w-[64px] rounded-full bg-white dark:bg-[#181B20] border border-slate-200 dark:border-transparent flex items-center justify-center text-slate-900 dark:text-white active:scale-[0.97] hover:bg-slate-100 dark:hover:bg-[#23272F] transition-all cursor-pointer"
                aria-label="Next track"
              >
                <SkipForward className="w-7 h-7" />
              </button>

              <button
                type="button"
                onClick={() => onSeekRelative(15)}
                className="min-h-[56px] min-w-[56px] rounded-full bg-white dark:bg-[#181B20] border border-slate-200 dark:border-transparent flex items-center justify-center gap-1 text-xs font-mono font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#23272F] cursor-pointer"
                aria-label="Forward 15 seconds"
              >
                <span>15</span>
                <RotateCw className="w-4 h-4 text-sky-600 dark:text-[#33CCFF]" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-4">
            <p className="text-lg font-semibold text-slate-900 dark:text-white">No Track Selected</p>
            <button
              type="button"
              onClick={() => setShowQueueDrawer(true)}
              className="min-h-[52px] px-8 rounded-full bg-[#1ED760] text-[#090B0E] font-bold text-sm cursor-pointer"
            >
              Open Queue
            </button>
          </div>
        )}

        {/* Unified Bottom Dock for Secondary Actions */}
        <div className="pt-6 border-t border-slate-200 dark:border-white/[0.06] flex items-center justify-around gap-1 sm:gap-2">
          <button
            type="button"
            onClick={onCycleSpeed}
            className="min-h-[48px] px-3 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-mono font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#181B20] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Gauge className="w-4 h-4 text-sky-600 dark:text-[#33CCFF]" />
            <span>{playbackRate.toFixed(2).replace(/\.00$/, '.0')}x</span>
          </button>

          <button
            type="button"
            onClick={() => setShowVoiceSearch(true)}
            className="min-h-[48px] px-3 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#181B20] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Mic className="w-4 h-4 text-sky-600 dark:text-[#33CCFF]" />
            <span>Voice</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSpotifyDrawer(true)}
            className="min-h-[48px] px-3 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#181B20] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Music className="w-4 h-4 text-emerald-600 dark:text-[#1ED760]" />
            <span>Spotify</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQueueDrawer(true)}
            className="min-h-[48px] px-3 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#181B20] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ListMusic className="w-4 h-4 text-emerald-600 dark:text-[#1ED760]" />
            <span>Queue</span>
          </button>

          <button
            type="button"
            onClick={onOpenAutoView}
            className="hidden sm:flex min-h-[48px] px-4 rounded-full items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#181B20] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Monitor className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
            <span>Head Unit</span>
          </button>
        </div>
      </div>

      {/* Queue Bottom Sheet */}
      {showQueueDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Driving Queue"
        >
          <div className="w-full max-w-2xl max-h-[82vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#14171B] border border-slate-200 dark:border-white/10 flex flex-col overflow-hidden">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden" />
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/[0.06]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Queue</h2>
              <button
                type="button"
                onClick={() => setShowQueueDrawer(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-500 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close queue"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-white/[0.06] p-3">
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
                      selected
                        ? 'bg-emerald-50 dark:bg-[#1C2026]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#181B20]'
                    }`}
                  >
                    <CoverArt
                      src={t.artworkUrl}
                      alt={t.title}
                      sourceType={t.sourceType}
                      className="w-12 h-12 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-semibold truncate ${
                          selected
                            ? 'text-emerald-600 dark:text-[#1ED760]'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {t.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                        {t.creator}
                      </p>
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
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Voice Search YouTube"
        >
          <div className="w-full max-w-2xl max-h-[86vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#14171B] border border-slate-200 dark:border-white/10 flex flex-col overflow-hidden">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden" />
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/[0.06]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Voice Search YouTube
              </h2>
              <button
                type="button"
                onClick={() => setShowVoiceSearch(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-500 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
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

      {/* Spotify Playlists Bottom Sheet */}
      {showSpotifyDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Spotify Playlists"
        >
          <div className="w-full max-w-2xl max-h-[86vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#14171B] border border-slate-200 dark:border-white/10 flex flex-col overflow-hidden">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden" />
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/[0.06]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Spotify Playlists
              </h2>
              <button
                type="button"
                onClick={() => setShowSpotifyDrawer(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-500 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close Spotify playlists"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              <SpotifyPanel
                isOnline={isOnline}
                drivingMode
                onAuthChange={onSpotifyAuthChange}
                onAddSpotifyTracks={onAddSpotifyTracks}
                onPlaybackStarted={() => setShowSpotifyDrawer(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
