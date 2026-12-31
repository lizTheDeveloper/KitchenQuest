import { expect, test } from 'vitest';
import { safeError, startErrorReports } from './index';
import { WITHHELD } from './safe-error';

const DSN = 'https://abc@errors.multiversegames.ai/9';
const SECRET = /peanut|parippu|celiac|SECRET/i;

/** What one error looks like when it leaves, or null when the reporter drops it. */
function sent(error: unknown): string | null {
  const bodies: string[] = [];
  const env = { fetch: (_url: string, init: { body: string }) => { bodies.push(init.body); return Promise.resolve(); } };
  startErrorReports({ dsn: DSN, game: 'kitchen-quest', version: '1.2.3', env }).report(safeError(error));
  return bodies[0] ?? null;
}

class RuleError extends Error {}

test('no message leaves: only the type and the place in our code', () => {
  const body = sent(new RuleError('no swap for peanut in india/kerala/parippu\n    at SECRET (/peanut:1:1)\nnote: celiac'))!;
  expect(body).not.toMatch(SECRET);
  const { exception } = JSON.parse(body.split('\n')[2]) as { exception: { values: { type: string; value: string; stacktrace: { frames: { filename: string }[] } }[] } };
  expect(exception.values[0]).toMatchObject({ type: 'RuleError', value: WITHHELD });
  expect(exception.values[0].stacktrace.frames.at(-1)!.filename).toMatch(/safe-error\.test\.ts$/);
});

test('a function named after a dish, or a page address with a query, leaves neither', () => {
  const e = new TypeError('peanut');
  e.stack = 'TypeError: peanut\n    at Object.parippu (https://play.multiversegames.ai/kitchen-quest/assets/a.js?q=peanut:1:2)\n    at celiac note here:3:4';
  const body = sent(e)!;
  expect(body).not.toMatch(SECRET);
  expect(body).toContain('/kitchen-quest/assets/a.js","lineno":1,"colno":2');
});

test('things thrown that are not errors, and odd names, leave nothing of themselves', () => {
  expect(sent('peanut')).not.toMatch(SECRET);
  expect(sent({ message: 'peanut', name: 'peanut', stack: 'peanut@/peanut:1:1' })).not.toMatch(SECRET);
  expect(sent(Object.assign(new Error('x'), { name: 'SECRET rule: peanut' }))).not.toMatch(SECRET);
});

test('the messages on the short list are our own words, and dropped connections are still no report', () => {
  expect(sent(new TypeError("Cannot read properties of undefined (reading 'peanut')"))).toContain('"value":"Cannot read properties of undefined"');
  expect(sent(new TypeError("Cannot read properties of undefined (reading 'peanut')"))).not.toMatch(SECRET);
  expect(sent(new TypeError('Failed to fetch dynamically imported module: https://x/peanut.js'))).toBeNull();
  expect(sent('ResizeObserver loop completed with undelivered notifications.')).toBeNull();
});
