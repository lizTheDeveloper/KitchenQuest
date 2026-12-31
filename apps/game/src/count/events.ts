/**
 * What of the progress log is counted (count.ts says why, and when). Apart from count.ts so that the progress log
 * needs nothing from the file that sends: if a browser refuses to load that one, progress is still kept.
 */
import type { ProgressEvent } from '@kitchenquest/core/engine';

type Data = Record<string, string | number>;
export type Send = (name?: string, data?: Data) => void;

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

let send: Send | null = null;

/** How to send, or null to count nothing. Called by `startCount`. */
export function sendWith(s: Send | null): void { send = s; }

/** Count one accepted progress event. Does nothing until `startCount` has found that counting is allowed. */
export function countEvent(e: ProgressEvent): void {
  const c = counted(e);
  if (c) send?.(...c);
}
