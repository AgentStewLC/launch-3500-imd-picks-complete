import { readScores, type ScoreRow } from "./scoreboard";

type Snapshot = { rows?: ScoreRow[]; time?: number };
const channels = new Map<string, ReturnType<typeof createFeed>>();

// A league has a single poller, even when the report, match cards and selection panel show it at the same time.
function createFeed(path: string) {
  const listeners = new Set<() => void>();
  let snapshot: Snapshot | undefined;
  let request: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function stop() {
    clearTimeout(timer);
    request?.abort();
    request = undefined;
  }
  function publish(next: Snapshot | undefined) {
    snapshot = next;
    listeners.forEach(listener => listener());
  }
  async function read() {
    if (!listeners.size || document.hidden || request) return;
    clearTimeout(timer);
    const active = new AbortController();
    request = active;
    const timeout = setTimeout(() => active.abort(), 12000);
    try {
      const response = await fetch("https://site.api.espn.com/apis/site/v2/sports/" + path + "/scoreboard", { signal: active.signal });
      if (!response.ok) throw Error("Scoreboard HTTP " + response.status);
      const rows = readScores(await response.json(), path);
      if (request === active) publish({ rows, time: Date.now() });
    } catch {
      if (request === active) publish({});
    } finally {
      clearTimeout(timeout);
      if (request === active) {
        request = undefined;
        if (listeners.size && !document.hidden) timer = setTimeout(read, 60000);
      }
    }
  }
  function visibility() {
    if (document.hidden) stop();
    else {
      if (snapshot?.time && Date.now() - snapshot.time > 60000) publish(undefined);
      void read();
    }
  }
  return {
    snapshot: () => snapshot,
    retry: read,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) {
        document.addEventListener("visibilitychange", visibility);
        queueMicrotask(read);
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          stop();
          snapshot = undefined;
          document.removeEventListener("visibilitychange", visibility);
        }
      };
    },
  };
}

export function scoreFeed(path: string) {
  let feed = channels.get(path);
  if (!feed) { feed = createFeed(path); channels.set(path, feed); }
  return feed;
}
