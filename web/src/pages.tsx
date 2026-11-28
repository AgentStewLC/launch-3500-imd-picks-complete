import { useEffect, useState } from "react";
import { hexToString, keccak256, sha256, type Hash } from "viem";
import { BURN, DEVELOPER, IMD, INTAKE, JOB_ACTION, erc20Abi, etherscan, intakeAbi, publicClient, short } from "./config";
import { ordersOf, outcomeOf, STATUS, type Order, type Outcome } from "./orders";
import { fmt, useWallet } from "./wallet";

export function History() {
  const { address, openSheet } = useWallet();
  if (!address) return <div className="empty card"><p>Connect the wallet that paid to see its slips.</p><button className="btn primary" onClick={() => openSheet(true)}>Connect</button></div>;
  const list = ordersOf(address);
  if (!list.length) return <div className="empty card"><p>No slips paid from {short(address)} in this browser yet.</p><a className="btn primary" href="#/">Pick games</a></div>;
  return (
    <ul className="history">{list.map((o) => (
      <li key={o.slipId} className="hist-row card">
        <a className="hist-main" href={`#/research/${o.slipId}`}><span>{o.games.length} game{o.games.length > 1 ? "s" : ""} · {new Date(o.createdAt).toLocaleString()}</span><span className="fine">{o.games.map((g) => g.label).join(" · ")}</span></a>
        <span className={`badge ${o.burnTx ? "s1" : "s4"}`}>{o.burnTx ? "Paid 1 IMD" : o.requestTx ? "Payment unfinished" : "Not paid"}</span>
      </li>))}
    </ul>
  );
}

/** One slip: its on-chain payment legs and the Swarm's on-chain answer. */
export function Research({ slipId }: { slipId: string }) {
  const { address } = useWallet();
  const o: Order | undefined = address ? ordersOf(address).find((x) => x.slipId === slipId) : undefined;
  const [out, setOut] = useState<Outcome | undefined>(undefined);
  const [verified, setVerified] = useState<boolean | null>(null);
  useEffect(() => {
    if (!o?.requestId) return;
    let live = true;
    const poll = async () => {
      const r = await outcomeOf(o.requestId as Hash).catch(() => null);
      if (!live) return;
      setOut(r);
      if (r?.uri && r.resultHash !== `0x${"0".repeat(64)}`) {
        try {
          const b = new Uint8Array(await (await fetch(r.uri)).arrayBuffer());
          setVerified(keccak256(b) === r.resultHash || sha256(b) === r.resultHash);
        } catch { setVerified(null); }
      }
    };
    poll();
    const t = setInterval(poll, 60_000);
    return () => { live = false; clearInterval(t); };
  }, [o?.requestId]);
  if (!address) return <p className="muted pad">Connect the wallet that paid for this slip to open its research.</p>;
  if (!o) return <p className="muted pad">This slip is not in this browser for {short(address)}.</p>;
  const legs: [string, string | undefined][] = [["Swarm job, 0.50 IMD", o.requestTx], ["Developer, 0.25 IMD", o.devTx], ["Burn, 0.25 IMD", o.burnTx]];
  return (
    <section className="research" aria-labelledby="rs-h">
      <div className="rc-head"><h1 id="rs-h" className="page-h">Your research</h1><span className={`badge ${out ? (out.status === 0 ? "s1" : "s3") : "s2"}`}>{out ? STATUS[out.status] ?? `Status ${out.status}` : o.requestId ? "Swarm is researching" : "Not started"}</span></div>
      <ul className="slip-list">{o.games.map((g) => <li key={g.key} className="slip-game"><span><span className="league">{g.league}</span><span className="block">{g.label}</span></span></li>)}</ul>
      <div className="card">
        <h2>Payment, verified on Ethereum</h2>
        <ul className="ledger">{legs.map(([l, tx]) => <li key={l}><span>{l}</span>{tx ? <a href={etherscan("tx", tx)} target="_blank" rel="noreferrer">{short(tx)}</a> : <span className="muted">not sent</span>}</li>)}</ul>
        {o.requestId && <p className="fine">Intake request {short(o.requestId)}. The Swarm writes its answer on-chain when the work ends; this page checks every minute.</p>}
      </div>
      {out && out.status === 0 && (
        <div className="card report">
          <h2>Report</h2>
          <p><a className="btn primary" href={out.uri} target="_blank" rel="noreferrer">Open the Swarm report</a></p>
          <p className="fine">{verified === true ? "The report's hash matches the one the Swarm wrote on-chain." : verified === false ? "Warning: the report does not match its on-chain hash." : "Hash check pending."} <a href={etherscan("tx", out.tx)} target="_blank" rel="noreferrer">Completion transaction</a></p>
          <p className="fine">Analysis, not a guarantee. Bet only what you can afford to lose.</p>
        </div>
      )}
      {out && out.status !== 0 && (
        <div className="card callout">
          <h2>The Swarm did not deliver</h2>
          <p>{STATUS[out.status]}. Its on-chain record is <a href={etherscan("tx", out.tx)} target="_blank" rel="noreferrer">here</a>. The Intake forwards the 0.50 IMD Swarm share when the job opens and burned IMD cannot return, so this site cannot refund automatically. Keep this page: the transactions above prove what you paid, to the Swarm and to the developer wallet {short(DEVELOPER)}.</p>
        </div>
      )}
    </section>
  );
}

