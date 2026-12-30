/**
 * Visit counts, in the studio's own Umami, through the play site's same-origin proxy (`/a/api/send`): no other host is
 * asked, no script is loaded and no cookie is set.
 *
 * What may be counted is written out below, screen by screen and event by event: which screens open, and which of
 * OUR dishes, quests and market rounds are finished. Anything not listed is not sent. Left out on purpose: the rules
 * and settings screens, meal logs, notes, swaps, the Pan's conversations, consents, Protein Counter rounds
 * (`isHealthRevealing`, progress/sync.ts) and `standsInFor`, which would say that a dish is barred for this player.
 * The address and title sent are always the same two constants, never the page's own.
 *
 * Off everywhere but the play site, in classroom mode, for Global Privacy Control, in Family Table mode, and for anyone another game on
 * this host has recorded as a child.
 */
import type { ProgressEvent } from '@kitchenquest/core/engine';
import { BASE } from '../base';
import { pageMode } from '../mode';
import { parseRoute, type Route } from '../shell/router';
import type { PlayerStore } from '../state/store';

const SITE = '1f4e279e-629e-44ca-b2f9-9e9cc4da2b34';
const SEND = '/a/api/send';
const PLAY_HOSTS: readonly string[] = ['play.multiversegames.ai', 'play.multiversestudios.xyz'];
/** Every screen but `rules`, `settings` and `notFound`. */
const SCREENS: readonly Route['name'][] = [
  'kitchen', 'map', 'visit', 'recipes', 'recipe', 'cook', 'plan', 'market', 'frame', 'book', 'stalls', 'stall',
];
const MILESTONES: readonly number[] = [60, 300, 900, 1800];
const TICK_SECONDS = 5;

type Data = Record<string, string | number>;

/** What an event of the progress log is counted as, or null: only these five, and only the content id in each. */
export function counted(e: ProgressEvent): [name: string, data?: Data] | null {
  switch (e.kind) {
    case 'cooked': return ['recipe_cooked', { recipe: e.recipe }];
    case 'frame_cooked': return ['frame_cooked', { frame: e.frame }];
    case 'quest_done': return ['quest_completed', { quest: e.quest }];
    case 'market_run': return ['market_run_completed'];
    case 'stall_round': return ['stall_round_completed', { stall: e.stall }];
    // Written out, so a new kind of event is a decision here and never counted by default.
    case 'meal_logged': case 'lesson': case 'drill': case 'quest_step': case 'recognized': case 'imported': return null;
  }
}

/** Precursors and Pocket Precursors, on this host, ask for an age; what they were told holds here too. */
function knownChild(storage: Storage, now: Date): boolean {
  if (storage.getItem('precursors.ageScreen') === 'child' || storage.getItem('precursors.pocket.age') === '13_or_younger') return true;
  try {
    const kid = JSON.parse(storage.getItem('precursors.kidMode') ?? 'null') as { enabled?: unknown } | null;
    if (kid?.enabled === true) return true;
    const born = JSON.parse(storage.getItem('precursors.pocket.birth.v1') ?? 'null') as { y: number; m: number } | null;
    return born !== null && (now.getFullYear() - born.y) * 12 + now.getMonth() + 1 - born.m < 18 * 12;
  } catch { return true; }
}

let send: ((name?: string, data?: Data) => void) | null = null;

/** Count one accepted progress event. Does nothing until `startCount` has found that counting is allowed. */
export function countEvent(e: ProgressEvent): void {
  const c = counted(e);
  if (c) send?.(...c);
}

/** Start counting, if it is allowed here: the visit, each screen once, and time with the page in view. */
export function startCount(store: PlayerStore, win: Window): void {
  send = null;
  if (pageMode() !== null) return;
  const nav = win.navigator as Navigator & { globalPrivacyControl?: boolean };
  if (!PLAY_HOSTS.includes(win.location.hostname) || nav.globalPrivacyControl === true) return;
  try { if (knownChild(win.localStorage, new Date())) return; } catch { return; }

  send = (name, data) => {
    if (store.get().settings.familyTable) return; // Family Table mode keeps nothing, and counts nothing
    const payload = {
      website: SITE, hostname: win.location.hostname, url: BASE, title: 'Kitchen Quest', language: nav.language,
      screen: `${String(win.screen.width)}x${String(win.screen.height)}`, ...(name === undefined ? {} : { name, data }),
    };
    win.fetch(SEND, {
      method: 'POST', credentials: 'omit', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'event', payload }),
    }).catch(() => undefined); // offline or blocked: the game never notices
  };

  send();
  send('game_loaded');
  const seen = new Set<string>();
  const screen = () => {
    const { name } = parseRoute(win.location.hash);
    if (!SCREENS.includes(name) || seen.has(name)) return;
    seen.add(name);
    send?.('view_opened', { view: name });
  };
  win.addEventListener('hashchange', screen);
  screen();

  let seconds = 0;
  win.setInterval(() => {
    if (win.document.hidden) return;
    seconds += TICK_SECONDS;
    if (MILESTONES.includes(seconds)) send?.('session_milestone', { seconds });
  }, TICK_SECONDS * 1000);
}
