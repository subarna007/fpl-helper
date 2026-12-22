from ratings_and_data import *
b=min((ratings(k,wx,c,(.75,1.27),H)[1],k,wx,c,H) for k in(.015,.02,.03) for wx in(.8,.9,1) for c in(.85,.95) for H in(1.06,1.09,1.11));print(b)
_,k,wx,c,H=b;snap,_,_=ratings(k,wx,c,(.75,1.27),H)
CFG=dict(k=k,wx=wx,carry=c,H=H,promo=(.75,1.27))
import json;json.dump(CFG,open('cfg.json','w'))
HL=[2.5,8,25];LAM=[.5**(1/h) for h in HL];GAP=8
SS=['minutes','starts','app','p60','expected_goals','expected_assists','goals_scored','assists','bonus','bps','saves','yellow_cards','red_cards','y','dchit','dcn','defensive_contribution','clean_sheets','influence']
R['dcn']=np.where(R.dcok,R.starts,0)
for s in SS:R[s]=R[s].fillna(0)
V=R[SS].values.astype(float);n=R.n.values
st={};out=np.zeros((len(R),3*(len(SS)+1)+3))
for i,(code,si) in enumerate(zip(R.code.values,R.si.values)):
  z=st.get(code)
  if z is None:z=[np.zeros((3,len(SS)+1)),si,0,0,0]
  if z[1]!=si:
    for j in range(3):z[0][j]*=LAM[j]**(GAP+38*(si-z[1]-1))
    z[1]=si;z[4]=0
  out[i,:3*(len(SS)+1)]=z[0].ravel();out[i,-3:]=(z[2],z[3],z[4])
  for j in range(3):
    z[0][j]*=LAM[j]**n[i];z[0][j,:-1]+=V[i];z[0][j,-1]+=n[i]
  z[2]=V[i,0]/n[i];z[3]=V[i,1]/n[i];z[4]+=n[i];st[code]=z
cols=[f'{s}_{h}' for h in 'fms' for s in SS+['g']]+['lastmin','laststart','gseen']
X=pd.DataFrame(out,columns=cols)
# fixtures
fxs=defaultdict(list)
for si,gw,h,a,hd,ad in zip(F.si,F.gw,F.h,F.a,F.hd,F.ad):
  A,D,avg=snap[(si,gw)]
  mh=avg*A[h]*D[a]*H;ma=avg*A[a]*D[h]*(2-H)
  fxs[(si,gw,h)].append((mh,ma,1));fxs[(si,gw,a)].append((ma,mh,0))
