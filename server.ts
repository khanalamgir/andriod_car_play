import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  consumeSessionExchangeCode,
  createOAuthState,
  createSessionExchangeCode,
  deleteSpotifySession,
  getAllowedAppOrigins,
  getAppUrl,
  getExpectedOrigin,
  getRedirectUri,
  getSpotifySession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSpotifySession,
  type SpotifyProfileSummary,
} from './server/oauthHelpers.ts';
import { safeFetchExternal } from './server/netGuard.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT']) || 3000;
const MAX_RSS_BYTES = 12 * 1024 * 1024; // 12 MB max XML feed
const MAX_AUDIO_BYTES = 150 * 1024 * 1024; // 150 MB max single audio download
const FETCH_TIMEOUT_MS = 12_000;
const AUDIO_IDLE_TIMEOUT_MS = 20_000;

const ALLOWED_RSS_CONTENT_TYPES = [
  'application/rss+xml',
  'application/atom+xml',
  'application/xml',
  'text/xml',
  'text/plain',
];

const ALLOWED_AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.mp4', '.ogg', '.oga', '.wav', '.aac', '.webm', '.opus'];

// Sliding window per-IP rate limiter
interface RateEntry {
  timestamps: number[];
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const store = new Map<string, RateEntry>();

  // Periodic cleanup to keep memory bounded
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, entry] of store.entries()) {
      entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);
      if (entry.timestamps.length === 0) {
        store.delete(key);
      }
    }
  }, windowMs).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const existing = store.get(ip) || { timestamps: [] };
    existing.timestamps = existing.timestamps.filter((ts) => ts > cutoff);

    if (existing.timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment before trying again.',
      });
      return;
    }

    existing.timestamps.push(now);
    store.set(ip, existing);
    next();
  };
}

// Per-IP concurrent audio stream limiter
const activeStreamsByIp = new Map<string, number>();

