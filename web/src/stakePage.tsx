import { useEffect, useRef, useState } from "react";
import { timeFmt, tooSoon, useSchedule } from "./games";
import { useLang } from "./i18n";
import { priceText } from "./tiers";
import { openResearchRequest } from "./researchForm";
import { categoryForStakeUrl } from "./sportsCatalog";
import { makeCoupon, matchingGames, matchesDate, readIdeas, readSlip, receiptLinks, receiptTime, reviewSlip, safePick,
  sharedSelection, shareSelection, stakeLink, statedLegCount, suggestedGames, type Coupon, type SlipLine } from "./stakeSlip";

const draftKey = "imd-picks:stake-draft.v1";
function readDraft(): SlipLine[] {
  if (location.hash.startsWith("#/stake?")) return sharedSelection(location.hash);
  try {
    const rows: unknown = JSON.parse(sessionStorage.getItem(draftKey) || "[]");
    return Array.isArray(rows) && rows.length <= 14 && rows.every(r => r && typeof r.fixture === "string" && typeof r.pick === "string") ? rows : [];
  } catch { return []; }
}

export function StakePage({ checkout }: { checkout: (coupon: Coupon) => void }) {
  const fr = useLang() === "fr";
  const say = (en: string, french: string) => fr ? french : en;
  const { data, err, retry } = useSchedule();
  const [input, setInput] = useState("");
  const [ref, setRef] = useState("");
  const [rows, setRows] = useState<SlipLine[]>(readDraft);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("");
  const [photo, setPhoto] = useState("");
  const [reading, setReading] = useState<number | null>(null);
  const [copyFallback, setCopyFallback] = useState("");
  const [copied, setCopied] = useState(false);
  const [update, setUpdate] = useState("");
  const photoVersion = useRef(0);
  const photoFile = useRef<HTMLInputElement>(null);
  const inputBox = useRef<HTMLTextAreaElement>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  useEffect(() => {
    if (!location.hash.startsWith("#/stake?")) try { sessionStorage.setItem(draftKey, JSON.stringify(rows)); } catch { /* Private browsing. */ }
    setCopied(false); setCopyFallback("");
  }, [rows]);
  useEffect(() => () => { photoVersion.current++; }, []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(n=>n+1), 30_000); return () => clearInterval(id); }, []);
  const schedule = data?.events ?? [];
  const review = reviewSlip(rows, schedule, tooSoon);
  const ready = review.filter(r => r.state === "ready");
  const coupon = makeCoupon(ready.map(r => ({...r.line, key:r.game!.key})), schedule, update);
  const closedCount = review.filter(r=>r.state==="closed").length;
  const edit = (i: number, fields: Partial<SlipLine>) => setRows(old => old.map((r, n) => n === i ? { ...r, ...fields } : r));
  const code = (r:SlipLine) => JSON.stringify([r.fixture.trim().toLowerCase(),r.pick.trim().toLowerCase(),r.start||r.day||""]);
  const importText = (value: string, html = "", fromImage = false) => {
    if (!value.trim()) return;
    const link = stakeLink(value);
    if (link) {
      setRef(link); setInput(""); setNotice("");
      return;
    }
    let parsed: SlipLine[] = [];
    if (/^https:\/\//i.test(value.trim())) {
      try {
        const u = new URL(value.trim());
        if (u.protocol === "https:" && ["stake.com", "www.stake.com"].includes(u.hostname) && !u.username && !u.password && !u.port &&
          /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?sports\/[^/]+\/[^/]+/i.test(u.pathname) && !u.searchParams.has("iid") && !u.searchParams.has("betId")) {
          openResearchRequest({ sourceUrl: u.href, categoryId: categoryForStakeUrl(u.href)?.id }); return;
        }
      } catch { /* Continue with first-party selection links. */ }
      try { const u = new URL(value.trim()); if (u.origin === location.origin || u.origin === "https://imdpicks.com") parsed = sharedSelection(u.hash); } catch { /* Display help below. */ }
      if (!parsed.length) { setInput(value); setNotice(say("Use a Stake sports receipt or an IMD PICKS selection link.", "Utilise un lien de coupon sportif Stake ou de sélection IMD PICKS.")); return; }
    } else {
      parsed = readSlip(value);
      const expected = statedLegCount(value);
      if (expected && parsed.length !== expected) {
        setInput(value); setNotice(say("The receipt shows "+expected+" picks, and "+parsed.length+" could be read. Check the text below or add the missing games manually.", "Le coupon indique "+expected+" choix. "+parsed.length+" ont pu être lus. Vérifie le texte ou ajoute les matchs manuellement.")); return;
      }
      if (!parsed.length && !fromImage && !expected) parsed = readIdeas(value);
    }
    if (!parsed.length) {
      setInput(value); setNotice(say("Check the text, or add a game from the schedule below. You can enter Team A vs Team B on one line.", "Vérifie le texte ou ajoute un match du calendrier. Tu peux écrire Équipe A vs Équipe B sur une ligne.")); return;
    }
    const refs = html.length > 0 && html.length < 500_000 ? receiptLinks(html) : new Map<string,number>();
    const existing = rowsRef.current;
    const known = new Set(existing.map(code));
    const fresh = parsed.flatMap(r => {
      const start = r.start || receiptTime(r.fixture, refs);
      const row = {...r, start, started:r.started || !!start && start <= Date.now()};
      if (known.has(code(row))) return [];
      known.add(code(row)); return [row];
    });
    if (fresh.length + existing.length > 14) { setInput(value); setNotice(say("A review holds up to 14 picks. Paste fewer choices or remove a pick.", "Une sélection peut contenir 14 choix. Colle moins de choix ou retire-en un.")); return; }
    if (fresh.length) { rowsRef.current = [...existing,...fresh]; setRows(rowsRef.current); }
    setInput("");
    setNotice(fresh.length ? say("Added "+fresh.length+" to your selections.", fresh.length+" choix ajoutés à ta sélection.") : say("These picks are already in your selection.", "Ces choix figurent déjà dans ta sélection."));
  };
  const scan = async (file: File) => {
    if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 10_000_000) {
      setNotice(say("Choose a PNG, JPG or WebP under 10 MB.", "Choisis une image PNG, JPG ou WebP de moins de 10 Mo.")); return;
    }
    const version = ++photoVersion.current;
    setPhoto(URL.createObjectURL(file)); setReading(0); setNotice("");
    try {
      const { readSlipImage } = await import("./stakeImage");
      const text = await readSlipImage(file,p=>{ if (version===photoVersion.current) setReading(p); });
      if (version !== photoVersion.current) return;
      if (text) importText(text,"",true);
      else setNotice(say("No text was readable. Try a closer crop or enter the games below.", "Aucun texte lisible. Recadre la capture ou saisis les matchs ci-dessous."));
    } catch {
      if (version===photoVersion.current) setNotice(say("The image could not be read. Copy its text or add a game from the schedule.", "La capture n’a pas pu être lue. Copie son texte ou ajoute un match du calendrier."));
    } finally { if (version===photoVersion.current) setReading(null); }
  };
  const share = async () => {
    const url=shareSelection(review, location.href);
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopyFallback(url); }
  };
  return <div className="stake-page">
    <header className="stake-heading"><h1 className="page-h">{say("Stake slip","Coupon Stake")}</h1>
      <p>{say("Bring your picks. Get the Swarm’s best pick, one alternative and the reasoning for each upcoming game.", "Apporte tes choix. Pour chaque match à venir, retrouve le meilleur pronostic du Swarm, une alternative et son explication.")}</p></header>
    <section className="stake-box">
      <h2>{say("Import your selections","Importer tes sélections")}</h2>
      <label>{say("Paste a slip, a share link or a sports pick","Colle un coupon, un lien de partage ou une idée de pari")}
        <textarea ref={inputBox} value={input} rows={3} maxLength={20000} spellCheck={false} placeholder={say("Stake link, Canadiens +1.5, or one game per line","Lien Stake, Canadiens +1,5 ou un match par ligne")}
          onChange={e=>setInput(e.target.value)} onPaste={e=>{
            const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith("image/"));
            if (file) { e.preventDefault(); void scan(file); return; }
            const text=e.clipboardData.getData("text/plain");
            const box=e.currentTarget;
            if (text && (!box.value || box.selectionEnd-box.selectionStart===box.value.length)) {
              e.preventDefault(); importText(text,e.clipboardData.getData("text/html"));
            }
          }} /></label>
      {ref && <div className="stake-reference"><strong>{say("Stake receipt found","Lien du coupon reconnu")}</strong>
        <p>{say("Open your receipt, then copy the selections or upload a screenshot here. The ID identifies the receipt; the teams and markets are inside it.", "Ouvre ton coupon, puis copie ses sélections ou importe une capture ici. L’identifiant ouvre le coupon. Les équipes et les marchés se trouvent à l’intérieur.")}</p>
        <a className="btn ghost" href={ref} target="_blank" rel="noopener noreferrer">{say("Open my Stake slip ↗","Ouvrir mon coupon Stake ↗")}</a></div>}
      <div className="stake-actions">
        {input.trim() && <button type="button" className="btn primary" onClick={()=>importText(input)}>{say("Read my picks","Lire mes choix")}</button>}
        <button className="btn ghost" onClick={()=>photoFile.current?.click()} disabled={reading!==null}>{say("Read a screenshot","Lire une capture d’écran")}</button>
        <input ref={photoFile} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={e=>{ if(e.target.files?.[0]) void scan(e.target.files[0]); e.target.value=""; }} />
      </div>
      {reading!==null && <p className="fine" role="status">{say("Reading on your device… ","Lecture sur ton appareil… ")}{reading}%</p>}
      {photo && <details><summary>{say("View my screenshot","Voir ma capture")}</summary><img src={photo} alt={say("Your slip","Ton coupon")}/></details>}
      {notice && <p role="status" className="fine">{notice}</p>}
    </section>
    <section className="stake-box stake-unlisted">
      <h2>{say("Your event isn’t in the schedule?", "Ton événement ne figure pas au calendrier ?")}</h2>
      <p>{say("Request research for KHL, another league, esports or an exact market from Stake. Add the public event link, start time and market details for the Swarm to verify.", "Demande une recherche sur la KHL, une autre ligue, l’esport ou un marché précis de Stake. Indique le lien public, l’heure et les détails à vérifier.")}</p>
      <button type="button" className="btn primary" onClick={() => openResearchRequest()}>{say("Research an unlisted event", "Analyser un événement absent")}</button>
    </section>
    <section className="stake-box" aria-labelledby="stake-selection">
      <div className="stake-section-title"><h2 id="stake-selection">{say("Your selection","Ta sélection")}</h2>
        {rows.length>0 && <span>{ready.length} / {rows.length} {say("ready","prêts")}</span>}</div>
      {err && <p role="status">{say("The schedule could not be loaded.","Le calendrier est indisponible.")} <button className="linkish" onClick={retry}>{say("Retry","Réessayer")}</button></p>}
      {!data && !err && rows.length>0 && <p role="status">{say("Matching upcoming games…","Recherche des matchs à venir…")}</p>}
      {review.map(({line,game,state},i)=>{
        const needsForm=state==="match" || state==="pick" || line.manual;
        const available=schedule.filter(g=>!g.unconfirmed && !g.mlbOnly && !tooSoon(g,1) && matchesDate(line,g));
        const candidates=matchingGames(line,available);
        const suggestions=candidates.length ? candidates : suggestedGames(line.fixture,available);
        const search=filter.trim().toLowerCase();
        const choices=search || !suggestions.length || line.manual ? available.filter(g=>!search || (g.label+" "+g.league.name).toLowerCase().includes(search)) : suggestions;
        const closed=state==="closed";
        return <div key={i} className={"stake-item stake-"+state}>
          <div className="stake-item-head">
            <label className="stake-check"><input type="checkbox" checked={state==="ready"} disabled={closed || (state!=="ready" && state!=="excluded")}
              aria-label={say("Include pick ","Inclure le choix ")+(i+1)} onChange={e=>edit(i,{excluded:!e.target.checked})}/>
              <strong>{game?.label || line.fixture || say("Choose a game","Choisir un match")}</strong></label>
            <button className="stake-x" onClick={()=>setRows(old=>old.filter((_,n)=>n!==i))} aria-label={say("Remove pick ","Retirer le choix ")+(i+1)}>×</button>
          </div>
          {!needsForm && !line.swarmPick && line.pick && <p className="stake-choice">{line.pick}</p>}
          {line.swarmPick && !needsForm && <p className="stake-choice">{say("Swarm chooses the best market","Le Swarm choisit le meilleur marché")}</p>}
          {game && <span className="fine">{game.league.name} · {timeFmt(game.start)}</span>}
          {closed ? <p className="fine">{say("Outside the pregame research window · excluded from the price","Hors délai pour une analyse d’avant-match · exclu du prix")}</p> : <>
            {needsForm && <div className="stake-edit">
              {state === "match" && line.fixture && <button type="button" className="btn ghost small" onClick={() => openResearchRequest({ event: line.fixture, selection: line.swarmPick ? undefined : line.pick, start: line.start && Number.isFinite(new Date(line.start).getTime()) ? new Date(line.start).toISOString() : undefined })}>{say("Research this unlisted event", "Analyser cet événement absent")}</button>}
              <label>{say("Filter by team or league","Filtrer par équipe ou ligue")}<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} /></label>
              <label>{say("Confirm the game and date","Confirme le match et la date")}<select value={game?.key||""} onChange={e=>{edit(i,{key:e.target.value,manual:false,excluded:false});setFilter("");}}>
                <option value="">{say("Choose a scheduled game","Choisir un match du calendrier")}</option>
                {game && !choices.some(g=>g.key===game.key) && <option value={game.key}>{game.label} · {timeFmt(game.start)}</option>}
                {choices.map(g=><option key={g.key} value={g.key}>{g.label} · {g.league.name} · {timeFmt(g.start)}</option>)}</select></label>
              <label>{say("Your market and pick","Ton marché et ton choix")}<input value={line.pick} maxLength={140} placeholder={say("e.g. Montréal over 2.5 goals","Ex. Montréal plus de 2,5 buts")} onChange={e=>edit(i,{pick:e.target.value,swarmPick:false})}/></label>
              <label className="stake-check"><input type="checkbox" checked={!!line.swarmPick} onChange={e=>edit(i,{swarmPick:e.target.checked})}/>{say("Let the Swarm choose my pick","Laisser le Swarm choisir mon pronostic")}</label>
              {line.pick && !safePick(line.pick) && <p className="fine">{say("Enter only the market and selection.","Inscris seulement le marché et le choix sportif.")}</p>}
              {line.manual && game && <button className="btn ghost small" onClick={()=>edit(i,{key:game.key,manual:false})}>{say("Done","Terminé")}</button>}
            </div>}
            {!needsForm && <button className="linkish stake-edit-btn" onClick={()=>edit(i,{manual:true,key:game?.key})}>{say("Edit","Modifier")}</button>}
          </>}
        </div>;
      })}
      <button className="btn ghost" disabled={rows.length>=14} onClick={()=>setRows(old=>[...old,{fixture:"",pick:"",swarmPick:true,manual:true}])}>{say("Add a game from the schedule","Ajouter un match du calendrier")}</button>
      {closedCount===rows.length && rows.length>0 && <p className="note">{say("This slip has no games open for pregame research. Choose a future game to start a new report.", "Aucun match de ce coupon n’est encore ouvert à la recherche d’avant-match. Choisis un match à venir pour lancer un rapport.")}</p>}
    </section>
    {rows.length>0 && <section className="stake-box stake-order">
      <div className="stake-section-title"><h2>{say("Swarm report","Rapport du Swarm")}</h2>
        {coupon && <strong className="stake-price">{priceText(coupon.games.length)} IMD</strong>}</div>
      <p>{coupon ? say(coupon.games.length+" upcoming game"+(coupon.games.length===1?"":"s")+" in this report.",coupon.games.length+" match"+(coupon.games.length===1?"":"s")+" à venir dans ce rapport.") : say("Choose an upcoming game to get a report.","Choisis un match à venir pour obtenir un rapport.")}
        {rows.length>ready.length && " "+say((rows.length-ready.length)+" picks left out of checkout.",(rows.length-ready.length)+" choix exclus de la commande.")}</p>
      {coupon && <details><summary>{say("Something changed before the game?","Du nouveau avant le match ?")}</summary>
        <label>{say("Ask the Swarm to verify an update (optional, included in the public request)","Demande au Swarm de vérifier une nouvelle information (facultatif, inclus dans la demande publique)")}
          <textarea rows={2} maxLength={180} value={update} onChange={e=>setUpdate(e.target.value)} placeholder={say("e.g. Check the new starting goalie and current odds","Ex. Vérifie le changement de gardien et les cotes actuelles")}/></label></details>}
      <div className="stake-actions"><button className="btn primary" disabled={!coupon} onClick={()=>coupon && checkout(coupon)}>{say("Review & order report","Vérifier et commander le rapport")}</button>
        {coupon && <button className="btn ghost" onClick={share}>{copied?say("Link copied","Lien copié"):say("Copy IMD selection link","Copier le lien de sélection IMD")}</button>}</div>
      {copyFallback && <label>{say("Copy this selection link","Copie ce lien de sélection")}<input readOnly value={copyFallback} onFocus={e=>e.target.select()}/></label>}
      <p className="fine">{say("1–4 games · 1 IMD. 5–9 · 1.5 IMD. 10–14 · 2 IMD. Network fees apply at checkout.", "1–4 matchs · 1 IMD. 5–9 · 1,5 IMD. 10–14 · 2 IMD. Les frais du réseau s’ajoutent à la commande.")}</p>
    </section>}
  </div>;
}