fx=[fxs.get((s,g,t),[]) for s,g,t in zip(R.si,R.GW,R.tc)]
X['nf']=[len(f) for f in fx]
for j,nm in enumerate(('muf','mua','home')):X[nm]=[np.mean([q[j] for q in f]) if f else np.nan for f in fx]
X['cs']=[np.mean([math.exp(-q[1]) for q in f]) if f else np.nan for f in fx]
X['att']=[snap[(s,g)][0][t] if t in snap[(s,g)][0] else np.nan for s,g,t in zip(R.si,R.GW,R.tc)];X['dfn']=[snap[(s,g)][1].get(t,np.nan) for s,g,t in zip(R.si,R.GW,R.tc)]
D=pd.concat([R[['season','si','GW','code','el','name','pos','tc','n','value','selp','y','total_points','dchit','xp_fpl']+[c for c in ('minutes','starts','p60','app','goals_scored','assists','expected_goals','expected_assists','expected_goals_conceded','bonus','saves','yellow_cards','red_cards','clean_sheets','goals_conceded','dcok','defensive_contribution')]],X],axis=1)
D=D[D.nf>0];print(len(D),(D.nf!=D.n).sum())
# --- the current live model, ported exactly (season to date only)
PR={1:(0,.01,.25,0),2:(.04,.05,.25,8),3:(.12,.12,.25,7),4:(.3,.08,.3,4)};DT={1:1e9,2:10,3:12,4:12};GP={1:10,2:6,3:5,4:4};CP={1:4,2:4,3:1,4:0}
pois=lambda k,l:math.exp(-l)*l**k/math.factorial(k)
al=lambda k,l:max(0,1-sum(pois(i,l) for i in range(k)))
efd=lambda l,m:sum((i//m)*pois(i,l) for i in range(m,25))
D['old']=np.nan;olds={}
for si in range(3,6):
  r=R[R.si==si];f=F[F.si==si]
  for gw in range(2,39):
    q=r[r.GW==gw]
    if not len(q):continue
    p=r[r.GW<gw].groupby('code')[['minutes','starts','expected_goals','expected_assists','expected_goals_conceded','bonus','saves','yellow_cards','red_cards','defensive_contribution','dchit','goals_scored']].sum()
    p=p.join(q.set_index('code')[['tc','pos']],how='outer').fillna({c:0 for c in p});p=p[p.tc.notna()]
    dn=f[(f.gw<gw)&f.hs.notna()];N=len(dn);G=dn.hs.sum()+dn.as_.sum();lg=G/N if N>=20 else 2.75;hsr=dn.hs.sum()/G if N>=20 else .55;HO=2*hsr;pt=lg/2
    sg={}
    for t in set(f.h):
      a=dn[dn.h==t];b_=dn[dn.a==t];g=len(a)+len(b_)
      if g==0:sg[t]=(1,1,1);continue
      z=p[p.tc==t];xf=z.expected_goals.sum()/g;mm=z.minutes.sum();xa=z.expected_goals_conceded.sum()*90/mm if mm else pt
      gf=(a.hs.sum()+b_.as_.sum())/g;ga=(a.as_.sum()+b_.hs.sum())/g;w=g/(g+4)
      sg[t]=(w*(.65*xf+.35*gf)/pt+1-w,w*(.65*xa+.35*ga)/pt+1-w,g)
    fl=defaultdict(list)
    for h,a in zip(f.h[f.gw==gw],f.a[f.gw==gw]):fl[h].append((a,1));fl[a].append((h,0))
    for c_,z in p.iterrows():
      t=z.tc;po=int(z.pos);m=z.minutes;s=z.starts;g=max(1,sg[t][2]);sr=min(.97,(s+.3)/(g+.6));mps=min(90,max(45,m/max(s,1))) if s>0 else 60
      ps=sr;pb=(1-sr)*.45;p60=ps*(.93 if mps>=80 else .8 if mps>=70 else .62 if mps>=60 else .35);xm=(ps*mps+pb*20)/90
      sh=lambda v,q_:(v*90+q_*450)/(m+450);pr=PR[po];xg,xa,bo=sh(z.expected_goals,pr[0]),sh(z.expected_assists,pr[1]),sh(z.bonus,pr[2])
      sv=z.saves*90/m if m else 0;yc=z.yellow_cards*90/m if m else .1;rc=z.red_cards*90/m if m else .005
      dc=0
      if si>=4 and po>1:dc=(z.dchit+3*al(DT[po],sh(z.defensive_contribution,pr[3])*mps/90))/(s+3)
      T=0
      for o,hm in fl[t]:
        tg=pt*sg[t][0]*sg[o][1]*(HO if hm else 2-HO);og=pt*sg[o][0]*sg[t][1]*((2-HO) if hm else HO);at=tg/(pt*sg[t][0]);df=og/(pt*sg[t][1])
        T+=ps+pb+p60+xg*xm*at*GP[po]+xa*xm*at*3+p60*math.exp(-og)*CP[po]+(-efd(og*min(1,mps/90),2)*ps if po<=2 else 0)+(efd(sv*mps/90*max(.6,df),3)*ps if po==1 else 0)+2*dc*ps+bo*xm*(.6+.4*min(1.6,at))-yc*xm-3*rc*xm
      olds[(si,gw,c_)]=T
D['old']=[olds.get((s,g,c),np.nan) for s,g,c in zip(D.si,D.GW,D.code)]
D.reset_index(drop=True).to_pickle('D.pkl');print(D[D.old.notna()].groupby('season')[['old','total_points']].mean())
