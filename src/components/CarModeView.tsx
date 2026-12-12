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
import type { MediaTrack, SpotifyPlaylistTrack, YouTubeSearchResult } from '../types/media';
import { formatDuration, formatSourceLabel } from '../utils/format';
import { CoverArt } from './CoverArt';
import { DRIVE_SOURCES, DriveSourceSheet, type DriveSource } from './DriveSourceSheet';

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
  onPlaySpotifyPlaylist: (tracks: SpotifyPlaylistTrack[], playlistName: string) => Promise<void>;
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
  onPlaySpotifyPlaylist,
  onExit,
}) => {
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [openSource, setOpenSource] = useState<DriveSource | null>(null);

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
    <div className="fixed inset-0 z-40 flex flex-col inset-safe bg-[#070911] text-white select-none overflow-hidden isolate">
      {/* Ambient backdrop: the playing artwork, blurred, washed with the live accent. */}
      {activeTrack?.artworkUrl && (
        <img
          src={activeTrack.artworkUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 -z-10 h-full w-full object-cover scale-125 blur-3xl opacity-30 pointer-events-none"
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'radial-gradient(90% 60% at 50% 0%, color-mix(in oklab, var(--dyn-accent) 38%, transparent), transparent 65%), linear-gradient(to bottom, transparent 40%, #070911 92%)',
        }}
      />
      {/* Waze-Inspired Floating Top Driving Bar */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-8 py-4">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[48px] px-5 rounded-full bg-white/10 backdrop-blur-md flex items-center gap-2 text-sm font-semibold text-zinc-100 hover:bg-white/15 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5 text-white" />
          <span>Exit</span>
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setOpenSource('youtube')}
            className="min-h-[48px] px-5 rounded-full bg-accent-2 text-[#070911] flex items-center gap-2 text-sm font-bold hover:bg-accent-2-hi transition-colors cursor-pointer"
          >
            <Mic className="w-5 h-5" />
            <span>Voice</span>
          </button>

          <button
            type="button"
            onClick={() => setWakeLockActive((v) => !v)}
            className={`min-h-[48px] min-w-[48px] px-4 rounded-full flex items-center justify-center gap-1.5 text-xs font-mono transition-colors cursor-pointer ${
              wakeLockActive
                ? 'bg-accent/20 text-accent border border-accent/40'
                : 'bg-[#121628] text-zinc-400 hover:text-white'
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
            className="min-h-[48px] px-5 rounded-full bg-white/10 backdrop-blur-md flex items-center gap-2 text-sm font-semibold text-zinc-100 hover:bg-white/15 cursor-pointer"
          >
            <ListMusic className="w-5 h-5 text-accent" />
            <span>Queue</span>
          </button>
        </div>
      </div>

      {/* Source switcher: one tap to YouTube, Spotify, podcasts or files. */}
      <div className="shrink-0 px-4 sm:px-8">
        <div className="max-w-3xl mx-auto grid grid-cols-4 gap-2" aria-label="Switch source">
          {DRIVE_SOURCES.map((s) => {
            const playingFrom = activeTrack?.sourceType === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setOpenSource(s.id)}
                className="min-h-[56px] rounded-2xl bg-white/[0.06] backdrop-blur-md flex items-center justify-center gap-2 text-sm font-semibold text-white hover:bg-white/[0.1] active:scale-[0.98] transition-all cursor-pointer"
                style={playingFrom ? { boxShadow: `inset 0 0 0 2px ${s.color}` } : undefined}
                aria-label={`Open ${s.label}`}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Spotify + Waze Center Stage */}
      <div className="flex-1 flex flex-col justify-between max-w-3xl w-full mx-auto px-6 sm:px-10 py-8 overflow-y-auto">
        {activeTrack ? (
          <>
            <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8 text-center sm:text-left">
              <CoverArt
                src={activeTrack.artworkUrl}
                alt={activeTrack.title}
                sourceType={activeTrack.sourceType}
                className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl shrink-0 shadow-[0_24px_60px_-12px_color-mix(in_oklab,var(--dyn-accent)_55%,transparent)]"
              />
              <div className="min-w-0 space-y-2">
                <p className="text-xs font-semibold text-accent">
                  {formatSourceLabel(activeTrack.sourceType)} ·{' '}
                  {activeTrack.hasLocalAudioBlob ? 'Offline Vault' : 'Streaming'}
                </p>
                <h1 className="text-2xl sm:text-4xl font-bold text-white tracking-tight leading-tight line-clamp-2 text-balance">
                  {activeTrack.title}
                </h1>
                <p className="text-base sm:text-lg text-zinc-400 truncate">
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
                  background: `linear-gradient(to right, var(--dyn-accent) ${progressPct}%, #1D2441 ${progressPct}%)`,
                  borderRadius: '9999px',
                }}
              />
              <div className="flex items-center justify-between text-sm font-mono text-zinc-400">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            {/* Waze Oversized Road-Safe Controls */}
            <div className="space-y-3.5">
              <div className="grid grid-cols-3 gap-4 items-center">
                <button
                  type="button"
                  onClick={onPrev}
                  className="min-h-[76px] rounded-3xl bg-[#121628] flex items-center justify-center text-white active:scale-[0.98] hover:bg-[#1A213B] transition-all cursor-pointer"
                  aria-label="Previous track"
                >
                  <SkipBack className="w-8 h-8" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="min-h-[88px] rounded-full bg-accent text-[#070911] flex items-center justify-center active:scale-[0.98] hover:bg-accent-hi transition-all cursor-pointer shadow-xl"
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
                  className="min-h-[76px] rounded-3xl bg-[#121628] flex items-center justify-center text-white active:scale-[0.98] hover:bg-[#1A213B] transition-all cursor-pointer"
                  aria-label="Next track"
                >
                  <SkipForward className="w-8 h-8" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => onSeekRelative(-15)}
                  className="min-h-[58px] rounded-2xl bg-[#0F1322] flex items-center justify-center gap-2 text-sm font-mono text-zinc-200 hover:bg-[#151A2F] cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-accent-2" />
                  <span>-15s</span>
                </button>

                <button
                  type="button"
                  onClick={onCycleSpeed}
                  className="min-h-[58px] rounded-2xl bg-[#0F1322] flex items-center justify-center text-sm font-mono font-semibold text-accent-2 hover:bg-[#151A2F] cursor-pointer"
                >
                  {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
                </button>

                <button
                  type="button"
                  onClick={() => onSeekRelative(15)}
                  className="min-h-[58px] rounded-2xl bg-[#0F1322] flex items-center justify-center gap-2 text-sm font-mono text-zinc-200 hover:bg-[#151A2F] cursor-pointer"
                >
                  <span>+15s</span>
                  <RotateCw className="w-4 h-4 text-accent-2" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-4">
            <p className="text-lg font-semibold text-white">No Track Selected</p>
            <button
              type="button"
              onClick={() => setShowQueueDrawer(true)}
              className="min-h-[56px] px-8 rounded-full bg-accent text-[#070911] font-bold text-base cursor-pointer"
            >
              Open Queue
            </button>
          </div>
        )}
      </div>

      {/* Queue Bottom Sheet */}
      {showQueueDrawer && (
        <div
          className="fixed inset-0 z-50 inset-safe bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Driving Queue"
        >
          <div className="w-full max-w-2xl max-h-[82vh] rounded-t-3xl sm:rounded-3xl bg-[#0F1322] border border-white/10 flex flex-col overflow-hidden">
            <div className="w-10 h-1.5 bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden" />
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
              <h2 className="text-base font-semibold text-white">Queue</h2>
              <button
                type="button"
                onClick={() => setShowQueueDrawer(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close queue"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] p-3">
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
                      selected ? 'bg-[#151A2F]' : 'hover:bg-[#121628]'
                    }`}
                  >
                    <CoverArt
                      src={t.artworkUrl}
                      alt={t.title}
                      sourceType={t.sourceType}
                      className="w-12 h-12 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold truncate ${selected ? 'text-accent' : 'text-white'}`}>
                        {t.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">{t.creator}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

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
          onPlaySpotifyPlaylist={onPlaySpotifyPlaylist}
        />
      )}
    </div>
  );
};
