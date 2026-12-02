import { NextResponse } from "next/server";
import { modelFor, targetGW } from "../_lib/xpts";
import { FPL_HEADERS, getPicks } from "../_lib/picks";
import { makeXp, rankSingleTransfers, moveReasons, isFlagged, type Xp } from "../_lib/squad";

const FPL = "https://fantasy.premierleague.com/api";

async function fetchJson(path: string) {
  const r = await fetch(`${FPL}${path}`, { cache: "no-store", headers: FPL_HEADERS });
  if (!r.ok) throw new Error(`FPL request failed: ${r.status}`);
  return r.json();
}

const r2 = (x: number) => Number(x.toFixed(2));

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const entry = (searchParams.get("entry") ?? "").trim();
  const horizon = Math.min(8, Math.max(1, Number(searchParams.get("horizon") || "5")));
  if (!/^\d{1,9}$/.test(entry)) return NextResponse.json({ error: "A team ID is a number, for example 28935." }, { status: 400 });

  try {
    const [bootstrap, fixtures, entryInfo] = await Promise.all([
      fetchJson("/bootstrap-static/"),
      fetchJson("/fixtures/"),
      fetchJson(`/entry/${entry}/`),
    ]);
    const model = modelFor(bootstrap, fixtures);
    const xp = makeXp(model);
    const startGW = targetGW(bootstrap);
    const currentEvent =
      bootstrap.events.find((e: any) => e.is_current)?.id ?? bootstrap.events.find((e: any) => e.is_next)?.id ?? 1;

    const picksResp = await getPicks(entry, Number(currentEvent), fetchJson);
    const picks = picksResp.picks as any[];

    const teams = new Map<number, any>();
    for (const t of bootstrap.teams) teams.set(t.id, t);
    const elementsById = new Map<number, any>();
    for (const p of bootstrap.elements) elementsById.set(p.id, p);

    const squad = picks.map((pk) => elementsById.get(pk.element)).filter(Boolean);
    if (squad.length !== 15) return NextResponse.json({ error: "Squad not found" }, { status: 404 });
    const bank = Number(entryInfo.last_deadline_bank ?? 0);

    const serialize = (x: any, gw: number) => {
      const fx = fixtures.find((f: any) => f.event === gw && (f.team_h === x.p.team || f.team_a === x.p.team));
      const isHome = fx ? fx.team_h === x.p.team : false;
      return {
        id: x.p.id,
        name: x.p.web_name,
        team: teams.get(x.p.team)?.short_name ?? "UNK",
        pos: x.p.element_type,
        price: x.p.now_cost,
        pts: r2(x.pts),
        fixture: fx
          ? {
              ha: isHome ? "H" : "A",
              opp: teams.get(isHome ? fx.team_a : fx.team_h)?.short_name ?? "UNK",
              difficulty: (isHome ? fx.team_h_difficulty : fx.team_a_difficulty) ?? 3,
            }
          : null,
      };
    };
    const byGWOut = (byGW: { gw: number; r: any }[]) =>
      byGW.map(({ gw, r }) => ({
        gw,
        xi: r.xi.map((x: any) => serialize(x, gw)),
        bench: r.bench.map((x: any) => serialize(x, gw)),
        captain: r.captain ? serialize(r.captain, gw) : null,
        vice: r.vice ? serialize(r.vice, gw) : null,
        xiPoints: r2(r.xiPoints),
        benchPoints: r2(r.benchPoints),
        total: r2(r.total),
      }));
    const transferOut = (m: any) => ({
      out: { id: m.outP.id, name: m.outP.web_name, pos: m.outP.element_type, selling: m.selling, cost: m.outP.now_cost },
      in: { id: m.inP.id, name: m.inP.web_name, pos: m.inP.element_type, cost: m.inP.now_cost },
    });

    const { baseline, moves } = rankSingleTransfers({ squad, picks, bank, elements: bootstrap.elements, startGW, horizon, xp });
    const bestOne = moves[0] ?? null;

    // best pair of transfers for a -4: a good first move, then the best second move after it
    let bestHit: { first: any; second: any; rawGain: number; netGain: number; byGW: any } | null = null;
    for (const first of moves.slice(0, 8)) {
      const after1 = squad.map((p) => (p.id === first.outP.id ? first.inP : p));
      const bankAfter1 = bank + first.selling - first.inP.now_cost;
      const picksAfter1 = picks.filter((pk) => pk.element !== first.outP.id);
      const { moves: seconds } = rankSingleTransfers({
        squad: after1, picks: picksAfter1, bank: bankAfter1, elements: bootstrap.elements, startGW, horizon, xp: xp as Xp,
      });
      const second = seconds.find((s) => s.outP.id !== first.inP.id);
      if (!second) continue;
      const rawGain = second.scored.sum - baseline.sum;
      const netGain = rawGain - 4;
      if (!bestHit || netGain > bestHit.netGain) bestHit = { first, second, rawGain, netGain, byGW: second.scored.byGW };
    }

    const rollThreshold = 3.5;
    let recommendation: "roll" | "use_transfer" | "take_hit" = "roll";
    let reason = `No single transfer improves your best XI by ${rollThreshold}+ points over the next ${horizon} gameweeks, so it is better to save the transfer.`;
    if (bestHit && bestHit.netGain >= rollThreshold && bestHit.netGain > (bestOne?.gain ?? 0)) {
      recommendation = "take_hit";
      reason = `Two transfers for a -4 hit still gain +${bestHit.netGain.toFixed(1)} over the next ${horizon} gameweeks.`;
    } else if (bestOne && bestOne.gain >= rollThreshold) {
      recommendation = "use_transfer";
      reason = `One transfer improves your best XI by +${bestOne.gain.toFixed(1)} over the next ${horizon} gameweeks.`;
    } else if (bestOne && squad.some(isFlagged)) {
      recommendation = "use_transfer";
      reason = "You have a flagged player; replacing him is the safest move even though the gain is small.";
    }

    const plans: any[] = [];
    if (recommendation === "roll" || !bestOne) {
      plans.push({
        label: "Plan A (Roll)",
        hits: 0,
        netGain: 0,
        transfers: [],
        byGW: byGWOut(baseline.byGW),
        why: [reason, bestOne ? `Best single move would be ${bestOne.outP.web_name} → ${bestOne.inP.web_name} (+${bestOne.gain.toFixed(1)}).` : "No affordable upgrade found."],
      });
    } else {
      plans.push({
        label: "Plan A (1 Transfer)",
        hits: 0,
        netGain: r2(bestOne.gain),
        transfers: [transferOut(bestOne)],
        byGW: byGWOut(bestOne.scored.byGW),
        why: moveReasons(bestOne, { model, startGW, horizon, teams }),
      });
    }
    if (bestHit && bestHit.netGain > 0) {
      plans.push({
        label: "Plan B (-4)",
        hits: 4,
        netGain: r2(bestHit.netGain),
        transfers: [transferOut(bestHit.first), transferOut(bestHit.second)],
        byGW: byGWOut(bestHit.byGW),
        why: [
          `Both moves together gain +${bestHit.rawGain.toFixed(1)}, which is +${bestHit.netGain.toFixed(1)} after the 4-point hit.`,
          `Second move: ${bestHit.second.outP.web_name} → ${bestHit.second.inP.web_name}.`,
        ],
      });
    }

    return NextResponse.json({
      entry,
      currentEvent,
      startGW,
      horizon,
      bank,
      baseline: r2(baseline.sum),
      recommendation,
      reason,
      plans,
      modelNote: `Each plan is scored by your best XI and captain in every gameweek from GW ${startGW}, using the same expected-points model as the Next GW and Transfers pages.`,
    });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("404") || msg.startsWith("No team found")) {
      return NextResponse.json({ error: `No team found for ID ${entry}.` }, { status: 404 });
    }
    return NextResponse.json({ error: "The FPL website did not answer. Try again in a few minutes." }, { status: 502 });
  }
}
