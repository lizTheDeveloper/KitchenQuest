import { ERRORS_DSN, folkforkMode, GAME, reportError, safeError, startErrorReports, watchServer } from '@kitchenquest/core/report';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import root from '../../../../package.json' with { type: 'json' };
import { ApiError } from '../errors.js';
import { voiceRegistry } from '../voice/registry.js';

/**
 * Error reports from the API (C-9, C-48; data-inventory L-2): an error's type and where in our code it happened. Its
 * message never leaves (`safeError`), nor anything of the request, the player or the row. Production only, and off
 * until ERRORS_DSN is filled in.
 */
export function startServerReports(env: NodeJS.ProcessEnv, proc: Pick<NodeJS.Process, 'on'> = process, dsn = ERRORS_DSN): void {
  startErrorReports({ dsn: env.NODE_ENV === 'production' ? dsn : '', game: GAME, version: root.version });
  watchServer({
    on: (name: 'uncaughtExceptionMonitor', report: (e: unknown) => void) => proc.on(name, (e: unknown) => { report(safeError(e)); }),
  });
}

/** Whether app.ts's error handler answers this error with a 500 that may be reported: not a refusal, and never the voice socket's. */
function isCrash(err: unknown, req: FastifyRequest): boolean {
  if (err instanceof ZodError || err instanceof ApiError || req.routeOptions.url === '/voice') return false;
  const status = (err as { statusCode?: number }).statusCode;
  return !(status && status >= 400 && status < 500);
}

/**
 * Reports the requests that end in a 500. Nothing is sent for one from classroom or kids mode, from a browser with
 * Global Privacy Control, or from a player this server knows to be in Family Table mode or a child (the voice block).
 * A hook set here and not in app.ts, which the mentor eval's record pins (eval/hash.ts).
 */
export function reportRequestErrors(app: FastifyInstance): void {
  app.addHook('onError', (req, _reply, err, done) => {
    const user = req.user as { id: string } | null; // null until requireUser has run
    const quiet = req.headers['sec-gpc'] === '1' || folkforkMode({ document: { cookie: req.headers.cookie } }) !== ''
      || (user !== null && voiceRegistry.blocked(user.id, Date.now()) !== null);
    if (!quiet && isCrash(err, req)) reportError(safeError(err));
    done();
  });
}
