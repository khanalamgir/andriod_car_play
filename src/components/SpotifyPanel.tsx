import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Music,
  Loader2,
  AlertCircle,
  ChevronLeft,
  Plus,
  Play,
  LogOut,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import type {
  SpotifyPlaylist,
  SpotifyPlaylistTrack,
  SpotifyProfile,
} from '../types/media';
import { apiUrl } from '../utils/apiUrl';
import { isNativeApp } from '../services/onlineSources';
import {
  SPOTIFY_REDIRECT_URI,
  connectSpotify,
  disconnectSpotify,
  getSpotifyPlaylistTracks,
  getSpotifyPlaylists,
  getSpotifyProfile,
} from '../services/spotifyNative';
import { isTrustedOAuthOrigin } from '../utils/oauthOrigin';
import { formatDuration } from '../utils/format';

interface SpotifyPanelProps {
  isOnline: boolean;
  onAddSpotifyTracks: (
    tracks: SpotifyPlaylistTrack[],
    playlistName: string,
    autoPlayFirst?: boolean
  ) => Promise<void>;
}

export const SpotifyPanel: React.FC<SpotifyPanelProps> = ({
  isOnline,
  onAddSpotifyTracks,
}) => {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [connected, setConnected] = useState(false);
  const [profile, setProfile] = useState<SpotifyProfile | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);

  const [selectedPlaylist, setSelectedPlaylist] = useState<SpotifyPlaylist | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<SpotifyPlaylistTrack[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [serverRedirectUri, setServerRedirectUri] = useState<string>('');

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const callbackUrl = isNativeApp
    ? SPOTIFY_REDIRECT_URI
    : serverRedirectUri ||
    (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '');

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const fetchPlaylists = useCallback(async () => {
    setLoadingPlaylists(true);
    setError(null);
    if (isNativeApp) {
      try {
        const lists = await getSpotifyPlaylists();
        if (lists === null) {
          setConnected(false);
          setProfile(null);
          setPlaylists([]);
        } else {
          setPlaylists(lists);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load Spotify playlists.');
      } finally {
        setLoadingPlaylists(false);
      }
      return;
    }
    try {
      const resp = await fetch(apiUrl('/api/spotify/playlists'), { credentials: 'include' });
      const data = await resp.json();
      if (resp.status === 401) {
        setConnected(false);
        setProfile(null);
        setPlaylists([]);
        return;
      }
      if (!resp.ok) {
        setError(data.error || 'Could not load Spotify playlists.');
        return;
      }
      setPlaylists(Array.isArray(data.playlists) ? data.playlists : []);
    } catch {
      setError('Network error loading Spotify playlists.');
    } finally {
      setLoadingPlaylists(false);
    }
  }, []);

  const checkAuthStatus = useCallback(async () => {
    setCheckingStatus(true);
    if (isNativeApp) {
      try {
        const me = await getSpotifyProfile();
        setConnected(Boolean(me));
        setProfile(me);
        if (me) void fetchPlaylists();
      } catch {
        // offline or Spotify unreachable: stay disconnected
      } finally {
        setCheckingStatus(false);
      }
      return;
    }
    try {
      const resp = await fetch(apiUrl('/api/auth/status'), { credentials: 'include' });
      if (resp.ok) {
        const data = (await resp.json()) as {
          connected: boolean;
          profile: SpotifyProfile | null;
          redirectUri?: string;
        };
        if (data.redirectUri) {
          setServerRedirectUri(data.redirectUri);
        }
        setConnected(Boolean(data.connected));
        setProfile(data.profile || null);
        if (data.connected) {
          void fetchPlaylists();
        }
      }
    } catch {
      // keep unauthenticated state
    } finally {
      setCheckingStatus(false);
    }
  }, [fetchPlaylists]);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void checkAuthStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(event.data.error || 'Could not connect Spotify.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [checkAuthStatus]);

  const handleConnect = async () => {
    if (!isOnline) {
      setError('Connect to the internet to link your Spotify account.');
      return;
    }
    setError(null);
    setConnecting(true);

    if (isNativeApp) {
      try {
        await connectSpotify();
        await checkAuthStatus();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not connect Spotify.');
      } finally {
        setConnecting(false);
      }
      return;
    }

    try {
      const resp = await fetch(apiUrl('/api/auth/url'), { credentials: 'include' });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setConnecting(false);
        setError(data.error || 'Could not start Spotify sign-in.');
        return;
      }

      const popup = window.open(data.url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setError('Please allow popups for this site to connect Spotify.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);

        try {
          const statusRes = await fetch(apiUrl('/api/auth/status'), { credentials: 'include' });
          if (statusRes.ok) {
            const statusData = (await statusRes.json()) as {
              connected: boolean;
              profile: SpotifyProfile | null;
            };
            if (statusData.connected) {
              setConnected(true);
              setProfile(statusData.profile || null);
              void fetchPlaylists();
            }
          }
        } catch {
          // ignore transient status errors on manual close
        }
      }, 500);
    } catch {
      setConnecting(false);
      setError('Network error starting Spotify sign-in.');
    }
  };

  const handleDisconnect = async () => {
    try {
      if (isNativeApp) disconnectSpotify();
      else await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      setConnected(false);
      setProfile(null);
      setPlaylists([]);
      setSelectedPlaylist(null);
      setPlaylistTracks([]);
      setError(null);
    }
  };

  const handleOpenPlaylist = async (playlist: SpotifyPlaylist) => {
    setSelectedPlaylist(playlist);
    setLoadingTracks(true);
    setError(null);
    if (isNativeApp) {
      try {
        const tracks = await getSpotifyPlaylistTracks(playlist.id);
        if (tracks === null) {
          setConnected(false);
          setSelectedPlaylist(null);
        } else {
          setPlaylistTracks(tracks);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load tracks from this playlist.');
      } finally {
        setLoadingTracks(false);
      }
      return;
    }
    try {
      const resp = await fetch(
        apiUrl(`/api/spotify/playlists/${encodeURIComponent(playlist.id)}/tracks`),
        {
          credentials: 'include',
        }
      );
      const data = await resp.json();
      if (resp.status === 401) {
        setConnected(false);
        setSelectedPlaylist(null);
        return;
      }
      if (!resp.ok) {
        setError(data.error || 'Could not load tracks from this playlist.');
        setPlaylistTracks([]);
        return;
      }
      setPlaylistTracks(Array.isArray(data.tracks) ? data.tracks : []);
    } catch {
      setError('Network error loading playlist tracks.');
    } finally {
      setLoadingTracks(false);
    }
  };

  const handleCopyCallback = async () => {
    if (!callbackUrl || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedCallback(true);
      setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (checkingStatus) {
    return (
      <section className="rounded-2xl bg-[#0F1322] border border-white/[0.06] p-8 flex items-center justify-center gap-2.5 text-sm text-zinc-400">
        <Loader2 className="w-4 h-4 animate-spin text-[#1ED760]" />
        <span>Checking Spotify connection...</span>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-[#0F1322] border border-white/[0.06] p-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5 min-w-0">
          {profile?.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-white/10 shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-[#151A2F] flex items-center justify-center shrink-0">
              <Music className="w-5 h-5 text-[#1ED760]" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white truncate">
              {connected ? profile?.displayName || 'Spotify Connected' : 'Spotify Playlists'}
            </h2>
            <p className="text-xs text-zinc-400 truncate">
              {connected
                ? 'Choose a playlist to queue tracks for your drive'
                : 'Connect your Spotify account to browse your playlists'}
            </p>
          </div>
        </div>

        {connected ? (
          <button
            type="button"
            onClick={() => void handleDisconnect()}
            className="min-h-[40px] px-4 rounded-full border border-white/15 text-xs font-medium text-zinc-200 hover:border-white/35 hover:text-white transition-colors cursor-pointer flex items-center justify-center gap-2 self-start sm:self-auto"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Disconnect</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleConnect()}
            disabled={connecting || !isOnline}
            className="min-h-[44px] px-6 rounded-full bg-[#1ED760] text-[#070911] text-xs font-bold hover:bg-[#3BE477] transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 self-start sm:self-auto"
          >
            {connecting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Music className="w-4 h-4" />
            )}
            <span>{connecting ? 'Connecting...' : 'Connect Spotify'}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 space-y-2">
          <p className="text-xs text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </p>
          {callbackUrl && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#070911] border border-white/[0.08] px-3 py-2 text-[11px] text-zinc-300">
              <span className="truncate font-mono">Callback URL: {callbackUrl}</span>
              <button
                type="button"
                onClick={() => void handleCopyCallback()}
                className="shrink-0 text-[#1ED760] hover:text-[#3BE477] flex items-center gap-1 cursor-pointer"
              >
                {copiedCallback ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCallback ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {!connected && !error && callbackUrl && (
        <div className="rounded-xl bg-[#121628] p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-300">Spotify Redirect URI</p>
            <p className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">{callbackUrl}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCallback()}
            className="min-h-[36px] px-4 rounded-full border border-white/15 text-xs font-medium text-white hover:border-white/35 transition-colors cursor-pointer flex items-center gap-1.5 self-start sm:self-auto shrink-0"
          >
            {copiedCallback ? <Check className="w-3.5 h-3.5 text-[#1ED760]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCallback ? 'Copied' : 'Copy URL'}</span>
          </button>
        </div>
      )}

      {/* Connected: Spotify Playlist Grid */}
      {connected && !selectedPlaylist && (
        <div>
          {loadingPlaylists ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#1ED760]" />
              <span>Loading your playlists...</span>
            </div>
          ) : playlists.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-400">
              No Spotify playlists found on this account.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => void handleOpenPlaylist(pl)}
                  className="w-full p-2.5 rounded-xl bg-[#121628] hover:bg-[#1A2039] flex items-center gap-3.5 text-left transition-colors cursor-pointer"
                >
                  {pl.imageUrl ? (
                    <img
                      src={pl.imageUrl}
                      alt={pl.name}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-lg object-cover bg-zinc-900 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-lg bg-[#181E36] flex items-center justify-center shrink-0">
                      <Music className="w-5 h-5 text-[#1ED760]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate">{pl.name}</p>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {pl.ownerName} · {pl.trackCount} tracks
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {connected && selectedPlaylist && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/[0.06] pb-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlaylist(null);
                  setPlaylistTracks([]);
                }}
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#151A2F] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
                aria-label="Back to playlists"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{selectedPlaylist.name}</p>
                <p className="text-xs text-zinc-400 truncate">
                  {playlistTracks.length} loaded tracks
                </p>
              </div>
            </div>

            {playlistTracks.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  void onAddSpotifyTracks(playlistTracks, selectedPlaylist.name, true)
                }
                className="min-h-[40px] px-5 rounded-full bg-[#1ED760] text-[#070911] text-xs font-bold hover:bg-[#3BE477] transition-colors cursor-pointer flex items-center justify-center gap-1.5 shrink-0 self-start sm:self-auto"
              >
                <Play className="w-3.5 h-3.5 fill-[#070911]" />
                <span>Play All</span>
              </button>
            )}
          </div>

          {loadingTracks ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#1ED760]" />
              <span>Loading tracks...</span>
            </div>
          ) : playlistTracks.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-400">
              This playlist has no playable tracks.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[380px] overflow-y-auto">
              {playlistTracks.map((track) => (
                <div
                  key={track.id}
                  className="py-2.5 px-2 rounded-xl hover:bg-[#151A2F]/80 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {track.artworkUrl ? (
                      <img
                        src={track.artworkUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-[#151A2F] flex items-center justify-center shrink-0">
                        <Music className="w-4 h-4 text-[#1ED760]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{track.title}</p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {track.artist}
                        {track.durationSeconds > 0 && ` · ${formatDuration(track.durationSeconds)}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void onAddSpotifyTracks([track], selectedPlaylist.name, true)
                      }
                      className="min-h-[36px] px-4 rounded-full bg-[#1ED760] text-xs font-semibold text-[#070911] hover:bg-[#3BE477] cursor-pointer flex items-center gap-1"
                    >
                      <Play className="w-3 h-3 fill-[#070911]" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onAddSpotifyTracks([track], selectedPlaylist.name, false)
                      }
                      className="min-h-[36px] min-w-[36px] rounded-full text-zinc-300 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
                      aria-label={`Add ${track.title} to queue`}
                      title="Add to queue"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    {track.spotifyUrl &&
                      track.spotifyUrl.startsWith('https://open.spotify.com/') && (
                        <a
                          href={track.spotifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] min-w-[36px] rounded-full text-zinc-400 hover:text-[#1ED760] hover:bg-white/10 flex items-center justify-center"
                          aria-label={`Open ${track.title} in Spotify`}
                          title="Open in Spotify"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
