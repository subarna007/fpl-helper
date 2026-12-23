"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import { TeamNote } from "../_components/MyTransfers";
import Card from "../_components/Card";
import NeedTeam, { POS_SHORT } from "../_components/NeedTeam";
import { useDashboard } from "../_state/DashboardContext";

type PX = { id: number; name: string; club: string; pos: number; xp: number; price?: number; horizon?: number };

const WHAT: Record<string, string> = {
  "3xc": "Expected points of your best captain that week: the extra third the chip adds.",
  bboost: "Expected points of your four bench players that week.",
  freehit: "How much more a fresh squad within your budget is expected to score that week than your own.",
  wildcard: "How much more a fresh squad is expected to score over the next 6 gameweeks than yours.",
};

function fmtDate(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function PlayerList({ players, captainId, showHorizon }: { players: PX[]; captainId?: number; showHorizon?: boolean }) {
  const sorted = players.slice().sort((a, b) => a.pos - b.pos || (b.horizon ?? b.xp) - (a.horizon ?? a.xp));
  return (
    <ul className="grid gap-1 text-sm sm:grid-cols-2 sm:gap-x-6">
      {sorted.map((p) => (
        <li key={p.id} className="flex items-center gap-2">
          <span className="w-8 text-[11px] font-semibold text-ink-2">{POS_SHORT[p.pos]}</span>
          <Link href={`/player/${p.id}`} className="min-w-0 flex-1 truncate hover:text-pitch">
            {p.name} <span className="text-xs text-ink-2">{p.club}{p.price ? `, £${(p.price / 10).toFixed(1)}m` : ""}</span>
            {p.id === captainId ? <span className="ml-1 rounded bg-ink px-1 text-[10px] font-bold text-white">C</span> : null}
          </Link>
          <span className="tabular font-semibold">{showHorizon ? p.horizon : p.xp}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ChipsPage() {
  const { savedEntry, teamQuery } = useDashboard();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!savedEntry) return;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const r = await fetch(`/api/chips?${teamQuery}`);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? "Could not plan chips for that team.");
        setData(j);
      } catch (e: any) {
        setErr(e?.message ?? "Unknown error");
      } finally {
        setLoading(false);
      }
    })();
  }, [teamQuery, savedEntry]);

  const weeks: any[] = data?.weeks ?? [];
  const wc: any[] = data?.wildcard ?? [];
  const lastGw = data?.gws?.[data.gws.length - 1];
  const best = (k: string) => Math.max(...weeks.map((w) => w[k] ?? -Infinity));
  const bestWc = Math.max(...wc.map((w) => w.gain), -Infinity);

  // chips that run out soon
  const expiring = (data?.windows ?? []).filter((w: any) => w.available && w.stop - data.startGW <= 5);
  const expiringStop = expiring.length ? expiring[0].stop : null;

  return (
    <AppShell
      title="Chip planner"
      subtitle="The best week for each chip you still have, from the expected-points model, looking 8 gameweeks ahead. It assumes you keep your current 15."
    >
      <TeamNote />
      {!savedEntry ? (
        <NeedTeam what="The planner checks which chips you have left and scores each one for every upcoming gameweek with your own squad." />
      ) : loading || (!data && !err) ? (
        <div className="grid gap-5">
          <div className="skeleton h-28" />
          <div className="skeleton h-60" />
          <div className="skeleton h-96" />
        </div>
      ) : err ? (
        <Card><div className="p-5 text-sm text-red-800">{err}</div></Card>
      ) : (
        <div className="grid gap-5">
          {expiring.length ? (
            <div className="rounded-2xl border border-gold/60 bg-[#FFF6DD] p-4 text-sm">
              <span className="font-semibold">Use them or lose them: </span>
              your {expiring.map((w: any) => w.label.toLowerCase()).join(", ")} {expiring.length > 1 ? "expire" : "expires"} after
              GW{expiringStop}. FPL gives one set of chips for gameweeks 1–19 and a new set for 20–38; unused first-half chips do not carry over.
            </div>
          ) : null}

          <Card>
            <div className="p-5">
              <h2 className="font-display text-xl font-bold">Suggested plan</h2>
              {data.plan.length === 0 ? (
                <p className="mt-2 text-sm text-ink-2">You have no chips left for the gameweeks ahead.</p>
              ) : (
                [
                  { title: `Gameweeks ${data.startGW}–19: first-half chips`, items: data.plan.filter((p: any) => p.stop <= 19) },
                  { title: "Gameweeks 20–38: second-half chips", items: data.plan.filter((p: any) => p.stop > 19) },
                ]
                  .filter((g) => g.items.length)
                  .map(({ title, items: group }) => (
                    <div key={title} className="mt-3">
                      <h3 className="text-sm font-semibold text-ink-2">{title}</h3>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {group.map((p: any) => {
                    const far = p.stop > lastGw;
                    const close = p.alternatives?.[0] && Math.abs(p.alternatives[0].value - p.value) < 1;
                    return (
                      <div key={`${p.name}-${p.stop}`} className="rounded-xl border border-line p-4">
                        <div className="text-xs font-semibold text-ink-2">
                          {p.label} <span className="font-normal">(GW{p.stop <= 19 ? "1–19" : "20–38"} chip)</span>
                        </div>
                        <div className="mt-1 font-display text-3xl font-bold">GW{p.gw}</div>
                        <div className="tabular text-sm">
                          <span className="font-semibold text-pitch">+{p.value}</span> expected{p.name === "wildcard" ? " over 6 GWs" : ""}
                        </div>
                        <p className="mt-2 text-xs text-ink-2">
                          {far
                            ? `No rush: this chip lasts until GW${p.stop}, and doubles and blanks later in the season are often better. This is only the best week of the next 8.`
                            : close
                              ? `Close call: GW${p.alternatives[0].gw} is almost as good (+${p.alternatives[0].value}).`
                              : p.alternatives?.length
                                ? `Next best: ${p.alternatives.map((a: any) => `GW${a.gw} (+${a.value})`).join(", ")}.`
                                : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
                    </div>
                  ))
              )}
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                {data.windows.map((w: any) => (
                  <span
                    key={`${w.name}-${w.start}`}
                    className={[
                      "rounded-full border px-2.5 py-1",
                      w.usedIn ? "border-line text-ink-2 line-through" : w.available ? "border-pitch/40 bg-turf font-semibold text-pitch" : "border-line text-ink-2",
                    ].join(" ")}
                  >
                    {w.label} GW{w.start}–{w.stop}
                    {w.usedIn ? ` (used GW${w.usedIn})` : w.available ? "" : " (expired)"}
                  </span>
                ))}
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="p-5 pb-3">
              <h2 className="font-display text-xl font-bold">Week by week</h2>
              <p className="mt-1 text-sm text-ink-2">
                Expected extra points from each chip in each gameweek. The best week for each is highlighted. Tap a value to see
                the players behind it.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-y border-line bg-paper text-left text-xs text-ink-2">
                  <tr>
                    <th className="px-4 py-2 font-semibold">GW</th>
                    <th className="px-2 py-2 font-semibold">Blanks and doubles</th>
                    <th className="px-2 py-2 text-right font-semibold">Your XI</th>
                    <th className="px-2 py-2 font-semibold" title={WHAT["3xc"]}>Triple captain</th>
                    <th className="px-2 py-2 text-right font-semibold" title={WHAT.bboost}>Bench boost</th>
                    <th className="px-2 py-2 text-right font-semibold" title={WHAT.freehit}>Free hit</th>
                    <th className="px-4 py-2 text-right font-semibold" title={WHAT.wildcard}>Wildcard (6 GWs)</th>
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((w) => {
                    const cal = data.calendar.find((c: any) => c.gw === w.gw);
                    const wcw = wc.find((x) => x.gw === w.gw);
                    const cell = (on: boolean) => (on ? "bg-turf font-bold text-pitch" : "");
                    const btn = (key: string, label: React.ReactNode, on: boolean, right = true) => (
                      <button
                        type="button"
                        onClick={() => setOpen(open === key ? null : key)}
                        aria-expanded={open === key}
                        className={`tabular w-full rounded-md px-2 py-1 ${right ? "text-right" : "text-left"} transition hover:ring-1 hover:ring-pitch ${cell(on)}`}
                      >
                        {label}
                      </button>
                    );
                    const k = (s: string) => `${s}-${w.gw}`;
                    return (
                      <Fragment key={w.gw}>
                        <tr className="border-b border-line">
                          <td className="px-4 py-2">
                            <div className="font-semibold">GW{w.gw}</div>
                            <div className="text-[11px] text-ink-2">{fmtDate(cal?.deadline)}</div>
                          </td>
                          <td className="px-2 text-xs">
                            {cal?.double?.length ? <div><span className="font-semibold text-pitch">Double:</span> {cal.double.join(", ")}</div> : null}
                            {cal?.blank?.length ? <div><span className="font-semibold text-[#B42318]">Blank:</span> {cal.blank.join(", ")}</div> : null}
                            {!cal?.double?.length && !cal?.blank?.length ? <span className="text-ink-2">Normal week</span> : null}
                            {w.playersWithoutMatch ? <div className="text-[#B42318]">{w.playersWithoutMatch} of your players have no match</div> : null}
                          </td>
                          <td className="tabular px-2 text-right">{w.mineTotal}</td>
                          <td className="px-1">
                            {btn(k("tc"), <>+{w.tripleCaptain} <span className="font-normal text-ink-2">{w.captain?.name}</span></>, w.tripleCaptain === best("tripleCaptain"), false)}
                          </td>
                          <td className="px-1">{btn(k("bb"), `+${w.benchBoost}`, w.benchBoost === best("benchBoost"))}</td>
                          <td className="px-1">{btn(k("fh"), `+${w.freeHit}`, w.freeHit === best("freeHit"))}</td>
                          <td className="px-1 pr-3">
                            {wcw ? btn(k("wc"), `+${wcw.gain}`, wcw.gain === bestWc) : <span className="block px-2 text-right text-ink-2">–</span>}
                          </td>
                        </tr>
                        {open?.endsWith(`-${w.gw}`) ? (
                          <tr className="border-b border-line bg-paper/60">
                            <td colSpan={7} className="px-4 py-4">
                              <div className="sticky left-4 w-[calc(100vw-4.5rem)] sm:w-auto">
                              {open.startsWith("tc") || open.startsWith("bb") ? (
                                <div className="grid gap-2">
                                  <div className="text-xs font-semibold text-ink-2">
                                    {open.startsWith("tc")
                                      ? `Best captain in your squad for GW${w.gw}: ${w.captain?.name} (${w.captain?.xp} expected). Triple captain adds that again.`
                                      : `Your bench for GW${w.gw}: bench boost counts all four.`}
                                  </div>
                                  <PlayerList players={w.bench} />
                                </div>
                              ) : open.startsWith("fh") ? (
                                <div className="grid gap-2">
                                  <div className="text-xs font-semibold text-ink-2">
                                    Free hit XI for GW{w.gw}: {w.freeHitTotal} expected with captain, against {w.mineTotal} for yours.
                                  </div>
                                  <PlayerList players={w.freeHitXI} captainId={w.freeHitCaptain?.id} />
                                </div>
                              ) : wcw ? (
                                <div className="grid gap-2">
                                  <div className="text-xs font-semibold text-ink-2">
                                    Wildcard squad from GW{wcw.span[0]} (£{(wcw.cost / 10).toFixed(1)}m): {wcw.freshTotal} expected over GW{wcw.span[0]}–{wcw.span[1]},
                                    against {wcw.mineTotal} for your squad. Numbers are each player&apos;s expected points over those weeks.
                                  </div>
                                  <PlayerList players={wcw.squad} showHorizon />
                                </div>
                              ) : null}
                              </div>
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

          <Card>
            <div className="grid gap-3 p-5 text-sm text-ink-2 md:grid-cols-2">
              <p><span className="font-semibold text-ink">Triple captain and bench boost</span> are worth most in a double gameweek, when your captain or bench play twice. With no doubles in sight, pick the week your captain has the easiest home match.</p>
              <p><span className="font-semibold text-ink">Free hit</span> is best in a blank gameweek, when many of your players have no match, or a big double, when you can field a full XI of double players for one week.</p>
              <p><span className="font-semibold text-ink">Wildcard</span> is best just before a run of good fixtures for teams you do not own, or before a double, and when several of your players are injured or out of form. The gain shown ignores the free transfers you would make anyway, so treat it as an upper bound.</p>
              <p><span className="font-semibold text-ink">Budget:</span> the free hit and wildcard squads spend £{(data.budget / 10).toFixed(1)}m, your squad value at today&apos;s prices plus your £{(data.bank / 10).toFixed(1)}m in the bank. Your real selling prices may be a little lower.</p>
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
