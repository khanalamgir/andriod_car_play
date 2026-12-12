import React, { useMemo, useState } from 'react';
import {
  Play,
  Pause,
  Download,
  Check,
  Pin,
  Trash2,
  Search,
  Paperclip,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import type { MediaTrack, SourceType } from '../types/media';
import { formatBytes, formatDuration, formatSourceLabel } from '../utils/format';
import { CoverArt } from './CoverArt';

type FilterTab = 'all' | 'offline' | SourceType;

function isSafeSpotifyExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'open.spotify.com';
  } catch {
    return false;
  }
}

interface LibraryViewProps {
  tracks: MediaTrack[];
  activeTrackId: string | null;
  isPlaying: boolean;
  offlineOnlyMode: boolean;
  isOnline: boolean;
  onSelectTrack: (track: MediaTrack) => void;
  onDownloadTrack: (track: MediaTrack) => void;
  onTogglePin: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onAttachAudioToYouTube: (trackId: string, file: File) => void;
  onOpenSources: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  tracks,
  activeTrackId,
  isPlaying,
  offlineOnlyMode,
  isOnline,
  onSelectTrack,
  onDownloadTrack,
  onTogglePin,
  onDeleteTrack,
  onAttachAudioToYouTube,
  onOpenSources,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks.filter((t) => {
      if (offlineOnlyMode && !t.hasLocalAudioBlob) return false;
      if (filter === 'offline' && !t.hasLocalAudioBlob) return false;
      if (filter !== 'all' && filter !== 'offline' && t.sourceType !== filter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.creator.toLowerCase().includes(q) ||
        t.collection.toLowerCase().includes(q)
      );
    });
  }, [tracks, filter, query, offlineOnlyMode]);

  const offlineCount = useMemo(
    () => tracks.filter((t) => t.hasLocalAudioBlob).length,
    [tracks]
  );

  const filterButtons: { id: FilterTab; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'offline', label: `Saved (${offlineCount})` },
    { id: 'spotify', label: 'Spotify' },
    { id: 'podcast', label: 'Podcasts' },
    { id: 'youtube', label: 'YouTube' },
    { id: 'upload', label: 'Files' },
  ];

  return (
    <div className="space-y-6">
      {/* Queue Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight text-balance">
            Queue
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {tracks.length} tracks in queue · {offlineCount} saved offline
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSources}
          className="min-h-[40px] px-4 rounded-full border border-slate-300 dark:border-white/15 bg-white dark:bg-[#121628] text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-slate-400 dark:hover:border-white/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          Add from Library
        </button>
      </div>

      {/* Filter Tabs + Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {filterButtons.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] px-4 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-[#070911]'
                  : 'bg-white dark:bg-[#121628] border border-slate-200 dark:border-transparent text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#1A213B] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter queue..."
            aria-label="Filter queue"
            className="w-full min-h-[40px] rounded-full border border-slate-300 dark:border-white/[0.08] bg-white dark:bg-[#121628] pl-10 pr-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-white/30"
          />
        </div>
      </div>

      {/* Queue Rows */}
      {filteredTracks.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#0F1322] border border-slate-200 dark:border-white/[0.06] p-10 text-center space-y-4">
          <p className="text-sm font-medium text-slate-700 dark:text-zinc-200">
            {offlineOnlyMode
              ? 'No cached offline tracks match this filter.'
              : 'Your queue is empty.'}
          </p>
          <button
            type="button"
            onClick={onOpenSources}
            className="inline-flex min-h-[44px] items-center rounded-full bg-accent px-6 text-xs font-semibold text-[#070911] hover:bg-accent-hi transition-colors cursor-pointer"
          >
            Open Library
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0F1322] p-2">
          {filteredTracks.map((track, index) => {
            const isActive = track.id === activeTrackId;
            const unavailableOffline = !isOnline && !track.hasLocalAudioBlob;

            return (
              <div
                key={track.id}
                className={`group flex items-center gap-3.5 py-2.5 px-3 rounded-xl transition-colors ${
                  isActive
                    ? 'accent-wash ring-1 ring-accent/35'
                    : 'hover:bg-slate-50 dark:hover:bg-[#151A2F]/80'
                }`}
              >
                {isActive && isPlaying ? (
                  <span
                    className="hidden sm:flex w-5 h-4 items-end justify-center gap-[2px] shrink-0"
                    aria-hidden="true"
                  >
                    <span className="w-[2.5px] h-full bg-slate-900 dark:bg-accent rounded-full eq-bar" />
                    <span
                      className="w-[2.5px] h-full bg-slate-900 dark:bg-accent rounded-full eq-bar"
                      style={{ animationDelay: '220ms' }}
                    />
                    <span
                      className="w-[2.5px] h-full bg-slate-900 dark:bg-accent rounded-full eq-bar"
                      style={{ animationDelay: '440ms' }}
                    />
                  </span>
                ) : (
                  <span
                    className={`hidden sm:inline-block w-5 text-center text-xs font-mono shrink-0 ${
                      isActive
                        ? 'text-slate-900 dark:text-accent font-semibold'
                        : 'text-slate-400 dark:text-zinc-500'
                    }`}
                  >
                    {index + 1}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  disabled={unavailableOffline}
                  className="relative shrink-0 min-h-[48px] min-w-[48px] rounded-lg overflow-hidden cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  aria-label={`${isActive && isPlaying ? 'Pause' : 'Play'} ${track.title}`}
                >
                  <CoverArt
                    src={track.artworkUrl}
                    alt={track.title}
                    sourceType={track.sourceType}
                    className="w-12 h-12 rounded-lg"
                  />
                  <div
                    className={`absolute inset-0 flex items-center justify-center bg-black/55 transition-opacity ${
                      isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isActive && isPlaying ? (
                      <Pause className="w-4 h-4 text-accent fill-accent" />
                    ) : (
                      <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  disabled={unavailableOffline}
                  className="flex-1 min-w-0 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <p
                    className={`text-sm font-medium truncate ${
                      isActive
                        ? 'text-slate-900 dark:text-accent font-semibold'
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
                      {track.hasLocalAudioBlob ? `Offline (${formatBytes(track.byteSize)})` : 'Online'}
                    </span>
                  </p>
                </button>

                {/* Row Actions */}
                <div className="flex items-center gap-0.5 shrink-0">
                  {track.sourceType === 'podcast' && !track.hasLocalAudioBlob && track.remoteAudioUrl && (
                    <button
                      type="button"
                      onClick={() => onDownloadTrack(track)}
                      disabled={track.offlineStatus === 'downloading' || !isOnline}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-700 dark:text-accent hover:bg-slate-200 dark:hover:bg-white/10 transition-colors disabled:opacity-40 cursor-pointer"
                      title="Download offline"
                      aria-label={`Download ${track.title} offline`}
                    >
                      {track.offlineStatus === 'downloading' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                    </button>
                  )}

                  {(track.sourceType === 'youtube' || track.sourceType === 'spotify') && !track.hasLocalAudioBlob && (
                    <label
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                      title="Attach local audio file for offline playback"
                    >
                      <Paperclip className="w-4 h-4" />
                      <input
                        type="file"
                        accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) onAttachAudioToYouTube(track.id, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}

                  {track.sourceType === 'spotify' && track.spotifyUrl && isSafeSpotifyExternalUrl(track.spotifyUrl) && (
                    <a
                      href={track.spotifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-500 dark:text-zinc-400 hover:text-emerald-600 dark:hover:text-src-spotify hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                      title="Open in Spotify"
                      aria-label={`Open ${track.title} in Spotify`}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}

                  {track.hasLocalAudioBlob && (
                    <>
                      <span
                        className="hidden sm:flex min-h-[44px] min-w-[32px] items-center justify-center text-emerald-600 dark:text-accent"
                        title="Cached offline"
                      >
                        <Check className="w-4 h-4" />
                      </span>
                      <button
                        type="button"
                        onClick={() => onTogglePin(track.id)}
                        className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                          track.pinned
                            ? 'text-emerald-600 dark:text-accent'
                            : 'text-slate-400 dark:text-zinc-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                        title={track.pinned ? 'Pinned' : 'Pin offline track'}
                        aria-label={track.pinned ? `Unpin ${track.title}` : `Pin ${track.title}`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteTrack(track.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-400 dark:text-zinc-500 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    title="Remove"
                    aria-label={`Remove ${track.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
