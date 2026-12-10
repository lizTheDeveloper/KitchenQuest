import type { CookieSerializeOptions } from '@fastify/cookie';
import { SESSION_COOKIE_OPTIONS } from './session.js';

/**
 * The session cookie's options for the game served under `basePath` (config.basePath, from APP_URL): SESSION_COOKIE_OPTIONS
 * with `Path=/kitchen-quest`, or `Path=/` at a host's root. The game shares its origin (play.multiversegames.ai) with
 * other games, so the cookie is never scoped to the whole host. A path is not a security boundary between pages of one
 * origin; it keeps the cookie off every other game's requests.
 */
export function sessionCookieOptions(basePath: string): CookieSerializeOptions {
  return { ...SESSION_COOKIE_OPTIONS, path: basePath || '/' };
}
