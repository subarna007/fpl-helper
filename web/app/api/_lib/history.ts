// Match stats from every gameweek already played this season, for the model's recent-form inputs.
// A finished gameweek never changes, so it is kept in the server cache.
import { unstable_cache } from "next/cache";
import { fpl, mapLimit } from "./fpl";

type Any = any;

// the order of the numbers in each row
export const ROW = [
  "minutes", "starts", "expected_goals", "expected_assists", "goals_scored", "bonus", "bps", "saves",
  "yellow_cards", "defensive_contribution", "influence", "assists",
] as const;

export type GwStats = { gw: number; rows: Record<string, number[]>; matches: Record<string, number> };

/** Keep only what the model needs: `matches` holds how many games each player's club had. */
export function compactGw(gw: number, live: Any): GwStats {
  const rows: GwStats["rows"] = {}, matches: GwStats["matches"] = {};
  for (const el of live?.elements ?? []) {
    const n = (el.explain ?? []).length;
    if (!n) continue;
    matches[el.id] = n;
    if (Number(el.stats?.minutes ?? 0) > 0) rows[el.id] = ROW.map((k) => Number(el.stats[k] ?? 0));
  }
  return { gw, rows, matches };
}

const load = async (gw: number) => compactGw(gw, await fpl(`/event/${gw}/live/`));
const settled = unstable_cache(load, ["gw-stats-v1"], { revalidate: 7 * 86_400 });
const recent = unstable_cache(load, ["gw-stats-recent-v1"], { revalidate: 600 });
const memory = new Map<string, GwStats>();

/** Gameweeks whose matches have all been played. */
export function playedGws(bootstrap: Any, fixtures: Any[]): Any[] {
  return bootstrap.events.filter((e: Any) => {
    const fx = fixtures.filter((f) => f.event === e.id);
    return fx.length > 0 && fx.every((f) => f.finished || f.finished_provisional);
  });
}

export async function loadHistory(bootstrap: Any, fixtures: Any[]): Promise<GwStats[]> {
  const season = String(bootstrap.events[0]?.deadline_time ?? "").slice(0, 4);
  return mapLimit(playedGws(bootstrap, fixtures), 6, async (e: Any) => {
    // bonus points can still change until FPL marks the data as checked
    if (!e.data_checked) return recent(e.id);
    const key = `${season}-${e.id}`;
    let v = memory.get(key);
    if (!v) { v = await settled(e.id); memory.set(key, v); }
    return v;
  });
}
