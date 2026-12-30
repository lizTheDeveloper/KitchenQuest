// The production path deploy (docker-compose.prod.yml, apps/game/deploy/nginx.conf): Kitchen Quest at
// https://play.multiversegames.ai/kitchen-quest/ on the games server's shared Traefik. The nginx and Traefik behaviour
// itself is checked by serving the image (README, "Deploying"); these pin the pieces that make it work.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from 'yaml';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const nginx = read('../deploy/nginx.conf');
const compose = parse(read('../../../docker-compose.prod.yml')) as {
  services: Record<string, { labels?: string[]; networks?: string[]; container_name?: string; env_file?: string }>;
};

describe('Traefik (docker-compose.prod.yml)', () => {
  const labels = new Map((compose.services.web.labels ?? []).map((l) => l.split(/=(.*)/s).slice(0, 2) as [string, string]));

  test('routes PathPrefix(/kitchen-quest) on play.multiversegames.ai to the web container at priority 200, https only', () => {
    const rule = 'Host(`play.multiversegames.ai`) && PathPrefix(`/kitchen-quest`)';
    expect(labels.get('traefik.http.routers.kitchen-quest-ai.rule')).toBe(rule);
    expect(labels.get('traefik.http.routers.kitchen-quest-ai.entrypoints')).toBe('https');
    expect(labels.get('traefik.http.routers.kitchen-quest-ai.priority')).toBe('200');
    expect(labels.get('traefik.http.routers.kitchen-quest-ai.tls.certresolver')).toBe('letsencrypt');
    expect(labels.get('traefik.http.routers.kitchen-quest-ai-http.rule')).toBe(rule);
    expect(labels.get('traefik.http.routers.kitchen-quest-ai-http.middlewares')).toBe('kitchen-quest-redirect');
    expect(labels.get('traefik.http.middlewares.kitchen-quest-redirect.redirectscheme.scheme')).toBe('https');
    expect(labels.get('traefik.docker.network')).toBe('coolify');
  });

  test('adds the trailing slash, then strips the prefix', () => {
    expect(labels.get('traefik.http.routers.kitchen-quest-ai.middlewares')).toBe('kitchen-quest-slash,kitchen-quest-strip');
    expect(labels.get('traefik.http.middlewares.kitchen-quest-strip.stripprefix.prefixes')).toBe('/kitchen-quest');
    const re = new RegExp(labels.get('traefik.http.middlewares.kitchen-quest-slash.redirectregex.regex')!.replace('$$', '$'));
    expect(re.test('https://play.multiversegames.ai/kitchen-quest')).toBe(true);
    expect(re.test('https://play.multiversegames.ai/kitchen-quest/')).toBe(false);
    expect(re.test('https://play.multiversegames.ai/kitchen-quest/#/map')).toBe(false);
  });

  test('only the web container is on the shared network; the API and database are not', () => {
    expect(compose.services.web.networks).toContain('coolify');
    expect(compose.services.api.networks).not.toContain('coolify');
    expect(compose.services.db.networks).not.toContain('coolify');
    expect(compose.services.api.labels).toBeUndefined();
    expect(compose.services.api.container_name).toBe('kitchen-quest-api');
    expect(compose.services.api.env_file).toBe('deploy/.env');
  });
});

describe('nginx (apps/game/deploy/nginx.conf)', () => {
  test('serves /kitchen-quest/... like /..., so it works whether or not Traefik strips the prefix', () => {
    expect(nginx).toContain('rewrite ^/kitchen-quest(/.*)$ $1 last;');
    expect(nginx).toContain('location = /kitchen-quest { return 301 /kitchen-quest/; }');
  });

  test('hands /api/* to the API without the /api prefix, on the private network', () => {
    expect(nginx).toMatch(/location \/api\/ \{\s+#[^\n]*\n\s+proxy_pass http:\/\/kitchen-quest-api:3000\/;/);
  });

  test('never logs a query string (the sign-in token)', () => {
    expect(nginx).toMatch(/log_format kq_noquery '[^']*\$uri[^']*'/);
    expect(nginx).not.toMatch(/log_format[^;]*\$request(_uri)?\b/);
    expect(read('../deploy/security-headers.conf')).toMatch(/location \^~ \/auth\/verify \{[^}]*access_log off;/);
  });
});

describe('classroom mode (nginx)', () => {
  const headers = read('../deploy/mode-headers.conf');
  const csp = /Content-Security-Policy "([^"]*)"/.exec(headers)![1];
  const modeOf = (() => {
    const rules = [.../map \$args \$kq_mode \{([\s\S]*?)\n\}/.exec(nginx)![1].matchAll(/^\s+"~\*(.+)"\s+([a-z-]+);$/gm)];
    return (args: string) => rules.find((r) => new RegExp(r[1], 'i').test(args))?.[2] ?? '';
  })();

  test.each([
    ['mode=classroom', 'classroom'], ['MODE=Classroom', 'classroom'], ['classroom=1', 'classroom'], ['a=b&classroom=true', 'classroom'],
    ['mode=kids', 'kids'], ['kids=TRUE', 'kids'], ['mode=kids-ai', 'kids-ai'], ['mode=classroom-ai', 'classroom-ai'],
    ['mode=classroom&kids=1', 'kids'], ['mode=classroom-ai&mode=kids-ai', 'kids-ai'],
    ['', ''], ['mode=party', ''], ['mode=classroomx', ''], ['classroom=0', ''], ['token=mode=kids', ''],
  ])('?%s is "%s"', (args, want) => { expect(modeOf(args)).toBe(want); });

  test('loads nothing but the built game: no other host, not the visit counter (/a/), not the API', () => {
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).not.toContain("'self';");
    for (const src of csp.match(/\S*\/\S*/g)!) expect(src).toMatch(/^\$http_host\/kitchen-quest\/(assets|icons)\/;?$/);
    expect(headers).toContain('Referrer-Policy "no-referrer"');
    expect(headers).toContain('Cache-Control "no-store"');
  });

  test('the page it edits still holds what it looks for', () => {
    const page = read('../index.html');
    for (const [, find] of nginx.matchAll(/sub_filter '([^']+)'/g)) expect(page).toContain(find);
    expect(read('../deploy/not-in-list.html')).toContain('<html lang="en">');
  });
});
