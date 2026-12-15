"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import { SearchIcon } from "../_components/Icons";

const POS = ["", "GK", "DEF", "MID", "FWD"];

type Row = {
  id: number; name: string; team: string; pos: number; price: number; points: number; ppg: number; form: number;
  minutes: number; starts: number; goals: number; assists: number; cleanSheets: number; bonus: number;
  xg: number; xa: number; xg90: number; xa90: number; xgi90: number; dc90: number; saves90: number; bonus90: number;
  overperf: number; own: number; pen: number | null; corner: number | null; fk: number | null;
  status: string; news: string; next1: number; next5: number; value5: number;
};

type Col = { key: keyof Row; label: string; title: string; fmt?: (r: Row) => React.ReactNode; asc?: boolean };

const money = (c: number) => `£${(c / 10).toFixed(1)}`;
const COLS: Col[] = [
  { key: "price", label: "Price", title: "Price in £m", fmt: (r) => money(r.price) },
  { key: "next5", label: "Next 5", title: "Expected points over the next five gameweeks, from the model" },
  { key: "next1", label: "Next GW", title: "Expected points next gameweek" },
  { key: "value5", label: "Pts/£m", title: "Expected points over the next five per £1m of price" },
  { key: "points", label: "Pts", title: "Total points this season" },
  { key: "ppg", label: "PPG", title: "Points per game" },
  { key: "minutes", label: "Mins", title: "Minutes played" },
  { key: "goals", label: "G", title: "Goals" },
  { key: "assists", label: "A", title: "Assists" },
  { key: "xg90", label: "xG/90", title: "Expected goals per 90 minutes" },
  { key: "xa90", label: "xA/90", title: "Expected assists per 90 minutes" },
  { key: "xgi90", label: "xGI/90", title: "Expected goal involvements per 90 minutes" },
  { key: "overperf", label: "G+A − xGI", title: "Goals and assists minus expected: above 0 is scoring more than his chances, which often falls back" },
  { key: "dc90", label: "DC/90", title: "Defensive contributions per 90 (10 for a defender, 12 for others earns 2 points)" },
  { key: "bonus90", label: "Bonus/90", title: "Bonus points per 90" },
  { key: "own", label: "Own %", title: "Selected by this share of managers" },
];

function Duties({ r }: { r: Row }) {
  const tags: string[] = [];
  if (r.pen === 1) tags.push("Pens");
  else if (r.pen === 2) tags.push("Pens 2nd");
  if (r.corner === 1) tags.push("Corners");
  if (r.fk === 1) tags.push("FKs");
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <span key={t} className="rounded bg-turf px-1.5 py-0.5 text-[10px] font-semibold text-pitch">{t}</span>
      ))}
    </span>
  );
}

