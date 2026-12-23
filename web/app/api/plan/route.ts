// Planner: save the transfer, make one, or make two, each scored by the best XI and captain
// in every gameweek of the horizon with the shared expected-points model.
import { NextResponse } from "next/server";
import { fpl } from "../_lib/fpl";
import { modelFor, targetGW } from "../_lib/xpts";
import { getNextSquad } from "../_lib/picks";
import { freeTransfers, isFlagged, makeXp, moveReasons, playerRun, rankSingleTransfers, type SingleMove } from "../_lib/squad";

export const maxDuration = 60;

const r1 = (x: number) => Math.round(x * 10) / 10;
const plus = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const entry = (searchParams.get("entry") ?? "").trim();
  const asked = Math.min(8, Math.max(1, Math.round(Number(searchParams.get("horizon") || "5")) || 5));
  if (!/^\d{1,9}$/.test(entry)) return NextResponse.json({ error: "A team ID is a number, for example 28935." }, { status: 400 });

  try {
    const [bootstrap, fixtures, history] = await Promise.all([
      fpl("/bootstrap-static/"),
      fpl("/fixtures/"),
      fpl(`/entry/${entry}/history/`),
    ]);
    const model = await modelFor(bootstrap, fixtures);
    const xp = makeXp(model);
    const startGW = targetGW(bootstrap);
    const last = Math.max(...bootstrap.events.map((e: any) => e.id));
    const horizon = Math.min(asked, last - startGW + 1);
    const next = bootstrap.events.find((e: any) => e.id === startGW);
    const currentEvent =
      bootstrap.events.find((e: any) => e.is_current)?.id ?? bootstrap.events.find((e: any) => e.is_next)?.id ?? 1;

    const { picks, bank, made } = await getNextSquad({
      entry, gw: Number(currentEvent), nextGW: startGW, params: searchParams, bootstrap, fetchJson: (p) => fpl(p),
    });
    const teams = new Map<number, any>();
    for (const t of bootstrap.teams) teams.set(t.id, t);
    const byId = new Map<number, any>();
    for (const p of bootstrap.elements) byId.set(p.id, p);
    const squad = picks.map((pk) => byId.get(pk.element)).filter(Boolean);
    if (squad.length !== 15) return NextResponse.json({ error: "Squad not found" }, { status: 404 });

    // transfers he has told us about are already used up
    const ft = Math.max(0, freeTransfers(history) - made);
    const ctx = { model, startGW, horizon, teams };
    const common = { elements: bootstrap.elements, startGW, horizon, xp };
    const { baseline, moves } = rankSingleTransfers({ squad, picks, bank, ...common });

    const player = (x: any, gw: number) => ({
      id: x.p.id,
      name: x.p.web_name,
      teamShort: teams.get(x.p.team)?.short_name ?? "UNK",
      pos: x.p.element_type,
      pts: r1(x.pts),
      fixtures: model.predict(x.p, gw).fixtures.map((f) => ({ opp: f.oppShort, isHome: f.isHome, difficulty: f.difficulty ?? 3 })),
    });

    // one way of using the transfers, compared with leaving the squad as it is
    const option = (key: string, title: string, list: SingleMove[], scored: SingleMove["scored"], hit: number) => {
      const gain = scored.sum - baseline.sum;
      return {
        key,
        title,
        hit,
        gain: r1(gain),
        net: r1(gain - hit),
        nextNet: r1(scored.byGW[0].r.total - baseline.byGW[0].r.total - hit),
        total: r1(scored.sum - hit),
        bankAfter: list.reduce((b, m) => b + m.selling - m.inP.now_cost, bank),
        transfers: list.map((m) => ({ out: playerRun(m.outP, ctx), in: playerRun(m.inP, ctx), reasons: moveReasons(m, ctx) })),
        weeks: scored.byGW.map(({ gw, r }, i) => ({
          gw,
          total: r1(r.total),
          before: r1(baseline.byGW[i].r.total),
          captain: r.captain ? { id: r.captain.p.id, name: r.captain.p.web_name, pts: r1(r.captain.pts) } : null,
          vice: r.vice ? { id: r.vice.p.id } : null,
          xi: r.xi.map((x: any) => player(x, gw)),
          bench: r.bench.map((x: any) => player(x, gw)),
        })),
      };
    };
    const single = (m: SingleMove, key: string) => option(key, "Make 1 transfer", [m], m.scored, Math.max(0, 1 - ft) * 4);

    const save = option("save", ft >= 5 ? "Make no transfer" : ft === 0 ? "Keep this team" : "Save the transfer", [], baseline, 0);
    const bestOne = moves[0] && moves[0].gain > 0 ? moves[0] : null;
    const one = bestOne ? single(bestOne, "one") : null;

    // two transfers: strong first moves, and first moves that free money for a bigger second one
    const hit2 = Math.max(0, 2 - ft) * 4;
    const freeing = moves
      .filter((m) => m.gain > -2)
      .sort((a, b) => b.selling - b.inP.now_cost + b.gain * 5 - (a.selling - a.inP.now_cost + a.gain * 5))
      .slice(0, 8);
    let pair: { first: SingleMove; second: SingleMove } | null = null;
    for (const first of new Set([...moves.slice(0, 8), ...freeing])) {
      const { moves: seconds } = rankSingleTransfers({
        squad: squad.map((p) => (p.id === first.outP.id ? first.inP : p)),
        picks: picks.filter((pk) => pk.element !== first.outP.id),
        bank: bank + first.selling - first.inP.now_cost,
        ...common,
      });
      const second = seconds.find((s) => s.outP.id !== first.inP.id && s.inP.id !== first.outP.id);
      if (second && (!pair || second.scored.sum > pair.second.scored.sum)) pair = { first, second };
    }
    const two = pair ? option("two", "Make 2 transfers", [pair.first, pair.second], pair.second.scored, hit2) : null;

    // Which option to recommend. The model's error on one player is about 2 points a gameweek, so
    // very small gains are not worth a transfer that could be kept for later.
    const oneNet = one?.net ?? 0;
    let recommended = "save";
    let reason: string;
    if (two && two.net >= 2 && two.net - oneNet >= (hit2 ? 3 : 1.5)) {
      recommended = "two";
      reason = hit2
        ? `Even after paying ${hit2} points for the extra transfer, these two moves leave you ${two.net.toFixed(1)} points better off.`
        : `You have ${ft} free transfers, and using two of them is worth ${plus(two.net)} points.`;
    } else if (one && bestOne && (one.net >= 2 || (isFlagged(bestOne.outP) && one.net >= 1) || (ft >= 5 && one.net >= 0.3))) {
      recommended = "one";
      reason =
        one.net >= 2
          ? `This one move is worth ${plus(one.net)} points.${two && hit2 ? ` A second transfer would cost ${hit2} points and is not worth it.` : ""}`
          : isFlagged(bestOne.outP)
          ? `The gain is small, but ${bestOne.outP.web_name} may not play.`
          : "The gain is small, but you already have the most free transfers you can save, so one would be lost.";
    } else {
      reason = one
        ? `The best move available only gains ${plus(one.net)} points, so ${ft >= 5 || ft === 0 ? "there is no need to make it" : "keep the transfer and have more choice next week"}.`
        : "No player you can afford improves your team over this period.";
    }

    // other single moves to look at, with different players coming in
    const others: ReturnType<typeof single>[] = [];
    const seenIn = new Set<number>(bestOne ? [bestOne.inP.id] : []);
    const outCount = new Map<number, number>(bestOne ? [[bestOne.outP.id, 1]] : []);
    for (const m of moves) {
      if (others.length >= 5 || m.gain < 0.3) break;
      const n = outCount.get(m.outP.id) ?? 0;
      if (seenIn.has(m.inP.id) || n >= 2) continue;
      seenIn.add(m.inP.id);
      outCount.set(m.outP.id, n + 1);
      others.push(single(m, `alt-${m.outP.id}-${m.inP.id}`));
    }

    const doubts = squad
      .filter((p) => isFlagged(p))
      .map((p) => ({ id: p.id, name: p.web_name, news: p.news || "Injured or suspended", chance: p.chance_of_playing_next_round ?? null }));

    return NextResponse.json({
      entry,
      startGW,
      horizon,
      deadline: next?.deadline_time ?? null,
      bank,
      freeTransfers: ft,
      recommended,
      reason,
      options: [save, one, two].filter(Boolean),
      others,
      doubts,
    });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("404") || msg.startsWith("No team found")) {
      return NextResponse.json({ error: `No team found for ID ${entry}.` }, { status: 404 });
    }
    return NextResponse.json({ error: "The FPL website did not answer. Try again in a few minutes." }, { status: 502 });
  }
}
