// Small helpers for calling the public FPL API from the server.
import { FPL_HEADERS } from "./picks";

const FPL = "https://fantasy.premierleague.com/api";

// `revalidate` caches the answer on the server for that many seconds; use it only for
// data that no longer changes (a finished gameweek). Large answers are simply not cached.
export async function fpl(path: string, revalidate?: number) {
  const init: RequestInit & { next?: { revalidate: number } } = { headers: FPL_HEADERS };
  if (revalidate) init.next = { revalidate };
  else init.cache = "no-store";
  const r = await fetch(`${FPL}${path}`, init);
  if (!r.ok) throw new Error(`FPL request failed: ${r.status} (${path})`);
  return r.json();
}

// run async jobs a few at a time so the FPL API is not flooded
export async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export const num = (x: unknown) => (x == null || x === "" ? 0 : Number(x));
