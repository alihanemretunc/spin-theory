"""Writes the people of Rally Beat: people.bin / people.json. Run in Blender after cloth.py and strands.py."""
import sys; sys.path.insert(0,'work'); from person import *; import warp as Wp, json, time
from mathutils.kdtree import KDTree
t0=time.time(); reset(1,64,64); blob=bytearray(); meta=dict(cast={},moods=['blink','fierce','shout','smile','hurt']); SC=16000; K=Wp.K
def put(a,dt):
    while len(blob)%4: blob.append(0)
    o=len(blob); a=np.asarray(a); q=np.clip(np.round(a*SC),-32767,32767).astype(np.int16) if dt=='pos' else np.clip(np.round(a*127),-127,127).astype(np.int8) if dt=='nor' else np.clip(np.round(a*65535),0,65535).astype(np.uint16) if dt=='uv' else np.clip(np.round(a*255),0,255).astype(np.uint8) if dt=='u01' else a.astype(dt); blob.extend(q.tobytes()); return [o,int(q.size)]
_o,=append('char.blend','cm_vitruvian'); BF=np.zeros(len(_o.data.loops),int); _o.data.loops.foreach_get('vertex_index',BF); BF=BF.reshape(-1,4); MAN={'Gender_Male':1.0,'BodyType_Lean':.35,'BodyType_MesoMorph':.25}; z=np.load('work/body.npz'); Q=z['open']; P0=z['P0']; rig=Wp.Rig(R); W38=rig.skin(Q); G=Wp.G; HEAD=np.array([0,Wp.CH+Wp.D['neck']*np.cos(.1),Wp.D['neck']*np.sin(.1)])
def norms(P):
    a,b,c,d=(P[BF[:,i]] for i in range(4)); n=np.cross(c-a,d-b); o=np.zeros_like(P); [np.add.at(o,BF[:,i],n) for i in range(4)]; return Wp.unit(o)
N0=norms(Q)
def reduced(it,keep):
    """triangles of the thinned mesh whose polygons pass keep(mat, uv tile, vertex ids); vertices are split where the map is split"""
    r=np.load(f'work/red{it}.npz'); st=np.r_[0,np.cumsum(r['lt'])]; key={}; V=[]; U=[]; T=[]
    ids=r['orig'][r['loops']]; tile=np.floor(np.add.reduceat(r['uv'][:,0],st[:-1])/r['lt']).astype(int)
    for i in range(len(r['lt'])):
        s=slice(st[i],st[i+1]); v=ids[s]
        if not keep(r['mat'][i],tile[i]+1001,v): continue
        q=[]
        for a,uv in zip(v,r['uv'][s]):
            k=(int(a),round(float(uv[0]),5),round(float(uv[1]),5)); 
            if k not in key: key[k]=len(V); V.append(int(a)); U.append([uv[0]-tile[i],uv[1]])
            q.append(key[k])
        for j in range(1,len(q)-1): T.append([q[0],q[j],q[j+1]])
    V=np.array(V); T=np.array(T); X=Q[V]; f=np.cross(X[T[:,1]]-X[T[:,0]],X[T[:,2]]-X[T[:,0]]); b=(f*N0[V][T].sum(1)).sum(1)<0; T[b]=T[b][:,[0,2,1]]; print('INFO turned',int(b.sum()),'of',len(b))
    return V,np.array(U),T
# ---- arms (three hands) and legs
for si in (0,1):
    sg=1-2*si; a=np.array([sg*np.sin(Wp.ANG),-np.cos(Wp.ANG),0]); sh=np.array([sg*Wp.D['sh'],Wp.CH-Wp.D['drop'],0]); t=(Q-sh)@a; V,U,T=reduced(2 if False else 4,lambda m,tl,v:tl==1003 and (P0[v,0]*sg>0).all() and (t[v]>.10).all())
    if si==0: print('INFO arm',len(V),len(T))
    b,w=Wp.top4(W38[V]); meta[f'arm{si}']=dict(n=len(V),uv=put(U,'uv'),index=put(T,np.uint16),bone=put(b,np.uint8),weight=put(w,np.uint8),**{k:put(z[k][V],'pos') for k in ('open','grip','fist')},**{k+'N':put(norms(z[k])[V],'nor') for k in ('open','grip','fist')})
    hm=np.array([sg*Wp.D['hip'],Wp.D['pelvisY'],0]); am=np.array([sg*(Wp.D['hip']+.025),Wp.D['ank'],0]); al=Wp.unit(am-hm); t2=(Q-hm)@al; Lt,Ls=Wp.D['th'],Wp.D['shin']; V,U,T=reduced(4,lambda m,tl,v:tl==1004 and (P0[v,0]*sg>0).all() and (t2[v]>Lt-.06).all() and (t2[v]<Lt+Ls+.03).all()); b,w=Wp.top4(W38[V]); meta[f'leg{si}']=dict(n=len(V),uv=put(U,'uv'),index=put(T,np.uint16),bone=put(b,np.uint8),weight=put(w,np.uint8),pos=put(Q[V],'pos'),nor=put(N0[V],'nor'),sock=put(Wp.sm(Lt+Ls-.135,Lt+Ls-.131,t2[V]),'u01')); 
    if si==0: print('INFO leg',len(V),len(T))
