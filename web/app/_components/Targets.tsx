"use client";

import { useState } from "react";
import Link from "next/link";
import Card from "./Card";
import Shirt from "./Shirt";
import { diffClass, money, signed } from "./Fixture";
import { POS_SHORT } from "./NeedTeam";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "1", label: "GK" },
  { value: "2", label: "DEF" },
  { value: "3", label: "MID" },
  { value: "4", label: "FWD" },
  { value: "form", label: "In form" },
  { value: "cheap", label: "£5.5m or less" },
  { value: "diff", label: "Under 10% owned" },
];

/** The players with the highest expected points next gameweek that are not in the squad. */
export default function Targets({ list, gwName }: { list: any[]; gwName: string }) {
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<number | null>(null);
  const shown = list
    .filter((p) => (filter === "all" || filter === "form" ? true : filter === "diff" ? p.own < 10 : filter === "cheap" ? p.price <= 55 : p.pos === Number(filter)))
    .sort((a, b) => (filter === "form" ? b.form - a.form : b.projected - a.projected))
    .slice(0, 8);
  const top = Math.max(1, ...list.map((p) => p.projected));

  return (
    <Card>
      <div className="p-5">
        <h2 className="font-display text-xl font-bold">Best players you don’t have</h2>
        <p className="mt-1 text-sm text-ink-2">
          Highest expected points for {gwName} outside your squad, and what you gain by swapping them for your weakest player in that position.
        </p>
        <div role="group" aria-label="Filter players" className="mt-3 flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => { setFilter(f.value); setOpen(null); }}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                filter === f.value ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filter === "form" ? (
          <p className="mt-3 text-sm text-ink-2">
            Most points per match over the last 30 days. Form fades: players who have been averaging over 5 score between 4 and 5 in the next match on average, which is why the expected points are lower.
          </p>
        ) : null}

        <ul className="mt-3 divide-y divide-line">
          {shown.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                aria-expanded={open === p.id}
                onClick={() => setOpen(open === p.id ? null : p.id)}
                className="grid w-full grid-cols-[36px_1fr_auto] items-center gap-x-3 py-2.5 text-left sm:grid-cols-[36px_minmax(0,1.2fr)_minmax(0,1fr)_110px]"
              >
                <Shirt team={p.teamShort} gk={p.pos === 1} className="h-9 w-9" />
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-semibold">{p.name}</span>
                    {p.fixtures.slice(0, 2).map((f: any, i: number) => (
                      <span key={i} className={`shrink-0 rounded px-1.5 text-[11px] font-semibold ${diffClass(f.difficulty)}`}>
                        {f.oppShort} ({f.isHome ? "H" : "A"})
                      </span>
                    ))}
                    {p.chance !== null && p.chance < 100 ? (
                      <span className="shrink-0 rounded bg-gold px-1.5 text-[11px] font-bold">{p.chance}%</span>
                    ) : null}
                  </span>
                  <span className="tabular block truncate text-xs text-ink-2">
                    {p.teamShort} {POS_SHORT[p.pos]}, {money(p.price)}, {p.own}% own him{filter === "form" ? `, form ${p.form.toFixed(1)}` : ""}
                  </span>
                </span>
                <span className="col-start-2 row-start-2 min-w-0 text-xs text-ink-2 sm:col-start-3 sm:row-start-1">
                  {p.swap ? (
                    p.swap.gain > 0 ? (
                      <><b className="tabular text-pitch">{signed(p.swap.gain)}</b> instead of {p.swap.name}</>
                    ) : (
                      <>No better than {p.swap.name}</>
                    )
                  ) : p.short ? (
                    <>{money(p.short)} too expensive</>
                  ) : (
                    <>You have three from {p.teamShort}</>
                  )}
                </span>
                <span className="col-start-3 row-start-1 flex items-center justify-end gap-2 sm:col-start-4">
                  <span className="hidden h-2 w-14 overflow-hidden rounded-full bg-paper sm:block">
                    <span className="block h-full rounded-full bg-pitch" style={{ width: `${(p.projected / top) * 100}%` }} />
                  </span>
                  <span className="tabular w-9 text-right font-display text-xl font-bold">{p.projected.toFixed(1)}</span>
                </span>
              </button>
              {open === p.id ? (
                <div className="mb-3 rounded-xl bg-paper p-4 text-sm">
                  <ul className="grid list-disc gap-1 pl-4 leading-snug">
                    {p.reasons.map((r: string) => <li key={r}>{r}</li>)}
                  </ul>
                  <div className="mt-3 flex gap-4 font-semibold text-pitch">
                    <Link href={`/player/${p.id}`} className="hover:underline">Player page</Link>
                    <Link href={`/compare?ids=${[p.id, p.swap?.id].filter(Boolean).join(",")}`} className="hover:underline">
                      {p.swap ? `Compare with ${p.swap.name}` : "Compare"}
                    </Link>
                    <Link href="/plan" className="hover:underline">Plan a transfer</Link>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        {!shown.length ? <p className="py-4 text-sm text-ink-2">Nobody matches this filter.</p> : null}
      </div>
    </Card>
  );
}
