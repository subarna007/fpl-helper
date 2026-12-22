# Training the expected-points model

```bash
pip install pandas numpy scikit-learn scipy lightgbm
sh download.sh                 # past seasons from two public datasets
python build.py                # one clean table: every player, every gameweek
python features.py             # inputs known before each deadline, and the previous formula for comparison
python backtest_and_fit.py     # back-test on unseen seasons, then fit on everything
python export.py               # writes web/app/api/_lib/model/*.json
```

`ratings_and_data.py` holds the club ratings, `parts.py` and `train.py` the models for each part of the
score. The app recomputes the same inputs from the live FPL API in `web/app/api/_lib/xpts.ts`.

Retrain once a season, or when FPL changes its scoring rules.
