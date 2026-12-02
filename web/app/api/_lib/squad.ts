// Shared squad logic used by the Planner and Transfers pages, so both pages rank
// transfers the same way: by how much a move improves your best XI and captain
// over the next few gameweeks, using the expected-points model in xpts.ts.

import type { Model } from "./xpts";

type Any = any;

// predicting the same player for the same gameweek happens thousands of times
// while trying transfers, so remember the answers
export function makeXp(model: Model) {
  const memo = new Map<string, number>();
  return (p: Any, gw: number) => {
    const k = `${p.id}:${gw}`;
    let v = memo.get(k);
    if (v === undefined) {
      v = model.predict(p, gw).pts;
      memo.set(k, v);
    }
    return v;
  };
}
export type Xp = ReturnType<typeof makeXp>;

// The best legal XI for one gameweek: 1 GK, at least 3 DEF, 2 MID and 1 FWD,
// then the four best remaining outfield players. This covers every FPL formation.
export function bestXI(squad: Any[], gw: number, xp: Xp) {
  const scored = squad.map((p) => ({ p, pts: xp(p, gw) }));
  const by = (pos: number) => scored.filter((x) => x.p.element_type === pos).sort((a, b) => b.pts - a.pts);
  const gk = by(1), def = by(2), mid = by(3), fwd = by(4);
  if (!gk.length || def.length < 3 || mid.length < 2 || !fwd.length) {
    return { xi: [] as Any[], bench: scored, captain: null as Any, vice: null as Any, xiPoints: 0, benchPoints: 0, total: 0 };
  }
  const core = [gk[0], ...def.slice(0, 3), ...mid.slice(0, 2), fwd[0]];
  const rest = [...def.slice(3), ...mid.slice(2), ...fwd.slice(1)].sort((a, b) => b.pts - a.pts);
  const xi = [...core, ...rest.slice(0, 4)];
  const ids = new Set(xi.map((x) => x.p.id));
  const benchOut = scored.filter((x) => !ids.has(x.p.id) && x.p.element_type !== 1).sort((a, b) => b.pts - a.pts);
  const benchGk = scored.filter((x) => !ids.has(x.p.id) && x.p.element_type === 1);
  const bench = [...benchGk, ...benchOut];
  const byPts = xi.slice().sort((a, b) => b.pts - a.pts);
  const xiPoints = xi.reduce((s, x) => s + x.pts, 0);
  const captain = byPts[0];
  return {
    xi,
    bench,
    captain,
    vice: byPts[1] ?? byPts[0],
    xiPoints,
    benchPoints: benchOut.reduce((s, x) => s + x.pts, 0),
    total: xiPoints + captain.pts, // the captain's points count twice
  };
}

export function scoreHorizon(squad: Any[], gwStart: number, horizon: number, xp: Xp) {
  let sum = 0;
  const byGW: { gw: number; r: ReturnType<typeof bestXI> }[] = [];
  for (let i = 0; i < horizon; i++) {
    const r = bestXI(squad, gwStart + i, xp);
    byGW.push({ gw: gwStart + i, r });
    sum += r.total;
  }
  return { sum, byGW };
}

export function clubCounts(squad: Any[]) {
  const c: Record<number, number> = {};
  for (const p of squad) c[p.team] = (c[p.team] || 0) + 1;
  return c;
}

export function isFlagged(p: Any) {
  return (p.status && p.status !== "a") || (p.chance_of_playing_next_round != null && Number(p.chance_of_playing_next_round) < 75);
}

export type SingleMove = {
  outP: Any;
  inP: Any;
  selling: number;
  gain: number; // improvement of best XI + captain over the horizon
  outHorizon: number; // the two players' own projected points over the horizon
  inHorizon: number;
  scored: ReturnType<typeof scoreHorizon>;
};

