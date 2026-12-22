// Small pieces for showing opponents and expected points, shared by several pages.

export type Fx = { opp: string; isHome: boolean; difficulty: number };
export type Run = {
  id: number; name: string; team: string; pos: number; price: number; own: number; form: number;
  flagged: boolean; news: string; total: number;
  gws: { gw: number; pts: number; fixtures: Fx[] }[];
};

export const money = (tenths: number) => `£${(tenths / 10).toFixed(1)}m`;
export const signed = (x: number, digits = 1) =>
  Math.abs(x) < 0.05 ? (0).toFixed(digits) : `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(digits)}`;

// FPL's own difficulty colours, from easy (green) to very hard (dark red)
export function diffClass(d: number) {
  if (d <= 2) return "bg-[#01FC7A] text-[#0E1A2B]";
  if (d === 3) return "bg-[#E7E7E7] text-[#0E1A2B]";
  if (d === 4) return "bg-[#FF1751] text-white";
  return "bg-[#80072D] text-white";
}

export const fxText = (f: Fx) => `${f.opp} (${f.isHome ? "H" : "A"})`;
export const fxList = (list: Fx[]) => (list.length ? list.map(fxText).join(" + ") : "No game");

/** One gameweek: opponent coloured by difficulty, expected points underneath. */
export function FixtureCell({ fixtures, pts, best = false }: { fixtures: Fx[]; pts: number; best?: boolean }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-line text-center">
      <div className={`overflow-hidden whitespace-nowrap px-0.5 py-1 text-[10px] font-semibold tracking-tight sm:text-[11px] ${fixtures.length ? diffClass(fixtures[0].difficulty) : "bg-paper text-ink-2"}`}>
        {fixtures.length === 0 ? "None" : null}
        {fixtures.map((f, i) => (
          <span key={i} className="block sm:inline">
            {i ? <span className="hidden sm:inline">+</span> : null}
            {f.opp}
            <span className="sm:hidden"> {f.isHome ? "H" : "A"}</span>
            {fixtures.length === 1 ? <span className="hidden sm:inline"> ({f.isHome ? "H" : "A"})</span> : null}
          </span>
        ))}
      </div>
      <div className={`tabular bg-white py-1 text-sm ${best ? "font-bold text-pitch" : "font-medium text-ink-2"}`}>{pts.toFixed(1)}</div>
    </div>
  );
}

export function DifficultyKey() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
      <span>Opponent difficulty:</span>
      {[2, 3, 4, 5].map((d) => (
        <span key={d} className="flex items-center gap-1">
          <span className={`h-3 w-3 rounded-sm ${diffClass(d)}`} />
          {d === 2 ? "easy" : d === 3 ? "medium" : d === 4 ? "hard" : "very hard"}
        </span>
      ))}
    </div>
  );
}
