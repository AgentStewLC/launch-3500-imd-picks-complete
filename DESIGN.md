# IMD PICKS design system (as implemented)

Source: `web/src/styles.css` (one stylesheet, tokens in `:root`) and the components in `web/src/*.tsx`. The direction is midnight navy, calm and cinematic. Mint is the only accent, real sports photography sits under dark scrims, and there is no casino styling.

## Tokens

- **Surfaces:**
  - `--bg` #080E19 (midnight navy page)
  - `--card` #111C2C (cards, panels, sheets)
  - `--card-2` #172538 (rows inside panels, secondary buttons)
- **Lines:** `--line` #24354D (dividers, bar tracks), `--line-2` #34496A (input and ghost-button borders)
- **Text:** `--text` #FFFFFF, `--muted` #A9B6CA
- **Accent:**
  - `--mint` #40E5AC for primary actions, links, league labels and charts
  - `--mint-ink` #03140D, text on mint
  - `--mint-soft` #40E5AC1F, selected tints and badges
- **Status:** `--bad` #FF8A80 (errors, losses, weak selections), `--warn` #F2C14E (researching), `--book` #7C8DA8 (bookmaker bars, kept neutral beside the Swarm's mint)
- **Radius:** `--r` 16px (cards, hero, tiles, sheets), `--r-s` 10px (buttons, inputs, notes)
- **Spacing:** `--s1`–`--s8` = 4, 8, 12, 16, 24, 32, 48, 72px
- **Width:** `--wrap` 1200px, with 16px inline padding
- **Motion:** `--ease` cubic-bezier(.2,.7,.2,1)
  - Colour and border transitions at 150ms.
  - Meter and bar widths animate over 250–400ms.
  - The hero photo drifts slowly (24s, alternating).
  - Skeleton shimmer and the active payment step pulse.
  - All animation and transition is removed under `prefers-reduced-motion: reduce`.

## Typography

- **Faces:** both are bundled locally as variable woff2 files (`web/src/fonts`).
  - Space Grotesk 600 for headings, the logo wordmark, the hero line, stat values and totals.
  - Inter 400/600 for everything else.
- **Scale (six sizes):**
  - `--t-xs` 13px, fine print, chips, badges
  - `--t-s` 15px, body
  - `--t-m` 17px, h3, logo
  - `--t-l` 22px, h2, hero line, stat values, swap amounts
  - `--t-xl` 28px, page titles
  - `--t-2xl` 40px, rising to 56px from 900px, for the hero h1 only
- **Rules:**
  - Headings use line-height 1.15, -0.01em tracking and `text-wrap: balance`. The hero h1 runs at -0.03em.
  - Paragraphs use `text-wrap: pretty`.
  - Numbers use `.num` (tabular figures).
  - No uppercase transforms or tracked small caps.

## Components

- **Logo (`Mark` in `main.tsx`, `public/favicon.svg`):** a rounded navy square holding a mint probability curve that rises past a white point (the moment beyond the odds), over a faint baseline. The wordmark is "IMD" in white and "PICKS" in mint.
- **Header (`.top`):** sticky and blurred. It holds the logo, the full nav from 1440px (it needs about 1250px with Connect and more with a connected account), a Picks count link (hidden under 640px) and the account control (Connect, Switch to Ethereum, or balance and address with a menu).
- **Section nav (`.mnav`):** under 1440px, a horizontally scrolling row of all nine pages that fades at the right edge. `aria-current` marks the page.
- **Hero (`.hero`):** a photo with a vertical and horizontal navy scrim. It holds the h1 "Beyond the Odds.", the mint secondary slogan, one plain line, and the primary "Select events" button (plus "Research n for 1 IMD" when a selection exists).
- **Event card (`.game`):**
  - League label in mint and the local start time.
  - Two competitor rows: logo or an initial badge, name with ellipsis, record, and bookmaker no-vig percentage.
  - A footer with the provider, spread and draw probability, and Add / Added.
  - Selected state: mint border plus a mint tint, through `aria-pressed`. Disabled within 3 hours of start.
