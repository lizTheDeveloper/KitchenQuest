import type { FastifyBaseLogger } from 'fastify';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { createOpenRouterProvider } from './ai/openrouter.js';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import * as schema from './db/schema.js';
import { scheduleRetention } from './jobs/retention.js';
import { loggerOptions } from './logging/redact.js';
import { evaluatedAi } from './mentor/eval-gate.js';
import { LogMailer, SmtpMailer } from './mail/mailer.js';
import { SendGridMailer } from './mail/sendgrid.js';
import { reportRequestErrors, startServerReports } from './report/server-reports.js';
import type { Mailer } from './types.js';

startServerReports(process.env); // first: a crash at boot is reported too
const config = loadConfig(process.env);

// loadConfig guarantees smtpUrl (MAILER=smtp), sendgridApiKey (MAILER=sendgrid) and mailFrom (both), and in production
// refuses MAILER=sendgrid until the mail provider's DPA is recorded as signed (P-11).
const mailer: Mailer =
  config.mailer === 'sendgrid'
    ? new SendGridMailer(config.sendgridApiKey!, config.mailFrom!)
    : config.mailer === 'smtp'
      ? new SmtpMailer(config.smtpUrl!, config.mailFrom!)
      : new LogMailer();

const sql = postgres(config.databaseUrl);
const db = drizzle(sql, { schema });
// loadConfig sets config.ai only with AI_ENABLED=true and, in production, signed DPAs (P-11).
// The provider logs through app.log, which exists once the app is built; it is only called after that.
const aiLog: Pick<FastifyBaseLogger, 'warn'> = {
  warn: (...args: Parameters<FastifyBaseLogger['warn']>) => app.log.warn(...args),
};
// I-3: in production the live AI config must match the recorded passing eval, or the AI stays off (logged loudly).
// The app's logger exists only once the app is built, so the warning is held until then.
const gateErrors: { obj: object; msg: string }[] = [];
const evaluated = evaluatedAi(config.ai, process.env.NODE_ENV, { error: (obj, msg) => gateErrors.push({ obj, msg }) });
const ai = evaluated ? createOpenRouterProvider(evaluated, { fetch, log: aiLog }) : null;
const app = await buildApp({
  config,
  db,
  mailer,
  ai,
  now: () => new Date(),
  logger: loggerOptions(process.env.LOG_LEVEL ?? 'info'),
});

reportRequestErrors(app);
for (const e of gateErrors) app.log.error(e.obj, e.msg);
if (ai && process.env.NODE_ENV !== 'production') app.log.warn('AI enabled outside production: synthetic data only (P-11)');

// C-6: retention runs at boot and hourly; it logs counts only.
const stopRetention = scheduleRetention(db, () => new Date(), app.log);

const stop = async () => {
  stopRetention();
  await app.close();
  await sql.end({ timeout: 5 });
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());

await app.listen({ port: config.port, host: '0.0.0.0' });
