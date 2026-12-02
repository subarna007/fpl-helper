"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import { useDashboard } from "../_state/DashboardContext";

type Fx = { opp: string; home: boolean; goalsFor: number; goalsAgainst: number; cleanSheet: number; official: number; kickoff: string | null };
type Cell = { gw: number; fixtures: Fx[] };
type Team = { id: number; short: string; name: string; cells: Cell[] };
type Mode = "attack" | "defence" | "official";

// 1 = easiest, 5 = hardest
function rate(f: Fx, mode: Mode) {
  if (mode === "official") return f.official;
  if (mode === "attack") {
    const g = f.goalsFor;
    return g >= 1.9 ? 1 : g >= 1.55 ? 2 : g >= 1.25 ? 3 : g >= 1.0 ? 4 : 5;
  }
  const c = f.cleanSheet;
  return c >= 0.42 ? 1 : c >= 0.33 ? 2 : c >= 0.25 ? 3 : c >= 0.18 ? 4 : 5;
}
// how good a gameweek is for the mode; a blank scores 0 and a double counts both matches
function value(cell: Cell, mode: Mode) {
  return cell.fixtures.reduce(
    (s, f) => s + (mode === "attack" ? f.goalsFor : mode === "defence" ? f.cleanSheet : (6 - f.official) / 4),
    0
  );
}
const RATE_CLASS: Record<number, string> = {
  1: "bg-[#0B7A3E] text-white",
  2: "bg-[#01FC7A] text-[#0E1A2B]",
  3: "bg-[#E7E7E7] text-[#0E1A2B]",
  4: "bg-[#FF1751] text-white",
  5: "bg-[#80072D] text-white",
};
const RATE_LABEL = ["", "very easy", "easy", "medium", "hard", "very hard"];

function cellTitle(f: Fx) {
  return `${f.home ? "Home" : "Away"} vs ${f.opp}: expected to score ${f.goalsFor.toFixed(1)}, concede ${f.goalsAgainst.toFixed(1)}, clean sheet ${Math.round(f.cleanSheet * 100)}%. FPL rating ${f.official}.`;
}

