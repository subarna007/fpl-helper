"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import Card from "../_components/Card";
import LineChart from "../_components/LineChart";
import NeedTeam, { CHIP_NAME, POS_SHORT, Stat } from "../_components/NeedTeam";
import { useDashboard } from "../_state/DashboardContext";

type P = { id: number; name: string; club: string; pos: number; pts: number };
type Row = {
  gw: number; live: boolean; chip: string | null; points: number; hits: number; net: number; benchPoints: number;
  average: number; highest: number; best: number; captainLost: number; lineupLost: number; dream: number;
  captain: P | null; bestCaptain: P | null; bestXI: P[]; bestFormation: string;
  dreamXI: P[]; dreamCaptain: P | null; dreamFormation: string; transfers: number; overallRank: number | null;
};

const C_YOU = "#127A45", C_BEST = "#2F6FDE", C_AVG = "#C77700";

function XI({ title, players, captainId, mult, formation }: { title: string; players: P[]; captainId?: number; mult: number; formation: string }) {
  const sorted = players.slice().sort((a, b) => a.pos - b.pos || b.pts - a.pts);
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold text-ink-2">{title} ({formation})</div>
      <ul className="grid gap-1 text-sm">
        {sorted.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <span className="w-8 text-[11px] font-semibold text-ink-2">{POS_SHORT[p.pos]}</span>
            <Link href={`/player/${p.id}`} className="min-w-0 flex-1 truncate hover:text-pitch">
              {p.name} <span className="text-xs text-ink-2">{p.club}</span>
              {p.id === captainId ? <span className="ml-1 rounded bg-ink px-1 text-[10px] font-bold text-white">C</span> : null}
            </Link>
            <span className="tabular font-semibold">{p.id === captainId ? `${p.pts}×${mult}` : p.pts}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ReviewPage() {
  const { savedEntry } = useDashboard();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (!savedEntry) return;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const r = await fetch(`/api/review?entry=${encodeURIComponent(savedEntry)}`);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? "Could not load the season review.");
        setData(j);
      } catch (e: any) {
        setErr(e?.message ?? "Unknown error");
      } finally {
        setLoading(false);
      }
    })();
  }, [savedEntry]);

  const rows: Row[] = data?.rows ?? [];
  const t = data?.totals;
  const gap = t ? t.best - t.points : 0;

  return (
    <AppShell
      title="Season review"
      subtitle="Every gameweek so far: what you scored, the most your own 15 players could have scored with the best lineup and captain, and the team of the week."
    >
      {!savedEntry ? (
        <NeedTeam what="The review compares your real scores with the best lineup you could have picked from your own squad." />
      ) : loading || (!data && !err) ? (
        <div className="grid gap-5">
          <div className="skeleton h-28" />
          <div className="skeleton h-72" />
          <div className="skeleton h-96" />
        </div>
      ) : err ? (
        <Card><div className="p-5 text-sm text-red-800">{err}</div></Card>
      ) : (
        <div className="grid gap-5">
          <Card>
            <div className="grid grid-cols-2 gap-3 p-5 md:grid-cols-4">
              <Stat label={`Your points, ${t.gameweeks} finished GWs`} value={t.points} note={t.hits ? `${t.hits} spent on hits` : "no hits taken"} />
              <Stat label="Best possible from your squads" value={t.best} note={`You got ${Math.round(t.efficiency * 100)}% of it, ${gap} short`} />
              <Stat label="Lost on captain choice" value={`−${t.captainLost}`} tone={t.captainLost > 0 ? "bad" : undefined} note={`Best captain in ${t.captainRight} of ${t.gameweeks} GWs`} />
              <Stat label="Lost on lineup and bench" value={`−${t.lineupLost}`} tone={t.lineupLost > 0 ? "bad" : undefined} note={`${t.benchPoints} points left on the bench`} />
              <Stat label="Versus the average manager" value={`${t.points - t.average >= 0 ? "+" : ""}${t.points - t.average}`} tone={t.points >= t.average ? "good" : "bad"} note={`Above average in ${t.aboveAverage} of ${t.gameweeks} GWs`} />
              <Stat label="Team of the week, added up" value={t.dream} note="The best XI each week, with captain" />
              <Stat label="Per gameweek: you / best / average" value={`${(t.points / Math.max(1, t.gameweeks)).toFixed(0)} / ${(t.best / Math.max(1, t.gameweeks)).toFixed(0)} / ${(t.average / Math.max(1, t.gameweeks)).toFixed(0)}`} />
              <Stat label="Chips played" value={data.chips.length} note={data.chips.map((c: any) => `${CHIP_NAME[c.name] ?? c.name} GW${c.event}`).join(", ") || "none yet"} />
            </div>
          </Card>

          <Card>
            <div className="p-5">
              <h2 className="font-display text-xl font-bold">Your points against your best possible</h2>
              <p className="mb-3 mt-1 text-sm text-ink-2">
                The gap between the green and blue lines is what better captain and lineup choices would have added with
                the same players. Tap or hover for each gameweek.
              </p>
              <LineChart
                labels={rows.map((r) => r.gw)}
                series={[
                  { name: "Best possible from your squad", color: C_BEST, values: rows.map((r) => r.best), dashed: true },
                  { name: "You", color: C_YOU, values: rows.map((r) => r.points) },
                  { name: "Average manager", color: C_AVG, values: rows.map((r) => r.average) },
                ]}
              />
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="p-5 pb-3">
              <h2 className="font-display text-xl font-bold">Gameweek by gameweek</h2>
              <p className="mt-1 text-sm text-ink-2">Tap a gameweek to see your best lineup and the team of the week.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="border-y border-line bg-paper text-left text-xs text-ink-2">
                  <tr>
                    <th className="px-4 py-2 font-semibold">GW</th>
                    <th className="px-2 py-2 text-right font-semibold">You</th>
                    <th className="px-2 py-2 text-right font-semibold">Best possible</th>
                    <th className="px-2 py-2 text-right font-semibold">Gap</th>
                    <th className="px-2 py-2 font-semibold">Your captain → best</th>
                    <th className="px-2 py-2 text-right font-semibold">Avg</th>
                    <th className="px-2 py-2 text-right font-semibold">Top</th>
                    <th className="px-4 py-2 text-right font-semibold">Team of week</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const g = Math.max(0, r.best - r.points);
                    const mult = r.chip === "3xc" ? 3 : 2;
                    return (
                      <Fragment key={r.gw}>
                        <tr
                          className="cursor-pointer border-b border-line transition hover:bg-turf/60"
                          onClick={() => setOpen(open === r.gw ? null : r.gw)}
                          aria-expanded={open === r.gw}
                        >
                          <td className="px-4 py-2.5 font-semibold">
                            {r.gw}
                            {r.live ? <span className="ml-1.5 rounded bg-gold px-1.5 py-0.5 text-[10px] font-bold text-ink">LIVE</span> : null}
                            {r.chip ? <span className="ml-1.5 rounded bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white">{CHIP_NAME[r.chip] ?? r.chip}</span> : null}
                          </td>
                          <td className="tabular px-2 text-right font-semibold">
                            {r.points}
                            {r.hits ? <span className="ml-1 text-xs font-normal text-[#B42318]">−{r.hits}</span> : null}
                          </td>
                          <td className="tabular px-2 text-right">{r.best}</td>
                          <td className={`tabular px-2 text-right font-semibold ${g === 0 ? "text-pitch" : g >= 15 ? "text-[#B42318]" : ""}`}>{g === 0 ? "perfect" : `−${g}`}</td>
                          <td className="px-2">
                            {r.captain?.name ?? "–"} <span className="text-ink-2">({r.captain?.pts ?? 0})</span>
                            {r.captainLost > 0 && r.bestCaptain ? (
                              <span className="text-ink-2"> → {r.bestCaptain.name} ({r.bestCaptain.pts}), −{r.captainLost}</span>
                            ) : (
                              <span className="ml-1 text-xs font-semibold text-pitch">✓ best</span>
                            )}
                            {mult === 3 ? <span className="ml-1 text-xs text-ink-2">(×3)</span> : null}
                          </td>
                          <td className="tabular px-2 text-right text-ink-2">{r.average}</td>
                          <td className="tabular px-2 text-right text-ink-2">{r.highest}</td>
                          <td className="tabular px-4 text-right">{r.dream}</td>
                        </tr>
                        {open === r.gw ? (
                          <tr className="border-b border-line bg-paper/60">
                            <td colSpan={8} className="px-4 py-4">
                              <div className="sticky left-4 grid w-[calc(100vw-4.5rem)] gap-6 sm:w-auto md:grid-cols-2">
                                <XI title={`Your best lineup: ${r.best} pts`} players={r.bestXI} captainId={r.bestCaptain?.id} mult={mult} formation={r.bestFormation} />
                                <XI title={`Team of the week: ${r.dream} pts`} players={r.dreamXI} captainId={r.dreamCaptain?.id} mult={2} formation={r.dreamFormation} />
                              </div>
                              <p className="sticky left-4 mt-3 w-[calc(100vw-4.5rem)] text-xs text-ink-2 sm:w-auto">
                                Of the {g} points you missed, {r.captainLost} came from the captain and {r.lineupLost} from who started.
                                {r.chip === "bboost" ? " Bench boost was on, so all 15 counted." : ""} {r.benchPoints} points were left on your bench after automatic substitutions.
                              </p>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {data.past?.length ? (
            <Card>
              <div className="p-5">
                <h2 className="font-display text-xl font-bold">Your earlier seasons</h2>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {data.past.slice(-8).reverse().map((s: any) => (
                    <Stat key={s.season} label={s.season} value={s.points} note={`Rank ${s.rank.toLocaleString()}`} />
                  ))}
                </div>
              </div>
            </Card>
          ) : null}

          <p className="text-xs text-ink-2">
            Best possible: the highest-scoring legal XI (1 goalkeeper, 3–5 defenders, 2–5 midfielders, 1–3 forwards) from the
            15 players you actually had that week, with the top scorer as captain. It uses hindsight, so nobody gets 100%; it
            shows where points slipped away. Your points are before hits, as FPL shows them.
          </p>
        </div>
      )}
    </AppShell>
  );
}
