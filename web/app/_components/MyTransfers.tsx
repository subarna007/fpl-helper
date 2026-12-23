"use client";

// FPL hides transfers until the deadline, so the public squad is out of date once you have made some.
// Here the manager adds them himself; they are kept in his browser and dropped after the deadline.

import { useState } from "react";
import Link from "next/link";
import Card from "./Card";
import Shirt from "./Shirt";
import PlayerSearch, { usePlayerRows } from "./PlayerSearch";
import { POS_SHORT } from "./NeedTeam";
import { money } from "./Fixture";
import { useDashboard, type Added } from "../_state/DashboardContext";

type Mini = { id: number; name: string; team: string; pos: number; price: number };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const count = (n: number) => `${n} ${n === 1 ? "transfer" : "transfers"}`;

/** One line for the other pages, saying which squad they are using. */
export function TeamNote() {
  const { savedEntry, data } = useDashboard();
  if (!savedEntry || !data?.nextDeadline) return null;
  const n = Number(data.transfersAdded ?? 0);
  return (
    <p className="mb-4 text-sm text-ink-2">
      {n ? `Using your new team, with the ${count(n)} you added for GW${data.predictionGW}. ` : `Already made transfers for GW${data.predictionGW}? FPL hides them until the deadline. `}
      <Link href="/" className="font-semibold text-pitch hover:underline">{n ? "Edit them" : "Add them on My team"}</Link>
    </p>
  );
}

export default function MyTransfers({ onSaved }: { onSaved: () => void }) {
  const { data, added } = useDashboard();
  const [open, setOpen] = useState(false);
  if (!data?.nextDeadline) return null;
  const n = Number(data.transfersAdded ?? 0);

  return (
    <Card className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <p className="min-w-0 flex-1 basis-64 text-sm">
          {n ? (
            <>
              <b>Your new team is on.</b> Next GW, Squad, Planner, Transfers and Chips use the {count(n)} you added for GW{data.predictionGW}.
              Points still shows the team that played in GW{data.currentEvent}.
            </>
          ) : (
            <>
              <b>Seeing your old team?</b> FPL hides new transfers until the deadline ({when(data.nextDeadline)}). Add yours here and the whole site uses your new team.
            </>
          )}
        </p>
        {!open ? (
          <button type="button" onClick={() => setOpen(true)} className="rounded-full bg-pitch px-4 py-2 text-sm font-semibold text-white transition hover:bg-pitch-dark">
            {n ? "Edit transfers" : "Add my transfers"}
          </button>
        ) : null}
      </div>
      {open ? <Editor base={data.publicSquad} saved={added} close={() => setOpen(false)} onSaved={onSaved} /> : null}
    </Card>
  );
}

