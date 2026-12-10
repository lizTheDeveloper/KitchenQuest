import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { KQ_BASE } from './base';

/**
 * The sign-in page carries its token in the URL, so it must never leak it in a Referer header or be stored by
 * a cache. Production sets these in nginx (deploy/security-headers.conf); this plugin does the same for the
 * Vite dev and preview servers. The page also sets `<meta name="referrer" content="no-referrer">` itself.
 */
const VERIFY_HEADERS: Readonly<Record<string, string>> = {
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  // Clickjacking: no other site may frame the "Sign me in" button (a <meta> CSP can't set frame-ancestors).
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
};

/** The sign-in page's path under the game's base: '/kitchen-quest/auth/verify'. */
const VERIFY = `${KQ_BASE}auth/verify`;

export function isVerifyPath(pathname: string): boolean {
  return pathname === VERIFY || pathname === `${VERIFY}/` || pathname === `${VERIFY}/index.html`;
}

type Res = Pick<ServerResponse, 'setHeader'> & { writeHead?: ServerResponse['writeHead'] };

/**
 * Connect middleware (dev and preview). Vite's static server passes its own `Cache-Control` to `writeHead`, which would win
 * over `setHeader`, so on a verify path `writeHead` is wrapped to drop those and set ours.
 */
export function verifyHeaders(req: Pick<IncomingMessage, 'url'>, res: Res, next: () => void): void {
  const url = req.url ?? '';
  const pathname = url.split(/[?#]/)[0];
  if (isVerifyPath(pathname)) {
    // The emailed link is `/kitchen-quest/auth/verify?token=…` (no slash), which Vite's servers would answer with the
    // app's index.html. Serve the page's own file, like nginx's try_files does.
    if (pathname === VERIFY) req.url = `${VERIFY}/index.html${url.slice(pathname.length)}`;
    const ours = new Set(Object.keys(VERIFY_HEADERS).map((k) => k.toLowerCase()));
    const apply = () => { for (const [k, v] of Object.entries(VERIFY_HEADERS)) res.setHeader(k, v); };
    apply();
    const original = res.writeHead?.bind(res);
    if (original) {
      res.writeHead = ((status: number, ...rest: unknown[]) => {
        for (const arg of rest) {
          if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
            for (const k of Object.keys(arg)) if (ours.has(k.toLowerCase())) delete (arg as OutgoingHttpHeaders)[k];
          }
        }
        apply();
        return (original as (...a: unknown[]) => ServerResponse)(status, ...rest);
      });
    }
  }
  next();
}

const REFERRER_META = /<meta name="referrer" content="no-referrer"\s*\/?>/;

/**
 * The verify page's referrer <meta> must be <head>'s first child, before any script or link. The dev server
 * injects `/@vite/client` at the top of <head>, so put the meta back in front.
 */
export function referrerMetaFirst(html: string): string {
  const meta = REFERRER_META.exec(html)?.[0];
  if (!meta) return html;
  return html.replace(meta, '').replace(/<head>/, `<head>${meta}`);
}

/** Dev and preview middleware: on verify paths, no referrer, no caching, and no framing (VERIFY_HEADERS). */
export function kqSecurityHeaders(): Plugin {
  return {
    name: 'kq-security-headers',
    configureServer(server) { server.middlewares.use(verifyHeaders); },
    configurePreviewServer(server) { server.middlewares.use(verifyHeaders); },
    // After Vite's own dev transforms; a no-op for the built page, where the meta is already first.
    transformIndexHtml: { order: 'post', handler: (html) => referrerMetaFirst(html) },
  };
}
