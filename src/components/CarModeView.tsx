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
import { DriveSourceSheet, type DriveSource } from './DriveSourceSheet';
import type { SpotifyAuthState } from './SpotifyPanel';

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
  const [openSource, setOpenSource] = useState<DriveSource | null>(null);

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
  const trackBg = resolvedTheme === 'light' ? '#CBD5E1' : '#1D2441';

  return (
    <div className="fixed inset-0 z-40 flex flex-col inset-safe bg-[#F4F6F9] dark:bg-[#070911] text-slate-900 dark:text-white select-none overflow-hidden isolate transition-colors duration-200">
      {/* Ambient backdrop from optimized branch: blurred artwork washed with --dyn-accent */}
      {activeTrack?.artworkUrl && (
        <img
          src={activeTrack.artworkUrl}
          alt=""
          aria-hidden="true"
          className={`absolute inset-0 -z-10 h-full w-full object-cover scale-125 blur-3xl pointer-events-none ${
            resolvedTheme === 'light' ? 'opacity-15' : 'opacity-30'
          }`}
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 pointer-events-none"
        style={{
          background:
            resolvedTheme === 'light'
              ? 'radial-gradient(90% 60% at 50% 0%, color-mix(in oklab, var(--dyn-accent) 18%, transparent), transparent 65%), linear-gradient(to bottom, transparent 40%, #F4F6F9 92%)'
              : 'radial-gradient(90% 60% at 50% 0%, color-mix(in oklab, var(--dyn-accent) 38%, transparent), transparent 65%), linear-gradient(to bottom, transparent 40%, #070911 92%)',
        }}
      />

      {/* Minimal Top Bar: Exit + Working Auto/Light/Dark/Dim Switcher */}
      <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-8 h-16 border-b border-slate-200/80 dark:border-white/[0.06]">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[44px] px-4 rounded-full bg-white/85 dark:bg-white/10 backdrop-blur-md border border-slate-200 dark:border-transparent flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/15 cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit</span>
        </button>

        {/* Segmented Display Brightness Control */}
        <div
          role="group"
          aria-label="Display brightness mode"
          className="flex items-center gap-1 rounded-full bg-slate-200/85 dark:bg-[#121628]/90 backdrop-blur-md p-1"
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
                    ? 'bg-slate-900 text-white dark:bg-accent dark:text-[#070911]'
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
      <div className="flex-1 flex flex-col justify-between max-w-2xl w-full mx-auto px-6 sm:px-10 py-6 sm:py-8 overflow-y-auto">
        {activeTrack ? (
          <>
            <div className="flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left pt-2">
              <CoverArt
                src={activeTrack.artworkUrl}
                alt={activeTrack.title}
                sourceType={activeTrack.sourceType}
                className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl shrink-0 shadow-[0_24px_60px_-12px_color-mix(in_oklab,var(--dyn-accent)_55%,transparent)]"
              />
              <div className="min-w-0 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-accent">
                  {formatSourceLabel(activeTrack.sourceType)} ·{' '}
                  {activeTrack.hasLocalAudioBlob ? 'Saved Offline' : 'Streaming'}
                </p>
                <h1 className="text-2xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight leading-tight line-clamp-2 text-balance">
                  {activeTrack.title}
                </h1>
                <p className="text-base sm:text-lg text-slate-600 dark:text-zinc-400 truncate">
                  {activeTrack.creator}
                </p>
              </div>
            </div>

            {/* Scrubber */}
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
                  background: `linear-gradient(to right, var(--dyn-accent) ${progressPct}%, ${trackBg} ${progressPct}%)`,
                  borderRadius: '9999px',
                }}
              />
              <div className="flex items-center justify-between text-sm font-mono text-slate-500 dark:text-zinc-400">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            {/* Unified Primary Transport Row (optimized #121628 tiles + bg-accent center play) */}
            <div className="flex items-center justify-between gap-2 sm:gap-5">
              <button
                type="button"
                onClick={() => onSeekRelative(-15)}
                className="min-h-[58px] min-w-[58px] rounded-2xl bg-white dark:bg-[#0F1322] border border-slate-200 dark:border-transparent flex items-center justify-center gap-1 text-xs font-mono font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#151A2F] cursor-pointer"
                aria-label="Rewind 15 seconds"
              >
                <RotateCcw className="w-4 h-4 text-accent-2" />
                <span>15</span>
              </button>

              <button
                type="button"
                onClick={onPrev}
                className="min-h-[72px] min-w-[72px] rounded-3xl bg-white dark:bg-[#121628] border border-slate-200 dark:border-transparent flex items-center justify-center text-slate-900 dark:text-white active:scale-[0.98] hover:bg-slate-100 dark:hover:bg-[#1A213B] transition-all cursor-pointer"
                aria-label="Previous track"
              >
                <SkipBack className="w-7 h-7" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className="min-h-[88px] min-w-[88px] rounded-full bg-accent text-[#070911] flex items-center justify-center active:scale-[0.98] hover:bg-accent-hi transition-all cursor-pointer shadow-xl shrink-0"
                aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
              >
                {isPlaying ? (
                  <Pause className="w-11 h-11 fill-[#070911]" />
                ) : (
                  <Play className="w-11 h-11 fill-[#070911] ml-1" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                className="min-h-[72px] min-w-[72px] rounded-3xl bg-white dark:bg-[#121628] border border-slate-200 dark:border-transparent flex items-center justify-center text-slate-900 dark:text-white active:scale-[0.98] hover:bg-slate-100 dark:hover:bg-[#1A213B] transition-all cursor-pointer"
                aria-label="Next track"
              >
                <SkipForward className="w-7 h-7" />
              </button>

              <button
                type="button"
                onClick={() => onSeekRelative(15)}
                className="min-h-[58px] min-w-[58px] rounded-2xl bg-white dark:bg-[#0F1322] border border-slate-200 dark:border-transparent flex items-center justify-center gap-1 text-xs font-mono font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#151A2F] cursor-pointer"
                aria-label="Forward 15 seconds"
              >
                <span>15</span>
                <RotateCw className="w-4 h-4 text-accent-2" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-4">
            <p className="text-lg font-semibold text-slate-900 dark:text-white">No Track Selected</p>
            <button
              type="button"
              onClick={() => setShowQueueDrawer(true)}
              className="min-h-[56px] px-8 rounded-full bg-accent text-[#070911] font-bold text-base cursor-pointer"
            >
              Open Queue
            </button>
          </div>
        )}

        {/* Unified Bottom Dock for Secondary Actions + Source Switcher (Spotify / Voice / Queue / Head Unit) */}
        <div className="pt-6 border-t border-slate-200 dark:border-white/[0.06] flex items-center justify-around gap-1 sm:gap-2">
          <button
            type="button"
            onClick={onCycleSpeed}
            className="min-h-[48px] px-3 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-mono font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#151A2F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Gauge className="w-4 h-4 text-accent-2" />
            <span>{playbackRate.toFixed(2).replace(/\.00$/, '.0')}x</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenSource('youtube')}
            className="min-h-[48px] px-3 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#151A2F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Mic className="w-4 h-4 text-accent-2" />
            <span>Voice</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenSource('spotify')}
            className="min-h-[48px] px-3 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#151A2F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Music className="w-4 h-4 text-src-spotify" />
            <span>Spotify</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQueueDrawer(true)}
            className="min-h-[48px] px-3 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#151A2F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ListMusic className="w-4 h-4 text-accent" />
            <span>Queue</span>
          </button>

          <button
            type="button"
            onClick={onOpenAutoView}
            className="hidden sm:flex min-h-[48px] px-4 rounded-full items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-[#151A2F] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Monitor className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
            <span>Head Unit</span>
          </button>
        </div>
      </div>

      {/* Queue Bottom Sheet */}
      {showQueueDrawer && (
        <div
          className="fixed inset-0 z-50 inset-safe bg-black/75 dark:bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Driving Queue"
        >
          <div className="w-full max-w-2xl max-h-[82vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0F1322] border border-slate-200 dark:border-white/10 flex flex-col overflow-hidden">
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
                        ? 'bg-slate-100 dark:bg-[#151A2F]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#121628]'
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
                          selected ? 'text-slate-900 dark:text-accent' : 'text-slate-900 dark:text-white'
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

      {/* Unified Multi-Source Switcher Sheet (YouTube / Spotify / Podcasts / Files) */}
      {openSource && (
        <DriveSourceSheet
          source={openSource}
          tracks={tracks}
          activeTrackId={activeTrack?.id ?? null}
          isOnline={isOnline}
          onClose={() => setOpenSource(null)}
          onSwitchSource={setOpenSource}
          onSelectTrack={onSelectTrack}
          onSearchYouTube={onSearchYouTube}
          onSelectYouTubeResult={onSelectYouTubeResult}
          onSpotifyAuthChange={onSpotifyAuthChange}
          onPlaySpotifyPlaylist={onAddSpotifyTracks}
        />
      )}
    </div>
  );
};
