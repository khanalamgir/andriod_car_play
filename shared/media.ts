// Pure parsing helpers shared by the Express server and the Android app.
// The app runs them on-device (fetching with native HTTP), so YouTube search,
// YouTube links and podcast feeds work in the APK without any server.
export function stripHtml(input: unknown): string {
  if (typeof input !== 'string') {
    if (typeof input === 'number') return String(input);
    return '';
  }
  return input
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseDurationToSeconds(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const parts = trimmed.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

export function sanitizeSafeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const allowedHosts = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtu.be',
  ]);
  if (!allowedHosts.has(host)) {
    return null;
  }

  let candidate = '';
  if (host === 'youtu.be') {
    candidate = parsed.pathname.replace(/^\//, '').split('/')[0] || '';
  } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/live/')) {
    candidate = parsed.pathname.split('/')[2] || '';
  } else if (parsed.pathname.startsWith('/embed/')) {
    candidate = parsed.pathname.split('/')[2] || '';
  } else {
    candidate = parsed.searchParams.get('v') || '';
  }

  if (/^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
    return candidate;
  }
  return null;
}

export interface YouTubeSearchHit {
  videoId: string;
  title: string;
  author: string;
  durationSeconds: number;
  thumbnailUrl: string;
  publishedText: string;
}

type YtText = { simpleText?: string; runs?: Array<{ text?: string }> } | undefined;

function ytText(t: YtText): string {
  if (!t) return '';
  if (typeof t.simpleText === 'string') return t.simpleText;
  return (t.runs || []).map((r) => r?.text || '').join('');
}

interface YtAnyVideo {
  videoId?: string;
  title?: YtText;
  headline?: YtText;
  ownerText?: YtText;
  shortBylineText?: YtText;
  longBylineText?: YtText;
  lengthText?: YtText;
  publishedTimeText?: YtText;
}

/**
 * Walks any YouTube page/API JSON (desktop search, mobile search, or the
 * youtubei search API) and collects video entries in document order.
 */
export function extractYouTubeHits(data: unknown, limit = 12): YouTubeSearchHit[] {
  const results: YouTubeSearchHit[] = [];
  const seen = new Set<string>();
  const stack: unknown[] = [data];
  let visited = 0;
  // Iterative depth-first walk, preserving order; bounded for safety.
  while (stack.length && results.length < limit && visited < 400_000) {
    const node = stack.pop();
    visited++;
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
      continue;
    }
    const obj = node as Record<string, unknown>;
    const v = (obj.videoRenderer || obj.videoWithContextRenderer || obj.compactVideoRenderer) as
      | YtAnyVideo
      | undefined;
    if (v && typeof v === 'object') {
      const id = v.videoId;
      if (typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id) && !seen.has(id)) {
        const title = stripHtml(ytText(v.title) || ytText(v.headline));
        if (title) {
          seen.add(id);
          results.push({
            videoId: id,
            title: title.slice(0, 160),
            author: (
              stripHtml(ytText(v.ownerText) || ytText(v.shortBylineText) || ytText(v.longBylineText)) ||
              'YouTube Creator'
            ).slice(0, 80),
            durationSeconds: parseDurationToSeconds(ytText(v.lengthText)),
            thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            publishedText: stripHtml(ytText(v.publishedTimeText)).slice(0, 32),
          });
        }
      }
      continue;
    }
    const keys = Object.keys(obj);
    for (let i = keys.length - 1; i >= 0; i--) stack.push(obj[keys[i]]);
  }
  return results;
}

function decodeJsString(body: string): string {
  // Single pass so an escaped backslash is never re-read as the start of another escape.
  const simple: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0' };
  return body.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\s\S])/g, (_, e: string) => {
    if (e.length === 3 && e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e.length === 5 && e[0] === 'u') return String.fromCharCode(parseInt(e.slice(1), 16));
    return simple[e] ?? e;
  });
}

/**
 * Extracts up to [limit] videos from a youtube.com or m.youtube.com results
 * page. Desktop pages embed `var ytInitialData = {...};`, mobile pages embed it
 * as an escaped string: `var ytInitialData = '\x7b...';`.
 */
export function parseYouTubeSearchHtml(html: string, limit = 12): YouTubeSearchHit[] {
  let data: unknown = null;
  const obj = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (obj) {
    try {
      data = JSON.parse(obj[1]);
    } catch {
      data = null;
    }
  }
  if (!data) {
    const str = html.match(/ytInitialData\s*=\s*'((?:[^'\\]|\\.)*)'/);
    if (str) {
      try {
        data = JSON.parse(decodeJsString(str[1]));
      } catch {
        data = null;
      }
    }
  }
  return data ? extractYouTubeHits(data, limit) : [];
}

