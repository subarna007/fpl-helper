import pandas as pd,numpy as np
S=['2021-22','2022-23','2023-24','2024-25','2025-26','2026-27'];P={'GK':1,'GKP':1,'DEF':2,'MID':3,'FWD':4}
ST=['minutes','starts','total_points','goals_scored','assists','clean_sheets','goals_conceded','saves','bonus','bps','yellow_cards','red_cards','own_goals','penalties_saved','penalties_missed','expected_goals','expected_assists','expected_goals_conceded','threat','creativity','influence','defensive_contribution']
rows=[];fx=[]
for s in S:
  t=pd.read_csv(f'data/{s}-teams.csv');id2c=dict(zip(t.id,t.code));n2c=dict(zip(t.name,t.code))
  p=pd.read_csv(f'data/{s}-players_raw.csv');e2=p.set_index('id')
  d=pd.read_csv(f'data/{s}-merged_gw.csv');d=d[d.position.isin(P)].drop_duplicates(['element','fixture'])
  for c in ST:
    if c not in d: d[c]=np.nan
    d[c]=pd.to_numeric(d[c],errors='coerce')
  d['pos']=d.position.map(P);d['code']=d.element.map(e2.code);d['tc']=d.team.map(n2c);assert d.tc.notna().all()
  if s=='2021-22': d['starts']=(d.minutes>=60).astype(float)
  d['p60']=(d.minutes>=60)*1.;d['app']=(d.minutes>0)*1.
  d['season']=s
  g=d.groupby(['season','code','GW']);a=g[ST+['p60','app']].sum(min_count=1)
  a['n']=g.size();a['pos']=g.pos.first();a['tc']=g.tc.last();a['value']=g.value.last();a['sel']=g.selected.last();a['el']=g.element.last();a['xp_fpl']=g.xP.mean();a['name']=g.name.last()
  rows.append(a.reset_index())
  f=pd.read_csv(f'data/{s}-fixtures.csv');f=f[f.event.notna()]
  F=pd.DataFrame(dict(season=s,gw=f.event.astype(int),h=f.team_h.map(id2c),a=f.team_a.map(id2c),hs=f.team_h_score,as_=f.team_a_score,ko=f.kickoff_time,hd=f.team_h_difficulty,ad=f.team_a_difficulty))
  fx.append(F)
R=pd.concat(rows);F=pd.concat(fx).reset_index(drop=True)
# GW11-16 of this season
C=pd.read_csv('data/core/players.csv').set_index('player_id')
for g in range(11,17):
  m=pd.read_csv(f'data/core/fx-{g}.csv')
  for _,r in m.iterrows():
    if not str(r.get('tournament','prem')).lower().startswith('prem'): continue
    k=(F.season=='2026-27')&(F.h==r.home_team)&(F.a==r.away_team);
    if k.sum()!=1: print('nofix',g,r.home_team,r.away_team,k.sum());continue
    F.loc[k,['gw','hs','as_']]=[g,r.home_score,r.away_score]
for g in range(11,17):
  d=pd.read_csv(f'data/core/player_gameweek_stats-{g}.csv');d=d[d.id.isin(C.index)]
  prev=pd.read_csv(f'data/core/playerstats-{g-1}.csv').set_index('id');cur=pd.read_csv(f'data/core/playerstats-{g}.csv').set_index('id')
  o=pd.DataFrame(dict(season='2026-27',code=d.id.map(C.player_code),GW=g))
  for c in ST: o[c]=pd.to_numeric(d[c],errors='coerce') if c in d else np.nan
  o['total_points']=d.event_points
  o['tc']=d.id.map(C.team_code);o['pos']=d.id.map(C.position).map({'Goalkeeper':1,'Defender':2,'Midfielder':3,'Forward':4})
  k=F[(F.season=='2026-27')&(F.gw==g)];cnt=pd.concat([k.h,k.a]).value_counts();o['n']=o.tc.map(cnt).fillna(0).astype(int)
  o['p60']=(o.minutes>=60)*1.;o['app']=(o.minutes>0)*1.
  o['value']=d.now_cost*10;o['sel']=d.selected_by_percent*1e5;o['el']=d.id;o['name']=d.web_name
  o=o[(o.n>0)]; 
  print(g,len(o),o.total_points.sum(),o.goals_scored.sum(),o.expected_goals.sum(),(k.hs+k.as_).sum(),o.minutes.max(),o.starts.sum())
  R=pd.concat([R,o])
R=R.reset_index(drop=True)
R['selp']=R.sel/(R.groupby(['season','GW']).sel.transform('sum')/15)
R.to_pickle('R.pkl');F.to_pickle('F.pkl')
print(R.groupby('season')[['expected_goals','goals_scored','starts','defensive_contribution','minutes']].sum(),R.groupby(['season','n']).size().unstack())
x=R[R.season=='2022-23'].groupby('GW').expected_goals.sum();print(x.tolist())
