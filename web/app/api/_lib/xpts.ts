// Expected FPL points for one player in one gameweek.
//
// The model is trained on every player and gameweek from 2021/22 up to this season (about
// 140,000 rows). Small decision-tree models (gradient boosting) each predict one part of the FPL score: playing
// time, goals, assists, bonus, cards, saves and defensive contributions. Clean sheets and goals
// conceded follow from team ratings. The parts are added up with the FPL scoring rules, so every
// prediction can still be explained.
//
// Inputs, all known before the deadline:
//   recent form   minutes, starts, xG, xA, goals, bonus and more, averaged over a player's last few
//                 matches (half-life 2.5), last couple of months (8) and last season or so (25)
//   the match     goals each side should score, from attack and defence ratings updated after every match
//   availability  FPL's injury and suspension news, with expected return dates
//
// The trees and last season's player histories are in ./model. How they were trained: /training.

import trees from "./model/trees.json";
import past from "./model/history.json";
import { loadHistory, playedGws, type GwStats } from "./history";

type Any = any;
type Tree = [number[], number[], number[], number[], number[]];
type Forest = { link: string; features: string[]; trees: Tree[] };

const FORESTS = trees as unknown as Record<string, Forest>;
const PAST = past as unknown as {
  season: number; lambda_: number[]; gap: number; avgGoals: number;
  teamCfg: { k: number; wx: number; carry: number; H: number; promo: number[] };
  teams: Record<string, number[]>; priors: Record<string, number[]>; players: Record<string, number[]>;
};

const POS = { 1: "GKP", 2: "DEF", 3: "MID", 4: "FWD" } as const;
const DC_TARGET: Record<number, number> = { 1: Infinity, 2: 10, 3: 12, 4: 12 };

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

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: any) => (x == null || x === "" ? 0 : Number(x));

// E[floor(X / n)] for X ~ Poisson(l)
function expFloorDiv(l: number, n: number) {
  let e = 0, p = Math.exp(-l);
  for (let i = 1; i < 20; i++) { p *= l / i; if (i >= n) e += Math.floor(i / n) * p; }
  return e;
}

/** The raw score of one forest: walk every tree and add up the leaves. */
function forest(name: string, x: Record<string, number>) {
  const f = FORESTS[name];
  const v = f.features.map((k) => x[k]);
  let s = 0;
  for (const [feat, thr, left, right, leaf] of f.trees) {
    let i = feat.length ? 0 : -1;
    while (i >= 0) i = v[feat[i]] <= thr[i] ? left[i] : right[i];
    s += leaf[-i - 1];
  }
  return s;
}
const logistic = (x: number) => 1 / (1 + Math.exp(-x));

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "Expected back 2 Jan" or "Suspended until 2 Jan" as a time, or null when no date is given. */
export function returnDate(news: string | null | undefined, near: number): number | null {
  const m = /(?:back|until)\s+(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.exec(news ?? "");
  if (!m || !Number.isFinite(near)) return null;
  const year = new Date(near).getUTCFullYear();
  const options = [year - 1, year, year + 1].map((y) => Date.UTC(y, MONTHS.indexOf(m[2].toLowerCase()), Number(m[1])));
  return options.sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0]; // the news gives no year
}

// indexes of the running totals kept for each player and window
const S = { min: 0, st: 1, app: 2, p60: 3, xg: 4, xa: 5, go: 6, bo: 7, bp: 8, sv: 9, yc: 10, dchit: 11, dcn: 12, dc: 13, inf: 14, as: 15, g: 16 };
const NSTAT = 17;
const PRIOR_MIN = [180, 270, 450];
const WIN = ["f", "m", "s"];

type State = { season: number; lastMin: number; lastStart: number; seen: number; w: number[][]; recent: { start: number; n: number }[] };

export type Model = ReturnType<typeof buildModel>;

