"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import Pitch from "../_components/Pitch";
import { POS_SHORT } from "../_components/NeedTeam";
import { DifficultyKey, diffClass, fxList, money, type Run } from "../_components/Fixture";
import { useDashboard } from "../_state/DashboardContext";

type Player = Run & { teamShort: string; next: number };

export default function BestSquadPage() {
  const { data: mine } = useDashboard();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [horizon, setHorizon] = useState<1 | 3 | 5>(5);

  useEffect(() => {
    let live = true;
    setData(null);
    setErr(null);
    fetch(`/api/best-squad?horizon=${horizon}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? "Could not build a squad.");
        if (live) setData(j);
      })
      .catch((e) => live && setErr(e?.message ?? "Could not build a squad."));
    return () => {
      live = false;
    };
  }, [horizon]);

  const owned = new Set<number>((mine?.squad ?? []).map((p: any) => p.id));
  const players: Player[] = data ? [...data.xi, ...data.bench] : [];
  const benchIds = new Set<number>((data?.bench ?? []).map((p: any) => p.id));
  const shared = players.filter((p) => owned.has(p.id)).length;

  return (
    <AppShell
      title="Best squad"
      subtitle="If you could start again with £100m, these are the 15 players the model would pick."
      right={
        <Segmented
          label="Gameweeks to optimise for"
          value={horizon}
          onChange={setHorizon}
          options={[
            { value: 1, label: "1 GW" },
            { value: 3, label: "3 GWs" },
            { value: 5, label: "5 GWs" },
          ]}
        />
      }
    >
      {err ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{err}</div> : null}
      {!data && !err ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <div className="skeleton h-[620px]" />
          <div className="skeleton h-[620px]" />
        </div>
      ) : null}
      {data ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <Card className="self-start overflow-hidden">
            <Pitch
              squad={players.map((p) => ({
                ...p,
                caption: `${p.gws[0].fixtures.length > 1 ? p.gws[0].fixtures.map((f) => f.opp).join("+") : fxList(p.gws[0].fixtures)} ${p.next.toFixed(1)}`,
                captionClass: p.gws[0].fixtures.length ? diffClass(p.gws[0].fixtures[0].difficulty) : "bg-white text-ink-2",
              }))}
              captainId={data.captain?.id}
              viceCaptainId={data.vice?.id}
              showLegend={false}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <DifficultyKey />
              <span className="text-xs text-ink-2">Number: points expected in GW{data.startGW}</span>
            </div>
          </Card>

          <Card className="self-start">
            <div className="p-5">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <div className="text-sm text-ink-2">Expected points, {data.horizon === 1 ? `GW${data.startGW}` : `GW${data.startGW} to GW${data.startGW + data.horizon - 1}`}</div>
                  <div className="tabular font-display text-5xl font-bold leading-none text-pitch">{data.horizonScore.toFixed(1)}</div>
                </div>
                <div className="tabular text-right text-sm text-ink-2">
                  Costs <b className="text-ink">{money(data.cost)}</b>
                  <br />
                  £{data.itb.toFixed(1)}m left
                </div>
              </div>
              {owned.size ? (
                <p className="mt-3 rounded-lg bg-turf px-3 py-2 text-sm">
                  You already have <b>{shared} of these 15</b>, marked with a tick.
                </p>
              ) : null}

              <table className="tabular mt-4 w-full text-sm">
                <thead className="text-xs text-ink-2">
                  <tr className="border-b border-line">
                    <th className="py-1.5 text-left font-medium">Player</th>
                    <th className="py-1.5 text-right font-medium">Price</th>
                    <th className="py-1.5 text-right font-medium">{data.horizon === 1 ? `GW${data.startGW}` : `${data.horizon} GWs`}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...players].sort((a, b) => a.pos - b.pos || b.total - a.total).map((p) => (
                    <tr key={p.id} className="border-b border-line last:border-0">
                      <td className="py-1.5">
                        <span className="mr-2 inline-block w-8 text-xs text-ink-2">{POS_SHORT[p.pos]}</span>
                        <Link href={`/player/${p.id}`} className="font-semibold hover:text-pitch">{p.name}</Link>
                        <span className="ml-1.5 text-xs text-ink-2">{p.team}{benchIds.has(p.id) ? ", bench" : ""}</span>
                        {owned.has(p.id) ? <span className="ml-1.5 font-bold text-pitch" title="In your squad" aria-label="in your squad">✓</span> : null}
                      </td>
                      <td className="py-1.5 text-right">{money(p.price)}</td>
                      <td className="py-1.5 text-right font-semibold">{p.total.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-4 text-sm text-ink-2">
                Two goalkeepers, five defenders, five midfielders and three forwards, at most three from a club. The total counts the best eleven
                each week with the captain doubled, so cheaper bench players leave more money for starters.
              </p>
            </div>
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
