import Link from "next/link";
import Card from "./Card";

// shown on pages that need a team ID before one has been entered
export default function NeedTeam({ what }: { what: string }) {
  return (
    <Card>
      <div className="p-6">
        <h2 className="font-display text-xl font-bold">Enter your team ID first</h2>
        <p className="mt-1 text-sm text-ink-2">{what}</p>
        <Link
          href="/"
          className="mt-4 inline-flex rounded-full bg-pitch px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-pitch-dark"
        >
          Enter team ID
        </Link>
      </div>
    </Card>
  );
}

export function Stat({ label, value, note, tone }: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl bg-paper px-4 py-3">
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div
        className={[
          "tabular font-display text-2xl font-bold leading-tight",
          tone === "good" ? "text-pitch" : tone === "bad" ? "text-[#B42318]" : "",
        ].join(" ")}
      >
        {value}
      </div>
      {note ? <div className="mt-0.5 text-xs text-ink-2">{note}</div> : null}
    </div>
  );
}

export const POS_SHORT = ["", "GK", "DEF", "MID", "FWD"];
export const CHIP_NAME: Record<string, string> = {
  wildcard: "Wildcard",
  freehit: "Free hit",
  bboost: "Bench boost",
  "3xc": "Triple captain",
};
