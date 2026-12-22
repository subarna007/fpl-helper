// Player table rows with the model's expected points. The maths is in app/api/_lib/players.ts.
import { NextResponse } from "next/server";
import { fpl } from "../_lib/fpl";
import { computePlayers } from "../_lib/players";

export async function GET() {
  try {
    const [bootstrap, fixtures] = await Promise.all([fpl("/bootstrap-static/"), fpl("/fixtures/")]);
    return NextResponse.json(await computePlayers(bootstrap, fixtures));
  } catch {
    return NextResponse.json({ error: "The FPL website did not answer. Try again in a few minutes." }, { status: 502 });
  }
}
