import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DrizzleQueryError } from 'drizzle-orm';
import { buildApp } from '../src/app.js';
import { newToken } from '../src/auth/tokens.js';
import { loadConfig } from '../src/config.js';
import { reportRequestErrors, startServerReports } from '../src/report/server-reports.js';
import { ApiError } from '../src/errors.js';
import type { Db } from '../src/types.js';
import { voiceRegistry } from '../src/voice/registry.js';
import { testEnv } from './helpers/config.js';

const DSN = 'https://abc@errors.multiversegames.ai/9';
const config = loadConfig({ ...testEnv });
let posts: string[];
const heard = new Map<string, (e: unknown) => void>();
const proc = { on: (name: string, f: (e: unknown) => void) => { heard.set(name, f); } } as never;

beforeEach(() => {
  posts = [];
  vi.stubGlobal('fetch', (_url: string, init: { body: string }) => { posts.push(init.body); return Promise.resolve(); });
  startServerReports({ NODE_ENV: 'production' }, proc, DSN);
});
afterEach(() => { vi.unstubAllGlobals(); startServerReports({}, proc, ''); });

/** The app with one route that breaks as a query does, holding a player's rule. */
async function broken() {
  const app = await buildApp({ config, db: {} as Db, mailer: { async send() {} }, ai: null, now: () => new Date(), logger: false });
  reportRequestErrors(app); // after the app's own routes, as server.ts does
  app.post('/rules/:id/boom', async (req) => {
    if (req.headers['x-user'] !== undefined) req.user = { id: String(req.headers['x-user']), email: 'cook@example.com' };
    throw new DrizzleQueryError('insert into "rules" ("note") values ($1)', ['no peanut'], new Error('peanut cause'));
  });
  app.get('/voice', async () => { throw new Error('voice'); });
  app.get('/refused', async () => { throw new ApiError(500, 'internal', 'a refusal'); });
  return (headers: Record<string, string> = {}, url = '/rules/peanut/boom?q=peanut') =>
    app.inject(url.startsWith('/rules/') ? { method: 'POST', url, headers, payload: { note: 'peanut' } } : { url, headers });
}

it('a 500 sends its type and place, and nothing of the message, the request or the player', async () => {
  const boom = await broken();
  expect((await boom({ 'x-user': 'u-1' })).statusCode).toBe(500);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toContain('"type":"DrizzleQueryError"');
  expect(posts[0]).toContain('server-reports.test.ts');
  expect(posts[0]).not.toMatch(/peanut|insert|note|example\.com|u-1|rules/);
});

it("the app's own routes are covered", async () => {
  const boom = await broken();
  // The fake database has no `select`, so looking the session up breaks.
  expect((await boom({ cookie: `kq_session=${newToken().token}` }, '/me')).statusCode).toBe(500);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toContain('auth/session.ts');
});

it('a refusal, bad JSON and the voice socket are never reported', async () => {
  const boom = await broken();
  await boom({}, '/refused');
  await boom({}, '/voice');
  await boom({ 'content-type': 'application/json', 'content-length': '3' }, '/rules/x/boom');
  expect(posts).toEqual([]);
});

it('a crash of the process is reported without its message', () => {
  heard.get('uncaughtExceptionMonitor')!(new Error('peanut'));
  expect(posts).toHaveLength(1);
  expect(posts[0]).not.toContain('peanut');
});

it('nothing is sent in classroom or kids mode, with Global Privacy Control, in Family Table mode, or outside production', async () => {
  const boom = await broken();
  await boom({ cookie: 'folkfork_mode=kids' });
  await boom({ 'sec-gpc': '1' });
  voiceRegistry.setFamilyTable('u-2', true);
  await boom({ 'x-user': 'u-2' });
  voiceRegistry.setFamilyTable('u-2', false);
  startServerReports({ NODE_ENV: 'development' }, proc, DSN);
  await boom();
  expect(posts).toEqual([]);
});
