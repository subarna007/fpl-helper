import { NextResponse } from "next/server";
import { modelFor, targetGW } from "../_lib/xpts";
import { FPL_HEADERS, getPicks } from "../_lib/picks";
import { makeXp, rankSingleTransfers, moveReasons, playerRun } from "../_lib/squad";

const FPL = "https://fantasy.premierleague.com/api";

async function fetchJson(path: string) {
  const r = await fetch(`${FPL}${path}`, { cache: "no-store", headers: FPL_HEADERS });
  if (!r.ok) throw new Error(`FPL request failed: ${r.status}`);
  return r.json();
}

// Upgrades ranked by how much they improve your best XI and captain over the
// horizon. Uses the same ranking as the Planner, so the top move here is the
// Planner's one-transfer plan.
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
    const model = await modelFor(bootstrap, fixtures);
    const xp = makeXp(model);
    const startGW = targetGW(bootstrap);
    const currentEvent =
      bootstrap.events.find((e: any) => e.is_current)?.id ?? bootstrap.events.find((e: any) => e.is_next)?.id ?? 1;

    const picksResp = await getPicks(entry, Number(currentEvent), fetchJson);
    const picks = picksResp.picks as any[];
    const teams = new Map<number, any>();
    for (const t of bootstrap.teams) teams.set(t.id, t);
    const elementsById = new Map<number, any>();
    for (const e of bootstrap.elements) elementsById.set(e.id, e);
    const squad = picks.map((p) => elementsById.get(p.element)).filter(Boolean);
    const bank = Number(entryInfo.last_deadline_bank ?? 0);

    const { moves } = rankSingleTransfers({ squad, picks, bank, elements: bootstrap.elements, startGW, horizon, xp });

    // the best move overall, then the best move for each other position, then the next best overall
    const final: any[] = [];
    const seenIn = new Set<number>();
    const seenOut = new Set<number>();
    const take = (m: any) => {
      seenIn.add(m.inP.id);
      seenOut.add(m.outP.id);
      final.push({
        pos: m.outP.element_type,
        out: playerRun(m.outP, { model, startGW, horizon, teams }),
        in: playerRun(m.inP, { model, startGW, horizon, teams }),
        bankAfter: bank + m.selling - m.inP.now_cost,
        gain: Number(m.gain.toFixed(1)),
        reasons: moveReasons(m, { model, startGW, horizon, teams }),
      });
    };
    const good = moves.filter((m) => m.gain > 0.5);
    const seenPos = new Set<number>();
    for (const m of good) {
      if (seenPos.has(m.outP.element_type) || seenIn.has(m.inP.id) || seenOut.has(m.outP.id)) continue;
      seenPos.add(m.outP.element_type);
      take(m);
    }
    for (const m of good) {
      if (final.length >= 6) break;
      if (seenIn.has(m.inP.id) || seenOut.has(m.outP.id)) continue;
      take(m);
    }
    final.sort((a, b) => b.gain - a.gain);

    // what other managers are doing before this deadline
    const mine = new Set(squad.map((p: any) => p.id));
    const market = (key: "transfers_in_event" | "transfers_out_event") =>
      [...bootstrap.elements]
        .sort((a: any, b: any) => Number(b[key] ?? 0) - Number(a[key] ?? 0))
        .slice(0, 6)
        .filter((p: any) => Number(p[key] ?? 0) > 0)
        .map((p: any) => ({
          id: p.id,
          name: p.web_name,
          team: teams.get(p.team)?.short_name ?? "UNK",
          pos: p.element_type,
          price: p.now_cost,
          count: Number(p[key]),
          change: Number(p.cost_change_event ?? 0),
          mine: mine.has(p.id),
          next: xp(p, startGW),
        }));

    return NextResponse.json({
      entry, currentEvent, startGW, horizon, bank, suggestions: final,
      market: { bought: market("transfers_in_event"), sold: market("transfers_out_event") },
    });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("404") || msg.startsWith("No team found")) {
      return NextResponse.json({ error: `No team found for ID ${entry}.` }, { status: 404 });
    }
    return NextResponse.json({ error: "The FPL website did not answer. Try again in a few minutes." }, { status: 502 });
  }
}
