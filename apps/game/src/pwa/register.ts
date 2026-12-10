import { BASE } from '../base';
import { h } from '../ui/dom';

/** sessionStorage key: this tab's next load must not register the worker (its data was just deleted). */
export const SKIP_SW_KEY = 'kq.sw.skip-once';

/** Mark this tab so its next load skips registering the worker. Call just before reloading after a delete. */
export function skipServiceWorkerOnce(session: Storage | null): void {
  try { session?.setItem(SKIP_SW_KEY, '1'); } catch { /* the worker may come back; nothing else to do */ }
}

/** True (once) when this load follows a delete; the mark is removed, so the next start registers as usual. */
export function takeServiceWorkerSkip(session: Storage | null): boolean {
  try {
    if (session?.getItem(SKIP_SW_KEY) !== '1') return false;
    session.removeItem(SKIP_SW_KEY);
    return true;
  } catch { return false; }
}

/** The worker's URL: under the game's path, so the browser never lets it control another game's pages. */
export const SW_URL = `${BASE}sw.js`;

/**
 * Register the service worker in production builds, scoped to the game's path ('/kitchen-quest/'): the host is shared
 * with other games, and a worker scoped to '/' would answer their requests. Null in dev, where the browser lacks
 * support, or on failure.
 */
export async function registerServiceWorker(nav: Navigator, prod: boolean): Promise<ServiceWorkerRegistration | null> {
  if (!prod || !('serviceWorker' in nav)) return null;
  try {
    return await nav.serviceWorker.register(SW_URL, { scope: BASE });
  } catch (err) {
    console.warn('Offline play is unavailable: the service worker did not register.', err);
    return null;
  }
}

const UPDATE_NOTE = "A new edition of the Bureau's handbook is ready. It'll be used next time you open Kitchen Quest.";

function showUpdateNote(doc: Document): void {
  if (doc.getElementById('sw-update-note')) return;
  const ok = h('button', { type: 'button', class: 'btn btn-secondary' }, 'Got it');
  const note = h('div', { class: 'notice update-note', role: 'status', id: 'sw-update-note' }, h('p', null, UPDATE_NOTE), ok);
  ok.addEventListener('click', () => note.remove());
  doc.getElementById('screen')?.prepend(note); // inside <main>, so it sits in a landmark
}

/**
 * A new worker waits (no skipWaiting) until every Kitchen Quest tab closes, so an open cook session is never
 * switched mid-recipe. While one waits, say so once.
 */
export function noteWaitingUpdate(doc: Document, reg: ServiceWorkerRegistration, nav: Navigator): void {
  if (reg.waiting) { showUpdateNote(doc); return; }
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      // With no controller this is the first install, not an update.
      if (worker.state === 'installed' && nav.serviceWorker.controller) showUpdateNote(doc);
    });
  });
}

/**
 * "Delete everything on this device" means the offline copy too: unregister Kitchen Quest's worker, then delete every
 * Kitchen Quest cache (kq-*). The origin is shared with other games: only the registration whose scope is exactly
 * ours (`scope`, the absolute URL of '/kitchen-quest/', see kqScope) goes, and caches that aren't ours are left alone.
 * Each half runs even if the other fails. Resolves after `timeoutMs` at the latest, so a stuck browser API never
 * stops the caller's reload.
 */
export async function deleteOfflineCopy(nav: Navigator, cacheStorage: CacheStorage | undefined, scope: string, timeoutMs = 3000): Promise<void> {
  const unregister = async () => {
    if (!('serviceWorker' in nav)) return;
    for (const reg of await nav.serviceWorker.getRegistrations()) if (reg.scope === scope) await reg.unregister();
  };
  const clear = async () => {
    if (!cacheStorage) return;
    const keys = (await cacheStorage.keys()).filter((k) => k.startsWith('kq-'));
    await Promise.all(keys.map((k) => cacheStorage.delete(k)));
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs); });
  // The worker goes first: while it is still registered it could fill the caches again.
  const both = (async () => {
    try { await unregister(); } catch { /* still clear the caches */ }
    try { await clear(); } catch { /* nothing more to do */ }
  })();
  await Promise.race([both, timeout]);
  clearTimeout(timer);
}
