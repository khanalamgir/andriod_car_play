// Spotify playlists for any screen, in both builds: on-device in the app,
// through the Express server on the web. `null` means "not signed in".
import type { SpotifyPlaylist, SpotifyPlaylistTrack } from '../types/media';
import { apiUrl } from '../utils/apiUrl';
import { isNativeApp } from './onlineSources';
import { getSpotifyPlaylistTracks, getSpotifyPlaylists } from './spotifyNative';

async function getJson<T>(path: string): Promise<T | null> {
  const resp = await fetch(apiUrl(path), { credentials: 'include' });
  if (resp.status === 401) return null;
  const data = await resp.json().catch(() => null);
  if (!data) throw new Error('Spotify is not reachable right now.');
  if (!resp.ok) throw new Error((data as { error?: string }).error || 'Spotify request failed.');
  return data as T;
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
