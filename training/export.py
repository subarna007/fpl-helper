import pickle,json,numpy as np,pandas as pd,math
import train
from train import MIN,RT
from ratings_and_data import R,F,seas,ratings
cfg=json.load(open('cfg.json'));M=pickle.load(open('M.pkl','rb'))
g=lambda x:float(f'{x:.5g}')
trees={}
for k,ms in M.items():
  m=ms[0].dump_model();fe=m['feature_names'];T=[]
  for t in m['tree_info']:
    f,th,l,r,v=[],[],[],[],[]
    def walk(n):
      if 'leaf_value' in n and 'split_feature' not in n:
        v.append(g(n['leaf_value']));return -len(v)
      i=len(f);f.append(n['split_feature']);assert n['decision_type']=='<=';th.append(float(f"{n['threshold']:.7g}"));l.append(0);r.append(0)
      l[i]=walk(n['left_child']);r[i]=walk(n['right_child']);return i
    walk(t['tree_structure']);T.append([f,th,l,r,v])
  trees[k]=dict(link='exp' if k in('goals_scored','assists','bonus','cards','saves') else 'logit',features=fe,trees=T)
# player state at the end of 2025-26
SS=['minutes','starts','app','p60','expected_goals','expected_assists','goals_scored','bonus','bps','saves','yellow_cards','dchit','dcn','defensive_contribution','influence','assists']
R['dcn']=np.where(R.dcok,R.starts,0)
for s in SS:R[s]=R[s].fillna(0)
LAM=[.5**(1/h) for h in(2.5,8,25)]
Q=R[(R.si<=4)];V=Q[SS].values.astype(float);st={}
for i,(c,si,n) in enumerate(zip(Q.code.values,Q.si.values,Q.n.values)):
  z=st.get(c)
  if z is None:z=[np.zeros((3,17)),si,0,0]
  if z[1]!=si:
    for j in range(3):z[0][j]*=LAM[j]**(8+38*(si-z[1]-1))
    z[1]=si
  for j in range(3):z[0][j]*=LAM[j]**n;z[0][j,:-1]+=V[i];z[0][j,-1]+=n
  z[2]=V[i,0]/n;z[3]=V[i,1]/n;st[c]=z
sg=lambda x:0 if x<1e-4 else float(f'{x:.4g}')
players={str(int(c)):[2021+int(z[1]),sg(z[2]),sg(z[3])]+[sg(x) for x in z[0].ravel()] for c,z in st.items() if z[1]>=3 or z[0][2][0]>30}
# rate priors per position used to steady small samples
D=pd.read_pickle('D.pkl');pri={}
for nm,s in(('xg','expected_goals'),('xa','expected_assists'),('go','goals_scored'),('bo','bonus'),('bp','bps'),('sv','saves'),('as','assists'),('yc','yellow_cards'),('inf','influence')):
  G=D.groupby('pos');pri[nm]=[0]+[g(x) for x in (G[s+'_s'].sum()/G.minutes_s.sum())]
import ratings_and_data as feat
feat.F=F[F.si<=4]
A,DD,avg=ratings(cfg['k'],cfg['wx'],cfg['carry'],tuple(cfg['promo']),cfg['H'])[2]
last=set(F.h[F.si==4])
out=dict(trained='2021/22 to 2026/27 gameweek 16',season=2025,stats=SS,lambda_=LAM,gap=8,teamCfg=cfg,teams={str(int(t)):[g(A[t]),g(DD[t])] for t in last},avgGoals=g(avg),priors=pri,players=players)
d='../web/app/api/_lib/model/'
import os;os.makedirs(d,exist_ok=True)
json.dump(trees,open(d+'trees.json','w'),separators=(',',':'));json.dump(out,open(d+'history.json','w'),separators=(',',':'))
print(os.path.getsize(d+'trees.json'),os.path.getsize(d+'history.json'),len(players),MIN)
