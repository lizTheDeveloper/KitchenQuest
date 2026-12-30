import { expect, test } from 'vitest';
import { cacheName, precache, routeFor, staleCaches } from './sw-routes';

// The game is served at /kitchen-quest/ on a host it shares with other games: the worker's scope is that path.
const BASE = '/kitchen-quest/';
test.each([
  ['POST', 'https://kq.test/kitchen-quest/api/auth/verify', 'cors', 'passthrough'],
  ['GET', 'https://fonts.example/x.css', 'no-cors', 'passthrough'],
  ['GET', 'https://kq.test/kitchen-quest/api/me', 'cors', 'network-only'],
  ['GET', 'https://kq.test/kitchen-quest/auth/verify?token=abc', 'navigate', 'network-only'],
  ['GET', 'https://kq.test/kitchen-quest/auth/verify/', 'navigate', 'network-only'],
  ['GET', 'https://kq.test/kitchen-quest/', 'navigate', 'shell'],
  // A classroom link never falls back to the cached normal page.
  ['GET', 'https://kq.test/kitchen-quest/?mode=classroom', 'navigate', 'network-only'],
  ['GET', 'https://kq.test/kitchen-quest/?x=1&KIDS=true', 'navigate', 'network-only'],
  ['GET', 'https://kq.test/kitchen-quest/?utm_source=mode', 'navigate', 'shell'],
  ['GET', 'https://kq.test/kitchen-quest/assets/index-abc.js', 'cors', 'precache'],
  // Not in the brief's table: the bare prefixes are never cached either.
  ['GET', 'https://kq.test/kitchen-quest/api', 'cors', 'network-only'],
  ['GET', 'https://kq.test/kitchen-quest/auth', 'navigate', 'network-only'],
  ['GET', 'https://kq.test/kitchen-quest/apiary.png', 'no-cors', 'precache'],
  // Other games on the same host are never the worker's business, whatever their path.
  ['GET', 'https://kq.test/', 'navigate', 'passthrough'],
  ['GET', 'https://kq.test/precursors/', 'navigate', 'passthrough'],
  ['GET', 'https://kq.test/api/auth/session', 'cors', 'passthrough'],
  ['GET', 'https://kq.test/grocery-pod/app.js', 'cors', 'passthrough'],
  ['GET', 'https://kq.test/kitchen-questx/a.js', 'cors', 'passthrough'],
])('%s %s → %s', (method, url, mode, want) => expect(routeFor({ method, url, mode }, 'https://kq.test', BASE)).toBe(want));

test('cacheName', () => expect(cacheName('abc123')).toBe('kq-shell-abc123'));

test('staleCaches keeps only current kq caches', () =>
  expect(staleCaches(['kq-shell-a', 'kq-shell-b', 'other'], 'kq-shell-b')).toEqual(['kq-shell-a']));

test('precache bypasses the HTTP cache: every request uses cache mode reload', async () => {
  const added: Request[] = [];
  await precache({ addAll: (reqs: RequestInfo[]) => { added.push(...(reqs as Request[])); return Promise.resolve(); } }, ['/kitchen-quest/index.html', '/kitchen-quest/assets/a.js'], 'https://kq.test');
  expect(added.map((r) => [r.url, r.cache])).toEqual([['https://kq.test/kitchen-quest/index.html', 'reload'], ['https://kq.test/kitchen-quest/assets/a.js', 'reload']]);
});
