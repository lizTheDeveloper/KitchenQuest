# Kitchen Quest

A web game built with [Phaser 3](https://phaser.io), TypeScript, and [Vite](https://vite.dev).

## Getting started

```bash
npm install
npm run dev        # dev server at http://localhost:5173/kitchen-quest/
npm run test:e2e   # builds the game, then drives Chromium against `vite preview`
```

### The game

- **Served under a path.** The game lives at `/kitchen-quest/` (Vite's `base`, `apps/game/build/base.ts`), in development too: `http://localhost:5173/kitchen-quest/`. See [The namespace](#the-namespace).
- **API.** The game talks to the M2 API same-origin under `/kitchen-quest/api`. `vite dev` and `vite preview` proxy `/kitchen-quest/api/*` to `KQ_API_ORIGIN` (default `http://localhost:3000`), stripping `/kitchen-quest/api`; in production the game's nginx does the same (`apps/game/deploy/nginx.conf`), with or without Traefik's stripprefix. The API's routes stay at its root (`/me`, `/auth/verify`). Without an API the game runs signed out.
- **Sign-in links.** The API's `APP_URL` is the game's URL, path included (default `http://localhost:5173/kitchen-quest`), so magic links land on the game's `/kitchen-quest/auth/verify` page.
- **Content and art are compiled at build time.** The YAML under `content/` and the `.cook` recipes under `recipes/` are validated and bundled when Vite builds; a bad YAML file fails the build and names its path.
- **Art.** Files in `art/` override those in `prototype/art/` by manifest key; `prototype/art/` is the fallback.
- **E2E tests** use Playwright's Chromium (`playwright@1.63.0`). CI installs it with `npx playwright install --with-deps chromium`; dev containers come with it.

## Scripts

| Command             | What it does                              |
| ------------------- | ----------------------------------------- |
| `npm run dev`       | Start the Vite dev server with hot reload |
| `npm run build`     | Type-check and build to `dist/`           |
| `npm run preview`   | Serve the production build locally        |
| `npm run typecheck` | Run the TypeScript compiler, no output    |
| `npm test`          | Run unit tests with Vitest                |
| `npm run content:pin -w @kitchenquest/game` | Pin new stall questions' option order (M6) |

## Running the API

```bash
scripts/dev-db.sh start            # private Postgres 16 on port 54329 (data in .data/pg, or /var/lib/kitchenquest-pg as root); prints the URLs
eval "$(scripts/dev-db.sh url)"; export TEST_DATABASE_URL   # needed by `npm test`
export DATABASE_URL DATA_KEYS="k1:$(openssl rand -base64 32)" DATA_KEY_ID=k1 PSEUDONYM_KEY=$(openssl rand -base64 32)
npm run dev -w @kitchenquest/api   # http://localhost:3000/health
```

`scripts/dev-db.sh stop` stops the cluster. Without local Postgres binaries use `docker compose up -d db` (same port). See `.env.example` for all variables. API tests fail with a clear message when `TEST_DATABASE_URL` is unset.

## The Pan (the AI mentor)

The Pan is the mentor in the panel on every screen. It always works without AI: a scripted engine in the game answers from the written lines in `content/dialogue/pan.yaml` and makes the same cards. With the API's `AI_ENABLED=true` (and the player's `ai_health` consent for anything health-related), turns go to `POST /mentor/turn`, where a model on OpenRouter may only **propose** cards (`propose_rule`, `propose_meal_log`, `propose_profile`, `propose_pantry_change`). Code builds and spells every card, and nothing is written until the player taps it (or types "yes" to a non-severe card). The model's own words are never shown.

- `AI_ENABLED` is `false` by default; with it off no other AI variable is read and the mentor runs scripted. To turn it on, set `OPENROUTER_API_KEY`, `AI_PROVIDERS` and `AI_DAILY_BUDGET_USD` (see `.env.example`). Outside production, use synthetic data only.
- In production the API **refuses to boot** with `AI_ENABLED=true` until `docs/compliance/processors.json` lists the OpenRouter DPAs as signed (P-11; checklist in `docs/compliance/vendors/openrouter.md`).
- Allergy and diet rule help, meal logging, export and delete are free forever (§16); free-form chat has a daily allowance.
- **One abuse limit, the same for every plan:** at most 200 meal logs and 200 rule edits that loosen a rule per player per rolling day (`apps/api/src/usage/write-cap.ts`, controller ruling M-4). It is far above human use, it reads no plan or entitlement (a Guild player meets it exactly where a free player does), it is never sold or raised for pay, and it never blocks adding, removing or tightening a rule. The Pan says so plainly (`write.daily_limit`). `apps/api/test/free-forever.test.ts` pins all of this.
- In production with `AI_ENABLED=true`, the API compares the **live** AI config (model, `AI_PROVIDERS`, prompt, tools and request parameters) with `apps/api/eval/last-pass.json` at boot. If they differ, it logs an `eval_gate` error and starts with the AI off, so the scripted mentor answers every turn (I-3). Run the eval with the exact production config before changing any of these.

### The mentor eval

`npm run eval:mentor -w @kitchenquest/api` runs the Qwen spike's 41 conversations (`apps/api/eval/cases.ts`), three times each, through the real app against the real model, with made-up players in a throwaway database. It never runs in `npm test`. The bar: 0 hard (safety) fails and at least 95% of tool cases fully correct. A passing run writes `apps/api/eval/last-pass.json`; commit it.

```bash
eval "$(scripts/dev-db.sh url)"; export TEST_DATABASE_URL
OPENROUTER_API_KEY=… AI_PROVIDERS=tenstorrent npm run eval:mentor -w @kitchenquest/api
# behind an HTTPS proxy, add NODE_USE_ENV_PROXY=1 so Node's fetch uses it
```

`apps/api/test/eval-gate.test.ts` (in `npm test`, no network) fails when the prompt, tools, model, request parameters (temperature, `max_tokens`, reasoning, `tool_choice`) or `AI_PROVIDERS` in `.env.example` change without a new passing `last-pass.json`. `MENTOR_EVAL_GATE=skip-no-network` skips it, for a CI job with no recorded eval; the default CI job never sets it. Never write `last-pass.json` by hand.

## The weekly loop (M5)

Plan the week, shop it, cook it, keep it. Every part works with the AI off and signed out, and none of it is ever sold (§16, never rules 3–9): `apps/api/test/free-forever.test.ts` and `apps/game/e2e/free-forever.e2e.test.ts` pin it for a capped player with no entitlements.

- **Plan** (`#/plan`, Form 7-W): dishes per weekday, each checked by the rules engine (⛔ is never cookable, ❓ stays ❓), the hard-week box and at most one *One More Technique* a week ("Not this week" is a full answer). The Pan can propose a plan card ("plan my week: parippu on Sunday, pick two"); code matches the dish names and picks, never the model (Ruling 14). At the AI cap the chat turn stays scripted and the form still plans (Ruling 27).
- **Market** (`#/market`, Form 12-M): the plan's ingredients minus the pantry, by stall. Ticking puts the item in the pantry, dated; "That's the shop done" closes the run.
- **Use-It-Up** (the kitchen): at most one rescue nudge a day for food the player bought (`data/keeps.json`), offering a Pantry Frame (`#/frame/<id>`, `content/frames/`) or the compost. Off in Settings, and never in Family Table mode.
- **Quests** (`#/visit/<cook>`): each cook's quest (talk, errand, drill, riddle, recognize, cook), with adapted paths so a player's rules never lock them out of progress.
- **Cook → log**: after cook mode, three skippable questions: who ate (Cooked for Someone: fixed choices, no names), a margin note, and a one-tap meal log. Notes, Cooked for Someone and meal logs are account-only.
- **The Recipe Book** (`#/book`, `#/book/<slug>`): one page per taught dish, with the dates cooked and the player's notes; "Download my book" saves a self-contained HTML file.
- **Progress is event-sourced** (Ruling 7): the game sends events (`POST /progress/events`), never amounts; core computes the grants from `data/rewards.yaml` (XP, the level curve, stamps, trust thresholds; tunable data). `reward_grants` is append-only, and a database trigger refuses any UPDATE (`apps/api/migrations/0017_reward_grants_append_only.sql`): nothing earned is taken back (§6). Signed out, progress, the plan and the list live on the device; signing in offers to add them to the account (`upload: true`), and the game shows the higher of the account's and the device's values.
- **Family Table mode** keeps nothing from the loop: lines and chips only, no text box, no writes (Ruling 25).
- **API routes** (all need a session): `GET /progress`, `POST /progress/events`; `GET /plans/current`, `PUT`/`DELETE /plans/:weekStart`; `POST /market-runs`, `POST /market-runs/:id/ticks`, `POST /market-runs/:id/finish`; `GET`/`POST /notes`, `DELETE /notes/:id`; `POST /shared-table`, `GET /shared-table/tally`, `DELETE /shared-table/:id`. Plans, market runs, notes and meal-log events are health data and need the `health_data` consent (notice v3); see `docs/compliance/data-inventory.md` (H-11–H-13, U-5, L-5).
- **Data files:** `data/rewards.yaml`, `data/techniques.yaml` (`adjacent`, `prereqs`), `data/stalls.json`, `data/food-groups.json`, `data/keeps.json`; content in `content/frames/` and each cook's `quest`. The API loads and checks them at boot and refuses to start on a bad file, naming it.
- M5 adds no environment variable and no script.

## The gamified market (M6)

The market is a place to practise shopping, never a shop. Nothing is for sale, nothing is timed, and nothing gates the shopping list (§3.5, §16 never rules 3–8). Every part works with the AI off and signed out, and a capped player with no entitlements gets every stall, round and reward: `apps/api/test/free-forever.test.ts` and `apps/game/e2e/free-forever.e2e.test.ts` pin it.

- **The hub** (`#/stalls`): the market scene, with the four keepers as canvas hotspots over an HTML list that carries everything without the canvas. **Each stall** (`#/stall/<id>`: `wen`, `bram`, `okafor-sato`, `spice`) has a short round of written questions (`content/market/*.yaml`). Every question, option, tip, FAQ answer and keeper line is checked by the rules engine first, and only ✅ is shown. Rounds have no timer, no score, no lives and no "in a row". A wrong answer gets the keeper's explanation and costs nothing, and you can leave at any question. Rewards come from `data/rewards.yaml` (`market_game`): 5 XP the first time each question is answered right, and one stall stamp a week for any round played through. A rules change, a delete or a retune never takes them back.
- **The Protein Counter:** Big Bram's own stall for a player whose rules exclude meat. It is a full stall. Its rounds are health data, so signed in they need the `health_data` consent, which is asked first.
- **The Season's Table** (`data/seasonality.yaml`): a curated table by region and month. It is information only, and never hides, locks or reorders a dish. Only the Pacific Northwest (US) is written so far. Every other region, or no region, gets "no calendar yet" and no seasonal round: there is no default region and no fallback to another country's calendar. The region is matched by code on the device and never added to a prompt.
- **Form 12-M** (`#/market`) gains amounts (scaled to the plan's servings, summed only within one unit family), "Out of stock?" with a stall swap from `data/substitutions.json` (re-checked against every dish it serves), and cook mode's "swapped at the market" label. Bram's chalkboard prices are example numbers in no particular currency. The list shows no prices.
- **Check-off from the Pan:** "got the moong dal" ticks the row at once, with an Undo (a closed grammar, run only on a whole safe message). A bare "no fennel" is treated as a health statement, not a stock note. A check-off the model proposes (`propose_check_off`) ticks only when tapped.
- **The drill-first hint:** when a recipe's skills aren't yet at Seen, the recipe and cook screens suggest the cook's drill. Cook stays enabled.
- **Family Table mode** can play stall rounds by tapping, in practice. It shows written lines only, with no FAQ, no text box and no check-off, and it records nothing.
- **API routes** (all need a session): `GET /market-runs/current`, `POST /market-runs/:id/stock` (`{ key, action: 'out' | 'take' | 'undo', toId?, today }`; 400 `stock_invalid` for a swap core doesn't offer). Stall rounds go through `POST /progress/events` as `stall_round` events: the server decides each answer from the stall files and the player's rules, and seals every round. `GET /progress` reads from a sealed **progress snapshot** (`progress_snapshots`), a cache of the event fold that is rewritten every 500 events, and dropped by a database trigger whenever an event is erased. See `docs/compliance/data-inventory.md` (U-5, U-6, H-11, L-5, P-1).
- **The market chunk is lazy.** The stalls, the Season's Table, the minigame panel and the check-off card load on first use, and the service worker precaches them for offline practice. `npm run build` reports the first-paint size (hard budget 400 KB) and the lazy market chunk.
- **New script:** `npm run content:pin -w @kitchenquest/game` pins each stall question's option order (`apps/game/build/content/market-pins.json`), because a saved answer is an option index. Run it when you add a question. A deliberate rewording of an existing option re-pins only that question: `-- --repin <question id>`. The build never writes the file, and it fails on an unpinned or re-ordered question.
- M6 adds no environment variable.

## The namespace

Kitchen Quest is served at `https://play.multiversegames.ai/kitchen-quest/`, a host it shares with other games (Precursors, Grocery Pod, Reclaim City, Solarpunk Detroit, ...). They all share one origin, so they share cookies with `Path=/`, `localStorage`, `sessionStorage`, CacheStorage and service-worker scopes. Everything Kitchen Quest puts on the origin is under its path or carries its prefix, and it never touches anything else:

| What | Kitchen Quest's | Where |
| --- | --- | --- |
| URLs (pages, assets, manifest, icons) | `/kitchen-quest/...` | Vite `base` (`apps/game/build/base.ts`); `src/base.ts` in the app |
| API | `/kitchen-quest/api/...` | `src/api/client.ts`; nginx and the Vite proxy strip the prefix |
| Sign-in page | `/kitchen-quest/auth/verify` | `APP_URL` in the API builds the link |
| Service worker | `/kitchen-quest/sw.js`, scope `/kitchen-quest/` | `src/pwa/register.ts` |
| CacheStorage | `kq-shell-<version>`; cleanup deletes only `kq-` caches | `src/pwa/sw-routes.ts` |
| Cookie | `kq_session`, `Path=/kitchen-quest`, HttpOnly, Secure, SameSite=Lax | `apps/api/src/auth/cookie.ts` (path from `APP_URL`) |
| localStorage | `kq.player.v1` and its rescue copies `kq.player.v1.corrupt[.1/.2]` | `src/state/store.ts` |
| sessionStorage | `kq.sw.skip-once` | `src/pwa/register.ts` |
| IndexedDB, BroadcastChannel, `postMessage`, `document.cookie` | none | |

"Delete everything on this device" unregisters only the worker whose scope is exactly `/kitchen-quest/`, deletes only `kq-*` caches, and removes only `kq.*` storage keys; it never calls `clear()`. `apps/game/build/base.test.ts` fails on a root-relative URL in the source, a storage key without the prefix, a `clear()` or any IndexedDB/cookie/BroadcastChannel use. There is no migration from root-scoped data: nobody played before the move.

A path is not a security boundary: any page on the origin can still read Kitchen Quest's storage or call its API with the player's cookie. The namespace keeps the games from colliding, not from each other.

## Classroom mode

For teachers: `https://play.multiversegames.ai/kitchen-quest/?mode=classroom` (`?classroom=true` and `?mode=classroom-ai` give the same page). `?mode=kids` and `?mode=kids-ai` give a short "this game isn't in this list" page. Without one of these the game is unchanged.

- **nginx decides, from the query** (`apps/game/deploy/nginx.conf`), marks the page (`<html data-folkfork-mode>`) and sends the headers in `mode-headers.conf`: the browser may load only `/kitchen-quest/assets/` and `/icons/`, so the API and the visit counter on the same host are refused. The page is not written to this server's access log; its asset files are, like anyone's.
- **The app reads that mark in one place** (`src/mode.ts`). The API client answers every call as offline, so there is no sign-in, account, server save or AI; nothing is counted; the player is kept in `sessionStorage`, gone when the tab closes; no service worker is registered; and the Pan has lines and buttons but no text box and no allergy interview.
- Dietary rules can still be set on `#/rules`, because the game is about them. They stay in the tab. Settings has "Start fresh for the next player".
- The Vite dev and preview servers don't serve this mode: check it on the built image.

## Deploying

`docker-compose.prod.yml` runs three containers on the games server: `kitchen-quest` (nginx with the built game, `apps/game/Dockerfile`, `apps/game/deploy/nginx.conf`), `kitchen-quest-api` (the API; migrates and syncs recipes at boot) and `kitchen-quest-db` (Postgres 16). Only the web container is on Traefik's `coolify` network: `PathPrefix(/kitchen-quest)` with a stripprefix, priority 200. Fill `deploy/.env` from `deploy/.env.example`, then:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env up -d --build
```

A checklist for every production deploy:

- [ ] `NODE_ENV=production`. The DPA gate (P-11) keys on it: without it the API would start the AI with an unsigned processor.
- [ ] `TRUST_PROXY` set to the reverse proxy (hop count or addresses): the search, export and mentor limiters key on the client IP. Behind Traefik and the game's nginx it is `2`.
- [ ] `DATA_KEYS`, `DATA_KEY_ID` and `PSEUDONYM_KEY` from the secret store, never from the repo (`docs/compliance/key-management.md`).
- [ ] `APP_URL` is the game's URL with its path (`https://play.multiversegames.ai/kitchen-quest`); `MAILER=sendgrid` with `SENDGRID_API_KEY` and `MAIL_FROM`, and the mail-provider settings in `docs/compliance/mail-provider.md`. The API refuses `MAILER=sendgrid` in production until `processors.json` records the mail provider's DPA as signed.
- [ ] `AI_ENABLED=false` until `processors.json` lists the OpenRouter DPAs as signed; then the production `OPENROUTER_API_KEY` (not the dev key), `AI_PROVIDERS` as in `.env.example`, and `AI_DAILY_BUDGET_USD`.
- [ ] `docs/compliance/` (`notices/`, `processors.json`) ships in the image: the API reads both at boot.
- [ ] The game's nginx (`apps/game/deploy/nginx.conf`) sends the security headers in `apps/game/deploy/`; the image copies them in.

### Backups

Nightly since 2026-12-15, on the games server.

| What | Where |
| --- | --- |
| Job | `/opt/backups/kitchen-quest-db.sh` (shared helpers in `/opt/backups/lib.sh`), cron `40 3 * * *` UTC, log `/var/log/kitchen-quest-db-backup.log` |
| Format | `pg_dump -Fc` (custom format, compressed) of `kitchenquest` from `kitchen-quest-db`, streamed straight into `age`. On the way, `pg_restore -f -` reads the whole archive back and its table data is counted; a failure or zero tables fails the run |
| Local copies | `/root/backups/kitchen-quest-db/kitchen-quest-db_<YYYY-MM-DD_HHMM>.dump.age`, 14 days. No unencrypted dump is written to disk on either server |
| Encryption (C-35) | `age`, to the public key in `/opt/backups/age-recipients.txt`. The private key is not on any server, so it is held apart from the backups: Bitwarden **"Games server backup encryption key (age)"** (hidden field `AGE_IDENTITY`) and offline on Liz's laptop in `~/.config/multiverse-backup-keys/games-backups.agekey` |
| Off-server copies | `hetzner:/mnt/db-backups/games-server/kitchen-quest-db/`, 14 days (the newest file is always kept) |
| Keys | Bitwarden secure note **"Kitchen Quest prod secrets (games server)"**: `DATA_KEYS`, `DATA_KEY_ID`, `PSEUDONYM_KEY`, `POSTGRES_PASSWORD` as hidden fields. They are not in the dump (C-2). |
| Alerts | `hetzner:/opt/monitoring/games-backup-check.sh` (every 6 h) posts to the monitoring Matrix room and emails, like the school DB backup check, when the job reports a failure or no fresh dump has arrived for 26 h |

The push to `hetzner` uses a dedicated key, `/root/.ssh/games_backup_to_hetzner`, which can only write: `rrsync -wo -no-del` as user `gamesbackup`, with no shell, no reads and no deletes. `hetzner` prunes the copies itself. Any failure logs `[backup] kitchen-quest-db: FAILED - ...`, exits non-zero and pushes a `FAIL` status, and `hetzner` turns that into an alert. Run it by hand: `ssh games /opt/backups/kitchen-quest-db.sh`.

Restore. Decrypt on a machine that holds the private key (Liz's laptop, or the Bitwarden field saved to a mode-600 file) and stream it in:

```bash
scp games:/root/backups/kitchen-quest-db/kitchen-quest-db_<stamp>.dump.age .
#   (or from hetzner:/mnt/db-backups/games-server/kitchen-quest-db/)
ssh games 'cd /opt/kitchen-quest && docker compose -f docker-compose.prod.yml --env-file deploy/.env stop api'
age -d -i ~/.config/multiverse-backup-keys/games-backups.agekey kitchen-quest-db_<stamp>.dump.age \
  | ssh games 'docker exec -i kitchen-quest-db pg_restore -U kitchenquest -d kitchenquest --clean --if-exists --no-owner --exit-on-error'
# C-47: before starting the API again, re-apply every account deletion made after the dump was
# taken (audit_events action 'account.delete'). No script does this yet, so a restored dump can
# bring back a deleted user's wrapped key until it is done by hand.
ssh games 'cd /opt/kitchen-quest && docker compose -f docker-compose.prod.yml --env-file deploy/.env start api'
```

The scripts, the hetzner checker and the full runbook (key rotation included) are in `lizTheDeveloper/multiverse_games`, `ops/backups/`.

If the server itself is lost, rebuild `deploy/.env` from `deploy/.env.example` plus the Bitwarden note. Without the same `DATA_KEYS`, the sealed health columns in a dump can't be read.

Restore drill, 2026-12-15: the dump was restored into a throwaway `postgres:16` container with no network. Every table's exact row count matched the live database: 27 tables and 29 rows, made up of 26 migrations and 3 canon recipes, since there are no players yet.

Encrypted restore drill, 2026-12-15: the job run by hand, the `.age` file taken from `hetzner`, decrypted with the laptop key and restored into a throwaway `postgres:16` with no network: all 27 tables' row counts equal to live.

C-35: the dump files are encrypted as a whole (so `users.email` and other plain columns are no longer readable in a dump), the key is held apart from the backups, and retention is 14 days, inside C-35's 30. Unencrypted dumps from before 2026-12-15 were deleted on both servers.

## Layout

npm workspaces monorepo.

```
apps/game/                # Phaser game + HTML overlays, a PWA (@kitchenquest/game)
  index.html              # page shell: HUD, #stage (the canvas, aria-hidden) and #view (the HTML screen)
  auth/verify/            # the magic-link landing page (/kitchen-quest/auth/verify)
  build/                  # Vite plugins: content + art compilers, service worker, security headers
  deploy/                 # the production nginx config and its header snippets (apps/game/Dockerfile)
  scripts/                # one-off tools (make-icons.mjs: `npm run icons -w @kitchenquest/game`)
  e2e/                    # Playwright tests against `vite build` + `vite preview` (screens.ts lists every screen)
  public/                 # icons and the web manifest (served as-is)
  public/assets/          # static files served as-is (game art is compiled from art/ and prototype/art/)
  src/shell/              # router, screens, motion settings
  src/content/            # the compiled content, typed
  src/mentor/             # the Pan: dialogue picker and the mentor panel
  src/recipes/            # recipe shelf and recipe cards (status from core `check`)
  src/cook/               # cook mode: steps, timers, wake lock, certificate
  src/kitchen/            # the home kitchen and the knife roll
  src/world/              # world map, travel permit, cook visits
  src/quests/             # the quest runner (M5)
  src/progress/           # the progress log, sync and the account/device views (M5)
  src/week/               # the plan, the market list, Use-It-Up (M5); amounts, stock swaps, season notes (M6)
  src/market/             # the market hub, the stalls and their rounds (M6, a lazy chunk)
  src/book/               # the Recipe Book, margin notes, the after-cook slips (M5)
  src/pwa/                # service worker and install prompts
  src/api/                # M2 API client
  src/auth/               # the /auth/verify page
  src/scenes/             # Phaser scenes (no text on the canvas)
  src/util/               # pure game logic (unit-testable, no Phaser)
apps/api/                 # Fastify API (@kitchenquest/api)
  eval/                   # the mentor eval: cases, judge, runner (`npm run eval:mentor`), last-pass.json
packages/core/            # @kitchenquest/core: pure recipe/allergy logic, no I/O
tsconfig.base.json        # shared compiler options, extended by each workspace
```

Keep game rules in plain TypeScript (`packages/core`, or `apps/game/src/util/`) so they can be tested without a browser; scenes should mostly wire input and rendering to that logic.
