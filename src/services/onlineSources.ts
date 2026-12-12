// Online sources (YouTube, podcasts, remote audio) for both builds:
//  - Android app: fetches directly with Capacitor's native HTTP client, which
//    is not subject to browser CORS, and parses on-device. No server needed.
//  - Web: goes through the Express server (/api/...), which does the fetching.

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  extractYouTubeHits,
  extractYouTubeVideoId,
  parseYouTubeSearchHtml,
  stripHtml,
  type YouTubeSearchHit,
} from '../../shared/media';
import type { PodcastFeed } from '../../shared/rss';
import { apiUrl } from '../utils/apiUrl';

export const isNativeApp = Capacitor.isNativePlatform();

const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
// Desktop UA for youtube.com: a mobile UA is redirected to m.youtube.com,
// whose page layout differs.
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const YT_CONSENT_COOKIE = 'CONSENT=YES+cb; SOCS=CAI';
const MAX_RSS_BYTES = 12 * 1024 * 1024;

function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

async function nativeGetText(url: string, headers: Record<string, string> = {}): Promise<string> {
  const res = await CapacitorHttp.get({
    url,
    headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'en-US,en;q=0.9', ...headers },
    responseType: 'text',
    connectTimeout: 10_000,
    readTimeout: 15_000,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`The server responded with status ${res.status}.`);
  }
  return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Request failed.');
  return data as T;
}

export async function searchYouTube(query: string): Promise<YouTubeSearchHit[]> {
  const clean = query.replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean || clean.length > 120) throw new Error('Please enter a search between 1 and 120 characters.');

  if (!isNativeApp) {
    const data = await postJson<{ results?: YouTubeSearchHit[] }>('/api/youtube/search', { query: clean });
    return Array.isArray(data.results) ? data.results : [];
  }

  // 1) YouTube's own JSON search endpoint (what youtube.com itself calls).
  let firstError: unknown = null;
  try {
    const res = await CapacitorHttp.post({
      url: 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': DESKTOP_UA,
        'Accept-Language': 'en-US,en;q=0.9',
        Origin: 'https://www.youtube.com',
        Cookie: YT_CONSENT_COOKIE,
        'X-YouTube-Client-Name': '1',
        'X-YouTube-Client-Version': '2.20241126.01.00',
      },
      data: {
        context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'US' } },
        query: clean,
        params: 'EgIQAQ%3D%3D', // videos only
      },
      responseType: 'json',
      connectTimeout: 10_000,
      readTimeout: 15_000,
    });
    if (res.status >= 200 && res.status < 300) {
      const body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
      const hits = extractYouTubeHits(body, 12);
      if (hits.length) return hits;
    } else {
      firstError = new Error(`YouTube responded with status ${res.status}.`);
    }
  } catch (err) {
    firstError = err;
  }

  // 2) Fallback: the desktop results page.
  try {
    const html = await nativeGetText(`https://www.youtube.com/results?search_query=${encodeURIComponent(clean)}&hl=en`, {
      'User-Agent': DESKTOP_UA,
      Cookie: YT_CONSENT_COOKIE,
    });
    return parseYouTubeSearchHtml(html.slice(0, 4 * 1024 * 1024), 12);
  } catch (err) {
    throw firstError instanceof Error ? firstError : err;
  }
}

export interface ResolvedYouTubeVideo {
  videoId: string;
  title: string;
  author: string;
  thumbnailUrl: string;
}

export async function resolveYouTubeLink(url: string): Promise<ResolvedYouTubeVideo> {
  if (!isNativeApp) return postJson<ResolvedYouTubeVideo>('/api/youtube/resolve', { url });

  const videoId = extractYouTubeVideoId(url);
  if (!videoId) throw new Error('Please enter a valid youtube.com or youtu.be video link.');

  const fallback = {
    videoId,
    title: `YouTube video (${videoId})`,
    author: 'YouTube',
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
  try {
    const text = await nativeGetText(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { Accept: 'application/json' }
    );
    const meta = JSON.parse(text) as { title?: string; author_name?: string };
    return {
      ...fallback,
      title: stripHtml(meta.title) || fallback.title,
      author: stripHtml(meta.author_name) || fallback.author,
    };
  } catch {
    // Metadata is cosmetic; the video still plays with the fallback title.
    return fallback;
  }
}

export async function loadPodcastFeed(feedUrl: string): Promise<PodcastFeed> {
  const url = feedUrl.trim();
  if (!isHttpUrl(url)) throw new Error('Please enter a podcast feed link starting with https://');
  if (!isNativeApp) return postJson<PodcastFeed>('/api/rss/parse', { url });

  const xml = await nativeGetText(url, { Accept: 'application/rss+xml, application/xml, text/xml;q=0.9' });
  if (xml.length > MAX_RSS_BYTES) throw new Error('Podcast feed exceeds the 12 MB safety limit.');
  const { parsePodcastRss } = await import('../../shared/rss');
  return parsePodcastRss(xml);
}

/** URL an <audio> element can play: direct in the app, proxied on the web. */
export function playableAudioUrl(remoteUrl: string): string {
  return isNativeApp ? remoteUrl : apiUrl(`/api/audio/proxy?url=${encodeURIComponent(remoteUrl)}`);
}

function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Downloads remote audio for the offline vault. */
export async function downloadAudio(remoteUrl: string): Promise<Blob> {
  if (!isNativeApp) {
    const res = await fetch(playableAudioUrl(remoteUrl));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error || 'Download failed.');
    }
    return res.blob();
  }

  if (!isHttpUrl(remoteUrl)) throw new Error('This episode has no downloadable audio link.');
  const res = await CapacitorHttp.get({
    url: remoteUrl,
    headers: { 'User-Agent': BROWSER_UA },
    responseType: 'blob',
    connectTimeout: 15_000,
    readTimeout: 120_000,
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`Download failed (status ${res.status}).`);
  const type = String(res.headers?.['Content-Type'] || res.headers?.['content-type'] || 'audio/mpeg');
  return typeof res.data === 'string' ? base64ToBlob(res.data, type) : (res.data as Blob);
}

export type { PodcastFeed, YouTubeSearchHit };
