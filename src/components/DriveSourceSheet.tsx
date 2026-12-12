import React, { useEffect, useState } from 'react';
import { Loader2, Play, X } from 'lucide-react';
import type {
  MediaTrack,
  SpotifyPlaylist,
  SpotifyPlaylistTrack,
  YouTubeSearchResult,
} from '../types/media';
import { CoverArt } from './CoverArt';
import { YouTubeVoiceSearch } from './YouTubeVoiceSearch';
import { loadSpotifyPlaylistTracks, loadSpotifyPlaylists } from '../services/spotifyLibrary';

export type DriveSource = 'youtube' | 'spotify' | 'podcast' | 'upload';

export const DRIVE_SOURCES: Array<{ id: DriveSource; label: string; color: string }> = [
  { id: 'youtube', label: 'YouTube', color: 'var(--color-src-youtube)' },
  { id: 'spotify', label: 'Spotify', color: 'var(--color-src-spotify)' },
  { id: 'podcast', label: 'Podcasts', color: 'var(--color-src-podcast)' },
  { id: 'upload', label: 'Files', color: 'var(--color-src-upload)' },
];

interface DriveSourceSheetProps {
  source: DriveSource;
  tracks: MediaTrack[];
  activeTrackId: string | null;
  isOnline: boolean;
  onClose: () => void;
  onSwitchSource: (source: DriveSource) => void;
  onSelectTrack: (track: MediaTrack) => void;
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectYouTubeResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
  onPlaySpotifyPlaylist: (tracks: SpotifyPlaylistTrack[], playlistName: string) => Promise<void>;
}

const EMPTY_TEXT: Record<DriveSource, string> = {
  youtube: 'Nothing from YouTube in your library yet. Use search above.',
  spotify: 'No Spotify tracks in your library yet.',
  podcast: 'No podcast episodes yet. Add a show from Sources when you are parked.',
  upload: 'No audio files yet. Add files from Sources when you are parked.',
};

const TrackRows: React.FC<{
  items: MediaTrack[];
  activeTrackId: string | null;
  onPick: (t: MediaTrack) => void;
}> = ({ items, activeTrackId, onPick }) => (
  <div className="space-y-1.5">
    {items.map((t) => {
      const selected = t.id === activeTrackId;
      return (
        <button
          key={t.id}
          type="button"
          onClick={() => onPick(t)}
          className={`w-full min-h-[72px] px-4 py-3 rounded-2xl flex items-center gap-4 text-left transition-colors cursor-pointer ${
            selected ? 'accent-wash' : 'bg-white/[0.03] hover:bg-white/[0.07]'
          }`}
        >
          <CoverArt src={t.artworkUrl} alt={t.title} sourceType={t.sourceType} className="w-12 h-12 rounded-xl shrink-0" />
          <div className="min-w-0 flex-1">
            <p className={`text-base font-semibold truncate ${selected ? 'text-accent' : 'text-white'}`}>{t.title}</p>
            <p className="text-sm text-zinc-400 truncate">{t.creator}</p>
          </div>
          <Play className="w-5 h-5 text-zinc-400 shrink-0" />
        </button>
      );
    })}
  </div>
);

const SpotifyPlaylists: React.FC<{
  isOnline: boolean;
  onPlay: (tracks: SpotifyPlaylistTrack[], playlistName: string) => Promise<void>;
}> = ({ isOnline, onPlay }) => {
  const [state, setState] = useState<'loading' | 'ready' | 'signed-out' | 'error'>('loading');
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOnline) {
      setState('error');
      setMessage('You are offline. Spotify needs a connection.');
      return;
    }
    let cancelled = false;
    loadSpotifyPlaylists()
      .then((lists) => {
        if (cancelled) return;
        if (lists === null) setState('signed-out');
        else {
          setPlaylists(lists);
          setState('ready');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setState('error');
        setMessage(err instanceof Error ? err.message : 'Could not load Spotify playlists.');
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline]);

  const play = async (p: SpotifyPlaylist) => {
    setBusyId(p.id);
    setMessage(null);
    try {
      const tracks = await loadSpotifyPlaylistTracks(p.id);
      if (tracks === null) setState('signed-out');
      else if (!tracks.length) setMessage(`"${p.name}" has no playable tracks.`);
      else await onPlay(tracks, p.name);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not start this playlist.');
    } finally {
      setBusyId(null);
    }
  };

  if (state === 'loading') {
    return (
      <div className="flex items-center gap-3 text-zinc-400 py-6">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading your playlists…
      </div>
    );
  }
  if (state === 'signed-out') {
    return (
      <p className="text-sm text-zinc-300 py-4">
        Spotify isn't connected. When you are parked, open Sources → Spotify and sign in once; your playlists will then
        show up here.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {message && <p className="text-sm text-amber-300">{message}</p>}
      {state === 'ready' && playlists.length === 0 && (
        <p className="text-sm text-zinc-400">Your Spotify account has no playlists.</p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {playlists.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={busyId !== null}
            onClick={() => void play(p)}
            className="min-h-[72px] px-3 py-2.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] flex items-center gap-3 text-left cursor-pointer disabled:opacity-60"
          >
            {p.imageUrl ? (
              <img src={p.imageUrl} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-src-spotify/30 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-white truncate">{p.name}</p>
              <p className="text-sm text-zinc-400">{p.trackCount} tracks</p>
            </div>
            {busyId === p.id ? (
              <Loader2 className="w-5 h-5 animate-spin text-src-spotify shrink-0" />
            ) : (
              <Play className="w-5 h-5 text-src-spotify shrink-0" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
};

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
      className="fixed inset-0 z-50 inset-safe bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`${label} in Drive Mode`}
    >
      <div className="w-full max-w-2xl max-h-[88vh] rounded-t-3xl sm:rounded-3xl bg-[#0F1322] border border-white/10 flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-3 sm:px-4 py-3 border-b border-white/[0.06]">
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
                    active ? 'text-[#070911]' : 'text-zinc-300 bg-white/[0.04] hover:bg-white/[0.08]'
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
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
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
                  <h3 className="text-sm font-semibold text-zinc-400">In your library</h3>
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
                      spotifyView === v ? 'bg-white/15 text-white' : 'bg-white/[0.04] text-zinc-400'
                    }`}
                  >
                    {v === 'playlists' ? 'My playlists' : `In library (${fromSource.length})`}
                  </button>
                ))}
              </div>
              {spotifyView === 'playlists' ? (
                <SpotifyPlaylists
                  isOnline={isOnline}
                  onPlay={async (list, name) => {
                    await onPlaySpotifyPlaylist(list, name);
                    onClose();
                  }}
                />
              ) : fromSource.length ? (
                <TrackRows items={fromSource} activeTrackId={activeTrackId} onPick={pick} />
              ) : (
                <p className="text-sm text-zinc-400">{EMPTY_TEXT.spotify}</p>
              )}
            </>
          )}

          {(source === 'podcast' || source === 'upload') &&
            (fromSource.length ? (
              <TrackRows items={fromSource} activeTrackId={activeTrackId} onPick={pick} />
            ) : (
              <p className="text-sm text-zinc-400">{EMPTY_TEXT[source]}</p>
            ))}
        </div>
      </div>
    </div>
  );
};
