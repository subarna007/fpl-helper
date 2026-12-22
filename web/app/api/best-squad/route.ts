// The best 15 for £100m over the next gameweeks. The search is in app/api/_lib/optimise.ts.
import { NextResponse } from "next/server";
import { fpl } from "../_lib/fpl";
import { modelFor, targetGW } from "../_lib/xpts";
import { bestXI, makeXp, playerRun, scoreHorizon } from "../_lib/squad";
import { optimiseSquad } from "../_lib/optimise";

export const maxDuration = 60;

const BUDGET = 1000;

export async function GET(req: Request) {
  const asked = Number(new URL(req.url).searchParams.get("horizon") || "5");
  const horizon = Math.min(8, Math.max(1, Math.round(asked) || 5));
  try {
    const [bootstrap, fixtures] = await Promise.all([fpl("/bootstrap-static/"), fpl("/fixtures/")]);
    const model = await modelFor(bootstrap, fixtures);
    const xp = makeXp(model);
    const startGW = targetGW(bootstrap);
    const last = Math.max(...bootstrap.events.map((e: any) => e.id));
    const weeks = Math.min(horizon, last - startGW + 1);
    const gws = Array.from({ length: weeks }, (_, i) => startGW + i);
    const teams = new Map<number, any>();
    for (const t of bootstrap.teams) teams.set(t.id, t);

    // players with real minutes first; early in the season nobody has any, so fall back to everyone
    const search = { elements: bootstrap.elements, gws, budget: BUDGET, xp };
    const found =
      optimiseSquad({ ...search, minMinutes: 450, benchMinutes: 450 }) ??
      optimiseSquad({ ...search, minMinutes: 0, benchMinutes: 0 });
    if (!found || found.squad.length !== 15) throw new Error("no legal squad");

    const first = bestXI(found.squad, startGW, xp);
    const out = (x: any) => ({
      ...playerRun(x.p, { model, startGW, horizon: weeks, teams }),
      teamShort: teams.get(x.p.team)?.short_name ?? "UNK",
      next: x.pts,
    });
    return NextResponse.json(
      {
        startGW,
        horizon: weeks,
        cost: found.cost,
        itb: Number(((BUDGET - found.cost) / 10).toFixed(1)),
        horizonScore: Number(scoreHorizon(found.squad, startGW, weeks, xp).sum.toFixed(1)),
        nextScore: Number(first.total.toFixed(1)),
        captain: { id: first.captain.p.id, name: first.captain.p.web_name },
        vice: { id: first.vice.p.id, name: first.vice.p.web_name },
        xi: first.xi.map(out),
        bench: first.bench.map(out),
      },
      // the same answer for everyone, so the server can reuse it for ten minutes
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } }
    );
  } catch {
    return NextResponse.json({ error: "The FPL website did not answer. Try again in a few minutes." }, { status: 502 });
  }
}
