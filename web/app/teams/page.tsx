"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "../_components/AppShell";
import Card from "../_components/Card";
import Segmented from "../_components/Segmented";
import { POS_SHORT } from "../_components/NeedTeam";

type ByPos = { gk: number; def: number; mid: number; fwd: number; og: number };
type Team = any;
type Sort = "attack" | "defence" | "setpieces";

// one colour per position, used the same way everywhere on this page
const POS_COLOR = { def: "#2F6FDE", mid: "#127A45", fwd: "#C77700", og: "#9AA5B1" };
const POS_LABEL = { def: "Defenders and keepers", mid: "Midfielders", fwd: "Forwards", og: "Own goals" };

function setPiece(b: ByPos) {
  return b.gk + b.def;
}

// a stacked bar of goals by position
function PosBar({ b, max }: { b: ByPos; max: number }) {
  const parts: [keyof typeof POS_COLOR, number][] = [["def", b.gk + b.def], ["mid", b.mid], ["fwd", b.fwd], ["og", b.og]];
  const total = parts.reduce((s, [, v]) => s + v, 0);
  return (
    <div
      className="flex h-3 w-full max-w-[160px] gap-[2px] overflow-hidden rounded-[4px]"
      title={parts.map(([k, v]) => `${POS_LABEL[k]}: ${v}`).join(", ")}
      aria-label={parts.map(([k, v]) => `${POS_LABEL[k]} ${v}`).join(", ")}
    >
      {parts.map(([k, v]) =>
        v > 0 ? <span key={k} style={{ width: `${(v / Math.max(1, max)) * 100}%`, background: POS_COLOR[k] }} /> : null
      )}
      {total === 0 ? <span className="w-full bg-line" /> : null}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {(Object.keys(POS_COLOR) as (keyof typeof POS_COLOR)[]).map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: POS_COLOR[k] }} />
          {POS_LABEL[k]}
        </span>
      ))}
    </div>
  );
}

