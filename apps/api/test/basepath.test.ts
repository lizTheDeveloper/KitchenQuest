// Kitchen Quest is served at https://play.multiversegames.ai/kitchen-quest/, on a host it shares with other games
// (Precursors routes /api/auth at the host's root). The game's nginx (and the Vite dev proxy) remove /kitchen-quest/api
// before a request reaches the API; the API builds sign-in links under the game's path and scopes its cookie to it,
// never the whole host. apps/game/build/deploy.test.ts pins the nginx and Traefik side.
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { sessionCookieOptions } from '../src/auth/cookie.js';
import { loadConfig, parseAppUrl } from '../src/config.js';
import { CaptureMailer } from '../src/mail/mailer.js';
import { testEnv } from './helpers/config.js';
import { testDb } from './helpers/db.js';
import type { Db } from '../src/types.js';

const APP_URL = 'https://play.example.test/kitchen-quest';

describe('APP_URL', () => {
  it('gives the link base, the origin and the cookie path', () => {
    expect(parseAppUrl('https://play.example.test/kitchen-quest')).toEqual({
      appUrl: 'https://play.example.test/kitchen-quest',
      appOrigin: 'https://play.example.test',
      basePath: '/kitchen-quest',
    });
    expect(parseAppUrl('https://play.example.test/kitchen-quest/')?.appUrl).toBe('https://play.example.test/kitchen-quest');
    expect(parseAppUrl('https://kq.example.test')).toEqual({ appUrl: 'https://kq.example.test', appOrigin: 'https://kq.example.test', basePath: '' });
    for (const bad of ['not a url', 'ftp://x.test/kq', 'https://x.test/kq?a=1', 'https://x.test/kq#a', 'https://u:p@x.test/kq']) {
      expect(parseAppUrl(bad), bad).toBeNull();
    }
  });

  it('defaults to the Vite dev server under /kitchen-quest, and names a bad APP_URL', () => {
    const c = loadConfig(testEnv);
    expect([c.appUrl, c.appOrigin, c.basePath]).toEqual(['http://localhost:5173/kitchen-quest', 'http://localhost:5173', '/kitchen-quest']);
    expect(() => loadConfig({ ...testEnv, APP_URL: 'https://x.test/kq?a=1' })).toThrow(/APP_URL/);
  });

  it('refuses the retired APP_ORIGIN, naming APP_URL', () => {
    expect(() => loadConfig({ ...testEnv, APP_ORIGIN: 'https://play.example.test' })).toThrow(/APP_ORIGIN: .*APP_URL/);
  });
});

describe('the API under /kitchen-quest', () => {
  let db: Db;
  let closeDb: () => Promise<void>;
  let app: FastifyInstance;
  let mailer: CaptureMailer;

  beforeAll(async () => {
    ({ db, close: closeDb } = await testDb());
  });
  afterAll(async () => {
    await closeDb?.();
  });
  beforeEach(async () => {
    mailer = new CaptureMailer();
    app = await buildApp({ config: loadConfig({ ...testEnv, APP_URL }), db, mailer, ai: null, now: () => new Date(), logger: false });
  });
  afterEach(async () => {
    await app?.close();
  });

  const tokenOf = (text: string) => /token=([A-Za-z0-9_-]+)/.exec(text)![1];
  const setCookies = (raw: string | string[] | undefined) => (Array.isArray(raw) ? raw : raw ? [raw] : []);

  it('scopes the session cookie to the base path, or / at a host root', () => {
    expect(sessionCookieOptions('/kitchen-quest')).toEqual({ maxAge: 2592000, httpOnly: true, secure: true, sameSite: 'lax', path: '/kitchen-quest' });
    expect(sessionCookieOptions('').path).toBe('/');
  });

  it('mails a link under the prefix, scopes the cookie to it, and clears it there', async () => {
    const email = 'base@example.com';
    expect((await app.inject({ method: 'POST', url: '/auth/request', payload: { email } })).statusCode).toBe(202);
    const text = mailer.sent.at(-1)!.text;
    const token = tokenOf(text);
    expect(text).toContain(`${APP_URL}/auth/verify?token=${token}`);
    expect(text).not.toMatch(/https:\/\/play\.example\.test\/auth\//);

    const verify = await app.inject({ method: 'POST', url: '/auth/verify', payload: { token, ageConfirmed: true } });
    expect(verify.statusCode).toBe(200);
    const sc = setCookies(verify.headers['set-cookie']);
    expect(sc).toHaveLength(1);
    expect(sc[0]).toMatch(/^kq_session=/);
    expect(sc[0]).toMatch(/; Path=\/kitchen-quest(;|$)/);
    expect(sc[0]).not.toMatch(/; Path=\/(;|$)/);
    const cookie = /^kq_session=([^;]+)/.exec(sc[0])![1];

    const me = await app.inject({ method: 'GET', url: '/me', cookies: { kq_session: cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ email });

    const out = await app.inject({ method: 'POST', url: '/auth/logout', cookies: { kq_session: cookie } });
    expect(out.statusCode).toBe(204);
    const cleared = out.cookies.find((c) => c.name === 'kq_session');
    expect(cleared).toMatchObject({ value: '', path: '/kitchen-quest' });
  });

  it('at a host root the cookie path is /', async () => {
    const root = await buildApp({ config: loadConfig({ ...testEnv, APP_URL: 'https://kq.example.test' }), db, mailer, ai: null, now: () => new Date(), logger: false });
    try {
      const email = 'root@example.com';
      await root.inject({ method: 'POST', url: '/auth/request', payload: { email } });
      const text = mailer.sent.at(-1)!.text;
      expect(text).toContain('https://kq.example.test/auth/verify?token=');
      const verify = await root.inject({ method: 'POST', url: '/auth/verify', payload: { token: tokenOf(text), ageConfirmed: true } });
      expect(setCookies(verify.headers['set-cookie'])[0]).toMatch(/; Path=\/(;|$)/);
    } finally {
      await root.close();
    }
  });
});
