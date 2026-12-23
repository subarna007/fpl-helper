// Two players against each other: who to target, how sure that is, and why.
import Card from "./Card";
import Shirt from "./Shirt";
import { chances, groupParts, percent, sumParts, type Parts } from "./Breakdown";
import { diffClass, fxList, fxText, money, type Run } from "./Fixture";
import { POS_SHORT } from "./NeedTeam";
import type { PlayerRow } from "./PlayerSearch";

export type Recent = { gw: number; opp: string; isHome: boolean; minutes: number; points: number };
type P = Run & { points: number; pStart: number; parts: Parts[]; recent: Recent[] };

const A = "#0E1A2B", B = "#1baf7a";

/**
 * Chance that x outscores y in one match each. Past predictions tell us how often a player lands in
 * each band (2 or fewer, 3 to 5, 6 to 9, 10 or more); two players in the same band count as even.
 */
export function chanceAhead(x: number, y: number) {
  const bands = (pts: number) => {
    const c = chances(pts);
    return [c.low, Math.max(0, 1 - c.low - c.good), c.good - c.haul, c.haul];
  };
  const p = bands(x), q = bands(y);
  let win = 0;
  p.forEach((u, i) => q.forEach((v, j) => { win += u * v * (i > j ? 1 : i === j ? 0.5 : 0); }));
  return win;
}

const WHY: Record<string, string> = {
  play: "from playing time", goals: "from goals", assists: "from assists", def: "from defending (clean sheets, saves and defensive actions)", bonus: "from bonus points, less cards",
};

