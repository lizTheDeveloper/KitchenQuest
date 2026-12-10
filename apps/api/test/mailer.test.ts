import nodemailer from 'nodemailer';
import { describe, expect, it } from 'vitest';
import { SmtpMailer } from '../src/mail/mailer.js';
import { parseFrom, SendGridError, SendGridMailer } from '../src/mail/sendgrid.js';

/**
 * N-1: what the SMTP mailer hands the provider. A real nodemailer stream
 * transport builds the MIME message, so the test sees exactly what would go
 * over SMTP.
 */
function streamTransport() {
  const real = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
  const options: object[] = [];
  const raw: string[] = [];
  return {
    options,
    raw,
    async sendMail(opts: object) {
      options.push(opts);
      const info = (await real.sendMail(opts)) as { message: Buffer };
      raw.push(info.message.toString('utf8'));
      return info;
    },
  };
}

describe('SmtpMailer (N-1)', () => {
  it('sends a single text/plain part: no HTML, no tracking pixel, nothing to rewrite', async () => {
    const t = streamTransport();
    const mailer = new SmtpMailer(t, 'Kitchen Quest <login@kitchenquest.test>');
    const link = 'https://play.kitchenquest.test/auth/verify?token=abc';
    await mailer.send({
      to: 'cook@example.com',
      subject: 'Your Kitchen Quest sign-in link',
      text: `Sign in:\n\n${link}\n`,
    });

    // Only the plain text body is passed on: no `html`, `amp`, `attachments`, `headers` or `list`.
    expect(t.options).toEqual([
      {
        from: 'Kitchen Quest <login@kitchenquest.test>',
        to: 'cook@example.com',
        subject: 'Your Kitchen Quest sign-in link',
        text: `Sign in:\n\n${link}\n`,
      },
    ]);
    const [message] = t.raw;
    const contentTypes = message.match(/^content-type:.*$/gim) ?? [];
    expect(contentTypes).toHaveLength(1);
    expect(contentTypes[0]).toMatch(/^content-type: text\/plain; charset=utf-8$/i);
    expect(message).not.toMatch(/text\/html|multipart|<img|<a\s/i);
  });
});

describe('SendGridMailer (N-1)', () => {
  const sent: { url: string; init: RequestInit }[] = [];
  const fakeFetch = (status: number) =>
    (async (url: string, init?: RequestInit) => {
      sent.push({ url, init: init! });
      return new Response(status === 202 ? null : '{"errors":[{"message":"cook@example.com is invalid"}]}', { status });
    }) as typeof fetch;

  it('posts one text/plain part with click, open and subscription tracking off, and the key only in the header', async () => {
    sent.length = 0;
    const link = 'https://play.multiversegames.ai/kitchen-quest/auth/verify?token=abc';
    const mailer = new SendGridMailer('SG.test-key', 'Kitchen Quest <noreply@multiversegames.ai>', fakeFetch(202));
    await mailer.send({ to: 'cook@example.com', subject: 'Your Kitchen Quest sign-in link', text: `Sign in:\n\n${link}\n` });
    expect(sent).toHaveLength(1);
    const { url, init } = sent[0];
    expect(url).toBe('https://api.sendgrid.com/v3/mail/send');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('error');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer SG.test-key');
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toEqual({
      personalizations: [{ to: [{ email: 'cook@example.com' }] }],
      from: { name: 'Kitchen Quest', email: 'noreply@multiversegames.ai' },
      subject: 'Your Kitchen Quest sign-in link',
      content: [{ type: 'text/plain', value: `Sign in:\n\n${link}\n` }],
      tracking_settings: {
        click_tracking: { enable: false, enable_text: false },
        open_tracking: { enable: false },
        subscription_tracking: { enable: false },
      },
    });
    expect(init.body as string).not.toContain('SG.test-key');
    expect(JSON.stringify(mailer)).not.toContain('SG.test-key');
  });

  it('a failed send throws with the status only, never the response body (it names the recipient)', async () => {
    const mailer = new SendGridMailer('SG.k', 'noreply@multiversegames.ai', fakeFetch(400));
    const err = await mailer.send({ to: 'cook@example.com', subject: 's', text: 't' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SendGridError);
    expect((err as SendGridError).status).toBe(400);
    expect((err as Error).message).not.toContain('cook@example.com');
  });

  it('parses the from address', () => {
    expect(parseFrom('Kitchen Quest <noreply@multiversegames.ai>')).toEqual({ name: 'Kitchen Quest', email: 'noreply@multiversegames.ai' });
    expect(parseFrom('noreply@multiversegames.ai')).toEqual({ email: 'noreply@multiversegames.ai' });
  });
});
