// Spotify Web API response parsing shared by the server and the app.
// Since February 2026 playlist entries come from GET /playlists/{id}/items and
// each entry carries the track under `item` (it used to be `track`).
import { sanitizeSafeHttpUrl, stripHtml } from './media.ts';

export interface ParsedSpotifyTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  artworkUrl: string | null;
  previewUrl: string | null;
  spotifyUrl: string | null;
}

interface RawTrack {
  id?: string;
  type?: string;
  name?: string;
  duration_ms?: number;
  preview_url?: string | null;
  external_urls?: { spotify?: string };
  artists?: Array<{ name?: string }>;
  album?: { name?: string; images?: Array<{ url?: string }> };
}

export interface RawPlaylistItems {
  items?: Array<{ item?: RawTrack | null; track?: RawTrack | null } | null>;
}

export function parseSpotifyPlaylistItems(data: RawPlaylistItems): ParsedSpotifyTrack[] {
  const out: ParsedSpotifyTrack[] = [];
  (data.items || []).forEach((entry, idx) => {
    const t = entry?.item ?? entry?.track;
    if (!t || (t.type && t.type !== 'track')) return;
    if (!t.id || !t.name || !/^[a-zA-Z0-9]{1,64}$/.test(t.id)) return;
    out.push({
      id: t.id,
      title: stripHtml(t.name).slice(0, 160) || `Track ${idx + 1}`,
      artist:
        (t.artists || [])
          .map((a) => stripHtml(a.name))
          .filter(Boolean)
          .join(', ')
          .slice(0, 120) || 'Spotify Artist',
      album: stripHtml(t.album?.name).slice(0, 120) || 'Spotify Playlist',
      durationSeconds:
        typeof t.duration_ms === 'number' && Number.isFinite(t.duration_ms)
          ? Math.round(t.duration_ms / 1000)
          : 0,
      artworkUrl: sanitizeSafeHttpUrl(t.album?.images?.[0]?.url),
      previewUrl: sanitizeSafeHttpUrl(t.preview_url),
      spotifyUrl: sanitizeSafeHttpUrl(t.external_urls?.spotify),
    });
  });
  return out;
}

export const SPOTIFY_NOT_OWNED_MESSAGE =
  'Spotify only lets apps open playlists you created or collaborate on. Pick one of your own playlists, or copy this one into a playlist of yours in Spotify.';
