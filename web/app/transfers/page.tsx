"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import { RefreshIcon } from "../_components/Icons";
import { useDashboard } from "../_state/DashboardContext";

function posLabel(pos: number) {
  return pos === 2 ? "Defender" : pos === 3 ? "Midfielder" : "Forward";
}
function money(cost: number) {
  return `£${(cost / 10).toFixed(1)}m`;
}

export default function TransfersPage() {
  const { savedEntry } = useDashboard();
  const [horizon, setHorizon] = useState<3 | 5>(5);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    if (!savedEntry) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/transfers?entry=${encodeURIComponent(savedEntry)}&horizon=${horizon}`);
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
  }, [savedEntry, horizon]);

  return (
    <AppShell
      title="Transfers"
      subtitle="Upgrades ranked by how much they improve your best XI and captain over the coming gameweeks. The top move is the same one the Planner recommends."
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
            <Link href="/" className="font-semibold text-pitch hover:underline">Enter your team ID</Link> first to see transfer ideas.
          </div>
        </Card>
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
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs text-ink-2">
                          {i === 0 ? <span className="mr-1 rounded bg-pitch px-1.5 py-0.5 font-semibold text-white">Best move</span> : null}
                          {posLabel(s.pos)}
                        </div>
                        <div className="mt-1 text-lg font-bold">
                          <Link href={`/player/${s.out.id}`} className="hover:text-pitch">{s.out.name}</Link>
                          {" → "}
                          <Link href={`/player/${s.in.id}`} className="hover:text-pitch">{s.in.name}</Link>
                        </div>
                        <div className="mt-1 text-sm text-ink-2">
                          {money(s.out.price)} → {money(s.in.price)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="tabular font-display text-2xl font-bold text-pitch">+{s.gain.toFixed(1)}</div>
                        <div className="text-[11px] text-ink-2">pts over {data.horizon} GWs</div>
                      </div>
                    </div>
                    <ul className="mt-4 list-disc space-y-1 rounded-xl border bg-paper p-3 pl-7 text-xs leading-relaxed text-ink">
                      {s.reasons.map((r: string, k: number) => (
                        <li key={k}>{r}</li>
                      ))}
                    </ul>
                  </div>
                </Card>
              ))}
            </div>
          ) : data ? (
            <Card>
              <div className="p-5 text-sm text-ink-2">No affordable transfer improves your team over this period. Saving the transfer is likely best.</div>
            </Card>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
