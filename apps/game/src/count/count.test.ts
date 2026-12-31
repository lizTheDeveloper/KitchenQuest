// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { ProgressEvent } from '@kitchenquest/core/engine';
import type { PlayerStore } from '../state/store';
import { startCount } from './count';
import { countEvent, counted } from './events';

interface Sent { name?: string; data?: Record<string, unknown>; url: string; title: string }
const HOST = 'play.multiversegames.ai';

/** A page on `host`, with everything `startCount` reads, and what it posted. */
function page(o: { host?: string; hash?: string; gpc?: boolean; stored?: Record<string, string>; familyTable?: boolean } = {}) {
  const posts: { to: string; body: string }[] = [];
  const heard = new Map<string, () => void>();
  let tick = () => { /* set by setInterval */ };
  const settings = { familyTable: o.familyTable ?? false };
  const win = {
    location: { hostname: o.host ?? HOST, hash: o.hash ?? '', href: 'SECRET' },
    navigator: { language: 'en', globalPrivacyControl: o.gpc ?? false },
    screen: { width: 800, height: 600 },
    document: { hidden: false, title: 'SECRET' },
    localStorage: { getItem: (k: string) => o.stored?.[k] ?? null },
    addEventListener: (k: string, f: () => void) => { heard.set(k, f); },
    setInterval: (f: () => void) => { tick = f; return 0; },
    fetch: (to: string, init: { body: string }) => { posts.push({ to, body: init.body }); return Promise.reject(new Error('offline')); },
  };
  // Rules and an account in the store, as a player with both has: none of it may ever be sent.
  const state = { settings, rules: [{ target: 'peanut', note: 'SECRET' }], account: { email: 'SECRET' } };
  startCount({ get: () => state } as unknown as PlayerStore, win as unknown as Window);
  return {
    posts, win, settings, tick: () => { tick(); },
    go: (hash: string) => { win.location.hash = hash; heard.get('hashchange')?.(); },
    sent: () => posts.map((p) => (JSON.parse(p.body) as { payload: Sent }).payload),
  };
}

const at = { id: 'e1', at: '2026-12-30' };
const EVENTS: ProgressEvent[] = [
  { ...at, kind: 'cooked', recipe: 'india/kerala/parippu', planned: true, standsInFor: ['marisol'] },
  { ...at, kind: 'frame_cooked', frame: 'fried-rice', technique: 'stir-fry', standsInFor: ['haruka'] },
  { ...at, kind: 'quest_done', quest: 'marisol-salt-question' },
  { ...at, kind: 'market_run', weekStart: '2026-12-28' },
  { ...at, kind: 'stall_round', stall: 'wen', answers: [{ q: 'q1', pick: 2 }] },
  { ...at, kind: 'meal_logged', minute: 725, mealLogId: 'm1' },
  { ...at, kind: 'lesson', recipe: 'india/kerala/parippu' },
];

beforeEach(() => { vi.restoreAllMocks(); });

describe('what is counted', () => {
  test('dishes, quests and market rounds by our own ids, and nothing else of the event', () => {
    expect(EVENTS.map(counted)).toEqual([
      ['recipe_cooked', { recipe: 'india/kerala/parippu' }],
      ['frame_cooked', { frame: 'fried-rice' }],
      ['quest_completed', { quest: 'marisol-salt-question' }],
      ['market_run_completed'],
      ['stall_round_completed', { stall: 'wen' }],
      null, // the meal log
      null,
    ]);
  });

  test('a visit, each screen once, and time in view, always from the same address and title', () => {
    const p = page({ hash: '#/kitchen' });
    p.go('#/cook/india/kerala/parippu');
    p.go('#/kitchen');
    for (let i = 0; i < 12; i++) p.tick();
    expect(p.sent().map((s) => [s.name, s.data])).toEqual([
      [undefined, undefined], ['game_loaded', undefined], ['view_opened', { view: 'kitchen' }], ['view_opened', { view: 'cook' }],
      ['session_milestone', { seconds: 60 }],
    ]);
    expect(p.posts.every((x) => x.to === '/a/api/send')).toBe(true);
    expect(p.sent().every((s) => s.url.endsWith('/') && !s.url.includes('#') && s.title === 'Kitchen Quest')).toBe(true);
  });
});

describe('dietary rules and health', () => {
  test('the rules and settings screens send nothing, opened first or later', () => {
    const p = page({ hash: '#/rules' });
    p.go('#/settings');
    p.go('#/rules?add=peanut');
    p.go('#/peanut-allergy');
    expect(p.sent().map((s) => s.name)).toEqual([undefined, 'game_loaded']);
  });

  test('no rule, note, account, page title, meal or barred dish is in anything sent', () => {
    const p = page({ hash: '#/rules' });
    for (const e of EVENTS) countEvent(e);
    for (const h of ['#/plan', '#/market', '#/stall/bram', '#/book/india/kerala/parippu', '#/visit/leela']) p.go(h);
    expect(p.posts.length).toBeGreaterThan(8);
    expect(p.posts.map((x) => x.body).join('\n')).not.toMatch(/SECRET|peanut|rule|allerg|diet|health|standsInFor|haruka|m1\b|725|protein/i);
  });
});

describe('when nothing is counted', () => {
  const year = new Date().getFullYear();
  test.each([
    ['another host', { host: 'localhost' }],
    ['a look-alike host', { host: `${HOST}.example.com` }],
    ['Global Privacy Control', { gpc: true }],
    ['Family Table mode', { familyTable: true }],
    ['a child in Precursors', { stored: { 'precursors.ageScreen': 'child' } }],
    ['kid mode', { stored: { 'precursors.kidMode': '{"enabled":true}' } }],
    ['a birth month under eighteen', { stored: { 'precursors.pocket.birth.v1': JSON.stringify({ y: year - 9, m: 1 }) } }],
  ])('%s', (_why, o) => {
    const p = page(o);
    p.go('#/map');
    countEvent(EVENTS[0]);
    expect(p.posts).toEqual([]);
  });

  test('turning Family Table on stops it at once', () => {
    const p = page();
    const before = p.posts.length;
    p.settings.familyTable = true;
    countEvent(EVENTS[0]);
    p.go('#/map');
    expect(p.posts.length).toBe(before);
  });
});
