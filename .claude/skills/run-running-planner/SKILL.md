---
name: run-running-planner
description: Build, run, and drive the Running Planner Next.js app (training plan generator + .FIT export). Use when asked to start running-planner, run its dev server, take a screenshot of it, test the plan-creation flow, download a .FIT file, or interact with its UI.
---

Running Planner is a Next.js 16 App Router web app backed by PostgreSQL
(Prisma 7). There is no `chromium-cli` in this environment, so it's driven
via a small Playwright-core REPL at
`.claude/skills/run-running-planner/driver.mjs` — launch it, then send it
`nav` / `fill` / `click` / `screenshot` commands (same vocabulary as
`chromium-cli`).

All paths below are relative to the repo root (`/home/user/Running_entra-nement_plate-forme-`).

## Prerequisites

A PostgreSQL server. This container ships a native Postgres 16 cluster
(no Docker daemon available) — start it and create the app database:

```bash
sudo pg_ctlcluster 16 main start   # if "already online", ignore
sudo -u postgres psql -c "ALTER USER postgres PASSWORD 'postgres';"
sudo -u postgres psql -c "CREATE DATABASE running_planner;"   # ignore "already exists"
```

Node 22 and Chromium are already present in this environment
(`/opt/pw-browsers/chromium`).

## Setup

```bash
npm install                     # runs "prisma generate" via postinstall
echo 'DATABASE_URL="postgresql://postgres:postgres@localhost:5432/running_planner?schema=public"' > .env
npx prisma migrate deploy       # applies prisma/migrations/ (no-op if already applied)
```

`playwright-core` is a devDependency used only by the driver — already
installed by `npm install`.

## Build

```bash
npm run build   # = "prisma generate && next build". Succeeds even without a live DB.
```

## Run (agent path)

Start the dev server in the background, then drive it through the REPL
under tmux:

```bash
npm run dev &   # or use the Bash tool's run_in_background
echo $! > /tmp/dev.pid
timeout 30 bash -c 'until curl -sf http://localhost:3000 >/dev/null; do sleep 1; done'

tmux new-session -d -s app -x 200 -y 50
tmux send-keys -t app 'node .claude/skills/run-running-planner/driver.mjs' Enter
timeout 20 bash -c 'until tmux capture-pane -t app -p | grep -q "driver>"; do sleep 0.5; done'
tmux send-keys -t app 'launch' Enter
timeout 20 bash -c 'until tmux capture-pane -t app -p | grep -q "^launched"; do sleep 0.5; done'
tmux send-keys -t app 'nav http://localhost:3000' Enter
timeout 20 bash -c 'until tmux capture-pane -t app -p | grep -q "nav →"; do sleep 0.5; done'
tmux send-keys -t app 'screenshot 01-home' Enter
timeout 10 bash -c 'until tmux capture-pane -t app -p | grep -q "screenshot:"; do sleep 0.5; done'
```

Commands queue and run one at a time inside the driver (see Gotchas), so
it's safe to fire a whole sequence of `send-keys` calls back-to-back
without waiting between each one — wait once, after the last command, for
its output marker.

Screenshots land in `/tmp/shots/` (override with `SCREENSHOT_DIR`). Stop
the dev server with `kill $(cat /tmp/dev.pid)` when done.

### Commands

| command | what it does |
|---|---|
| `launch` | launch headless Chromium |
| `nav <url>` | navigate |
| `wait-for <css-sel>` or `wait-for text=<substring>` | wait up to 15s |
| `fill <css-sel> <value>` | fill an input (rest of the line is the value) |
| `select <css-sel> <value>` | choose a `<select>` option |
| `click <css-sel>` | click |
| `click-text <text>` | click first element containing text |
| `press <key>` | keyboard key (e.g. `Enter`) |
| `screenshot [name]` | full-page screenshot → `/tmp/shots/<name>.png` |
| `text [css-sel]` | print innerText (body if no selector) |
| `eval <js>` | evaluate JS in the page, print JSON |
| `url` | print current page URL |
| `console [--errors]` | dump captured console/page errors |
| `fetch-fit <href> [name]` | GET a `/api/sessions/<id>/fit` link via the page's request context, save to `/tmp/shots/<name>.fit`, print status/content-type/size |
| `quit` | close browser, exit |

### Golden path (verified this session)

```
launch
nav http://localhost:3000
fill #email driver@example.com
fill #name Plan de test driver
select #raceDistance HALF_MARATHON
fill #raceDate 2026-11-01
fill #sessionsPerWeek 4
fill #thresholdPace 4:30
fill #startVolumeKm 20
fill #peakVolumeKm 50
click button[type="submit"]
wait-for text=Semaine 1
screenshot plan
console --errors
```

This creates a plan, redirects to `/plans/<id>`, renders 17 weeks with
phase badges (Base/Développement/Affûtage), déchange weeks, and a
"Télécharger .FIT" link per session. Grab any `href` from
`a[href^="/api/sessions/"]` (via `eval`) and pass it to `fetch-fit` to
confirm a session's `.FIT` binary downloads (expect `content-type:
application/vnd.ant.fit`, a few hundred bytes).

## Run (human path)

```bash
npm run dev   # → http://localhost:3000. Ctrl-C to stop.
```

## Test

```bash
npm run test:plan-generator   # plan-generator unit tests, no DB needed
npm run build                 # typecheck + prod build, no DB needed
```

## Gotchas

- **`chromium-cli` is not installed here** — that's why this skill ships
  its own minimal REPL driver instead of the usual heredoc-to-`chromium-cli`
  pattern for web apps.
- **tmux `send-keys` fires faster than `page.fill()` resolves.** The
  driver's `readline` "line" handler is async but readline itself does
  not serialize concurrent line events — sending 8 `fill` commands back
  to back without a queue caused the 2nd command's text to land in the
  1st command's still-focused input (observed: email and plan-name text
  concatenated into the "Nom du plan" field). Fixed by chaining every
  command through a `Promise` queue in `driver.mjs`; if you copy this
  driver elsewhere keep that queue.
- **No Docker daemon in this container** — use the native
  `pg_ctlcluster 16 main start` Postgres install, not
  `docker run postgres`.
- **Prisma 7 has no `url` in `datasource db {}` and no bare
  `new PrismaClient()`.** This project uses `@prisma/adapter-pg`
  (`lib/prisma.ts`): `new PrismaPg({ connectionString: process.env.DATABASE_URL })`
  passed as the `adapter` option. `npx prisma generate` needs no
  `DATABASE_URL`; `npx prisma migrate deploy`/`dev` do.
- **`app/generated/prisma/` is gitignored** and regenerated by
  `postinstall`/`build` — if you see "Cannot find module
  '@/app/generated/prisma/client'", run `npx prisma generate`.

## Troubleshooting

- **`ECONNREFUSED` on `localhost:5432`**: Postgres cluster isn't running
  → `sudo pg_ctlcluster 16 main start`.
- **Driver prints `ERROR: launch first`**: you sent a command before
  `launch` finished — wait for the `launched` marker before sending more.
- **`fetch-fit` returns status 404**: the session id in the href is
  stale (plan wasn't actually created) — re-check `console --errors` and
  the plan page screenshot for a red error banner instead.
