import { processorsNotReady, PROCESSORS_REGISTER } from '../ai/processors.js';
import type { Mailer } from '../types.js';
import type { MailMessage } from './mailer.js';

/**
 * P-11 / N-9: the mail provider is a processor (it holds the address and, for 15 minutes, a sign-in credential).
 * config.ts refuses MAILER=sendgrid in production until `docs/compliance/processors.json` records its DPA as signed.
 */
const MAIL_PROCESSOR_IDS = ['mail-provider'] as const;

export const MAIL_DPA_NOT_SIGNED =
  "the mail provider's (SendGrid) DPA is not signed in docs/compliance/processors.json (P-11, N-9). Record it as signed before MAILER=sendgrid in production.";

/** The mail processor ids whose DPA is not signed (fail closed: a missing or unreadable register counts as unsigned). */
export function mailProcessorNotReady(register: URL = PROCESSORS_REGISTER): string[] {
  return processorsNotReady(MAIL_PROCESSOR_IDS, register);
}

/** SendGrid v3 Mail Send. The one host this module names (processors.test.ts maps it to `mail-provider`). */
const SEND_URL = 'https://api.sendgrid.com/v3/mail/send';

/** 'Kitchen Quest <noreply@multiversegames.ai>' → { name, email }; a bare address → { email }. */
export function parseFrom(from: string): { email: string; name?: string } {
  const m = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(from);
  if (!m) return { email: from.trim() };
  const name = m[1].replace(/^"|"$/g, '');
  return name ? { name, email: m[2] } : { email: m[2] };
}

/** The send failed: an HTTP status only. Never the response body, which providers fill with the recipient address. */
export class SendGridError extends Error {
  constructor(readonly status: number) {
    super(`SendGrid send failed: HTTP ${status}`);
    this.name = 'SendGridError';
  }
}

/**
 * Sends through SendGrid's HTTP API (the same account and pattern as Grocery Pod). N-1, as SmtpMailer: one
 * `text/plain` part, no HTML, so there is no pixel to add and no `<a href>` to wrap; and click, open and subscription
 * tracking are switched off in each request, whatever the account's defaults, so the sign-in link reaches the player
 * byte for byte and SendGrid never stores a redirect for it.
 */
export class SendGridMailer implements Mailer {
  private readonly from: { email: string; name?: string };

  constructor(
    private readonly apiKey: string,
    from: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = 20_000,
  ) {
    this.from = parseFrom(from);
    // Off JSON, so a logged mailer never carries the key.
    Object.defineProperty(this, 'apiKey', { enumerable: false });
  }

  async send(msg: MailMessage): Promise<void> {
    const res = await this.fetchImpl(SEND_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: msg.to }] }],
        from: this.from,
        subject: msg.subject,
        content: [{ type: 'text/plain', value: msg.text }],
        tracking_settings: {
          click_tracking: { enable: false, enable_text: false },
          open_tracking: { enable: false },
          subscription_tracking: { enable: false },
        },
      }),
      // A redirect could carry the message to another host: refuse it.
      redirect: 'error',
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new SendGridError(res.status);
  }
}
