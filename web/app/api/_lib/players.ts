// One row per player for the Players table (see app/api/players/route.ts): season stats per 90,
// set-piece duties and the model's expected points for the next gameweek and the next five.
import { num } from "./fpl";
import { modelFor, targetGW } from "./xpts";

type Any = any;

export async function computePlayers(bootstrap: Any, fixtures: Any[]) {
  const model = await modelFor(bootstrap, fixtures);
  const startGW = targetGW(bootstrap);
  const lastEvent = Math.max(...bootstrap.events.map((e: Any) => e.id));
  const teams = new Map<number, Any>();
  for (const t of bootstrap.teams) teams.set(t.id, t);
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const r2 = (x: number) => Math.round(x * 100) / 100;

  const players = bootstrap.elements
    .filter((p: Any) => p.status !== "u" && p.can_select !== false)
    .map((p: Any) => {
      let next5 = 0, next1 = 0;
      for (let i = 0; i < 5 && startGW + i <= lastEvent; i++) {
        const v = model.predict(p, startGW + i).pts;
        if (i === 0) next1 = v;
        next5 += v;
      }
      const mins = num(p.minutes);
      const per90 = (x: number) => (mins > 0 ? (x * 90) / mins : 0);
      return {
        id: p.id,
        name: p.web_name,
        team: teams.get(p.team)?.short_name ?? "?",
        teamId: p.team,
        pos: p.element_type,
        price: p.now_cost,
        points: num(p.total_points),
        ppg: num(p.points_per_game),
        form: num(p.form),
        minutes: mins,
        starts: num(p.starts),
        goals: num(p.goals_scored),
        assists: num(p.assists),
        cleanSheets: num(p.clean_sheets),
        bonus: num(p.bonus),
        xg: num(p.expected_goals),
        xa: num(p.expected_assists),
        xg90: r2(num(p.expected_goals_per_90)),
        xa90: r2(num(p.expected_assists_per_90)),
        xgi90: r2(num(p.expected_goal_involvements_per_90)),
        dc90: r1(num(p.defensive_contribution_per_90)),
        saves90: r1(num(p.saves_per_90)),
        bonus90: r2(per90(num(p.bonus))),
        // goals and assists above or below what the chances were worth
        overperf: r1(num(p.goals_scored) + num(p.assists) - num(p.expected_goals) - num(p.expected_assists)),
        own: num(p.selected_by_percent),
        pen: p.penalties_order ?? null,
        corner: p.corners_and_indirect_freekicks_order ?? null,
        fk: p.direct_freekicks_order ?? null,
        status: p.status,
        news: p.news || "",
        next1: r1(next1),
        next5: r1(next5),
        value5: p.now_cost > 0 ? r2(next5 / (p.now_cost / 10)) : 0,
      };
    });
  return { startGW, players };
}
