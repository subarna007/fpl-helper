"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import { useDashboard } from "../_state/DashboardContext";

type Plan = {
  label: string;
  hits: number;
  netGain: number;
  transfers: {
    out: { id: number; name: string; pos: number; cost: number; selling?: number };
    in: { id: number; name: string; pos: number; cost: number };
  }[];
  why: string[];
  byGW: {
    gw: number;
    total: number;
    xiPoints: number;
    benchPoints: number;
    captain: { id: number; name: string; pts: number } | null;
    xi: { id: number; name: string; team: string; pos: number; pts: number; fixture: any }[];
    bench: { id: number; name: string; team: string; pos: number; pts: number; fixture: any }[];
  }[];
};

function posLabel(pos: number) {
  if (pos === 1) return "GK";
  if (pos === 2) return "DEF";
  if (pos === 3) return "MID";
  return "FWD";
}

function money(cost: number) {
  return `£${(cost / 10).toFixed(1)}m`;
}

function RecBadge({ rec }: { rec: string }) {
  const cls =
    rec === "roll"
      ? "bg-green-50 border-green-200 text-green-800"
      : rec === "use_transfer"
      ? "bg-blue-50 border-blue-200 text-blue-800"
      : "bg-red-50 border-red-200 text-red-800";

  const label =
    rec === "roll" ? "SAVE TRANSFER"
    : rec === "use_transfer" ? "USE 1 TRANSFER"
    : "TAKE -4 HIT";

  return <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${cls}`}>{label}</span>;
}

export default function PlanPage() {
  const { savedEntry } = useDashboard();
  const [horizon, setHorizon] = useState<3 | 5>(5);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const [openPlan, setOpenPlan] = useState<number>(0);

  async function load() {
    if (!savedEntry) return;
    setLoading(true);
    setErr(null);
    setData(null);
    setOpenPlan(0);
    try {
      const res = await fetch(`/api/plan?entry=${encodeURIComponent(savedEntry)}&horizon=${horizon}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not make plans for that team.");
      setData(json);
    } catch (e: any) {
      setErr(e?.message ?? "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedEntry, horizon]);

  const plans: Plan[] = useMemo(() => data?.plans ?? [], [data]);
  const active = plans[openPlan] ?? null;

  return (
    <AppShell
      title="Planner"
      subtitle="Save your transfer, make one, or take a -4 hit: each plan is scored by your best XI and captain over the next gameweeks."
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
      {!savedEntry ? (
        <Card>
          <div className="p-5 text-sm text-ink-2">
            <Link href="/" className="font-semibold text-pitch hover:underline">Enter your team ID</Link> first to make plans.
          </div>
        </Card>
      ) : null}
      {err ? (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{err}</div>
      ) : null}
      {loading ? (
        <div className="grid gap-5 lg:grid-cols-[420px_1fr]">
          <div className="skeleton h-72" />
          <div className="skeleton h-72" />
        </div>
      ) : null}
      {data && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <RecBadge rec={data.recommendation} />
              <span className="text-sm font-semibold text-ink">{data.reason}</span>
            </div>
            <div className="text-xs text-ink-2">
              {data.modelNote} Money in the bank: £{(data.bank / 10).toFixed(1)}m.
            </div>
          </div>
        </div>
      )}

      {data ? (
      <div className="grid gap-5 lg:grid-cols-[420px_1fr]">
        {/* Left: Plan cards */}
        <div className="grid gap-4">
          {plans.map((p, idx) => (
            <Card key={idx}>
              <button
                onClick={() => setOpenPlan(idx)}
                className="w-full text-left p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">{p.label}</div>
                    <div className="mt-1 text-xs text-ink-2">
                      Hits: {p.hits === 0 ? "0" : `-${p.hits}`} • Net gain:{" "}
                      <span className="font-semibold">
                        {p.netGain > 0 ? `+${p.netGain}` : p.netGain}
                      </span>
                    </div>
                  </div>

                  <span
                    className={[
                      "rounded-full border px-2 py-0.5 text-xs font-semibold",
                      idx === openPlan
                        ? "bg-ink text-white border-ink"
                        : "bg-paper text-ink-2 border-line",
                    ].join(" ")}
                  >
                    {idx === openPlan ? "Viewing" : "View"}
                  </span>
                </div>

                <div className="mt-4 space-y-2">
                  {p.transfers.length === 0 ? (
                    <div className="rounded-xl border bg-paper p-3 text-sm text-ink-2">
                      Save the transfer
                    </div>
                  ) : (
                    p.transfers.map((t, i) => (
                      <div key={i} className="rounded-xl border bg-white p-3">
                        <div className="text-xs text-ink-2">Transfer {i + 1}</div>
                        <div className="mt-1 text-sm font-semibold">
                          {t.out.name} → {t.in.name}
                        </div>
                        <div className="mt-1 text-xs text-ink-2">
                          {posLabel(t.out.pos)} • {money(t.out.cost)} → {money(t.in.cost)}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="mt-4 rounded-xl border bg-paper p-3">
                  <div className="text-xs font-semibold text-ink-2">Why</div>
                  <ul className="mt-2 space-y-1 text-xs text-ink-2 list-disc pl-4">
                    {p.why.slice(0, 5).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              </button>
            </Card>
          ))}
        </div>

        {/* Right: GW table + XI */}
        <div className="grid gap-4">
          <Card>
            <div className="p-5">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">GW-by-GW Projection</div>
                  <div className="mt-1 text-xs text-ink-2">
                    Best XI + Captain each GW (bench shown separately)
                  </div>
                </div>
                {active && (
                  <div className="text-xs text-ink-2">
                    Total (horizon):{" "}
                    <span className="font-semibold">
                      {active.byGW.reduce((s, g) => s + g.total, 0).toFixed(1)}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-paper text-xs text-ink-2">
                    <tr className="text-left">
                      <th className="px-4 py-3">GW</th>
                      <th className="px-4 py-3">Captain</th>
                      <th className="px-4 py-3">XI</th>
                      <th className="px-4 py-3">Bench</th>
                      <th className="px-4 py-3">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {!active && (
                      <tr>
                        <td colSpan={5} className="px-4 py-4 text-ink-2">
                          Choose a plan to view projections.
                        </td>
                      </tr>
                    )}

                    {active?.byGW.map((g) => (
                      <tr key={g.gw} className="hover:bg-turf">
                        <td className="px-4 py-3 font-semibold">GW {g.gw}</td>
                        <td className="px-4 py-3">
                          {g.captain ? (
                            <span className="font-medium">{g.captain.name}</span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">{g.xiPoints.toFixed(1)}</td>
                        <td className="px-4 py-3">{g.benchPoints.toFixed(1)}</td>
                        <td className="px-4 py-3 font-semibold">{g.total.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>

          <Card>
            <div className="p-5">
              <div className="text-sm font-semibold">Best XI (next GW)</div>
              <div className="mt-1 text-xs text-ink-2">
                Snapshot of the first GW in your horizon for the selected plan.
              </div>

              {active?.byGW?.[0] ? (
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <div>
                    <div className="text-xs font-semibold text-ink-2">Starting XI</div>
                    <div className="mt-2 space-y-2">
                      {active.byGW[0].xi.map((p) => (
                        <div key={p.id} className="flex items-center justify-between rounded-xl border p-3">
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {p.name}{" "}
                              {active.byGW[0].captain?.id === p.id ? (
                                <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-[10px] text-white">C</span>
                              ) : null}
                            </div>
                            <div className="mt-1 text-xs text-ink-2">
                              {p.team} • {posLabel(p.pos)} • {p.fixture ? `${p.fixture.ha} ${p.fixture.opp} (D${p.fixture.difficulty})` : "No fixture"}
                            </div>
                          </div>
                          <div className="text-sm font-semibold">{p.pts.toFixed(1)}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-ink-2">Bench</div>
                    <div className="mt-2 space-y-2">
                      {active.byGW[0].bench.map((p) => (
                        <div key={p.id} className="flex items-center justify-between rounded-xl border p-3">
                          <div className="min-w-0">
                            <div className="font-medium truncate">{p.name}</div>
                            <div className="mt-1 text-xs text-ink-2">
                              {p.team} • {posLabel(p.pos)} • {p.fixture ? `${p.fixture.ha} ${p.fixture.opp} (D${p.fixture.difficulty})` : "No fixture"}
                            </div>
                          </div>
                          <div className="text-sm font-semibold">{p.pts.toFixed(1)}</div>
                        </div>
                      ))}
                    </div>

                  </div>
                </div>
              ) : (
                <div className="mt-4 text-sm text-ink-2">Generate plans to see the XI.</div>
              )}
            </div>
          </Card>
        </div>
      </div>
      ) : null}
    </AppShell>
  );
}
