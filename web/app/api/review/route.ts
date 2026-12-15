// Season review: for every gameweek you played, what you scored against
//   - the best you could have scored with the same 15 players (best legal XI + best captain), and
//   - the team of the week (the best legal XI from every player in the game, with a captain).
// The gap to your own best is split into points lost on the captain choice and on the lineup.
// The maths is in app/api/_lib/review.ts.
import { NextResponse } from "next/server";
import { fpl, mapLimit } from "../_lib/fpl";
import { computeReview, playedEvents } from "../_lib/review";

export const maxDuration = 60;

export async function GET(req: Request) {
  const entry = new URL(req.url).searchParams.get("entry")?.trim();
  if (!entry || !/^\d+$/.test(entry)) return NextResponse.json({ error: "Enter a team ID (numbers only)." }, { status: 400 });

  try {
    const [bootstrap, history, info] = await Promise.all([
      fpl("/bootstrap-static/"),
      fpl(`/entry/${entry}/history/`),
      fpl(`/entry/${entry}/`).catch(() => null),
    ]);
    const finished = new Set(bootstrap.events.filter((e: any) => e.finished).map((e: any) => e.id));
    const perGw = await mapLimit(playedEvents(bootstrap, history), 4, async (event) => {
      const keep = finished.has(event) ? 6 * 3600 : undefined; // finished gameweeks no longer change
      const [picks, live] = await Promise.all([
        fpl(`/entry/${entry}/event/${event}/picks/`, keep),
        fpl(`/event/${event}/live/`, keep),
      ]);
      return { event, picks, live };
    });
    return NextResponse.json(computeReview(entry, bootstrap, history, info, perGw));
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    const status = msg.includes("404") ? 404 : 502;
    return NextResponse.json(
      { error: status === 404 ? `No team found for ID ${entry}.` : "The FPL website did not answer. Try again in a few minutes." },
      { status }
    );
  }
}
