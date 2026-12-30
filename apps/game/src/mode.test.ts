// @vitest-environment happy-dom
// Classroom mode, once nginx has marked the page (deploy/nginx.conf, build/deploy.test.ts): nothing leaves, nothing stays.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApiClient } from './api/client';
import { content } from './content';
import { startCount } from './count/count';
import { countEvent } from './count/events';
import { mountMentor } from './mentor';
import { pageMode } from './mode';
import { settingsScreen } from './settings/settings-screen';
import { createStore, playerStorage, STORE_KEY } from './state/store';

const root = document.documentElement;
beforeEach(() => { root.dataset.folkforkMode = 'classroom'; });
afterEach(() => { delete root.dataset.folkforkMode; window.sessionStorage.removeItem(STORE_KEY); window.localStorage.removeItem(STORE_KEY); });

test('the mode is the one on <html>, or null', () => {
  expect(pageMode()).toBe('classroom');
  delete root.dataset.folkforkMode;
  expect(pageMode()).toBeNull();
});

test('no API call is ever made: each one reads as offline', async () => {
  const fetch = vi.fn();
  const api = createApiClient({ fetch });
  for (const r of [api.me(), api.requestLink('a@example.com'), api.postProgressEvents([]), api.mentorTurn({} as never)]) {
    expect(await r).toMatchObject({ ok: false, status: 0 });
  }
  expect(fetch).not.toHaveBeenCalled();
});

test('visits are not counted', () => {
  const fetch = vi.fn();
  startCount(createStore(null), { location: { hostname: 'play.multiversegames.ai', hash: '' }, navigator: {}, fetch } as unknown as Window);
  countEvent({ id: 'e1', at: '2026-12-30', kind: 'quest_done', quest: 'q' });
  expect(fetch).not.toHaveBeenCalled();
});

test('the player is kept in this tab, and a save already on the device is neither read nor changed', () => {
  window.localStorage.setItem(STORE_KEY, 'someone else');
  const store = createStore(playerStorage());
  store.update((s) => ({ ...s, settings: { ...s.settings, showCalories: true } }));
  expect(createStore(playerStorage()).get().settings.showCalories).toBe(true);
  expect(window.localStorage.getItem(STORE_KEY)).toBe('someone else');
});

describe('the screens', () => {
  test('Settings offers no sign-in, AI or install, and a way to start fresh', () => {
    const el = document.createElement('div');
    void settingsScreen(createApiClient()).mount(el, { name: 'settings' }, { store: createStore(null), navigate: () => undefined, now: () => new Date() });
    expect(el.querySelector('input[type=email], #set-pan, #set-install')).toBeNull();
    expect(el.textContent).toContain('This is classroom mode.');
    expect(el.textContent).not.toMatch(/Visit counts|sign-in link/);
    expect(el.querySelector('#delete-data')?.textContent).toBe('Start fresh for the next player');
  });

  test('the Pan has no text box, and stays that way when a setting changes', () => {
    const store = createStore(null);
    const pan = mountMentor(document, store, content.pan, createApiClient());
    store.update((s) => ({ ...s, settings: { ...s.settings, showCalories: true } }));
    expect(pan.mode).toBe('familyTable');
    expect(document.querySelector('#pan-text')).toBeNull();
    pan.destroy();
  });
});
