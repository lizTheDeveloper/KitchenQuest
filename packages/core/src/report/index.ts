/**
 * Error reports, for the game and the API (docs/compliance/data-inventory.md, L-2). Its own entry
 * (`@kitchenquest/core/report`), so that the game's first paint never carries it.
 */
export { folkforkMode, reportError, startErrorReports, watchServer } from './folkfork-errors.js';
export { ERRORS_DSN } from './errors-dsn';
export { safeError } from './safe-error';

/** Kitchen Quest in the studio's error and feedback services. */
export const GAME = 'kitchen-quest';
