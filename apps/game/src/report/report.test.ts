// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { version } from '../../../../package.json';
import { createChildFlag } from '../mentor/child-flag';
import { createStore, type PlayerStore } from '../state/store';
import { crashed } from './crashes';
import { NOTE, SCREEN_NAMES, screenName, startReport } from './report';

const DSN = 'https://abc@errors.multiversegames.ai/9';
let posts: { url: string; body: string }[];
let store: PlayerStore;

/** The game's page, on the play site, with `startReport` run and every post kept. */
function start(o: { search?: string; familyTable?: boolean } = {}) {
  document.body.innerHTML = '<main id="screen"></main><div id="pan-root"></div>';
  window.happyDOM.setURL(`https://play.multiversegames.ai/kitchen-quest/${o.search ?? ''}#/kitchen`);
  store = createStore(null);
  if (o.familyTable) familyTable(true);
  startReport(store, window as never, DSN);
}
const familyTable = (on: boolean) => { store.update((s) => ({ ...s, settings: { ...s.settings, familyTable: on } })); };
const foot = () => document.getElementById('foot')!;
const dialog = () => document.querySelector<HTMLDialogElement>('dialog.ff-bug');

declare global { interface Window { happyDOM: { setURL(url: string): void } } }

beforeEach(() => {
  posts = [];
  Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true }); // happy-dom says true, and robots send nothing
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => { posts.push({ url, body: String(init.body) }); return Promise.resolve(new Response('{}', { status: 201 })); });
});

describe('the screen a report names', () => {
  test.each([
    ['#/recipe/india/kerala/parippu', 'recipe'], ['#/cook/india/kerala/parippu', 'cook'], ['#/visit/leela', 'visit'], ['#/stall/bram', 'stall'],
    ['#/settings', 'settings'], ['#/rules', 'settings'], ['#/rules?add=peanut', 'settings'], ['#/peanut-allergy', 'other'], ['#/recipe/PEANUT NOTE', 'recipe'], ['#peanut', 'other'], ['#/constructor', 'other'], ['', 'kitchen'],
  ])('%s is "%s"', (hash, name) => { expect(screenName(document, hash)).toBe(name); });

  test('never says rules, meals or the Pan, whatever is open', () => {
    expect(new Set(Object.values(SCREEN_NAMES))).not.toContain('rules');
    document.body.innerHTML = '<aside id="pan-panel" hidden></aside>';
    expect(screenName(document, '#/map')).toBe('map');
    document.getElementById('pan-panel')!.removeAttribute('hidden');
    expect(screenName(document, '#/map')).toBe('other');
    document.body.innerHTML = '<section class="after-cook"></section>';
    expect(screenName(document, '#/cook/a')).toBe('other');
  });
});

describe('the form', () => {
  test('sends the kind, the words, the screen and the version, asks for no health details, and nothing before Send', async () => {
    start();
    foot().querySelector('button')!.click();
    await vi.waitFor(() => { expect(dialog()?.open).toBe(true); });
    expect(dialog()!.textContent).toContain(NOTE);
    const text = dialog()!.querySelector('textarea')!;
    text.value = 'The oven door never closes';
    text.dispatchEvent(new Event('input'));
    dialog()!.querySelector<HTMLButtonElement>('[data-kind=game_bug]')!.click();
    expect(posts).toEqual([]);
    dialog()!.querySelector<HTMLButtonElement>('.ff-send')!.click();
    await vi.waitFor(() => { expect(posts).toHaveLength(1); });
    expect(posts[0].url).toBe('https://feedback.multiversegames.ai/v2/report');
    expect(JSON.parse(posts[0].body)).toEqual({ game: 'kitchen-quest', category: 'game_bug', text: 'The oven door never closes', page: 'kitchen', version });
  });

  test('there is no button and no error report in kids or classroom mode', () => {
    for (const search of ['?mode=kids', '?mode=classroom', '?kids=true']) {
      start({ search });
      expect(foot().hidden, search).toBe(true);
      crashed(new Error('x'));
    }
    expect(posts).toEqual([]);
    start();
    crashed(new Error('x'));
    expect(posts).toHaveLength(1);
  });

  test('Family Table turns both off, at once', () => {
    start({ familyTable: true });
    expect(foot().hidden).toBe(true);
    crashed(new Error('x'));
    familyTable(false);
    expect(foot().hidden).toBe(false);
    familyTable(true);
    expect(foot().hidden).toBe(true);
    crashed(new Error('y'));
    expect(posts).toEqual([]);
  });
});

describe('error reports', () => {
  test('one report for a crash: no message, no query and no hash', () => {
    start({ search: '?from=peanut' });
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('no swap for peanut'), message: 'peanut' }));
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toContain('https://errors.multiversegames.ai/api/9/envelope/');
    expect(posts[0].body).toContain('"url":"https://play.multiversegames.ai/kitchen-quest/"');
    expect(posts[0].body).not.toMatch(/peanut|#\//);
  });

  // Last: a child is remembered until the page loads again.
  test('once a child has spoken to the Pan, neither is there', () => {
    start();
    const flag = createChildFlag();
    flag.set();
    flag.reset(); // a new conversation forgets it; this page doesn't
    window.dispatchEvent(new Event('hashchange'));
    expect(foot().hidden).toBe(true);
    crashed(new Error('x'));
    expect(posts).toEqual([]);
  });
});
