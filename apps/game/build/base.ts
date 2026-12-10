/**
 * Where Kitchen Quest is served: https://play.multiversegames.ai/kitchen-quest/, a host it shares with other games
 * (Precursors, Grocery Pod, ...). Vite's `base`, so every asset URL, the service worker and its scope, the web
 * manifest and the API (`/kitchen-quest/api`) live under it. In the app's code read it as `import.meta.env.BASE_URL`
 * (src/base.ts); the build, the dev servers and the tests import it from here.
 */
export const KQ_BASE = '/kitchen-quest/';
