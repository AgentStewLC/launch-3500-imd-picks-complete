# IMD PICKS — payment token and wallet upgrade

You select up to 14 upcoming games across UFC, NHL, NFL, NBA, MLB, soccer and tennis. The IMD Swarm researches them for **1 IMD** in total.

This repository rebuilds the existing site (https://imd-picks-you-select-the-games-t.imd.site/) from source. It keeps that site's own stylesheet (`web/src/base.css`, copied from the live export), its logo, favicon, OG image, copy, navigation, 14-game slip rules and ESPN schedules. It adds working payments, wallets and swaps.

## Install, preview, rebuild

```bash
cd web
npm ci            # installs from web/package-lock.json
npm run dev       # local dev server
npm run build     # tsc --noEmit, then vite build into ../dist
npm run preview   # serves the built export
```

`dist/` is the committed static export. Vite uses `base: "./"`, so every asset URL is relative and the export works at an IPFS gateway subpath or an ENS name. Routing is hash-based (`#/`, `#/swap`, `#/history`, `#/record`, `#/safe`, `#/research/<slipId>`).

## How payment works (all verified on Ethereum mainnet, chain id 1)

| | Address | Verified |
|---|---|---|
| IMD token (the only token used) | `0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7` | `decimals()` = 18, `symbol()` = IMD, `name()` = Identity.md |
| IdentityMD Intake v2 (Swarm door) | `0xa43e6f75ee006411f79ac1c84120606c2330de82` | Source verified on Sourcify. `priceOf("job.open@job-1", IMD)` = 0.5 IMD. `payTo()` = `0x4e0f…ADbc`, the same treasury the HTTP intake (`api.imd.fun/requests/capabilities`) quotes |
| Developer wallet | `0x83027AD9d0D5374335086c539dADD1db983441B0` | |
| Burn sink | `0x000000000000000000000000000000000000dEaD` | see the burn mechanism below |

Checkout (`web/src/checkout.tsx`) runs these steps from the user's own wallet:

1. Reads the Intake's live price and refuses to continue unless 0.50 IMD covers it. It also re-checks the token's decimals and symbol.
2. Duplicate guard. It checks this browser's saved order for the slip, then scans recent `Requested` logs on-chain from this payer for the identical job body (`keccak256(body)` = slip id). A slip that was already paid is never charged again, and an interrupted payment resumes at the missing leg.
3. `approve(Intake, 0.5 IMD)`, for the exact amount and only if the current allowance is lower. Never unlimited.
4. `Intake.request(job.open@job-1, body, no callback, IMD, 0.5 IMD)`. This pays the Swarm and opens a real Swarm job in one transaction. The body is the Intake's documented job JSON (`{"skill":"research-report","objective":…}`) listing the games. The Swarm picks the markets and predictions itself.
5. `transfer(developer, 0.25 IMD)`, then `transfer(0x…dEaD, 0.25 IMD)`. These are sent only after the `Requested` event is confirmed, so a failed Swarm request charges nothing more.
6. Each leg is verified from its receipt: the IMD `Transfer` logs must show the exact amount from the payer to the expected address.

The research page reads the Swarm's on-chain `Completed(requestId, status, resultHash, uri)` event every minute. It links the report and checks the report's bytes against `resultHash`. Track record lists every IMD PICKS slip found in the Intake's public logs, with its outcome and the dead address's IMD balance.

**Burn mechanism.** The IMD token (OpenZeppelin v5 ERC-20, LayerZero OFT) has no `burn` or `burnFrom` selector in its bytecode. `transfer(address(0))` reverts with `ERC20InvalidReceiver` (checked by `eth_call`). The only permanent burn a holder can make is a transfer to the dead address, which no key controls.

**Swaps** (`web/src/swap.tsx`): ETH, IMD, USDC, USDT and WETH through the KyberSwap aggregator API, which is keyless and callable from the browser. It routes IMD through the Uniswap v4 IMD/ETH pools. Quotes are live and refresh every 15 s, with rate, minimum received for the chosen slippage (0.1/0.5/1/3%), price impact from Kyber's USD values, and gas in USD.

- No platform fee is set (the route's `extraFee` is empty).
- Approvals are for the exact input amount; USDT is reset to 0 first.
- A built route is refused unless it targets the pinned router `0x6131…37b5` with the exact input amount.
- **Buy IMD** shows in checkout whenever the balance is under what is owed.

**Wallets** (`web/src/wallet.tsx`): EIP-6963 discovery lists every installed extension under its own name and icon. MetaMask and Rabby appear side by side and either can be chosen when both are installed. The header shows the IMD balance (read from mainnet RPCs), the short address, Change wallet, Etherscan and Disconnect (`wallet_revokePermissions` plus clearing the stored choice). A wrong network shows "Switch to Ethereum" (`wallet_switchEthereumChain`, falling back to `wallet_addEthereumChain`), and payment controls stay disabled until the chain is right. On a phone with no injected wallet, the sheet offers "Open in MetaMask / Coinbase Wallet". The site never asks for a seed phrase or private key.

## Validation actually run (worker side)

- `npm run build` (`tsc --noEmit && vite build`): passes with no type errors. Vite warns that the single JS chunk is 507 kB (161 kB gzip).
- Node interaction tests (bundled with esbuild, browser globals shimmed, run against live services): **20 passed, 0 failed**.
  - EIP-6963 lists MetaMask and Rabby together, and a re-announce adds no duplicate.
  - ESPN loads 174 upcoming games in 6 sports, all 11 leagues OK.
  - The slip holds 14 games and refuses a 15th; add and remove work.
  - The job body is deterministic, which is the duplicate key, and is 2,480 bytes for 14 games, under the 16 KiB limit.
  - Intake `priceOf` returns 0.5 IMD and `payTo` matches.
  - IMD decimals are 18.
  - Developer and dead-address transfers of 0.25 IMD simulate successfully from a real holder; `transfer(address(0))` reverts.
  - The on-chain duplicate scan runs.
  - Kyber quotes ETH/USDC/USDT/WETH→IMD and IMD→USDC, with no fee and the pinned router.
- Intake probing: `POST api.imd.fun/requests/quote` returns `403 origin_not_allowed` for every browser origin tried. That is why the site uses the on-chain `Intake.request` door instead of the HTTP x402 door.

### Not performed / limitations

- **No real-money transactions were sent.** I had no funded wallet and no browser extension. Real payments, distribution, burns, swaps and Swarm execution were checked by on-chain reads and `eth_call` simulation only. Both wallets were tested with simulated EIP-6963 providers, not the real MetaMask and Rabby extensions.
- **No browser was available**, and the disk was too full to install Playwright and Chromium. The design probe `taste.mjs` did not run, and there are no screenshots, rendered contrast measurements or 320/390/1440 overflow checks. The 390-wide first screen (header with Connect, headline, one line, sport filters, then games and the Slip button) was reasoned from the CSS, not observed.
- **Failed-job refunds are not automatic.** The Intake forwards the 0.50 IMD to the Swarm treasury when the job opens, and burned IMD cannot return. What the site does:
  - Sends nothing else if the Swarm request reverts.
  - Flags failed jobs (`Completed` status 1 or 2) on the research page, with the payment proofs.
  - An automatic refund needs an escrow contract with an operator, which the requester would have to deploy and fund. No such contract is deployed.
- Coinbase Smart Wallet and WalletConnect are not wired. The wagmi connector tree did not fit on this machine's full disk, so EIP-6963 is implemented directly on viem.
- The track record scans the most recent ~90,000 blocks (about 12 days) of public logs, because public RPCs limit `getLogs` ranges.
- Hosting is done by the IMD publisher from the committed `dist/`. Nothing was published from here.

### Better Interface review (six domains, without a browser)

Coverage: source-level review of `web/src/*.tsx`, `web/src/app.css` and the inherited `web/src/base.css`. None of the rendered checks were performed.

- **Accessibility:**
  - Every dialog has `role="dialog"`, `aria-modal`, a labelled heading, a × close and Escape handling. Checkout cannot be closed mid-transaction (`checkout.tsx` close button disabled while busy).
  - Filter chips use `aria-pressed` and the hint is `role="status"`. Errors use `role="alert"`.
  - Finding: the phone "Open in" rows have no vendor marks (`wallet.tsx`, `OPEN_IN` rows use a dot). Not fixed, recorded.
- **Layout:**
  - The wallet sheet and checkout reuse the existing bottom-sheet-under-640px pattern.
  - Fixed: the swap rows use `min-width:0` inputs so 320-wide screens do not overflow (`app.css` `.sw-row`).
  - Fixed: the account button hides the address under 640px (`app.css` last rule).
- **Writing:** Buttons say what they do ("Pay 1 IMD and start the Swarm", "Approve exactly 0.50 IMD", "Switch to Ethereum"). Finding: the hero headline has 9 words, over the 6-word guideline. It is kept because it is the existing site's brand line, which the brief says to preserve.
- **Typography:** One scale of five sizes from `base.css` (`--t-xs` 13 … `--t-xl` 30/44). `app.css` adds no new sizes. Numbers use `.num` (tabular).
- **Colors:** Only the existing tokens. `--bad` marks price impact above 3%, and `.note.ok` uses `--emerald`.
- **UI:**
  - Every button has rest, hover, pressed, focus-visible and disabled states (base `.btn` plus `.wrow` in `app.css`).
  - Long actions show pending text, and each transaction step links to Etherscan.
