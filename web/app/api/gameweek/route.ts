import { NextResponse } from "next/server";
import { FPL_HEADERS, getNextSquad, getPicks } from "../_lib/picks";
import { modelFor } from "../_lib/xpts";

const FPL = "https://fantasy.premierleague.com/api";

async function fetchJson(path: string) {
  const r = await fetch(`${FPL}${path}`, { cache: "no-store", headers: FPL_HEADERS });
  if (!r.ok) throw new Error(`FPL request failed: ${r.status}`);
  return r.json();
}

type Fx = {
  oppShort: string;
  isHome: boolean;
  difficulty: number;
  kickoff: string | null;
  started: boolean;
  finished: boolean;
  minutesPlayed: number;
};

// Live points for the current gameweek and the squad for the next one, like the
// "Points" and "Pick Team" pages of the official app.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const entry = (searchParams.get("entry") ?? "").trim();
  if (!/^\d{1,9}$/.test(entry)) {
    return NextResponse.json({ error: "A team ID is a number, for example 28935." }, { status: 400 });
  }
  try {
    return NextResponse.json(await build(entry, searchParams));
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("404") || msg.startsWith("No team found")) {
      return NextResponse.json(
        { error: `No team found for ID ${entry}, or it has no picks yet this season.` },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "The FPL website did not answer. It may be updating between gameweeks; try again in a few minutes." },
      { status: 502 }
    );
  }
}

