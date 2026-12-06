/** Match only participants in this result. Providers can use a different abbreviation than the league. */
export type ResultTeam = { displayName?: string; shortDisplayName?: string; name?: string; location?: string; abbreviation?: string };
type Participant = { homeAway?: string; team?: ResultTeam; athlete?: { displayName?: string; shortName?: string } };

const key = (s = "") => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[.'’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// NHL standings teamAbbrev, keyed by full club name. In particular ESPN may use NJ, TB or SJ.
const nhlCode: Record<string, string> = {
  "anaheim ducks": "ana", "boston bruins": "bos", "buffalo sabres": "buf", "calgary flames": "cgy",
  "carolina hurricanes": "car", "chicago blackhawks": "chi", "colorado avalanche": "col", "columbus blue jackets": "cbj",
  "dallas stars": "dal", "detroit red wings": "det", "edmonton oilers": "edm", "florida panthers": "fla",
  "los angeles kings": "lak", "minnesota wild": "min", "montreal canadiens": "mtl", "nashville predators": "nsh",
  "new jersey devils": "njd", "new york islanders": "nyi", "new york rangers": "nyr", "ottawa senators": "ott",
  "philadelphia flyers": "phi", "pittsburgh penguins": "pit", "san jose sharks": "sjs", "seattle kraken": "sea",
  "st louis blues": "stl", "tampa bay lightning": "tbl", "toronto maple leafs": "tor", "utah mammoth": "uta",
  "vancouver canucks": "van", "vegas golden knights": "vgk", "washington capitals": "wsh", "winnipeg jets": "wpg",
};

export function participantIndex(cs: Participant[], selection: string, side?: string | null): number {
  const text = key(selection);
  const namedSide = /^(home|away)(?: team)?$/.exec(text)?.[1];
  const taggedSide = side === "home" || side === "away" ? side : undefined;
  if (namedSide && taggedSide && namedSide !== taggedSide) return -1;
  const candidates = cs.map((c, i) => {
    if ((namedSide || taggedSide) && c.homeAway !== (namedSide || taggedSide)) return -1;
    if (!text || namedSide) return namedSide || taggedSide ? i : -1;
    const team = c.team, full = key(team?.displayName ?? c.athlete?.displayName);
    const aliases = [team?.abbreviation, team?.shortDisplayName, team?.location, team?.name, c.athlete?.shortName];
    if (team && nhlCode[full] === text) return i;
    if (aliases.some(alias => alias && key(alias) === text)) return i;
    // Keep full names and contiguous whole words (e.g. Nashville or a fighter's surname).
    return full === text || (text.length >= 3 && (" " + full + " ").includes(" " + text + " ")) ? i : -1;
  }).filter(i => i >= 0);
  return candidates.length === 1 ? candidates[0] : -1;
}
