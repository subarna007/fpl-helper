import pandas as pd,numpy as np,math
from collections import defaultdict
R=pd.read_pickle('R.pkl');F=pd.read_pickle('F.pkl')
seas=sorted(R.season.unique());R['si']=R.season.map({s:i for i,s in enumerate(seas)})
R=R[(R.n>0)].sort_values(['si','GW','code']).drop_duplicates(['si','GW','code']).reset_index(drop=True)
# impute xG/xA where FPL did not publish them
ok=(R.expected_goals.fillna(0)+R.expected_assists.fillna(0)).groupby([R.si,R.GW]).transform('sum')>0
K={}
for p in (1,2,3,4):
  m=ok&(R.pos==p);kx=R.expected_goals[m].sum()/max(R.threat[m].sum(),1);ka=R.expected_assists[m].sum()/max(R.creativity[m].sum(),1)
  q=~ok&(R.pos==p);R.loc[q,'expected_goals']=R.threat[q]*kx;R.loc[q,'expected_assists']=R.creativity[q]*ka;K[p]=(kx,ka)
R['dcok']=R.si>=4
R['dchit']=np.where(R.dcok,(R.defensive_contribution.fillna(0)>=R.pos.map({1:1e9,2:10,3:12,4:12}))*1.,0)
R['y']=R.total_points-2*R.dchit
print('impute',K)
# --- team ratings: attack and defence updated after every match, carried over seasons
F['si']=F.season.map({s:i for i,s in enumerate(seas)});F=F.sort_values(['si','gw','ko'])
txg=R.groupby(['si','GW','tc']).expected_goals.sum()
def ratings(k=.05,wx=.7,carry=.75,promo=(.78,1.25),H=1.13,mu=1.42):
  A={};D={};snap={};ll=0;n=0;cur=-1;avg=mu
  for (si,gw),g in F.groupby(['si','gw']):
    if si!=cur:
      cur=si;tc=set(F.h[F.si==si])
      for t in tc:
        if t in A and si>0 and t in prev: A[t]=1+carry*(A[t]-1);D[t]=1+carry*(D[t]-1)
        else: A[t],D[t]=(promo if si>0 else (1,1))
      prev=tc
      mA=np.mean([A[t] for t in tc]);mD=np.mean([D[t] for t in tc])
      for t in tc:A[t]/=mA;D[t]/=mD
    snap[(si,gw)]=({t:A[t] for t in prev},{t:D[t] for t in prev},avg)
    g=g[g.hs.notna()]
    cnt=pd.concat([g.h,g.a]).value_counts();up=[]
    for h,a,hs,as_ in zip(g.h,g.a,g.hs,g.as_):
      for f,o,go,loc in ((h,a,hs,H),(a,h,as_,2-H)):
        m=avg*A[f]*D[o]*loc
        if si>=2: ll+=m-go*math.log(m);n+=1
        x=txg.get((si,gw,f),np.nan);x=x/cnt[f] if x==x else go
        up.append((f,o,(wx*x+(1-wx)*go),m))
    for f,o,ob,m in up:
      A[f]*=math.exp(k*(ob-m));D[o]*=math.exp(k*(ob-m));avg*=math.exp(.002*(ob-m))
  return snap,ll/n,(A,D,avg)
if __name__=='__main__':
  best=None
  for k in(.03,.045,.06,.08):
    for wx in(.7,.85):
      for c in(.7,.85):
        l=ratings(k,wx,c)[1]
        if best is None or l<best[0]:best=(l,k,wx,c)
  print(best)
  for H in(1.08,1.13,1.17):print(H,ratings(*best[1:],H=H)[1])
  for pr in((.7,1.3),(.78,1.25),(.85,1.15)):print(pr,ratings(*best[1:],promo=pr)[1])
