import type { ApiClient } from '../api/client';
import { BASE } from '../base';
import type { ApiResult } from '../api/types';
import { mountAgeScreen } from './age-screen';

const BUSY = "The Bureau couldn't finish that just now. Try again in a moment.";
const OFFLINE = "Couldn't reach the Bureau. Check your connection and try again.";

type VerifyResult = ApiResult<{ user: { id: string; email: string } }>;

/**
 * The page a sign-in link opens (`/kitchen-quest/auth/verify?token=…`). The token is read once into this closure and the
 * address bar is cleaned at once; it is never stored, logged or put in the DOM. Nothing is sent until the
 * player taps a button (login CSRF): no form, no autofocus, no timer. At most one request is in flight.
 */
export function startVerifyPage(opts: {
  doc: Document; location: Location; history: History; client: ApiClient;
  /** Called after a successful sign-in (main uses it to clear a pending sign-out). */
  onSignedIn?: (email: string) => void;
  /** For the age screen's year list (C-39). */
  now?: () => Date;
}): void {
  const { doc, location, history, client } = opts;
  let token: string | null = new URLSearchParams(location.search).get('token');
  history.replaceState(null, '', location.pathname);

  const root = doc.getElementById('verify-main') ?? doc.body;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string) => {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const link = (href: string, text: string) => el('a', { href }, text);

  const h1 = el('h1', {}, 'Sign in to Kitchen Quest');
  // Clickjacking backstop for the headers (frame-ancestors, X-Frame-Options): framed, the button never appears.
  const win = doc.defaultView;
  if (win && win.top !== win.self) {
    token = null;
    root.replaceChildren(h1, el('p', {}, 'This page has to be opened on its own, not inside another page.'));
    return;
  }
  if (!token) {
    const again = el('p');
    again.append(link(`${BASE}#/settings`, 'Ask for a new sign-in link in Settings'));
    root.replaceChildren(h1, el('p', {}, 'This sign-in link is incomplete.'), again);
    return;
  }

  const status = el('p', { id: 'verify-status', role: 'status' });
  const signIn = el('button', { type: 'button', id: 'verify', class: 'btn btn-primary' }, 'Sign me in');
  const panel = el('div', { class: 'panel' });
  panel.append(el('p', {}, 'Tap the button to finish signing in on this device.'), signIn);
  root.replaceChildren(h1, panel, status);

  let inFlight = false;

  const finish = (...nodes: Node[]) => {
    token = null; // used once, whatever happened
    panel.replaceChildren(...nodes);
  };

  /**
   * C-39: the neutral age screen replaces M3's checkbox. The birth year stays in the select on this page: only
   * `ageConfirmed: true` is ever sent. Under 16, the token is dropped, so this page load can't show the form again.
   */
  const showAgeScreen = () => {
    signIn.remove();
    const box = el('div', { class: 'age-screen' });
    panel.replaceChildren(el('p', {}, 'This email address has no Kitchen Quest account yet.'), box);
    mountAgeScreen(box, {
      thisYear: (opts.now?.() ?? new Date()).getFullYear(),
      onOk: () => {
        const create = box.querySelector<HTMLButtonElement>('#create-account');
        if (create) void send(create, true);
      },
      onUnder: () => {
        token = null;
        status.textContent = '';
        panel.replaceChildren(box); // the age screen has already put its under-16 notice in the box
        box.querySelector('h2')?.setAttribute('tabindex', '-1');
        box.querySelector<HTMLElement>('h2')?.focus();
      },
    });
  };

  async function send(button: HTMLButtonElement, ageConfirmed?: true): Promise<void> {
    if (inFlight || !token) return;
    inFlight = true;
    button.disabled = true;
    status.textContent = 'Signing you in…';
    let r: VerifyResult;
    try { r = await client.verify(token, ageConfirmed); } finally { inFlight = false; }
    const email = r.ok ? (r.data as { user?: { email?: unknown } } | null)?.user?.email : undefined;
    if (r.ok && typeof email === 'string') {
      status.textContent = '';
      finish(el('p', {}, `Signed in as ${email}.`), link(`${BASE}#/kitchen`, 'Into the kitchen'));
      opts.onSignedIn?.(email);
      return;
    }
    // A 200 we can't read is treated like a busy server: say so and let the player try again.
    const details = (r.ok ? undefined : r.error.details) as { code?: unknown } | undefined;
    if (r.status === 400 && details?.code === 'age_confirmation_required' && !ageConfirmed) {
      status.textContent = '';
      showAgeScreen();
      return;
    }
    if (r.status === 401) {
      status.textContent = '';
      const again = el('p', {});
      again.append(link(`${BASE}#/settings`, 'Ask for a new sign-in link in Settings'));
      finish(el('p', {}, 'This link has expired or has already been used.'), again);
      return;
    }
    status.textContent = r.status === 0 ? OFFLINE : BUSY;
    button.disabled = false;
  }

  signIn.addEventListener('click', () => { void send(signIn); });
}
