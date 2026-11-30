/** V16.2.1: the outcome document a refused or failed request points to, read for its stated reason. */
export type Refusal = { reason?: string; detail?: string; limit?: number; uri: string };
export function refusalOf(doc: unknown, uri: string): Refusal {
  const found: { reason?: string; detail?: string } = {};
  const walk = (v: unknown, depth: number) => {
    if (!v || typeof v !== "object" || depth > 5) return;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === "string" && /^(reason|code|error)$/i.test(k) && !found.reason) found.reason = x;
      else if (typeof x === "string" && /^(detail|message|details)$/i.test(k) && !found.detail) found.detail = x;
      else if (Array.isArray(x) && /^(issues|errors|details)$/i.test(k) && !found.detail) found.detail = x.map((i) => (typeof i === "string" ? i : (i as { message?: string; detail?: string })?.message ?? (i as { detail?: string })?.detail ?? "")).filter(Boolean).join("; ") || undefined;
      else if (typeof x === "object") walk(x, depth + 1);
    }
  };
  walk(doc, 0);
  const lim = /<=\s*([\d,]+)\s*characters/i.exec(found.detail ?? "")?.[1];
  return { ...found, limit: lim ? Number(lim.replace(/,/g, "")) : undefined, uri };
}