// Every sensible single transfer, best first. Used by both the Planner and Transfers pages.
export function rankSingleTransfers(opts: {
  squad: Any[];
  picks: Any[];
  bank: number;
  elements: Any[];
  startGW: number;
  horizon: number;
  xp: Xp;
}) {
  const { squad, picks, bank, elements, startGW, horizon, xp } = opts;
  const hp = (p: Any) => {
    let s = 0;
    for (let i = 0; i < horizon; i++) s += xp(p, startGW + i);
    return s;
  };
  const baseline = scoreHorizon(squad, startGW, horizon, xp);
  const squadIds = new Set(squad.map((p) => p.id));
  const club = clubCounts(squad);

  // players to sell: flagged ones first, then the lowest projected
  const outs = squad
    .filter((p) => p.element_type !== 1)
    .map((p) => {
      const pk = picks.find((x: Any) => x.element === p.id);
      return { p, flagged: Boolean(isFlagged(p)), h: hp(p), selling: Number(pk?.selling_price ?? p.now_cost) };
    })
    .sort((a, b) => (a.flagged !== b.flagged ? (a.flagged ? -1 : 1) : a.h - b.h))
    .slice(0, 8);

  // players to buy: available, have played, not flagged; the best 25 per position
  const pool: Record<number, { p: Any; h: number }[]> = {};
  for (const pos of [2, 3, 4]) {
    pool[pos] = elements
      .filter((p) => p.element_type === pos && !squadIds.has(p.id))
      .filter((p) => (p.status ?? "a") === "a" && !isFlagged(p))
      .filter((p) => Number(p.minutes || 0) >= 180)
      .map((p) => ({ p, h: hp(p) }))
      .sort((a, b) => b.h - a.h)
      .slice(0, 25);
  }

  const moves: SingleMove[] = [];
  for (const o of outs) {
    const maxSpend = bank + o.selling;
    for (const c of pool[o.p.element_type] ?? []) {
      if (c.p.now_cost > maxSpend) continue;
      const would = (club[c.p.team] || 0) + (c.p.team === o.p.team ? 0 : 1);
      if (would > 3) continue;
      const next = squad.map((p) => (p.id === o.p.id ? c.p : p));
      const scored = scoreHorizon(next, startGW, horizon, xp);
      moves.push({ outP: o.p, inP: c.p, selling: o.selling, gain: scored.sum - baseline.sum, outHorizon: o.h, inHorizon: c.h, scored });
    }
  }
  moves.sort((a, b) => b.gain - a.gain);
  return { baseline, moves };
}

// Plain-language reasons for a transfer, built from the same model numbers.
export function moveReasons(m: SingleMove, opts: { model: Model; startGW: number; horizon: number; teams: Map<number, Any> }) {
  const { model, startGW, horizon, teams } = opts;
  const r: string[] = [];
  r.push(
    `Your best XI and captain gain ${m.gain.toFixed(1)} pts over the next ${horizon} gameweeks ` +
      `(${m.inP.web_name} ${m.inHorizon.toFixed(1)} vs ${m.outP.web_name} ${m.outHorizon.toFixed(1)} on their own).`
  );
  if (isFlagged(m.outP)) r.push(`${m.outP.web_name} is flagged: ${m.outP.news || "injury or suspension doubt"}.`);

  // fixture run, from the model's expected goals for and against
  const run = (p: Any) => {
    let gf = 0, cs = 0, n = 0;
    for (let i = 0; i < horizon; i++) {
      for (const f of model.predict(p, startGW + i).fixtures) { gf += f.teamGoals; cs += f.csProb; n++; }
    }
    return { gf: n ? gf / n : 0, cs: n ? cs / n : 0, n };
  };
  const a = run(m.inP), b = run(m.outP);
  const inTeam = teams.get(m.inP.team)?.short_name ?? "";
  const outTeam = teams.get(m.outP.team)?.short_name ?? "";
  if (m.inP.element_type === 2) {
    r.push(`Clean sheet chance per match: ${inTeam} ${Math.round(a.cs * 100)}% vs ${outTeam} ${Math.round(b.cs * 100)}%.`);
  } else {
    r.push(`Goals expected per match: ${inTeam} ${a.gf.toFixed(1)} vs ${outTeam} ${b.gf.toFixed(1)}.`);
  }
  if (a.n !== b.n) r.push(`${inTeam} play ${a.n} matches in this period, ${outTeam} play ${b.n}.`);
  const own = Number(m.inP.selected_by_percent ?? 0);
  if (own >= 20) r.push(`Owned by ${own.toFixed(0)}% of managers, so owning him protects your rank when he scores.`);
  else if (own < 5) r.push(`Owned by only ${own.toFixed(1)}% of managers: a differential that can gain you rank.`);
  return r;
}
