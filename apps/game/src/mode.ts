/**
 * Classroom mode (README, "Classroom mode"), as nginx marked the page it served (deploy/nginx.conf), or null in the
 * normal game. The only place the app reads it: never the query, so a page that wasn't served this way is never half on.
 */
export const pageMode = (): string | null =>
  (typeof document === 'undefined' ? undefined : document.documentElement.dataset.folkforkMode) ?? null;