export default function PlayersPage() {
  const [q, setQ] = useState("");
  const [pos, setPos] = useState(0);
  const [view, setView] = useState<"table" | "cards">("table");
  const [sortKey, setSortKey] = useState<keyof Row>("next5");
  const [asc, setAsc] = useState(false);
  const [setPieces, setSetPieces] = useState(false);
  const [maxPrice, setMaxPrice] = useState(160);
  const [minMins, setMinMins] = useState(true);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [startGW, setStartGW] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        // the browser cannot call the FPL API directly (CORS), so go through our own route
        const r = await fetch("/api/players", { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json();
        setRows(j.players ?? []);
        setStartGW(j.startGW ?? null);
      } catch {
        setFailed(true);
      }
    })();
  }, []);

  const list = useMemo(() => {
    if (!rows) return [];
    const s = q.trim().toLowerCase();
    return rows
      .filter((p) => (pos ? p.pos === pos : true))
      .filter((p) => p.price <= maxPrice)
      .filter((p) => (setPieces ? p.pen === 1 || p.corner === 1 || p.fk === 1 : true))
      .filter((p) => (minMins && !s ? p.minutes >= 270 : true))
      .filter((p) => (s ? `${p.name} ${p.team}`.toLowerCase().includes(s) : true))
      .sort((a, b) => {
        const d = Number(a[sortKey]) - Number(b[sortKey]);
        return asc ? d : -d;
      })
      .slice(0, 100);
  }, [rows, q, pos, maxPrice, setPieces, minMins, sortKey, asc]);

  function sortBy(k: keyof Row) {
    if (k === sortKey) setAsc(!asc);
    else { setSortKey(k); setAsc(k === "price"); }
  }

  return (
    <AppShell
      title="Players"
      subtitle={`Compare every player: expected points from GW${startGW ?? "–"}, underlying stats per 90 and set-piece duties. Tap a column to sort.`}
      right={
        <Segmented
          label="View"
          value={view}
          onChange={setView}
          options={[
            { value: "table", label: "Table" },
            { value: "cards", label: "Cards" },
          ]}
        />
      }
    >
      <div className="mb-5 grid gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Search players</span>
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search players or clubs, e.g. Saka or ARS"
              className="w-full rounded-full border border-line bg-white py-3 pl-12 pr-4 text-[15px] shadow-sm outline-none transition placeholder:text-gray-400 focus:border-pitch focus:ring-4 focus:ring-pitch/15"
            />
          </label>
          <Segmented
            label="Position"
            value={pos}
            onChange={setPos}
            options={[
              { value: 0, label: "All" },
              { value: 1, label: "GK" },
              { value: 2, label: "DEF" },
              { value: 3, label: "MID" },
              { value: 4, label: "FWD" },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-ink-2">Max price</span>
            <input type="range" min={40} max={160} step={5} value={maxPrice} onChange={(e) => setMaxPrice(Number(e.target.value))} className="accent-[#127A45]" />
            <span className="tabular w-14 font-semibold">{money(maxPrice)}m</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={setPieces} onChange={(e) => setSetPieces(e.target.checked)} className="h-4 w-4 accent-[#127A45]" />
            First choice for penalties, corners or free kicks
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={minMins} onChange={(e) => setMinMins(e.target.checked)} className="h-4 w-4 accent-[#127A45]" />
            Hide players with under 270 minutes
          </label>
        </div>
      </div>

      {!rows && !failed ? (
        <div className="skeleton h-[560px]" />
      ) : failed ? (
        <Card>
          <div className="p-5 text-sm text-red-800">Could not load players from the FPL website. Try again in a few minutes.</div>
        </Card>
      ) : list.length === 0 ? (
        <Card>
          <div className="p-5 text-sm text-ink-2">No players match those filters.</div>
        </Card>
      ) : view === "cards" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => (
            <Link
              key={p.id}
              href={`/player/${p.id}`}
              className="group flex items-center gap-3 rounded-2xl border border-line bg-white p-3 transition hover:-translate-y-0.5 hover:border-pitch hover:shadow-md"
            >
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-turf font-display text-sm font-bold text-pitch transition group-hover:bg-pitch group-hover:text-white">
                {POS[p.pos]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="block truncate text-xs text-ink-2">
                  {p.team}, {money(p.price)}m, {p.next5} expected next 5
                </span>
              </span>
              <span className="text-right">
                <span className="tabular block font-display text-2xl font-bold leading-none">{p.points}</span>
                <span className="text-[11px] text-ink-2">pts</span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[1150px] text-sm">
              <thead className="sticky top-0 z-10 border-b border-line bg-paper text-xs text-ink-2">
                <tr>
                  <th className="sticky left-0 bg-paper px-3 py-2 text-left font-semibold">Player</th>
                  <th className="px-2 py-2 text-left font-semibold">Duties</th>
                  {COLS.map((c) => (
                    <th key={c.key} className="px-2 py-2 text-right font-semibold" title={c.title}>
                      <button type="button" onClick={() => sortBy(c.key)} className={`whitespace-nowrap hover:text-ink ${sortKey === c.key ? "text-pitch" : ""}`}>
                        {c.label}
                        {sortKey === c.key ? (asc ? " ▲" : " ▼") : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="border-b border-line hover:bg-turf/50">
                    <td className="sticky left-0 bg-white px-3 py-2">
                      <Link href={`/player/${p.id}`} className="font-semibold hover:text-pitch">{p.name}</Link>
                      <div className="text-[11px] text-ink-2">
                        {POS[p.pos]} {p.team}
                        {p.status !== "a" && p.news ? <span className="ml-1 text-[#B42318]" title={p.news}>⚠ {p.news.slice(0, 28)}</span> : null}
                      </div>
                    </td>
                    <td className="px-2"><Duties r={p} /></td>
                    {COLS.map((c) => (
                      <td key={c.key} className={`tabular px-2 text-right ${sortKey === c.key ? "font-semibold" : ""}`}>
                        {c.fmt ? c.fmt(p) : c.key === "overperf" && p.overperf > 0 ? `+${p.overperf}` : String(p[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <p className="mt-4 text-xs text-ink-2">Showing up to 100 players. Expected points come from the same model as the Next GW and Planner pages.</p>
    </AppShell>
  );
}
