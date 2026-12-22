import pandas as pd,numpy as np,lightgbm as lgb,warnings;warnings.filterwarnings('ignore')
D=pd.read_pickle('D.pkl')
def prep(D):
  D=D.copy()
  L=dict(f=.5**(1/2.5),m=.5**(1/8),s=.5**(1/25))
  for h in 'fms':
    w=D['g_'+h].clip(lower=1e-6);M=D['minutes_'+h]
    D['sr_'+h]=D['starts_'+h]/(w+.5);D['mg_'+h]=M/(w+.5);D['ap_'+h]=D['app_'+h]/(w+.5);D['p6_'+h]=D['p60_'+h]/(w+.5)
    D['ypg_'+h]=D['y_'+h]/(w+.5)
    K={'f':180,'m':270,'s':450}[h]
    for s,nm in(('expected_goals','xg'),('expected_assists','xa'),('goals_scored','go'),('assists','as'),('bonus','bo'),('bps','bp'),('saves','sv'),('yellow_cards','yc'),('influence','inf'),('y','yp')):
      pr=D.groupby('pos')[s+'_s'].transform('sum')/D.groupby('pos').minutes_s.transform('sum')
      D[nm+'_'+h]=(D[s+'_'+h]+pr*K)/(M+K)*90
  D['lsel']=np.log(D.selp.clip(lower=1e-4));D['ppg_s']=0
  return D
D=prep(D)
FE=['pos','value','lsel','lastmin','laststart','gseen','muf','mua','home','cs','att','dfn']+[f'{a}_{h}' for h in 'fms' for a in('g','sr','mg','ap','p6','ypg','xg','xa','go','as','bo','bp','sv','yc','inf','yp')]
FE_NM=[f for f in FE if f!='lsel']
D['yn']=D.y/D.n
def fit(tr,fe,y,obj='regression',nl=15,nt=400,lr=.03,mc=300,seeds=1,mono=None):
  return [lgb.train(dict(objective=obj,num_leaves=nl,learning_rate=lr,min_data_in_leaf=mc,feature_fraction=.5,bagging_fraction=.7,bagging_freq=1,lambda_l2=5,verbose=-1,num_threads=2,seed=s),lgb.Dataset(tr[fe],y),nt) for s in range(seeds)]
pr=lambda ms,d,fe:np.mean([m.predict(d[fe]) for m in ms],0)
def score(d,p,y='total_points'):
  d=d.assign(p=p);d=d[(d.sr_m>.05)|(d.old>1.5)]
  g=d.groupby(['si','GW']);r=dict(rmse=np.sqrt(((d.p-d[y])**2).mean()),mae=(d.p-d[y]).abs().mean(),bias=(d.p-d[y]).mean(),r=np.mean([a.p.corr(a[y]) for _,a in g]),top30=np.mean([a.nlargest(30,'p')[y].mean() for _,a in g]))
  xi=[];cap=[]
  for _,a in g:
    s=0
    for po,k in((1,1),(2,4),(3,4),(4,2)):s+=a[a.pos==po].nlargest(k,'p')[y].sum()
    c=a.nlargest(1,'p')[y].iloc[0];xi.append(s+c);cap.append(c)
  r['xi']=np.mean(xi);r['cap']=np.mean(cap);r['n']=len(d);return r
if __name__=='__main__':
  out=[]
  for te in(3,4,5):
    tr=D[(D.si<te)&(D.si>=0)&~((D.si==0)&(D.GW<6))];d=D[(D.si==te)&(D.GW>=5)&D.old.notna()].copy()
    dc=np.where(d.dcok,2*(d.dchit_m+.15*(d.pos>1)*3*d.sr_m)/(d.dcn_m+3)*d.sr_m,0)*d.n
    out.append((te,'old formula',score(d,d.old)))
    ppg=(d.y_s+0)/(d.g_s+.5);out.append((te,'avg pts/game',score(d,ppg*d.n+dc)))
    for nm,fe in(('gbm',FE),('gbm no ownership',FE_NM)):
      m=fit(tr,fe,tr.yn);out.append((te,nm,score(d,pr(m,d,fe)*d.n+dc)))
    m=fit(tr,FE,tr.yn,nl=7,nt=600);out.append((te,'gbm small',score(d,pr(m,d,FE)*d.n+dc)))
    from sklearn.linear_model import Ridge
    from sklearn.pipeline import make_pipeline;from sklearn.preprocessing import StandardScaler
  o=pd.DataFrame([dict(te=a,m=b,**c) for a,b,c in out]);print(o.round(3).to_string())
