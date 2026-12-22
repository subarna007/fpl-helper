// Up to four players side by side: expected points per gameweek, split into parts, with reasons.
import { NextResponse } from "next/server";
import { fpl } from "../_lib/fpl";
import { modelFor, targetGW } from "../_lib/xpts";
import { playerRun } from "../_lib/squad";

export async function GET(req: Request) {
  const ids = [...new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").filter((x) => /^\d{1,5}$/.test(x)).map(Number))].slice(0, 4);
  if (!ids.length) return NextResponse.json({ error: "Choose at least one player." }, { status: 400 });
  try {
    const [bootstrap, fixtures] = await Promise.all([fpl("/bootstrap-static/"), fpl("/fixtures/")]);
    const model = await modelFor(bootstrap, fixtures);
    const startGW = targetGW(bootstrap);
    const last = Math.max(...bootstrap.events.map((e: any) => e.id));
    const horizon = Math.min(5, last - startGW + 1);
    const teams = new Map<number, any>();
    for (const t of bootstrap.teams) teams.set(t.id, t);
    const players = ids
      .map((id) => bootstrap.elements.find((p: any) => p.id === id))
      .filter(Boolean)
      .map((p: any) => {
        const weeks = Array.from({ length: horizon }, (_, i) => model.predict(p, startGW + i));
        return {
          ...playerRun(p, { model, startGW, horizon, teams }),
          points: Number(p.total_points ?? 0),
          pStart: weeks[0].pStart,
          parts: weeks.map((w) => w.parts),
          reasons: weeks[0].reasons,
        };
      });
    return NextResponse.json({ startGW, horizon, players });
  } catch {
    return NextResponse.json({ error: "The FPL website did not answer. Try again in a few minutes." }, { status: 502 });
  }
}
