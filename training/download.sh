#!/bin/sh
# Downloads the public data used for training into ./data
mkdir -p data/core && cd data || exit 1
V=https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data
C=https://raw.githubusercontent.com/olbauday/FPL-Core-Insights/main/data/2026-2027
for s in 2021-22 2022-23 2023-24 2024-25 2025-26 2026-27; do
  for f in gws/merged_gw.csv players_raw.csv teams.csv fixtures.csv; do curl -sL -o "$s-$(basename $f)" "$V/$s/$f"; done
done
curl -sL -o core/players.csv "$C/players.csv"
for g in $(seq 1 16); do
  for k in player_gameweek_stats playerstats; do curl -sL -o "core/$k-$g.csv" "$C/By%20Gameweek/GW$g/$k.csv"; done
  curl -sL -o "core/fx-$g.csv" "$C/By%20Gameweek/GW$g/fixtures.csv"
done
