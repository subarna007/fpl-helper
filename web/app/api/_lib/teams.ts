// Team analysis (see app/api/teams/route.ts). Pure: takes FPL API answers, returns one row per club.
//
// Where a club's goals come from, using what the FPL API records for every finished match:
//   - who scored them, by position. Goals by defenders (and goalkeepers) come mostly from set
//     pieces, so they are a fair guide to how dangerous a team is from corners and free kicks,
//     and how often a defence gets beaten from them.
//   - expected goals (xG) for and against, home and away, and the last six matches.
//   - who takes the penalties, corners and free kicks.
// The FPL API has no shot locations, so it cannot say whether goals come down the left, the
// right or the middle.
import { num } from "./fpl";
import { modelFor, targetGW } from "./xpts";

type Any = any;
type ByPos = { gk: number; def: number; mid: number; fwd: number; og: number };
const emptyPos = (): ByPos => ({ gk: 0, def: 0, mid: 0, fwd: 0, og: 0 });
const KEY: Record<number, keyof ByPos> = { 1: "gk", 2: "def", 3: "mid", 4: "fwd" };

export async function computeTeams(bootstrap: Any, fixtures: Any[]) {
  const model = await modelFor(bootstrap, fixtures);
  const startGW = targetGW(bootstrap);
  const byId = new Map<number, Any>();
  for (const p of bootstrap.elements) byId.set(p.id, p);
  const teams = new Map<number, Any>();
  for (const t of bootstrap.teams) teams.set(t.id, t);

  const done = fixtures
    .filter((f) => f.finished || f.finished_provisional)
    .sort((a, b) => String(a.kickoff_time).localeCompare(String(b.kickoff_time)));

  type Row = {
    played: number; w: number; d: number; l: number;
    gf: number; ga: number; cs: number; failedToScore: number;
    home: { p: number; gf: number; ga: number }; away: { p: number; gf: number; ga: number };
    scoredBy: ByPos; concededTo: ByPos;
    results: { gf: number; ga: number; opp: string; home: boolean; gw: number }[];
  };
  const rows = new Map<number, Row>();
  for (const t of bootstrap.teams) {
    rows.set(t.id, {
      played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, cs: 0, failedToScore: 0,
      home: { p: 0, gf: 0, ga: 0 }, away: { p: 0, gf: 0, ga: 0 },
      scoredBy: emptyPos(), concededTo: emptyPos(), results: [],
    });
  }

  for (const f of done) {
    const hs = num(f.team_h_score), as = num(f.team_a_score);
    const sides: [number, number, number, number, boolean][] = [
      [f.team_h, f.team_a, hs, as, true],
      [f.team_a, f.team_h, as, hs, false],
    ];
    for (const [tid, oid, gf, ga, home] of sides) {
      const r = rows.get(tid);
      if (!r) continue;
      r.played++; r.gf += gf; r.ga += ga;
      if (gf > ga) r.w++; else if (gf === ga) r.d++; else r.l++;
      if (ga === 0) r.cs++;
      if (gf === 0) r.failedToScore++;
      const v = home ? r.home : r.away;
      v.p++; v.gf += gf; v.ga += ga;
      r.results.push({ gf, ga, opp: teams.get(oid)?.short_name ?? "?", home, gw: num(f.event) });
    }
    // scorers: the h list holds the home team's scorers, the a list the away team's
    const stat = (id: string) => (f.stats ?? []).find((s: Any) => s.identifier === id);
    const goals = stat("goals_scored"), ogs = stat("own_goals");
    for (const [side, tid, oid] of [["h", f.team_h, f.team_a], ["a", f.team_a, f.team_h]] as const) {
      for (const g of goals?.[side] ?? []) {
        const k = KEY[byId.get(g.element)?.element_type ?? 3];
        rows.get(tid)!.scoredBy[k] += num(g.value);
        rows.get(oid)!.concededTo[k] += num(g.value);
      }
      // an own goal by this side's player counts for the other team
      for (const g of ogs?.[side] ?? []) {
        rows.get(oid)!.scoredBy.og += num(g.value);
        rows.get(tid)!.concededTo.og += num(g.value);
      }
    }
  }

  // expected goals for (sum of players' xG) and against (minutes-weighted xGC per 90), and xG by position
  const xgFor = new Map<number, ByPos>();
  const xgcMin = new Map<number, { s: number; m: number }>();
  for (const t of bootstrap.teams) { xgFor.set(t.id, emptyPos()); xgcMin.set(t.id, { s: 0, m: 0 }); }
  for (const p of bootstrap.elements) {
    const x = xgFor.get(p.team);
    if (!x) continue;
    x[KEY[p.element_type] ?? "mid"] += num(p.expected_goals);
    const m = num(p.minutes);
    if (m > 0) { const c = xgcMin.get(p.team)!; c.s += num(p.expected_goals_conceded_per_90) * m; c.m += m; }
  }

  // set-piece takers, first choice then second
  const takers = (teamId: number, key: string) =>
    bootstrap.elements
      .filter((p: Any) => p.team === teamId && p[key] != null && num(p[key]) > 0)
      .sort((a: Any, b: Any) => num(a[key]) - num(b[key]))
      .slice(0, 2)
      .map((p: Any) => ({ id: p.id, name: p.web_name, order: num(p[key]) }));

  // the players carrying the attack: share of the team's expected goal involvements
  const threats = (teamId: number) => {
    const ps = bootstrap.elements.filter((p: Any) => p.team === teamId && num(p.minutes) > 0);
    const total = ps.reduce((s: number, p: Any) => s + num(p.expected_goal_involvements), 0) || 1;
    return ps
      .map((p: Any) => ({
        id: p.id,
        name: p.web_name,
        pos: p.element_type,
        price: p.now_cost,
        goals: num(p.goals_scored),
        assists: num(p.assists),
        xgi: num(p.expected_goal_involvements),
        xgi90: num(p.expected_goal_involvements_per_90),
        share: num(p.expected_goal_involvements) / total,
      }))
      .sort((a: Any, b: Any) => b.xgi - a.xgi)
      .slice(0, 4);
  };

  const r2 = (x: number) => Math.round(x * 100) / 100;
  const out = bootstrap.teams.map((t: Any) => {
    const r = rows.get(t.id)!;
    const g = Math.max(1, r.played);
    const xf = xgFor.get(t.id)!;
    const xgf = xf.gk + xf.def + xf.mid + xf.fwd;
    const c = xgcMin.get(t.id)!;
    const xga90 = c.m > 0 ? c.s / c.m : 0;
    const last6 = r.results.slice(-6);
    const st = model.strength.get(t.id) ?? { att: 1, def: 1 };

    const next = fixtures
      .filter((f: Any) => f.event && f.event >= startGW && !f.finished && (f.team_h === t.id || f.team_a === t.id))
      .sort((a: Any, b: Any) => a.event - b.event || String(a.kickoff_time).localeCompare(String(b.kickoff_time)))
      .slice(0, 5)
      .map((f: Any) => {
        const home = f.team_h === t.id;
        const opp = home ? f.team_a : f.team_h;
        const xgFor = model.expGoals(t.id, opp, home);
        const xgAg = model.expGoals(opp, t.id, !home);
        const oppRow = rows.get(opp)!;
        const oppSetPieceConceded = oppRow.concededTo.gk + oppRow.concededTo.def;
        return {
          gw: f.event,
          opp: teams.get(opp)?.short_name ?? "?",
          home,
          xgFor: r2(xgFor),
          xgAgainst: r2(xgAg),
          cleanSheet: r2(Math.exp(-xgAg)),
          oppConcededToDefenders: oppSetPieceConceded,
        };
      });

    return {
      id: t.id,
      name: t.name,
      short: t.short_name,
      played: r.played,
      record: { w: r.w, d: r.d, l: r.l },
      gf: r.gf,
      ga: r.ga,
      cleanSheets: r.cs,
      failedToScore: r.failedToScore,
      xg: r2(xgf),
      xgPerGame: r2(xgf / g),
      xgaPerGame: r2(xga90),
      gfPerGame: r2(r.gf / g),
      gaPerGame: r2(r.ga / g),
      home: { ...r.home },
      away: { ...r.away },
      last6: { gf: last6.reduce((s, x) => s + x.gf, 0), ga: last6.reduce((s, x) => s + x.ga, 0), results: last6 },
      scoredBy: r.scoredBy,
      concededTo: r.concededTo,
      xgByPos: { gk: r2(xf.gk), def: r2(xf.def), mid: r2(xf.mid), fwd: r2(xf.fwd) },
      attack: r2(st.att),
      defence: r2(st.def),
      penalties: takers(t.id, "penalties_order"),
      corners: takers(t.id, "corners_and_indirect_freekicks_order"),
      freeKicks: takers(t.id, "direct_freekicks_order"),
      threats: threats(t.id),
      next,
    };
  });

  return { startGW, teams: out };
}
