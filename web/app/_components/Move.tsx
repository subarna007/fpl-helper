import Link from "next/link";
import Shirt from "./Shirt";
import { FixtureCell, money, signed, type Run } from "./Fixture";
import { ArrowIcon } from "./Icons";
import { POS_SHORT } from "./NeedTeam";

export type Reason = { good: boolean; text: string };

function Side({ p, kind }: { p: Run; kind: "out" | "in" }) {
  return (
    <Link href={`/player/${p.id}`} className="group flex min-w-0 flex-1 flex-col items-center text-center" title={`${p.name}: open player page`}>
      <span className={`text-xs font-semibold ${kind === "in" ? "text-pitch" : "text-[#B42318]"}`}>{kind === "in" ? "Buy" : "Sell"}</span>
      <Shirt team={p.team} gk={p.pos === 1} className={`mt-1 h-14 w-14 ${kind === "out" ? "opacity-60" : ""}`} />
      <span className="mt-1 w-full truncate font-display text-xl font-bold leading-tight group-hover:text-pitch">{p.name}</span>
      <span className="tabular text-xs text-ink-2">
        {p.team} {POS_SHORT[p.pos]}, {money(p.price)}
      </span>
    </Link>
  );
}

/** Sell one player, buy another: both side by side, then each gameweek compared. */
export function MoveCompare({ out, into, reasons }: { out: Run; into: Run; reasons: Reason[] }) {
  const cols = { gridTemplateColumns: `minmax(52px,1.1fr) repeat(${into.gws.length}, minmax(0,1fr)) 36px` };
  const row = (p: Run, other: Run) => (
    <div className="grid items-center gap-1 sm:gap-1.5" style={cols}>
      <span className="truncate text-sm font-semibold">{p.name}</span>
      {p.gws.map((g, i) => (
        <FixtureCell key={g.gw} fixtures={g.fixtures} pts={g.pts} best={g.pts > (other.gws[i]?.pts ?? 0)} />
      ))}
      <span className={`tabular text-right font-display text-lg font-bold ${p.total > other.total ? "text-pitch" : "text-ink-2"}`}>{p.total.toFixed(1)}</span>
    </div>
  );
  return (
    <div>
      <div className="flex items-center gap-2">
        <Side p={out} kind="out" />
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-turf text-pitch">
          <ArrowIcon className="h-5 w-5" />
        </span>
        <Side p={into} kind="in" />
      </div>

      <div className="mt-5 grid gap-1.5">
        <div className="grid gap-1 text-xs sm:gap-1.5 text-ink-2" style={cols}>
          <span>Points</span>
          {into.gws.map((g) => (
            <span key={g.gw} className="text-center">GW{g.gw}</span>
          ))}
          <span className="text-right">Total</span>
        </div>
        {row(into, out)}
        {row(out, into)}
        <div className="grid gap-1 text-sm sm:gap-1.5" style={cols}>
          <span className="text-xs text-ink-2">Difference</span>
          {into.gws.map((g, i) => {
            const d = g.pts - out.gws[i].pts;
            return (
              <span key={g.gw} className={`tabular text-center font-semibold ${d >= 0.05 ? "text-pitch" : d <= -0.05 ? "text-[#B42318]" : "text-ink-2"}`}>
                {signed(d)}
              </span>
            );
          })}
          <span className={`tabular text-right font-semibold ${into.total >= out.total ? "text-pitch" : "text-[#B42318]"}`}>{signed(into.total - out.total)}</span>
        </div>
      </div>

      {reasons.length ? <Reasons list={reasons} /> : null}
    </div>
  );
}

export function Reasons({ list }: { list: Reason[] }) {
  const good = list.filter((r) => r.good), bad = list.filter((r) => !r.good);
  const block = (title: string, items: Reason[], cls: string) =>
    items.length ? (
      <div>
        <div className={`text-sm font-semibold ${cls}`}>{title}</div>
        <ul className="mt-1 grid list-disc gap-1 pl-4 text-sm leading-snug text-ink marker:text-ink-2">
          {items.map((r) => <li key={r.text}>{r.text}</li>)}
        </ul>
      </div>
    ) : null;
  return (
    <div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
      {block("Why it helps", good, "text-pitch")}
      {block("What to weigh up", bad, "text-[#B42318]")}
    </div>
  );
}