function Insight({ title, note, rows }: { title: string; note: string; rows: { team: Team; value: string }[] }) {
  return (
    <Card>
      <div className="p-5">
        <h3 className="font-display text-lg font-bold leading-tight">{title}</h3>
        <p className="mt-1 text-xs text-ink-2">{note}</p>
        <ol className="mt-3 grid gap-1.5 text-sm">
          {rows.map((r, i) => (
            <li key={r.team.id} className="flex items-center gap-2">
              <span className="w-4 text-xs text-ink-2">{i + 1}</span>
              <span className="flex-1 font-semibold">{r.team.name}</span>
              <span className="tabular">{r.value}</span>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

function Takers({ label, list }: { label: string; list: { id: number; name: string; order: number }[] }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="w-24 shrink-0 text-ink-2">{label}</span>
      <span>
        {list.length
          ? list.map((p, i) => (
              <span key={p.id}>
                {i ? ", then " : ""}
                <Link href={`/player/${p.id}`} className="font-semibold hover:text-pitch">{p.name}</Link>
              </span>
            ))
          : <span className="text-ink-2">not known</span>}
      </span>
    </div>
  );
}

function Detail({ t }: { t: Team }) {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="grid content-start gap-3">
        <h4 className="font-display text-base font-bold">Where the goals come from</h4>
        <div className="grid gap-1.5 text-sm">
          {(["def", "mid", "fwd", "og"] as const).map((k) => {
            const v = k === "def" ? t.scoredBy.def + t.scoredBy.gk : t.scoredBy[k];
            const a = k === "def" ? t.concededTo.def + t.concededTo.gk : t.concededTo[k];
            return (
              <div key={k} className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: POS_COLOR[k] }} />
                <span className="flex-1">{POS_LABEL[k]}</span>
                <span className="tabular w-16 text-right">{v} for</span>
                <span className="tabular w-24 text-right text-ink-2">{a} against</span>
              </div>
            );
          })}
        </div>
        <div className="text-xs text-ink-2">
          xG by position: DEF {t.xgByPos.def}, MID {t.xgByPos.mid}, FWD {t.xgByPos.fwd}. Goals by defenders and keepers come
          mostly from corners and free kicks.
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg bg-white p-2.5 ring-1 ring-line">
            <div className="text-xs text-ink-2">Home ({t.home.p})</div>
            <div className="tabular font-semibold">{t.home.gf} scored, {t.home.ga} conceded</div>
          </div>
          <div className="rounded-lg bg-white p-2.5 ring-1 ring-line">
            <div className="text-xs text-ink-2">Away ({t.away.p})</div>
            <div className="tabular font-semibold">{t.away.gf} scored, {t.away.ga} conceded</div>
          </div>
        </div>
      </div>

      <div className="grid content-start gap-3">
        <h4 className="font-display text-base font-bold">Set pieces and main threats</h4>
        <Takers label="Penalties" list={t.penalties} />
        <Takers label="Corners" list={t.corners} />
        <Takers label="Free kicks" list={t.freeKicks} />
        <ul className="mt-1 grid gap-1.5 text-sm">
          {t.threats.map((p: any) => (
            <li key={p.id} className="flex items-center gap-2">
              <span className="w-8 text-[11px] font-semibold text-ink-2">{POS_SHORT[p.pos]}</span>
              <Link href={`/player/${p.id}`} className="min-w-0 flex-1 truncate font-semibold hover:text-pitch">
                {p.name} <span className="text-xs font-normal text-ink-2">£{(p.price / 10).toFixed(1)}m</span>
              </Link>
              <span className="tabular text-xs text-ink-2">{p.goals}G {p.assists}A</span>
              <span className="tabular w-20 text-right">{Math.round(p.share * 100)}% of xGI</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid content-start gap-3">
        <h4 className="font-display text-base font-bold">Next fixtures</h4>
        <ul className="grid gap-1.5 text-sm">
          {t.next.map((f: any) => (
            <li key={`${f.gw}-${f.opp}`} className="flex items-center gap-2 rounded-lg bg-white p-2 ring-1 ring-line">
              <span className="tabular w-10 text-xs font-semibold text-ink-2">GW{f.gw}</span>
              <span className="w-16 font-semibold">{f.opp} ({f.home ? "H" : "A"})</span>
              <span className="tabular flex-1 text-xs">
                score {f.xgFor.toFixed(1)}, concede {f.xgAgainst.toFixed(1)}, CS {Math.round(f.cleanSheet * 100)}%
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-ink-2">Expected goals from the same model as the rest of the app.</p>
      </div>
    </div>
  );
}

export default function TeamsPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState(false);
  const [sort, setSort] = useState<Sort>("attack");
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/teams")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setErr(true));
  }, []);

  const teams: Team[] = useMemo(() => data?.teams ?? [], [data]);
  const sorted = useMemo(() => {
    const t = teams.slice();
    if (sort === "attack") t.sort((a, b) => b.xgPerGame - a.xgPerGame);
    else if (sort === "defence") t.sort((a, b) => a.xgaPerGame - b.xgaPerGame);
    else t.sort((a, b) => setPiece(b.scoredBy) - setPiece(a.scoredBy) || setPiece(b.concededTo) - setPiece(a.concededTo));
    return t;
  }, [teams, sort]);

  const maxFor = Math.max(1, ...teams.map((t) => t.gf));
  const maxAg = Math.max(1, ...teams.map((t) => t.ga));
  const top = (f: (t: Team) => number, n = 5, asc = false) =>
    teams.slice().sort((a, b) => (asc ? f(a) - f(b) : f(b) - f(a))).slice(0, n);

  // upcoming fixtures against teams that concede to defenders
  const nextTargets = teams
    .map((t) => {
      const soon = t.next.slice(0, 3);
      return { team: t, v: soon.reduce((s: number, f: any) => s + f.oppConcededToDefenders, 0), opps: soon.map((f: any) => f.opp).join(", ") };
    })
    .sort((a, b) => b.v - a.v)
    .slice(0, 5);

  return (
    <AppShell
      title="Teams"
      subtitle="How every club scores and concedes this season: who scores their goals, how dangerous they are from set pieces, home and away, and what comes next."
      right={
        <Segmented
          label="Sort teams by"
          value={sort}
          onChange={setSort}
          options={[
            { value: "attack", label: "Attack" },
            { value: "defence", label: "Defence" },
            { value: "setpieces", label: "Set pieces" },
          ]}
        />
      }
    >
      {err ? (
        <Card><div className="p-5 text-sm text-red-800">Could not load the teams from the FPL website. Try again in a few minutes.</div></Card>
      ) : !data ? (
        <div className="grid gap-5">
          <div className="skeleton h-48" />
          <div className="skeleton h-[480px]" />
        </div>
      ) : (
        <div className="grid gap-5">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Insight
              title="Most dangerous from set pieces"
              note="Goals scored by defenders and keepers, mostly from corners and free kicks. Their defenders are worth owning."
              rows={top((t) => setPiece(t.scoredBy)).map((t) => ({ team: t, value: `${setPiece(t.scoredBy)} goals` }))}
            />
            <Insight
              title="Weakest against set pieces"
              note="Goals conceded to defenders and keepers. Attacking defenders facing them get a boost."
              rows={top((t) => setPiece(t.concededTo)).map((t) => ({ team: t, value: `${setPiece(t.concededTo)} conceded` }))}
            />
            <Insight
              title="Set-piece fixtures coming up"
              note="Teams whose next 3 opponents have conceded the most goals to defenders."
              rows={nextTargets.map((x) => ({ team: x.team, value: x.opps }))}
            />
            <Insight
              title="Scoring more than their chances"
              note="Goals minus expected goals. Big positive numbers often fall back; negative ones tend to pick up."
              rows={top((t) => t.gf - t.xg).map((t) => ({ team: t, value: `${t.gf - t.xg >= 0 ? "+" : ""}${(t.gf - t.xg).toFixed(1)}` }))}
            />
          </div>

          <Card className="overflow-hidden">
            <div className="flex flex-col gap-2 p-5 pb-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-bold">All teams</h2>
                <p className="mt-1 text-sm text-ink-2">Tap a team for set-piece takers, main threats and next fixtures.</p>
              </div>
              <Legend />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="border-y border-line bg-paper text-left text-xs text-ink-2">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Team</th>
                    <th className="px-2 py-2 text-right font-semibold">W-D-L</th>
                    <th className="px-2 py-2 text-right font-semibold">Scored</th>
                    <th className="px-2 py-2 text-right font-semibold" title="Expected goals per match">xG / match</th>
                    <th className="px-2 py-2 font-semibold">Who scores</th>
                    <th className="px-2 py-2 text-right font-semibold">Conceded</th>
                    <th className="px-2 py-2 text-right font-semibold" title="Expected goals against per match">xGA / match</th>
                    <th className="px-2 py-2 font-semibold">Conceded to</th>
                    <th className="px-2 py-2 text-right font-semibold">Clean sheets</th>
                    <th className="px-4 py-2 text-right font-semibold">Last 6</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((t) => (
                    <Fragment key={t.id}>
                      <tr
                        className="cursor-pointer border-b border-line transition hover:bg-turf/60"
                        onClick={() => setOpen(open === t.id ? null : t.id)}
                        aria-expanded={open === t.id}
                      >
                        <td className="px-4 py-2.5 font-semibold">{t.name}</td>
                        <td className="tabular px-2 text-right text-ink-2">{t.record.w}-{t.record.d}-{t.record.l}</td>
                        <td className="tabular px-2 text-right font-semibold">{t.gf}</td>
                        <td className="tabular px-2 text-right">{t.xgPerGame.toFixed(2)}</td>
                        <td className="px-2"><PosBar b={t.scoredBy} max={maxFor} /></td>
                        <td className="tabular px-2 text-right font-semibold">{t.ga}</td>
                        <td className="tabular px-2 text-right">{t.xgaPerGame.toFixed(2)}</td>
                        <td className="px-2"><PosBar b={t.concededTo} max={maxAg} /></td>
                        <td className="tabular px-2 text-right">{t.cleanSheets}</td>
                        <td className="tabular px-4 text-right text-ink-2">{t.last6.gf}–{t.last6.ga}</td>
                      </tr>
                      {open === t.id ? (
                        <tr className="border-b border-line bg-paper/60">
                          <td colSpan={10} className="px-4 py-5">
                            <div className="sticky left-4 w-[calc(100vw-4.5rem)] sm:w-auto"><Detail t={t} /></div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <p className="text-xs text-ink-2">
            From the official FPL match data: goal scorers, expected goals and set-piece takers. The FPL data has no shot
            positions, so it cannot split goals into the left, right or centre of the pitch, or say exactly which goals came
            from corners; goals by defenders are the closest guide to set-piece danger.
          </p>
        </div>
      )}
    </AppShell>
  );
}
