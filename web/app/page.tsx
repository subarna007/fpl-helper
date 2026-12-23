"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "./_components/AppShell";
import Pitch from "./_components/Pitch";
import Widgets from "./_components/Widgets";
import Card from "./_components/Card";
import Segmented from "./_components/Segmented";
import GameweekView from "./_components/GameweekView";
import MyTransfers from "./_components/MyTransfers";
import { money } from "./_components/Fixture";
import { useDashboard } from "./_state/DashboardContext";
import { ArrowIcon, InfoIcon, PlanIcon, SwapIcon, StarIcon } from "./_components/Icons";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-white px-4 py-3">
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="tabular mt-0.5 font-display text-2xl font-bold">{value}</div>
    </div>
  );
}

const nextSteps = [
  { href: "/plan", Icon: PlanIcon, title: "Plan the next gameweeks", text: "Who to sell, who to buy and how many points it gains you." },
  { href: "/transfers", Icon: SwapIcon, title: "Find upgrades", text: "Players worth bringing in, with the reasons." },
  { href: "/best-squad", Icon: StarIcon, title: "See the best squad", text: "A high-scoring 15 within £100m." },
];

/** The model's best XI for the coming gameweek, so the page shows something real before a team is entered. */
function BestThisWeek() {
  const [best, setBest] = useState<any>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/best-squad?horizon=1")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || !Array.isArray(j.xi) || j.xi.length === 0) throw new Error("no squad");
        if (live) setBest(j);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  if (failed) return null;
  if (!best) return <div className="skeleton h-[480px]" aria-label="Loading this week's best team" />;
  return (
    <section aria-label="Best team for the next gameweek" className="overflow-hidden rounded-2xl bg-white shadow-[0_24px_48px_-28px_rgba(14,26,43,0.45)]">
      <div className="flex items-baseline justify-between gap-3 px-5 py-4">
        <h2 className="font-display text-xl font-bold">The model’s £100m team for next gameweek</h2>
        <Link href="/best-squad" className="shrink-0 text-sm font-semibold text-pitch hover:underline">
          Full squad
        </Link>
      </div>
      <Pitch squad={best.xi.map((p: any) => ({ ...p, caption: `${money(p.price)}, ${p.next.toFixed(1)} pts` }))} captainId={best.captain?.id ?? null} showLegend={false} />
    </section>
  );
}

export default function Page() {
  const { entry, setEntry, savedEntry, teamQuery, data, loading, error, load } = useDashboard();
  const [tab, setTab] = useState<"live" | "next" | "squad">("live");

  // reopening a saved team
  if (!data && loading && savedEntry) {
    return (
      <AppShell>
        <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
          <div className="skeleton h-[520px]" />
          <div className="grid content-start gap-4">
            <div className="skeleton h-24" />
            <div className="skeleton h-72" />
          </div>
        </div>
      </AppShell>
    );
  }

  // entry screen
  if (!data) {
    return (
      <AppShell>
        <div className="grid items-center gap-10 py-2 lg:grid-cols-[1fr_1.05fr] lg:gap-14 lg:py-6">
          <div>
            <h1 className="font-display text-5xl font-bold leading-[0.95] sm:text-6xl">
              Who to captain,
              <br />
              who to sell.
            </h1>
            <p className="mt-4 max-w-lg text-lg text-ink-2">
              Enter your Fantasy Premier League team ID. You get live points, your best line-up for next
              gameweek, and the transfers that are worth making.
            </p>

            <form
              className="mt-7 max-w-lg"
              onSubmit={(e) => {
                e.preventDefault();
                load();
              }}
            >
              <label htmlFor="entry" className="text-sm font-semibold">
                Your team ID
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="entry"
                  value={entry}
                  onChange={(e) => setEntry(e.target.value.replace(/\D/g, ""))}
                  placeholder="for example 28935"
                  inputMode="numeric"
                  autoComplete="off"
                  className="tabular min-w-0 flex-1 rounded-xl border border-line bg-white px-4 py-3.5 text-lg outline-none transition placeholder:text-gray-400 focus:border-pitch focus:ring-4 focus:ring-pitch/15"
                />
                <button
                  type="submit"
                  disabled={!entry.trim() || loading}
                  className="flex items-center gap-2 rounded-xl bg-pitch px-5 font-semibold text-white transition hover:bg-pitch-dark disabled:opacity-50"
                >
                  {loading ? "Loading…" : "Show my team"}
                  {!loading && <ArrowIcon className="h-5 w-5" />}
                </button>
              </div>

              {error && (
                <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  {error}
                </div>
              )}

              <details className="mt-4 text-sm text-ink-2">
                <summary className="flex cursor-pointer items-center gap-2 font-medium text-ink hover:text-pitch">
                  <InfoIcon className="h-4 w-4" />
                  Where do I find my team ID?
                </summary>
                <p className="mt-2 pl-6">
                  Sign in at fantasy.premierleague.com and open the <b>Points</b> page. The number in the
                  address bar after <code className="rounded bg-white px-1">/entry/</code> is your team ID.
                </p>
              </details>
            </form>
          </div>

          <BestThisWeek />
        </div>
      </AppShell>
    );
  }

  const m = data.meta ?? {};
  const heading = m.teamName || `Team ${data.entry}`;

  return (
    <AppShell
      title={heading}
      subtitle={`${m.manager ? `${m.manager}, ` : ""}${
        tab === "next" ? `planning gameweek ${data.predictionGW ?? data.currentEvent + 1}` : `gameweek ${data.currentEvent}`
      }`}
      right={
        <Segmented
          label="View"
          value={tab}
          onChange={setTab}
          options={[
            { value: "live", label: "Points" },
            { value: "next", label: "Next GW" },
            { value: "squad", label: "Squad" },
          ]}
        />
      }
    >
      <MyTransfers onSaved={() => setTab("next")} />
      {tab !== "squad" ? (
        <GameweekView query={teamQuery} mode={tab} />
      ) : (
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="grid content-start gap-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Gameweek points" value={m.gwPoints ? String(m.gwPoints) : "–"} />
            <Stat label="Overall rank" value={m.overallRank ? Number(m.overallRank).toLocaleString() : "–"} />
            <Stat label="Team value" value={`£${(Number(m.teamValue ?? 0) / 10).toFixed(1)}m`} />
            <Stat label="In the bank" value={`£${(Number(m.bank ?? 0) / 10).toFixed(1)}m`} />
          </div>

          <Card className="overflow-hidden">
            <Pitch squad={data.squad} captainId={m.captain} viceCaptainId={m.viceCaptain} />
          </Card>
        </div>

        <div className="grid content-start gap-4">
          <Widgets currentEvent={data.predictionGW ?? data.currentEvent} captaincy={data.captaincy ?? []} />

          <Card>
            <div className="p-5">
              <div className="font-display text-lg font-bold">What next?</div>
              <div className="mt-3 grid gap-2">
                {nextSteps.map(({ href, Icon, title, text }) => (
                  <Link
                    key={href}
                    href={href}
                    className="group flex items-center gap-3 rounded-xl border border-line p-3 transition hover:border-pitch hover:bg-turf"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-turf text-pitch transition group-hover:bg-pitch group-hover:text-white">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{title}</span>
                      <span className="block text-sm text-ink-2">{text}</span>
                    </span>
                    <ArrowIcon className="h-4 w-4 shrink-0 text-ink-2 transition group-hover:translate-x-0.5 group-hover:text-pitch" />
                  </Link>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>
      )}
    </AppShell>
  );
}
