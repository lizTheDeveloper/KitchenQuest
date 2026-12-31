/**
 * What of an error may leave Kitchen Quest: its type, and where in our code it happened. Never its message, which could
 * hold a recipe, an ingredient, a rule or a note (docs/compliance/data-inventory.md, L-2). Every crash goes through here
 * before the reporter sees it, on the page and on the API server.
 */
export const WITHHELD = 'Message withheld';

/**
 * The only other messages that are sent, each one written out here and never copied from the error.
 * The first three are the browser's own words for a bug in our code, with the property name (which can be a recipe's or an
 * ingredient's id) left off. The rest are not bugs: they keep a wording the reporter knows, so that it drops them.
 */
const KNOWN: readonly (readonly [RegExp, string])[] = [
  [/^Cannot read properties of undefined\b/, 'Cannot read properties of undefined'],
  [/^Cannot read properties of null\b/, 'Cannot read properties of null'],
  [/^(?:Maximum call stack size exceeded|too much recursion)/, 'Maximum call stack size exceeded'],
  [/^(?:Failed to fetch|Load failed|NetworkError|network error|cancelled$)/i, 'Failed to fetch'],
  [/^ResizeObserver loop/, 'ResizeObserver loop'],
  [/^Script error\.?$/, 'Script error'],
];

/** One line of a stack: `at name (place:1:2)`, `at place:1:2` (Chromium, Node) or `name@place:1:2` (Firefox, Safari). */
const LINE = /^\s*at (?:.*? \()?(\S+):(\d+):(\d+)\)?$|^[^@]*@(\S+):(\d+):(\d+)$/;
/** A place in code: a web address or a path in plain characters. */
const PLACE = /^(?:https?:\/\/|file:\/\/|node:|\/)[\w@.~+:/-]+$/;

/**
 * The places alone. The message at the top of the stack is cut off first; function names go too, since one can be made
 * from a recipe's id at run time, and the line and column say the same.
 */
function places(error: Error): string {
  const stack = error.stack ?? '';
  const at = error.message === '' ? -1 : stack.indexOf(error.message);
  const out: string[] = [];
  for (const line of (at < 0 ? stack : stack.slice(at + error.message.length)).split('\n')) {
    const m = LINE.exec(line);
    if (!m) continue;
    const place = (m[1] ?? m[4]).replace(/[?#].*$/, '');
    if (PLACE.test(place)) out.push(`    at ${place}:${m[2] ?? m[5]}:${m[3] ?? m[6]}`);
  }
  return out.join('\n');
}

/** A copy of `error` that is safe to send. Anything thrown that is not an Error becomes one with nothing of it inside. */
export function safeError(error: unknown): Error {
  const isError = error instanceof Error;
  const said = isError ? error.message : typeof error === 'string' ? error : '';
  const safe = new Error(KNOWN.find(([re]) => re.test(said))?.[1] ?? WITHHELD);
  // Some classes leave `name` as plain "Error". In the built game class names are one or two letters: not worth sending.
  const type = isError ? (error.name === 'Error' ? error.constructor.name : error.name) : '';
  safe.name = /^[A-Z][A-Za-z]{3,40}$/.test(type) ? type : 'Error';
  safe.stack = isError ? places(error) : '';
  return safe;
}