function stripHtml(input: unknown): string {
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

function parseDurationToSeconds(raw: unknown): number {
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

function sanitizeSafeHttpUrl(raw: unknown): string | null {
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

function extractYouTubeVideoId(rawUrl: string): string | null {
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const isProd = process.env.NODE_ENV === 'production';

  // Defensive security headers (compatible with AI Studio iframe & YouTube embed)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (getAppUrl().startsWith('https://')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' https://www.youtube.com https://s.ytimg.com https://sdk.scdn.co https://open.spotify.com" +
          (isProd ? '' : " 'unsafe-inline'"),
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self' data:",
        "img-src 'self' data: blob: https://i.ytimg.com https://img.youtube.com https:",
        "media-src 'self' blob: https:",
        "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com https://sdk.scdn.co",
        "connect-src 'self' https://api.spotify.com https://accounts.spotify.com https://sdk.scdn.co https://apresolve.spotify.com https://*.spotify.com https://*.scdn.co wss://*.spotify.com" +
          (isProd ? '' : ' ws: wss:'),
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self' https://accounts.spotify.com",
      ].join('; ')
    );
    next();
  });

  // Origin & CORS check for /api requests (supports same-origin and explicitly allowlisted Android WebView origins)
  const extraAllowedOrigins = new Set(getAllowedAppOrigins());
  const appOrigin = getExpectedOrigin();
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        // Compare full origins (scheme + host + port). The Host header is only used
        // for same-origin dev setups; X-Forwarded-Host is client-controllable and is
        // deliberately ignored.
        const isExtraAllowed = extraAllowedOrigins.has(parsedOrigin.origin);
        const isAppOrigin = parsedOrigin.origin === appOrigin;
        const isSameHost = !!req.headers.host && parsedOrigin.host === req.headers.host && !isProd;

        if (!isAppOrigin && !isSameHost && !isExtraAllowed) {
          res.status(403).json({ error: 'Cross-origin API requests are not permitted.' });
          return;
        }

        if (isExtraAllowed) {
          res.setHeader('Access-Control-Allow-Origin', parsedOrigin.origin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          if (req.method === 'OPTIONS') {
            res.status(204).end();
            return;
          }
        }
      } catch {
        res.status(403).json({ error: 'Invalid request origin.' });
        return;
      }
    } else if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['sec-fetch-site'] === 'cross-site') {
      res.status(403).json({ error: 'Cross-origin API requests are not permitted.' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());

  const rssLimiter = createRateLimiter(20, 60_000);
  const ytLimiter = createRateLimiter(30, 60_000);
  const audioLimiter = createRateLimiter(15, 60_000);
  const authLimiter = createRateLimiter(25, 60_000);
  const spotifyLimiter = createRateLimiter(45, 60_000);

  const isHttpsApp = getAppUrl().startsWith('https://');

  const BASE_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: isHttpsApp,
    sameSite: (isHttpsApp ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };

  const STATE_COOKIE_BASE = {
    httpOnly: true,
    secure: isHttpsApp,
    sameSite: (isHttpsApp ? 'none' : 'lax') as 'none' | 'lax',
    path: '/auth/callback',
  };

  // The OAuth popup page carries one inline script; allow exactly that script via a nonce.
  function oauthCallbackHtml(
    res: Response,
    success: boolean,
    errorMessage?: string,
    targetOrigin?: string,
    exchangeCode?: string
  ): string {
    const nonce = crypto.randomBytes(16).toString('base64');
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`
    );
    return renderOAuthCallbackHtml(success, errorMessage, nonce, targetOrigin, exchangeCode);
  }

  function resolveSessionId(req: Request): string | undefined {
    const cookieSid = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof cookieSid === 'string' && cookieSid) return cookieSid;
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
      const token = auth.slice(7).trim();
      if (/^[a-f0-9]{64}$/.test(token)) return token;
    }
    return undefined;
  }

  const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
  const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
  const SPOTIFY_SCOPE = [
    'playlist-read-private',
    'playlist-read-collaborative',
    'user-read-private',
    'user-read-email',
    'streaming',
    'user-read-playback-state',
    'user-modify-playback-state',
  ].join(' ');

  async function fetchSpotifyProfile(accessToken: string): Promise<SpotifyProfileSummary | undefined> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const resp = await fetch('https://api.spotify.com/v1/me', {
        signal: controller.signal,
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      clearTimeout(timer);
      if (!resp.ok) return undefined;
      const data = (await resp.json()) as {
        display_name?: string;
        id?: string;
        product?: string;
        images?: Array<{ url?: string }>;
      };
      const avatar = sanitizeSafeHttpUrl(data.images?.[0]?.url);
      return {
        displayName: stripHtml(data.display_name || data.id || 'Spotify Listener').slice(0, 80),
        avatarUrl: avatar,
        product: typeof data.product === 'string' ? data.product : null,
      };
    } catch {
      clearTimeout(timer);
      return undefined;
    }
  }

  async function refreshSpotifyAccessToken(sessionId: string): Promise<string | null> {
    const session = getSpotifySession(sessionId);
    if (!session || !session.refreshToken) {
      return null;
    }

    const clientId = process.env['SPOTIFY_CLIENT_ID'] || '';
    const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'] || '';
    if (!clientId || !clientSecret) {
      return null;
    }

    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);

    try {
      const resp = await fetch(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: session.refreshToken,
        }),
      });
      clearTimeout(timer);

      const data = (await resp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };
      if (!resp.ok || !data.access_token) {
        deleteSpotifySession(sessionId);
        return null;
      }

      saveSpotifySession(sessionId, {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || session.refreshToken,
        expiresInSeconds: data.expires_in || 3600,
        profile: session.profile,
      });
      return data.access_token;
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  async function getValidSpotifyToken(sessionId: string | undefined): Promise<string | null> {
    if (!sessionId) return null;
    const session = getSpotifySession(sessionId);
    if (!session) return null;

    if (Date.now() < session.tokenExpiresAt - 60_000) {
      return session.accessToken;
    }
    return refreshSpotifyAccessToken(sessionId);
  }

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Spotify OAuth Authorization URL + browser-bound CSRF state cookie
  app.get('/api/auth/url', authLimiter, (req, res) => {
    const clientId = process.env['SPOTIFY_CLIENT_ID'];
    const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'];
    if (!clientId || !clientSecret) {
      res.status(500).json({
        error: 'Spotify is not configured yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets.',
      });
      return;
    }

    const openerOrigin = typeof req.query['openerOrigin'] === 'string' ? req.query['openerOrigin'] : undefined;
    const { state, nonce } = createOAuthState(openerOrigin);
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    const redirectUri = getRedirectUri('/auth/callback');
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: SPOTIFY_SCOPE,
      state,
      show_dialog: 'true',
    });

    res.json({ url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`, redirectUri });
  });

  // 2. Spotify OAuth Callback (register BOTH with and without trailing slash)
  app.get(['/auth/callback', '/auth/callback/'], authLimiter, async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    const stateCheck = consumeOAuthState(state, stateNonce);
    if (error || !code || !stateCheck.valid) {
      res
        .status(400)
        .type('html')
        .send(oauthCallbackHtml(res, false, error || 'Invalid or expired OAuth state', stateCheck.openerOrigin));
      return;
    }

    const clientId = process.env['SPOTIFY_CLIENT_ID'] || '';
    const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'] || '';
    if (!clientId || !clientSecret) {
      res
        .status(500)
        .type('html')
        .send(oauthCallbackHtml(res, false, 'Spotify server credentials are missing.', stateCheck.openerOrigin));
      return;
    }

    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    try {
      const tokenResp = await fetch(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Basic ${basicAuth}`,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });
      clearTimeout(timer);

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      const profile = await fetchSpotifyProfile(tokenData.access_token);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSpotifySession(sessionId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token || null,
        expiresInSeconds: tokenData.expires_in || 3600,
        scope: tokenData.scope || SPOTIFY_SCOPE,
        profile,
      });

      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      const isCrossOriginOpener = Boolean(
        stateCheck.openerOrigin && stateCheck.openerOrigin !== appOrigin
      );
      const exchangeCode = isCrossOriginOpener ? createSessionExchangeCode(sessionId) : undefined;

      res
        .type('html')
        .send(oauthCallbackHtml(res, true, undefined, stateCheck.openerOrigin, exchangeCode));
    } catch (err) {
      clearTimeout(timer);
      console.error('Spotify OAuth callback error:', err);
      // Avoid 502/503/504: AI Studio Nginx intercepts them with warmup.html
      res
        .status(500)
        .type('html')
        .send(oauthCallbackHtml(res, false, 'Could not complete Spotify sign-in.', stateCheck.openerOrigin));
    }
  });

  // 2b. Single-use session exchange for allowlisted cross-origin Capacitor WebViews
  app.post('/api/auth/session', authLimiter, (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const sessionId = consumeSessionExchangeCode(code);
    if (!sessionId || !getSpotifySession(sessionId)) {
      res.status(400).json({ error: 'Invalid or expired exchange code.' });
      return;
    }
    res.json({ sessionToken: sessionId });
  });

  // 3. Spotify Session Status
  app.get('/api/auth/status', async (req, res) => {
    const redirectUri = getRedirectUri('/auth/callback');
    const sid = resolveSessionId(req);
    const token = await getValidSpotifyToken(sid);
    if (!token) {
      if (sid && req.cookies?.[SESSION_COOKIE_NAME]) {
        res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
      }
      res.json({
        connected: false,
        profile: null,
        redirectUri,
        hasStreamingScope: false,
        canStreamFullTracks: false,
      });
      return;
    }
    const session = getSpotifySession(sid);
    const scopes = new Set((session?.scope || '').split(/\s+/).filter(Boolean));
    const hasStreamingScope =
      scopes.has('streaming') &&
      scopes.has('user-modify-playback-state') &&
      scopes.has('user-read-playback-state');
    const canStreamFullTracks = Boolean(
      hasStreamingScope && session?.profile?.product === 'premium'
    );
    res.json({
      connected: true,
      profile: session?.profile || null,
      redirectUri,
      hasStreamingScope,
      canStreamFullTracks,
    });
  });

  // 3b. Short-lived Spotify Access Token for Web Playback SDK (authenticated session only)
  app.get('/api/auth/token', spotifyLimiter, async (req, res) => {
    const sid = resolveSessionId(req);
    const token = await getValidSpotifyToken(sid);
    const session = getSpotifySession(sid);
    if (!token || !session) {
      res.status(401).json({ error: 'Please connect your Spotify account first.' });
      return;
    }
    const scopes = new Set((session.scope || '').split(/\s+/).filter(Boolean));
    if (!scopes.has('streaming')) {
      res.status(403).json({
        error: 'Reconnect Spotify to grant streaming playback permission.',
      });
      return;
    }
    res.json({
      accessToken: token,
      expiresAt: session.tokenExpiresAt,
      product: session.profile?.product || null,
    });
  });

  // 4. Spotify Logout (strict Origin enforcement for SameSite=None cookie mutation)
  app.post('/api/auth/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin) && (isProd || !req.headers.host)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = resolveSessionId(req);
    deleteSpotifySession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // 5. Fetch Authenticated User's Spotify Playlists
  app.get('/api/spotify/playlists', spotifyLimiter, async (req, res) => {
    const sid = resolveSessionId(req);
    let token = await getValidSpotifyToken(sid);
    if (!token || !sid) {
      res.status(401).json({ error: 'Please connect your Spotify account first.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    try {
      let spResp = await fetch('https://api.spotify.com/v1/me/playlists?limit=30', {
        signal: controller.signal,
        headers: { Authorization: `Bearer ${token}` },
      });

      if (spResp.status === 401) {
        const refreshed = await refreshSpotifyAccessToken(sid);
        if (refreshed) {
          token = refreshed;
          spResp = await fetch('https://api.spotify.com/v1/me/playlists?limit=30', {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
          });
        }
      }
      clearTimeout(timer);

      if (spResp.status === 401) {
        deleteSpotifySession(sid);
        res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
        res.status(401).json({ error: 'Spotify session expired. Please reconnect.' });
        return;
      }

      if (!spResp.ok) {
        const errBody = (await spResp.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        const msg =
          spResp.status === 403
            ? errBody.error?.message ||
              'Spotify denied access. Add this Spotify email under User Management in Spotify Dashboard.'
            : errBody.error?.message || 'Could not load Spotify playlists right now.';
        res.status(spResp.status === 403 ? 403 : 502).json({ error: msg });
        return;
      }

      const data = (await spResp.json()) as {
        items?: Array<{
          id?: string;
          name?: string;
          description?: string;
          owner?: { display_name?: string };
          tracks?: { total?: number };
          images?: Array<{ url?: string }>;
          external_urls?: { spotify?: string };
        } | null>;
      };

      const playlists = (data.items || [])
        .filter((p): p is NonNullable<typeof p> => Boolean(p && p.id && /^[a-zA-Z0-9]{1,64}$/.test(p.id)))
        .map((p) => ({
          id: p.id!,
          name: stripHtml(p.name) || 'Untitled Playlist',
          description: stripHtml(p.description).slice(0, 140),
          ownerName: stripHtml(p.owner?.display_name) || 'Spotify',
          trackCount: typeof p.tracks?.total === 'number' ? p.tracks.total : 0,
          imageUrl: sanitizeSafeHttpUrl(p.images?.[0]?.url),
          externalUrl: sanitizeSafeHttpUrl(p.external_urls?.spotify),
        }));

      res.json({ playlists });
    } catch {
      clearTimeout(timer);
      res.status(502).json({ error: 'Timed out loading Spotify playlists.' });
    }
  });

  // 6. Fetch Tracks from a Specific Spotify Playlist
  app.get('/api/spotify/playlists/:playlistId/tracks', spotifyLimiter, async (req, res) => {
    const playlistId = typeof req.params['playlistId'] === 'string' ? req.params['playlistId'] : '';
    if (!/^[a-zA-Z0-9]{1,64}$/.test(playlistId)) {
      res.status(400).json({ error: 'Invalid playlist ID.' });
      return;
    }

    const sid = resolveSessionId(req);
    let token = await getValidSpotifyToken(sid);
    if (!token || !sid) {
      res.status(401).json({ error: 'Please connect your Spotify account first.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const endpoint = `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=50&fields=items(track(id,name,duration_ms,preview_url,external_urls,artists(name),album(name,images)))`;

    try {
      let spResp = await fetch(endpoint, {
        signal: controller.signal,
        headers: { Authorization: `Bearer ${token}` },
      });

      if (spResp.status === 401) {
        const refreshed = await refreshSpotifyAccessToken(sid);
        if (refreshed) {
          token = refreshed;
          spResp = await fetch(endpoint, {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
          });
        }
      }
      clearTimeout(timer);

      if (spResp.status === 401) {
        deleteSpotifySession(sid);
        res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
        res.status(401).json({ error: 'Spotify session expired. Please reconnect.' });
        return;
      }

      if (!spResp.ok) {
        const errBody = (await spResp.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        const msg =
          spResp.status === 403
            ? 'Spotify restricted access to this playlist (Spotify editorial playlists are blocked for Development Mode apps).'
            : errBody.error?.message || 'Could not load playlist tracks from Spotify.';
        res.status(spResp.status === 403 ? 403 : 502).json({ error: msg });
        return;
      }

      const data = (await spResp.json()) as {
        items?: Array<{
          track?: {
            id?: string;
            name?: string;
            duration_ms?: number;
            preview_url?: string | null;
            external_urls?: { spotify?: string };
            artists?: Array<{ name?: string }>;
            album?: { name?: string; images?: Array<{ url?: string }> };
          } | null;
        }>;
      };

      const tracks = (data.items || [])
        .map((item, idx) => {
          const t = item?.track;
          if (!t || !t.id || !t.name) return null;
          if (!/^[a-zA-Z0-9]{1,64}$/.test(t.id)) return null;

          const artistNames = (t.artists || [])
            .map((a) => stripHtml(a.name))
            .filter(Boolean)
            .join(', ');

          return {
            id: t.id,
            title: stripHtml(t.name).slice(0, 160) || `Track ${idx + 1}`,
            artist: artistNames.slice(0, 120) || 'Spotify Artist',
            album: stripHtml(t.album?.name).slice(0, 120) || 'Spotify Playlist',
            durationSeconds:
              typeof t.duration_ms === 'number' && Number.isFinite(t.duration_ms)
                ? Math.round(t.duration_ms / 1000)
                : 0,
            artworkUrl: sanitizeSafeHttpUrl(t.album?.images?.[0]?.url),
            previewUrl: sanitizeSafeHttpUrl(t.preview_url),
            spotifyUrl: sanitizeSafeHttpUrl(t.external_urls?.spotify),
          };
        })
        .filter(Boolean);

      res.json({ tracks });
    } catch {
      clearTimeout(timer);
      res.status(502).json({ error: 'Timed out loading playlist tracks.' });
    }
  });

  // Hardened Podcast RSS XML parser
  app.post('/api/rss/parse', rssLimiter, async (req, res) => {
    const feedUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!feedUrl) {
      res.status(400).json({ error: 'Please provide a podcast RSS feed URL.' });
      return;
    }

    try {
      const { response } = await safeFetchExternal(feedUrl, {
        timeoutMs: FETCH_TIMEOUT_MS,
        acceptHeader: 'application/rss+xml, application/xml, text/xml;q=0.9',
      });

      if (!response.ok) {
        res.status(502).json({ error: `Feed server responded with status ${response.status}.` });
        return;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType && !ALLOWED_RSS_CONTENT_TYPES.some((allowed) => contentType.includes(allowed))) {
        res.status(415).json({ error: 'The provided URL did not return an RSS or XML feed.' });
        return;
      }

      const contentLength = Number.parseInt(response.headers.get('content-length') || '0', 10);
      if (contentLength > MAX_RSS_BYTES) {
        res.status(413).json({ error: 'Podcast feed exceeds the 12 MB safety limit.' });
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        res.status(502).json({ error: 'Empty response from podcast feed.' });
        return;
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_RSS_BYTES) {
          await reader.cancel();
          res.status(413).json({ error: 'Podcast feed exceeds the 12 MB safety limit.' });
          return;
        }
        chunks.push(value);
      }

      const xmlText = Buffer.concat(chunks).toString('utf8');

      // Block DOCTYPE / ENTITY declarations to prevent XML entity bombs
      if (/<!DOCTYPE|<!ENTITY/i.test(xmlText.slice(0, 4096))) {
        res.status(400).json({ error: 'Feed contains unsupported XML entity declarations.' });
        return;
      }

      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        processEntities: false,
        trimValues: true,
      });

      const doc = parser.parse(xmlText);
      const channel = doc?.rss?.channel;
      if (!channel) {
        res.status(422).json({ error: 'Could not locate an RSS podcast channel in this feed.' });
        return;
      }

      const showTitle = stripHtml(channel.title) || 'Untitled Podcast';
      const showAuthor = stripHtml(channel['itunes:author'] || channel.author || showTitle);
      const showImage =
        sanitizeSafeHttpUrl(channel['itunes:image']?.['@_href']) ||
        sanitizeSafeHttpUrl(channel.image?.url) ||
        null;

      const rawItems = Array.isArray(channel.item) ? channel.item : channel.item ? [channel.item] : [];
      const episodes = rawItems
        .slice(0, 30)
        .map((item: Record<string, unknown>, idx: number) => {
          const enclosure = item.enclosure as Record<string, unknown> | undefined;
          const rawAudioUrl = enclosure?.['@_url'];
          const audioUrl = sanitizeSafeHttpUrl(rawAudioUrl);
          if (!audioUrl) return null;

          const itemImage =
            sanitizeSafeHttpUrl((item['itunes:image'] as Record<string, unknown> | undefined)?.['@_href']) ||
            showImage;

          const guidRaw =
            typeof item.guid === 'string'
              ? item.guid
              : (item.guid as Record<string, unknown> | undefined)?.['#text'];

          return {
            id: `rss-${Buffer.from(`${guidRaw || audioUrl}-${idx}`).toString('base64url').slice(0, 18)}`,
            title: stripHtml(item.title) || `Episode ${idx + 1}`,
            author: stripHtml(item['itunes:author']) || showAuthor,
            showTitle,
            description: stripHtml(item.description || item['itunes:summary']).slice(0, 240),
            audioUrl,
            artworkUrl: itemImage,
            durationSeconds: parseDurationToSeconds(item['itunes:duration']),
            publishedAt: stripHtml(item.pubDate).slice(0, 32),
            byteLengthEstimate: Number.parseInt(String(enclosure?.['@_length'] || '0'), 10) || 0,
          };
        })
        .filter(Boolean);

      res.json({
        showTitle,
        showAuthor,
        artworkUrl: showImage,
        episodes,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch podcast feed.';
      res.status(400).json({ error: message });
    }
  });

  // Hardened YouTube oEmbed Metadata Resolver
  app.post('/api/youtube/resolve', ytLimiter, async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const videoId = extractYouTubeVideoId(rawUrl);

    if (!videoId) {
      res.status(400).json({
        error: 'Please enter a valid youtube.com or youtu.be video link.',
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);

    try {
      const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const oembedEndpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
      const ytResponse = await fetch(oembedEndpoint, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);

      if (!ytResponse.ok) {
        res.status(404).json({ error: 'Could not resolve metadata for that YouTube video.' });
        return;
      }

      const payload = (await ytResponse.json()) as Record<string, unknown>;
      const rawThumb = typeof payload.thumbnail_url === 'string' ? payload.thumbnail_url : '';
      let thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      try {
        const tUrl = new URL(rawThumb);
        if (tUrl.protocol === 'https:' && (tUrl.hostname === 'i.ytimg.com' || tUrl.hostname === 'img.youtube.com')) {
          thumbnailUrl = tUrl.toString();
        }
      } catch {
        // fallback already set
      }

      res.json({
        videoId,
        title: stripHtml(payload.title) || `YouTube Video (${videoId})`,
        author: stripHtml(payload.author_name) || 'YouTube Creator',
        thumbnailUrl,
        canonicalUrl,
      });
    } catch {
      clearTimeout(timer);
      res.status(502).json({ error: 'Timed out while resolving YouTube metadata.' });
    }
  });

  // Hardened In-App YouTube Search (for audiobooks & driving listening)
  app.post('/api/youtube/search', ytLimiter, async (req, res) => {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query : '';
    const cleanQuery = rawQuery.replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim();

    if (!cleanQuery || cleanQuery.length > 120) {
      res.status(400).json({ error: 'Please enter a search query between 1 and 120 characters.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const MAX_YT_HTML_BYTES = 3 * 1024 * 1024;

    try {
      const target = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery)}`;
      const ytRes = await fetch(target, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      clearTimeout(timer);

      if (!ytRes.ok || !ytRes.body) {
        res.status(502).json({ error: 'Unable to reach YouTube search right now.' });
        return;
      }

      const reader = ytRes.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_YT_HTML_BYTES) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }

      const html = Buffer.concat(chunks).toString('utf8');
      const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
      if (!match) {
        res.json({ results: [] });
        return;
      }

      const data = JSON.parse(match[1]) as {
        contents?: {
          twoColumnSearchResultsRenderer?: {
            primaryContents?: {
              sectionListRenderer?: {
                contents?: Array<{
                  itemSectionRenderer?: {
                    contents?: Array<{
                      videoRenderer?: {
                        videoId?: string;
                        title?: { runs?: Array<{ text?: string }> };
                        ownerText?: { runs?: Array<{ text?: string }> };
                        lengthText?: { simpleText?: string };
                        publishedTimeText?: { simpleText?: string };
                      };
                    }>;
                  };
                }>;
              };
            };
          };
        };
      };

      const sections =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

      const results: Array<{
        videoId: string;
        title: string;
        author: string;
        durationSeconds: number;
        thumbnailUrl: string;
        publishedText: string;
      }> = [];

      const seen = new Set<string>();

      for (const sec of sections) {
        const items = sec?.itemSectionRenderer?.contents || [];
        for (const item of items) {
          const v = item?.videoRenderer;
          if (!v || typeof v.videoId !== 'string') continue;
          if (!/^[a-zA-Z0-9_-]{11}$/.test(v.videoId)) continue;
          if (seen.has(v.videoId)) continue;
          seen.add(v.videoId);

          const title = stripHtml(v.title?.runs?.map((r) => r.text || '').join('') || '');
          if (!title) continue;

          const author = stripHtml(v.ownerText?.runs?.[0]?.text || '') || 'YouTube Creator';
          const durationSeconds = parseDurationToSeconds(v.lengthText?.simpleText || '');
          const publishedText = stripHtml(v.publishedTimeText?.simpleText || '').slice(0, 32);

          results.push({
            videoId: v.videoId,
            title: title.slice(0, 160),
            author: author.slice(0, 80),
            durationSeconds,
            thumbnailUrl: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            publishedText,
          });

          if (results.length >= 12) break;
        }
        if (results.length >= 12) break;
      }

      res.json({ results });
    } catch {
      clearTimeout(timer);
      res.status(502).json({ error: 'YouTube search timed out. Please try again.' });
    }
  });

  // Hardened Audio Download Proxy (for CORS-blocked podcast enclosures)
  app.get('/api/audio/proxy', audioLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing audio URL.' });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const currentStreams = activeStreamsByIp.get(ip) || 0;
    if (currentStreams >= 3) {
      res.status(429).json({ error: 'Too many simultaneous downloads. Please wait for one to finish.' });
      return;
    }
    activeStreamsByIp.set(ip, currentStreams + 1);

    const releaseStream = () => {
      const count = activeStreamsByIp.get(ip) || 1;
      if (count <= 1) activeStreamsByIp.delete(ip);
      else activeStreamsByIp.set(ip, count - 1);
    };

    try {
      const { response, finalUrl } = await safeFetchExternal(rawUrl, {
        timeoutMs: FETCH_TIMEOUT_MS,
        acceptHeader: 'audio/*, application/ogg;q=0.9',
      });

      if (!response.ok) {
        releaseStream();
        res.status(502).json({ error: `Audio host returned status ${response.status}.` });
        return;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const pathnameLower = finalUrl.pathname.toLowerCase();
      const hasAudioExt = ALLOWED_AUDIO_EXTENSIONS.some((ext) => pathnameLower.endsWith(ext));
      const isAudioMime =
        contentType.startsWith('audio/') ||
        contentType.includes('application/ogg') ||
        (contentType.includes('application/octet-stream') && hasAudioExt) ||
        (!contentType && hasAudioExt);

      if (!isAudioMime) {
        releaseStream();
        res.status(415).json({ error: 'Remote file is not a supported audio stream.' });
        return;
      }

      const declaredLength = Number.parseInt(response.headers.get('content-length') || '0', 10);
      if (declaredLength > MAX_AUDIO_BYTES) {
        releaseStream();
        res.status(413).json({ error: 'Audio file exceeds the 150 MB download limit.' });
        return;
      }

      if (!response.body) {
        releaseStream();
        res.status(502).json({ error: 'Audio stream returned an empty body.' });
        return;
      }

      res.setHeader('Content-Type', contentType || 'audio/mpeg');
      if (declaredLength > 0) {
        res.setHeader('Content-Length', String(declaredLength));
      }
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'no-store');

      const reader = response.body.getReader();
      let streamedBytes = 0;
      let aborted = false;

      req.on('close', () => {
        aborted = true;
        void reader.cancel();
      });

      let idleTimer = setTimeout(() => {
        aborted = true;
        void reader.cancel();
      }, AUDIO_IDLE_TIMEOUT_MS);

      try {
        while (!aborted) {
          const { done, value } = await reader.read();
          clearTimeout(idleTimer);
          if (done) break;

          streamedBytes += value.byteLength;
          if (streamedBytes > MAX_AUDIO_BYTES) {
            await reader.cancel();
            if (!res.headersSent) {
              res.status(413).json({ error: 'Audio stream exceeded 150 MB limit.' });
            } else {
              res.destroy();
            }
            return;
          }

          const ok = res.write(Buffer.from(value));
          if (!ok) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }

          idleTimer = setTimeout(() => {
            aborted = true;
            void reader.cancel();
          }, AUDIO_IDLE_TIMEOUT_MS);
        }

        clearTimeout(idleTimer);
        if (!res.writableEnded) {
          res.end();
        }
      } finally {
        clearTimeout(idleTimer);
        releaseStream();
      }
    } catch (err) {
      releaseStream();
      if (!res.headersSent) {
        const message = err instanceof Error ? err.message : 'Unable to download audio stream.';
        res.status(400).json({ error: message });
      } else {
        res.destroy();
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    // Loaded only in development so production start-up stays light.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    // Hashed build assets are immutable; index.html must always revalidate.
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y', index: false })
    );
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DriveCast Audio server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
