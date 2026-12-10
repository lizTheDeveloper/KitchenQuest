/**
 * The game's path on its shared host, with both slashes: '/kitchen-quest/' (build/base.ts, Vite's `base`).
 * Everything Kitchen Quest puts on the origin lives under it or carries its `kq` prefix (README, "The namespace").
 */
export const BASE: string = import.meta.env.BASE_URL;

/** The API, same-origin under the game's path: '/kitchen-quest/api'. */
export const API_BASE = `${BASE}api`;

/** The service worker's scope as an absolute URL, as `ServiceWorkerRegistration.scope` reports it. */
export function kqScope(origin: string): string {
  return new URL(BASE, origin).href;
}
