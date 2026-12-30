// Kitchen Quest is served at /kitchen-quest/ on play.multiversegames.ai, a host it shares with other games. These scans
// keep every URL the game names under its path and every key it stores under its `kq` prefix (README, "The namespace").
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { KQ_BASE } from './base';

const GAME = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(GAME, 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.ts$/.test(p) && !/\.test\.ts$/.test(p) ? [p] : [];
  });
}
const sources = sourceFiles(SRC).map((f) => ({ rel: relative(SRC, f).split('\\').join('/'), text: readFileSync(f, 'utf8') }));

describe('the base path', () => {
  test('is /kitchen-quest/', () => expect(KQ_BASE).toBe('/kitchen-quest/'));

  test('the web manifest keeps the installed app inside /kitchen-quest/', () => {
    const m = JSON.parse(readFileSync(join(GAME, 'public/manifest.webmanifest'), 'utf8')) as {
      id: string; start_url: string; scope: string; icons: { src: string }[];
    };
    expect(m.scope).toBe(KQ_BASE);
    expect(m.id).toBe(KQ_BASE);
    expect(m.start_url.startsWith(KQ_BASE)).toBe(true);
    for (const i of m.icons) expect(i.src.startsWith(KQ_BASE), i.src).toBe(true);
  });

  test('no source names a root-relative URL: every path is built from BASE', () => {
    // '/api', '/auth', '/sw.js', '/#/kitchen', '/index.html', '/assets/…', '/icons/…' at the host root belong to other games.
    const ROOT_URL = /['"`]\/(api|auth|sw\.js|#\/|index\.html|assets\/|icons\/|manifest\.webmanifest)/;
    const offenders = sources.filter(({ text }) => text.split('\n').some((l) => !/^\s*(\*|\/\/)/.test(l) && ROOT_URL.test(l)));
    // The API client's paths are relative to API_BASE ('/kitchen-quest/api' + '/me').
    expect(offenders.map((o) => o.rel).filter((r) => r !== 'api/client.ts')).toEqual([]);
    expect(ROOT_URL.test("href: '/#/kitchen'")).toBe(true); // the scan itself works
  });
});

describe('origin-shared state is namespaced', () => {
  test('every Web Storage key the source names is a kq. key', () => {
    // Literal keys passed straight to getItem/setItem/removeItem, and the *_KEY constants the rest go through.
    const keys = sources.flatMap(({ rel, text }) => [
      ...[...text.matchAll(/(?:get|set|remove)Item\(\s*(['"`])([^'"`]*)\1/g)].map((m) => [rel, m[2]]),
      // STALL_KEY is a progress-partition prefix inside the stored state, not a storage key.
      ...[...text.matchAll(/(\w+_KEY)\s*=\s*(['"`])([^'"`]*)\2/g)].filter((m) => m[1] !== 'STALL_KEY').map((m) => [rel, m[3]]),
    ]);
    expect(keys.length).toBeGreaterThan(0); // STORE_KEY, its rescue copies, SKIP_SW_KEY
    // One reader of another game's keys: visit counts stay off for anyone Precursors was told is a child.
    const readOnly = (rel: string, k: string) => rel === 'count/count.ts' && k.startsWith('precursors.');
    for (const [rel, k] of keys) expect(k.startsWith('kq.') || k.startsWith('${STORE_KEY}.') || readOnly(rel, k), `${rel}: ${k}`).toBe(true);
    expect(sources.find((s) => s.rel === 'count/count.ts')!.text).not.toMatch(/(?:set|remove)Item/);
  });

  test('nothing clears a whole storage area, and nothing uses IndexedDB, cookies or BroadcastChannel', () => {
    for (const { rel, text } of sources) {
      expect(text, rel).not.toMatch(/(localStorage|sessionStorage|storage|session)\??\.clear\(/i);
      expect(text, rel).not.toMatch(/\bindexedDB\b|document\.cookie|BroadcastChannel/);
    }
  });
});
