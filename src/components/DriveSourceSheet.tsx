import React, { useState } from 'react';
import { Play, X } from 'lucide-react';
import type {
  MediaTrack,
  SpotifyPlaylistTrack,
  YouTubeSearchResult,
} from '../types/media';
import { CoverArt } from './CoverArt';
import { SpotifyPanel, type SpotifyAuthState } from './SpotifyPanel';
import { YouTubeVoiceSearch } from './YouTubeVoiceSearch';

export type DriveSource = 'youtube' | 'spotify' | 'podcast' | 'upload';

export const DRIVE_SOURCES: { id: DriveSource; label: string; color: string }[] = [
  { id: 'youtube', label: 'YouTube', color: '#ff4b4b' },
  { id: 'spotify', label: 'Spotify', color: '#1ed760' },
  { id: 'podcast', label: 'Podcasts', color: '#b46cff' },
  { id: 'upload', label: 'Files', color: '#ffb443' },
];

interface DriveSourceSheetProps {
  source: DriveSource;
  tracks: MediaTrack[];
  activeTrackId: string | null;
  isOnline: boolean;
  onClose: () => void;
  onSwitchSource: (s: DriveSource) => void;
  onSelectTrack: (t: MediaTrack) => void;
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectYouTubeResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
  onSpotifyAuthChange: (auth: SpotifyAuthState) => void;
  onPlaySpotifyPlaylist: (tracks: SpotifyPlaylistTrack[], playlistName: string, autoPlayFirst?: boolean) => Promise<void>;
}

const EMPTY_TEXT: Record<DriveSource, string> = {
  youtube: 'Search YouTube above to listen.',
  spotify: 'No Spotify tracks in your queue yet. Use Spotify Playlists above or link Spotify in Library.',
  podcast: 'No podcast episodes yet. Add a podcast from Library → Podcasts before you drive.',
  upload: 'No local audio files yet. Drop files in Library → Local Files to listen offline.',
};

const TrackRows: React.FC<{
  items: MediaTrack[];
  activeTrackId: string | null;
  onPick: (t: MediaTrack) => void;
}> = ({ items, activeTrackId, onPick }) => (
  <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
    {items.map((t) => {
      const playing = t.id === activeTrackId;
      return (
        <button
          key={t.id}
          type="button"
          onClick={() => onPick(t)}
          className={`w-full min-h-[72px] px-3 py-3 rounded-xl flex items-center gap-4 text-left transition-colors cursor-pointer ${
            playing
              ? 'bg-slate-100 dark:bg-[#151A2F]'
              : 'hover:bg-slate-50 dark:hover:bg-[#121628]'
          }`}
        >
          <CoverArt src={t.artworkUrl} alt={t.title} sourceType={t.sourceType} className="w-12 h-12 rounded-xl shrink-0" />
          <div className="min-w-0 flex-1">
            <p
              className={`text-base font-semibold truncate ${
                playing ? 'text-slate-900 dark:text-accent' : 'text-slate-900 dark:text-white'
              }`}
            >
              {t.title}
            </p>
            <p className="text-sm text-slate-500 dark:text-zinc-400 truncate">{t.creator}</p>
          </div>
          <Play className="w-5 h-5 text-slate-400 dark:text-zinc-400 shrink-0" />
        </button>
      );
    })}
  </div>
);

export const DriveSourceSheet: React.FC<DriveSourceSheetProps> = ({
  source,
  tracks,
  activeTrackId,
  isOnline,
  onClose,
  onSwitchSource,
  onSelectTrack,
  onSearchYouTube,
  onSelectYouTubeResult,
  onSpotifyAuthChange,
  onPlaySpotifyPlaylist,
}) => {
  const [spotifyView, setSpotifyView] = useState<'playlists' | 'library'>('playlists');
  const fromSource = tracks.filter(
    (t) => t.sourceType === source && (isOnline || t.hasLocalAudioBlob)
  );
  const label = DRIVE_SOURCES.find((s) => s.id === source)?.label ?? '';

  const pick = (t: MediaTrack) => {
    onSelectTrack(t);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 inset-safe bg-black/75 dark:bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`${label} in Drive Mode`}
    >
      <div className="w-full max-w-2xl max-h-[88vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0F1322] border border-slate-200 dark:border-white/10 flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-3 sm:px-4 py-3 border-b border-slate-200 dark:border-white/[0.06]">
          <div className="flex-1 grid grid-cols-4 gap-1.5" role="tablist" aria-label="Sources">
            {DRIVE_SOURCES.map((s) => {
              const active = s.id === source;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSwitchSource(s.id)}
                  className={`min-h-[48px] rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'text-[#070911]'
                      : 'text-slate-700 dark:text-zinc-300 bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.08]'
                  }`}
                  style={active ? { background: s.color } : undefined}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full text-slate-500 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {source === 'youtube' && (
            <>
              <YouTubeVoiceSearch
                isOnline={isOnline}
                drivingSize
                onSearchYouTube={onSearchYouTube}
                onSelectResult={(result, autoPlay) => {
                  onSelectYouTubeResult(result, autoPlay);
                  onClose();
                }}
              />
              {fromSource.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-500 dark:text-zinc-400">In your queue</h3>
                  <TrackRows items={fromSource} activeTrackId={activeTrackId} onPick={pick} />
                </div>
              )}
            </>
          )}

          {source === 'spotify' && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                {(['playlists', 'library'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setSpotifyView(v)}
                    className={`min-h-[44px] rounded-xl text-sm font-semibold cursor-pointer ${
                      spotifyView === v
                        ? 'bg-slate-900 text-white dark:bg-white/15 dark:text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-white/[0.04] dark:text-zinc-400'
                    }`}
                  >
                    {v === 'playlists' ? 'My playlists' : `In queue (${fromSource.length})`}
                  </button>
                ))}
              </div>
              {spotifyView === 'playlists' ? (
                <SpotifyPanel
                  isOnline={isOnline}
                  drivingMode
                  onAuthChange={onSpotifyAuthChange}
                  onAddSpotifyTracks={async (list, name, autoPlay = true) => {
                    await onPlaySpotifyPlaylist(list, name, autoPlay);
                    onClose();
                  }}
                  onPlaybackStarted={onClose}
                />
              ) : fromSource.length ? (
                <TrackRows items={fromSource} activeTrackId={activeTrackId} onPick={pick} />
              ) : (
                <p className="text-sm text-slate-500 dark:text-zinc-400">{EMPTY_TEXT.spotify}</p>
              )}
            </>
          )}

          {(source === 'podcast' || source === 'upload') &&
            (fromSource.length ? (
              <TrackRows items={fromSource} activeTrackId={activeTrackId} onPick={pick} />
            ) : (
              <p className="text-sm text-slate-500 dark:text-zinc-400">{EMPTY_TEXT[source]}</p>
            ))}
        </div>
      </div>
    </div>
  );
};
