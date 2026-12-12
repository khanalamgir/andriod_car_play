import React, { useMemo } from 'react';
import {
  Music,
  Headphones,
  Radio,
  Upload,
  Play,
  Pause,
  ChevronRight,
  Sun,
  Moon,
} from 'lucide-react';
import type { MediaTrack, SourceTab } from '../types/media';
import { formatDuration, formatSourceLabel } from '../utils/format';
import { CoverArt } from './CoverArt';

interface HomeViewProps {
  tracks: MediaTrack[];
  activeTrackId: string | null;
  isPlaying: boolean;
  offlineOnlyMode: boolean;
  isOnline: boolean;
  resolvedTheme: 'light' | 'dark' | 'dim';
  onToggleTheme: () => void;
  onSelectTrack: (track: MediaTrack) => void;
  onOpenSource: (tab: SourceTab) => void;
  onOpenQueue: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  tracks,
  activeTrackId,
  isPlaying,
  offlineOnlyMode,
  isOnline,
  resolvedTheme,
  onToggleTheme,
  onSelectTrack,
  onOpenSource,
  onOpenQueue,
}) => {
  const visibleTracks = useMemo(() => {
    const eligible = tracks.filter((t) => {
      if (offlineOnlyMode && !t.hasLocalAudioBlob) return false;
      return isOnline || t.hasLocalAudioBlob;
    });
    return eligible.slice(0, 8);
  }, [tracks, offlineOnlyMode, isOnline]);

  const sourceCards: {
    tab: SourceTab;
    title: string;
    subtitle: string;
    Icon: React.ComponentType<{ className?: string }>;
    gradientBg: string;
  }[] = [
    {
      tab: 'spotify',
      title: 'Spotify',
      subtitle: 'Open your playlists',
      Icon: Music,
      gradientBg: 'bg-gradient-to-br from-src-spotify to-[#0c9e47]',
    },
    {
      tab: 'youtube',
      title: 'YouTube',
      subtitle: 'Voice search & links',
      Icon: Headphones,
      gradientBg: 'bg-gradient-to-br from-src-youtube to-[#b91c1c]',
    },
    {
      tab: 'podcasts',
      title: 'Podcasts',
      subtitle: 'Top shows & RSS',
      Icon: Radio,
      gradientBg: 'bg-gradient-to-br from-src-podcast to-[#7328cc]',
    },
    {
      tab: 'files',
      title: 'Local Files',
      subtitle: 'Save audio to device',
      Icon: Upload,
      gradientBg: 'bg-gradient-to-br from-src-upload to-[#d97706]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Compact Sources Header + Theme Toggle */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Sources
        </h1>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={resolvedTheme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          title={resolvedTheme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="min-h-[40px] px-3.5 rounded-full border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121628] flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#191F37] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {resolvedTheme === 'light' ? (
            <Moon className="w-4 h-4 text-slate-700" />
          ) : (
            <Sun className="w-4 h-4 text-amber-400" />
          )}
          <span>{resolvedTheme === 'light' ? 'Dark' : 'Light'}</span>
        </button>
      </div>

      {/* Main 4 Source Launchers (optimized gradient source blocks + dark navy tiles paired with light mode) */}
      <section aria-label="Open audio source" className="grid grid-cols-2 gap-3">
        {sourceCards.map(({ tab, title, subtitle, Icon, gradientBg }) => (
          <button
            key={tab}
            type="button"
            onClick={() => onOpenSource(tab)}
            className="group flex items-center gap-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0F1322] p-3.5 sm:p-4 text-left hover:border-slate-300 dark:hover:border-white/20 dark:hover:bg-[#151A2F] transition-colors cursor-pointer min-h-[76px]"
          >
            <div className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center shadow-md ${gradientBg}`}>
              <Icon className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {title}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                {subtitle}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-500 group-hover:text-slate-700 dark:group-hover:text-white shrink-0" />
          </button>
        ))}
      </section>

      {/* Up Next & Suggested Tracks */}
      <section aria-label="Queue and suggested tracks" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Up Next &amp; Suggested
          </h2>
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={onOpenQueue}
              className="text-xs font-semibold text-slate-900 dark:text-accent hover:underline whitespace-nowrap cursor-pointer"
            >
              Open Queue ({tracks.length})
            </button>
          )}
        </div>

        {visibleTracks.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0F1322] p-8 text-center">
            <p className="text-sm text-slate-600 dark:text-zinc-300">
              No playable tracks ready right now. Choose a source above to add audio.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0F1322] p-2">
            {visibleTracks.map((track) => {
              const isActive = track.id === activeTrackId;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  className={`group w-full flex items-center gap-3.5 py-2.5 px-3 text-left rounded-xl transition-colors cursor-pointer ${
                    isActive
                      ? 'accent-wash ring-1 ring-accent/35'
                      : 'hover:bg-slate-50 dark:hover:bg-[#151A2F]/80'
                  }`}
                >
                  <CoverArt
                    src={track.artworkUrl}
                    alt={track.title}
                    sourceType={track.sourceType}
                    className="w-12 h-12 rounded-lg shrink-0"
                  />

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-semibold truncate ${
                        isActive
                          ? 'text-slate-900 dark:text-accent'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400 truncate">
                      {track.creator} · {formatSourceLabel(track.sourceType)}
                      {track.durationSeconds > 0 && ` · ${formatDuration(track.durationSeconds)}`}
                      {' · '}
                      <span
                        className={
                          track.hasLocalAudioBlob
                            ? 'text-emerald-600 dark:text-accent font-medium'
                            : 'text-slate-500 dark:text-zinc-400'
                        }
                      >
                        {track.hasLocalAudioBlob ? 'Saved' : 'Stream'}
                      </span>
                    </p>
                  </div>

                  {isActive && isPlaying ? (
                    <span
                      className="w-10 h-10 rounded-full bg-accent text-[#070911] flex items-center justify-center gap-[2.5px] shrink-0 shadow-md"
                      aria-label="Playing"
                    >
                      <span className="w-[2.5px] h-3.5 bg-[#070911] rounded-full eq-bar" />
                      <span
                        className="w-[2.5px] h-4 bg-[#070911] rounded-full eq-bar"
                        style={{ animationDelay: '180ms' }}
                      />
                      <span
                        className="w-[2.5px] h-3 bg-[#070911] rounded-full eq-bar"
                        style={{ animationDelay: '360ms' }}
                      />
                    </span>
                  ) : (
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isActive
                          ? 'bg-accent text-[#070911]'
                          : 'bg-slate-100 dark:bg-[#151A2F] text-slate-700 dark:text-zinc-200 group-hover:bg-accent group-hover:text-[#070911]'
                      }`}
                    >
                      {isActive && isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
