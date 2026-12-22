// Squad building and hindsight lineups, shared by the Review and Chips pages.
import { bestXI, clubCounts, isFlagged, type Xp } from "./squad";

type Any = any;

// ---------- hindsight: the best lineup from known points ----------

export type Scored = { id: number; pos: number; pts: number };

// Every legal FPL formation: 1 GK, 3-5 DEF, 2-5 MID, 1-3 FWD, 11 players.
const FORMATIONS: [number, number, number][] = [];
for (let d = 3; d <= 5; d++) for (let m = 2; m <= 5; m++) for (let f = 1; f <= 3; f++) if (d + m + f === 10) FORMATIONS.push([d, m, f]);

// The highest-scoring legal XI and captain from a set of players whose points are known.
// With bench boost every player counts. `mult` is 2 for a normal captain, 3 for triple captain.
export function bestLineup(players: Scored[], mult = 2, benchBoost = false) {
  const by = (pos: number) => players.filter((p) => p.pos === pos).sort((a, b) => b.pts - a.pts);
  const gk = by(1), def = by(2), mid = by(3), fwd = by(4);
  let xi: Scored[] = [];
  if (benchBoost) xi = players.slice();
  else {
    let best = -Infinity;
    for (const [d, m, f] of FORMATIONS) {
      if (!gk.length || def.length < d || mid.length < m || fwd.length < f) continue;
      const pick = [gk[0], ...def.slice(0, d), ...mid.slice(0, m), ...fwd.slice(0, f)];
      const s = pick.reduce((t, p) => t + p.pts, 0);
      if (s > best) { best = s; xi = pick; }
    }
  }
  const captain = xi.slice().sort((a, b) => b.pts - a.pts)[0] ?? null;
  const sum = xi.reduce((t, p) => t + p.pts, 0);
  return { xi, captain, total: sum + (captain ? captain.pts * (mult - 1) : 0), formation: formationOf(xi) };
}

function formationOf(xi: Scored[]) {
  const c = [2, 3, 4].map((pos) => xi.filter((p) => p.pos === pos).length);
  return c.join("-");
}

// ---------- building a squad from expected points ----------

// Searches for a strong legal 15 (2 GK, 5 DEF, 5 MID, 3 FWD, at most 3 per club, within budget)
// that maximises the best XI + captain over the given gameweeks. Starts from the cheapest legal
// squad and keeps making the best upgrade (one player, then pairs of players) until none helps.
export function optimiseSquad(opts: { elements: Any[]; gws: number[]; budget: number; xp: Xp; minMinutes?: number; benchMinutes?: number }) {
  const { elements, gws, budget, xp, minMinutes = 180, benchMinutes = 1 } = opts;
  const horizon = (p: Any) => gws.reduce((s, g) => s + xp(p, g), 0);

  const avail = elements.filter((p) => (p.status ?? "a") === "a" && !isFlagged(p));
  const pools: Record<number, Any[]> = {};
  const pairPools: Record<number, Any[]> = {};
  const SIZE: Record<number, [number, number]> = { 1: [8, 3], 2: [24, 6], 3: [24, 6], 4: [16, 4] };
  for (const pos of [1, 2, 3, 4]) {
    const all = avail.filter((p) => p.element_type === pos);
    const best = all.filter((p) => num(p.minutes) >= minMinutes).map((p) => ({ p, h: horizon(p) })).sort((a, b) => b.h - a.h).slice(0, SIZE[pos][0]).map((x) => x.p);
    const cheap = all.filter((p) => num(p.minutes) >= benchMinutes).sort((a, b) => a.now_cost - b.now_cost || horizon(b) - horizon(a)).slice(0, SIZE[pos][1]);
    const seen = new Set<number>();
    pools[pos] = [...best, ...cheap].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
    const seen2 = new Set<number>();
    pairPools[pos] = [...best.slice(0, 10), ...cheap].filter((p) => (seen2.has(p.id) ? false : (seen2.add(p.id), true)));
  }

  const score = (sq: Any[]) => {
    let s = 0;
    for (const g of gws) {
      const r = bestXI(sq, g, xp);
      s += r.total + 0.1 * r.benchPoints; // a little credit for a bench that can cover
    }
    return s;
  };
  const cost = (sq: Any[]) => sq.reduce((s, p) => s + p.now_cost, 0);
  const clubsOk = (sq: Any[]) => Object.values(clubCounts(sq)).every((n) => n <= 3);

  // cheapest legal squad
  let squad: Any[] = [];
  const NEED: Record<number, number> = { 1: 2, 2: 5, 3: 5, 4: 3 };
  for (const pos of [1, 2, 3, 4]) {
    const byCost = pools[pos].slice().sort((a, b) => a.now_cost - b.now_cost);
    for (const p of byCost) {
      if (squad.filter((x) => x.element_type === pos).length >= NEED[pos]) break;
      if (clubsOk([...squad, p])) squad.push(p);
    }
  }
  if (squad.length !== 15 || cost(squad) > budget) return null;

  let current = score(squad);
  const ids = () => new Set(squad.map((p) => p.id));

  function singlePass() {
    let bestGain = 0.05, bestNext: Any[] | null = null, bestScore = current;
    const have = ids(), spent = cost(squad);
    for (let i = 0; i < 15; i++) {
      const out = squad[i];
      for (const inP of pools[out.element_type]) {
        if (have.has(inP.id)) continue;
        if (spent - out.now_cost + inP.now_cost > budget) continue;
        const next = squad.slice(); next[i] = inP;
        if (!clubsOk(next)) continue;
        const s = score(next);
        if (s - current > bestGain) { bestGain = s - current; bestNext = next; bestScore = s; }
      }
    }
    if (bestNext) { squad = bestNext; current = bestScore; return true; }
    return false;
  }

  // downgrade one player to afford upgrading another
  function pairPass() {
    const have = ids(), spent = cost(squad);
    const top = (pos: number) => pairPools[pos];
    let bestGain = 0.05, bestNext: Any[] | null = null, bestScore = current;
    for (let i = 0; i < 15; i++) {
      for (let j = i + 1; j < 15; j++) {
        const a = squad[i], b = squad[j];
        for (const ia of top(a.element_type)) {
          if (have.has(ia.id)) continue;
          for (const ib of top(b.element_type)) {
            if (have.has(ib.id) || ib.id === ia.id) continue;
            if (spent - a.now_cost - b.now_cost + ia.now_cost + ib.now_cost > budget) continue;
            const next = squad.slice(); next[i] = ia; next[j] = ib;
            if (!clubsOk(next)) continue;
            const s = score(next);
            if (s - current > bestGain) { bestGain = s - current; bestNext = next; bestScore = s; }
          }
        }
      }
    }
    if (bestNext) { squad = bestNext; current = bestScore; return true; }
    return false;
  }

  for (let round = 0; round < 4; round++) {
    let n = 0;
    while (singlePass() && n++ < 40) { /* keep upgrading */ }
    if (!pairPass()) break;
  }

  return { squad, cost: cost(squad), score: current };
}

const num = (x: unknown) => (x == null || x === "" ? 0 : Number(x));
