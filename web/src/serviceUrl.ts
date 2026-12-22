/** Public, unpaid preflight routes on this site's Pages deployment. Private wallet/report routes stay separate. */
export const PUBLIC_SERVICE_WORKER = "https://imd-picks-settlement.shytoshisotama.workers.dev";
type PublicServicePath = "/capacity" | "/admission/check";

function bridgeOrigin(origin?: string): boolean {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return url.protocol === "https:" && !url.port && url.origin === origin && (
      url.hostname === "imdpicks.com" || url.hostname === "www.imdpicks.com"
      || url.hostname === "launch-3500-imd-picks-complete.pages.dev"
      || /^[a-z0-9-]+\.launch-3500-imd-picks-complete\.pages\.dev$/.test(url.hostname)
    );
  } catch { return false; }
}

/** Use the fixed-upstream bridge only for the production service on a deployment that contains it. */
export function publicServiceUrl(base: string, path: PublicServicePath,
  origin = typeof window !== "undefined" ? window.location?.origin : undefined): string {
  if (path !== "/capacity" && path !== "/admission/check") throw new Error("Unsupported public service route");
  const root = base.replace(/\/+$/, "");
  return root === PUBLIC_SERVICE_WORKER && bridgeOrigin(origin) ? `${origin}/api/swarm${path}` : `${root}${path}`;
}
