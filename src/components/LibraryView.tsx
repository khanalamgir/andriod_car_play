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
      {/* Minimal Header + Quick YouTube Voice Search Toggle */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white tracking-tight">Library</h1>
          <p className="mt-1 text-sm text-slate-400">
            {tracks.length} tracks · {offlineCount} cached offline
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowYtSearch((v) => !v)}
          className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showYtSearch
              ? 'bg-[#1B263B] text-cyan-300 border border-cyan-500/40'
              : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
          }`}
        >
          <Mic className="w-4 h-4" />
          <span>{showYtSearch ? 'Close Search' : 'Voice Search YouTube'}</span>
        </button>
      </div>

      {/* Expandable YouTube Audiobook Search */}
      {showYtSearch && (
        <section className="rounded-2xl border border-slate-800 bg-[#111927] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Search YouTube Audio</h2>
            <button
              type="button"
              onClick={() => setShowYtSearch(false)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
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

      {/* Clean Filter & Search Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
          {filterButtons.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#1B263B] text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter queue..."
            aria-label="Filter queue"
            className="w-full min-h-[40px] rounded-xl border border-slate-800/80 bg-[#111927] pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/70"
          />
        </div>
      </div>

      {/* Track List */}
      {filteredTracks.length === 0 ? (
        <div className="rounded-2xl border border-slate-800/70 bg-[#111927] p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">
            {offlineOnlyMode
              ? 'No cached offline tracks match this filter.'
              : 'Your queue is empty.'}
          </p>
          <button
            type="button"
            onClick={onOpenSources}
            className="inline-flex min-h-[42px] items-center rounded-xl bg-cyan-500 px-5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer"
          >
            Add Audio
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-800/60 border-t border-b border-slate-800/60">
          {filteredTracks.map((track) => {
            const isActive = track.id === activeTrackId;
            const unavailableOffline = !isOnline && !track.hasLocalAudioBlob;

            return (
              <div
                key={track.id}
                className={`flex items-center gap-3.5 py-3.5 px-2 rounded-xl transition-colors ${
                  isActive ? 'bg-[#141E2E]' : 'hover:bg-[#101826]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  disabled={unavailableOffline}
                  className="relative group shrink-0 min-h-[48px] min-w-[48px] rounded-xl overflow-hidden cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  aria-label={`${isActive && isPlaying ? 'Pause' : 'Play'} ${track.title}`}
                >
                  <CoverArt
                    src={track.artworkUrl}
                    alt={track.title}
                    sourceType={track.sourceType}
                    className="w-12 h-12 rounded-xl"
                  />
                  <div
                    className={`absolute inset-0 flex items-center justify-center bg-black/55 transition-opacity ${
                      isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isActive && isPlaying ? (
                      <Pause className="w-4 h-4 text-cyan-400 fill-cyan-400" />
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
                      isActive ? 'text-cyan-300' : 'text-slate-100'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 truncate">
                    {track.creator} · {formatSourceLabel(track.sourceType)}
                    {track.durationSeconds > 0 && ` · ${formatDuration(track.durationSeconds)}`}
                    {' · '}
                    <span className={track.hasLocalAudioBlob ? 'text-emerald-400' : 'text-slate-400'}>
                      {track.hasLocalAudioBlob ? `Offline (${formatBytes(track.byteSize)})` : 'Online'}
                    </span>
                  </p>
                </button>

                {/* Minimal Row Actions */}
                <div className="flex items-center gap-0.5 shrink-0">
                  {track.sourceType === 'podcast' && !track.hasLocalAudioBlob && track.remoteAudioUrl && (
                    <button
                      type="button"
                      onClick={() => onDownloadTrack(track)}
                      disabled={track.offlineStatus === 'downloading' || !isOnline}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-cyan-400 hover:bg-slate-800/70 transition-colors disabled:opacity-40 cursor-pointer"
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
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70 transition-colors cursor-pointer"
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
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70 transition-colors"
                      title="Open in Spotify"
                      aria-label={`Open ${track.title} in Spotify`}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}

                  {track.hasLocalAudioBlob && (
                    <>
                      <span
                        className="hidden sm:flex min-h-[44px] min-w-[32px] items-center justify-center text-emerald-400"
                        title="Cached offline"
                      >
                        <Check className="w-4 h-4" />
                      </span>
                      <button
                        type="button"
                        onClick={() => onTogglePin(track.id)}
                        className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                          track.pinned
                            ? 'text-cyan-400'
                            : 'text-slate-500 hover:text-slate-200'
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
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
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
