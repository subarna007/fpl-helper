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
    .map((p) => {
      const pk = picks.find((x: Any) => x.element === p.id);
      return { p, flagged: Boolean(isFlagged(p)), h: hp(p), selling: Number(pk?.selling_price ?? p.now_cost) };
    })
    .sort((a, b) => (a.flagged !== b.flagged ? (a.flagged ? -1 : 1) : a.h - b.h));

  // players to buy: available, have played, not flagged; the best 25 per position
  const pool: Record<number, { p: Any; h: number }[]> = {};
  for (const pos of [1, 2, 3, 4]) {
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

export type Reason = { good: boolean; text: string };

// Plain-language points for and against a transfer, from the same model numbers.
// The points gain itself is shown separately, so it is not repeated here.
export function moveReasons(m: SingleMove, opts: { model: Model; startGW: number; horizon: number; teams: Map<number, Any> }): Reason[] {
  const { model, startGW, horizon, teams } = opts;
  const r: Reason[] = [];
  const add = (good: boolean, text: string) => r.push({ good, text });
  const inN = m.inP.web_name, outN = m.outP.web_name;
  if (isFlagged(m.outP)) add(true, `${outN} is a doubt: ${m.outP.news || "injured or suspended"}.`);

  const run = (p: Any) => {
    let gf = 0, cs = 0, n = 0, start = 0;
    for (let i = 0; i < horizon; i++) {
      const pr = model.predict(p, startGW + i);
      start = pr.pStart;
      for (const f of pr.fixtures) { gf += f.teamGoals; cs += f.csProb; n++; }
    }
    return { gf: n ? gf / n : 0, cs: n ? cs / n : 0, n, start };
  };
  const a = run(m.inP), b = run(m.outP);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const inTeam = teams.get(m.inP.team)?.short_name ?? "";
  const outTeam = teams.get(m.outP.team)?.short_name ?? "";

  if (a.n !== b.n) add(a.n > b.n, `${inTeam} play ${a.n} ${a.n === 1 ? "match" : "matches"} in this period, ${outTeam} play ${b.n}.`);
  if (Math.abs(a.start - b.start) >= 0.08)
    add(a.start > b.start, `${inN} is ${a.start > b.start ? "more" : "less"} likely to start: ${pct(a.start)} against ${pct(b.start)}.`);
  if (m.inP.element_type <= 2) {
    if (Math.abs(a.cs - b.cs) >= 0.03)
      add(a.cs > b.cs, `Clean sheet chance per match: ${inTeam} ${pct(a.cs)}, ${outTeam} ${pct(b.cs)}.`);
  } else if (Math.abs(a.gf - b.gf) >= 0.15) {
    add(a.gf > b.gf, `Goals expected per match: ${inTeam} ${a.gf.toFixed(1)}, ${outTeam} ${b.gf.toFixed(1)}.`);
  }
  if (m.inP.element_type === 1) {
    const x = Number(m.inP.saves_per_90 ?? 0), y = Number(m.outP.saves_per_90 ?? 0);
    if (Math.abs(x - y) >= 0.2)
      add(x > y, `Saves per 90 minutes: ${inN} ${x.toFixed(1)}, ${outN} ${y.toFixed(1)}. Every three saves earn a point.`);
  }
  if (m.inP.element_type !== 1) {
    const x = Number(m.inP.expected_goal_involvements_per_90 ?? 0), y = Number(m.outP.expected_goal_involvements_per_90 ?? 0);
    if (Math.abs(x - y) >= 0.05)
      add(x > y, `Expected goals and assists per 90 minutes: ${inN} ${x.toFixed(2)}, ${outN} ${y.toFixed(2)}.`);
  }
  if (m.inP.penalties_order === 1) add(true, `${inN} takes the penalties for ${inTeam}.`);
  else if (m.outP.penalties_order === 1) add(false, `You lose ${outTeam}'s penalty taker.`);

  const saved = m.selling - m.inP.now_cost;
  if (saved >= 5) add(true, `Frees £${(saved / 10).toFixed(1)}m for another move.`);
  const own = Number(m.inP.selected_by_percent ?? 0);
  if (own >= 20) add(true, `${own.toFixed(0)}% of managers own him, so you lose rank without him when he scores.`);
  else if (own < 5) add(true, `Only ${own.toFixed(1)}% own him, so his points gain you rank.`);
  return r;
}

// Fixtures and expected points for one player in each gameweek of the horizon.
export function playerRun(p: Any, opts: { model: Model; startGW: number; horizon: number; teams: Map<number, Any> }) {
  const { model, startGW, horizon, teams } = opts;
  const gws = Array.from({ length: horizon }, (_, i) => {
    const pr = model.predict(p, startGW + i);
    return {
      gw: startGW + i,
      pts: pr.pts,
      fixtures: pr.fixtures.map((f) => ({ opp: f.oppShort, isHome: f.isHome, difficulty: f.difficulty ?? 3 })),
    };
  });
  return {
    id: p.id,
    name: p.web_name,
    team: teams.get(p.team)?.short_name ?? "UNK",
    pos: p.element_type,
    price: p.now_cost,
    own: Number(p.selected_by_percent ?? 0),
    form: Number(p.form ?? 0),
    flagged: Boolean(isFlagged(p)),
    news: p.news || "",
    gws,
    total: Math.round(gws.reduce((s, g) => s + g.pts, 0) * 10) / 10,
  };
}

// Free transfers for the coming gameweek, worked out from the public history: one more each
// gameweek, at most five saved, and none used up in a wildcard or free hit week. Transfers already
// made for the coming gameweek are private until its deadline, so they are not counted.
export function freeTransfers(history: Any) {
  const played: Any[] = history?.current ?? [];
  if (!played.length) return 1;
  const chipWeeks = new Set((history?.chips ?? []).filter((c: Any) => c.name === "wildcard" || c.name === "freehit").map((c: Any) => c.event));
  let ft = 1;
  played.forEach((g, i) => {
    if (i === 0 || chipWeeks.has(g.event)) return; // the first gameweek has unlimited transfers
    ft = Math.min(5, Math.max(0, ft - Number(g.event_transfers ?? 0)) + 1);
  });
  return ft;
}