type Row = { requestId: Hash; payer: string; tx: Hash; block: bigint; games: number; status?: number; uri?: string };
/** Every IMD PICKS slip ever paid through the Intake, read from public Ethereum logs, with its outcome. */
export function Record() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [burned, setBurned] = useState<bigint | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "balanceOf", args: [BURN] }).then(setBurned).catch(() => {});
    (async () => {
      const head = await publicClient.getBlockNumber();
      const found: Row[] = [];
      for (let to = head; to > head - 90_000n; to -= 9_000n) {
        const logs = await publicClient.getLogs({ address: INTAKE, event: intakeAbi[4], args: { action: JOB_ACTION }, fromBlock: to - 8_999n, toBlock: to }).catch(() => []);
        for (const l of logs) {
          let text = ""; try { text = hexToString(l.args.body!); } catch { continue; }
          if (!text.includes("IMD PICKS slip")) continue;
          found.push({ requestId: l.args.requestId as Hash, payer: l.args.payer!, tx: l.transactionHash, block: l.blockNumber, games: (text.match(/\n\d+\. \[/g) ?? []).length });
        }
      }
      await Promise.all(found.map(async (r) => { const o = await outcomeOf(r.requestId, r.block).catch(() => null); if (o) { r.status = o.status; r.uri = o.uri; } }));
      setRows(found);
    })().catch((e) => setErr(String(e)));
  }, []);
  const done = rows?.filter((r) => r.status === 0).length ?? 0;
  return (
    <>
      <h1 className="page-h">Track record</h1>
      <p className="muted">Every IMD PICKS slip paid on Ethereum in the last ~12 days, read live from the IdentityMD Intake's public logs. Nothing here is self-reported.</p>
      <div className="stack">
        <dl className="facts card">
          <div><dt>Slips paid</dt><dd className="num">{rows ? rows.length : "…"}</dd></div>
          <div><dt>Reports delivered</dt><dd className="num">{rows ? done : "…"}</dd></div>
          <div><dt>IMD at the burn address</dt><dd className="num">{fmt(burned, 18, 2)}</dd></div>
        </dl>
        {err && <p className="note err">Could not read the chain: {err}</p>}
        {rows && rows.length === 0 && <p className="muted">No slips in this window yet.</p>}
        <ul className="history">{rows?.map((r) => (
          <li key={r.requestId} className="hist-row card">
            <span className="hist-main"><span>{r.games} game{r.games === 1 ? "" : "s"} · block {r.block.toString()}</span><a className="fine" href={etherscan("tx", r.tx)} target="_blank" rel="noreferrer">Paid by {short(r.payer)}</a></span>
            {r.uri ? <a className="badge s1" href={r.uri} target="_blank" rel="noreferrer">{STATUS[r.status!]}</a> : <span className={`badge ${r.status === undefined ? "s2" : "s3"}`}>{r.status === undefined ? "Researching" : STATUS[r.status]}</span>}
          </li>))}
        </ul>
      </div>
    </>
  );
}

export function Safe() {
  return (
    <>
      <h1 className="page-h">Play safe</h1>
      <div className="stack">
        <div className="card"><h2>Research, not a promise</h2><p>The Swarm estimates probabilities and value. Upsets happen and No bet is often the right call. Never stake money you need.</p></div>
        <div className="card"><h2>Your wallet stays yours</h2><p>IMD PICKS never asks for a seed phrase or private key. Approvals are for the exact amount of one payment or one swap, never unlimited. Revoke any approval at <a href="https://revoke.cash" target="_blank" rel="noreferrer">revoke.cash</a>.</p></div>
        <div className="card"><h2>Get help</h2><p>Call 1-800-GAMBLER, or visit <a href="https://www.ncpgambling.org/help-treatment/" target="_blank" rel="noreferrer">NCPG</a>, <a href="https://www.begambleaware.org/" target="_blank" rel="noreferrer">BeGambleAware</a> or <a href="https://www.gamblingtherapy.org/" target="_blank" rel="noreferrer">Gambling Therapy</a>.</p></div>
      </div>
    </>
  );
}
