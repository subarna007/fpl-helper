"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Card from "./Card";
import Pitch from "./Pitch";
import { RefreshIcon } from "./Icons";

type Fx = { oppShort: string; isHome: boolean; difficulty: number; kickoff: string | null; started: boolean; finished: boolean; minutesPlayed: number };

function diffClass(d: number) {
  if (d <= 2) return "bg-[#01FC7A] text-[#0E1A2B]";
  if (d === 3) return "bg-[#E7E7E7] text-[#0E1A2B]";
  if (d === 4) return "bg-[#FF1751] text-white";
  return "bg-[#80072D] text-white";
}

const fxLabel = (f: Fx) => `${f.oppShort} (${f.isHome ? "H" : "A"})`;

function kickoff(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ms = new Date(to).getTime() - now;
  if (ms <= 0) return <span>passed</span>;
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return <span className="tabular">{d > 0 ? `${d}d ` : ""}{h}h {m}m</span>;
}

function Stat({ label, value, strong = false }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`rounded-xl px-4 py-3 ${strong ? "bg-pitch text-white" : "border border-line bg-white"}`}>
      <div className={`text-xs font-medium ${strong ? "text-white/80" : "text-ink-2"}`}>{label}</div>
      <div className="tabular font-display text-3xl font-bold leading-tight">{value}</div>
    </div>
  );
}

const PART_LABELS: [string, string][] = [
  ["minutes", "Playing time"],
  ["goals", "Goals"],
  ["assists", "Assists"],
  ["cleanSheet", "Clean sheet"],
  ["conceded", "Goals conceded"],
  ["saves", "Saves"],
  ["defensive", "Defensive contribution"],
  ["bonus", "Bonus"],
  ["cards", "Cards"],
];

