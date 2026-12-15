// Season review maths (see app/api/review/route.ts). Pure: takes FPL API answers, returns the review.
import { num } from "./fpl";
import { bestLineup, type Scored } from "./optimise";

type Any = any;

export function playedEvents(bootstrap: Any, history: Any): number[] {
  const events = new Map<number, Any>();
  for (const e of bootstrap.events) events.set(e.id, e);
  return (history.current ?? [])
    .filter((h: Any) => { const e = events.get(h.event); return e && (e.finished || e.is_current); })
    .map((h: Any) => h.event);
}

export function computeReview(entry: string, bootstrap: Any, history: Any, info: Any, perGw: { event: number; picks: Any; live: Any }[]) {
  const elements = new Map<number, Any>();
  for (const p of bootstrap.elements) elements.set(p.id, p);
  const teams = new Map<number, Any>();
  for (const t of bootstrap.teams) teams.set(t.id, t);
  const events = new Map<number, Any>();
  for (const e of bootstrap.events) events.set(e.id, e);

  const byGw = new Map(perGw.map((x) => [x.event, x]));
  const played: Any[] = (history.current ?? []).filter((h: Any) => byGw.has(h.event));

  const name = (id: number) => elements.get(id)?.web_name ?? `#${id}`;
  const pos = (id: number) => elements.get(id)?.element_type ?? 3;
  const club = (id: number) => teams.get(elements.get(id)?.team)?.short_name ?? "";

  const rows = played.map((h: Any) => {
    const ev = events.get(h.event);
    const { picks, live } = byGw.get(h.event)!;

    const pts = new Map<number, number>();
    const mins = new Map<number, number>();
    for (const el of live.elements ?? []) {
      pts.set(el.id, num(el.stats?.total_points));
      mins.set(el.id, num(el.stats?.minutes));
    }

    const chip: string | null = picks.active_chip ?? null;
    const mult = chip === "3xc" ? 3 : 2;
    const squad: Scored[] = (picks.picks ?? []).map((p: Any) => ({ id: p.element, pos: pos(p.element), pts: pts.get(p.element) ?? 0 }));
    const best = bestLineup(squad, mult, chip === "bboost");

    // the captain who actually scored for you: the vice when the captain did not play
    const cap = (picks.picks ?? []).find((p: Any) => p.is_captain);
    const vice = (picks.picks ?? []).find((p: Any) => p.is_vice_captain);
    const capId = cap && (mins.get(cap.element) ?? 0) === 0 && vice ? vice.element : cap?.element;
    const capPts = capId ? pts.get(capId) ?? 0 : 0;

    const gross = num(h.points); // includes automatic substitutions and chips
    const hits = num(h.event_transfers_cost);
    const captainLost = Math.max(0, ((best.captain?.pts ?? 0) - capPts) * (mult - 1));
    const lineupLost = Math.max(0, best.total - gross - captainLost);

    // team of the week: the best XI from every player, with the top scorer as captain
    const everyone: Scored[] = [];
    for (const [id, p] of pts) if ((mins.get(id) ?? 0) > 0) everyone.push({ id, pos: pos(id), pts: p });
    const dream = bestLineup(everyone, 2);

    const show = (p: Scored) => ({ id: p.id, name: name(p.id), club: club(p.id), pos: p.pos, pts: p.pts });
    return {
      gw: h.event,
      live: !ev.finished,
      chip,
      points: gross,
      hits,
      net: gross - hits,
      benchPoints: num(h.points_on_bench),
      rank: h.rank ?? null,
      overallRank: h.overall_rank ?? null,
      average: num(ev.average_entry_score),
      highest: num(ev.highest_score),
      best: best.total,
      captainLost,
      lineupLost,
      dream: dream.total,
      captain: capId ? { ...show({ id: capId, pos: pos(capId), pts: capPts }) } : null,
      bestCaptain: best.captain ? show(best.captain) : null,
      bestXI: best.xi.map(show),
      bestFormation: best.formation,
      dreamXI: dream.xi.map(show),
      dreamCaptain: dream.captain ? show(dream.captain) : null,
      dreamFormation: dream.formation,
      transfers: num(h.event_transfers),
    };
  });

  rows.sort((a, b) => a.gw - b.gw);
  const done = rows.filter((r) => !r.live);
  const sum = (k: keyof (typeof rows)[number]) => done.reduce((s, r) => s + num(r[k]), 0);

  const totals = {
    gameweeks: done.length,
    points: sum("points"),
    net: sum("net"),
    best: sum("best"),
    dream: sum("dream"),
    average: sum("average"),
    captainLost: sum("captainLost"),
    lineupLost: sum("lineupLost"),
    benchPoints: sum("benchPoints"),
    hits: sum("hits"),
    captainRight: done.filter((r) => r.captainLost === 0).length,
    aboveAverage: done.filter((r) => r.points > r.average).length,
    efficiency: sum("best") > 0 ? sum("points") / sum("best") : 0,
  };

  return {
    entry,
    manager: info ? `${info.player_first_name ?? ""} ${info.player_last_name ?? ""}`.trim() : null,
    teamName: info?.name ?? null,
    rows,
    totals,
    chips: (history.chips ?? []).map((c: Any) => ({ name: c.name, event: c.event })),
    past: (history.past ?? []).map((p: Any) => ({ season: p.season_name, points: num(p.total_points), rank: num(p.rank) })),
  };
}