async function build(entry: string, params: URLSearchParams) {
  const [bootstrap, fixtures] = await Promise.all([fetchJson("/bootstrap-static/"), fetchJson("/fixtures/")]);
  const model = await modelFor(bootstrap, fixtures);
  const events: any[] = bootstrap.events;
  const current = events.find((e) => e.is_current) ?? null;
  const next = events.find((e) => e.is_next) ?? null;

  const teams = new Map<number, any>();
  for (const t of bootstrap.teams) teams.set(t.id, t);
  const elements = new Map<number, any>();
  for (const e of bootstrap.elements) elements.set(e.id, e);

  function fixturesFor(teamId: number, gw: number): Fx[] {
    return (fixtures as any[])
      .filter((f) => f.event === gw && (f.team_h === teamId || f.team_a === teamId))
      .sort((a, b) => String(a.kickoff_time).localeCompare(String(b.kickoff_time)))
      .map((f) => {
        const isHome = f.team_h === teamId;
        const opp = teams.get(isHome ? f.team_a : f.team_h);
        return {
          oppShort: opp?.short_name ?? "UNK",
          isHome,
          difficulty: (isHome ? f.team_h_difficulty : f.team_a_difficulty) ?? 3,
          kickoff: f.kickoff_time ?? null,
          started: Boolean(f.started),
          finished: Boolean(f.finished || f.finished_provisional),
          minutesPlayed: Number(f.minutes ?? 0),
        };
      });
  }

  // Before the first deadline of the season there is no current gameweek yet.
  const gw = current?.id ?? next?.id ?? 1;
  const [picksResp, live] = await Promise.all([
    getPicks(entry, gw, fetchJson),
    current ? fetchJson(`/event/${current.id}/live/`).catch(() => null) : Promise.resolve(null),
  ]);
  const liveById = new Map<number, any>();
  for (const el of live?.elements ?? []) liveById.set(el.id, el.stats ?? {});

  const picks: any[] = [...picksResp.picks].sort((a, b) => a.position - b.position);
  const chip: string | null = picksResp.active_chip ?? null;

  const base = (pk: any) => {
    const raw = elements.get(pk.element);
    const team = teams.get(raw?.team);
    return {
      id: pk.element,
      name: raw?.web_name ?? "Unknown",
      teamShort: team?.short_name ?? "UNK",
      pos: raw?.element_type ?? 0,
      slot: pk.position,
      starter: pk.position <= 11,
      isCaptain: Boolean(pk.is_captain),
      isVice: Boolean(pk.is_vice_captain),
      risk: raw?.status && raw.status !== "a" ? (raw.news || "doubt") : "ok",
      raw,
    };
  };

  // ---- this gameweek, live ----
  let currentOut: any = null;
  if (current) {
    const players = picks.map((pk) => {
      const b = base(pk);
      const s = liveById.get(pk.element) ?? {};
      const points = Number(s.total_points ?? 0);
      const fxs = fixturesFor(b.raw?.team, current.id);
      return {
        id: b.id, name: b.name, teamShort: b.teamShort, pos: b.pos, slot: b.slot, starter: b.starter,
        isCaptain: b.isCaptain, isVice: b.isVice, risk: b.risk,
        multiplier: Number(pk.multiplier ?? (b.starter ? 1 : 0)),
        points,
        // the API's multiplier is 0 on the bench, 2 for the captain, 3 with Triple Captain, and 1 on the bench with Bench Boost
        scored: points * Number(pk.multiplier ?? (b.starter ? 1 : 0)),
        minutes: Number(s.minutes ?? 0),
        goals: Number(s.goals_scored ?? 0),
        assists: Number(s.assists ?? 0),
        bonus: Number(s.bonus ?? 0),
        bps: Number(s.bps ?? 0),
        fixtures: fxs,
        // a player is "done" once all his team's matches this gameweek have finished
        played: fxs.length > 0 && fxs.every((f) => f.finished),
        playing: fxs.some((f) => f.started && !f.finished),
        noFixture: fxs.length === 0,
      };
    });
    const transferCost = Number(picksResp.entry_history?.event_transfers_cost ?? 0);
    const starters = players.filter((p) => p.starter);
    currentOut = {
      gw: current.id,
      name: current.name,
      finished: Boolean(current.finished),
      dataChecked: Boolean(current.data_checked),
      chip,
      livePoints: players.reduce((s, p) => s + p.scored, 0) - transferCost,
      officialPoints: Number(picksResp.entry_history?.points ?? 0),
      transferCost,
      benchPoints: players.filter((p) => !p.starter).reduce((s, p) => s + p.points, 0),
      averageScore: Number(current.average_entry_score ?? 0),
      highestScore: Number(current.highest_score ?? 0),
      startersPlayed: starters.filter((p) => p.played).length,
      startersPlaying: starters.filter((p) => p.playing).length,
      players,
    };
  }

  // ---- next gameweek: the squad as it stands, with fixtures and projected points ----
  let nextOut: any = null;
  if (next) {
    // with the transfers he told us about; the live points above keep the squad he really played
    const mineNext = await getNextSquad({ entry, gw, nextGW: next.id, params, bootstrap, fetchJson, current: picksResp });
    const picks: any[] = [...mineNext.picks].sort((a, b) => a.position - b.position);
    const players = picks.map((pk) => {
      const b = base(pk);
      const fxs = fixturesFor(b.raw?.team, next.id);
      const pr = b.raw ? model.predict(b.raw, next.id) : null;
      const projected = pr?.pts ?? 0;
      return {
        id: b.id, name: b.name, teamShort: b.teamShort, pos: b.pos, slot: b.slot, starter: b.starter,
        isCaptain: b.isCaptain, isVice: b.isVice, risk: b.risk,
        price: Number(b.raw?.now_cost ?? 0),
        chance: b.raw?.chance_of_playing_next_round ?? null,
        fixtures: fxs,
        projected: Number(projected.toFixed(1)),
        xMins: pr?.xMins ?? 0,
        pStart: pr?.pStart ?? 0,
        parts: pr?.parts ?? {},
        reasons: pr?.reasons ?? [],
        matchups: pr?.fixtures ?? [],
      };
    });
    const starters = players.filter((p) => p.starter);
    const best = [...starters].sort((a, b) => b.projected - a.projected);
    const cap = starters.find((p) => p.isCaptain) ?? best[0];

    // the best players he does not own, by expected points next gameweek
    const bank = mineNext.bank;
    const owned = new Set(picks.map((pk) => pk.element));
    const mine = picks.map((pk) => elements.get(pk.element)).filter(Boolean);
    const perClub = new Map<number, number>();
    for (const p of mine) perClub.set(p.team, (perClub.get(p.team) ?? 0) + 1);
    const projectedById = new Map(players.map((p) => [p.id, p.projected]));
    const ranked = (bootstrap.elements as any[])
      .filter((p) => !owned.has(p.id) && p.status !== "u" && p.status !== "n" && p.can_select !== false)
      .map((p) => ({ p, pr: model.predict(p, next.id) }))
      .sort((a, b) => b.pr.pts - a.pr.pts);
    const keep = new Set<any>();
    for (const pos of [1, 2, 3, 4]) ranked.filter((x) => x.p.element_type === pos).slice(0, 8).forEach((x) => keep.add(x));
    ranked.filter((x) => Number(x.p.selected_by_percent ?? 0) < 10).slice(0, 8).forEach((x) => keep.add(x));
    [...ranked].sort((a, b) => Number(b.p.form ?? 0) - Number(a.p.form ?? 0)).slice(0, 8).forEach((x) => keep.add(x));
    ranked.filter((x) => x.p.now_cost <= 55).slice(0, 8).forEach((x) => keep.add(x));
    const targets = ranked.filter((x) => keep.has(x)).map(({ p, pr }) => {
      // the weakest player in the same position he could be swapped for
      const same = mine
        .filter((m) => m.element_type === p.element_type)
        .filter((m) => m.team === p.team || (perClub.get(p.team) ?? 0) < 3)
        .sort((a, b) => (projectedById.get(a.id) ?? 0) - (projectedById.get(b.id) ?? 0));
      const swap = same.find((m) => m.now_cost + bank >= p.now_cost) ?? null;
      const richest = same.length ? Math.max(...same.map((m) => m.now_cost)) : null;
      return {
        id: p.id,
        name: p.web_name,
        teamShort: teams.get(p.team)?.short_name ?? "UNK",
        pos: p.element_type,
        price: p.now_cost,
        own: Number(p.selected_by_percent ?? 0),
        form: Number(p.form ?? 0),
        chance: p.chance_of_playing_next_round ?? null,
        projected: pr.pts,
        fixtures: fixturesFor(p.team, next.id),
        parts: pr.parts,
        reasons: pr.reasons,
        swap: swap
          ? { id: swap.id, name: swap.web_name, gain: Number((pr.pts - (projectedById.get(swap.id) ?? 0)).toFixed(1)) }
          : null,
        // how far short the money is, or null when the three-per-club rule is what blocks him
        short: swap || richest === null ? null : p.now_cost - bank - richest,
      };
    });

    nextOut = {
      gw: next.id,
      targets,
      bank,
      name: next.name,
      deadline: next.deadline_time,
      // your lineup as it is now, with your own captain's points doubled
      projectedTotal: Number(
        (starters.reduce((s, p) => s + p.projected, 0) + (cap?.projected ?? 0)).toFixed(1)
      ),
      suggestedCaptain: best[0] ? { id: best[0].id, name: best[0].name, projected: best[0].projected } : null,
      suggestedVice: best[1] ? { id: best[1].id, name: best[1].name, projected: best[1].projected } : null,
      doubles: players.filter((p) => p.fixtures.length > 1).map((p) => p.name),
      blanks: players.filter((p) => p.fixtures.length === 0).map((p) => p.name),
      players,
    };
  }

  return { entry, current: currentOut, next: nextOut };
}
