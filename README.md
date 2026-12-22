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

Expected points come from one model, `web/app/api/_lib/xpts.ts`, used by every page. It follows the
FPL scoring rules part by part instead of combining "form" and fixture difficulty into one number:

| Part | How it is estimated |
|---|---|
| Playing time | Share of his club's matches he started, minutes per start, FPL injury and suspension news |
| Goals, assists | His xG and xA per 90 this season (shrunk towards a position average when he has few minutes), scaled by how many goals his team should score in this match |
| Team goals | Poisson model: each team's attack and defence from this season's xG (65%) and goals (35%), shrunk towards the league average early in the season, with home advantage measured from this season's results |
| Clean sheet, goals conceded, saves | Follow from the opponent's expected goals |
| Defensive contribution | How often he actually reached the target (10 actions for defenders, 12 for midfielders and forwards) in his matches, from the FPL match stats |
| Bonus, cards | His rates per 90 this season |

Each prediction comes with its breakdown and a list of plain-language reasons, shown when you tap a
player on the Next GW tab.

**Back-test.** The data were rewound to just before gameweeks 8, 9 and 10 of 2026/27 (343–362 players
who had started at least once) and each gameweek was predicted and compared with the real points:

| Gameweek | Mean prediction / mean actual | Mean absolute error | Correlation | Actual points of the top 30 predicted |
|---|---|---|---|---|
| 8 | 2.31 / 2.48 | 2.10 | 0.29 | 4.2 |
| 9 | 2.29 / 2.30 | 1.81 | 0.37 | 4.2 |
| 10 | 2.28 / 2.38 | 1.87 | 0.43 | 6.4 |

The previous heuristic had a mean absolute error of 5.6–5.8 and a correlation of 0.13–0.30 on the same
gameweeks, and points per game had 2.2–2.5 and 0.13–0.32. The back-test could not use historical injury
news, so it treats everyone as available. Football is noisy: use the numbers to compare players, not as
promises.

This is an unofficial tool and is not affiliated with the Premier League.