export default function HeadToHead({ a, b, rows, startGW, horizon }: { a: P; b: P; rows: PlayerRow[] | null; startGW: number; horizon: number }) {
  const gap = a.total - b.total;
  const [w, l] = gap >= 0 ? [a, b] : [b, a];
  const lead = Math.abs(gap);
  const nextW = w.gws[0].pts, nextL = l.gws[0].pts;
  // the model is off by about 2.5 points per player per match, so small gaps mean little
  const close = lead < 0.4 * horizon;
  const clear = lead >= 1.2 * horizon;
  const weeksWon = w.gws.filter((g, i) => g.pts > l.gws[i].pts + 0.05).length;
  const oneEach = w.gws[0].fixtures.length === 1 && l.gws[0].fixtures.length === 1;
  const nextDiffers = nextL > nextW + 0.05;

  // ---- reasons, biggest first ----
  const pw = groupParts(sumParts(w.parts)), pl = groupParts(sumParts(l.parts));
  const parts = pw.map((g, i) => ({ key: g.key, d: g.value - pl[i].value })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  const reasons: { good: boolean; text: string }[] = [];
  if (w.flagged) reasons.push({ good: false, text: `${w.name} is a doubt: ${w.news || "injured or suspended"}.` });
  if (l.flagged) reasons.push({ good: true, text: `${l.name} is a doubt: ${l.news || "injured or suspended"}.` });
  for (const x of parts.slice(0, 3)) if (Math.abs(x.d) >= 0.4) reasons.push({ good: x.d > 0, text: `${w.name} is expected to get ${Math.abs(x.d).toFixed(1)} ${x.d > 0 ? "more" : "fewer"} points ${WHY[x.key]}.` });
  if (Math.abs(w.pStart - l.pStart) >= 0.08) reasons.push({ good: w.pStart > l.pStart, text: `Chance of starting GW${startGW}: ${w.name} ${percent(w.pStart)}, ${l.name} ${percent(l.pStart)}.` });
  const games = (p: P) => p.gws.flatMap((g) => g.fixtures);
  const gw = games(w), gl = games(l);
  if (gw.length !== gl.length) reasons.push({ good: gw.length > gl.length, text: `${w.team} have ${gw.length} matches in this period, ${l.team} have ${gl.length}.` });
  const easy = (x: typeof gw) => x.filter((f) => f.difficulty <= 2).length;
  const hard = (x: typeof gw) => x.filter((f) => f.difficulty >= 4).length;
  if (hard(gw) !== hard(gl)) reasons.push({ good: hard(gw) < hard(gl), text: `Hard matches in this period: ${w.team} ${hard(gw)}, ${l.team} ${hard(gl)}.` });
  else if (easy(gw) !== easy(gl)) reasons.push({ good: easy(gw) > easy(gl), text: `Easy matches in this period: ${w.team} ${easy(gw)}, ${l.team} ${easy(gl)}.` });
  if (Math.abs(w.price - l.price) >= 3) reasons.push({ good: w.price < l.price, text: `${w.name} costs ${money(Math.abs(w.price - l.price))} ${w.price < l.price ? "less" : "more"}.` });

  // ---- season numbers ----
  const ra = rows?.find((r) => r.id === a.id), rb = rows?.find((r) => r.id === b.id);
  const f1 = (x: number) => x.toFixed(1), f2 = (x: number) => x.toFixed(2);
  const keeper = a.pos === 1 && b.pos === 1;
  const stats: [string, number, number, (x: number) => string, boolean?][] = ra && rb ? [
    ["Points per match", ra.ppg, rb.ppg, f1],
    ["Form (last 30 days)", ra.form, rb.form, f1],
    ...(keeper ? [["Saves per 90", ra.saves90, rb.saves90, f1] as [string, number, number, typeof f1]] : [
      ["Expected goals per 90", ra.xg90, rb.xg90, f2] as [string, number, number, typeof f1],
      ["Expected assists per 90", ra.xa90, rb.xa90, f2] as [string, number, number, typeof f1],
      ["Defensive actions per 90", ra.dc90, rb.dc90, f1] as [string, number, number, typeof f1],
    ]),
    ["Bonus points per 90", ra.bonus90, rb.bonus90, f2],
    ["Minutes this season", ra.minutes, rb.minutes, (x) => x.toLocaleString()],
    [`Expected points per £1m, ${horizon} GWs`, a.total / (a.price / 10), b.total / (b.price / 10), f1],
    ["Price", a.price, b.price, money, true],
  ] : [];
  const top = Math.max(1, ...a.gws.map((g) => g.pts), ...b.gws.map((g) => g.pts));
  const pa = oneEach ? chanceAhead(a.gws[0].pts, b.gws[0].pts) : 0;

  return (
    <Card className="overflow-hidden">
      <div className={`p-5 sm:p-6 ${close ? "bg-ink" : "bg-pitch"} text-white`}>
        <div className="text-sm text-white/80">Over the next {horizon} gameweeks</div>
        <h2 className="mt-1 font-display text-3xl font-bold leading-tight sm:text-4xl">
          {close ? "Too close to call" : clear ? `Target ${w.name}` : `${w.name}, by a little`}
        </h2>
        <p className="mt-2 max-w-2xl text-white/90">
          {w.name} is expected to score {w.total.toFixed(1)} points and {l.name} {l.total.toFixed(1)}
          {weeksWon && lead >= 0.05 ? `. He is ahead in ${weeksWon} of the ${horizon} gameweeks` : ""}.
          {close ? " That gap is smaller than the model’s usual error, so choose by price, or by who your team needs." : ""}
          {nextDiffers && !close ? ` For GW${startGW} alone, ${l.name} is better: ${nextL.toFixed(1)} against ${nextW.toFixed(1)}.` : ""}
        </p>
      </div>

      <div className="grid gap-8 p-5 sm:p-6 lg:grid-cols-2">
        <section>
          <h3 className="font-display text-lg font-bold">Gameweek by gameweek</h3>
          <Names a={a} b={b} />
          <ul className="mt-3 grid gap-3">
            {a.gws.map((g, i) => {
              const h = b.gws[i];
              return (
                <li key={g.gw} className="grid grid-cols-[44px_1fr] items-center gap-3">
                  <span className="text-sm font-semibold text-ink-2">GW{g.gw}</span>
                  <div className="grid gap-1">
                    {([[g, A, g.pts > h.pts], [h, B, h.pts > g.pts]] as const).map(([x, color, ahead], k) => (
                      <div key={k} className="grid grid-cols-[84px_1fr_32px] items-center gap-2 text-xs">
                        <span className={`truncate rounded px-1.5 py-0.5 text-center font-semibold ${x.fixtures.length ? diffClass(x.fixtures[0].difficulty) : "bg-paper text-ink-2"}`} title={fxList(x.fixtures)}>
                          {x.fixtures.length ? x.fixtures.map((f) => (x.fixtures.length > 1 ? f.opp : fxText(f))).join("+") : "No game"}
                        </span>
                        <span className="h-3"><span className="block h-3 rounded-r" style={{ width: `${(Math.max(0, x.pts) / top) * 100}%`, background: color }} /></span>
                        <span className={`tabular text-right text-sm ${ahead ? "font-bold" : "text-ink-2"}`}>{x.pts.toFixed(1)}</span>
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>

          {oneEach ? (
            <div className="mt-6">
              <h3 className="font-display text-lg font-bold">Who scores more in GW{startGW}?</h3>
              <div className="mt-2 flex h-9 gap-[2px] overflow-hidden rounded-lg text-sm font-bold text-white">
                <span className="flex items-center pl-3" style={{ width: `${pa * 100}%`, background: A }}>{percent(pa)}</span>
                <span className="flex flex-1 items-center justify-end pr-3" style={{ background: "#12805a" }}>{percent(1 - pa)}</span>
              </div>
              <div className="mt-1 flex justify-between text-xs text-ink-2"><span>{a.name}</span><span>{b.name}</span></div>
              <p className="mt-2 text-xs text-ink-2">A rough estimate from how past predictions of this size turned out, with similar scores split evenly.</p>
            </div>
          ) : null}
        </section>

        <section>
          {reasons.length ? (
            <>
              <h3 className="font-display text-lg font-bold">{close ? "What separates them" : `Why ${w.name}, and what counts against him`}</h3>
              <ul className="mt-2 grid gap-1.5 text-sm">
                {[...reasons].sort((x, y) => Number(y.good) - Number(x.good)).map((r) => (
                  <li key={r.text} className="grid grid-cols-[20px_1fr]">
                    <span aria-label={r.good ? "For" : "Against"} className={`font-bold ${r.good ? "text-pitch" : "text-[#B42318]"}`}>{r.good ? "+" : "−"}</span>
                    {r.text}
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {stats.length ? (
            <table className="tabular mt-6 w-full text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-ink-2">
                  <th className="py-1.5 text-left font-medium">This season</th>
                  <th className="py-1.5 pl-2 text-right font-semibold text-ink">{a.name}</th>
                  <th className="py-1.5 pl-2 text-right font-semibold text-ink">{b.name}</th>
                </tr>
              </thead>
              <tbody>
                {stats.map(([label, x, y, show, low]) => {
                  const same = show(x) === show(y);
                  const first = low ? x < y : x > y;
                  return (
                    <tr key={label} className="border-b border-line">
                      <td className="py-1.5 text-ink-2">{label}</td>
                      <td className={`py-1.5 pl-2 text-right ${!same && first ? "font-bold text-pitch" : ""}`}>{show(x)}</td>
                      <td className={`py-1.5 pl-2 text-right ${!same && !first ? "font-bold text-pitch" : ""}`}>{show(y)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}

          {a.recent.length || b.recent.length ? (
            <div className="mt-6">
              <h3 className="font-display text-lg font-bold">Points in their last matches</h3>
              {[a, b].map((p) => (
                <div key={p.id} className="mt-2 grid grid-cols-[88px_1fr] items-center gap-2 text-sm">
                  <span className="truncate font-semibold">{p.name}</span>
                  <span className="grid grid-cols-5 gap-1">
                    {p.recent.map((m, i) => (
                      <span key={i} title={`GW${m.gw} ${m.opp} (${m.isHome ? "H" : "A"}), ${m.minutes} minutes`} className={`rounded-lg py-1 text-center ${m.points >= 6 ? "bg-turf text-pitch" : "bg-paper"}`}>
                        <span className="tabular block font-bold leading-tight">{m.minutes ? m.points : "–"}</span>
                        <span className="block text-[10px] text-ink-2">{m.opp}</span>
                      </span>
                    ))}
                  </span>
                </div>
              ))}
              <p className="mt-2 text-xs text-ink-2">Oldest first. A dash means he did not play.</p>
            </div>
          ) : null}
        </section>
      </div>
      {a.pos !== b.pos ? (
        <p className="border-t border-line px-5 py-3 text-sm text-ink-2 sm:px-6">
          {a.name} is a {POS_SHORT[a.pos]} and {b.name} a {POS_SHORT[b.pos]}, so one cannot directly replace the other in a single transfer.
        </p>
      ) : null}
    </Card>
  );
}

function Names({ a, b }: { a: P; b: P }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
      {([[a, A], [b, B]] as const).map(([p, c]) => (
        <span key={p.id} className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm" style={{ background: c }} />
          <Shirt team={p.team} gk={p.pos === 1} className="h-6 w-6" />
          {p.name}
        </span>
      ))}
    </div>
  );
}
