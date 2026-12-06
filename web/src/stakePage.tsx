import { useEffect, useRef, useState } from "react";
import { timeFmt, tooSoon, useSchedule } from "./games";
import { useLang } from "./i18n";
import { priceText } from "./tiers";
import { matchingGames, makeCoupon, readSlip, receiptLinks, receiptTime, safePick, stakeLink, statedLegCount, type Coupon, type SlipLine } from "./stakeSlip";

const draftKey = "imd-picks:stake-draft.v1";
function readDraft(): SlipLine[] {
  try {
    const rows: unknown = JSON.parse(sessionStorage.getItem(draftKey) || "[]");
    return Array.isArray(rows) && rows.length <= 14 && rows.every(r => r && typeof r.fixture === "string" && typeof r.pick === "string") ? rows : [];
  } catch { return []; }
}

export function StakePage({ checkout }: { checkout: (coupon: Coupon) => void }) {
  const fr = useLang() === "fr";
  const say = (en: string, french: string) => fr ? french : en;
  const { data, err, retry } = useSchedule();
  const [ref, setRef] = useState("");
  const url = stakeLink(ref);
  const [input, setInput] = useState("");
  const refs = useRef(new Map<string, number>());
  const [rows, setRows] = useState<SlipLine[]>(readDraft);
  const [notice, setNotice] = useState("");
  const [photo, setPhoto] = useState("");
  const [filter, setFilter] = useState("");
  useEffect(() => { try { sessionStorage.setItem(draftKey, JSON.stringify(rows)); } catch { /* Private browsing. */ } }, [rows]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);
  const schedule = data?.events ?? [];
  const size = Math.max(1, new Set(rows.map(r => r.key || r.fixture)).size);
  const available = schedule.filter(g => !g.unconfirmed && !g.mlbOnly && !tooSoon(g, size));
  const coupon = makeCoupon(rows, available);
  const edit = (i: number, fields: Partial<SlipLine>) => setRows(old => old.map((r, n) => n === i ? { ...r, ...fields } : r));
  const importRows = () => {
    const link = stakeLink(input);
    if (link) {
      setRef(input.trim()); setInput(""); setNotice(say("Open the slip on Stake and copy its selections here.", "Ouvre le coupon sur Stake, puis copie ses sélections ici.")); return;
    }
    const parsed = readSlip(input);
    const expected = statedLegCount(input);
    if (expected && expected !== parsed.length) {
      setNotice(say("The slip lists "+expected+" selections, but "+parsed.length+" were recognized. Copy all selections again or enter each game manually.", "Le coupon indique "+expected+" sélections, mais "+parsed.length+" ont été reconnues. Recopie toutes les sélections ou saisis les matchs manuellement.")); return;
    }
    if (!parsed.length || parsed.length + rows.length > 14) {
      setNotice(parsed.length ? say("Up to 14 selections per review. Remove a selection or paste a smaller slip.", "Jusqu’à 14 choix par analyse. Retire un choix ou colle un coupon plus court.") : say("Paste the selections from the slip, or enter a selection below.", "Colle les sélections du coupon ou saisis un choix ci-dessous.")); return;
    }
    setRows([...rows, ...parsed.map(r => {
      const start = receiptTime(r.fixture, refs.current);
      const line = { ...r, start, started: r.started || !!start && start <= Date.now() };
      const matches = matchingGames(line, available);
      return { ...line, key: matches.length === 1 ? matches[0].key : "" };
    })]);
    setInput(""); setNotice(""); refs.current.clear();
  };
  return <div className="stake-page">
    <h1 className="page-h">{say("Stake slip", "Coupon Stake")}</h1>
    <p className="lede-s muted">{say("See how your selections compare with the Swarm’s best pick and alternative for each upcoming game.", "Compare tes choix au meilleur pronostic du Swarm et à son alternative pour chaque match à venir.")}</p>
    <section className="stake-box">
      <h2>{say("Import a slip", "Importer un coupon")}</h2>
      <label>{say("Stake share link or sports bet ID (optional)", "Lien de partage Stake ou identifiant du pari sportif (facultatif)")}
        <input type="text" value={ref} onChange={e => setRef(e.target.value)} placeholder="https://stake.com/sports/home?…" spellCheck={false} /></label>
      {url && <a className="btn ghost" href={url} target="_blank" rel="noopener noreferrer">{say("Open slip on Stake ↗", "Ouvrir le coupon sur Stake ↗")}</a>}
      {ref.trim() && !url && <p role="status" className="note warn">{say("Use a stake.com sports bet link or an ID beginning with sport:.", "Utilise un lien de pari sportif stake.com ou un identifiant commençant par sport:.")}</p>}
      <label>{say("Selections copied from Stake", "Sélections copiées depuis Stake")}
        <textarea value={input} rows={4} maxLength={20000} onChange={e => setInput(e.target.value)} onPaste={e => {
          const html = e.clipboardData.getData("text/html"); refs.current = html && html.length < 500000 ? receiptLinks(html) : new Map();
        }} placeholder={say("Montréal vs Ottawa | Montréal +1.5", "Montréal vs Ottawa | Montréal +1,5")} /></label>
      <p className="fine">{say("Copy the selections inside the open slip, or enter one game and pick per line separated by |.", "Copie les sélections du coupon ouvert, ou écris un match et un choix par ligne en les séparant par |.")}</p>
      <button className="btn ghost" disabled={!input.trim()} onClick={importRows}>{say("Read selections", "Lire les sélections")}</button>
      <details><summary>{say("Use a screenshot", "Utiliser une capture d’écran")}</summary>
        <p className="fine">{say("Keep the image alongside the form and enter your picks below. It stays on your device.", "Affiche l’image à côté du formulaire et saisis tes choix ci-dessous. Elle reste sur ton appareil.")}</p>
        <input type="file" aria-label={say("Slip screenshot", "Capture du coupon")} accept="image/png,image/jpeg,image/webp" onChange={e => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10_000_000) {
            setNotice(say("Choose a PNG, JPG or WebP under 10 MB.", "Choisis une image PNG, JPG ou WebP de moins de 10 Mo.")); return;
          }
          setPhoto(URL.createObjectURL(file)); setNotice("");
        }} />{photo && <img src={photo} alt={say("Your slip", "Ton coupon")} />}</details>
      {notice && <p role="status" className="note">{notice}</p>}
    </section>
    <section className="stake-box">
      <h2>{say("Review your selections", "Vérifier tes sélections")}</h2>
      {rows.length > 0 && <label>{say("Filter scheduled games", "Filtrer les matchs à venir")}<input type="search" value={filter} onChange={e => setFilter(e.target.value)} placeholder={say("Team or league", "Équipe ou ligue")} /></label>}
      {err && <p role="status">{say("The schedule could not be loaded.", "Le calendrier est indisponible.")} <button className="btn ghost small" onClick={retry}>{say("Retry", "Réessayer")}</button></p>}
      {!data && !err && rows.length > 0 && <p role="status">{say("Loading games…", "Chargement des matchs…")}</p>}
      {rows.map((line,i) => {
        const matches = matchingGames(line, available);
        const options = line.fixture ? matches : available;
        return <fieldset className="stake-leg" key={i}><legend>{say("Pick", "Choix")} {i+1}</legend>
          {line.fixture && <strong>{line.fixture}</strong>}
          {line.started ? <p className="fine">{say("Already started or settled. Remove this pick to research the remaining games.", "Match commencé ou terminé. Retire ce choix pour analyser les matchs à venir.")}</p> : <>
            <label>{say("Scheduled game", "Match au calendrier")}<select value={line.key || ""} onChange={e => edit(i,{key:e.target.value})}>
              <option value="">{say("Confirm the game and date", "Confirme le match et la date")}</option>
              {options.filter(g => g.key === line.key || (g.label+" "+g.league.name).toLowerCase().includes(filter.trim().toLowerCase())).map(g => <option key={g.key} value={g.key}>{g.label} · {g.league.name} · {timeFmt(g.start)}</option>)}
            </select></label>
            {line.fixture && !matches.length && data && <p className="fine">{say("No exact scheduled match. Check the teams and date, or remove this pick.", "Aucun match exact au calendrier. Vérifie les équipes et la date ou retire ce choix.")} {!line.start && <button className="linkish" onClick={() => edit(i,{fixture:"",key:""})}>{say("Find the game manually", "Trouver le match manuellement")}</button>}</p>}
          </>}
          <label>{say("Market and pick", "Marché et choix")}<input value={line.pick} maxLength={140} placeholder={say("Team total · Montréal over 2.5", "Total d’équipe · Montréal plus de 2,5")} onChange={e => edit(i,{pick:e.target.value})}/></label>
          {line.pick && !safePick(line.pick) && <p className="fine">{say("Enter only the sports market and selection.", "Inscris seulement le marché et le choix sportif.")}</p>}
          <button className="btn small stake-remove" onClick={() => setRows(rows.filter((_,n) => n !== i))}>{say("Remove", "Retirer")}</button>
        </fieldset>;
      })}
      <button className="btn ghost" disabled={rows.length >= 14} onClick={() => setRows([...rows,{fixture:"",pick:""}])}>{say("Add a pick manually", "Ajouter un choix manuellement")}</button>
      {rows.length > 0 && <><p className="fine">{say("Check every team, date, market and line. Confirmed sports selections are included in the public research request.", "Vérifie les équipes, les dates, les marchés et les lignes. Les choix sportifs confirmés figurent dans la demande de recherche publique.")}</p>
        <button className="btn primary" disabled={!coupon} onClick={() => coupon && checkout(coupon)}>{coupon ? say("Review checkout", "Vérifier la commande")+" · "+priceText(coupon.games.length)+" IMD" : say("Confirm selections to continue", "Confirme les choix pour continuer")}</button></>}
    </section>
  </div>;
}
