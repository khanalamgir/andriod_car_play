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
import { apiFetch, setStoredNativeSession } from '../utils/apiUrl';
import { isNativeApp } from '../services/onlineSources';
import {
  SPOTIFY_REDIRECT_URI,
  connectSpotify,
  disconnectSpotify,
  getSpotifyPlaylistTracks,
  getSpotifyPlaylists,
  getSpotifyProfile,
  hasNativeStreamingScope,
} from '../services/spotifyNative';
import { isTrustedOAuthOrigin } from '../utils/oauthOrigin';
import { formatDuration } from '../utils/format';

export interface SpotifyAuthState {
  connected: boolean;
  hasStreamingScope: boolean;
  canStreamFullTracks: boolean;
}

interface SpotifyPanelProps {
  isOnline: boolean;
  drivingMode?: boolean;
  onAuthChange?: (auth: SpotifyAuthState) => void;
  onAddSpotifyTracks: (
    tracks: SpotifyPlaylistTrack[],
    playlistName: string,
    autoPlayFirst?: boolean
  ) => Promise<void>;
  onPlaybackStarted?: () => void;
}

export const SpotifyPanel: React.FC<SpotifyPanelProps> = ({
  isOnline,
  drivingMode = false,
  onAuthChange,
  onAddSpotifyTracks,
  onPlaybackStarted,
}) => {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [connected, setConnected] = useState(false);
  const [profile, setProfile] = useState<SpotifyProfile | null>(null);
  const [hasStreamingScope, setHasStreamingScope] = useState(false);
  const [canStreamFullTracks, setCanStreamFullTracks] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackAuthUrl, setFallbackAuthUrl] = useState<string | null>(null);

  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [playingPlaylistId, setPlayingPlaylistId] = useState<string | null>(null);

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

  const emitAuthChange = useCallback(
    (nextConnected: boolean, nextScope: boolean, nextFull: boolean) => {
      onAuthChange?.({
        connected: nextConnected,
        hasStreamingScope: nextScope,
        canStreamFullTracks: nextFull,
      });
    },
    [onAuthChange]
  );

  const fetchPlaylists = useCallback(async () => {
    setLoadingPlaylists(true);
    setError(null);

    if (isNativeApp) {
      try {
        const lists = await getSpotifyPlaylists();
        if (lists === null) {
          setConnected(false);
          setProfile(null);
          setHasStreamingScope(false);
          setCanStreamFullTracks(false);
          setPlaylists([]);
          emitAuthChange(false, false, false);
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
      const resp = await apiFetch('/api/spotify/playlists');
      const data = await resp.json();
      if (resp.status === 401) {
        setStoredNativeSession(null);
        setConnected(false);
        setProfile(null);
        setHasStreamingScope(false);
        setCanStreamFullTracks(false);
        setPlaylists([]);
        emitAuthChange(false, false, false);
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
  }, [emitAuthChange]);

  const checkAuthStatus = useCallback(async () => {
    setCheckingStatus(true);

    if (isNativeApp) {
      try {
        const me = await getSpotifyProfile();
        if (me) {
          const hasScope = hasNativeStreamingScope();
          const canFull = Boolean(hasScope && me.product === 'premium');
          setConnected(true);
          setProfile(me);
          setHasStreamingScope(hasScope);
          setCanStreamFullTracks(canFull);
          emitAuthChange(true, hasScope, canFull);
          void fetchPlaylists();
        } else {
          setConnected(false);
          setProfile(null);
          setHasStreamingScope(false);
          setCanStreamFullTracks(false);
          emitAuthChange(false, false, false);
        }
      } catch {
        // Keep unauthenticated state
      } finally {
        setCheckingStatus(false);
      }
      return;
    }

    try {
      const resp = await apiFetch('/api/auth/status');
      if (resp.ok) {
        const data = (await resp.json()) as {
          connected: boolean;
          profile: SpotifyProfile | null;
          redirectUri?: string;
          hasStreamingScope?: boolean;
          canStreamFullTracks?: boolean;
        };
        if (data.redirectUri) {
          setServerRedirectUri(data.redirectUri);
        }
        const isConn = Boolean(data.connected);
        const hasScope = Boolean(data.hasStreamingScope);
        const canFull = Boolean(data.canStreamFullTracks);

        if (!isConn) {
          setStoredNativeSession(null);
        }
        setConnected(isConn);
        setProfile(data.profile || null);
        setHasStreamingScope(hasScope);
        setCanStreamFullTracks(canFull);
        emitAuthChange(isConn, hasScope, canFull);

        if (isConn) {
          void fetchPlaylists();
        }
      }
    } catch {
      // keep unauthenticated state
    } finally {
      setCheckingStatus(false);
    }
  }, [emitAuthChange, fetchPlaylists]);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setFallbackAuthUrl(null);
        setConnecting(false);
        setError(null);

        if (typeof event.data.exchangeCode === 'string' && event.data.exchangeCode) {
          try {
            const exResp = await apiFetch('/api/auth/session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code: event.data.exchangeCode }),
            });
            if (exResp.ok) {
              const exData = (await exResp.json()) as { sessionToken?: string };
              if (exData.sessionToken) {
                setStoredNativeSession(exData.sessionToken);
              }
            }
          } catch {
            // cookie fallback still works on same-origin
          }
        }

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
    setFallbackAuthUrl(null);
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

    // Open popup synchronously on tap so browsers & WebViews keep user activation
    const popup = window.open('about:blank', 'oauth_popup', 'width=600,height=700');

    try {
      const openerOrigin = encodeURIComponent(window.location.origin);
      const resp = await apiFetch(`/api/auth/url?openerOrigin=${openerOrigin}`);
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        if (popup && !popup.closed) popup.close();
        setConnecting(false);
        setError(data.error || 'Could not start Spotify sign-in.');
        return;
      }

      if (!popup || popup.closed) {
        setConnecting(false);
        setFallbackAuthUrl(data.url);
        setError('Popup blocked by browser. Use the button below to continue to Spotify.');
        return;
      }

      popup.location.href = data.url;
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        void checkAuthStatus();
      }, 500);
    } catch {
      if (popup && !popup.closed) popup.close();
      setConnecting(false);
      setError('Network error starting Spotify sign-in.');
    }
  };

  const handleDisconnect = async () => {
    if (isNativeApp) {
      disconnectSpotify();
      setConnected(false);
      setProfile(null);
      setHasStreamingScope(false);
      setCanStreamFullTracks(false);
      setPlaylists([]);
      setSelectedPlaylist(null);
      setPlaylistTracks([]);
      setError(null);
      emitAuthChange(false, false, false);
      return;
    }

    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredNativeSession(null);
      setConnected(false);
      setProfile(null);
      setHasStreamingScope(false);
      setCanStreamFullTracks(false);
      setPlaylists([]);
      setSelectedPlaylist(null);
      setPlaylistTracks([]);
      setFallbackAuthUrl(null);
      setError(null);
      emitAuthChange(false, false, false);
    }
  };

  const fetchPlaylistTrackList = async (playlist: SpotifyPlaylist): Promise<SpotifyPlaylistTrack[] | null> => {
    if (isNativeApp) {
      const tracks = await getSpotifyPlaylistTracks(playlist.id);
      if (tracks === null) {
        setConnected(false);
        setHasStreamingScope(false);
        setCanStreamFullTracks(false);
        setSelectedPlaylist(null);
        emitAuthChange(false, false, false);
        return null;
      }
      return tracks;
    }

    const resp = await apiFetch(
      `/api/spotify/playlists/${encodeURIComponent(playlist.id)}/tracks`
    );
    const data = await resp.json();
    if (resp.status === 401) {
      setStoredNativeSession(null);
      setConnected(false);
      setHasStreamingScope(false);
      setCanStreamFullTracks(false);
      setSelectedPlaylist(null);
      emitAuthChange(false, false, false);
      return null;
    }
    if (!resp.ok) {
      throw new Error(data.error || 'Could not load tracks from this playlist.');
    }
    return Array.isArray(data.tracks) ? (data.tracks as SpotifyPlaylistTrack[]) : [];
  };

  const handleOpenPlaylist = async (playlist: SpotifyPlaylist) => {
    setSelectedPlaylist(playlist);
    setLoadingTracks(true);
    setError(null);
    try {
      const tracks = await fetchPlaylistTrackList(playlist);
      setPlaylistTracks(tracks || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error loading playlist tracks.');
      setPlaylistTracks([]);
    } finally {
      setLoadingTracks(false);
    }
  };

  const handlePlayPlaylist = async (playlist: SpotifyPlaylist) => {
    setPlayingPlaylistId(playlist.id);
    setError(null);
    try {
      const tracksList = await fetchPlaylistTrackList(playlist);
      if (!tracksList) return;
      if (tracksList.length === 0) {
        setError(`"${playlist.name}" has no playable tracks.`);
        return;
      }
      await onAddSpotifyTracks(tracksList, playlist.name, true);
      onPlaybackStarted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error loading playlist tracks.');
    } finally {
      setPlayingPlaylistId(null);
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
      <section
        className={
          drivingMode
            ? 'p-8 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-zinc-400'
            : 'rounded-2xl bg-white dark:bg-[#0F1322] border border-slate-200 dark:border-white/[0.06] p-8 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-zinc-400'
        }
      >
        <Loader2 className="w-4 h-4 animate-spin text-src-spotify" />
        <span>Checking Spotify connection...</span>
      </section>
    );
  }

  const playbackStatusNote = connected
    ? canStreamFullTracks
      ? 'Premium · Full-track Web Playback enabled'
      : profile?.product === 'premium' && !hasStreamingScope
        ? 'Reconnect to enable full-track streaming'
        : 'Spotify Embed & 30s preview playback'
    : isNativeApp
      ? 'Sign in directly via Spotify PKCE — no server required'
      : 'Connect your Spotify account to browse your playlists';

  return (
    <section
      className={
        drivingMode
          ? 'space-y-4'
          : 'rounded-2xl bg-white dark:bg-[#0F1322] border border-slate-200 dark:border-white/[0.06] p-6 space-y-5'
      }
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5 min-w-0">
          {profile?.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-white/10 shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-[#151A2F] flex items-center justify-center shrink-0">
              <Music className="w-5 h-5 text-emerald-600 dark:text-src-spotify" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              {connected ? profile?.displayName || 'Spotify Connected' : 'Spotify Playlists'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">{playbackStatusNote}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {connected && profile?.product === 'premium' && !hasStreamingScope && (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting || !isOnline}
              className="min-h-[40px] px-4 rounded-full bg-src-spotify text-[#070911] text-xs font-bold hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <Music className="w-3.5 h-3.5" />
              <span>Enable Full Tracks</span>
            </button>
          )}
          {connected ? (
            <button
              type="button"
              onClick={() => void handleDisconnect()}
              className="min-h-[40px] px-4 rounded-full border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-slate-400 dark:hover:border-white/35 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting || !isOnline}
              className="min-h-[44px] px-6 rounded-full bg-src-spotify text-[#070911] text-xs font-bold hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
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
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-3.5 space-y-2">
          <p className="text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500 dark:text-rose-400" />
            <span>{error}</span>
          </p>
          {fallbackAuthUrl && (
            <a
              href={fallbackAuthUrl}
              target="_blank"
              rel="opener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-2 rounded-full bg-src-spotify px-4 text-xs font-bold text-[#070911] hover:brightness-110"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Spotify Login</span>
            </a>
          )}
          {callbackUrl && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#070911] border border-slate-200 dark:border-white/[0.08] px-3 py-2 text-[11px] text-slate-700 dark:text-zinc-300">
              <span className="truncate font-mono">Callback URL: {callbackUrl}</span>
              <button
                type="button"
                onClick={() => void handleCopyCallback()}
                className="shrink-0 text-emerald-600 dark:text-src-spotify hover:underline flex items-center gap-1 cursor-pointer"
              >
                {copiedCallback ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCallback ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {!connected && !error && callbackUrl && !drivingMode && (
        <div className="rounded-xl bg-slate-100 dark:bg-[#121628] p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-700 dark:text-zinc-300">Spotify Redirect URI</p>
            <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 truncate mt-0.5">{callbackUrl}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCallback()}
            className="min-h-[36px] px-4 rounded-full border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-800 dark:text-white hover:border-slate-400 dark:hover:border-white/35 transition-colors cursor-pointer flex items-center gap-1.5 self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            {copiedCallback ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-src-spotify" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCallback ? 'Copied' : 'Copy URL'}</span>
          </button>
        </div>
      )}

      {/* Connected: Spotify Playlist Grid */}
      {connected && !selectedPlaylist && (
        <div>
          {loadingPlaylists ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-src-spotify" />
              <span>Loading your playlists...</span>
            </div>
          ) : playlists.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
              No Spotify playlists found on this account.
            </p>
          ) : (
            <div
              className={`grid grid-cols-1 ${
                drivingMode ? 'gap-2.5 max-h-[55vh]' : 'sm:grid-cols-2 gap-2.5 max-h-[420px]'
              } overflow-y-auto pr-1`}
            >
              {playlists.map((pl) => {
                const isStarting = playingPlaylistId === pl.id;
                return (
                  <div
                    key={pl.id}
                    className={`w-full p-2.5 rounded-xl bg-slate-100 dark:bg-[#121628] hover:bg-slate-200/80 dark:hover:bg-[#19203A] flex items-center justify-between gap-3 transition-colors ${
                      drivingMode ? 'min-h-[68px]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenPlaylist(pl)}
                      className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {pl.imageUrl ? (
                        <img
                          src={pl.imageUrl}
                          alt={pl.name}
                          referrerPolicy="no-referrer"
                          className="w-13 h-13 rounded-lg object-cover bg-slate-200 dark:bg-[#070911] shrink-0"
                        />
                      ) : (
                        <div className="w-13 h-13 rounded-lg bg-slate-200 dark:bg-[#1B213C] flex items-center justify-center shrink-0">
                          <Music className="w-5 h-5 text-emerald-600 dark:text-src-spotify" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{pl.name}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                          {pl.ownerName} · {pl.trackCount} tracks
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isStarting || !isOnline}
                      onClick={() => void handlePlayPlaylist(pl)}
                      className={`shrink-0 rounded-full bg-src-spotify text-[#070911] font-bold hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        drivingMode ? 'min-h-[44px] px-4 text-xs' : 'min-h-[36px] px-3.5 text-xs'
                      }`}
                      aria-label={`Play ${pl.name}`}
                    >
                      {isStarting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-[#070911]" />
                      )}
                      <span>{isStarting ? 'Loading' : 'Play'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {connected && selectedPlaylist && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 dark:border-white/[0.06] pb-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlaylist(null);
                  setPlaylistTracks([]);
                }}
                className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-[#151A2F] flex items-center justify-center text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                aria-label="Back to playlists"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{selectedPlaylist.name}</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                  {playlistTracks.length} loaded tracks
                </p>
              </div>
            </div>

            {playlistTracks.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await onAddSpotifyTracks(playlistTracks, selectedPlaylist.name, true);
                  onPlaybackStarted?.();
                }}
                className="min-h-[40px] px-5 rounded-full bg-src-spotify text-[#070911] text-xs font-bold hover:brightness-110 transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0 self-start sm:self-auto whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-[#070911]" />
                <span>Play All</span>
              </button>
            )}
          </div>

          {loadingTracks ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-src-spotify" />
              <span>Loading tracks...</span>
            </div>
          ) : playlistTracks.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">
              This playlist has no playable tracks.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-[380px] overflow-y-auto">
              {playlistTracks.map((track) => (
                <div
                  key={track.id}
                  className="py-2.5 px-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#151A2F]/80 flex items-center justify-between gap-3 transition-colors"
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
                      <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-[#151A2F] flex items-center justify-center shrink-0">
                        <Music className="w-4 h-4 text-emerald-600 dark:text-src-spotify" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{track.title}</p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                        {track.artist}
                        {track.durationSeconds > 0 && ` · ${formatDuration(track.durationSeconds)}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await onAddSpotifyTracks([track], selectedPlaylist.name, true);
                        onPlaybackStarted?.();
                      }}
                      className="min-h-[36px] px-4 rounded-full bg-src-spotify text-xs font-semibold text-[#070911] hover:brightness-110 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                    >
                      <Play className="w-3 h-3 fill-[#070911]" />
                      <span>Play</span>
                    </button>
                    {!drivingMode && (
                      <button
                        type="button"
                        onClick={() =>
                          void onAddSpotifyTracks([track], selectedPlaylist.name, false)
                        }
                        className="min-h-[36px] min-w-[36px] rounded-full text-slate-500 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                        aria-label={`Add ${track.title} to queue`}
                        title="Add to queue"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                    {track.spotifyUrl &&
                      track.spotifyUrl.startsWith('https://open.spotify.com/') && (
                        <a
                          href={track.spotifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] min-w-[36px] rounded-full text-slate-500 dark:text-zinc-400 hover:text-emerald-600 dark:hover:text-src-spotify hover:bg-slate-200 dark:hover:bg-white/10 flex items-center justify-center"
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
