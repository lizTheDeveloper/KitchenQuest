// Kitchen Quest is served at /kitchen-quest/ on play.multiversegames.ai, a host it shares with other games (same
// cookies with Path=/, localStorage, CacheStorage and service-worker scopes). Everything it puts on the origin lives
// under its path or carries its `kq` prefix (README, "The namespace"). build/base.test.ts scans the source and manifest.
import { describe, expect, test } from 'vitest';
import { API_BASE, BASE, kqScope } from './base';
import { SKIP_SW_KEY } from './pwa/register';
import { cacheName } from './pwa/sw-routes';
import { deleteDeviceData, STORE_KEY } from './state/store';

describe('the base path', () => {
  test('is /kitchen-quest/ in the app and the API client', () => {
    expect(BASE).toBe('/kitchen-quest/');
    expect(API_BASE).toBe('/kitchen-quest/api');
    expect(kqScope('https://play.multiversegames.ai')).toBe('https://play.multiversegames.ai/kitchen-quest/');
  });
});

describe('origin-shared state is namespaced', () => {
  test('storage keys start with kq. and caches with kq-', () => {
    expect(STORE_KEY.startsWith('kq.')).toBe(true);
    expect(SKIP_SW_KEY.startsWith('kq.')).toBe(true);
    expect(cacheName('v1').startsWith('kq-')).toBe(true);
  });

  test('deleteDeviceData removes only kq.* keys and never calls clear()', () => {
    const m = new Map([
      ['kq.player.v1', '{}'], ['kq.player.v1.corrupt', 'x'], ['kq.sw.skip-once', '1'],
      ['precursors.save', 'theirs'], ['gp_token', 'theirs'], ['kqx', 'theirs'], ['KQ.upper', 'theirs'],
    ]);
    const storage = {
      get length() { return m.size; },
      key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => { m.set(k, v); },
      removeItem: (k: string) => { m.delete(k); },
      clear: () => { throw new Error('clear() would delete every game\'s data on the origin'); },
    } as Storage;
    expect(deleteDeviceData(storage).sort()).toEqual(['kq.player.v1', 'kq.player.v1.corrupt', 'kq.sw.skip-once']);
    expect([...m.keys()].sort()).toEqual(['KQ.upper', 'gp_token', 'kqx', 'precursors.save']);
  });
});