# ---- clothes: thinned, with the light of the full cloth
kd=KDTree(len(Q)//3+1); src=np.arange(0,len(Q),3); [kd.insert(Q[i],int(i)) for i in src]; kd.balance()
for n,ratio in (('shirt',.70),('shorts',.42)):
    c=np.load(f'work/{n}.npz'); st=np.r_[0,np.cumsum(c['lt'])]; o=mesh(n,c['co'].tolist(),[c['loops'][st[i]:st[i+1]].tolist() for i in range(len(c['lt']))]); uv=o.data.uv_layers.new(name='u'); uv.data.foreach_set('uv',c['uv'].reshape(-1)); m=o.modifiers.new('d','DECIMATE'); m.ratio=ratio; m.use_collapse_triangulate=True; dg=bpy.context.evaluated_depsgraph_get(); hi=np.zeros(len(o.data.vertices)*3); o.data.vertices.foreach_get('normal',hi); hi=hi.reshape(-1,3); e=o.evaluated_get(dg).to_mesh(); v=np.zeros(len(e.vertices)*3); e.vertices.foreach_get('co',v); v=v.reshape(-1,3); L=np.zeros(len(e.loops),int); e.loops.foreach_get('vertex_index',L); T=L.reshape(-1,3)
    k2=KDTree(len(c['co'])); [k2.insert(p,i) for i,p in enumerate(c['co'])]; k2.balance(); nn=np.array([sum((hi[j]/(d+1e-4) for _,j,d in k2.find_n(p,3)),np.zeros(3)) for p in v]); nn=Wp.unit(nn); tg=lambda x:np.stack([x[:,0],x[:,2],-x[:,1]],1); v=tg(v); nn=tg(nn); w=np.zeros((len(v),38),np.float32)
    for i,p in enumerate(v):
        for _,j,d in kd.find_n(p,14): w[i]+=W38[j]/(d*d+4e-4)
    w/=w.sum(1,keepdims=True)
    # cloth bends softly: neighbours share their bones, also across seams
    key=np.unique(np.round(v*2500).astype(int),axis=0,return_inverse=True)[1].reshape(-1); E_=np.unique(np.sort(np.concatenate([key[T[:,[0,1]]],key[T[:,[1,2]]],key[T[:,[2,0]]]]),1),axis=0); m_=key.max()+1; ww=np.zeros((m_,38),np.float32); np.add.at(ww,key,w); ww/=np.maximum(ww.sum(1,keepdims=True),1e-6); deg=np.maximum(np.bincount(E_.reshape(-1),minlength=m_),1)[:,None]
    for _ in range(14): a_=np.zeros_like(ww); np.add.at(a_,E_[:,0],ww[E_[:,1]]); np.add.at(a_,E_[:,1],ww[E_[:,0]]); ww=.4*ww+.6*a_/deg
    w=ww[key]
    if n=='shirt':                                                     # the collar goes with the neck
        f=(Wp.sm(1.425,1.520,v[:,1])*(1-Wp.sm(.050,.170,np.hypot(v[:,0],v[:,2]*.8)))*.80)[:,None]; w=w*(1-f); w[:,4:5]+=f
    if n=='shorts':      # loose legs swing with the thigh; the hem goes half with the knee
        for si in (0,1):
            sg=1-2*si; b=(26,31)[si]; hm=np.array([sg*Wp.D['hip'],Wp.D['pelvisY'],0]); t=Wp.D['pelvisY']-v[:,1]; k=(v[:,0]*sg>0)&(t>.10); tr=Wp.track(t,[[.10,b],[.20,b+1],[Wp.D['th']-.10,b+1],[Wp.D['th']+.08,b+2]],38); f=Wp.sm(.06,.17,t)[:,None]*k[:,None]; w=w*(1-f)+tr*f
    b,q=Wp.top4(w); meta[n]=dict(n=len(v),pos=put(v,'pos'),nor=put(nn,'nor'),index=put(T,np.uint16),bone=put(b,np.uint8),weight=put(q,np.uint8)); print('INFO',n,len(v),len(T))
# ---- shoes (punkduck, CC-BY), set under the ankles
f=[l.split() for l in open('mhx/clothes/punkduck_running_shoes_01/runningshoes.obj')]; sv=np.array([[float(x) for x in l[1:4]] for l in f if l and l[0]=='v']); st_=np.array([[float(x) for x in l[1:3]] for l in f if l and l[0]=='vt']); key={}; V=[];U=[];T=[]
for l in f:
    if l and l[0]=='f':
        q=[]
        for c in l[1:]:
            a,b=(int(x)-1 for x in c.split('/')[:2]); 
            if (a,b) not in key: key[a,b]=len(V); V.append(a); U.append(st_[b])
            q.append(key[a,b])
        for j in range(1,len(q)-1): T.append([q[0],q[j],q[j+1]])
V=np.array(V); T=np.array(T); X=sv.copy(); 
for si in (0,1):
    sg=1-2*si; k=(X[:,0]*sg>0); a=X[k]; mn,mx=a.min(0),a.max(0); s_=.292/(mx[2]-mn[2]); X[k]=(a-[(mn[0]+mx[0])/2,mn[1],mn[2]])*s_*[1.02,1.05,1]+[sg*(Wp.D['hip']+.025+.004),0.001,-.082]
fn=np.cross(X[V][T[:,1]]-X[V][T[:,0]],X[V][T[:,2]]-X[V][T[:,0]]); nv=np.zeros_like(X); [np.add.at(nv,V[T[:,i]],fn) for i in range(3)]; nv=Wp.unit(nv); print('INFO shoe',X.min(0).round(3),X.max(0).round(3)); meta['shoes']=dict(n=len(V),pos=put(X[V],'pos'),nor=put(nv[V],'nor'),uv=put(np.array(U)%1.0,'uv'),index=put(T,np.uint16),side=put((X[V][:,0]<0)*1.0,np.uint8))
# ---- head: shared triangles, maps and moods
nk=lambda v:(Q[v,1]>1.40).all() and (np.abs(Q[v,0])<.125).all()
def thinned(ratio):
    """face and mouth as one piece, thinned where the shape allows it; every corner sits on a point of the full model"""
    me=_o.data; uv=np.zeros(len(me.loops)*2); me.uv_layers['VitruvianUV_UDIM'].data.foreach_get('uv',uv); uv=uv.reshape(-1,4,2); mi=np.zeros(len(me.polygons),int); me.polygons.foreach_get('material_index',mi); tl=np.floor(uv[:,:,0].mean(1)).astype(int)+1001
    y=Q[BF][:,:,1].min(1); x=np.abs(Q[BF][:,:,0]).max(1); face=(mi==1)&(tl==1001)&(y>1.40)&(x<.125); mouth=(mi==7); k=np.where(face|mouth)[0]; vs=np.unique(BF[k]); ix=-np.ones(len(Q),int); ix[vs]=np.arange(len(vs))
    o=mesh('head',P0[vs].tolist(),ix[BF[k]].tolist()); l=o.data.uv_layers.new(name='u'); l.data.foreach_set('uv',uv[k].reshape(-1)); o.data.materials.append(None); o.data.materials.append(None); o.data.polygons.foreach_set('material_index',mouth[k].astype(int))
    vg=o.vertex_groups.new(name='w')                                     # the inside of the mouth may lose more than the face, eyes and lips the least
    m0=np.zeros(len(vs),bool); m0[ix[np.unique(BF[mouth])]]=True; f0=np.zeros(len(vs),bool); f0[ix[np.unique(BF[face])]]=True; p=P0[vs]; fine=(p[:,1]<-.02)&(p[:,2]>1.535)&(p[:,2]<1.665)&f0; w=np.where(m0&~f0,.62,np.where(fine,.12,.60))
    for val in np.unique(w): vg.add(np.where(w==val)[0].tolist(),float(val),'REPLACE')
    m=o.modifiers.new('d','DECIMATE'); m.ratio=ratio; m.use_collapse_triangulate=True; m.vertex_group='w'; m.vertex_group_factor=1; dg=bpy.context.evaluated_depsgraph_get(); e=o.evaluated_get(dg).to_mesh(); n=len(e.vertices); co=np.zeros(n*3); e.vertices.foreach_get('co',co); co=co.reshape(-1,3); L=np.zeros(len(e.loops),int); e.loops.foreach_get('vertex_index',L); u2=np.zeros(len(e.loops)*2); e.uv_layers['u'].data.foreach_get('uv',u2); u2=u2.reshape(-1,2); pm=np.zeros(len(e.polygons),int); e.polygons.foreach_get('material_index',pm)
    kd_=KDTree(len(vs)); [kd_.insert(P0[v],i) for i,v in enumerate(vs)]; kd_.balance(); near_=np.array([vs[kd_.find(c)[1]] for c in co]); tris=L.reshape(-1,3); out={}; V=[]; U=[]; T=[[],[]]
    for t in range(len(tris)):
        q=[]; tile=np.floor(u2[t*3:t*3+3,0].mean())
        for j in range(3):
            a=int(near_[tris[t,j]]); c=(a,round(float(u2[t*3+j,0]),4),round(float(u2[t*3+j,1]),4),int(pm[t])); 
            if c not in out: out[c]=len(V); V.append(a); U.append([u2[t*3+j,0]-tile,u2[t*3+j,1]])
            q.append(out[c])
        if len({V[i] for i in q})==3: T[pm[t]].append(q)
    # skin first, mouth after it
    V=np.array(V); U=np.array(U); kindv=np.array([c[3] for c in out]); od=np.argsort(kindv,kind='stable'); inv=np.empty(len(od),int); inv[od]=np.arange(len(od)); return V[od],U[od],inv[np.array(T[0])],inv[np.array(T[1])],int((kindv==0).sum())
V,Uh,T1,T2,nskin=thinned(.27); tooth=lambda v:(P0[v,1]<-.040).all(); Vm,Um,Tm=reduced(2,lambda m,tl,v:m==7 and tooth(v)); Vn,Un,Tn=reduced(4,lambda m,tl,v:m==7 and not (P0[v,1]<-.043).all()); V=np.r_[V[:nskin],Vm,Vn]; Uh=np.r_[Uh[:nskin],Um,Un]; T2=np.r_[Tm+nskin,Tn+nskin+len(Vm)]; T=np.r_[T1,T2]; print('INFO head',len(V),'verts, skin',nskin,'tris',len(T1),'mouth',len(T2)); 
Wh=np.zeros((len(V),38),np.float32); hy=Q[V,1]+.55*(Q[V,2]-.03); wh_=Wp.sm(1.525,1.585,hy); wc_=1-Wp.sm(1.455,1.505,Q[V,1]); wh_=np.where(np.arange(len(V))>=nskin,1,wh_); wc_=np.where(np.arange(len(V))>=nskin,0,wc_)*(1-wh_); Wh[:,5]=wh_; Wh[:,3]=wc_; Wh[:,4]=1-wh_-wc_
b,w=Wp.top4(Wh); sd=np.load('work/strands.npz',allow_pickle=True); 0
meta['head']=dict(n=len(V),skin=nskin,skinTris=len(T1),uv=put(Uh,'uv'),index=put(T,np.uint16),bone=put(b,np.uint8),weight=put(w,np.uint8),beard=put(sd['BeardShadowMask'][V],'u01'),lip=put(sd['ColLipMask'][V],'u01'))
both=lambda d:{k+s:v for k,v in d.items() for s in 'LR'}; lr4=lambda k,v:{f'{k}{a}{b}':v for a in 'UD' for b in 'LR'}
MOOD=dict(blink=both(dict(eyeBlink=1.)),fierce={**both(dict(browDown=.85,browLateral=.4,eyeSquintInner=.55,eyeCheekRaise=.25,jawClench=.6,mouthCornerDepress=.15)),**lr4('mouthPress',.35)},shout={**both(dict(browDown=.75,browLateral=.3,eyeSquintInner=.6,eyeCheekRaise=.6,mouthUpperLipRaise=.55,mouthLowerLipDepress=.6,mouthStretch=.4,mouthCornerPull=.25)),'jawOpen':.62},smile={**both(dict(mouthCornerPull=.8,eyeCheekRaise=.55,mouthDimple=.2,mouthUpperLipRaise=.18,mouthLowerLipDepress=.15,browRaiseOuter=.15)),'jawOpen':.10},hurt=both(dict(browRaiseIn=.9,browLateral=.5,mouthCornerDepress=.6,eyeUpperLidUp=-.0,eyeLowerLidUp=.3,eyeRelax=.4)))
LIN=lambda d:np.stack([d[:,0],d[:,2],-d[:,1]],1)*K; mor={}
for n,E in MOOD.items():
    d=np.zeros_like(P0); miss=[]
    for k,v in E.items():
        if os.path.exists(f'{R}morphs/L3/{k}.npz'): d+=delta(k,'L3')*v
        else: miss.append(k)
    d=LIN(d); mor[n]=d; dn=norms(Q+d)-N0; meta['head'].setdefault('mor',{})[n]=[put(d[V],'pos'),put(dn[V]*.5,'nor')]; print('INFO mood',n,'missing',miss,'max mm',round(float(np.abs(d).max()*1000),1))
r=np.load('work/red2.npz'); st=np.r_[0,np.cumsum(r['lt'])]; ev=np.unique(np.concatenate([r['orig'][r['loops'][st[i]:st[i+1]]] for i in np.where(r['mat']==5)[0]])); lid=np.where((np.abs(P0[:,0])<.07)&(P0[:,1]<-.03)&(P0[:,2]>1.55)&(P0[:,2]<1.72))[0]
allh=np.where(P0[:,2]>1.42)[0]; kh=KDTree(len(allh)); [kh.insert(BASE[i],int(i)) for i in allh]; kh.balance()
def near(c,n=5):
    I=np.zeros((len(c),n),int); X=np.zeros((len(c),n))
    for a,p in enumerate(c):
        for b,(_,j,d) in enumerate(kh.find_n(p,n)): I[a,b]=j; X[a,b]=1/(d+1e-3)
    return I,X/X.sum(1,keepdims=True)
Zoff=Q-G(P0); cache={}; rng=np.random.default_rng(3)
def curves(name,n,pts,cut=1.,extra=0):
    k=(name,n,pts,cut,extra)
    if k in cache: return cache[k]
    if name.startswith('ps_'): c=list(sd[name])
    else: a=sd[name]; s=np.r_[0,np.cumsum(sd[name+'_n'])]; c=[a[s[i]:s[i+1]] for i in range(len(s)-1)]
    c=np.array([np.stack([np.interp(np.linspace(0,cut,pts),np.linspace(0,1,len(q)),q[:,m]) for m in range(3)],1) for q in c]); 
    if extra:                                                            # more hair between the guides
        rt=c[:,0]; out=[c]
        for _ in range(extra):
            i=rng.integers(0,len(c),len(c)); d=np.linalg.norm(rt[i][:,None]-rt[None],axis=2); j=np.argsort(d,1)[np.arange(len(i)),rng.integers(1,5,len(i))]; u=rng.random((len(i),1,1)); q=c[i]*(1-u)+c[j]*u; ok=np.linalg.norm(rt[i]-rt[j],axis=1)<.022; out.append(q[ok])
        c=np.concatenate(out)
    c=c[rng.permutation(len(c))[:n]]; I,X=near(c.reshape(-1,3),4); cache[k]=(c,I,X); return cache[k]
skT=None
def outside(q,X,nX,npt):
    global skT
    I=allh[::2]; k=KDTree(len(I)); [k.insert(X[i],int(i)) for i in I]; k.balance(); t=(np.arange(len(q))%npt)/(npt-1); r=((np.arange(len(q))//npt)*.6180339)%1; o=q.copy()
    for a,p in enumerate(q):
        _,j,d=k.find(p); s=(p-X[j])@nX[j]; lo=.0012+(.0035+.0060*r[a])*min(1,t[a]*3); 
        if d<.03 and s<lo: o[a]+=nX[j]*(lo-s)
    return o
def carry(cur,P):
    c,I,X=cur; D=P-BASE; q=c.reshape(-1,3)+(D[I]*X[...,None]).sum(1); z=(Zoff[I]*X[...,None]).sum(1); return G(q)+z
cast=json.load(open('work/cast.json')); pres={}
for cid,c in cast.items():
    if c['preset'] not in pres: pres[c['preset']]={k:v for k,v in yaml(f"presets/{c['preset']}.yaml")['morphs'].items() if isinstance(v,float) and v and not k.startswith(('Gender','Age','Body','Fat','Muscle'))}
    m={k:v*c['mix'] for k,v in pres[c['preset']].items()}; 
    for k,v in c['m'].items():
        assert os.path.exists(f'{R}morphs/L2/{k}.npz') or k=='Age_Baby',k; m[k]=m.get(k,0)+v
    baby=m.pop('Age_Baby',0); P=shape({**MAN,**m}); 
    if baby: P+=(np.load(R+'morphs/L2/Age_Baby.npy')-BASE)*0+0; hd=P0[:,2]>1.5; 
    d=LIN(P-P0); fade=Wp.sm(1.43,1.52,Q[:,1])[:,None]; X=Q+d*fade; X_=X.copy(); 
    if baby:                                                           # a boy: rounder, smaller jaw, bigger eyes region
        y=X[:,1]-HEAD[1]; k=Wp.sm(-.02,-.10,y); X[:,0]*=1-.07*k; X[:,1]+=.008*k; 
    slim=1-.10*(1-Wp.sm(1.485,1.515,X[:,1]-.25*np.clip(X[:,2],0,.1))); X[:,0]*=slim; X[:,2]=(X[:,2]+.012)*slim-.012      # the neck stays inside the collar
    n=norms(X); e=X[ev]; eyes=[]
    for sg in (1,-1): q=e[e[:,0]*sg>0]; A=np.c_[2*q,np.ones(len(q))]; s_=np.linalg.lstsq(A,(q*q).sum(1),rcond=None)[0]; eyes.append([*np.round(s_[:3],5).tolist(),round(float(np.sqrt(s_[3]+s_[:3]@s_[:3])),5)])
    hs,cut=c['hair']; big=hs=='Combover_zoro_d'; cu=curves(hs,4600 if big else 3000,(5 if cut>.5 else 4) if big else 8,cut,0 if big else 4); H=outside(carry(cu,P),X,n,cu[0].shape[1])-HEAD; rt=cu[0][:,0]; kr=KDTree(len(rt)); [kr.insert(p,i) for i,p in enumerate(rt)]; kr.balance(); sc=np.array([np.mean([d for _,_,d in kr.find_n(BASE[i],3)]) for i in V]); kf=KDTree(len(cu[0])*cu[0].shape[1]); [kf.insert(p,i) for i,p in enumerate(cu[0].reshape(-1,3))]; kf.balance(); hd_=np.array([kf.find(BASE[i])[2] for i in V]); sc=np.maximum(1-Wp.sm(.0035,.011,sc),(1-Wp.sm(.005,.013,hd_))*(BASE[V][:,2]>1.655)*(1-Wp.sm(-.066,-.074,BASE[V][:,1])))
    br=carry(curves(c['brow'],900,3),P)-HEAD; la=carry(curves('ps_Eyelashes',700,4),P)-HEAD
    meta['cast'][cid]=dict(pos=put(X[V],'pos'),nor=put(n[V],'nor'),scalp=put(sc,'u01'),eyes=eyes,hair=[put(H,'pos'),cu[0].shape[1]],brow=[put(br,'pos'),3],lash=[put(la,'pos'),4]); print('INFO',cid,'eyes',eyes[0],'hair',len(cu[0]),round(time.time()-t0))
# how the brow and lash points move with the face
for nm,pt in (('brow',curves('mind_eyebrows_11_Default',900,3)),('lash',curves('ps_Eyelashes',700,4))):
    pass
for cid,c in cast.items():
    o=meta['cast'][cid]; 
    for nm,cu in (('brow',curves(c['brow'],900,3)),('lash',curves('ps_Eyelashes',700,4))):
        k=nm+'M_'+(c['brow'] if nm=='brow' else 'x'); 
        if k not in meta: _,I,Xw=cu; meta[k]=[put((mor[n][I]*Xw[...,None]).sum(1),'pos') for n in meta['moods']]
        o[nm+'M']=k
open('game/people.bin','wb').write(blob); json.dump(meta,open('game/people.json','w'),separators=(',',':')); print('INFO bin',round(len(blob)/1e6,2),'MB',round(time.time()-t0),'s')