function PlayerForecast({ p }: { p: any }) {
  const [open, setOpen] = useState(false);
  const parts = Object.entries(p.parts ?? {}) as [string, number][];
  const max = Math.max(1, ...parts.map(([, v]) => Math.abs(v)));
  return (
    <li className={p.starter ? "" : "opacity-70"}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 py-2 text-left text-sm"
      >
        <span className="min-w-0 flex-1 truncate font-semibold">
          {p.name}
          {p.isCaptain ? " (C)" : p.isVice ? " (V)" : ""}
          {!p.starter ? <span className="ml-1 text-xs font-normal text-ink-2">bench</span> : null}
        </span>
        <span className="w-24 truncate text-xs text-ink-2">
          {p.fixtures.map((f: Fx) => fxLabel(f)).join(", ") || "No game"}
        </span>
        {p.chance !== null && p.chance < 100 ? (
          <span className="rounded bg-gold px-1.5 text-[11px] font-bold text-ink">{p.chance}%</span>
        ) : null}
        <span className="tabular w-10 text-right font-display text-lg font-bold">{p.projected.toFixed(1)}</span>
        <span className={`text-ink-2 transition ${open ? "rotate-180" : ""}`} aria-hidden>
          ▾
        </span>
      </button>
      {open ? (
        <div className="mb-3 rounded-xl bg-paper p-3 text-xs">
          <div className="grid gap-1">
            {PART_LABELS.filter(([k]) => Math.abs(p.parts?.[k] ?? 0) >= 0.05).map(([k, label]) => {
              const v = Number(p.parts[k]);
              return (
                <div key={k} className="grid grid-cols-[120px_1fr_36px] items-center gap-2">
                  <span className="text-ink-2">{label}</span>
                  <span className="h-2 rounded-full bg-white">
                    <span
                      className={`block h-2 rounded-full ${v < 0 ? "bg-red-400" : "bg-pitch"}`}
                      style={{ width: `${(Math.abs(v) / max) * 100}%` }}
                    />
                  </span>
                  <span className="tabular text-right font-semibold">{v > 0 ? "+" : ""}{v.toFixed(1)}</span>
                </div>
              );
            })}
          </div>
          <ul className="mt-3 grid list-disc gap-1 pl-4 leading-relaxed text-ink">
            {(p.reasons ?? []).map((r: string, i: number) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          <Link href={`/player/${p.id}`} className="mt-2 inline-block font-semibold text-pitch hover:underline">
            Player page
          </Link>
        </div>
      ) : null}
    </li>
  );
}

function HowItWorks() {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <div className="p-5">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between text-left">
          <span className="font-display text-lg font-bold">How these predictions work</span>
          <span className={`text-ink-2 transition ${open ? "rotate-180" : ""}`} aria-hidden>▾</span>
        </button>
        <p className="mt-1 text-xs text-ink-2">
          Every number is built from this season&apos;s FPL data, following the FPL scoring rules. Tap a player to see his breakdown.
        </p>
        {open ? (
          <div className="mt-3 grid gap-3 text-xs leading-relaxed">
            <ul className="grid list-disc gap-1 pl-4">
              <li><b>Playing time:</b> how often he has started for his club, minutes per start, and FPL&apos;s injury and suspension news.</li>
              <li><b>Goals and assists:</b> his expected goals (xG) and expected assists (xA) per 90 minutes, scaled by how many goals his team should score against this opponent.</li>
              <li><b>Team goals:</b> each team&apos;s attack and defence come from this season&apos;s xG and goals, with home advantage measured from this season&apos;s results. This gives the chance of a clean sheet and the goals each side should score.</li>
              <li><b>Defenders and goalkeepers:</b> clean sheets, goals conceded and saves follow from those team goals.</li>
              <li><b>Defensive contribution:</b> how often he actually reached the target (10 actions for defenders, 12 for midfielders and forwards) in his matches this season.</li>
              <li><b>Bonus and cards:</b> his rates per 90 minutes this season.</li>
            </ul>
            <div>
              <div className="font-semibold">Tested on past gameweeks</div>
              <p className="mt-1 text-ink-2">
                We rewound the data to just before gameweeks 8, 9 and 10, predicted each one, and compared the predictions with
                the points players actually scored (343–362 players who had started at least once).
              </p>
              <table className="mt-2 w-full text-left">
                <thead className="text-ink-2">
                  <tr><th className="py-1 font-medium">Gameweek</th><th className="font-medium">Average error</th><th className="font-medium">Top 30 picks scored</th></tr>
                </thead>
                <tbody className="tabular">
                  <tr className="border-t border-line"><td className="py-1">GW 8</td><td>2.1 pts</td><td>4.2 pts each</td></tr>
                  <tr className="border-t border-line"><td className="py-1">GW 9</td><td>1.8 pts</td><td>4.2 pts each</td></tr>
                  <tr className="border-t border-line"><td className="py-1">GW 10</td><td>1.9 pts</td><td>6.4 pts each</td></tr>
                </tbody>
              </table>
              <p className="mt-2 text-ink-2">
                The average prediction (2.3 points) matched the average real score (2.4). Football is random: a player expected to score
                4 points will often score 1 or 10, so use the prediction to compare players, not as a promise.
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export default function GameweekView({ entry, mode }: { entry: string; mode: "live" | "next" }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updated, setUpdated] = useState<Date | null>(null);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(`/api/gameweek?entry=${encodeURIComponent(entry)}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Could not load the gameweek");
      setData(j);
      setError(null);
      setUpdated(new Date());
    } catch (e: any) {
      setError(e?.message ?? "Could not load the gameweek");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // refresh every minute while matches are on
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry]);

  if (!data && loading) {
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="skeleton h-[520px]" />
        <div className="skeleton h-72" />
      </div>
    );
  }
  if (error && !data) {
    return (
      <Card>
        <div className="p-5 text-sm text-red-800">{error}</div>
      </Card>
    );
  }

  if (mode === "live") {
    const c = data?.current;
    if (!c) {
      return (
        <Card>
          <div className="p-5 text-sm text-ink-2">The season has not started yet, so there are no points to show.</div>
        </Card>
      );
    }
    const squad = c.players.map((p: any) => ({
      ...p,
      caption: p.noFixture ? "–" : `${p.multiplier > 1 ? p.points * p.multiplier : p.points}`,
      captionClass: p.playing
        ? "bg-gold text-ink"
        : p.played || p.noFixture
        ? "bg-white text-ink"
        : "bg-white/70 text-ink-2",
    }));
    const notStarted = c.players.filter((p: any) => p.starter && !p.played && !p.playing && !p.noFixture);

    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="grid content-start gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={`${c.name} points`} value={c.livePoints} strong />
            <Stat label="Average" value={c.averageScore || "–"} />
            <Stat label="Highest" value={c.highestScore || "–"} />
            <Stat label="Bench" value={c.benchPoints} />
          </div>
          <Card className="overflow-hidden">
            <Pitch squad={squad} captainId={squad.find((p: any) => p.isCaptain)?.id} viceCaptainId={squad.find((p: any) => p.isVice)?.id} showLegend={false} />
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-line bg-white px-3 py-2.5 text-[11px] text-ink-2">
              <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-gold" /> playing now</span>
              <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-line bg-white" /> finished</span>
              <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-line bg-white/70" /> not started</span>
              <span>Captain's points shown doubled</span>
            </div>
          </Card>
        </div>

        <div className="grid content-start gap-4">
          <Card>
            <div className="p-5">
              <div className="flex items-center justify-between">
                <div className="font-display text-lg font-bold">Your players</div>
                <button
                  type="button"
                  onClick={load}
                  className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-2 transition hover:border-pitch hover:text-pitch"
                >
                  <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>
              <p className="mt-1 text-xs text-ink-2">
                {c.startersPlayed} of 11 starters finished, {c.startersPlaying} playing now
                {updated ? `. Updated ${updated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}.
              </p>
              <ul className="mt-3 divide-y divide-line">
                {c.players.map((p: any) => (
                  <li key={p.id} className={`flex items-center gap-3 py-2 text-sm ${p.starter ? "" : "opacity-60"}`}>
                    <Link href={`/player/${p.id}`} className="min-w-0 flex-1 truncate font-semibold hover:text-pitch">
                      {p.name}
                      {p.isCaptain ? " (C)" : p.isVice ? " (V)" : ""}
                    </Link>
                    <span className="w-20 truncate text-xs text-ink-2">
                      {p.fixtures.map((f: Fx) => fxLabel(f)).join(", ") || "No game"}
                    </span>
                    <span className="tabular w-10 text-right text-xs text-ink-2">{p.minutes}&prime;</span>
                    <span className="tabular w-8 text-right font-display text-lg font-bold">{p.points}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] leading-relaxed text-ink-2">
                Live points include provisional bonus and are before automatic substitutions, so they can differ from the
                final score{c.transferCost ? `. Includes −${c.transferCost} for transfers` : ""}.
                {c.chip ? ` Chip played: ${c.chip}.` : ""}
              </p>
            </div>
          </Card>
          {notStarted.length ? (
            <Card>
              <div className="p-5">
                <div className="font-display text-lg font-bold">Still to play</div>
                <ul className="mt-2 grid gap-1 text-sm">
                  {notStarted.map((p: any) => (
                    <li key={p.id} className="flex justify-between">
                      <span>{p.name}</span>
                      <span className="text-ink-2">{p.fixtures.map((f: Fx) => `${fxLabel(f)} ${kickoff(f.kickoff)}`).join(", ")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    );
  }

  const n = data?.next;
  if (!n) {
    return (
      <Card>
        <div className="p-5 text-sm text-ink-2">The season is over; there is no next gameweek.</div>
      </Card>
    );
  }
  const squad = n.players.map((p: any) => ({
    ...p,
    caption: p.fixtures.length ? p.fixtures.map((f: Fx) => fxLabel(f)).join(" + ") : "No game",
    captionClass: p.fixtures.length ? diffClass(p.fixtures[0].difficulty) : "bg-white text-ink-2",
  }));

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="grid content-start gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label={`${n.name} deadline`} value={<Countdown to={n.deadline} />} strong />
          <Stat label="Projected points" value={n.projectedTotal} />
          <Stat label="Suggested captain" value={<span className="text-2xl">{n.suggestedCaptain?.name ?? "–"}</span>} />
        </div>
        <Card className="overflow-hidden">
          <Pitch squad={squad} captainId={squad.find((p: any) => p.isCaptain)?.id} viceCaptainId={squad.find((p: any) => p.isVice)?.id} showLegend={false} />
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-line bg-white px-3 py-2.5 text-[11px] text-ink-2">
            <span>Opponent coloured by difficulty:</span>
            {[2, 3, 4, 5].map((d) => (
              <span key={d} className="flex items-center gap-1">
                <span className={`h-3 w-3 rounded-sm ${diffClass(d)}`} />
                {d === 2 ? "easy" : d === 3 ? "medium" : d === 4 ? "hard" : "very hard"}
              </span>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid content-start gap-4">
        <Card>
          <div className="p-5">
            <div className="font-display text-lg font-bold">Projected points, {n.name}</div>
            <p className="mt-1 text-xs text-ink-2">
              Your current squad. Make changes in the official FPL app before the deadline,{" "}
              {new Date(n.deadline).toLocaleString(undefined, { weekday: "long", hour: "2-digit", minute: "2-digit" })}.
            </p>
            <ul className="mt-3 divide-y divide-line">
              {[...n.players].sort((a: any, b: any) => b.projected - a.projected).map((p: any) => (
                <PlayerForecast key={p.id} p={p} />
              ))}
            </ul>
          </div>
        </Card>
        <HowItWorks />
        {n.doubles.length || n.blanks.length ? (
          <Card>
            <div className="grid gap-2 p-5 text-sm">
              {n.doubles.length ? <p><b>Double gameweek:</b> {n.doubles.join(", ")}</p> : null}
              {n.blanks.length ? <p><b>No game this week:</b> {n.blanks.join(", ")}</p> : null}
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