function FixtureCell({ cell, mode }: { cell: Cell; mode: Mode }) {
  if (!cell.fixtures.length) {
    return <div className="grid h-10 place-items-center rounded-md bg-white text-[11px] font-semibold text-ink-2 ring-1 ring-line">Blank</div>;
  }
  return (
    <div className="grid h-10 gap-0.5">
      {cell.fixtures.map((f, i) => (
        <div
          key={i}
          title={cellTitle(f)}
          className={`grid place-items-center rounded-md text-[11px] font-semibold leading-none ${RATE_CLASS[rate(f, mode)]}`}
        >
          <span>
            {f.opp}
            <span className="ml-0.5 opacity-70">{f.home ? "H" : "A"}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

export default function FixturesPage() {
  const { data: dash } = useDashboard();
  const [mode, setMode] = useState<Mode>("attack");
  const [horizon, setHorizon] = useState<5 | 8>(5);
  const [onlyMine, setOnlyMine] = useState(false);
  const [data, setData] = useState<{ start: number; gws: number[]; teams: Team[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    fetch(`/api/fixtures?horizon=8`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Could not load fixtures");
        if (!off) setData(j);
      })
      .catch((e) => !off && setErr(e.message));
    return () => { off = true; };
  }, []);

  const squad: any[] = dash?.squad ?? [];
  const mine = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of squad) m.set(p.teamId, (m.get(p.teamId) ?? 0) + 1);
    return m;
  }, [squad]);

  const gws = (data?.gws ?? []).slice(0, horizon);
  const rows = useMemo(() => {
    if (!data) return [];
    return data.teams
      .map((t) => {
        const cells = t.cells.slice(0, horizon);
        return { ...t, cells, score: cells.reduce((s, c) => s + value(c, mode), 0) };
      })
      .filter((t) => !onlyMine || mine.has(t.id))
      .sort((a, b) => b.score - a.score);
  }, [data, horizon, mode, onlyMine, mine]);

  // teams whose fixtures turn: compare the next two gameweeks with the three after
  const swings = useMemo(() => {
    if (!data || data.gws.length < 5) return { better: [], worse: [] } as { better: any[]; worse: any[] };
    const list = data.teams.map((t) => {
      const soon = t.cells.slice(0, 2).reduce((s, c) => s + value(c, mode), 0) / 2;
      const later = t.cells.slice(2, 5).reduce((s, c) => s + value(c, mode), 0) / 3;
      return { t, diff: later - soon };
    });
    const unit = mode === "attack" ? 0.25 : mode === "defence" ? 0.06 : 0.15;
    return {
      better: list.filter((x) => x.diff > unit).sort((a, b) => b.diff - a.diff).slice(0, 4),
      worse: list.filter((x) => x.diff < -unit).sort((a, b) => a.diff - b.diff).slice(0, 4),
    };
  }, [data, mode]);

  // your players, each judged on attack (MID/FWD) or defence (GK/DEF)
  const byTeam = useMemo(() => new Map((data?.teams ?? []).map((t) => [t.id, t])), [data]);
  const squadRows = squad
    .map((p) => {
      const t = byTeam.get(p.teamId);
      if (!t) return null;
      const m: Mode = mode === "official" ? "official" : p.pos <= 2 ? "defence" : "attack";
      const cells = t.cells.slice(0, horizon);
      const next3 = cells.slice(0, 3).flatMap((c) => (c.fixtures.length ? c.fixtures.map((f) => rate(f, m)) : [5]));
      const avg = next3.reduce((s, x) => s + x, 0) / Math.max(1, next3.length);
      return { p, t, m, cells, avg };
    })
    .filter(Boolean) as { p: any; t: Team; m: Mode; cells: Cell[]; avg: number }[];

  const modeText =
    mode === "attack"
      ? "Coloured by how many goals each team should score: pick attackers from the green rows."
      : mode === "defence"
      ? "Coloured by each team's clean sheet chance: pick defenders and goalkeepers from the green rows."
      : "FPL's own 1–5 difficulty rating, which only looks at the opponent's overall strength.";

  return (
    <AppShell
      title="Fixtures"
      subtitle="Which teams have the easiest run, from the same model as the predicted points. Tap or hover a fixture for the numbers."
      right={
        <div className="flex flex-wrap gap-2">
          <Segmented
            label="Rating"
            value={mode}
            onChange={setMode}
            options={[
              { value: "attack", label: "Attack" },
              { value: "defence", label: "Defence" },
              { value: "official", label: "FPL" },
            ]}
          />
          <Segmented
            label="Gameweeks"
            value={horizon}
            onChange={setHorizon}
            options={[
              { value: 5, label: "5 GWs" },
              { value: 8, label: "8 GWs" },
            ]}
          />
        </div>
      }
    >
      {err ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{err}</div> : null}
      {!data && !err ? <div className="skeleton h-[600px]" /> : null}

      {data ? (
        <div className="grid gap-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <div className="p-5">
                <div className="font-display text-lg font-bold">Getting easier</div>
                <p className="text-xs text-ink-2">Fixtures improve after the next two gameweeks: buy early, before prices rise.</p>
                <ul className="mt-2 grid gap-1 text-sm">
                  {swings.better.length ? swings.better.map(({ t }) => (
                    <li key={t.id} className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{t.name}</span>
                      <span className="flex gap-1">
                        {t.cells.slice(0, 5).map((c: Cell) => (
                          <span key={c.gw} className="w-11"><FixtureCell cell={c} mode={mode} /></span>
                        ))}
                      </span>
                    </li>
                  )) : <li className="text-ink-2">No big changes.</li>}
                </ul>
              </div>
            </Card>
            <Card>
              <div className="p-5">
                <div className="font-display text-lg font-bold">Getting harder</div>
                <p className="text-xs text-ink-2">Good now, tougher from gameweek {data.gws[2]}: think about selling after the next two.</p>
                <ul className="mt-2 grid gap-1 text-sm">
                  {swings.worse.length ? swings.worse.map(({ t }) => (
                    <li key={t.id} className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{t.name}</span>
                      <span className="flex gap-1">
                        {t.cells.slice(0, 5).map((c: Cell) => (
                          <span key={c.gw} className="w-11"><FixtureCell cell={c} mode={mode} /></span>
                        ))}
                      </span>
                    </li>
                  )) : <li className="text-ink-2">No big changes.</li>}
                </ul>
              </div>
            </Card>
          </div>

          {squadRows.length ? (
            <Card>
              <div className="p-5">
                <div className="font-display text-lg font-bold">Your squad&apos;s fixtures</div>
                <p className="mt-1 text-xs text-ink-2">
                  {mode === "official"
                    ? "FPL's rating for each of your players."
                    : "Defenders and goalkeepers are coloured by clean sheet chance, midfielders and forwards by goals expected."}{" "}
                  Players with a hard next three gameweeks are flagged.
                </p>
                <div className="mt-3 overflow-x-auto">
                  <table className="min-w-[560px] border-separate border-spacing-1 text-sm">
                    <thead>
                      <tr className="text-left text-xs text-ink-2">
                        <th className="font-medium">Player</th>
                        {gws.map((g) => <th key={g} className="w-16 text-center font-medium">GW {g}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {squadRows.map(({ p, t, m, cells, avg }) => (
                        <tr key={p.id}>
                          <td className="whitespace-nowrap pr-2">
                            <Link href={`/player/${p.id}`} className="font-semibold hover:text-pitch">{p.name}</Link>
                            <span className="ml-1 text-xs text-ink-2">{t.short}</span>
                            {avg >= 3.7 ? (
                              <span className="ml-1 rounded bg-red-50 px-1 text-[10px] font-semibold text-red-700">tough run</span>
                            ) : avg <= 2.2 ? (
                              <span className="ml-1 rounded bg-turf px-1 text-[10px] font-semibold text-pitch">good run</span>
                            ) : null}
                          </td>
                          {cells.map((c) => <td key={c.gw} className="w-16 min-w-16"><FixtureCell cell={c} mode={m} /></td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          ) : (
            <Card>
              <div className="p-5 text-sm text-ink-2">
                <Link href="/" className="font-semibold text-pitch hover:underline">Enter your team ID</Link> to see your own players&apos; fixtures here.
              </div>
            </Card>
          )}

          <Card>
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-display text-lg font-bold">All teams, easiest run first</div>
                  <p className="mt-1 text-xs text-ink-2">{modeText}</p>
                </div>
                {mine.size ? (
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="accent-[#127A45]" />
                    Only teams I own players from
                  </label>
                ) : null}
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-[560px] border-separate border-spacing-1 text-sm">
                  <thead>
                    <tr className="text-left text-xs text-ink-2">
                      <th className="font-medium">Team</th>
                      {gws.map((g) => <th key={g} className="w-16 text-center font-medium">GW {g}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((t, i) => (
                      <tr key={t.id}>
                        <td className="whitespace-nowrap pr-2">
                          <span className="tabular mr-1 inline-block w-5 text-xs text-ink-2">{i + 1}</span>
                          <span className="font-semibold">{t.name}</span>
                          {mine.get(t.id) ? (
                            <span className="ml-1 rounded-full bg-turf px-1.5 text-[10px] font-semibold text-pitch" title="Players you own">
                              {mine.get(t.id)} owned
                            </span>
                          ) : null}
                        </td>
                        {t.cells.map((c) => <td key={c.gw} className="w-16 min-w-16"><FixtureCell cell={c} mode={mode} /></td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-2">
                {[1, 2, 3, 4, 5].map((d) => (
                  <span key={d} className="flex items-center gap-1">
                    <span className={`h-3 w-3 rounded-sm ${RATE_CLASS[d]}`} />
                    {RATE_LABEL[d]}
                  </span>
                ))}
                <span>· double gameweeks show two fixtures in one cell</span>
              </div>
            </div>
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
