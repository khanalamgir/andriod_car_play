// Spotify for the Android app, without a server: Authorization Code + PKCE.
// The client ID is public (PKCE needs no client secret). Sign-in opens in a
// Custom Tab; Spotify redirects to com.drivecast.audio://spotify-callback,
// which Android hands back to the app (intent filter added at build time by
// scripts/patch-android.mjs).

import { CapacitorHttp } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { sanitizeSafeHttpUrl, stripHtml } from '../../shared/media';
import {
  SPOTIFY_NOT_OWNED_MESSAGE,
  parseSpotifyPlaylistItems,
  type RawPlaylistItems,
} from '../../shared/spotify';
import type { SpotifyPlaylist, SpotifyPlaylistTrack, SpotifyProfile } from '../types/media';

export const SPOTIFY_CLIENT_ID = (import.meta.env.VITE_SPOTIFY_CLIENT_ID || '').trim();
export const SPOTIFY_REDIRECT_URI = 'com.drivecast.audio://spotify-callback';

const SCOPE = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-read-private',
  'user-read-email',
  'streaming',
  'user-read-playback-state',
  'user-modify-playback-state',
].join(' ');

const STORE_KEY = 'drivecast.spotify.v1';
const PENDING_KEY = 'drivecast.spotify.pending';

interface StoredToken {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scope?: string;
}

function readToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as StoredToken) : null;
  } catch {
    return null;
  }
}

function writeToken(t: StoredToken | null) {
  try {
    if (t) localStorage.setItem(STORE_KEY, JSON.stringify(t));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    // Storage unavailable: the session lasts until the app closes.
  }
}

function randomString(bytes = 48): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function tokenRequest(params: Record<string, string>): Promise<StoredToken> {
  const res = await CapacitorHttp.post({
    url: 'https://accounts.spotify.com/api/token',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    data: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...params }).toString(),
  });
  const data = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
  };
  if (res.status !== 200 || !data.access_token) {
    throw new Error(data.error_description || 'Spotify sign-in failed.');
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || readToken()?.refreshToken || '',
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 - 60_000,
    scope: data.scope || readToken()?.scope || SCOPE,
  };
}

async function validAccessToken(): Promise<string | null> {
  const t = readToken();
  if (!t) return null;
  if (Date.now() < t.expiresAt) return t.accessToken;
  if (!t.refreshToken) return null;
  try {
    const next = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refreshToken });
    writeToken(next);
    return next.accessToken;
  } catch {
    writeToken(null);
    return null;
  }
}

export async function getSpotifyAccessTokenNative(): Promise<string | null> {
  return validAccessToken();
}

export function hasNativeStreamingScope(): boolean {
  const scopeStr = readToken()?.scope || '';
  const scopes = new Set(scopeStr.split(/\s+/).filter(Boolean));
  return (
    scopes.has('streaming') &&
    scopes.has('user-read-playback-state') &&
    scopes.has('user-modify-playback-state')
  );
}

interface ApiResult<T> {
  status: number;
  data: T | null;
}

