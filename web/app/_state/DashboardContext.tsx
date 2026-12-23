"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

const KEY = "fpl_entry";
const MOVES_KEY = "fpl_moves";

/** Transfers made for the coming gameweek, which FPL hides until its deadline. `bank` is in £0.1m. */
export type Added = { entry: string; gw: number; moves: { out: number; in: number }[]; bank: number | null };

function readAdded(entry: string): Added | null {
  try {
    const a = JSON.parse(localStorage.getItem(MOVES_KEY) ?? "null");
    return a && a.entry === entry && Array.isArray(a.moves) && a.moves.length ? a : null;
  } catch {
    return null;
  }
}

function queryFor(entry: string, a: Added | null) {
  const q = new URLSearchParams({ entry });
  if (a && a.entry === entry && a.moves.length) {
    q.set("for", String(a.gw));
    q.set("moves", a.moves.map((m) => `${m.out}-${m.in}`).join(","));
    if (a.bank !== null) q.set("bank", String(a.bank));
  }
  return q.toString();
}

type DashboardState = {
  entry: string;
  setEntry: (v: string) => void;
  /** the team ID that loaded successfully and is remembered across pages */
  savedEntry: string;
  /** query string for any API that needs the squad: the team ID plus transfers added by hand */
  teamQuery: string;
  added: Added | null;
  saveAdded: (moves: Added["moves"], bank: number | null) => Promise<void>;
  data: any;
  loading: boolean;
  error: string | null;
  load: (id?: string) => Promise<void>;
  reset: () => void;
  changeTeam: () => void;
};

const DashboardContext = createContext<DashboardState | null>(null);

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const [entry, setEntry] = useState("");
  const [savedEntry, setSavedEntry] = useState("");
  const [data, setData] = useState<any>(null);
  const [added, setAdded] = useState<Added | null>(null);
  const latest = useRef(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(id?: string) {
    const value = (id ?? entry).trim();
    if (!value) return;
    const turn = ++latest.current;
    let mine = readAdded(value);

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/dashboard?${queryFor(value, mine)}`);
      const text = await res.text();
      if (!res.ok) {
        let msg = text.slice(0, 200);
        try {
          msg = JSON.parse(text).error ?? msg;
        } catch {}
        throw new Error(msg);
      }
      if (turn !== latest.current) return;
      const next = JSON.parse(text);
      // the deadline has passed, so FPL now shows the real squad
      if (mine && mine.gw !== next.predictionGW) {
        mine = null;
        try {
          localStorage.removeItem(MOVES_KEY);
        } catch {}
      }
      setAdded(mine);
      setData(next);
      setSavedEntry(value);
      try {
        localStorage.setItem(KEY, value);
      } catch {}
    } catch (e: any) {
      if (turn !== latest.current) return;
      setError(e?.message ?? "Could not load that team");
      setData(null);
    } finally {
      if (turn === latest.current) setLoading(false);
    }
  }

  async function saveAdded(moves: Added["moves"], bank: number | null) {
    const gw = Number(data?.predictionGW);
    if (!savedEntry || !gw) return;
    try {
      if (moves.length) localStorage.setItem(MOVES_KEY, JSON.stringify({ entry: savedEntry, gw, moves, bank }));
      else localStorage.removeItem(MOVES_KEY);
    } catch {}
    await load(savedEntry);
  }

  // reopen the last team automatically
  useEffect(() => {
    let saved = "";
    try {
      saved = localStorage.getItem(KEY) ?? "";
    } catch {}
    if (saved) {
      setEntry(saved);
      setAdded(readAdded(saved));
      setSavedEntry(saved);
      load(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function reset() {
    setData(null);
    setError(null);
  }

  function changeTeam() {
    setData(null);
    setError(null);
    setEntry("");
    setSavedEntry("");
    setAdded(null);
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(MOVES_KEY);
    } catch {}
    if (typeof window !== "undefined" && window.location.pathname !== "/") {
      window.location.href = "/";
    }
  }

  return (
    <DashboardContext.Provider
      value={{ entry, setEntry, savedEntry, teamQuery: savedEntry ? queryFor(savedEntry, added) : "", added, saveAdded, data, loading, error, load, reset, changeTeam }}
    >
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error("useDashboard must be used inside DashboardProvider");
  return ctx;
}
