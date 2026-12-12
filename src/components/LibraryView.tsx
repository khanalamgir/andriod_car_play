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
  Mic,
  X,
  ExternalLink,
} from 'lucide-react';
import type { MediaTrack, SourceType, YouTubeSearchResult } from '../types/media';
import { formatBytes, formatDuration, formatSourceLabel } from '../utils/format';
import { CoverArt } from './CoverArt';
import { YouTubeVoiceSearch } from './YouTubeVoiceSearch';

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
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectYouTubeResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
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
  onSearchYouTube,
  onSelectYouTubeResult,
  onOpenSources,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [showYtSearch, setShowYtSearch] = useState(false);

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

  const quickPickTracks = useMemo(() => {
    const eligible = tracks.filter((t) => isOnline || t.hasLocalAudioBlob);
    return eligible.slice(0, 4);
  }, [tracks, isOnline]);

  const offlineCount = useMemo(
    () => tracks.filter((t) => t.hasLocalAudioBlob).length,
    [tracks]
  );

  const filterButtons: { id: FilterTab; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'offline', label: `Offline (${offlineCount})` },
    { id: 'spotify', label: 'Spotify' },
    { id: 'podcast', label: 'Podcasts' },
    { id: 'youtube', label: 'YouTube' },
    { id: 'upload', label: 'Uploads' },
  ];

  return (
    <div className="space-y-6">
      {/* Spotify + Waze Top Hero Strip */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
            Ready to drive
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            {tracks.length} tracks in queue · {offlineCount} cached offline
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowYtSearch((v) => !v)}
          className={`min-h-[44px] flex items-center justify-center gap-2 rounded-full px-5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto ${
            showYtSearch
              ? 'bg-[#181E36] text-accent-2 border border-accent-2/40'
              : 'bg-accent-2 text-[#070911] hover:bg-accent-2-hi'
          }`}
        >
          <Mic className="w-4 h-4" />
          <span>{showYtSearch ? 'Close Voice Search' : 'Voice Search'}</span>
        </button>
      </div>

      {/* Expandable Waze-Inspired Voice Search Panel */}
      {showYtSearch && (
        <section className="rounded-2xl bg-[#0F1322] border border-white/[0.08] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Voice Search YouTube Audio</h2>
            <button
              type="button"
              onClick={() => setShowYtSearch(false)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close YouTube search"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <YouTubeVoiceSearch
            isOnline={isOnline}
            onSearchYouTube={onSearchYouTube}
            onSelectResult={(res, autoPlay) => {
              onSelectYouTubeResult(res, autoPlay);
              if (autoPlay) setShowYtSearch(false);
            }}
          />
        </section>
      )}

      {/* Spotify-Inspired "Jump Back In" 2x2 Quick-Play Grid */}
      {quickPickTracks.length > 0 && !query.trim() && filter === 'all' && (
        <section aria-label="Quick Play" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {quickPickTracks.map((track) => {
            const isActive = track.id === activeTrackId;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onSelectTrack(track)}
                className={`group flex items-center gap-3 rounded-xl overflow-hidden pr-3 text-left transition-colors cursor-pointer min-h-[60px] ${
                  isActive
                    ? 'accent-wash ring-1 ring-accent/40'
                    : 'bg-[#121628] hover:bg-[#191F37]'
                }`}
              >
                <CoverArt
                  src={track.artworkUrl}
                  alt={track.title}
                  sourceType={track.sourceType}
                  className="w-[60px] h-[60px] shrink-0"
                />
                <div className="min-w-0 flex-1 py-1">
                  <p
                    className={`text-sm font-semibold truncate ${
                      isActive ? 'text-accent' : 'text-white'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">{track.creator}</p>
                </div>
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-md transition-all ${
                    isActive
                      ? 'bg-accent text-[#070911] opacity-100'
                      : 'bg-accent text-[#070911] opacity-0 group-hover:opacity-100 translate-y-0.5 group-hover:translate-y-0'
                  }`}
                >
                  {isActive && isPlaying ? (
                    <Pause className="w-4 h-4 fill-[#070911]" />
                  ) : (
                    <Play className="w-4 h-4 fill-[#070911] ml-0.5" />
                  )}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* Spotify Pill Filter Chips + Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          {filterButtons.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] px-4 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-[#070911]'
                  : 'bg-[#121628] text-zinc-300 hover:bg-[#1A213B] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter queue..."
            aria-label="Filter queue"
            className="w-full min-h-[40px] rounded-full border border-white/[0.08] bg-[#121628] pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
          />
        </div>
      </div>

      {/* Spotify-Inspired Clean Queue Rows */}
      {filteredTracks.length === 0 ? (
        <div className="rounded-2xl bg-[#0F1322] border border-white/[0.06] p-10 text-center space-y-4">
          <p className="text-sm font-medium text-zinc-200">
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
        <div className="space-y-1">
          {filteredTracks.map((track, index) => {
            const isActive = track.id === activeTrackId;
            const unavailableOffline = !isOnline && !track.hasLocalAudioBlob;

            return (
              <div
                key={track.id}
                className={`group flex items-center gap-3.5 py-2.5 px-3 rounded-xl transition-colors ${
                  isActive ? 'accent-wash ring-1 ring-accent/30' : 'hover:bg-[#111525]'
                }`}
              >
                <span
                  className={`hidden sm:inline-block w-5 text-center text-xs font-mono shrink-0 ${
                    isActive ? 'text-accent font-semibold' : 'text-zinc-500'
                  }`}
                >
                  {index + 1}
                </span>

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
                    className={`absolute inset-0 flex items-center justify-center bg-black/60 transition-opacity ${
                      isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isActive && isPlaying ? (
                      // Live equaliser instead of a static icon while playing.
                      <span className="flex items-end gap-[3px] h-4" aria-hidden="true">
                        {[0, 180, 360, 90].map((delay) => (
                          <span
                            key={delay}
                            className="eq-bar w-[3px] h-full rounded-full bg-accent"
                            style={{ animationDelay: `${delay}ms` }}
                          />
                        ))}
                      </span>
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
                      isActive ? 'text-accent' : 'text-white'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400 truncate">
                    {track.creator} · {formatSourceLabel(track.sourceType)}
                    {track.durationSeconds > 0 && ` · ${formatDuration(track.durationSeconds)}`}
                    {' · '}
                    <span className={track.hasLocalAudioBlob ? 'text-accent' : 'text-zinc-400'}>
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
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-accent hover:bg-white/10 transition-colors disabled:opacity-40 cursor-pointer"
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
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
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
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-accent hover:bg-white/10 transition-colors"
                      title="Open in Spotify"
                      aria-label={`Open ${track.title} in Spotify`}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}

                  {track.hasLocalAudioBlob && (
                    <>
                      <span
                        className="hidden sm:flex min-h-[44px] min-w-[32px] items-center justify-center text-accent"
                        title="Cached offline"
                      >
                        <Check className="w-4 h-4" />
                      </span>
                      <button
                        type="button"
                        onClick={() => onTogglePin(track.id)}
                        className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                          track.pinned
                            ? 'text-accent'
                            : 'text-zinc-500 hover:text-white'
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
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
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
