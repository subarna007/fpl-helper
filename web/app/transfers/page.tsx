"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import { TeamNote } from "../_components/MyTransfers";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import Shirt from "../_components/Shirt";
import NeedTeam from "../_components/NeedTeam";
import { MoveCompare } from "../_components/Move";
import { money } from "../_components/Fixture";
import { RefreshIcon } from "../_components/Icons";
import { useDashboard } from "../_state/DashboardContext";

function Market({ title, list, sign }: { title: string; list: any[]; sign: "+" | "−" }) {
  return (
    <Card>
      <div className="p-5">
        <h3 className="font-display text-lg font-bold">{title}</h3>
        <ul className="mt-2 divide-y divide-line">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
              <Shirt team={p.team} gk={p.pos === 1} className="h-8 w-8 shrink-0" />
              <span className="min-w-0 flex-1">
                <Link href={`/player/${p.id}`} className="font-semibold hover:text-pitch">{p.name}</Link>
                {p.mine ? <span className="ml-2 rounded bg-turf px-1.5 text-xs font-semibold text-pitch">Yours</span> : null}
                <span className="tabular block text-xs text-ink-2">
                  {money(p.price)}
                  {p.change ? `, price ${p.change > 0 ? "up" : "down"} £${(Math.abs(p.change) / 10).toFixed(1)}m this week` : ""}, {p.next.toFixed(1)} pts expected
                </span>
              </span>
              <span className="tabular font-semibold">{sign}{p.count.toLocaleString()}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

export default function TransfersPage() {
  const { savedEntry, teamQuery } = useDashboard();
  const [horizon, setHorizon] = useState<3 | 5>(5);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    if (!savedEntry) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/transfers?${teamQuery}&horizon=${horizon}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Could not load transfers for that team.");
      setData(j);
    } catch (e: any) {
      setErr(e?.message ?? "Something went wrong");
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamQuery, savedEntry, horizon]);

  return (
    <AppShell
      title="Transfers"
      subtitle="Upgrades ranked by how much they improve your best XI and captain over the coming gameweeks. The top one is the Planner’s one-transfer option."
      right={
        <Segmented
          label="Gameweeks to look ahead"
          value={horizon}
          onChange={(v) => setHorizon(v)}
          options={[
            { value: 3, label: "Next 3 GWs" },
            { value: 5, label: "Next 5 GWs" },
          ]}
        />
      }
    >
      <TeamNote />
      {!savedEntry ? (
        <NeedTeam what="Transfer ideas depend on the players and money you have." />
      ) : (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
            <span>
              {data ? `From gameweek ${data.startGW}, money in the bank ${money(data.bank)}` : loading ? "Calculating…" : ""}
            </span>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 font-semibold transition hover:border-pitch hover:text-pitch disabled:opacity-50"
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
          {err ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{err}</div>
          ) : null}

          {loading && !data ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="skeleton h-48" />
              <div className="skeleton h-48" />
            </div>
          ) : data?.suggestions?.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {data.suggestions.map((s: any, i: number) => (
                <Card key={`${s.out.id}-${s.in.id}`}>
                  <div className="p-5">
                    <div className="mb-4 flex items-center justify-between gap-3 border-b border-line pb-3">
                      <span className="text-sm text-ink-2">
                        {i === 0 ? <b className="text-pitch">Best move. </b> : null}
                        Leaves {money(s.bankAfter)} in the bank
                      </span>
                      <span className="text-right text-sm text-ink-2">
                        <span className="tabular font-display text-2xl font-bold text-pitch">+{s.gain.toFixed(1)}</span> pts for your team
                      </span>
                    </div>
                    <MoveCompare out={s.out} into={s.in} reasons={s.reasons} />
                    <Link href={`/compare?ids=${s.out.id},${s.in.id}`} className="mt-4 inline-block text-sm font-semibold text-pitch hover:underline">
                      Compare these two in full
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          ) : data ? (
            <Card>
              <div className="p-5 text-sm text-ink-2">No affordable transfer improves your team over this period. Saving the transfer is likely best.</div>
            </Card>
          ) : null}
          {data?.market?.bought?.length ? (
            <section className="mt-4">
              <h2 className="font-display text-2xl font-bold">What other managers are doing</h2>
              <p className="mt-1 text-sm text-ink-2">Transfers across the whole game this gameweek. Heavily bought players tend to rise in price, heavily sold ones to fall.</p>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <Market title="Most bought" list={data.market.bought} sign="+" />
                <Market title="Most sold" list={data.market.sold} sign="−" />
              </div>
            </section>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
