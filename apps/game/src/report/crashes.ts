/**
 * Crashes, from the page's first moment. main.ts imports this before anything else. The reporter's own code loads after
 * first paint (report.ts), so what goes wrong before that waits here, in memory.
 */
let take: ((error: unknown) => void) | null = null;
const waiting: unknown[] = [];

/** Something broke. For an error the game caught itself, too. */
export function crashed(error: unknown): void {
  if (take) take(error);
  else if (waiting.length < 5) waiting.push(error);
}

/** From now on `f` gets every crash, starting with the ones that waited. */
export function takeCrashes(f: (error: unknown) => void): void {
  take = f;
  for (const e of waiting.splice(0)) f(e);
}

if (typeof window !== 'undefined') { // some tests import the shell without a page
  window.addEventListener('error', (e) => { crashed(e.error ?? e.message); });
  window.addEventListener('unhandledrejection', (e) => { crashed(e.reason); });
}