- **Filters:** sport chips with live counts (pressed state is solid mint), a Date select (Any day, Today, Tomorrow, Next 7 days, Later), and a search field.
- **Selection panel (`.slip`):** a count of n/14 with a meter, the event list with × remove, "One analysis 1 IMD", the split line, the primary action, and a save-by-name form.
- **Dock (`.dock`):** a fixed bottom bar under 1100px on every page, Sports and My Picks included, whenever a selection exists. It shows "n selected · review" (a link to My Picks) or, on My Picks, "n selected · save" (scrolls to the panel), and "Research for 1 IMD".
- **Selection panel on My Picks (`.aside.always`):** with a selection, the full panel (list, price, Research, Save) also renders under 1100px, below the picked events.
- **Read failure (`ReadFailed`):** a red `.note.err` with Retry, used whenever a chain read fails. Totals then read "Unknown", never 0.
- **Sheets:** `useDialog` moves focus into the sheet, traps Tab and Shift+Tab, makes the rest of the page `inert`, and returns focus to the trigger on close. Escape closes only the top sheet.
- **Cards and notes:** `.card` (no borders or shadows), `.note` (`.err`, `.ok`), `.callout` (red-tinted failure card), `dl.facts` label/value rows with dividers.
- **Badges:** `.badge` `s1` delivered/won (mint), `s2` researching (gold), `s3` failed/lost (red), `s4` neutral. Inside `.pick-head`, the badge wraps (`white-space:normal`, `overflow-wrap:anywhere`, max-width 100%), so a long player name and market stay whole at 320px.
- **Progress (`.stages`):** pip steps (pending, active pulse, done mint) for payment and research progress, with tx links.
- **Charts (`charts.tsx`):**
  - `Bars`, the horizontal mint bars.
  - `Calibration`, an SVG scatter with a dashed diagonal.
  - `Line`, the cumulative ROI with a dashed zero line.
  - `Compare`, Swarm (mint) against bookmaker (slate) probability bars.
  - Empty states: a ruled panel with a sentence.
- **Stats (`.stats`/`.stat`):** an auto-fill grid of value-over-label cards.
- **Report reader (`Markdown` in `markdown.tsx`, `.md` in `styles.css`):** renders a verified report.md. Paragraphs, lists and quotes are capped at 72ch. Headings map one level down (`#` to h2) at `--t-l`/`--t-m`. Tables sit in `.md-table`, a bordered box that scrolls horizontally on its own (keyboard-focusable, `role="region"`), with 13px cells, muted header labels and `--line` row rules. Inline code and code blocks use `--card-2`. Quotes have a 2px mint start border. Above it, the manifest's files list in a `.ledger`, each marked "hash verified", "hash does not match, not shown" or "not downloaded".
- **Home Verified performance (`HomePerformance` in `pages.tsx`):** a `.card` with `dl.facts` rows for Wins, Losses and Single-pick accuracy, from the same `summarize` the Track Record uses. With nothing settled, it shows one muted sentence instead ("No verified results yet…"). Paid and delivered counts sit as `dl.facts` under the Recent research list.
- **Unattributed transfers (Token Economy):** a separate `.history` list below the attributed ledger. Each row shows the amount and the reason it is not counted, for example "no request id in the transaction".
- **Sport tiles (`.tile`):** a 16:10 photo with a bottom scrim and the sport name. The photo zooms 5% on hover where hover exists.
- **Sheets (`.sheet`):** centered dialogs with a shadow and no border. They become bottom sheets under 640px.
- **Buttons (`.btn`):** at least 44px tall (`.small` is 36px).
  - Variants: `.primary` (mint), `.ghost` (outlined), `.block`.
  - Focus: a 2px mint outline at a 2px offset.
  - Disabled: 45% opacity.

## Responsive behaviour

- Mobile first. Grids use `auto-fill` with `minmax(min(100%, Npx), 1fr)`, so nothing overflows at 320px (the probe confirmed 320, 390 and 1440).
- **Under 640px:** sheets become bottom sheets, the account button drops the address, the Picks link hides (the dock and nav cover it), and cards use 16px padding.
- **From 640px:** cards use 24px padding, and the research arguments split into two columns.
- **From 900px:** the hero grows to 460px tall with 48px padding, and the h1 grows to 56px.
- **From 1100px:** Sports and My Picks become content plus a 340px sticky selection panel (top 128px under the section nav, 84px from 1440px), and the dock hides.
- **From 1440px:** the header shows the full nav and the scrolling section nav hides. At 1100 to 1439px the section nav stays, so Connect never leaves the viewport.
- Safe-area insets pad the dock and the bottom sheets.
