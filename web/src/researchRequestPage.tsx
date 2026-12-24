import { useEffect, useRef, useState, type FormEvent } from "react";
import { getLang, useLang, useT } from "./i18n";
import { appendResearchPicks, getLatency, timeFmt, useSlip } from "./games";
import { selectionErrors } from "./featuredSelection";
import { useQuestion } from "./prefs";
import { fold } from "./sports";
import { jobBody } from "./orders";
import { priceText } from "./tiers";
import type { Coupon } from "./stakeSlip";
import { findBrowseCategory as findCategory, findCategory as findStoredCategory, BROWSE_CATALOG as SPORTS_CATALOG } from "./sportsCatalog";
import { makeResearchCoupon, researchEventIdentity, validateResearchRequest, type ResearchRequestInput } from "./researchRequest";
import { type AddEventSeed, clearResearchPrefill, formStart, readResearchPrefill, startForForm } from "./researchForm";
import "./researchRequest.css";

const DRAFT = "imd-picks:research-requests.v1";
const GROUPS = ["Sports", "Esports", "Racing", "Specials"] as const;
type Form = {
  categoryId: string; competition: string; event: string; start: string; zone: "local" | "utc"; sourceUrl: string;
  chooseBest: boolean; market: string; selection: string; period: string; line: string; unit: string; settlement: string;
  decimalOdds: string; observedAt: string;
};
const empty = (): Form => ({ categoryId: "", competition: "", event: "", start: "", zone: "local", sourceUrl: "", chooseBest: true,
  market: "", selection: "", period: "", line: "", unit: "", settlement: "", decimalOdds: "", observedAt: "" });
function initialForm(): Form {
  const seed = readResearchPrefill();
  const category = findCategory(new URLSearchParams(location.hash.split("?")[1] || "").get("category") || seed.categoryId || "");
  return { ...empty(), categoryId: category?.id || "", competition: category?.league || "", event: seed.event || "",
    selection: seed.selection || "", chooseBest: !seed.selection, sourceUrl: seed.sourceUrl || "", zone: seed.start ? "utc" : "local", start: seed.start ? startForForm(seed.start, "utc") : "" };
}
function readDraft(): ResearchRequestInput[] {
  try {
    const rows: unknown = JSON.parse(sessionStorage.getItem(DRAFT) || "[]");
    return Array.isArray(rows) && rows.length <= 14 ? rows.filter(row => row && typeof row === "object" &&
      ["categoryId", "competition", "event", "start", "sourceUrl"].every(key => typeof row[key] === "string") &&
      ["market", "period", "selection", "unit", "settlement", "observedAt"].every(key => row[key] === undefined || typeof row[key] === "string") &&
      ["line", "decimalOdds"].every(key => row[key] === undefined || typeof row[key] === "number" && Number.isFinite(row[key])) && JSON.stringify(row).length < 4000) : [];
  } catch { return []; }
}
function requestFromForm(form: Form): ResearchRequestInput {
  return { categoryId: form.categoryId, competition: form.competition, event: form.event, start: formStart(form.start, form.zone) || "", sourceUrl: form.sourceUrl,
    ...(!form.chooseBest ? { market: form.market, selection: form.selection, period: form.period,
      ...(form.line.trim() ? { line: Number(form.line) } : {}), ...(form.unit.trim() ? { unit: form.unit } : {}),
      ...(form.settlement.trim() ? { settlement: form.settlement } : {}),
      ...(form.decimalOdds.trim() ? { decimalOdds: Number(form.decimalOdds), observedAt: formStart(form.observedAt, form.zone) || "" } : {}) } : {}) };
}

type RequestProps = { checkout: (coupon: Coupon) => void; seed?: AddEventSeed; dismiss?: () => void };
export function AddEventDialog({ seed, dismiss, checkout }: Required<RequestProps>) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => { el.close(); document.body.style.overflow = previous; };
  }, []);
  return <dialog ref={dialog} className="add-event-dialog" aria-labelledby="add-event-heading" onCancel={dismiss}>
    <ResearchRequestPage seed={seed} dismiss={dismiss} checkout={checkout} />
  </dialog>;
}

