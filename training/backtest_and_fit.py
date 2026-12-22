from train import *
import json,pickle
import gc,evaluate as ev,parts as comp
A=addh(D,[0,1,2,4,7]);del D;gc.collect();ev.D=comp.D=None
for c in('dcr_m','dcr_s','dc9_m','dc9_s'):A[c]=A[c].fillna(-1)
SH=lambda h:.37*.84**h
lgt=lambda p:np.log(p/(1-p));sig=lambda x:1/(1+np.exp(-x))
def final(M,d,shift):
  q=lambda k,fe:pr(M[k],d,fe);po=d.pos.values
  a0,p0,s0=q('app',MIN),q('p60',MIN),q('starts',MIN);k=np.where(shift,SH(d.h.values),0)
  a,p6,ps=sig(lgt(a0)+k),sig(lgt(p0)+k),sig(lgt(s0)+k);p6=np.minimum(p6,a);ps=np.minimum(ps,a)
  xm=lambda s,a:s*84+np.maximum(a-s,0)*20
  r=xm(ps,a)/xm(np.minimum(s0,a0),a0);P={}
  P['minutes']=a+p6;P['goals']=np.where(po>1,q('goals_scored',RT['goals_scored']),0)*r*d.pos.map(GP).values;P['assists']=q('assists',RT['assists'])*3*r
  P['cleanSheet']=p6*d.cs.values*d.pos.map(CP).values;P['conceded']=-efd(d.mua.values*.95,2)*p6*(po<=2)
  P['saves']=np.where(po==1,q('saves',RT['saves'])*r,0);P['bonus']=q('bonus',RT['bonus'])*r;P['cards']=-q('cards',RT['cards'])*r
  P['defensive']=np.where(po>1,2*q('dchit',RT['dchit'])*r,0) if 'dchit' in M else np.where(d.dcok,2*(d.dchit_m+.15*(po>1)*3*d.sr_m)/(d.dcn_m+3)*d.sr_m,0)
  P=pd.DataFrame(P,index=d.index);return P.sum(axis=1).values,P,a,p6,ps
if __name__=='__main__':
  # back-test
  C=pd.read_csv('data/core/players.csv').set_index('player_id').player_code
  s=pd.concat([pd.DataFrame(dict(GW=g+1,code=p.id.map(C),status=p.status,cn=p.chance_of_playing_next_round)) for g in range(1,16) for p in [pd.read_csv(f'data/core/playerstats-{g}.csv')]])
  o=[]
  for te in(3,4,5):
    M=train2(A[(A.si<te)&~((A.si==0)&(A.GW<6))]);dd=A[(A.si==te)&(A.GW>=5)&A.old.notna()]
    for h in(0,4):
      d=dd[dd.h==h].reset_index(drop=True);av=1
      if te==5 and h==0:
        d=d.merge(s,on=['GW','code'],how='left');av=np.where(d.status.isin(['u','n']),0,np.where(d.cn.notna(),d.cn/100,np.where(d.status.isin(['i','s']),0,1.)))
      T,*_=final(M,d,te==5);
      o+=[dict(te=te,h=h,m='old',**score(d,d.old*av)),dict(te=te,h=h,m='new',**score(d,T*av*d.n))]
      if te==5 and h==0:
        z=d.assign(T=T*av);z['b']=pd.cut(z['T'],[-1,1,2,3,4,5,9]);print(z.groupby('b')[['T','total_points']].mean().round(2),z.groupby('b').size())
  print(pd.DataFrame(o).round(3).to_string())
  M=train2(A[~((A.si==0)&(A.GW<6))]);pickle.dump(M,open('M.pkl','wb'))
