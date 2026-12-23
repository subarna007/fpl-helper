import { NextResponse } from "next/server";
import { modelFor, targetGW, type Model } from "../_lib/xpts";
import { FPL_HEADERS, getNextSquad } from "../_lib/picks";

// shared expected-points model (app/api/_lib/xpts.ts), built once per request
let XP: Model | null = null;
const xp = (p: any, gw: number) => (XP ? XP.predict(p, gw).pts : 0);


const FPL = "https://fantasy.premierleague.com/api";

async function fetchJson(path: string) {
  const r = await fetch(`${FPL}${path}`, { cache: "no-store", headers: FPL_HEADERS });
  if (!r.ok) throw new Error(`FPL request failed: ${r.status}`);
  return r.json();
}

// ---- Projection helpers (inline, no imports) ----
function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

function riskMultiplier(p: any) {
  if (p.status && p.status !== "a") return 0.55;
  const chance = p.chance_of_playing_next_round;
  if (chance != null) {
    const c = Number(chance);
    if (c < 50) return 0.6;
    if (c < 75) return 0.78;
    if (c < 100) return 0.92;
  }
  return 1.0;
}

function minutesMultiplier(minutes: number) {
  if (minutes > 1700) return 1.1;
  if (minutes > 1200) return 1.03;
  if (minutes > 700) return 0.98;
  if (minutes > 300) return 0.85;
  return 0.7;
}

function diffMultiplier(d: number) {
  if (d <= 2) return 1.1;
  if (d === 3) return 1.0;
  if (d === 4) return 0.92;
  return 0.86;
}

function posMultiplier(pos: number) {
  if (pos === 4) return 1.25;
  if (pos === 3) return 1.15;
  if (pos === 2) return 0.95;
  return 0.75;
}

function getFixture(fixtures: any[], teamId: number, gw: number) {
  const fx = fixtures.find(
    (f) => f.event === gw && (f.team_h === teamId || f.team_a === teamId)
  );
  if (!fx) return null;
  const isHome = fx.team_h === teamId;
  return {
    isHome,
    oppId: isHome ? fx.team_a : fx.team_h,
    difficulty: isHome ? fx.team_h_difficulty : fx.team_a_difficulty,
  };
}



function riskTag(p: any) {
  if (p.status && p.status !== "a") return "injury";
  const c = p.chance_of_playing_next_round;
  if (c != null) {
    const n = Number(c);
    if (n < 50) return "injury";
    if (n < 75) return "doubt";
    if (n < 100) return "risk";
  }
  return "ok";
}
// -----------------------------------------------

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const entry = (searchParams.get("entry") ?? "").trim();
  if (!entry) return NextResponse.json({ error: "Enter your team ID." }, { status: 400 });
  if (!/^\d{1,9}$/.test(entry)) {
    return NextResponse.json({ error: "A team ID is a number, for example 28935." }, { status: 400 });
  }
  try {
    return await buildDashboard(entry, searchParams);
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("404") || msg.startsWith("No team found")) {
      return NextResponse.json(
        { error: `No team found for ID ${entry}, or it has no picks yet this season.` },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "The FPL website did not answer. It may be updating between gameweeks; try again in a few minutes." },
      { status: 502 }
    );
  }
}

async function buildDashboard(entry: string, params: URLSearchParams) {

  const [bootstrap, fixtures, entryInfo] = await Promise.all([
    fetchJson("/bootstrap-static/"),
    fetchJson("/fixtures/"),
    fetchJson(`/entry/${entry}/`),
  ]);
  XP = await modelFor(bootstrap, fixtures);
  const startGW = targetGW(bootstrap);

  const currentEvent =
    bootstrap.events.find((e: any) => e.is_current)?.id ??
    bootstrap.events.find((e: any) => e.is_next)?.id ??
    1;

  const { picks, basePicks, bank, made } = await getNextSquad({
    entry, gw: Number(currentEvent), nextGW: startGW, params, bootstrap, fetchJson,
  });

  const teamsById = new Map<number, any>();
  for (const t of bootstrap.teams) teamsById.set(t.id, t);

  const elementsById = new Map<number, any>();
  for (const e of bootstrap.elements) elementsById.set(e.id, e);

  const captainPick = picks.find((p) => p.is_captain);
  const vicePick = picks.find((p) => p.is_vice_captain);

  const squad = picks
    .map((pk) => {
      const raw = elementsById.get(pk.element);
      if (!raw) return null;

      const team = teamsById.get(raw.team);
      const fx = getFixture(fixtures, raw.team, startGW);
      const opp = fx ? teamsById.get(fx.oppId) : null;

      return {
        id: raw.id,
        name: raw.web_name,
        teamShort: team?.short_name ?? "UNK",
        teamId: raw.team,
        pos: raw.element_type,
        price: raw.now_cost,
        form: Number(raw.form ?? 0),
        minutes: Number(raw.minutes ?? 0),
        totalPoints: Number(raw.total_points ?? 0),
        ownership: Number(raw.selected_by_percent ?? 0),
        risk: riskTag(raw),
        nextFixture: fx
          ? {
              isHome: fx.isHome,
              oppShort: opp?.short_name ?? "UNK",
              difficulty: fx.difficulty ?? 3,
            }
          : null,
      };
    })
    .filter(Boolean);

  const captaincy = squad
    .map((sp: any) => {
      const raw = elementsById.get(sp.id);
      const pr = XP!.predict(raw, startGW);
      const xPts = pr.pts;
      return {
        reasons: pr.reasons,
        parts: pr.parts,
        id: sp.id,
        name: sp.name,
        teamShort: sp.teamShort,
        xPts: Number(xPts.toFixed(2)),
        ownership: sp.ownership,
        risk: sp.risk,
        fixture: sp.nextFixture,
      };
    })
    .sort((a: any, b: any) => b.xPts - a.xPts)
    .slice(0, 3);

  const meta = {
    teamValue: Number(entryInfo.last_deadline_value ?? 0),
    bank,
    overallRank: Number(entryInfo.summary_overall_rank ?? 0),
    transfersAvailable: 1,
    captain: captainPick ? captainPick.element : null,
    viceCaptain: vicePick ? vicePick.element : null,
    teamName: String(entryInfo.name ?? ""),
    manager: [entryInfo.player_first_name, entryInfo.player_last_name].filter(Boolean).join(" "),
    overallPoints: Number(entryInfo.summary_overall_points ?? 0),
    gwPoints: Number(entryInfo.summary_event_points ?? 0),
  };

  return NextResponse.json({
    entry,
    currentEvent,
    predictionGW: startGW,
    // null once the season has no deadline left
    nextDeadline: bootstrap.events.find((e: any) => e.is_next)?.deadline_time ?? null,
    transfersAdded: made,
    // the squad FPL shows in public, before any transfers the manager added himself
    publicSquad: basePicks.map((pk) => {
      const p = elementsById.get(pk.element);
      return { id: pk.element, name: p?.web_name ?? "Unknown", team: teamsById.get(p?.team)?.short_name ?? "UNK", pos: p?.element_type ?? 0, price: Number(p?.now_cost ?? 0) };
    }),
    meta,
    squad,
    captaincy,
  });
}
