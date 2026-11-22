// Expected FPL points for one player in one gameweek.
//
// The model follows the FPL scoring rules point by point instead of using one
// "form x difficulty" number:
//
//   minutes      chance of starting, of playing 60+, from starts this season and injury news
//   goals        expected goals per 90 x expected minutes x how many goals his team should score here
//   assists      the same with expected assists
//   clean sheet  probability his team concedes 0 (Poisson), if he plays 60+
//   conceded     -1 per 2 goals conceded (GK/DEF)
//   saves        1 per 3 saves (GK)
//   defensive    2 points when he reaches the defensive-contribution target
//                (10 for defenders, 12 for midfielders and forwards); uses how often
//                he actually reached it in his matches this season
//   bonus        bonus points per 90 this season
//   cards        yellow and red cards per 90
//
// Team goals come from a Poisson model: each team's attack and defence are
// estimated from this season's expected goals (xG) and real goals, shrunk towards
// the league average when few games have been played, with home advantage
// measured from this season's results.

type Any = any;

const POS = { 1: "GKP", 2: "DEF", 3: "MID", 4: "FWD" } as const;
const DC_TARGET: Record<number, number> = { 1: Infinity, 2: 10, 3: 12, 4: 12 };

// per-90 priors used when a player has played few minutes
const PRIOR: Record<number, { xg: number; xa: number; bonus: number; dc: number }> = {
  1: { xg: 0, xa: 0.01, bonus: 0.25, dc: 0 },
  2: { xg: 0.04, xa: 0.05, bonus: 0.25, dc: 8 },
  3: { xg: 0.12, xa: 0.12, bonus: 0.25, dc: 7 },
  4: { xg: 0.3, xa: 0.08, bonus: 0.3, dc: 4 },
};
const PRIOR_MIN = 450; // weight of the prior, in minutes

export type FixtureCtx = {
  oppId: number;
  oppShort: string;
  isHome: boolean;
  difficulty: number;
  kickoff: string | null;
  teamGoals: number; // expected goals for the player's team
  oppGoals: number; // expected goals for the opponent
  csProb: number;
};

export type Prediction = {
  pts: number;
  xMins: number;
  pStart: number;
  parts: Record<string, number>;
  fixtures: FixtureCtx[];
  reasons: string[];
};

function poisson(k: number, l: number) {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
}
function pAtLeast(k: number, l: number) {
  let s = 0;
  for (let i = 0; i < k; i++) s += poisson(i, l);
  return Math.max(0, 1 - s);
}
// E[floor(X / n)] for X ~ Poisson(l)
function expFloorDiv(l: number, n: number) {
  let e = 0;
  for (let i = n; i < 40; i++) e += Math.floor(i / n) * poisson(i, l);
  return e;
}
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: any) => (x == null || x === "" ? 0 : Number(x));

export type Model = ReturnType<typeof buildModel>;

