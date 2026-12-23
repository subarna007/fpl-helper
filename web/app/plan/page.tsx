"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import { TeamNote } from "../_components/MyTransfers";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import Pitch from "../_components/Pitch";
import NeedTeam from "../_components/NeedTeam";
import { MoveCompare, type Reason } from "../_components/Move";
import { DifficultyKey, diffClass, fxList, money, signed, type Fx, type Run } from "../_components/Fixture";
import { useDashboard } from "../_state/DashboardContext";

type P = { id: number; name: string; teamShort: string; pos: number; pts: number; fixtures: Fx[] };
type Week = {
  gw: number; total: number; before: number;
  captain: { id: number; name: string; pts: number } | null; vice: { id: number } | null;
  xi: P[]; bench: P[];
};
type Option = {
  key: string; title: string; hit: number; gain: number; net: number; nextNet: number; total: number; bankAfter: number;
  transfers: { out: Run; in: Run; reasons: Reason[] }[];
  weeks: Week[];
};
type Plan = {
  startGW: number; horizon: number; deadline: string | null; bank: number; freeTransfers: number;
  recommended: string; reason: string; options: Option[]; others: Option[];
  doubts: { id: number; name: string; news: string; chance: number | null }[];
};

const gws = (n: number) => (n === 1 ? "next gameweek" : `the next ${n} gameweeks`);
const moveText = (o: Option) => o.transfers.map((t) => `${t.out.name} to ${t.in.name}`).join(", ");

function headline(o: Option) {
  if (!o.transfers.length) return o.title === "Save the transfer" ? "Save your transfer this week" : "No transfer needed this week";
  return o.transfers.map((t) => `Sell ${t.out.name}, buy ${t.in.name}`).join(". ");
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-white/70">{label}</div>
      <div className="tabular font-display text-2xl font-bold leading-tight">{value}</div>
    </div>
  );
}

