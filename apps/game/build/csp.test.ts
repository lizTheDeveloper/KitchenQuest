// Where the built game may send anything: its own API, and the studio's feedback and error services (data-inventory L-2, L-10).
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const connect = (page: string) => /connect-src ([^;"]*)/.exec(readFileSync(new URL(page, import.meta.url), 'utf8'))?.[1].split(' ');

test('the game may reach its own host and the studio\'s two services, by name', () => {
  expect(connect('../index.html')).toEqual([
    "'self'", 'https://feedback.multiversegames.ai', 'https://feedback.multiversestudios.xyz', 'https://errors.multiversegames.ai',
  ]);
});

test('the sign-in page, whose address holds a token, reaches only its own host', () => {
  expect(connect('../auth/verify/index.html')).toEqual(["'self'"]);
});
