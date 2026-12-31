/**
 * "Report a bug" and error reports, loaded after first paint. They are the only two things the game sends to another host,
 * and only the studio's own: what is in them is written out in docs/compliance/data-inventory.md (L-2 and L-10).
 *
 * Both are off in classroom and kids mode, in Family Table mode, and once a child has spoken to the Pan on this page.
 */
import { ERRORS_DSN, folkforkMode, GAME, safeError, startErrorReports } from '@kitchenquest/core/report';
import { version } from '../../../../package.json';
import { childSeen } from '../mentor/child-flag';
import type { Route } from '../shell/router';
import type { PlayerStore } from '../state/store';
import { takeCrashes } from './crashes';
import type { BugReport } from './folkfork-bug-report.js';

/**
 * What a report may call each screen: a fixed word, never a dish, a cook, a stall or the address. The rules screen is
 * "settings", like Settings itself, so that no report says that its writer has dietary rules.
 * (Imports nothing that first paint also needs, the router and `h` among them: splitting those out costs its budget.)
 */
export const SCREEN_NAMES: Readonly<Record<Route['name'], string>> = {
  kitchen: 'kitchen', map: 'map', visit: 'visit', recipes: 'recipes', recipe: 'recipe', cook: 'cook', plan: 'plan',
  market: 'market', frame: 'frame', book: 'book', stalls: 'stalls', stall: 'stall',
  settings: 'settings', rules: 'settings', notFound: 'other',
};

/** The screen's fixed name. A talk with the Pan and the meal log after a cook, which open over a screen, are "other". */
export function screenName(doc: Document, hash: string): string {
  if (doc.querySelector('#pan-panel:not([hidden]), .after-cook') !== null) return 'other';
  const name = /^#?\/?([a-z]*)/.exec(hash)?.[1] ?? '';
  return name === '' ? 'kitchen' : Object.hasOwn(SCREEN_NAMES, name) ? SCREEN_NAMES[name as Route['name']] : 'other';
}

export const NOTE = 'Please also leave out allergies, diets and anything about health.';

export function startReport(store: PlayerStore, win: Window & typeof globalThis, dsn: string = ERRORS_DSN): void {
  const doc = win.document;
  const allowed = () => !store.get().settings.familyTable && !childSeen();

  // The reporter gets no listeners of its own: every error reaches it through `safeError`, without its message.
  const errors = startErrorReports({
    dsn, game: GAME, version, allowed,
    env: {
      document: doc, location: win.location, navigator: win.navigator, addEventListener: () => { /* crashes.ts listens */ },
      fetch: (url: string, init: RequestInit) => win.fetch(url, init),
    },
  });
  takeCrashes((e) => { errors.report(safeError(e)); });

  let form: Promise<BugReport> | null = null;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'report-bug';
  button.textContent = 'Report a bug';
  const foot = doc.createElement('footer');
  foot.id = 'foot';
  foot.append(button);
  const show = () => { foot.hidden = folkforkMode(win) !== '' || !allowed(); };
  button.addEventListener('click', () => {
    form ??= import('./folkfork-bug-report.js').then(({ mountBugReport }) => mountBugReport({
      game: GAME, version, allowed, note: NOTE, screen: () => screenName(doc, win.location.hash),
    }));
    form.then((f) => { if (!f.open()) show(); }, () => { form = null; }); // offline before its code was kept: the next press tries again
  });
  show();
  store.subscribe(show);
  win.addEventListener('hashchange', show);
  doc.getElementById('screen')!.after(foot);
}