export function buildModel(bootstrap: Any, fixtures: Any[]) {
  const teams = new Map<number, Any>();
  for (const t of bootstrap.teams) teams.set(t.id, t);

  const done = fixtures.filter((f) => f.finished || f.finished_provisional);
  const nGames = Math.max(1, done.length);
  const goals = done.reduce((s, f) => s + num(f.team_h_score) + num(f.team_a_score), 0);
  const homeGoals = done.reduce((s, f) => s + num(f.team_h_score), 0);
  const leagueGoals = done.length >= 20 ? goals / nGames : 2.75; // per match, both teams
  const homeShare = done.length >= 20 && goals > 0 ? homeGoals / goals : 0.55;
  const HOME = 2 * homeShare; // e.g. 1.12
  const AWAY = 2 - HOME;
  const perTeam = leagueGoals / 2;

  // games, goals for/against per team
  const tg = new Map<number, { g: number; gf: number; ga: number }>();
  for (const t of bootstrap.teams) tg.set(t.id, { g: 0, gf: 0, ga: 0 });
  for (const f of done) {
    const h = tg.get(f.team_h), a = tg.get(f.team_a);
    if (h) { h.g++; h.gf += num(f.team_h_score); h.ga += num(f.team_a_score); }
    if (a) { a.g++; a.gf += num(f.team_a_score); a.ga += num(f.team_h_score); }
  }

  // team xG for (sum of players' xG) and xG against (minutes-weighted xGC per 90)
  const txg = new Map<number, { xg: number; xgcMin: number; mins: number }>();
  for (const t of bootstrap.teams) txg.set(t.id, { xg: 0, xgcMin: 0, mins: 0 });
  for (const p of bootstrap.elements) {
    const t = txg.get(p.team);
    if (!t) continue;
    t.xg += num(p.expected_goals);
    const m = num(p.minutes);
    if (m > 0) { t.xgcMin += num(p.expected_goals_conceded_per_90) * m; t.mins += m; }
  }

  const strength = new Map<number, { att: number; def: number }>();
  for (const t of bootstrap.teams) {
    const g = tg.get(t.id)!, x = txg.get(t.id)!;
    const games = g.g;
    if (games === 0) { strength.set(t.id, { att: 1, def: 1 }); continue; }
    const xgf = x.xg / games;
    const xga = x.mins > 0 ? x.xgcMin / x.mins : perTeam;
    const gf = g.gf / games, ga = g.ga / games;
    const attRaw = (0.65 * xgf + 0.35 * gf) / perTeam;
    const defRaw = (0.65 * xga + 0.35 * ga) / perTeam;
    const w = games / (games + 4); // shrink towards average early in the season
    strength.set(t.id, { att: w * attRaw + (1 - w), def: w * defRaw + (1 - w) });
  }

  function expGoals(teamId: number, oppId: number, home: boolean) {
    const a = strength.get(teamId) ?? { att: 1, def: 1 };
    const o = strength.get(oppId) ?? { att: 1, def: 1 };
    return perTeam * a.att * o.def * (home ? HOME : AWAY);
  }
  // a team's average expected goals against an average opponent (neutral venue)
  const avgFor = (teamId: number) => perTeam * (strength.get(teamId)?.att ?? 1);
  const avgAgainst = (teamId: number) => perTeam * (strength.get(teamId)?.def ?? 1);

  // how often each player reached the defensive-contribution target this season
  const dcHits = new Map<number, number>();
  const byId = new Map<number, Any>();
  for (const p of bootstrap.elements) byId.set(p.id, p);
  for (const f of done) {
    const st = (f.stats ?? []).find((s: Any) => s.identifier === "defensive_contribution");
    if (!st) continue;
    for (const side of ["h", "a"]) {
      for (const row of st[side] ?? []) {
        const p = byId.get(row.element);
        if (p && num(row.value) >= DC_TARGET[p.element_type]) dcHits.set(row.element, (dcHits.get(row.element) ?? 0) + 1);
      }
    }
  }

  function fixturesFor(teamId: number, gw: number): Any[] {
    return fixtures.filter((f) => f.event === gw && (f.team_h === teamId || f.team_a === teamId));
  }

  function minutesModel(p: Any) {
    const games = Math.max(1, tg.get(p.team)?.g ?? 1);
    const starts = num(p.starts);
    const minutes = num(p.minutes);
    const startRate = Math.min(0.97, (starts + 0.3) / (games + 0.6));
    const minsPerStart = starts > 0 ? Math.min(90, Math.max(45, minutes / Math.max(starts, 1))) : 60;

    // availability from injury / suspension news
    let avail = 1;
    let availNote = "";
    const chance = p.chance_of_playing_next_round;
    if (p.status === "u" || p.status === "n") { avail = 0; availNote = "Not available (left the club or on loan)"; }
    else if (p.status === "s") { avail = chance != null ? num(chance) / 100 : 0; availNote = "Suspended"; }
    else if (p.status === "i") { avail = chance != null ? num(chance) / 100 : 0; availNote = `Injured${p.news ? `: ${p.news}` : ""}`; }
    else if (chance != null && num(chance) < 100) { avail = num(chance) / 100; availNote = `${num(chance)}% chance of playing${p.news ? ` (${p.news})` : ""}`; }

    const pStart = avail * startRate;
    const pSub = avail * (1 - startRate) * 0.45; // non-starters come off the bench a little under half the time
    const p60 = pStart * (minsPerStart >= 80 ? 0.93 : minsPerStart >= 70 ? 0.8 : minsPerStart >= 60 ? 0.62 : 0.35);
    const xMins = pStart * minsPerStart + pSub * 20;
    return { games, starts, minutes, startRate, minsPerStart, avail, availNote, pStart, pSub, p60, xMins };
  }

  const shrink = (rate: number, minutes: number, prior: number) => (rate * minutes + prior * PRIOR_MIN) / (minutes + PRIOR_MIN);

  function predict(p: Any, gw: number): Prediction {
    const pos = Number(p.element_type) as 1 | 2 | 3 | 4;
    const sc = bootstrap.game_config?.scoring ?? {};
    const pk = POS[pos];
    const goalPts = num(sc.goals_scored?.[pk] ?? [10, 6, 5, 4][pos - 1]);
    const csPts = num(sc.clean_sheets?.[pk] ?? [4, 4, 1, 0][pos - 1]);
    const gcPts = num(sc.goals_conceded?.[pk] ?? [-1, -1, 0, 0][pos - 1]);
    const dcPts = num(sc.defensive_contribution?.[pk] ?? [0, 2, 2, 2][pos - 1]);
    const astPts = num(sc.assists ?? 3);

    const m = minutesModel(p);
    const fxs = fixturesFor(p.team, gw);
    const prior = PRIOR[pos];
    const xg90 = shrink(num(p.expected_goals_per_90), m.minutes, prior.xg);
    const xa90 = shrink(num(p.expected_assists_per_90), m.minutes, prior.xa);
    const bonus90 = shrink(m.minutes > 0 ? (num(p.bonus) * 90) / m.minutes : 0, m.minutes, prior.bonus);
    const saves90 = num(p.saves_per_90);
    const yc90 = m.minutes > 0 ? (num(p.yellow_cards) * 90) / m.minutes : 0.1;
    const rc90 = m.minutes > 0 ? (num(p.red_cards) * 90) / m.minutes : 0.005;

    // defensive contribution: real hit rate per start, blended with a Poisson estimate
    const dc90 = shrink(num(p.defensive_contribution_per_90), m.minutes, prior.dc);
    const dcTarget = DC_TARGET[pos];
    const dcPois = Number.isFinite(dcTarget) ? pAtLeast(dcTarget, (dc90 * m.minsPerStart) / 90) : 0;
    const hits = dcHits.get(p.id) ?? 0;
    const dcRate = Number.isFinite(dcTarget) ? (hits + 3 * dcPois) / (m.starts + 3) : 0;

    const parts: Record<string, number> = {
      minutes: 0, goals: 0, assists: 0, cleanSheet: 0, conceded: 0, saves: 0, defensive: 0, bonus: 0, cards: 0,
    };
    const ctxs: FixtureCtx[] = [];

    for (const f of fxs) {
      const isHome = f.team_h === p.team;
      const oppId = isHome ? f.team_a : f.team_h;
      const teamGoals = expGoals(p.team, oppId, isHome);
      const oppGoals = expGoals(oppId, p.team, !isHome);
      const attScale = teamGoals / avgFor(p.team);
      const defScale = oppGoals / avgAgainst(p.team);
      const cs = Math.exp(-oppGoals);
      const minFrac = m.xMins / 90;

      parts.minutes += (m.pStart + m.pSub) * 1 + m.p60 * 1;
      parts.goals += xg90 * minFrac * attScale * goalPts;
      parts.assists += xa90 * minFrac * attScale * astPts;
      parts.cleanSheet += m.p60 * cs * csPts;
      if (gcPts) parts.conceded += gcPts * expFloorDiv(oppGoals * Math.min(1, m.minsPerStart / 90), 2) * m.pStart;
      if (pos === 1) parts.saves += expFloorDiv(((saves90 * m.minsPerStart) / 90) * Math.max(0.6, defScale), 3) * m.pStart;
      parts.defensive += dcPts * dcRate * m.pStart;
      parts.bonus += bonus90 * minFrac * (0.6 + 0.4 * Math.min(1.6, attScale));
      parts.cards += -1 * yc90 * minFrac - 3 * rc90 * minFrac;

      ctxs.push({
        oppId,
        oppShort: teams.get(oppId)?.short_name ?? "?",
        isHome,
        difficulty: isHome ? f.team_h_difficulty : f.team_a_difficulty,
        kickoff: f.kickoff_time ?? null,
        teamGoals: r2(teamGoals),
        oppGoals: r2(oppGoals),
        csProb: r2(cs),
      });
    }

    for (const k of Object.keys(parts)) parts[k] = r2(parts[k]);
    const pts = r1(Object.values(parts).reduce((s, v) => s + v, 0));

    // reasons, in plain language, biggest contributions first
    const reasons: string[] = [];
    const team = teams.get(p.team)?.short_name ?? "";
    if (fxs.length === 0) reasons.push(`${team} have no match this gameweek, so 0 points.`);
    else {
      if (m.availNote) reasons.push(m.availNote + ".");
      reasons.push(
        `Started ${m.starts} of ${team}'s ${m.games} matches (about ${Math.round(m.minsPerStart)} minutes when he starts): ` +
          `${pct(m.pStart)} chance he starts${fxs.length > 1 ? " each match" : ""}.`
      );
      for (const c of ctxs) {
        reasons.push(
          `${c.isHome ? "Home" : "Away"} vs ${c.oppShort}: ${team} expected to score ${c.teamGoals.toFixed(1)} and concede ${c.oppGoals.toFixed(1)}` +
            (pos <= 2 ? ` (clean sheet chance ${pct(c.csProb)}).` : ".")
        );
      }
      if (fxs.length > 1) reasons.push(`Double gameweek: two matches, so two chances to score.`);
      const atk = parts.goals + parts.assists;
      if (pos >= 2 && xg90 + xa90 > 0.05)
        reasons.push(
          `${num(p.expected_goals_per_90).toFixed(2)} xG and ${num(p.expected_assists_per_90).toFixed(2)} xA per 90 this season: ${atk.toFixed(1)} points expected from goals and assists.`
        );
      if (pos <= 2 && parts.cleanSheet > 0.3) reasons.push(`${parts.cleanSheet.toFixed(1)} points expected from a clean sheet.`);
      if (pos === 1 && parts.saves > 0.2) reasons.push(`Makes ${saves90.toFixed(1)} saves per 90: ${parts.saves.toFixed(1)} points expected from saves.`);
      if (dcPts && m.starts > 0 && (hits > 0 || dcRate > 0.15))
        reasons.push(
          `Reached the defensive contribution target (${dcTarget} actions) in ${hits} of ${m.starts} starts: ${parts.defensive.toFixed(1)} points expected.`
        );
      if (parts.bonus >= 0.4) reasons.push(`${num(p.bonus)} bonus points so far this season: ${parts.bonus.toFixed(1)} expected.`);
    }

    return { pts, xMins: Math.round(m.xMins), pStart: r2(m.pStart), parts, fixtures: ctxs, reasons };
  }

  return { predict, expGoals, strength, perTeam, HOME };
}

// one model per bootstrap object, so routes can call it many times cheaply
const cache = new WeakMap<object, Model>();
export function modelFor(bootstrap: Any, fixtures: Any[]): Model {
  let m = cache.get(bootstrap);
  if (!m) { m = buildModel(bootstrap, fixtures); cache.set(bootstrap, m); }
  return m;
}

export function xpts(p: Any, gw: number, bootstrap: Any, fixtures: Any[]) {
  return modelFor(bootstrap, fixtures).predict(p, gw).pts;
}

// the gameweek predictions should be for: the next one once the current deadline has passed
export function targetGW(bootstrap: Any) {
  const next = bootstrap.events.find((e: Any) => e.is_next);
  const cur = bootstrap.events.find((e: Any) => e.is_current);
  return next?.id ?? cur?.id ?? 1;
}
