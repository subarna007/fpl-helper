"use client";

import { useEffect, useMemo, useState } from "react";
import Shirt from "./Shirt";
import { SearchIcon } from "./Icons";
import { POS_SHORT } from "./NeedTeam";
import { money } from "./Fixture";

export type PlayerRow = {
  id: number; name: string; team: string; pos: number; price: number; next1: number; next5: number; form: number;
  points: number; ppg: number; minutes: number; starts: number; xg90: number; xa90: number; dc90: number; saves90: number; bonus90: number; own: number;
};

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Every player with his season stats and expected points; `rows` is null while loading. */
export function usePlayerRows() {
  const [rows, setRows] = useState<PlayerRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/players")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        if (live) setRows(j.players ?? []);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  return { rows, failed };
}

export default function PlayerSearch({
  rows, label, placeholder, onPick, exclude = [], pos, autoFocus = false,
}: {
  rows: PlayerRow[] | null;
  label: string;
  placeholder: string;
  onPick: (p: PlayerRow) => void;
  exclude?: number[];
  /** only offer players in this position */
  pos?: number;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const found = useMemo(() => {
    const s = plain(q.trim());
    if (!s || !rows) return [];
    return rows
      .filter((p) => (!pos || p.pos === pos) && !exclude.includes(p.id) && plain(`${p.name} ${p.team}`).includes(s))
      .sort((a, b) => b.next5 - a.next5)
      .slice(0, 7);
  }, [q, rows, exclude, pos]);
  const pick = (p: PlayerRow) => {
    onPick(p);
    setQ("");
  };

  return (
    <div className="relative">
      <label className="relative block">
        <span className="sr-only">{label}</span>
        <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-2" />
        <input
          value={q}
          autoFocus={autoFocus}
          autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && found[0]) pick(found[0]);
            if (e.key === "Escape") setQ("");
          }}
          placeholder={rows ? placeholder : "Loading players…"}
          className="w-full rounded-full border border-line bg-white py-3 pl-12 pr-4 text-[15px] shadow-sm outline-none transition placeholder:text-ink-2 focus:border-pitch focus:ring-4 focus:ring-pitch/15"
        />
      </label>
      {q.trim() && rows ? (
        <ul className="absolute z-20 mt-2 w-full overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
          {found.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => pick(p)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-turf">
                <Shirt team={p.team} gk={p.pos === 1} className="h-8 w-8 shrink-0" />
                <span className="min-w-0 flex-1 font-semibold">
                  {p.name} <span className="text-xs font-normal text-ink-2">{p.team} {POS_SHORT[p.pos]}, {money(p.price)}</span>
                </span>
                <span className="tabular text-sm font-semibold">{p.next1.toFixed(1)}</span>
              </button>
            </li>
          ))}
          {!found.length ? <li className="px-4 py-3 text-sm text-ink-2">No {pos ? `${POS_SHORT[pos]} ` : ""}player found with that name.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
