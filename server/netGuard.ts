// Outbound-request guard for user-supplied URLs (podcast feeds, audio enclosures).
// Blocks private/reserved targets, non-standard ports, credentials in URLs and
// DNS-rebinding (addresses are re-checked at connect time by pinnedAgent).
import dns from 'node:dns/promises';
import dnsCb from 'node:dns';
import net from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

const FETCH_TIMEOUT_MS = 12_000;
const AUDIO_IDLE_TIMEOUT_MS = 20_000;

export function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 88 && parts[2] === 99) return true; // 192.88.99.0/24 6to4 relay
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved 224.0.0.0+
  return false;
}

const BLOCKED_V6 = new net.BlockList();
for (const [prefix, len] of [
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['::', 96], // IPv4-compatible (deprecated)
  ['64:ff9b:1::', 48], // local-use NAT64
  ['100::', 64], // discard-only
  ['2001::', 23], // IETF protocol assignments (Teredo, ORCHID, ...)
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4 (can embed private IPv4)
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['fec0::', 10], // site-local (deprecated)
  ['ff00::', 8], // multicast
] as const) {
  BLOCKED_V6.addSubnet(prefix, len, 'ipv6');
}

function expandIPv6(ip: string): number[] | null {
  let addr = ip;
  const dotted = addr.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const o = dotted[1].split('.').map(Number);
    addr = addr.slice(0, -dotted[1].length) + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16);
  }
  const [head, tail] = addr.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail !== '' ? tail.split(':') : [];
  const fill = addr.includes('::') ? 8 - h.length - t.length : 0;
  const parts = [...h, ...Array(Math.max(0, fill)).fill('0'), ...t].map((x) => Number.parseInt(x, 16));
  return parts.length === 8 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? parts : null;
}

function embeddedIPv4(ip: string): string | null {
  const p = expandIPv6(ip);
  if (!p) return null;
  const isMapped = p.slice(0, 5).every((x) => x === 0) && p[5] === 0xffff;
  const isNat64 = p[0] === 0x64 && p[1] === 0xff9b && p.slice(2, 6).every((x) => x === 0);
  if (!isMapped && !isNat64) return null;
  return [p[6] >> 8, p[6] & 0xff, p[7] >> 8, p[7] & 0xff].join('.');
}

export function isPrivateOrReservedIP(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    return isPrivateOrReservedIPv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (BLOCKED_V6.check(normalized, 'ipv6')) return true;
    // IPv4-mapped (::ffff:0:0/96) and NAT64 (64:ff9b::/96): judge by the embedded IPv4
    const embedded = embeddedIPv4(normalized);
    if (embedded) return isPrivateOrReservedIPv4(embedded);
    return false;
  }
  return true;
}

export async function validatePublicUrl(rawUrl: string): Promise<URL> {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2048) {
    throw new Error('Invalid URL length.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Malformed URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS links are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not allowed.');
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('Only standard web ports (80/443) are permitted.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Local and internal hostnames are blocked.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIP(host)) {
      throw new Error('Private or reserved IP targets are blocked.');
    }
    return parsed;
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('Could not resolve target hostname.');
  }

  if (!resolved || resolved.length === 0) {
    throw new Error('Target hostname returned no addresses.');
  }

  for (const record of resolved) {
    if (isPrivateOrReservedIP(record.address)) {
      throw new Error('Target resolves to a restricted network address.');
    }
  }

  return parsed;
}

// Every outbound connection made for user-supplied URLs goes through this agent.
// Its lookup re-validates the resolved addresses at connect time, so a hostname that
// passed validatePublicUrl() cannot be re-pointed at an internal address afterwards
// (DNS rebinding).
export const pinnedAgent = new Agent({
  connect: {
    lookup(hostname, options, callback) {
      dnsCb.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
        if (err) return callback(err, '', 0);
        const list = addresses as Array<{ address: string; family: number }>;
        if (!list.length || list.some((a) => isPrivateOrReservedIP(a.address))) {
          return callback(new Error('Target resolves to a restricted network address.'), '', 0);
        }
        if ((options as { all?: boolean }).all) {
          return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
        }
        callback(null, list[0].address, list[0].family);
      });
    },
  },
  connectTimeout: 10_000,
  headersTimeout: 15_000,
  bodyTimeout: AUDIO_IDLE_TIMEOUT_MS,
});

export async function safeFetchExternal(
  rawUrl: string,
  options: { timeoutMs?: number; acceptHeader?: string } = {}
): Promise<{ response: Awaited<ReturnType<typeof undiciFetch>>; finalUrl: URL }> {
  let currentUrl = await validatePublicUrl(rawUrl);
  const maxRedirects = 3;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? FETCH_TIMEOUT_MS);

    try {
      const response = await undiciFetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        dispatcher: pinnedAgent,
        signal: controller.signal,
        headers: {
          'User-Agent': 'DriveCastAudio/1.0 (+https://drivecast.app)',
          ...(options.acceptHeader ? { Accept: options.acceptHeader } : {}),
        },
      });

      clearTimeout(timer);

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        void response.body?.cancel().catch(() => {});
        if (!location) {
          throw new Error('Redirect response missing Location header.');
        }
        if (hop === maxRedirects) {
          throw new Error('Too many redirects.');
        }
        const nextResolved = new URL(location, currentUrl).toString();
        currentUrl = await validatePublicUrl(nextResolved);
        continue;
      }

      return { response, finalUrl: currentUrl };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  throw new Error('Exceeded maximum redirect limit.');
}

