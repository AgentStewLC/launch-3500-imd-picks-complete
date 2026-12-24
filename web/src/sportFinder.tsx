import { useMemo, useState } from "react";
import { useLang, useT } from "./i18n";
import { fold } from "./sports";
import { findBrowseCategory as findCategory, BROWSE_CATALOG as SPORTS_CATALOG } from "./sportsCatalog";
import type { Suggestion } from "./search";
import type { AddEventSeed } from "./researchForm";

const groups = ["Sports", "Esports", "Racing", "Specials"] as const;
type Props = {
  query: string; change: (q: string) => void; sport: string; league: string; choose: (sport: string) => void;
  suggestions: Suggestion[]; add: (seed: AddEventSeed) => void;
};

/** Search category aliases even when no upcoming fixture from that sport has loaded. */
export function SportFinder({ query, change, sport, league, choose, suggestions, add }: Props) {
  const t = useT();
  const lang = useLang();
  const [expanded, setExpanded] = useState(false);
  const [group, setGroup] = useState<typeof groups[number]>("Sports");
  const words = fold(query).replace(/[.-]/g, " ");
  const selected = findCategory(sport);
  const exact = findCategory(query);
  const results = useMemo(() => {
    const includes = (name: string) => fold(name).replace(/[.-]/g, " ").includes(words);
    return SPORTS_CATALOG.filter(c => words ? [c.name, c.id, t(c.name), ...c.aliases].some(includes) : c.group === group)
      .sort((a,b) => Number(b.id === exact?.id) - Number(a.id === exact?.id) || t(a.name).localeCompare(t(b.name)));
  }, [group, words, exact, t, lang]);
  const jump = (name: string) => { setExpanded(false); choose(name); };
  const category = exact ?? selected;
  const open = () => add({ categoryId: category?.id, competition: !exact && league !== "all" ? league : category?.league,
    event: !exact && !results.length && query.trim() && !query.includes("://") ? query.trim().slice(0,180) : undefined });
  const browsing = expanded || !!words && results.length > 0;
  return <>
    <div className="picker-bar">
      <label className="search">
        <span className="sr">{t("Find a sport, league, player or team")}</span>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15.5 15.5 6 6"/></svg>
        <input type="search" autoComplete="off" placeholder={t("Find a sport, league, player or team")} value={query}
          onChange={e => change(e.target.value)} onKeyDown={e => {
            if (e.key === "Escape") { change(""); setExpanded(false); }
            if (e.key === "Enter" && (exact || words && results.length === 1)) { e.preventDefault(); jump((exact ?? results[0]).name); }
          }} />
      </label>
      <button className="btn ghost" type="button" aria-expanded={browsing} aria-controls="sports-catalog" onClick={() => {
        if (browsing) { setExpanded(false); change(""); }
        else { setExpanded(true); change(""); setGroup(selected?.group ?? "Sports"); }
      }}>{browsing ? t("Close") : t("All sports")} <span className="num">{SPORTS_CATALOG.length}</span></button>
      <button className="btn primary" type="button" onClick={open}><span aria-hidden="true">＋</span>{category ? t("Add {sport} event",{sport:t(category.name)}) : t("Add an event")}</button>
    </div>
    <div id="sports-catalog" className="picker-menu" hidden={!browsing}>
      {!words && <div className="picker-groups" role="group" aria-label={t("Filter by sport")}>
        {groups.map(g => <button type="button" key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>{t(g)}</button>)}
      </div>}
      <div className="picker-options">
        {(expanded ? results : results.slice(0,6)).map(c =>
          <button type="button" key={c.id} aria-pressed={c.id === selected?.id} onClick={() => jump(c.name)}>
            {t(c.name)} <span aria-hidden="true">↗</span>
          </button>)}
        {!expanded && results.length > 6 && <button type="button" onClick={() => setExpanded(true)}>{t("Show all")} ({results.length})</button>}
        {!results.length && <span className="fine">{t("Use Add an event for a sport or competition that isn’t listed.")}</span>}
      </div>
    </div>
    {!!words && !expanded && suggestions.length > 0 && <div className="picker-suggestions">
      {suggestions.filter(x => x.kind !== "sport" && fold(x.value) !== words).slice(0,4).map(x =>
        <button type="button" key={x.kind + x.value} onClick={() => change(x.value)}>{x.label}</button>)}
    </div>}
  </>;
}
