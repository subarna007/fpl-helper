// Where a prediction comes from, and how predictions like it have turned out.

const GROUPS = [
  { key: "play", label: "Playing time", color: "#2a78d6", parts: ["minutes"] },
  { key: "goals", label: "Goals", color: "#1baf7a", parts: ["goals"] },
  { key: "assists", label: "Assists", color: "#eda100", parts: ["assists"] },
  { key: "def", label: "Defending", color: "#4a3aa7", parts: ["cleanSheet", "conceded", "saves", "defensive"] },
  { key: "bonus", label: "Bonus less cards", color: "#e34948", parts: ["bonus", "cards"] },
];

export type Parts = Record<string, number>;

export const sumParts = (list: Parts[]) => {
  const out: Parts = {};
  for (const p of list) for (const [k, v] of Object.entries(p)) out[k] = (out[k] ?? 0) + v;
  return out;
};

export function groupParts(parts: Parts) {
  return GROUPS.map((g) => ({ ...g, value: g.parts.reduce((s, k) => s + (parts[k] ?? 0), 0) }));
}

export function BreakdownKey() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {GROUPS.map((g) => (
        <span key={g.key} className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm" style={{ background: g.color }} />
          {g.label}
        </span>
      ))}
    </div>
  );
}

/** One stacked bar; `max` is the longest total on the page, so bars can be compared. */
export function BreakdownBar({ parts, max }: { parts: Parts; max: number }) {
  const list = groupParts(parts).filter((g) => g.value >= 0.05);
  return (
    <div className="flex h-7 w-full gap-[2px]" role="img" aria-label={list.map((g) => `${g.label} ${g.value.toFixed(1)}`).join(", ")}>
      {list.map((g, i) => (
        <span
          key={g.key}
          title={`${g.label}: ${g.value.toFixed(1)} points`}
          className={`h-full transition-[width] duration-300 hover:opacity-80 ${i === list.length - 1 ? "rounded-r" : ""}`}
          style={{ background: g.color, width: `${(g.value / Math.max(max, 0.1)) * 100}%` }}
        />
      ))}
    </div>
  );
}

// What really happened after predictions of each size: 56,000 single-match predictions from
// 2024/25 to 2026/27 GW16, each made by a model trained only on earlier seasons.
// [expected points, share scoring 2 or fewer, share scoring 6 or more, share scoring 10 or more]
const OUTCOMES = [
  [0, 1, 0, 0], [0.21, 0.987, 0.007, 0.001], [1.51, 0.848, 0.069, 0.015], [2.25, 0.739, 0.128, 0.026], [2.74, 0.64, 0.178, 0.037],
  [3.23, 0.592, 0.217, 0.052], [3.72, 0.515, 0.279, 0.067], [4.22, 0.467, 0.335, 0.084], [4.71, 0.467, 0.357, 0.157],
  [5.39, 0.436, 0.379, 0.167], [6.82, 0.3, 0.48, 0.27],
];

export function chances(pts: number) {
  const x = Math.max(0, Math.min(pts, OUTCOMES[OUTCOMES.length - 1][0]));
  const i = Math.max(1, OUTCOMES.findIndex((o) => o[0] >= x));
  const a = OUTCOMES[i - 1], b = OUTCOMES[i];
  const t = (x - a[0]) / (b[0] - a[0]);
  const at = (k: number) => a[k] + t * (b[k] - a[k]);
  return { low: at(1), good: at(2), haul: at(3) };
}

export const percent = (x: number) => (x < 0.01 ? "under 1%" : `${Math.round(x * 100)}%`);
