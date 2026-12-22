# FPL Helper

A web app for Fantasy Premier League managers. Enter your team ID and it shows your squad on a pitch,
the best captain options for this gameweek, and which transfers are worth making over the next few
gameweeks. It reads live data from the official FPL API, so it follows the current season.

**Live site: [fpl-helper-seven.vercel.app](https://fpl-helper-seven.vercel.app/)**

## What it does

| Page | What you get |
|---|---|
| Points | This gameweek's live points on the pitch, like the official app: each player's score, minutes and who is still to play, refreshed every minute, with the gameweek average and highest score |
| Next GW | Your squad for the next gameweek with projected points, a breakdown and reasons for each player, and a countdown to the deadline. Tap players to swap starters and bench or change the captain; one tap applies the best lineup. Below it, the best players you do not own, by position or under 10% ownership, with the points you would gain by swapping them in and whether you can afford them |
| Squad | Your starting XI and bench on a pitch, next opponent coloured by difficulty, captain and injury flags, rank, points, team value and bank, and the three best captain options |
| Planner | One clear piece of advice (who to sell and who to buy), then saving the transfer, making one or making two side by side with the points each is worth over the next 3 or 5 gameweeks. Each move shows both players week by week with their opponents, reasons for and against, your team after it, and other moves to consider. Free transfers are worked out from your history, so a -4 is only counted when you would really pay it |
| Transfers | Upgrades ranked by how much they improve your best XI and captain, compared week by week, and the players other managers are buying and selling most |
| Chips | Which chips you still have (one set for GW1–19, another for GW20–38), and the best week for each over the next 8 gameweeks: triple captain from your best captain's expected points, bench boost from your bench, free hit from how much a fresh squad would beat yours that week, wildcard from how much a fresh squad would beat yours over the next 6. Shows blanks and doubles, and warns when chips are about to expire |
| Review | Every gameweek you played against the best you could have scored with the same 15 (best legal XI and captain, in hindsight) and against the team of the week, with the points lost on the captain and on the lineup, a chart, and your earlier seasons |
| Fixtures | Fixture difficulty for every team over the next 5 or 8 gameweeks, rated by attack (goals expected), defence (clean sheet chance) or FPL's own rating; your squad's fixture runs and teams whose fixtures are getting easier or harder |
| Teams | How each club scores and concedes: goals by scorer position (goals by defenders are the best guide to set-piece danger), xG for and against, home and away, last six matches, penalty, corner and free-kick takers, the main attacking threats and the next five fixtures |
| Best squad | The best 15 the search finds within £100m and three players per club for the next 1, 3 or 5 gameweeks, with prices, expected points and how many of them you already own |
| Players | A sortable table of every player: expected points for the next gameweek and the next five, points per £m, xG, xA and defensive contributions per 90, goals against expected, ownership and set-piece duties, with filters for position, price and set-piece takers. Each player has a page with expected points for the next five fixtures, his last matches and his earlier seasons |
| Compare | Up to four players side by side: where their expected points come from, chance of starting, next five fixtures, value, and how often players with the same prediction really scored 6 or 10 |

The team ID is remembered in the browser, so you enter it once and every page uses it. On phones the
pages are in a tab bar at the bottom of the screen.

## Built with

Next.js (App Router), React, TypeScript and Tailwind CSS. The app's own API routes call the public FPL
API (`https://fantasy.premierleague.com/api`) on the server, which avoids browser CORS errors, so no API
key is needed.

```text
web/app/
  api/            server routes that read the FPL API and compute projections
  _components/    app shell, pitch, cards and icons
  _state/         the team being viewed, shared by all pages
  page.tsx        team ID entry and the squad view
  plan/ transfers/ chips/ review/ fixtures/ teams/ best-squad/ players/ player/[id]/
```

## Run it yourself

Requires Node.js 20 or newer.

```bash
cd web
npm install
npm run dev      # http://localhost:3000
```

To deploy your own copy, import this repository on [vercel.com](https://vercel.com), set **Root
Directory** to `web`, and deploy. No environment variables are needed.

## About the expected points

Expected points come from one trained model, `web/app/api/_lib/xpts.ts`, used by every page. It learned
from every player and gameweek from 2021/22 to 2026/27 gameweek 16 (about 140,000 rows).

| Part | How it is predicted |
|---|---|
| Playing time, goals, assists, bonus, cards, saves, defensive contributions | One small gradient-boosted tree model each (LightGBM), exported to JSON and run in TypeScript |
| Player form | Minutes, starts, xG, xA, goals, bonus and more, averaged over three windows (half-lives of 2.5, 8 and 25 matches), including last season |
| Clean sheets, goals conceded | Attack and defence ratings for each club from xG and goals, updated after every match and carried over between seasons |
| Injuries | FPL's news and expected return dates |

The parts are added up with the FPL scoring rules, so every prediction comes with a breakdown and
plain-language reasons.

**Back-test.** For each season the model was trained only on earlier seasons. "Previous" is the formula this
app used before, which only looked at this season's averages. The test covers players who had been starting
or were expected to score, from gameweek 5.

| Season | Error (RMSE), previous / new | Correlation with real points | Real points of the top 30 predicted | Same, 5 gameweeks ahead |
|---|---|---|---|---|
| 2024/25 | 2.57 / **2.46** | 0.41 / **0.48** | 4.3 / **4.7** | 3.7 / **4.2** |
| 2025/26 | 2.69 / **2.56** | 0.37 / **0.46** | 4.3 / **4.6** | 3.6 / **4.1** |
| 2026/27, GW5 to 16 | 2.58 / **2.53** | 0.45 / **0.48** | 4.5 / **4.6** | 3.6 / **3.9** |

The 2026/27 row uses the injury news published before each gameweek; the earlier seasons have none. Picking the
single best captain or eleven players is too noisy to separate the two: the new model was better in some seasons and
worse in others. Use the numbers to compare players, not as promises.

The training code is in [`training/`](training). Data: [vaastav/Fantasy-Premier-League](https://github.com/vaastav/Fantasy-Premier-League)
and [FPL Core Insights](https://github.com/olbauday/FPL-Core-Insights).

This is an unofficial tool and is not affiliated with the Premier League.
