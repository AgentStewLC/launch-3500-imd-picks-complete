# Free sports and odds feeds: no-code setup (Cloudflare free tier)

All keys live only in the settlement Worker as Cloudflare **secrets**; the static site never contains them. After a secret
is saved the next cron pass (one per minute) uses it; nothing else needs to be switched on.

| Feed | Sports | Sign up (free) | Free quota (as published, re-check) | Cloudflare secret | Commercial use |
|---|---|---|---|---|---|
| MLB Stats API (V16.8, primary for MLB) | MLB schedule (all game types), live and final scores, team season stats, team leaders, probable pitchers | https://statsapi.mlb.com/api/v1/ (community docs: https://github.com/pseudo-r/Public-MLB-API) | none published; responses are CDN-cached (`cache-control: max-age=120`) | none | MLBAM notice on every response (http://gdx.mlb.com/components/copyright.txt): "individual, non-commercial, non-bulk use"; any other use needs MLBAM's prior written authorization. Read live in the visitor's browser, credited, not stored. Build with `VITE_MLB_STATSAPI=off` to fall back to ESPN only |
| ESPN public scoreboard | football, basketball, tennis, cricket, American football, baseball, hockey, MMA, motorsports (F1), golf, rugby, volleyball | none | unpublished, unofficial | none | not licensed; read live in the visitor's browser, credited, not stored |
| TheSportsDB | boxing, darts, snooker, handball, badminton, table tennis | https://www.thesportsdb.com/pricing | test key `123`: 30 req/min, short lists (~3 events per sport/day observed) | `THESPORTSDB_KEY` (optional; default `123`) | supporter key requested for commercial sites |
| PandaScore fixtures | esports (CS2, LoL, Dota 2, Valorant) | https://app.pandascore.co/signup | 1,000 req/hour | `PANDASCORE_TOKEN` | check terms |
| The Odds API | fixtures for baseball (MLB, NPB, KBO, MiLB, winter leagues in season), cricket and boxing; h2h prices for Pinnacle, DraftKings, FanDuel, BetMGM, Betway and others | https://the-odds-api.com/#get-access | 500 credits/month; `/v4/sports` and `/v4/sports/{key}/events` cost 0 credits, `/odds` 1 credit per key and region | `ODDS_API_KEY` (optional `ODDS_REFRESH_H`, default 12; `ODDS_RESERVE`, default 60) | allowed per pricing page; bet365, Stake and BET99 not offered |
| Big Balls Data | cricket (primary), baseball | https://bigballsdata.com/ | free plan 1,000 requests/day, 100/minute (as published; the Worker uses 4 calls per 10-minute cycle) | `BBS_API_KEY` (sent as `X-Api-Key`) | check terms before launch |
| SportStatsAPI | cricket, baseball (fallback) | https://sportstatsapi.com/ | free plan is **non-commercial only** | `SPORTSTATS_KEY` (Bearer) **and** `SPORTSTATS_COMMERCIAL_OK` = `true` | runs only after the owner sets `SPORTSTATS_COMMERCIAL_OK=true` on a commercial plan or with written permission; without it `/schedule` shows `not-permitted` |
| OpenBoxing | professional world-title bouts (date only, shown "time TBC") | https://openboxing.org/api/ | no key, public JSON | none | public data; never wrestling |
| BoxerBook | boxing | https://boxerbook.com/developers | not wired: no key or free tier was available to this build | — | disclosed gap; OpenBoxing + The Odds API `boxing_boxing` cover boxing |
| Horse racing | none found | — | — | — | hidden (no selectable events) |

## Steps (dashboard only)

1. Cloudflare dashboard → Workers & Pages → `imd-picks-settlement` → Settings → Variables and Secrets → Add →
   type **Secret** → name exactly as in the table → paste the key → Deploy.