export function ResearchRequestPage({ checkout, seed, dismiss }: RequestProps) {
  const t = useT();
  const picks = useSlip();
  const question = useQuestion();
  const fr = useLang() === "fr";
  const say = (en: string, french: string) => fr ? french : en;
  const [form, setForm] = useState<Form>(() => seed ? { ...empty(), categoryId: findCategory(seed.categoryId)?.id || "",
    competition: seed.competition || findCategory(seed.categoryId)?.league || "", event: seed.event || "", sourceUrl: seed.sourceUrl || "" } : initialForm());
  const [quickDay, setQuickDay] = useState(seed?.day ?? "");
  const [quickTime, setQuickTime] = useState("");
  const quick = !!seed;
  const [rows, setRows] = useState<ResearchRequestInput[]>(() => quick ? [] : readDraft());
  const [editing, setEditing] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [, tick] = useState(0);
  const formTop = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (!quick) clearResearchPrefill(); }, [quick]);
  useEffect(() => { if (quick) return; try { sessionStorage.setItem(DRAFT, JSON.stringify(rows)); } catch { /* Keep the draft in this tab. */ } }, [rows, quick]);
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(id); }, []);
  const category = findCategory(form.categoryId);
  const categories = SPORTS_CATALOG.filter(c => c.id === "other-sports" || c.id === form.categoryId || [c.name, ...c.aliases].some(v => fold(v).includes(fold(search))));
  const zoneName = Intl.DateTimeFormat().resolvedOptions().timeZone || "local";
  const update = <K extends keyof Form>(key: K, value: Form[K]) => { setForm(old => ({ ...old, [key]: value })); setErrors([]); };
  const effective = quick ? { ...form, start: quickDay && quickTime ? quickDay + "T" + quickTime : "" } : form;
  const start = formStart(effective.start, form.zone);
  const [added, setAdded] = useState("");
  useEffect(() => { if (added) document.querySelector<HTMLElement>(".pick-confirmation button")?.focus(); }, [added]);
  const addPicks = (items: ResearchRequestInput[]) => {
    const order = makeResearchCoupon(items, Date.now(), getLatency());
    if (!order) { setErrors([say("Check the details and start time of each event.", "Vérifie les détails et l’heure de chaque événement.")]); return; }
    const combined = [...picks, ...order.games];
    if (combined.length > 14) { setErrors([t("Remove duplicate events and select at most 14 events.")]); return; }
    const reason = selectionErrors(combined, Date.now(), getLatency())[0];
    if (reason) { setErrors([t(reason)]); return; }
    if (!jobBody(combined, question, "", getLang(), 1, false).fits) {
      setErrors([say("These details exceed the Swarm’s limit for one report. Try fewer events or a shorter source link.", "Ces détails dépassent la limite du Swarm pour un rapport. Réduis le nombre d’événements ou la longueur du lien.")]); return;
    }
    const problem = appendResearchPicks(order.games);
    if (problem) { setErrors([t(problem)]); return; }
    if (quick) { setAdded(items[0].event); return; }
    try { sessionStorage.removeItem(DRAFT); } catch { /* Storage may be disabled. */ }
    setRows([]); setErrors([]); setNotice(""); location.hash = "/picks";
  };
  const rowErrors = rows.map(row => validateResearchRequest(row, Date.now(), getLatency()));
  const coupon = makeResearchCoupon(rows, Date.now(), getLatency());
  const job = coupon ? jobBody(coupon.games, coupon.question, "", getLang(), 1, true) : null;
  const canOrder = !!coupon && !!job?.fits && editing === null;
  const save = (event: FormEvent) => {
    event.preventDefault();
    const input = requestFromForm(effective);
    const problems = validateResearchRequest(input, Date.now(), getLatency());
    if (!form.chooseBest && !form.selection.trim()) problems.push(say("Enter your selection, or let the Swarm choose a market.", "Indique ton choix ou laisse le Swarm choisir un marché."));
    if (editing === null && rows.length >= 14) problems.push(say("A request holds up to 14 events.", "Une demande contient au maximum 14 événements."));
    const identity = researchEventIdentity(input);
    if (identity && rows.some((row, i) => i !== editing && researchEventIdentity(row) === identity)) problems.push(say("This event is already in your request. Edit the existing event so it is only counted once.", "Cet événement figure déjà dans la demande. Modifie-le pour qu’il ne soit compté qu’une seule fois."));
    if (problems.length) { setErrors(problems); return; }
    if (quick) { addPicks([input]); return; }
    setRows(old => editing === null ? [...old, input] : old.map((row, i) => i === editing ? input : row));
    setNotice(say(editing === null ? "Event added to your research request." : "Event updated.", editing === null ? "Événement ajouté à la demande." : "Événement mis à jour."));
    setEditing(null); setForm({ ...empty(), categoryId: form.categoryId, competition: form.competition, zone: form.zone }); setErrors([]);
  };
  const edit = (i: number) => {
    const row = rows[i];
    setForm({ ...empty(), ...row, categoryId: findCategory(row.categoryId)?.id || "", start: startForForm(row.start, "utc"), zone: "utc", chooseBest: !row.selection,
      market: row.market || "", selection: row.selection || "", period: row.period || "", line: row.line === undefined ? "" : String(row.line),
      unit: row.unit || "", settlement: row.settlement || "", decimalOdds: row.decimalOdds === undefined ? "" : String(row.decimalOdds),
      observedAt: row.observedAt ? startForForm(row.observedAt, "utc") : "" });
    setEditing(i); setErrors([]); setNotice(""); formTop.current?.scrollIntoView({ behavior: "smooth", block: "start" }); formTop.current?.focus({ preventScroll: true });
  };
  const golf = category?.id === "golf";
  if (quick && added) return <section className="pick-confirmation">
    <span className="arena-eyebrow">{say("Added to My Picks", "Ajouté à mes choix")}</span>
    <h2 id="add-event-heading">{added}</h2>
    <p>{picks.length}/14 · {priceText(picks.length)} IMD {say("for the report, plus network fees", "pour le rapport, plus frais du réseau")}</p>
    <button type="button" className="btn primary" onClick={dismiss}>{say("Keep browsing", "Continuer la sélection")}</button>
    <a className="btn ghost" href="#/picks" onClick={dismiss}>{say("Review my picks", "Voir mes choix")}</a>
  </section>;
  const preset = quick && seed?.sourceUrl && seed.event && seed.day && golf;
  return <div className="research-request-page">
    {!quick && <header className="request-heading">
      <a className="experience-link" href="#/sports">← {say("All sports", "Tous les sports")}</a>
      <span className="arena-eyebrow">{say("Your event. The Swarm’s research.", "Ton événement. La recherche du Swarm.")}</span>
      <h1>{say("Bring any sports event.", "Apporte ton événement sportif.")}</h1>
      <p>{say("A league, an esports match or an outright: bring the event and the exact market you want researched.", "Une ligue, un match esport ou un pari à long terme : indique l’événement et le marché à analyser.")}</p>
    </header>}
    <div className="request-layout">
      <form className="request-form" onSubmit={save} noValidate>
        {quick ? <div className="pick-dialog-heading">
          <h2 id="add-event-heading">{golf ? say("Add a golf event", "Ajouter un tournoi de golf") : say("Add an event", "Ajouter un événement")}</h2>
          <button aria-label={t("Close")} className="x" type="button" onClick={dismiss}>×</button>
        </div> : <h2 ref={formTop} tabIndex={-1}>{say(editing === null ? "Event details" : "Edit event", editing === null ? "Détails de l’événement" : "Modifier l’événement")}</h2>}
        {quick && <p className="fine">{say("The Swarm checks the event and its source before making a prediction. It may find too little evidence to give a pick.", "Le Swarm vérifie l’événement et sa source. Si les données sont insuffisantes, il peut s’abstenir de proposer un choix.")}</p>}
        {preset ? <div className="tee-summary"><span className="league">{form.competition}</span><strong>{form.event}</strong>
          <a className="linkish" target="_blank" rel="noreferrer" href={form.sourceUrl}>{say("Check the tournament schedule", "Consulter l’horaire du tournoi")} ↗</a>
        </div> : <>
        <div className="request-fields">
          {(!quick || !seed?.categoryId) && <label>{say("Find a sport, league or game", "Chercher un sport, une ligue ou un jeu")}<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={say("NHL, Valorant, table tennis…", "NHL, Valorant, tennis de table…")} /></label>}
          <label>{say("Category", "Catégorie")}<select value={form.categoryId} onChange={e => { const cat = findCategory(e.target.value); setForm(old => ({ ...old, categoryId: e.target.value, competition: cat?.league || "" })); setSearch(""); setErrors([]); }} required>
            <option value="">{say("Choose a category", "Choisir une catégorie")}</option>
            {GROUPS.map(group => <optgroup key={group} label={group}>{categories.filter(c => c.group === group).map(c => <option key={c.id} value={c.id}>{c.name}{c.kind === "simulation" ? say(" · simulation", " · simulation") : ""}</option>)}</optgroup>)}
          </select></label>
        {quick && seed?.categoryId && <label>{say("League or tour", "Ligue ou circuit")}<input value={form.competition} maxLength={100} onChange={e => update("competition",e.target.value)} placeholder={golf ? "PGA Tour" : category?.name} required /></label>}
        </div>
        {category?.kind === "simulation" && <p className="request-info">{say("This is a simulated event. Research can check its published rules and evidence; it cannot infer a hidden result from real-team statistics.", "Cet événement est simulé. La recherche vérifie les règles et les données publiées; les statistiques d’équipes réelles ne permettent pas d’en déduire le résultat caché.")}</p>}
        {(!quick || !seed?.categoryId) && <label>{say("League / competition", "Ligue / compétition")}<input value={form.competition} maxLength={100} onChange={e => update("competition", e.target.value)} placeholder={say("e.g. NHL regular season", "Ex. Saison régulière de NHL")} required /></label>}
        <label>{golf ? say("Tournament or matchup", "Tournoi ou duel") : say("Event / participants", "Événement / participants")}<input value={form.event} maxLength={180} onChange={e => update("event", e.target.value)} placeholder={say("Exact team or player names, or the named race / outright", "Noms complets des équipes, des joueurs ou de la course")} required /></label>
        </>}
        {quick && <div className="request-fields">
          <label>{t("Date")}<input type="date" value={quickDay} onChange={e => { setQuickDay(e.target.value); setErrors([]); }} required /></label>
          <label>{golf ? say("Confirmed tee time", "Heure de départ confirmée") : say("Start time", "Heure de début")}<input type="time" value={quickTime} onChange={e => { setQuickTime(e.target.value); setErrors([]); }} required /></label>
        </div>}
        <div className={quick ? "pick-zone" : "request-fields"}>
          {!quick && <label>{say("Scheduled start / market deadline", "Début prévu / clôture du marché")}<input type="datetime-local" value={form.start} onChange={e => update("start", e.target.value)} required /></label>}
          <label>{say("Time zone", "Fuseau horaire")}<select value={form.zone} onChange={e => {
            const next = e.target.value as Form["zone"];
            if (quick && start) {
              const [day, time] = startForForm(start, next).split("T");
              setQuickDay(day); setQuickTime(time);
            }
            setForm(old => { const instant = formStart(old.start, old.zone); const observed = formStart(old.observedAt, old.zone); return { ...old, zone: next, start: instant ? startForForm(instant, next) : "", observedAt: observed ? startForForm(observed, next) : "" }; });
          }}><option value="local">{zoneName}</option><option value="utc">UTC</option></select></label>
        </div>
        {start && <p className="fine">{say("Submitted time", "Heure transmise")} : <strong>{start.replace("T", " ").replace(":00.000Z", " UTC")}</strong></p>}
        {effective.start && !start && <p className="err-text" role="status">{say("This calendar time is invalid or repeated by a clock change. Enter the exact time in UTC.", "Cette heure est invalide ou répétée lors d’un changement d’heure. Saisis l’heure exacte en UTC.")}</p>}
        <details className="event-source" open={!preset}>
          <summary hidden={!preset}>{say("Change source link", "Modifier la source")}</summary>
        <label>{say("Public event or market link", "Lien public de l’événement ou du marché")}<input type="url" value={form.sourceUrl} maxLength={500} onChange={e => update("sourceUrl", e.target.value)} placeholder="https://…" required /><span className="fine">{say("Use a public schedule or event page. Never paste private account links.", "Utilise une page publique du calendrier ou de l’événement. Aucun lien de compte privé.")}</span></label>
        </details>
        <fieldset className="request-market">
          <legend>{say("What should the Swarm research?", "Que doit analyser le Swarm ?")}</legend>
          <label className="request-radio"><input type="radio" name="request-market" checked={form.chooseBest} onChange={() => update("chooseBest", true)} />{say("Find the strongest supported market", "Trouver le marché le mieux étayé")}</label>
          <label className="request-radio"><input type="radio" name="request-market" checked={!form.chooseBest} onChange={() => update("chooseBest", false)} />{say("Review my exact market and selection", "Analyser mon marché et mon choix précis")}</label>
          {!form.chooseBest && <div className="request-market-fields">
            <label>{say("Market", "Marché")}<input value={form.market} maxLength={140} onChange={e => update("market", e.target.value)} placeholder={say("Total goals, player shots, map winner…", "Total de buts, tirs d’un joueur, vainqueur de carte…")} /></label>
            <label>{say("Selection", "Choix")}<input value={form.selection} maxLength={140} onChange={e => update("selection", e.target.value)} placeholder={say("Exact team, player or outcome", "Équipe, joueur ou résultat exact")} /></label>
            <div className="request-fields">
              <label>{say("Line (if applicable)", "Ligne (si nécessaire)")}<input type="number" step="any" value={form.line} onChange={e => update("line", e.target.value)} placeholder="2.5" /></label>
              <label>{say("Unit (if applicable)", "Unité (si nécessaire)")}<input value={form.unit} maxLength={40} onChange={e => update("unit", e.target.value)} placeholder={say("goals, points, rounds…", "buts, points, manches…")} /></label>
            </div>
            <label>{say("Period / scope", "Période / portée")}<input value={form.period} maxLength={80} onChange={e => update("period", e.target.value)} placeholder={say("Regulation only, full game including OT, map 1…", "Temps réglementaire, match avec prolongation, carte 1…")} /></label>
            <label>{say("Settlement rule (optional)", "Règle de règlement (facultatif)")}<input value={form.settlement} maxLength={180} onChange={e => update("settlement", e.target.value)} placeholder={say("Copy the rule that changes how this market wins", "Copie la règle qui détermine le gain de ce marché")} /></label>
            <details><summary>{say("Add the price you saw (optional)", "Ajouter la cote observée (facultatif)")}</summary>
              <div className="request-fields">
                <label>{say("Decimal odds", "Cote décimale")}<input type="number" min="1.001" step="any" value={form.decimalOdds} onChange={e => update("decimalOdds", e.target.value)} placeholder="1.85" /></label>
                <label>{say("When you saw this price", "Heure d’observation de la cote")}<input type="datetime-local" value={form.observedAt} onChange={e => update("observedAt", e.target.value)} /></label>
              </div><p className="fine">{say("Your copied price stays labelled as customer supplied until independently checked.", "Ta cote reste identifiée comme fournie par le client tant qu’elle n’a pas été vérifiée.")}</p>
            </details>
          </div>}
        </fieldset>
        {errors.length > 0 && <div className="note err" role="alert"><ul>{errors.map((error, i) => <li key={i}>{error}</li>)}</ul></div>}
        <div className="request-actions"><button type="submit" className="btn primary">{quick ? t("Add to my picks") : say(editing === null ? "Add to research request" : "Save event", editing === null ? "Ajouter à la demande" : "Enregistrer l’événement")}</button>
          {editing !== null && <button type="button" className="btn ghost" onClick={() => { setEditing(null); setForm(empty()); setErrors([]); }}>{say("Cancel edit", "Annuler")}</button>}</div>
        {notice && <p className="fine" role="status">{notice}</p>}
      </form>
      {!quick && <aside className="request-summary" aria-labelledby="request-summary-h">
        <span className="arena-eyebrow">{say("Research request", "Demande de recherche")}</span>
        <h2 id="request-summary-h">{say("Your events", "Tes événements")} <span className="num">{rows.length}/14</span></h2>
        <p className="request-info">{say("You supply the event details. The Swarm checks the event, timing, market rules and evidence before forecasting. If it cannot verify enough, the report explains the gaps and gives no pick.", "Tu fournis les détails. Le Swarm vérifie l’événement, l’heure, les règles et les données avant le pronostic. Si les preuves sont insuffisantes, le rapport explique les lacunes sans proposer de choix.")}</p>
        {!rows.length && <p className="request-empty">{say("Add an event to prepare your report.", "Ajoute un événement pour préparer ton rapport.")}</p>}
        <ol className="request-items">{rows.map((row, i) => <li key={i}>
          <span className="fine">{findStoredCategory(row.categoryId)?.name} · {row.competition}</span>
          <h3>{row.event}</h3><span className="fine">{timeFmt(row.start)}</span>
          <p>{row.selection ? [row.market, row.selection, row.line === undefined ? "" : String(row.line), row.unit, row.period].filter(Boolean).join(" · ") : say("Swarm chooses the market", "Le Swarm choisit le marché")}</p>
          {rowErrors[i]?.length > 0 && <p className="err-text" role="status">{rowErrors[i][0]}</p>}
          <div className="request-item-actions"><button type="button" className="linkish" onClick={() => edit(i)}>{say("Edit", "Modifier")}</button><button type="button" className="linkish" onClick={() => { setRows(old => old.filter((_, index) => index !== i)); if (editing === i) { setEditing(null); setForm(empty()); } else if (editing !== null && editing > i) setEditing(editing - 1); }}>{say("Remove", "Retirer")}</button></div>
        </li>)}</ol>
        {rows.length > 0 && <div className="request-total"><span>{say("Research price", "Prix de la recherche")}</span><strong className="num">{priceText(rows.length)} IMD</strong></div>}
        {job && !job.fits && <p className="note warn" role="alert">{say("These details are too long for one research job. Split the events into smaller requests; your market details will be kept intact.", "Ces détails dépassent la taille d’une recherche. Répartis les événements en plusieurs demandes; les détails du marché seront conservés.")}</p>}
        {editing !== null && <p className="fine">{say("Save or cancel your edit before reviewing the order.", "Enregistre ou annule la modification avant de vérifier la commande.")}</p>}
        {rows.length > 0 && <button className="btn primary block" type="button" disabled={!coupon || editing !== null} onClick={() => addPicks(rows)}>{t("Add to my picks")} · {picks.length + rows.length}/14</button>}
        <button type="button" className="btn ghost block" disabled={!canOrder} onClick={() => { const fresh = makeResearchCoupon(rows, Date.now(), getLatency()); if (fresh) checkout(fresh); else setNotice(say("Review the event times and required details before checkout.", "Vérifie les heures et les détails requis avant la commande.")); }}>{say("Review these events separately", "Vérifier ces événements séparément")}</button>
        <p className="fine">{say("1–4 events · 1 IMD. 5–9 · 1.5 IMD. 10–14 · 2 IMD. Network fees apply. This is research from supplied details; no live Stake connection is implied.", "1–4 événements · 1 IMD. 5–9 · 1,5 IMD. 10–14 · 2 IMD. Frais du réseau en supplément. Cette recherche utilise les détails fournis, sans connexion en direct à Stake.")}</p>
      </aside>}
    </div>
  </div>;
}
