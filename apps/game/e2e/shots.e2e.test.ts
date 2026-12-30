import { mkdirSync, writeFileSync } from 'node:fs';
import { afterEach, describe, it } from 'vitest';
import { type OpenedApp } from './helpers';
import { SCREENS, openScreen } from './screens';

// Scratch branch only: a picture of every screen at two sizes, and what sticks out of its box.
const OUT = process.env.SHOTS_OUT ?? '/tmp/shots';
mkdirSync(OUT, { recursive: true });
const shard = Number(process.env.SHARD ?? 0), shards = Number(process.env.SHARDS ?? 1);
let app: OpenedApp | null = null;
afterEach(async () => { await app?.close(); app = null; });

const probe = () => {
  const out: string[] = [];
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden'; };
  const d = (e: Element) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).replace(/ /g, '.')}"${(e.textContent ?? '').trim().slice(0, 30)}"`;
  const BOX = '.dialogue,.pan-card,.bureau-form,.quest-panel,.stall-round,.pan-panel,.knife-roll,.apprentice-card,.guest-offer,.visit-card,.confirm-modal,.trail-entry,.plan-slot,.rescue,.pan-disclosure,.recipe-card,.panel';
  for (const el of document.querySelectorAll('button,a,select,input,textarea,p,img,table')) {
    if (!vis(el) || el.closest('.visually-hidden,.typed-full')) continue;
    const box = el.parentElement?.closest(BOX); if (!box || !vis(box)) continue;
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (getComputedStyle(box).overflowY !== 'visible' && box.classList.contains('pan-panel')) { if (a.right > b.right + 1 || a.left < b.left - 1) out.push(`OUT-X ${d(el)} of ${box.className}`); continue; }
    if (a.bottom > b.bottom + 1 || a.right > b.right + 1 || a.left < b.left - 1) out.push(`OUT ${d(el)} of ${box.className} by b=${Math.round(a.bottom - b.bottom)} r=${Math.round(a.right - b.right)}`);
  }
  const btns = [...document.querySelectorAll('button,a,select,input')].filter(vis).filter((e) => !e.closest('.visually-hidden') && !e.classList.contains('skip-link'));
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    if (btns[i].contains(btns[j]) || btns[j].contains(btns[i])) continue;
    if ((btns[i].closest('.overlay-backdrop,.pan-panel') ?? null) !== (btns[j].closest('.overlay-backdrop,.pan-panel') ?? null)) continue;
    const a = btns[i].getBoundingClientRect(), b = btns[j].getBoundingClientRect();
    const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (x > 2 && y > 2) out.push(`OVERLAP ${d(btns[i])} with ${d(btns[j])}`);
  }
  const small = btns.filter((e) => e.tagName === 'BUTTON' && e.getBoundingClientRect().height < 40).map(d);
  if (small.length) out.push(`SMALL ${small.slice(0, 5).join(' | ')}`);
  const e = document.documentElement; if (e.scrollWidth > e.clientWidth) out.push(`HSCROLL ${e.scrollWidth}>${e.clientWidth}`);
  const act = document.activeElement; out.push(`FOCUS ${act ? d(act) : 'none'}`);
  return out;
};

describe('shots', () => {
  SCREENS.forEach((sc, n) => {
    if (n % shards !== shard) return;
    it(`${n} ${sc.label}`, async () => {
      const base = `${String(n).padStart(3, '0')}-${sc.label.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}`;
      const log: string[] = [];
      try {
        app = await openScreen(sc);
        const { page } = app;
        page.on('console', (m) => { if (m.type() === 'warning') log.push(`WARN ${m.text()}`); });
        for (const [w, ht, tag] of [[1280, 800, 'd'], [390, 844, 'm']] as const) {
          await page.setViewportSize({ width: w, height: ht });
          await page.waitForTimeout(700);
          await page.screenshot({ path: `${OUT}/${base}.${tag}.jpg`, type: 'jpeg', quality: 70, fullPage: true });
          await page.screenshot({ path: `${OUT}/${base}.${tag}v.jpg`, type: 'jpeg', quality: 70 });
          for (const l of await page.evaluate(probe)) log.push(`${tag} ${l}`);
        }
        log.push(...app.consoleErrors.map((c) => `ERR ${c}`));
      } catch (e) { log.push(`FAILED ${String(e).slice(0, 300)}`); }
      writeFileSync(`${OUT}/${base}.txt`, log.join('\n'));
    });
  });
});
