import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import dnsCb from 'node:dns';
import { fetch as undiciFetch } from 'undici';
import {
  isPrivateOrReservedIP,
  pinnedAgent,
  validatePublicUrl,
} from '../server/netGuard.ts';

test('blocks private, reserved and translated addresses', () => {
  for (const ip of [
    '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1',
    '0.0.0.0', '192.0.2.5', '198.51.100.7', '203.0.113.9', '192.88.99.1', '224.0.0.1',
    '::1', '::', 'fd00::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '64:ff9b::a00:1', '64:ff9b::10.0.0.1', '2002:7f00:1::1', '2001:db8::1', '::127.0.0.1',
  ]) {
    assert.equal(isPrivateOrReservedIP(ip), true, ip);
  }
});

test('allows public addresses', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '151.101.1.69', '2606:4700:4700::1111', '64:ff9b::808:808']) {
    assert.equal(isPrivateOrReservedIP(ip), false, ip);
  }
});

test('rejects unsafe URLs before any request', async () => {
  for (const url of [
    'file:///etc/passwd',
    'http://localhost/',
    'http://127.0.0.1/',
    'http://[::1]/',
    'http://user:pw@example.com/',
    'http://example.com:8080/',
    'http://metadata.google.internal/',
    'http://169.254.169.254/latest/meta-data/',
    'http://0x7f000001/',
  ]) {
    await assert.rejects(validatePublicUrl(url), Error, url);
  }
});

test('pinned agent refuses a hostname that resolves to loopback (DNS rebinding)', async () => {
  const server = http.createServer((_req, res) => res.end('internal secret'));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;

  const realLookup = dnsCb.lookup;
  // Simulate an attacker-controlled DNS name that now points at 127.0.0.1
  (dnsCb as unknown as { lookup: unknown }).lookup = (
    _host: string,
    opts: unknown,
    cb: (e: null, a: Array<{ address: string; family: number }>) => void
  ) => cb(null, [{ address: '127.0.0.1', family: 4 }]);

  try {
    await assert.rejects(
      undiciFetch(`http://rebind.example:${port}/`, { dispatcher: pinnedAgent }),
      (err: Error & { cause?: Error }) => /restricted network address/.test(String(err.cause?.message ?? err.message))
    );
  } finally {
    (dnsCb as unknown as { lookup: unknown }).lookup = realLookup;
    server.close();
  }
});
