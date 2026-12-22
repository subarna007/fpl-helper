// Chip planner maths (see app/api/chips/route.ts). Pure: takes FPL API answers, returns the plan.
//
// For each upcoming gameweek it scores what each chip would add, assuming you keep your
// current 15 players:
//   Triple captain  your best captain's expected points (the extra third)
//   Bench boost     the expected points of your four bench players
//   Free hit        the best XI + captain a fresh £-budget squad would get that week,
//                   minus what your own best XI + captain is expected to get
//   Wildcard        over the next 6 gameweeks from that week: a fresh squad's best XI + captain,
//                   minus your own squad's
// Doubles and blanks come through on their own: the model adds up both matches in a double
// and gives a player with no match 0.
import { num } from "./fpl";
import { modelFor, targetGW } from "./xpts";
import { bestXI, makeXp, scoreHorizon } from "./squad";
import { optimiseSquad } from "./optimise";

type Any = any;

export const CHIP_LABEL: Record<string, string> = {
  wildcard: "Wildcard",
  freehit: "Free hit",
  bboost: "Bench boost",
  "3xc": "Triple captain",
};

const WC_HORIZON = 6;

export async function computeChips(bootstrap: Any, fixtures: Any[], history: Any, picks: Any, opts: { weeks?: number; wildcardStarts?: number } = {}) {
  const t0 = Date.now();
  const model = await modelFor(bootstrap, fixtures);
  const xp = makeXp(model);
  const startGW = targetGW(bootstrap);
  const lastEvent = Math.max(...bootstrap.events.map((e: Any) => e.id));
  const weeks = opts.weeks ?? 8;
  const gws: number[] = [];
  for (let g = startGW; g <= Math.min(lastEvent, startGW + weeks - 1); g++) gws.push(g);

  const teams = new Map<number, Any>();
  for (const t of bootstrap.teams) teams.set(t.id, t);
  const byId = new Map<number, Any>();
  for (const p of bootstrap.elements) byId.set(p.id, p);
  const short = (id: number) => teams.get(id)?.short_name ?? "?";

  // ---- calendar: blanks and doubles ----
  const calendar = gws.map((gw) => {
    const count = new Map<number, number>();
    for (const t of bootstrap.teams) count.set(t.id, 0);
    for (const f of fixtures) {
      if (f.event !== gw) continue;
      count.set(f.team_h, (count.get(f.team_h) ?? 0) + 1);
      count.set(f.team_a, (count.get(f.team_a) ?? 0) + 1);
    }
    const blank = [...count].filter(([, n]) => n === 0).map(([id]) => short(id));
    const double = [...count].filter(([, n]) => n >= 2).map(([id]) => short(id));
    const ev = bootstrap.events.find((e: Any) => e.id === gw);
    return { gw, deadline: ev?.deadline_time ?? null, matches: fixtures.filter((f: Any) => f.event === gw).length, blank, double };
  });

  // ---- which chips you still have ----
  const used: { name: string; event: number }[] = (history.chips ?? []).map((c: Any) => ({ name: c.name, event: c.event }));
  const windows = (bootstrap.chips ?? []).map((c: Any) => {
    const u = used.find((x) => x.name === c.name && x.event >= c.start_event && x.event <= c.stop_event);
    return {
      name: c.name as string,
      label: CHIP_LABEL[c.name] ?? c.name,
      start: num(c.start_event),
      stop: num(c.stop_event),
      usedIn: u?.event ?? null,
      available: !u && num(c.stop_event) >= startGW,
    };
  });

  // ---- your squad ----
  const squad: Any[] = (picks.picks ?? []).map((p: Any) => byId.get(p.element)).filter(Boolean);
  const eh = picks.entry_history ?? {};
  const bank = num(eh.bank);
  const budget = num(eh.value) + bank; // squad value at today's prices plus money in the bank, in £0.1m

  const show = (p: Any, gw: number) => ({ id: p.id, name: p.web_name, club: short(p.team), pos: p.element_type, xp: round(xp(p, gw)) });

  const weeksOut = gws.map((gw) => {
    const mine = bestXI(squad, gw, xp);
    const benchAll = mine.bench.reduce((s: number, x: Any) => s + x.pts, 0);
    const fh = optimiseSquad({ elements: bootstrap.elements, gws: [gw], budget, xp });
    const fhBest = fh ? bestXI(fh.squad, gw, xp) : null;
    const missing = squad.filter((p) => xp(p, gw) === 0 || !fixtures.some((f: Any) => f.event === gw && (f.team_h === p.team || f.team_a === p.team))).length;
    return {
      gw,
      mineTotal: round(mine.total),
      captain: mine.captain ? show(mine.captain.p, gw) : null,
      tripleCaptain: round(mine.captain?.pts ?? 0),
      benchBoost: round(benchAll),
      bench: mine.bench.map((x: Any) => show(x.p, gw)),
      freeHit: fhBest ? round(fhBest.total - mine.total) : 0,
      freeHitTotal: fhBest ? round(fhBest.total) : null,
      freeHitXI: fhBest ? fhBest.xi.map((x: Any) => show(x.p, gw)) : [],
      freeHitCaptain: fhBest?.captain ? show(fhBest.captain.p, gw) : null,
      playersWithoutMatch: missing,
    };
  });

  // wildcard: fresh squad vs yours over the following 6 gameweeks, for the first few start weeks
  // (only weeks where you still hold a wildcard; if the first-half one is used, the second-half one)
  const wcWindows = windows.filter((w: Any) => w.name === "wildcard" && w.available);
  const wcStarts = gws.filter((g) => wcWindows.some((w: Any) => g >= w.start && g <= w.stop)).slice(0, opts.wildcardStarts ?? 4);
  const wildcard = wcStarts.map((g) => {
    const span: number[] = [];
    for (let i = 0; i < WC_HORIZON && g + i <= lastEvent; i++) span.push(g + i);
    const fresh = optimiseSquad({ elements: bootstrap.elements, gws: span, budget, xp });
    const freshPts = fresh ? scoreHorizon(fresh.squad, g, span.length, xp).sum : 0;
    const minePts = scoreHorizon(squad, g, span.length, xp).sum;
    return {
      gw: g,
      span: [span[0], span[span.length - 1]],
      gain: round(freshPts - minePts),
      freshTotal: round(freshPts),
      mineTotal: round(minePts),
      squad: fresh ? fresh.squad.map((p: Any) => ({ ...show(p, g), price: p.now_cost, horizon: round(span.reduce((s, x) => s + xp(p, x), 0)) })) : [],
      cost: fresh?.cost ?? null,
    };
  });

  // ---- recommendations: best week for each chip you still have, one chip per week ----
  const valueOf = (name: string, gw: number) => {
    if (name === "wildcard") return wildcard.find((w) => w.gw === gw)?.gain ?? null;
    const w = weeksOut.find((x) => x.gw === gw);
    if (!w) return null;
    if (name === "3xc") return w.tripleCaptain;
    if (name === "bboost") return w.benchBoost;
    if (name === "freehit") return w.freeHit;
    return null;
  };
  const options: { name: string; gw: number; value: number; stop: number }[] = [];
  for (const w of windows.filter((x: Any) => x.available)) {
    for (const g of gws) {
      if (g < w.start || g > w.stop || (w.name === "wildcard" && !wcStarts.includes(g))) continue;
      const v = valueOf(w.name, g);
      if (v != null) options.push({ name: w.name, gw: g, value: v, stop: w.stop });
    }
  }
  // chips that expire soonest are placed first, then the biggest gains; one chip per gameweek
  const takenGw = new Set<number>();
  const plan: { name: string; label: string; gw: number; value: number; stop: number; alternatives: { gw: number; value: number }[] }[] = [];
  const names = [...new Set(options.map((o) => `${o.name}:${o.stop}`))];
  names.sort((a, b) => Number(a.split(":")[1]) - Number(b.split(":")[1]));
  for (const key of names) {
    const [name, stop] = key.split(":");
    const mine = options.filter((o) => o.name === name && String(o.stop) === stop).sort((a, b) => b.value - a.value);
    const pick = mine.find((o) => !takenGw.has(o.gw));
    if (!pick) continue;
    takenGw.add(pick.gw);
    plan.push({
      name,
      label: CHIP_LABEL[name] ?? name,
      gw: pick.gw,
      value: pick.value,
      stop: Number(stop),
      alternatives: mine.filter((o) => o.gw !== pick.gw).slice(0, 2).map((o) => ({ gw: o.gw, value: o.value })),
    });
  }

  return {
    startGW,
    gws,
    budget,
    bank,
    calendar,
    windows,
    used,
    weeks: weeksOut,
    wildcard,
    plan,
    squad: squad.map((p) => ({ id: p.id, name: p.web_name, club: short(p.team), pos: p.element_type })),
    ms: Date.now() - t0,
  };
}

const round = (x: number) => Math.round(x * 10) / 10;
