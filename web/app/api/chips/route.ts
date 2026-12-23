// Chip planner: the best week for each chip you still have. The maths is in app/api/_lib/chips.ts.
import { NextResponse } from "next/server";
import { fpl } from "../_lib/fpl";
import { getNextSquad } from "../_lib/picks";
import { computeChips } from "../_lib/chips";
import { targetGW } from "../_lib/xpts";

export const maxDuration = 60;

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const entry = params.get("entry")?.trim();
  if (!entry || !/^\d+$/.test(entry)) return NextResponse.json({ error: "Enter a team ID (numbers only)." }, { status: 400 });
  try {
    const [bootstrap, fixtures, history] = await Promise.all([
      fpl("/bootstrap-static/"),
      fpl("/fixtures/"),
      fpl(`/entry/${entry}/history/`),
    ]);
    const current = bootstrap.events.find((e: any) => e.is_current)?.id ?? bootstrap.events.find((e: any) => e.is_next)?.id ?? 1;
    const { picks, bank, resp } = await getNextSquad({
      entry, gw: current, nextGW: targetGW(bootstrap), params, bootstrap, fetchJson: (p) => fpl(p),
    });
    return NextResponse.json(await computeChips(bootstrap, fixtures, history, { ...resp, picks, entry_history: { ...resp.entry_history, bank } }));
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    const status = msg.includes("404") || msg.includes("No team") ? 404 : 502;
    return NextResponse.json(
      { error: status === 404 ? `No team found for ID ${entry}.` : "The FPL website did not answer. Try again in a few minutes." },
      { status }
    );
  }
}
