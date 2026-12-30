/**
 * How the service worker treats each request. Pure, so it is tested in Node; `sw.ts` imports only this.
 * `base` is the worker's scope path ('/kitchen-quest/'). `<base>api/*` and `<base>auth/*` are network-only: the
 * worker never caches player data or sign-in tokens. Anything outside `base` (another game on the shared host) is
 * passed through untouched. A classroom link (deploy/nginx.conf) is network-only too: offline it fails to open, rather than
 * opening the normal game from the cache.
 */
const CLASSROOM_LINK = /[?&](mode=(kids|classroom)|(kids|classroom)=(true|1))/i;

export type SwRoute = 'precache' | 'shell' | 'network-only' | 'passthrough';

export function routeFor(req: { url: string; method: string; mode: string }, origin: string, base: string): SwRoute {
  if (req.method !== 'GET') return 'passthrough';
  const url = new URL(req.url);
  if (url.origin !== origin) return 'passthrough';
  if (!url.pathname.startsWith(base)) return 'passthrough';
  const neverCached = [`${base}api`, `${base}auth`];
  if (neverCached.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return 'network-only';
  if (req.mode === 'navigate') return CLASSROOM_LINK.test(url.search) ? 'network-only' : 'shell';
  return 'precache';
}

const PREFIX = 'kq-shell-';

export function cacheName(version: string): string {
  return `${PREFIX}${version}`;
}

/** Every Kitchen Quest cache except the current one. Other caches are not ours to delete. */
export function staleCaches(keys: string[], current: string): string[] {
  return keys.filter((k) => k.startsWith(PREFIX) && k !== current);
}

/**
 * Fill the cache with the precache list. `cache: 'reload'` skips the browser's HTTP cache, so a new worker
 * never stores a stale copy of an unhashed file (index.html, the manifest, icons).
 */
export function precache(cache: Pick<Cache, 'addAll'>, urls: string[], origin: string): Promise<void> {
  return cache.addAll(urls.map((u) => new Request(new URL(u, origin), { cache: 'reload' })));
}
