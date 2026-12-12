// Spotify playlists for any screen, in both builds: on-device in the app,
// through the Express server on the web. `null` means "not signed in".

import type { SpotifyPlaylist, SpotifyPlaylistTrack } from '../types/media';
import { apiFetch, setStoredNativeSession } from '../utils/apiUrl';
import { isNativeApp } from './onlineSources';
import {
  getSpotifyPlaylistTracks,
  getSpotifyPlaylists,
  getSpotifyProfile,
  hasNativeStreamingScope,
} from './spotifyNative';

async function getJson<T>(path: string): Promise<T | null> {
  const resp = await apiFetch(path);
  if (resp.status === 401) {
    setStoredNativeSession(null);
    return null;
  }
  const data = await resp.json().catch(() => null);
  if (!data) throw new Error('Spotify is not reachable right now.');
  if (!resp.ok) throw new Error((data as { error?: string }).error || 'Spotify request failed.');
  return data as T;
}

export async function loadSpotifyAuthState(): Promise<{
  connected: boolean;
  hasStreamingScope: boolean;
  canStreamFullTracks: boolean;
}> {
  if (isNativeApp) {
    try {
      const profile = await getSpotifyProfile();
      if (!profile) {
        return { connected: false, hasStreamingScope: false, canStreamFullTracks: false };
      }
      const hasStreamingScope = hasNativeStreamingScope();
      return {
        connected: true,
        hasStreamingScope,
        canStreamFullTracks: Boolean(hasStreamingScope && profile.product === 'premium'),
      };
    } catch {
      return { connected: false, hasStreamingScope: false, canStreamFullTracks: false };
    }
  }

  try {
    const resp = await apiFetch('/api/auth/status');
    if (!resp.ok) {
      return { connected: false, hasStreamingScope: false, canStreamFullTracks: false };
    }
    const data = (await resp.json()) as {
      connected?: boolean;
      hasStreamingScope?: boolean;
      canStreamFullTracks?: boolean;
    };
    const connected = Boolean(data.connected);
    if (!connected) setStoredNativeSession(null);
    return {
      connected,
      hasStreamingScope: Boolean(data.hasStreamingScope),
      canStreamFullTracks: Boolean(data.canStreamFullTracks),
    };
  } catch {
    return { connected: false, hasStreamingScope: false, canStreamFullTracks: false };
  }
}

export async function loadSpotifyPlaylists(): Promise<SpotifyPlaylist[] | null> {
  if (isNativeApp) return getSpotifyPlaylists();
  const data = await getJson<{ playlists?: SpotifyPlaylist[] }>('/api/spotify/playlists');
  return data ? (Array.isArray(data.playlists) ? data.playlists : []) : null;
}

export async function loadSpotifyPlaylistTracks(playlistId: string): Promise<SpotifyPlaylistTrack[] | null> {
  if (isNativeApp) return getSpotifyPlaylistTracks(playlistId);
  const data = await getJson<{ tracks?: SpotifyPlaylistTrack[] }>(
    `/api/spotify/playlists/${encodeURIComponent(playlistId)}/tracks`
  );
  return data ? (Array.isArray(data.tracks) ? data.tracks : []) : null;
}
