from parts import *
import sys
RT['saves']=RATE+['sv_m','sv_s'];
HS=[0,1,2,3,5,7]
def train2(tr,seeds=1,mn=(12,300,.06),rt=(7,180,.05)):
  M={};tr=tr[tr.n==1].copy();tr['sv3']=tr.saves//3
  w=lambda t:np.where(t.h==0,2.,1.)
  def f(fe,y,ob,t,nl,nt,lr,mc=600):
    return [lgb.train(dict(objective=ob,num_leaves=nl,learning_rate=lr,min_data_in_leaf=mc,feature_fraction=.6,bagging_fraction=.7,bagging_freq=1,lambda_l2=5,verbose=-1,num_threads=2,seed=s),lgb.Dataset(t[fe],y,weight=w(t)),nt) for s in range(seeds)]
  for k,y in(('app',tr.app),('p60',tr.p60),('starts',tr.starts.clip(0,1))):M[k]=f(MIN,y,'binary',tr,*mn)
  for k in('goals_scored','assists'):t=tr[tr.pos>1];M[k]=f(RT[k],t[k],'poisson',t,*rt)
  M['bonus']=f(RT['bonus'],tr.bonus,'poisson',tr,*rt);M['cards']=f(RT['cards'],tr.cards,'poisson',tr,7,80,.05)
  t=tr[tr.pos==1];M['saves']=f(RT['saves'],t.sv3,'poisson',t,5,100,.05,300)
  t=tr[tr.dcok&(tr.pos>1)]
  if len(t):M['dchit']=f(RT['dchit'],t.dchit,'binary',t,7,150,.05,300)
  return M
def total(M,d):
  P,a,p6,ps=parts(M,d);P['saves']=np.where(d.pos==1,P.saves/.84*3,0);return P.sum(axis=1)*d.n,P,a,p6,ps
if __name__=='__main__':
  A=addh(D,HS);o=[]
  for te in(3,4,5):
    tr=A[(A.si<te)&~((A.si==0)&(A.GW<6))];dd=A[(A.si==te)&(A.GW>=5)&A.old.notna()].copy()
    var={'all seasons':tr,'last season only':tr[tr.si==te-1]}
    for nm,t in var.items():
      for lab,kw in(('',{}),(' small',dict(mn=(8,200,.06),rt=(5,150,.05)))):
        M=train2(t,**kw)
        for h in(0,3,5):
          d=dd[dd.h==h].copy();o.append(dict(te=te,h=h,m=nm+lab,**score(d,total(M,d)[0])))
          if lab=='' and nm=='all seasons':o.append(dict(te=te,h=h,m='old',**score(d,d.old)))
  o=pd.DataFrame(o);print(o.sort_values(['te','h']).round(3).to_string())