async function api<T>(path: string): Promise<ApiResult<T> | null> {
  const token = await validAccessToken();
  if (!token) return null;
  const res = await CapacitorHttp.get({
    url: `https://api.spotify.com/v1${path}`,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    writeToken(null);
    return null;
  }
  const parsed = typeof res.data === 'string' ? (JSON.parse(res.data) as T) : (res.data as T);
  return { status: res.status, data: parsed };
}

/** Opens Spotify sign-in; resolves once the app receives the redirect. */
export async function connectSpotify(): Promise<void> {
  if (!SPOTIFY_CLIENT_ID) {
    throw new Error('Spotify sign-in is not set up in this build (no Spotify client ID).');
  }
  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }));

  const url =
    'https://accounts.spotify.com/authorize?' +
    new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      response_type: 'code',
      redirect_uri: SPOTIFY_REDIRECT_URI,
      code_challenge_method: 'S256',
      code_challenge: await challengeFor(verifier),
      scope: SCOPE,
      state,
      show_dialog: 'true',
    }).toString();

  await new Promise<void>((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      void handle.then((h) => h.remove());
      void closeListener.then((h) => h.remove());
      if (err) reject(err);
      else resolve();
    };

    const handle = CapacitorApp.addListener('appUrlOpen', async ({ url: incoming }) => {
      if (!incoming.startsWith(SPOTIFY_REDIRECT_URI)) return;
      void Browser.close().catch(() => {});
      try {
        const params = new URL(incoming.replace(SPOTIFY_REDIRECT_URI, 'https://callback.invalid/')).searchParams;
        const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null') as {
          verifier: string;
          state: string;
        } | null;
        sessionStorage.removeItem(PENDING_KEY);
        if (params.get('error')) throw new Error('Spotify sign-in was cancelled.');
        if (!pending || params.get('state') !== pending.state) throw new Error('Spotify sign-in could not be verified.');
        const code = params.get('code');
        if (!code) throw new Error('Spotify did not return a sign-in code.');
        writeToken(
          await tokenRequest({
            grant_type: 'authorization_code',
            code,
            redirect_uri: SPOTIFY_REDIRECT_URI,
            code_verifier: pending.verifier,
          })
        );
        finish();
      } catch (err) {
        finish(err instanceof Error ? err : new Error('Spotify sign-in failed.'));
      }
    });

    // If the user closes the sign-in tab without finishing.
    const closeListener = Browser.addListener('browserFinished', () => {
      window.setTimeout(() => finish(new Error('Spotify sign-in was closed before it finished.')), 1500);
    });

    void Browser.open({ url, presentationStyle: 'popover' }).catch((e) => finish(e as Error));
  });
}

export function disconnectSpotify() {
  writeToken(null);
}

export async function getSpotifyProfile(): Promise<SpotifyProfile | null> {
  const res = await api<{ display_name?: string; images?: Array<{ url?: string }>; product?: string }>('/me');
  if (!res) return null;
  if (res.status < 200 || res.status >= 300 || !res.data) {
    throw new Error('Spotify did not respond. Try again in a moment.');
  }
  const me = res.data;
  return {
    displayName: stripHtml(me.display_name) || 'Spotify listener',
    avatarUrl: sanitizeSafeHttpUrl(me.images?.[0]?.url),
    product: typeof me.product === 'string' ? me.product : null,
  };
}

export async function getSpotifyPlaylists(): Promise<SpotifyPlaylist[] | null> {
  const res = await api<{
    items?: Array<{
      id?: string;
      name?: string;
      description?: string;
      owner?: { display_name?: string };
      tracks?: { total?: number };
      items?: { total?: number };
      images?: Array<{ url?: string }>;
      external_urls?: { spotify?: string };
    } | null>;
  }>('/me/playlists?limit=50');
  if (!res) return null;
  if (res.status < 200 || res.status >= 300 || !res.data) {
    throw new Error('Could not load Spotify playlists right now.');
  }

  return (res.data.items || [])
    .filter((p): p is NonNullable<typeof p> => Boolean(p?.id && p.name))
    .map((p) => ({
      id: p.id as string,
      name: stripHtml(p.name).slice(0, 120),
      description: stripHtml(p.description).slice(0, 240),
      ownerName: stripHtml(p.owner?.display_name) || 'Spotify',
      trackCount: p.items?.total ?? p.tracks?.total ?? 0,
      imageUrl: sanitizeSafeHttpUrl(p.images?.[0]?.url),
      externalUrl: sanitizeSafeHttpUrl(p.external_urls?.spotify),
    }));
}

export async function getSpotifyPlaylistTracks(playlistId: string): Promise<SpotifyPlaylistTrack[] | null> {
  if (!/^[a-zA-Z0-9]{1,64}$/.test(playlistId)) return [];
  const res = await api<RawPlaylistItems>(`/playlists/${playlistId}/items?limit=50&additional_types=track`);
  if (!res) return null;
  if (res.status === 403 || res.status === 404) {
    throw new Error(SPOTIFY_NOT_OWNED_MESSAGE);
  }
  if (res.status < 200 || res.status >= 300 || !res.data) {
    throw new Error('Could not load playlist tracks from Spotify.');
  }
  return parseSpotifyPlaylistItems(res.data);
}
