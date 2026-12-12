import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;
const EXCHANGE_CODE_TTL_MS = 60 * 1000; // 60 seconds single-use exchange code

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
  openerOrigin?: string;
}

interface PendingExchangeEntry {
  sessionId: string;
  expiresAt: number;
}

export interface SpotifyProfileSummary {
  displayName: string;
  avatarUrl: string | null;
  product: string | null;
}

export interface SessionEntry {
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: number;
  scope: string;
  profile?: SpotifyProfileSummary;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
  __oauthSessions?: Map<string, SessionEntry>;
  __oauthExchangeCodes?: Map<string, PendingExchangeEntry>;
};

const pendingStates = (globalStore.__oauthPendingStates ??= new Map());
const sessions = (globalStore.__oauthSessions ??= new Map());
const exchangeCodes = (globalStore.__oauthExchangeCodes ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function getAllowedAppOrigins(): string[] {
  const raw = process.env['ALLOWED_APP_ORIGINS'] || '';
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      try {
        return [new URL(entry).origin];
      } catch {
        return [];
      }
    });
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    const parsedOrigin = new URL(originHeader).origin;
    if (parsedOrigin === getExpectedOrigin()) return true;
    return getAllowedAppOrigins().includes(parsedOrigin);
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(openerOrigin?: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const safeOpenerOrigin =
    openerOrigin && isAllowedRequestOrigin(openerOrigin) ? new URL(openerOrigin).origin : undefined;

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
    openerOrigin: safeOpenerOrigin,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: boolean; openerOrigin?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const match =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return { valid: match, openerOrigin: entry.openerOrigin };
}

export function createSessionExchangeCode(sessionId: string): string {
  const now = Date.now();
  for (const [k, v] of exchangeCodes.entries()) {
    if (v.expiresAt <= now) exchangeCodes.delete(k);
  }
  const code = crypto.randomBytes(32).toString('hex');
  exchangeCodes.set(code, { sessionId, expiresAt: now + EXCHANGE_CODE_TTL_MS });
  return code;
}

export function consumeSessionExchangeCode(code: string | undefined): string | null {
  if (!code) return null;
  const entry = exchangeCodes.get(code);
  if (!entry) return null;
  exchangeCodes.delete(code);
  if (entry.expiresAt <= Date.now()) return null;
  return entry.sessionId;
}

export function saveSpotifySession(
  sessionId: string,
  data: {
    accessToken: string;
    refreshToken?: string | null;
    expiresInSeconds?: number;
    scope?: string;
    profile?: SpotifyProfileSummary;
  },
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const existing = sessions.get(sessionId);
  const ttlMs = Math.max(60, data.expiresInSeconds || 3600) * 1000;

  sessions.set(sessionId, {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? existing?.refreshToken ?? null,
    tokenExpiresAt: now + ttlMs,
    scope: data.scope ?? existing?.scope ?? '',
    profile: data.profile ?? existing?.profile,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSpotifySession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSpotifySession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  scriptNonce?: string,
  targetOrigin?: string,
  exchangeCode?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', ...(exchangeCode ? { exchangeCode } : {}) }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeTargetOriginJson = JSON.stringify(targetOrigin || '').replace(/</g, '\\u003c');
  const statusText = success
    ? 'Spotify connected. Returning to DriveCast Audio...'
    : 'Spotify connection failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Spotify OAuth Callback</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #0A0F1A; color: #E2E8F0; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      p { max-width: 360px; font-size: 14px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <script${scriptNonce ? ` nonce="${scriptNonce.replace(/[^A-Za-z0-9+/=]/g, '')}"` : ''}>
      (function () {
        var msg = ${safeJson};
        var targetOrigin = ${safeTargetOriginJson} || window.location.origin;
        if (window.opener) {
          window.opener.postMessage(msg, targetOrigin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
