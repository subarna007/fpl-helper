import Link from "next/link";
import AppShell from "../../_components/AppShell";
import Card from "../../_components/Card";
import { BackIcon } from "../../_components/Icons";
import { FPL_HEADERS } from "../../api/_lib/picks";
import { BreakdownBar, BreakdownKey, chances, percent } from "../../_components/Breakdown";
import { modelFor, targetGW } from "../../api/_lib/xpts";

function posName(t: number) {
  if (t === 1) return "Goalkeeper";
  if (t === 2) return "Defender";
  if (t === 3) return "Midfielder";
  return "Forward";
}

// the next n matches the team has not played yet
function nextNFixtures(fixtures: any[], teamId: number, n: number) {
  return fixtures
    .filter((f) => f.event && !f.finished && (f.team_h === teamId || f.team_a === teamId))
    .sort((a, b) => (a.event ?? 999) - (b.event ?? 999))
    .slice(0, n);
}

async function fetchFpl(path: string) {
  const r = await fetch(`https://fantasy.premierleague.com/api${path}`, { cache: "no-store", headers: FPL_HEADERS });
  if (!r.ok) throw new Error(`FPL request failed: ${r.status}`);
  return r.json();
}

function diffClass(d: number) {
  if (d <= 2) return "bg-[#01FC7A] text-[#0E1A2B]";
  if (d === 3) return "bg-[#E7E7E7] text-[#0E1A2B]";
  if (d === 4) return "bg-[#FF1751] text-white";
  return "bg-[#80072D] text-white";
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <AppShell title="Player">
      <Card>
        <div className="p-5 text-sm text-red-800">{children}</div>
      </Card>
    </AppShell>
  );
}