function Editor({ base, saved, close, onSaved }: { base: Mini[]; saved: Added | null; close: () => void; onSaved: () => void }) {
  const { saveAdded, data } = useDashboard();
  const { rows, failed } = usePlayerRows();
  const [moves, setMoves] = useState(saved?.moves ?? []);
  const [bank, setBank] = useState(saved?.bank != null ? (saved.bank / 10).toFixed(1) : "");
  const [out, setOut] = useState<Mini | null>(null);
  const [busy, setBusy] = useState(false);

  const info = new Map<number, Mini>(base.map((p) => [p.id, p]));
  for (const r of rows ?? []) info.set(r.id, r);

  let squad = base;
  for (const m of moves) {
    const inP = info.get(m.in);
    if (inP) squad = squad.map((p) => (p.id === m.out ? inP : p));
  }
  const clubs = new Map<string, number>();
  for (const p of squad) clubs.set(p.team, (clubs.get(p.team) ?? 0) + 1);
  const over = [...clubs].filter(([, k]) => k > 3).map(([t]) => t);
  const money10 = bank.trim() === "" ? null : Math.round(Number(bank) * 10);
  const badBank = money10 !== null && !(money10 >= 0 && money10 <= 9999);

  function add(inId: number) {
    if (!out) return;
    // selling someone you only just added is one transfer, not two
    const prev = moves.find((m) => m.in === out.id);
    const next = prev ? moves.map((m) => (m === prev ? { ...m, in: inId } : m)) : [...moves, { out: out.id, in: inId }];
    setMoves(next.filter((m) => m.out !== m.in));
    setOut(null);
  }

  async function save(list: Added["moves"]) {
    setBusy(true);
    await saveAdded(list, list.length ? money10 : null);
    setBusy(false);
    close();
    if (list.length) onSaved();
  }

  return (
    <div className="border-t border-line p-4 sm:p-5">
      {failed ? <p role="alert" className="mb-3 text-sm text-red-800">Could not load the player list. Close this and try again in a few minutes.</p> : null}
      {moves.length ? (
        <ul className="mb-4 grid gap-2">
          {moves.map((m) => (
            <li key={m.out} className="flex items-center gap-3 rounded-xl bg-paper px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="text-ink-2">{info.get(m.out)?.name ?? "…"}</span>
                <span aria-label="replaced by"> → </span>
                <b>{info.get(m.in)?.name ?? "…"}</b>
              </span>
              <button
                type="button"
                onClick={() => { setMoves(moves.filter((x) => x !== m)); setOut(null); }}
                aria-label={`Undo ${info.get(m.out)?.name ?? "transfer"}`}
                className="rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-ink-2 hover:border-ink hover:text-ink"
              >
                Undo
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {out ? (
        <div className="max-w-xl">
          <div className="mb-2 flex items-center justify-between gap-3 text-sm">
            <span>Who replaced <b>{out.name}</b>?</span>
            <button type="button" onClick={() => setOut(null)} className="font-semibold text-pitch hover:underline">Back</button>
          </div>
          <PlayerSearch
            key={out.id}
            rows={rows}
            label={`Player who replaced ${out.name}`}
            placeholder={`Search for a ${["", "goalkeeper", "defender", "midfielder", "forward"][out.pos]}`}
            pos={out.pos}
            exclude={squad.map((p) => p.id)}
            onPick={(p) => add(p.id)}
            autoFocus
          />
        </div>
      ) : (
        <>
          <p className="mb-2 text-sm">{moves.length ? "Tap another player you sold, or save." : "Tap a player you sold."}</p>
          <div className="grid gap-2">
            {[1, 2, 3, 4].map((pos) => (
              <div key={pos} className="grid grid-cols-[36px_1fr] items-start gap-2">
                <span className="pt-2 text-xs font-semibold text-ink-2">{POS_SHORT[pos]}</span>
                <div className="flex flex-wrap gap-1.5">
                  {squad.filter((p) => p.pos === pos).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setOut(p)}
                      className={`flex items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-3 text-sm font-semibold transition hover:border-pitch hover:bg-turf ${moves.some((m) => m.in === p.id) ? "border-pitch bg-turf" : "border-line bg-white"}`}
                    >
                      <Shirt team={p.team} gk={p.pos === 1} className="h-6 w-6" />
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {moves.length && over.length ? <p className="mt-4 text-sm text-red-800">More than three players from {over.join(", ")}. FPL does not allow that, so one of the transfers is probably wrong or missing.</p> : null}

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
        <label className="text-sm">
          <span className="font-semibold">Money left in the bank</span> <span className="text-ink-2">(optional)</span>
          <span className="mt-1 flex items-center gap-1.5">
            £
            <input
              value={bank}
              onChange={(e) => setBank(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))}
              inputMode="decimal"
              placeholder={(Number(data?.meta?.bank ?? 0) / 10).toFixed(1)}
              className="tabular w-20 rounded-lg border border-line bg-white px-3 py-1.5 outline-none focus:border-pitch"
            />
            m
          </span>
          <span className="mt-1 block max-w-xs text-xs text-ink-2">Copy it from the FPL app. Left empty, it is estimated from today&apos;s prices.</span>
        </label>
        <div className="flex gap-2">
          {saved ? (
            <button type="button" disabled={busy} onClick={() => save([])} className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink-2 hover:border-ink hover:text-ink">
              Remove all
            </button>
          ) : (
            <button type="button" onClick={close} className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink-2 hover:border-ink hover:text-ink">
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={busy || badBank || (!moves.length && !saved)}
            onClick={() => save(moves)}
            className="rounded-full bg-pitch px-5 py-2 text-sm font-semibold text-white transition hover:bg-pitch-dark disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save my new team"}
          </button>
        </div>
      </div>
    </div>
  );
}