export function buildModel(bootstrap: Any, fixtures: Any[], history: GwStats[]) {
  const season = Number(String(bootstrap.events[0]?.deadline_time ?? "").slice(0, 4)) || PAST.season + 1;
  const teams = new Map<number, Any>();
  for (const t of bootstrap.teams) teams.set(t.id, t);
  const cfg = PAST.teamCfg;
  const HOME = cfg.H, AWAY = 2 - cfg.H;
  const gws = [...history].sort((a, b) => a.gw - b.gw);

  // ---- team ratings: start from last season, then move after every match ----
  const strength = new Map<number, { att: number; def: number }>();
  for (const t of bootstrap.teams) {
    const old = PAST.teams[String(t.code)];
    strength.set(t.id, old
      ? { att: 1 + cfg.carry * (old[0] - 1), def: 1 + cfg.carry * (old[1] - 1) }
      : { att: cfg.promo[0], def: cfg.promo[1] }); // promoted clubs score less and concede more
  }
  const all = [...strength.values()];
  const mA = all.reduce((s, x) => s + x.att, 0) / all.length, mD = all.reduce((s, x) => s + x.def, 0) / all.length;
  for (const x of all) { x.att /= mA; x.def /= mD; }
  let perTeam = PAST.avgGoals;
  const teamOf = new Map<number, number>();
  for (const p of bootstrap.elements) teamOf.set(p.id, p.team);
  for (const { gw, rows } of gws) {
    const xg = new Map<number, number>();
    for (const [id, r] of Object.entries(rows)) {
      const t = teamOf.get(Number(id));
      if (t != null) xg.set(t, (xg.get(t) ?? 0) + r[2]);
    }
    const fx = fixtures.filter((f) => f.event === gw && f.team_h_score != null && f.team_a_score != null);
    const count = new Map<number, number>();
    for (const f of fx) for (const t of [f.team_h, f.team_a]) count.set(t, (count.get(t) ?? 0) + 1);
    const moves: [number, number, number][] = [];
    for (const f of fx) {
      for (const [t, o, goals, where] of [[f.team_h, f.team_a, num(f.team_h_score), HOME], [f.team_a, f.team_h, num(f.team_a_score), AWAY]] as const) {
        const expected = perTeam * strength.get(t)!.att * strength.get(o)!.def * where;
        const x = xg.has(t) ? xg.get(t)! / count.get(t)! : goals;
        moves.push([t, o, cfg.wx * x + (1 - cfg.wx) * goals - expected]);
      }
    }
    for (const [t, o, d] of moves) {
      strength.get(t)!.att *= Math.exp(cfg.k * d);
      strength.get(o)!.def *= Math.exp(cfg.k * d);
      perTeam *= Math.exp(0.002 * d);
    }
  }

  function expGoals(teamId: number, oppId: number, home: boolean) {
    const a = strength.get(teamId) ?? { att: 1, def: 1 };
    const o = strength.get(oppId) ?? { att: 1, def: 1 };
    return perTeam * a.att * o.def * (home ? HOME : AWAY);
  }

  // ---- player form: running totals where older matches count less ----
  const L = PAST.lambda_;
  const states = new Map<number, State>();
  for (const p of bootstrap.elements) {
    const pos = num(p.element_type);
    const old = PAST.players[String(p.code)];
    const s: State = { season: old?.[0] ?? season, lastMin: old?.[1] ?? 0, lastStart: old?.[2] ?? 0, seen: 0, w: [], recent: [] };
    for (let j = 0; j < 3; j++) {
      const fade = old && old[0] < season ? L[j] ** (PAST.gap + 38 * (season - old[0] - 1)) : 1;
      s.w.push(Array.from({ length: NSTAT }, (_, k) => (old ? old[3 + j * NSTAT + k] * fade : 0)));
    }
    for (const g of gws) {
      const n = g.matches[p.id];
      if (!n) continue;
      const r = g.rows[p.id];
      const v = new Array(NSTAT).fill(0);
      if (r) {
        const [min, st, xg, xa, go, bo, bp, sv, yc, dc, inf, as] = r;
        v[S.min] = min; v[S.st] = st; v[S.xg] = xg; v[S.xa] = xa; v[S.go] = go; v[S.bo] = bo; v[S.bp] = bp;
        v[S.sv] = sv; v[S.yc] = yc; v[S.dc] = dc; v[S.inf] = inf; v[S.as] = as;
        v[S.app] = min > 0 ? 1 : 0; v[S.p60] = min >= 60 ? 1 : 0;
        v[S.dchit] = dc >= DC_TARGET[pos] ? 1 : 0; v[S.dcn] = st;
      }
      v[S.g] = n;
      for (let j = 0; j < 3; j++) for (let k = 0; k < NSTAT; k++) s.w[j][k] = s.w[j][k] * L[j] ** n + v[k];
      s.lastMin = v[S.min] / n; s.lastStart = v[S.st] / n; s.seen += n;
      s.recent.push({ start: v[S.st], n });
    }
    states.set(p.id, s);
  }

  // the first gameweek the results do not cover yet; predictions further ahead are less certain
  const lastPlayed = Math.max(0, ...playedGws(bootstrap, fixtures).map((e: Any) => e.id));

  /** Everything about the player that does not depend on the opponent. */
  function playerInputs(p: Any, gw: number) {
    const s = states.get(p.id)!;
    const pos = num(p.element_type);
    const x: Record<string, number> = {
      pos, value: num(p.now_cost), lastmin: s.lastMin, laststart: s.lastStart, gseen: s.seen,
      h: Math.min(7, Math.max(0, gw - lastPlayed - 1)),
    };
    s.w.forEach((w, j) => {
      const k = WIN[j], g = Math.max(w[S.g], 1e-6) + 0.5, m = w[S.min];
      x[`g_${k}`] = w[S.g]; x[`sr_${k}`] = w[S.st] / g; x[`mg_${k}`] = m / g; x[`ap_${k}`] = w[S.app] / g; x[`p6_${k}`] = w[S.p60] / g;
      const rate = (name: string, i: number) => {
        x[`${name}_${k}`] = ((w[i] + PAST.priors[name][pos] * PRIOR_MIN[j]) / (m + PRIOR_MIN[j])) * 90;
      };
      rate("xg", S.xg); rate("xa", S.xa); rate("as", S.as); rate("go", S.go); rate("bo", S.bo); rate("bp", S.bp); rate("sv", S.sv); rate("yc", S.yc); rate("inf", S.inf);
      const n = w[S.dcn], known = s.w[2][S.dcn] > 0;
      x[`dcr_${k}`] = known ? w[S.dchit] / (n + 3) : -1;
      x[`dc9_${k}`] = known ? (w[S.dc] / (n * 85 + 200)) * 90 : -1;
      x[`dcs_${k}`] = n;
    });
    return x;
  }

  const kickoffOf = (gw: number) => {
    const t = fixtures.filter((f) => f.event === gw && f.kickoff_time).map((f) => Date.parse(f.kickoff_time));
    return t.length ? Math.min(...t) : Date.parse(bootstrap.events.find((e: Any) => e.id === gw)?.deadline_time ?? "");
  };

  /** Share of his normal chance of playing, from FPL's news. Return rates are from this season's injuries. */
  function availability(p: Any, gw: number) {
    const chance = p.chance_of_playing_next_round;
    const ahead = Math.max(0, gw - targetGW(bootstrap));
    if (p.status === "u" || p.status === "n") return { avail: 0, note: "Not available (left the club or on loan)" };
    if (p.status === "i" || p.status === "s") {
      const word = p.status === "s" ? "Suspended" : "Injured";
      const note = p.news ? (p.status === "s" ? p.news : `${word}: ${p.news}`) : word;
      if (ahead === 0) return { avail: num(chance) / 100, note };
      const back = returnDate(p.news, kickoffOf(targetGW(bootstrap)));
      if (back !== null) return { avail: kickoffOf(gw) >= back ? (p.status === "s" ? 1 : 0.8) : 0, note };
      return { avail: p.status === "s" ? 1 : [0, 0.15, 0.35, 0.55, 0.65][ahead] ?? 0.8, note };
    }
    if (chance != null && num(chance) < 100)
      return { avail: ahead === 0 ? num(chance) / 100 : 0.95, note: `${num(chance)}% chance of playing${p.news ? ` (${p.news})` : ""}` };
    return { avail: 1, note: "" };
  }

  const memo = new Map<string, Prediction>();
  function predict(p: Any, gw: number): Prediction {
    const key = `${p.id}:${gw}`;
    let v = memo.get(key);
    if (!v) { v = compute(p, gw); memo.set(key, v); }
    return v;
  }

  function compute(p: Any, gw: number): Prediction {
    const pos = num(p.element_type) as 1 | 2 | 3 | 4;
    const sc = bootstrap.game_config?.scoring ?? {};
    const pk = POS[pos];
    const goalPts = num(sc.goals_scored?.[pk] ?? [10, 6, 5, 4][pos - 1]);
    const csPts = num(sc.clean_sheets?.[pk] ?? [4, 4, 1, 0][pos - 1]);
    const gcPts = num(sc.goals_conceded?.[pk] ?? [-1, -1, 0, 0][pos - 1]);
    const dcPts = num(sc.defensive_contribution?.[pk] ?? [0, 2, 2, 2][pos - 1]);
    const astPts = num(sc.assists ?? 3);

    const x = playerInputs(p, gw);
    const { avail, note } = availability(p, gw);

    // The training data includes weeks when players were injured without saying so. FPL's news covers
    // that separately, so a player with no injury news is a little more likely to play than the trees say.
    const shift = 0.37 * 0.84 ** x.h;
    const rawApp = forest("app", x), rawStart = forest("starts", x), raw60 = forest("p60", x);
    const app = logistic(rawApp + shift), start = Math.min(app, logistic(rawStart + shift)), p60 = Math.min(app, logistic(raw60 + shift));
    const mins = (s: number, a: number) => s * 84 + Math.max(a - s, 0) * 20;
    const app0 = logistic(rawApp);
    const scale = (avail * mins(start, app)) / Math.max(1e-6, mins(Math.min(app0, logistic(rawStart)), app0));

    const parts: Record<string, number> = {
      minutes: 0, goals: 0, assists: 0, cleanSheet: 0, conceded: 0, saves: 0, defensive: 0, bonus: 0, cards: 0,
    };
    const ctxs: FixtureCtx[] = [];
    const fxs = fixtures.filter((f) => f.event === gw && (f.team_h === p.team || f.team_a === p.team));
    const own = strength.get(p.team) ?? { att: 1, def: 1 };
    let goals = 0, assists = 0, dcProb = 0;

    for (const f of fxs) {
      const isHome = f.team_h === p.team;
      const oppId = isHome ? f.team_a : f.team_h;
      const teamGoals = expGoals(p.team, oppId, isHome);
      const oppGoals = expGoals(oppId, p.team, !isHome);
      const cs = Math.exp(-oppGoals);
      x.muf = teamGoals; x.mua = oppGoals; x.home = isHome ? 1 : 0; x.att = own.att; x.dfn = own.def;

      parts.minutes += avail * (app + p60);
      if (pos > 1) {
        const g = Math.exp(forest("goals_scored", x)) * scale;
        const dc = logistic(forest("dchit", x)) * scale;
        goals += g; dcProb += dc;
        parts.goals += g * goalPts;
        parts.defensive += dc * dcPts;
      } else parts.saves += Math.exp(forest("saves", x)) * scale;
      const a = Math.exp(forest("assists", x)) * scale;
      assists += a;
      parts.assists += a * astPts;
      parts.cleanSheet += avail * p60 * cs * csPts;
      if (gcPts) parts.conceded += gcPts * expFloorDiv(oppGoals * 0.95, 2) * p60 * avail;
      parts.bonus += Math.exp(forest("bonus", x)) * scale;
      parts.cards -= Math.exp(forest("cards", x)) * scale;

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

    const pts = r1(Object.values(parts).reduce((s, v) => s + v, 0));
    for (const k of Object.keys(parts)) parts[k] = r2(parts[k]);

    // ---- reasons, in plain language ----
    const reasons: string[] = [];
    const team = teams.get(p.team)?.short_name ?? "";
    const s = states.get(p.id)!;
    if (fxs.length === 0) reasons.push(`${team} have no match this gameweek, so 0 points.`);
    else {
      if (note) reasons.push(note.replace(/\.?$/, "."));
      const last = s.recent.slice(-5);
      const played = last.reduce((t, g) => t + g.n, 0), started = last.reduce((t, g) => t + g.start, 0);
      reasons.push(
        `${played ? `Started ${started} of ${team}'s last ${played} ${played === 1 ? "match" : "matches"} (${num(p.starts)} this season): ` : "No matches yet this season: "}` +
          `${pct(start * avail)} chance he starts${fxs.length > 1 ? " each match" : ""}.`
      );
      for (const c of ctxs) {
        reasons.push(
          `${c.isHome ? "Home" : "Away"} vs ${c.oppShort}: ${team} expected to score ${c.teamGoals.toFixed(1)} and concede ${c.oppGoals.toFixed(1)}` +
            (pos <= 2 ? ` (clean sheet chance ${pct(c.csProb)}).` : ".")
        );
      }
      if (fxs.length > 1) reasons.push("Double gameweek: two matches, so two chances to score.");
      if (pos >= 2 && goals + assists > 0.05) {
        const m = s.w[0][S.min];
        const now = m > 60 ? ((s.w[0][S.xg] + s.w[0][S.xa]) / m) * 90 : null;
        const usual = num(p.expected_goals_per_90) + num(p.expected_assists_per_90);
        const trend = now === null ? "" : now > usual * 1.25 && now - usual > 0.08 ? " His chances have gone up in recent matches." : now < usual * 0.75 && usual - now > 0.08 ? " His chances have dropped in recent matches." : "";
        reasons.push(
          `${num(p.expected_goals_per_90).toFixed(2)} xG and ${num(p.expected_assists_per_90).toFixed(2)} xA per 90 this season: ${(parts.goals + parts.assists).toFixed(1)} points expected from goals and assists.${trend}`
        );
      }
      if (pos <= 2 && parts.cleanSheet > 0.3) reasons.push(`${parts.cleanSheet.toFixed(1)} points expected from a clean sheet.`);
      if (pos === 1 && parts.saves > 0.2) reasons.push(`Makes ${num(p.saves_per_90).toFixed(1)} saves per 90: ${parts.saves.toFixed(1)} points expected from saves.`);
      if (pos > 1 && dcProb / fxs.length > 0.12)
        reasons.push(`${pct(dcProb / fxs.length)} chance of reaching the defensive contribution target (${DC_TARGET[pos]} actions): ${parts.defensive.toFixed(1)} points expected.`);
      if (parts.bonus >= 0.4) reasons.push(`${num(p.bonus)} bonus points so far this season: ${parts.bonus.toFixed(1)} expected.`);
    }

    return { pts, xMins: Math.round(avail * mins(start, app)), pStart: r2(start * avail), parts, fixtures: ctxs, reasons };
  }

  return { predict, expGoals, strength, perTeam, HOME };
}

// one model per bootstrap object, so a route can ask for it many times cheaply
const cache = new WeakMap<object, Promise<Model>>();
export function modelFor(bootstrap: Any, fixtures: Any[]): Promise<Model> {
  let m = cache.get(bootstrap);
  if (!m) {
    m = loadHistory(bootstrap, fixtures).then((h) => buildModel(bootstrap, fixtures, h));
    cache.set(bootstrap, m);
  }
  return m;
}

// the gameweek predictions should be for: the next one once the current deadline has passed
export function targetGW(bootstrap: Any) {
  const next = bootstrap.events.find((e: Any) => e.is_next);
  const cur = bootstrap.events.find((e: Any) => e.is_current);
  return next?.id ?? cur?.id ?? 1;
}
