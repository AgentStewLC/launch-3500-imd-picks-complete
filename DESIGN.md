# IMD PICKS design system (as implemented)

The source is `web/src/base.css`, the existing site's stylesheet kept as is, and `web/src/app.css`, the additions for wallet, checkout and swap. The direction is dark, calm and professional, with emerald and cyan accents.

## Tokens (`:root` in base.css)

- **Surfaces:**
  - `--bg` #070b10
  - `--surface` #0d141b
  - `--surface-2` #131d26
  - `--surface-3` #1a2833
- **Lines:** `--line` #233340, `--line-2` #33495a
- **Text:** `--text` #e9f1f3, `--muted` #9db0ba
- **Accents:**
  - `--emerald` #2ee6a0, the primary action, with `--emerald-ink` #03140d as its text
  - `--cyan` #46cdf2, used for links
  - `--gold` #f2c14e
  - `--bad` #ff8a80, used for errors and price impact above 3%
- **Background:** two soft radial glows, cyan top-right and emerald top-left.
- **Radius:** `--radius` 14px for cards and sheets, `--radius-s` 10px for buttons, inputs and notes.
- **Spacing:** `--s1`–`--s7` = 4, 8, 12, 16, 24, 32, 48px.
- **Motion:** `--ease` cubic-bezier(.2,.7,.2,1), with 120ms colour transitions.

## Typography

- **Font:** Inter, falling back to the system UI stack. Body is 15px/1.5.
- **Scale (five sizes):**
  - `--t-xs` 13px, fine print and badges
  - `--t-s` 15px, body
  - `--t-m` 17px, h3 and logo
  - `--t-l` 22px, h2 and swap amounts
  - `--t-xl` 30px, rising to 44px at 900px and up, for h1
- **Headings:** weight 700, `text-wrap: balance`, h1 at -0.02em tracking.
- **Numbers:** `.num` uses tabular figures.

## Components

- **Header (`.top`):** sticky and blurred. It holds the logo, the main nav (desktop), the Slip button (hidden at 1100px and up, where the slip is a sidebar) and the account control. Below 900px a scrolling `.mnav` row repeats the sections: Games, Swap, History, Track record, Play safe.
- **Account control (`.acct`, `.acct-menu`):**
  - Disconnected, it is a "Connect" primary button. On the wrong network it reads "Switch to Ethereum".
  - Connected, it shows the wallet icon, the IMD balance and the short address. Its menu has the wallet name, Etherscan, Change wallet and Disconnect.
- **Wallet sheet (`.sheet.wallet-sheet`):**
  - One 48px `.row.wrow` per EIP-6963 wallet, with a 28px icon and the name, showing "· confirm in wallet…" while pending. Rows dim to 60% while another prompt is open.
  - Errors appear as a one-line `.note.err`.
- **Game grid (`.grid`, `.game`):** day headings, then one card per game with the sport line-art, league, time, the competitors with logos, and an Add / "On slip ✓" state through `aria-pressed`.
- **Slip (`.slip`):** a count of n/14 with a meter, the game list with × remove, total 1 IMD, the split line, and the primary checkout button.
- **Checkout (`.sheet.wide`, 560px):**
  - A verification note (`.note.ok` or `.note.err`).
  - A `dl.facts` split table plus the estimated network fee.
  - A four-step `.stages` list: approve, Swarm, developer, burn. Each step has a pip, active/done states and a tx link.
  - The age checkbox `.check`, the primary pay button, and Buy IMD when the balance is short.
- **Swap (`.card.swap`):** pay and receive rows (`.sw-row`: a 52px input or output plus a token select), a flip button, slippage chips, a `dl.facts` quote table (rate, minimum received, price impact, network fee, route, platform fee 0), and an approve or swap primary button.
- **History, Track record, Research:** `.hist-row` cards, `.badge` states (s1 delivered or paid, s2 researching, s3 failed, s4 unfinished), and a `.ledger` of payment legs.
- **Notes and callouts:** `.note`, `.note.err`, `.note.ok` and `.callout`.
- **Buttons (`.btn`):** at least 44px tall, in `.primary` (emerald), `.ghost` and `.small` variants. Focus is a 2px `--text` outline at a 2px offset.

## Responsive behaviour

- **Mobile first.** Under 640px, sheets are bottom sheets with rounded tops, at most 90vh, and they scroll. The account button drops the address and keeps the balance.
- **Under 360px,** header padding tightens.
- **From 900px,** h1 grows to 44px and the main nav shows in the header.
- **From 1100px,** the layout becomes games plus a sticky slip sidebar (`.layout` / `.aside`), and the Slip button hides.
- **Swap inputs** use `min-width:0`, so the row never overflows at 320px.