export default function PlanPage() {
  const { savedEntry, teamQuery } = useDashboard();
  const [horizon, setHorizon] = useState<3 | 5>(5);
  const [data, setData] = useState<Plan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [week, setWeek] = useState(0);

  useEffect(() => {
    if (!savedEntry) return;
    let live = true;
    setData(null);
    setErr(null);
    setPicked(null);
    setWeek(0);
    fetch(`/api/plan?${teamQuery}&horizon=${horizon}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? "Could not make plans for that team.");
        if (live) setData(j);
      })
      .catch((e) => live && setErr(e?.message ?? "Something went wrong"));
    return () => {
      live = false;
    };
  }, [teamQuery, savedEntry, horizon]);

  const all = data ? [...data.options, ...data.others] : [];
  const rec = data?.options.find((o) => o.key === data.recommended) ?? null;
  const active = all.find((o) => o.key === picked) ?? rec;

  function choose(key: string, scroll = false) {
    setPicked(key);
    if (scroll) document.getElementById("detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <AppShell
      title="Planner"
      subtitle="Who to sell, who to buy, and how many points it is worth."
      right={
        <Segmented
          label="Gameweeks to look ahead"
          value={horizon}
          onChange={setHorizon}
          options={[
            { value: 3, label: "Next 3 GWs" },
            { value: 5, label: "Next 5 GWs" },
          ]}
        />
      }
    >
      <TeamNote />
      {!savedEntry ? <NeedTeam what="The planner needs your squad to work out which transfers help you." /> : null}
      {err ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{err}</div> : null}
      {savedEntry && !data && !err ? (
        <div className="grid gap-5" aria-label="Working out your best moves">
          <div className="skeleton h-44" />
          <div className="grid gap-3 sm:grid-cols-3"><div className="skeleton h-32" /><div className="skeleton h-32" /><div className="skeleton h-32" /></div>
          <div className="skeleton h-80" />
        </div>
      ) : null}

      {data && rec && active ? (
        <div className="grid gap-6">
          {/* the answer first */}
          <section className="rounded-2xl bg-pitch p-5 text-white sm:p-7">
            <div className="text-sm text-white/80">Our advice for gameweek {data.startGW}</div>
            <h2 className="mt-1 max-w-3xl font-display text-3xl font-bold leading-tight sm:text-4xl">{headline(rec)}</h2>
            <p className="mt-2 max-w-2xl text-white/90">{data.reason}</p>
            <div className="mt-5 flex flex-wrap gap-x-10 gap-y-4 border-t border-white/20 pt-4">
              {rec.transfers.length ? (
                <>
                  <Fact label={`Gain over ${gws(data.horizon)}`} value={`${signed(rec.net)} pts`} />
                  <Fact label={`Gain in GW${data.startGW}`} value={`${signed(rec.nextNet)} pts`} />
                </>
              ) : null}
              <Fact label="Free transfers" value={data.freeTransfers} />
              <Fact
                label="In the bank"
                value={rec.transfers.length ? `${money(data.bank)} → ${money(rec.bankAfter)}` : money(data.bank)}
              />
              {data.deadline ? (
                <Fact
                  label="Deadline"
                  value={new Date(data.deadline).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                />
              ) : null}
            </div>
          </section>

          {data.doubts.length ? (
            <div className="rounded-xl border border-gold/50 bg-gold/10 px-4 py-3 text-sm">
              <b>Doubts in your squad:</b>{" "}
              {data.doubts.map((d, i) => (
                <span key={d.id}>
                  {i ? "; " : ""}
                  <Link href={`/player/${d.id}`} className="font-semibold hover:underline">{d.name}</Link>
                  {` (${d.news})`}
                </span>
              ))}
            </div>
          ) : null}

          {/* the choices */}
          <section>
            <h2 className="font-display text-2xl font-bold">Compare your options</h2>
            <p className="mt-1 text-sm text-ink-2">Extra points over {gws(data.horizon)} compared with keeping your squad. Tap one to see it below.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {data.options.map((o) => {
                const on = active.key === o.key;
                return (
                  <button
                    key={o.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => choose(o.key)}
                    className={`flex flex-col rounded-2xl border-2 bg-white p-4 text-left transition ${on ? "border-pitch" : "border-line hover:border-ink-2"}`}
                  >
                    <span className="flex w-full items-start justify-between gap-2">
                      <span className="font-semibold">{o.title}</span>
                      {o.key === data.recommended ? (
                        <span className="rounded-full bg-turf px-2 py-0.5 text-xs font-semibold text-pitch">Advised</span>
                      ) : null}
                    </span>
                    <span className={`tabular mt-1 font-display text-4xl font-bold leading-none ${o.net > 0 ? "text-pitch" : o.net < 0 ? "text-[#B42318]" : ""}`}>
                      {signed(o.net)}
                    </span>
                    <span className="mt-2 text-sm text-ink-2">
                      {o.transfers.length ? moveText(o) : data.freeTransfers >= 5 ? "Same squad, but 5 free transfers is the most you can save" : data.freeTransfers === 0 ? "Same squad, no points spent" : "Same squad, one more free transfer next week"}
                    </span>
                    {o.transfers.length ? (
                      <span className="mt-auto pt-2 text-xs text-ink-2">
                        {o.hit ? `${signed(o.gain)} from the moves, minus ${o.hit} for the extra transfer` : `Uses ${o.transfers.length} free transfer${o.transfers.length > 1 ? "s" : ""}, no points cost`}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>

          {/* the chosen option in detail */}
          <section id="detail" className="grid scroll-mt-20 gap-5 lg:grid-cols-[1.15fr_1fr]">
            {active.transfers.length ? (
            <div className="grid min-w-0 content-start gap-5">
                <Card>
                  <div className="grid gap-8 p-5">
                    {active.transfers.map((t) => (
                      <MoveCompare key={`${t.out.id}-${t.in.id}`} out={t.out} into={t.in} reasons={t.reasons} />
                    ))}
                    <DifficultyKey />
                  </div>
                </Card>
            </div>
            ) : null}

            <div className={`grid min-w-0 content-start items-start gap-5 ${active.transfers.length ? "" : "lg:col-span-2 lg:grid-cols-[1.15fr_1fr]"}`}>
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
                <h3 className="font-display text-lg font-bold">{active.transfers.length ? "Your team after" : "Your best team"}</h3>
                <div role="group" aria-label="Gameweek shown" className="flex gap-1">
                  {active.weeks.map((w, i) => (
                    <button
                      key={w.gw}
                      type="button"
                      aria-pressed={i === week}
                      onClick={() => setWeek(i)}
                      className={`tabular rounded-full px-2.5 py-1 text-xs font-semibold transition ${i === week ? "bg-ink text-white" : "text-ink-2 hover:bg-paper"}`}
                    >
                      GW{w.gw}
                    </button>
                  ))}
                </div>
              </div>
              {(() => {
                const w = active.weeks[Math.min(week, active.weeks.length - 1)];
                const fresh = new Set(active.transfers.map((t) => t.in.id));
                return (
                  <Pitch
                    squad={[...w.xi, ...w.bench].map((p) => ({
                      ...p,
                      isNew: fresh.has(p.id),
                      caption: `${p.fixtures.length > 1 ? p.fixtures.map((f) => f.opp).join("+") : fxList(p.fixtures)} ${p.pts.toFixed(1)}`,
                      captionClass: p.fixtures.length ? diffClass(p.fixtures[0].difficulty) : "bg-white text-ink-2",
                    }))}
                    captainId={w.captain?.id}
                    viceCaptainId={w.vice?.id}
                    showLegend={false}
                  />
                );
              })()}
            </Card>
              <Card>
                <div className="p-5">
                  <h3 className="font-display text-lg font-bold">
                    {active.transfers.length ? "What it does to your team’s points" : "Your team’s expected points"}
                  </h3>
                  <p className="mt-1 text-sm text-ink-2">Your best eleven each week, with the captain’s points doubled.</p>
                  <table className="tabular mt-3 w-full text-sm">
                    <thead className="text-xs text-ink-2">
                      <tr className="border-b border-line">
                        <th className="py-2 text-left font-medium">Gameweek</th>
                        <th className="py-2 text-left font-medium">Captain</th>
                        {active.transfers.length ? (
                          <><th className="py-2 text-right font-medium">Now</th><th className="py-2 text-right font-medium">After</th><th className="py-2 text-right font-medium">Gain</th></>
                        ) : <th className="py-2 text-right font-medium">Points</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {active.weeks.map((w) => (
                        <tr key={w.gw} className="border-b border-line">
                          <td className="py-2 font-semibold">GW{w.gw}</td>
                          <td className="py-2">{w.captain?.name ?? "–"}</td>
                          {active.transfers.length ? <td className="py-2 text-right text-ink-2">{w.before.toFixed(1)}</td> : null}
                          <td className="py-2 text-right font-semibold">{w.total.toFixed(1)}</td>
                          {active.transfers.length ? (
                            <td className={`py-2 text-right font-semibold ${w.total - w.before >= 0.05 ? "text-pitch" : w.total - w.before <= -0.05 ? "text-[#B42318]" : "text-ink-2"}`}>{signed(w.total - w.before)}</td>
                          ) : null}
                        </tr>
                      ))}
                      {active.hit ? (
                        <tr className="border-b border-line">
                          <td colSpan={4} className="py-2">Cost of the extra transfer</td>
                          <td className="py-2 text-right font-semibold text-[#B42318]">−{active.hit}.0</td>
                        </tr>
                      ) : null}
                      <tr className="font-semibold">
                        <td className="py-2.5" colSpan={active.transfers.length ? 3 : 2}>Total</td>
                        <td className="py-2.5 text-right">{active.total.toFixed(1)}</td>
                        {active.transfers.length ? <td className={`py-2.5 text-right ${active.net >= 0 ? "text-pitch" : "text-[#B42318]"}`}>{signed(active.net)}</td> : null}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          </section>

          {data.others.length ? (
            <section>
              <h2 className="font-display text-2xl font-bold">Other single transfers to consider</h2>
              <Card className="mt-3">
                <ul className="divide-y divide-line px-5 py-1">
                  {data.others.map((o) => {
                    const t = o.transfers[0];
                    return (
                      <li key={o.key}>
                        <button
                          type="button"
                          aria-pressed={active.key === o.key}
                          onClick={() => choose(o.key, true)}
                          className="group grid w-full grid-cols-[1fr_auto] items-center gap-x-4 py-3 text-left"
                        >
                          <span className="min-w-0">
                            <span className="block font-semibold group-hover:text-pitch">Sell {t.out.name}, buy {t.in.name}</span>
                            <span className="tabular block text-sm text-ink-2">
                              {t.in.team}, {money(t.in.price)}. Leaves {money(o.bankAfter)} in the bank.
                              {active.key === o.key ? " Shown above." : ""}
                            </span>
                          </span>
                          <span className="tabular font-display text-2xl font-bold text-pitch">{signed(o.net)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ) : null}

          <p className="text-sm text-ink-2">
            Free transfers are worked out from your public history, so transfers you have already made for this gameweek are not
            included. Prices use each player’s current price; your real selling price can be a little lower if he has risen since you
            bought him. The numbers are estimates: a gain under 2 points is within the normal error.
          </p>
        </div>
      ) : null}
    </AppShell>
  );
}
