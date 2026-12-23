"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import Shirt from "../_components/Shirt";
import PlayerSearch, { usePlayerRows } from "../_components/PlayerSearch";
import HeadToHead, { type Recent } from "../_components/HeadToHead";
import { POS_SHORT } from "../_components/NeedTeam";
import { DifficultyKey, FixtureCell, money, type Run } from "../_components/Fixture";
import { BreakdownBar, BreakdownKey, chances, groupParts, percent, sumParts, type Parts } from "../_components/Breakdown";

type Player = Run & { points: number; pStart: number; parts: Parts[]; reasons: string[]; recent: Recent[] };

const MAX = 4;
export default function ComparePage() {
  const { rows, failed } = usePlayerRows();
  const [ids, setIds] = useState<number[] | null>(null);
  const [data, setData] = useState<{ startGW: number; horizon: number; players: Player[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [span, setSpan] = useState<"next" | "all">("next");

  // the address holds the chosen players, so a comparison can be shared
  useEffect(() => {
    const asked = (new URLSearchParams(window.location.search).get("ids") ?? "").split(",").map(Number).filter((n) => n > 0);
    if (asked.length) setIds([...new Set(asked)].slice(0, MAX));
  }, []);
  // with nothing chosen, start with the two highest expected scorers
  useEffect(() => {
    if (rows) setIds((now) => now ?? [...rows].sort((a, b) => b.next1 - a.next1).slice(0, 2).map((p) => p.id));
  }, [rows]);

  useEffect(() => {
    if (!ids) return;
    window.history.replaceState(null, "", ids.length ? `/compare?ids=${ids.join(",")}` : "/compare");
    if (!ids.length) return;
    let live = true;
    fetch(`/api/compare?ids=${ids.join(",")}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        if (live) { setData(j); setErr(null); }
      })
      .catch((e) => live && setErr(e?.message ?? "Could not compare those players."));
    return () => { live = false; };
  }, [ids]);

  const players = ids?.length ? ids.map((id) => data?.players.find((p) => p.id === id)).filter((p) => p !== undefined) : [];
  const partsOf = (p: Player) => (span === "next" ? p.parts[0] : sumParts(p.parts));
  const totalOf = (p: Player) => (span === "next" ? p.gws[0].pts : p.total);
  const max = Math.max(0.1, ...players.map((p) => groupParts(partsOf(p)).reduce((s, g) => s + Math.max(0, g.value), 0)));
  const best = Math.max(...players.map(totalOf), 0);
  const cols = { gridTemplateColumns: `repeat(${Math.max(1, players.length)}, minmax(150px, 1fr))` };
  const single = players.every((p) => p.gws[0].fixtures.length <= 1);

  return (
    <AppShell title="Compare players" subtitle="Pick two players to see who is the better one to target, and why. You can add up to four.">
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        {Array.from({ length: Math.min(MAX, Math.max(2, (ids?.length ?? 0) + 1)) }, (_, i) => {
          const id = ids?.[i];
          const row = id ? rows?.find((p) => p.id === id) ?? data?.players.find((p) => p.id === id) : null;
          return id ? (
            <div key={id} className="flex min-h-[50px] items-center gap-3 rounded-full border border-line bg-white py-1.5 pl-3 pr-2 shadow-sm">
              {row ? <Shirt team={row.team} gk={row.pos === 1} className="h-8 w-8 shrink-0" /> : null}
              <span className="min-w-0 flex-1 truncate font-semibold">
                {row ? row.name : "Loading…"} {row ? <span className="text-xs font-normal text-ink-2">{row.team} {POS_SHORT[row.pos]}, {money(row.price)}</span> : null}
              </span>
              <button
                type="button"
                onClick={() => setIds((ids ?? []).filter((x) => x !== id))}
                aria-label={`Remove ${row?.name ?? "player"}`}
                className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-2 transition hover:border-ink hover:text-ink"
              >
                Remove
              </button>
            </div>
          ) : (
            <PlayerSearch
              key={`empty-${i}`}
              rows={rows}
              label={`Player ${i + 1}`}
              placeholder={i < 2 ? `Player ${i + 1}: type a name` : "Add another player (optional)"}
              exclude={ids ?? []}
              onPick={(p) => setIds([...(ids ?? []), p.id])}
            />
          );
        })}
      </div>

      {err ? <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{err}</div> : null}
      {failed && !err ? <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Could not load the player list. Try again in a few minutes.</div> : null}
      {!err && !failed && (!ids || (ids.length > 0 && !players.length)) ? <div className="skeleton h-[520px]" /> : null}
      {ids && !ids.length ? <Card><p className="p-6 text-sm text-ink-2">Search for a player above to start comparing.</p></Card> : null}

      {data && players.length ? (
        <div className="grid gap-5">
          {players.length === 2 ? <HeadToHead a={players[0]} b={players[1]} rows={rows} startGW={data.startGW} horizon={data.horizon} /> : null}
          <Card>
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold">Where the points come from</h2>
                <Segmented
                  label="Period"
                  value={span}
                  onChange={setSpan}
                  options={[{ value: "next", label: `GW${data.startGW}` }, { value: "all", label: `Next ${data.horizon} GWs` }]}
                />
              </div>
              <div className="mt-3"><BreakdownKey /></div>
              <ul className="mt-4 grid gap-4">
                {[...players].sort((a, b) => totalOf(b) - totalOf(a)).map((p) => (
                  <li key={p.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[150px_1fr_56px]">
                    <span className="truncate font-semibold">{p.name}</span>
                    <span className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1"><BreakdownBar parts={partsOf(p)} max={max} /></span>
                    <span className={`tabular text-right font-display text-2xl font-bold sm:col-start-3 ${totalOf(p) === best ? "text-pitch" : ""}`}>{totalOf(p).toFixed(1)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>

          <Card className="overflow-x-auto">
            <div className="min-w-fit p-5">
              <div className="grid gap-5" style={cols}>
                {players.map((p) => {
                  const c = chances(p.gws[0].pts);
                  return (
                    <div key={p.id} className="min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <Shirt team={p.team} gk={p.pos === 1} className="h-12 w-12" />
                      </div>
                      <Link href={`/player/${p.id}`} className="mt-1 block truncate font-display text-xl font-bold hover:text-pitch">{p.name}</Link>
                      <div className="text-xs text-ink-2">{p.team} {POS_SHORT[p.pos]}, {money(p.price)}</div>

                      <table className="tabular mt-4 w-full text-sm">
                        <tbody>
                          {groupParts(partsOf(p)).map((g) => (
                            <tr key={g.key} className="border-b border-line">
                              <td className="py-1.5">
                                <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: g.color }} />
                                {g.label}
                              </td>
                              <td className="py-1.5 text-right font-semibold">{g.value.toFixed(1)}</td>
                            </tr>
                          ))}
                          {([
                            [`Chance he starts GW${data.startGW}`, percent(p.pStart)],
                            ["Points so far", p.points],
                            ["Form", p.form.toFixed(1)],
                            ["Owned by", `${p.own}%`],
                            [`Points per £1m, ${data.horizon} GWs`, (p.total / (p.price / 10)).toFixed(1)],
                          ] as const).map(([k, v]) => (
                            <tr key={k} className="border-b border-line">
                              <td className="py-1.5 text-ink-2">{k}</td>
                              <td className="py-1.5 text-right font-semibold">{v}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {single ? (
                        <div className="mt-4 rounded-xl bg-paper p-3 text-sm">
                          <div className="font-semibold">What could happen in GW{data.startGW}</div>
                          <dl className="tabular mt-1.5 grid gap-1">
                            {([["2 points or fewer", c.low], ["6 or more", c.good], ["10 or more", c.haul]] as const).map(([k, v]) => (
                              <div key={k} className="flex justify-between gap-2"><dt className="text-ink-2">{k}</dt><dd className="font-semibold">{percent(v)}</dd></div>
                            ))}
                          </dl>
                        </div>
                      ) : null}

                      <div className="mt-4 grid gap-1.5">
                        {p.gws.map((g) => (
                          <div key={g.gw} className="grid grid-cols-[40px_1fr] items-center gap-2">
                            <span className="text-xs text-ink-2">GW{g.gw}</span>
                            <FixtureCell fixtures={g.fixtures} pts={g.pts} best={players.length > 1 && g.pts === Math.max(...players.map((x) => x.gws.find((y) => y.gw === g.gw)?.pts ?? 0))} />
                          </div>
                        ))}
                      </div>

                      <details className="mt-4 text-sm">
                        <summary className="cursor-pointer font-semibold text-pitch">Why this prediction</summary>
                        <ul className="mt-2 grid list-disc gap-1 pl-4 leading-snug">{p.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                      </details>
                    </div>
                  );
                })}
              </div>
              <div className="mt-5 border-t border-line pt-3"><DifficultyKey /></div>
            </div>
          </Card>

          <p className="max-w-3xl text-sm text-ink-2">
            “What could happen” shows how often players with the same expected points really reached those scores, in 56,000 past predictions
            made without seeing the result. Even a player expected to score 4 gets 2 or fewer about half the time.
          </p>
        </div>
      ) : null}
    </AppShell>
  );
}
