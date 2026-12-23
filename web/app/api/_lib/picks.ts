// Picks for the current gameweek, falling back to the previous one.
// Before a gameweek deadline the "next" gameweek has no picks yet (the API returns 404),
// and right at the start of a season the first deadline may not have passed.
export async function getPicks(
  entry: string,
  gw: number,
  fetchJson: (path: string) => Promise<any>
) {
  const tries = [gw, gw - 1].filter((g) => g >= 1);
  let lastError: unknown = null;
  for (const g of tries) {
    try {
      return await fetchJson(`/entry/${entry}/event/${g}/picks/`);
    } catch (e) {
      lastError = e;
    }
  }
  const msg = String((lastError as any)?.message ?? lastError);
  if (msg.includes("404")) {
    throw new Error(`No team found for ID ${entry}, or it has no picks yet this season.`);
  }
  throw lastError instanceof Error ? lastError : new Error(msg);
}

// The FPL API sometimes rejects requests without a browser-like User-Agent.
export const FPL_HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; fpl-helper)" };

// ---- the squad for the coming gameweek ----
// FPL keeps transfers private until the deadline, so the public picks still show the old squad.
// The manager can tell us what he changed: ?for=17&moves=OUT-IN,OUT-IN&bank=12 (bank in £0.1m).
// The changes only count for gameweek `for`; once its deadline passes FPL publishes the real squad.
export type Move = { out: number; in: number };

export function readMoves(params: URLSearchParams, nextGW: number): { moves: Move[]; bank: number | null } {
  if (Number(params.get("for")) !== nextGW) return { moves: [], bank: null };
  const moves = (params.get("moves") ?? "")
    .split(",")
    .map((m) => /^(\d{1,5})-(\d{1,5})$/.exec(m))
    .filter((m) => m !== null)
    .slice(0, 30)
    .map((m) => ({ out: Number(m[1]), in: Number(m[2]) }));
  const bank = params.get("bank");
  return { moves, bank: moves.length && bank && /^\d{1,4}$/.test(bank) ? Number(bank) : null };
}

/** Put the new players in the old ones' places. Moves that do not fit the squad are left out. */
export function applyMoves(picks: any[], bank: number, moves: Move[], elements: Map<number, any>) {
  let list = picks;
  let money = bank;
  let made = 0;
  for (const m of moves) {
    const outP = elements.get(m.out), inP = elements.get(m.in);
    if (!outP || !inP || outP.element_type !== inP.element_type) continue;
    if (!list.some((pk) => pk.element === m.out) || list.some((pk) => pk.element === m.in)) continue;
    const old = list.find((pk) => pk.element === m.out);
    money += Number(old.selling_price ?? outP.now_cost) - Number(inP.now_cost);
    list = list.map((pk) => (pk.element === m.out ? { ...pk, element: m.in, selling_price: undefined } : pk));
    made++;
  }
  return { picks: list, bank: Math.max(0, money), made };
}

export async function getNextSquad(opts: {
  entry: string;
  gw: number;
  nextGW: number;
  params: URLSearchParams;
  bootstrap: any;
  fetchJson: (path: string) => Promise<any>;
  /** picks for `gw`, when the caller already has them */
  current?: any;
}) {
  const { entry, gw, nextGW, params, bootstrap, fetchJson } = opts;
  let resp = opts.current ?? (await getPicks(entry, gw, fetchJson));
  // a free hit squad lasts one gameweek, then the squad from the week before comes back
  if (resp.active_chip === "freehit" && nextGW > gw && gw > 1) {
    resp = await fetchJson(`/entry/${entry}/event/${gw - 1}/picks/`);
  }
  const elements = new Map<number, any>();
  for (const e of bootstrap.elements) elements.set(e.id, e);
  const asked = readMoves(params, nextGW);
  const done = applyMoves(resp.picks, Number(resp.entry_history?.bank ?? 0), asked.moves, elements);
  return { ...done, bank: done.made && asked.bank !== null ? asked.bank : done.bank, basePicks: resp.picks as any[], resp };
}
