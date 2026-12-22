// Team analysis: where each club's goals come from and go in. The maths is in app/api/_lib/teams.ts.
import { NextResponse } from "next/server";
import { fpl } from "../_lib/fpl";
import { computeTeams } from "../_lib/teams";

export async function GET() {
  try {
    const [bootstrap, fixtures] = await Promise.all([fpl("/bootstrap-static/"), fpl("/fixtures/")]);
    return NextResponse.json(await computeTeams(bootstrap, fixtures));
  } catch {
    return NextResponse.json({ error: "The FPL website did not answer. Try again in a few minutes." }, { status: 502 });
  }
}
