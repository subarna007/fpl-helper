import { NextResponse } from "next/server";
import { modelFor, targetGW } from "../_lib/xpts";
import { FPL_HEADERS } from "../_lib/picks";

const FPL = "https://fantasy.premierleague.com/api";

async function fetchJson(path: string) {
  const r = await fetch(`${FPL}${path}`, { cache: "no-store", headers: FPL_HEADERS });
  if (!r.ok) throw new Error(`FPL request failed: ${r.status}`);
  return r.json();
}

const r2 = (x: number) => Math.round(x * 100) / 100;

// Fixture difficulty for every team over the coming gameweeks, from the same
// team-strength model the expected points use: how many goals each team should
// score (attack) and their chance of a clean sheet (defence), plus FPL's own 1–5 rating.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const horizon = Math.min(10, Math.max(1, Number(searchParams.get("horizon") || "8")));
  try {
    const [bootstrap, fixtures] = await Promise.all([fetchJson("/bootstrap-static/"), fetchJson("/fixtures/")]);
    const model = await modelFor(bootstrap, fixtures);
    const start = targetGW(bootstrap);
    const lastGW = Math.max(...bootstrap.events.map((e: any) => e.id));
    const gws: number[] = [];
    for (let g = start; g < start + horizon && g <= lastGW; g++) gws.push(g);

    const short = new Map<number, string>();
    for (const t of bootstrap.teams) short.set(t.id, t.short_name);

    const teams = bootstrap.teams.map((t: any) => {
      const cells = gws.map((gw) => {
        const fx = (fixtures as any[])
          .filter((f) => f.event === gw && (f.team_h === t.id || f.team_a === t.id))
          .sort((a, b) => String(a.kickoff_time).localeCompare(String(b.kickoff_time)))
          .map((f) => {
            const home = f.team_h === t.id;
            const opp = home ? f.team_a : f.team_h;
            const gf = model.expGoals(t.id, opp, home);
            const ga = model.expGoals(opp, t.id, !home);
            return {
              opp: short.get(opp) ?? "?",
              home,
              goalsFor: r2(gf),
              goalsAgainst: r2(ga),
              cleanSheet: r2(Math.exp(-ga)),
              official: Number((home ? f.team_h_difficulty : f.team_a_difficulty) ?? 3),
              kickoff: f.kickoff_time ?? null,
            };
          });
        return { gw, fixtures: fx };
      });
      return { id: t.id, short: t.short_name, name: t.name, cells };
    });

    return NextResponse.json({ start, gws, teams });
  } catch {
    return NextResponse.json({ error: "The FPL website did not answer. Try again in a few minutes." }, { status: 502 });
  }
}