2. Optional plain variables: `SCHEDULE_DAYS` (7–14, default 14) and `SCHEDULE_SLICE` (requests per minute pass, default 6;
   keep ≤ 25 for TheSportsDB's free 30/min).
3. Check `https://<worker>/schedule` : `status[]` has one row per synced sport with `ok` (count may be 0 = empty
   schedule), `failed` (with the HTTP status) or `not-configured`.
4. The site reads it when built with `VITE_IMD_ARCHIVE_URL=https://<worker>` (docs/CLOUDFLARE.md). Without it the Sports page
   says "Free feed not activated yet" for those sports, never an empty list.

## Allowed site origins

The Worker answers browsers only from `ALLOWED_ORIGINS`. Its built-in default already includes the same-domain preview
`https://imdpicks-v15-preview.imd.site` plus `https://imdpicks.com` and `https://www.imdpicks.com`; set the variable only to
add another host (copy the default and append, comma-separated).

## Feed states (V16.2.2)

- PandaScore answers one snapshot of the window. A complete answer (fewer than 100 matches) replaces the cached esports list,
  so a withdrawn match disappears; a full page of 100 is kept as `partial`; an HTTP failure keeps the last verified rows
  (`partial`, or `failed` when nothing is cached).
- The Sports page shows "Schedule service unavailable" with Retry when the configured Worker itself cannot be read, keeps
  the last verified snapshot, and keeps "Free feed not activated yet" for a build without a Worker or a feed without its key.

## Turning paid research on without rebuilding (no code)

The site reads `imd-runtime.json` next to `index.html` at start-up. It is authoritative and fails closed: a missing file,
a timeout, malformed JSON, a non-https `workerUrl` or a non-boolean `paidResearchOpen` all keep checkout closed.

1. Deploy the Worker (docs/CLOUDFLARE.md) and add its secrets (table above) plus `PAYMENTS_OPEN` = `false`.
2. Edit `dist/imd-runtime.json` in the published folder (or upload a replacement file with the same name):
   ```json
   { "workerUrl": "https://imd-picks-settlement.<your-subdomain>.workers.dev", "paidResearchOpen": false }
   ```
   Republish the folder. Browsing, schedules and free admission checks now use the Worker; payment stays closed.
3. Run the readiness checks below on the same-domain preview `https://imdpicks-v15-preview.imd.site`.
4. Only after every check passes and the owner approves: set the Worker variable `PAYMENTS_OPEN` = `true`, then change
   `paidResearchOpen` to `true` in `imd-runtime.json` and republish. To stop sales at any time set either back to `false`
   (the Worker switch takes effect on the next `/capacity` read, within about 20 seconds).

## Readiness checks (read-only, free)

| Check | Command or page | Pass when |
|---|---|---|
| Capacity | `curl -s https://<worker>/capacity` | JSON with `accepting`, `reasons[]`, `queue`, `maxOpen` and `at` (milliseconds). Before release `reasons` is only `["payments-switched-off"]`; after `PAYMENTS_OPEN=true` it is `[]` and `accepting` is `true`. The site refuses any other shape (`malformed-capacity`). |
| Schedules | `curl -s https://<worker>/schedule` | `events[]` entries carry `verify.state` = `"ok"`; `status[]` shows `ok` (count may be 0), `failed` (HTTP status) or `not-configured` / `not-permitted` per provider and sport. |
| CORS | `curl -si -H "Origin: https://imdpicks-v15-preview.imd.site" https://<worker>/capacity` | response has `access-control-allow-origin: https://imdpicks-v15-preview.imd.site`. |
| Free admission | Open the preview, select 1, 4, 7, 10 and 14 events, open checkout | checkout asks the Worker for a live admission answer before any wallet prompt and enables approval only on an affirmative plan; a request over 7,000 characters is refused with "This selection is too long for one Swarm job". Nothing is charged. |
| Runtime file | `curl -s https://imdpicks-v15-preview.imd.site/imd-runtime.json` | valid JSON with the Worker URL; `paidResearchOpen` false until approval. |

## Status of this round (V16.3)

- Implemented: schedule sync for TheSportsDB, PandaScore, The Odds API (fixtures from the free `/events` route, prices
  quota-guarded by `ODDS_RESERVE` and `ODDS_REFRESH_H`), Big Balls Data, SportStatsAPI (only with
  `SPORTSTATS_COMMERCIAL_OK=true`) and OpenBoxing (`web/worker/src/providers.ts`, `web/worker/src/schedule.ts`);
  `GET /schedule` with per-event `verify` state, stable ids, UTC, cross-provider dedup and per-sport status.
- Worker-listed events are selectable and purchasable when their `verify.state` is `ok` (`web/src/games.tsx`); the
  payment-time recheck verifies them against the Worker snapshot rather than ESPN.
- Not measured live: none of the keyed feeds (Big Balls Data, SportStatsAPI, The Odds API) were called from this build
  machine, because their keys exist only in the owner's Cloudflare account. Fixture counts per sport appear in
  `/schedule` once the secrets are saved.
- Measured from the build machine on 30 Nov 2026 (TheSportsDB free key, `eventsday`): snooker 1/1/3, handball 3/3/3,
  badminton 1/0/0, darts 0/0/0, boxing 0/0/0, table tennis 0/0/0 events for 1/3/6 Dec; further calls were rate-limited
  (HTTP 429, Cloudflare 1015) so esports, horse racing and second checks were not measured.


## V16.5 API audit (2026-12-01)

Removed from the Worker sync: **Big Balls Data** (`BBS_API_KEY`) and **SportStatsAPI** (`SPORTSTATS_KEY`,
`SPORTSTATS_COMMERCIAL_OK`). These secrets are no longer read; delete them from the Worker if they were set. Backups are in
`docs/api-backup/`. TheSportsDB now also syncs Volleyball. For commercial use, set a premium `THESPORTSDB_KEY`. Full
licensing table: `docs/validation/FINAL_REPORT.md`.