// Next.js 15+ passes route params as a Promise
export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const playerId = parseInt(id, 10);
  if (Number.isNaN(playerId)) return <Message>That is not a valid player number: {id}</Message>;

  let bootstrap: any;
  let fixtures: any[];
  let summary: any = null;
  try {
    [bootstrap, fixtures, summary] = await Promise.all([
      fetchFpl("/bootstrap-static/"),
      fetchFpl("/fixtures/"),
      fetchFpl(`/element-summary/${playerId}/`).catch(() => null),
    ]);
  } catch {
    return <Message>The FPL website did not answer. Try again in a few minutes.</Message>;
  }

  const player = bootstrap.elements.find((p: any) => p.id === playerId);
  if (!player) return <Message>No player with number {playerId} this season.</Message>;

  const team = bootstrap.teams.find((t: any) => t.id === player.team);
  const model = await modelFor(bootstrap, fixtures);
  const shortOf = (id: number) => bootstrap.teams.find((t: any) => t.id === id)?.short_name ?? "?";
  const past: any[] = (summary?.history_past ?? []).slice(-5).reverse();
  const games: any[] = (summary?.history ?? []).slice(-8).reverse();

  const rows = nextNFixtures(fixtures, player.team, 5).map((fix: any) => {
    const oppId = fix.team_h === player.team ? fix.team_a : fix.team_h;
    const opp = bootstrap.teams.find((t: any) => t.id === oppId);
    const isHome = fix.team_h === player.team;
    const diff = isHome ? (fix.team_h_difficulty ?? 3) : (fix.team_a_difficulty ?? 3);
    return {
      gw: fix.event,
      opp: opp?.name ?? "Unknown",
      oppShort: opp?.short_name ?? "UNK",
      isHome,
      diff,
      // the model's points for the whole gameweek (both matches in a double)
      proj: model.predict(player, fix.event).pts,
    };
  });

  const stats = [
    { label: "Price", value: `£${(player.now_cost / 10).toFixed(1)}m` },
    { label: "Total points", value: String(player.total_points) },
    { label: "Form", value: String(player.form) },
    { label: "Minutes", value: Number(player.minutes).toLocaleString() },
    { label: "Goals", value: String(player.goals_scored ?? 0) },
    { label: "Assists", value: String(player.assists ?? 0) },
    { label: "Selected by", value: `${player.selected_by_percent}%` },
    { label: "Points per game", value: String(player.points_per_game ?? "–") },
  ];

  const nextGW = targetGW(bootstrap);
  const forecast = model.predict(player, nextGW);
  const odds = chances(forecast.pts);

  const flagged = player.status && player.status !== "a" && player.news;

  return (
    <AppShell>
      <Link
        href="/players"
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-ink-2 transition hover:text-pitch"
      >
        <BackIcon className="h-4 w-4" />
        All players
      </Link>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <Card className="overflow-hidden">
          <div className="stripes p-6 text-white">
            <div className="text-sm font-semibold text-white/70">
              {posName(player.element_type)}, {team?.name ?? ""}
            </div>
            <h1 className="mt-1 font-display text-4xl font-bold sm:text-5xl">
              {player.first_name} {player.second_name}
            </h1>
            {flagged ? (
              <div className="mt-3 inline-flex rounded-lg bg-gold px-3 py-1.5 text-sm font-semibold text-ink">
                {player.news}
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-xl bg-paper px-4 py-3">
                <div className="text-xs font-medium text-ink-2">{s.label}</div>
                <div className="tabular font-display text-2xl font-bold">{s.value}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="p-5">
            <h2 className="font-display text-xl font-bold">Next 5 fixtures</h2>
            <p className="mt-1 text-xs text-ink-2">Expected points from the model: minutes, xG and xA, and how many goals each team should score and concede.</p>
            <ul className="mt-4 grid gap-2">
              {rows.length === 0 ? (
                <li className="rounded-xl bg-paper p-3 text-sm text-ink-2">No fixtures left this season.</li>
              ) : (
                rows.map((r) => (
                  <li key={`${r.gw}-${r.oppShort}`} className="flex items-center gap-3 rounded-xl border border-line p-3">
                    <span className="tabular w-12 text-xs font-semibold text-ink-2">GW {r.gw}</span>
                    <span className={`w-14 rounded-md py-1 text-center text-xs font-bold ${diffClass(r.diff)}`}>
                      {r.oppShort} ({r.isHome ? "H" : "A"})
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm">{r.opp}</span>
                    <span className="tabular font-semibold">{r.proj} pts</span>
                  </li>
                ))
              )}
            </ul>
          </div>
        </Card>
      </div>

      <Card className="mt-5">
        <div className="grid gap-6 p-5 lg:grid-cols-[1fr_300px]">
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-xl font-bold">Gameweek {nextGW} prediction</h2>
              <span className="tabular font-display text-3xl font-bold text-pitch">{forecast.pts.toFixed(1)}</span>
            </div>
            {forecast.pts > 0 ? (
              <>
                <div className="mt-3"><BreakdownBar parts={forecast.parts} max={Object.values(forecast.parts).reduce((t, v) => t + Math.max(0, v), 0)} /></div>
                <div className="mt-2"><BreakdownKey /></div>
              </>
            ) : null}
            <ul className="mt-4 grid list-disc gap-1 pl-4 text-sm leading-relaxed">
              {forecast.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </div>
          <div className="self-start rounded-xl bg-paper p-4">
            {forecast.fixtures.length === 1 ? (
              <>
                <h3 className="font-semibold">What could happen</h3>
                <dl className="tabular mt-2 grid gap-1.5 text-sm">
                  {([["2 points or fewer", odds.low], ["6 or more", odds.good], ["10 or more", odds.haul]] as const).map(([k, v]) => (
                    <div key={k} className="flex justify-between"><dt className="text-ink-2">{k}</dt><dd className="font-semibold">{percent(v)}</dd></div>
                  ))}
                </dl>
                <p className="mt-2 text-xs text-ink-2">How often players with this many expected points really got those scores.</p>
              </>
            ) : null}
            <Link href={`/compare?ids=${player.id}`} className="mt-3 inline-block text-sm font-semibold text-pitch hover:underline">
              Compare with another player
            </Link>
          </div>
        </div>
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="p-5 pb-3">
            <h2 className="font-display text-xl font-bold">Last matches</h2>
          </div>
          {games.length === 0 ? (
            <div className="px-5 pb-5 text-sm text-ink-2">No matches played this season.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-sm">
                <thead className="border-y border-line bg-paper text-xs text-ink-2">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold">GW</th>
                    <th className="px-2 py-2 text-left font-semibold">Match</th>
                    <th className="px-2 py-2 text-right font-semibold">Mins</th>
                    <th className="px-2 py-2 text-right font-semibold">G</th>
                    <th className="px-2 py-2 text-right font-semibold">A</th>
                    <th className="px-2 py-2 text-right font-semibold">xGI</th>
                    <th className="px-4 py-2 text-right font-semibold">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {games.map((g) => (
                    <tr key={`${g.round}-${g.fixture}`} className="border-b border-line">
                      <td className="tabular px-4 py-2 text-ink-2">{g.round}</td>
                      <td className="px-2">
                        {shortOf(g.opponent_team)} ({g.was_home ? "H" : "A"}){" "}
                        <span className="text-ink-2">{g.was_home ? `${g.team_h_score}-${g.team_a_score}` : `${g.team_a_score}-${g.team_h_score}`}</span>
                      </td>
                      <td className="tabular px-2 text-right">{g.minutes}</td>
                      <td className="tabular px-2 text-right">{g.goals_scored}</td>
                      <td className="tabular px-2 text-right">{g.assists}</td>
                      <td className="tabular px-2 text-right">{Number(g.expected_goal_involvements ?? 0).toFixed(2)}</td>
                      <td className="tabular px-4 text-right font-semibold">{g.total_points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="p-5 pb-3">
            <h2 className="font-display text-xl font-bold">Earlier seasons</h2>
          </div>
          {past.length === 0 ? (
            <div className="px-5 pb-5 text-sm text-ink-2">No earlier Premier League seasons in FPL.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-sm">
                <thead className="border-y border-line bg-paper text-xs text-ink-2">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold">Season</th>
                    <th className="px-2 py-2 text-right font-semibold">Pts</th>
                    <th className="px-2 py-2 text-right font-semibold">Mins</th>
                    <th className="px-2 py-2 text-right font-semibold">G</th>
                    <th className="px-2 py-2 text-right font-semibold">A</th>
                    <th className="px-2 py-2 text-right font-semibold">xGI</th>
                    <th className="px-4 py-2 text-right font-semibold">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {past.map((h) => (
                    <tr key={h.season_name} className="border-b border-line">
                      <td className="px-4 py-2 font-semibold">{h.season_name}</td>
                      <td className="tabular px-2 text-right font-semibold">{h.total_points}</td>
                      <td className="tabular px-2 text-right">{Number(h.minutes).toLocaleString()}</td>
                      <td className="tabular px-2 text-right">{h.goals_scored}</td>
                      <td className="tabular px-2 text-right">{h.assists}</td>
                      <td className="tabular px-2 text-right">{h.expected_goal_involvements != null ? Number(h.expected_goal_involvements).toFixed(1) : "–"}</td>
                      <td className="tabular px-4 text-right text-ink-2">£{(h.end_cost / 10).toFixed(1)}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
