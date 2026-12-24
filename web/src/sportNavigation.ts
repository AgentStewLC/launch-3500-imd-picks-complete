import { isRetiredCategory } from "./sportsCatalog";

/** Navigation does not depend on a successful schedule read or a selectable event count. */
export function publicSportTabs(supported: readonly string[], loaded: readonly string[], selected?: string | null): string[] {
  const current = selected && selected !== "All" && selected !== "Favorites" ? [selected] : [];
  return [...new Set([...supported, ...loaded, ...current])].filter(name => !!name && !isRetiredCategory(name));
}
