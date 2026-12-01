# Free sports and odds feeds: no-code setup (Cloudflare free tier)

All keys live only in the settlement Worker as Cloudflare **secrets**; the static site never contains them. After a secret
is saved the next cron pass (one per minute) uses it; nothing else needs to be switched on.

| Feed | Sports | Sign up (free) | Free quota (as published, re-check) | Cloudflare secret | Commercial use |
|---|---|---|---|---|---|
| ESPN public scoreboard | football, basketball, tennis, cricket, American football, baseball, hockey, MMA, motorsports (F1), golf, rugby, volleyball | none | unpublished, unofficial | none | not licensed; read live in the visitor's browser, credited, not stored |
| TheSportsDB | boxing, darts, snooker, handball, badminton, table tennis | https://www.thesportsdb.com/pricing | test key `123`: 30 req/min, short lists (~3 events per sport/day observed) | `THESPORTSDB_KEY` (optional; default `123`) | supporter key requested for commercial sites |
| PandaScore fixtures | esports (CS2, LoL, Dota 2, Valorant) | https://app.pandascore.co/signup | 1,000 req/hour | `PANDASCORE_TOKEN` | check terms |
| The Odds API | odds for Pinnacle, DraftKings, FanDuel, BetMGM, Betway and others | https://the-odds-api.com/#get-access | 500 credits/month | `ODDS_API_KEY` | allowed per pricing page; bet365, Stake and BET99 not offered |
| Horse racing | none found | — | — | — | research only |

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

## Status of this round

- Implemented: schedule sync for TheSportsDB and PandaScore (`web/worker/src/schedule.ts`), `GET /schedule`, D1 tables
  created on first use, stable ids, UTC, dedup, per-sport status; coverage panel on Sports.
- Not implemented this round: The Odds API client (`ODDS_API_KEY` is documented, not yet read by the Worker); worker-listed
  events are shown but not purchasable, because the payment-time recheck (`recheckForPayment`) verifies against ESPN only.
- Measured from the build machine on 30 Nov 2026 (TheSportsDB free key, `eventsday`): snooker 1/1/3, handball 3/3/3,
  badminton 1/0/0, darts 0/0/0, boxing 0/0/0, table tennis 0/0/0 events for 1/3/6 Dec; further calls were rate-limited
  (HTTP 429, Cloudflare 1015) so esports, horse racing and second checks were not measured.
