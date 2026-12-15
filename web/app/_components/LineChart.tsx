"use client";

import { useEffect, useRef, useState } from "react";

// A small line chart: one x value per gameweek, a few named series, a legend, end labels
// and a hover tooltip that shows every series for the gameweek under the pointer.
export type Series = { name: string; color: string; values: (number | null)[]; dashed?: boolean };

export default function LineChart({
  labels,
  series,
  height = 260,
  unit = "pts",
}: {
  labels: (string | number)[];
  series: Series[];
  height?: number;
  unit?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  // draw at the real width so text stays readable on phones
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(300, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 500 ? Math.round(height * 0.8) : height, L = 32, R = 12, T = 14, B = 28;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const max = Math.max(10, ...all);
  const step = max > 120 ? 40 : max > 60 ? 20 : 10;
  const top = Math.ceil(max / step) * step;
  const n = labels.length;
  const x = (i: number) => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);

  const path = (vals: (number | null)[]) => {
    let d = "";
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <svg width="18" height="8" aria-hidden="true">
              <line x1="1" y1="4" x2="17" y2="4" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dashed ? "4 3" : undefined} strokeLinecap="round" />
            </svg>
            {s.name}
          </span>
        ))}
      </div>
      <div className="relative" ref={box}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={`Line chart of ${series.map((s) => s.name).join(", ")} by gameweek`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#E8ECE6" strokeWidth="1" />
              <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#51606F">{t}</text>
            </g>
          ))}
          {labels.map((lab, i) =>
            n * 26 <= W - L - R || i % 2 === 0 ? (
              <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#51606F">{lab}</text>
            ) : null
          )}
          {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#0E1A2B" strokeOpacity="0.25" strokeWidth="1" /> : null}
          {series.map((s) => (
            <path key={s.name} d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "5 4" : undefined} />
          ))}
          {series.map((s) =>
            s.values.map((v, i) =>
              v == null ? null : (
                <circle key={`${s.name}-${i}`} cx={x(i)} cy={y(v)} r={hover === i ? 4.5 : 2.5} fill={s.color} stroke="#fff" strokeWidth={hover === i ? 2 : 1} />
              )
            )
          )}
        </svg>
        {hover != null ? (
          <div
            className="pointer-events-none absolute top-1 z-10 min-w-[150px] rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: `${(x(hover) / W) * 100}%`, transform: x(hover) > W * 0.6 ? "translateX(calc(-100% - 10px))" : "translateX(10px)" }}
          >
            <div className="mb-1 font-semibold">GW {labels[hover]}</div>
            {series.map((s) => (
              <div key={s.name} className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-ink-2">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                  {s.name}
                </span>
                <span className="tabular font-semibold">{s.values[hover] ?? "–"} {unit}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
