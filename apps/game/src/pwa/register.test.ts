import { expect, test, vi } from 'vitest';
import { kqScope } from '../base';
import { deleteOfflineCopy, registerServiceWorker, SW_URL } from './register';

/** play.multiversegames.ai serves many games; only the registration scoped to /kitchen-quest/ is ours. */
const SCOPE = 'https://play.example.test/kitchen-quest/';
const reg = (scope: string, log: string[]) => ({ scope, unregister: () => { log.push(scope); return Promise.resolve(true); } });

test('the worker is served and scoped under /kitchen-quest/, never the host root', async () => {
  expect(SW_URL).toBe('/kitchen-quest/sw.js');
  expect(kqScope('https://play.example.test')).toBe(SCOPE);
  const calls: unknown[][] = [];
  const nav = { serviceWorker: { register: (...a: unknown[]) => { calls.push(a); return Promise.resolve({}); } } } as unknown as Navigator;
  await registerServiceWorker(nav, true);
  expect(calls).toEqual([['/kitchen-quest/sw.js', { scope: '/kitchen-quest/' }]]);
  // Dev builds register nothing.
  calls.length = 0;
  expect(await registerServiceWorker(nav, false)).toBeNull();
  expect(calls).toEqual([]);
});

test('deleteOfflineCopy deletes only kq- caches and unregisters only the worker scoped to /kitchen-quest/', async () => {
  const keys = ['kq-shell-a', 'kq-shell-b', 'someone-else', 'precursors-v3', 'workbox-precache-v2-https://play.example.test/'];
  const deleted: string[] = [];
  const unregistered: string[] = [];
  const regs = [
    reg('https://play.example.test/', unregistered), // a root-scoped worker from another game on the host
    reg('https://play.example.test/precursors/', unregistered),
    reg('https://play.example.test/kitchen-quest/sub/', unregistered), // not exactly ours
    reg(SCOPE, unregistered),
  ];
  const nav = { serviceWorker: { getRegistrations: () => Promise.resolve(regs) } } as unknown as Navigator;
  const cs = { keys: () => Promise.resolve(keys), delete: (k: string) => { deleted.push(k); return Promise.resolve(true); } } as unknown as CacheStorage;
  await deleteOfflineCopy(nav, cs, SCOPE);
  expect(deleted).toEqual(['kq-shell-a', 'kq-shell-b']);
  expect(unregistered).toEqual([SCOPE]);
});

test('deleteOfflineCopy copes with no service worker or cache support', async () => {
  await expect(deleteOfflineCopy({} as Navigator, undefined, SCOPE)).resolves.toBeUndefined();
});

test('deleteOfflineCopy still deletes caches when unregistering fails', async () => {
  const deleted: string[] = [];
  const nav = { serviceWorker: { getRegistrations: () => Promise.reject(new Error('nope')) } } as unknown as Navigator;
  const cs = { keys: () => Promise.resolve(['kq-shell-a']), delete: (k: string) => { deleted.push(k); return Promise.resolve(true); } } as unknown as CacheStorage;
  await deleteOfflineCopy(nav, cs, SCOPE);
  expect(deleted).toEqual(['kq-shell-a']);
});

test('deleteOfflineCopy gives up after its timeout, so the caller always gets to reload', async () => {
  vi.useFakeTimers();
  try {
    const never = new Promise<never>(() => {});
    const nav = { serviceWorker: { getRegistrations: () => never } } as unknown as Navigator;
    const cs = { keys: () => never } as unknown as CacheStorage;
    let done = false;
    void deleteOfflineCopy(nav, cs, SCOPE).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(2999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test('a delete marks the tab so its next load skips the worker, once', async () => {
  const { SKIP_SW_KEY, skipServiceWorkerOnce, takeServiceWorkerSkip } = await import('./register');
  const m = new Map<string, string>();
  const session = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } as unknown as Storage;
  expect(takeServiceWorkerSkip(session)).toBe(false);
  skipServiceWorkerOnce(session);
  expect(m.get(SKIP_SW_KEY)).toBe('1');
  expect(takeServiceWorkerSkip(session)).toBe(true);
  expect(takeServiceWorkerSkip(session)).toBe(false);
  const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } } as unknown as Storage;
  expect(() => skipServiceWorkerOnce(broken)).not.toThrow();
  expect(takeServiceWorkerSkip(broken)).toBe(false);
  expect(takeServiceWorkerSkip(null)).toBe(false);
});

test('deleteOfflineCopy unregisters the worker before it clears the caches, so the worker cannot refill them', async () => {
  const order: string[] = [];
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  const ours = { scope: SCOPE, unregister: async () => { order.push('unregister:start'); await held; order.push('unregister:end'); return true; } };
  const nav = { serviceWorker: { getRegistrations: () => Promise.resolve([ours]) } } as unknown as Navigator;
  const cs = { keys: () => { order.push('keys'); return Promise.resolve(['kq-shell-a']); }, delete: () => { order.push('delete'); return Promise.resolve(true); } } as unknown as CacheStorage;
  const done = deleteOfflineCopy(nav, cs, SCOPE);
  await new Promise((r) => setTimeout(r, 0));
  expect(order).toEqual(['unregister:start']);
  release();
  await done;
  expect(order).toEqual(['unregister:start', 'unregister:end', 'keys', 'delete']);
});
