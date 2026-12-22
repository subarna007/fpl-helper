from evaluate import *
GP={1:10,2:6,3:5,4:4};CP={1:4,2:4,3:1,4:0}
MIN=['pos','value','lastmin','laststart','gseen','h']+[f'{a}_{x}' for x in 'fms' for a in('g','sr','mg','ap','p6')]
RATE=['pos','value','muf','mua','home','att','dfn','gseen','h','lastmin']+[f'{a}_{x}' for x in 'fms' for a in('g','sr','mg','p6')]
RT={'goals_scored':RATE+[f'{a}_{x}' for x in 'ms' for a in('xg','go','inf')],'assists':RATE+[f'{a}_{x}' for x in 'ms' for a in('xa','as','xg')],'bonus':RATE+[f'{a}_{x}' for x in 'ms' for a in('bo','bp','xg','xa')],'saves':RATE+[f'sv_{x}' for x in 'ms'],'cards':RATE+[f'yc_{x}' for x in 'ms'],'dchit':RATE+['dcr_m','dcr_s','dc9_m','dc9_s','dcs_s']}
def addh(D,hs):
  st=[c for c in D if c.endswith(('_f','_m','_s'))]+['lastmin','laststart','gseen','value','lsel','old']
  use=set(MIN+['muf','mua','cs','home','att','dfn','sr_m','dchit_m','dcn_m','old','lsel','value','lastmin','laststart','gseen'])|set(sum(RT.values(),[]))
  st=[c for c in st if c in use];keep=['si','GW','code','el','name','pos','tc','n','y','total_points','dchit','dcok','minutes','starts','p60','app','goals_scored','assists','bonus','saves','cards','clean_sheets','goals_conceded','home','muf','mua','cs','att','dfn']
  D=D[list(dict.fromkeys(keep+st))].copy()
  for c in D.select_dtypes('float64'):D[c]=D[c].astype('float32')
  key=['si','GW','code'];o=[]
  for h in hs:
    a=D[key+st].copy();a['GW']+=h
    b=D[[c for c in D if c not in st]].merge(a,on=key,how='inner');b['h']=h;o.append(b)
  return pd.concat(o,ignore_index=True)
D['cards']=(D.yellow_cards+3*D.red_cards)/1.
for x in 'ms':
  D['dcr_'+x]=D['dchit_'+x]/(D['dcn_'+x]+3);D['dc9_'+x]=D['defensive_contribution_'+x]/(D['dcn_'+x]*85+200)*90;D['dcs_'+x]=D['dcn_'+x]
D.loc[D.dcs_s==0,['dcr_m','dcr_s','dc9_m','dc9_s']]=np.nan
def train(tr,nl=7,nt=250,lr=.04,seeds=1,direct=FE_NM+['h']):
  M={}
  tr=tr[tr.n==1]
  f=lambda fe,y,ob,t=tr,nt=nt,nl=nl:fit(t,fe,y,ob,nl=nl,nt=nt,lr=lr,mc=400,seeds=seeds)
  M['app']=f(MIN,tr.app,'binary');M['p60']=f(MIN,tr.p60,'binary');M['starts']=f(MIN,tr.starts.clip(0,1),'binary')
  for k in('goals_scored','assists'):t=tr[tr.pos>1];M[k]=f(RT[k],t[k],'poisson',t)
  M['bonus']=f(RT['bonus'],tr.bonus,'poisson');M['cards']=f(RT['cards'],tr.cards,'poisson')
  t=tr[tr.pos==1];M['saves']=fit(t,RT['saves'],t.saves,'poisson',nl=5,nt=120,lr=lr,mc=200)
  t=tr[tr.dcok&(tr.pos>1)]
  if len(t):M['dchit']=f(RT['dchit'],t.dchit,'binary',t)
  if direct:M['direct']=fit(tr,direct,tr.y,nl=nl,nt=500,lr=.03,mc=400,seeds=seeds)
  return M
def efd(l,m):
  from scipy.stats import poisson
  return sum((i//m)*poisson.pmf(i,l) for i in range(m,20))
def parts(M,d):
  q=lambda k,fe:pr(M[k],d,fe)
  a,p6,ps=q('app',MIN),q('p60',MIN),q('starts',MIN);P={};po=d.pos.values
  P['minutes']=a+np.minimum(p6,a)
  P['goals']=q('goals_scored',RT['goals_scored'])*d.pos.map(GP).values*(po>1);P['assists']=q('assists',RT['assists'])*3
  P['cleanSheet']=p6*d.cs.values*d.pos.map(CP).values
  P['conceded']=-efd(d.mua.values*.95,2)*p6*(po<=2);P['saves']=np.where(po==1,q('saves',RT['saves'])/3*.84,0)
  P['bonus']=q('bonus',RT['bonus']);P['cards']=-q('cards',RT['cards'])
  P['defensive']=2*q('dchit',RT['dchit'])*(po>1) if 'dchit' in M else np.where(d.dcok,2*(d.dchit_m+.15*(po>1)*3*d.sr_m)/(d.dcn_m+3)*d.sr_m,0)
  return pd.DataFrame(P,index=d.index),a,p6,ps
if __name__=='__main__':
  A=addh(D,range(0,6));print(len(A));o=[]
  for te in(3,4,5):
    tr=A[(A.si<te)&~((A.si==0)&(A.GW<6))];dd=A[(A.si==te)&(A.GW>=5)&A.old.notna()].copy()
    tr0=tr[tr.h==0]
    M=train(tr);M0=train(tr0,nt=200)
    for h in(0,4):
      d=dd[dd.h==h].copy();P,*_=parts(M,d);c=P.sum(axis=1)*d.n;dr=(pr(M['direct'],d,FE_NM+['h'])+P.defensive)*d.n
      P0,*_=parts(M0,d.assign(h=0));c0=P0.sum(axis=1)*d.n
      if h==0:print(te,(P.mean()).round(3).to_dict(),'actual cs',round((d.clean_sheets*d.pos.map(CP)).mean(),3),'saves',round((d.saves[d.pos==1]//3).sum()/len(d),4),'conc',round(-((d.goals_conceded//2)*(d.pos<=2)).mean(),3),'g',round((d.goals_scored*d.pos.map(GP)).mean(),3),'dc',round(2*d.dchit.mean(),3))
      for nm,p in(('old',d.old),('comp',c),('direct',dr),('blend',(c+dr)/2),('comp h0-trained',c0)):o.append(dict(te=te,h=h,m=nm,**score(d,p)))
  print(pd.DataFrame(o).round(3).to_string())
