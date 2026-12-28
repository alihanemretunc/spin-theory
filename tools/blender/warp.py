"""Moves the realistic model (Vitruvian, CC0) into the bind pose of src/render/human.ts. numpy only."""
import numpy as np
H=1.78; B=.15; D=dict(pelvisY=.530*H,hip=.050*H*(1-.35*.08),spine=.288*H,neck=.117*H,sh=.1*H*(1-.35*.06),drop=.022*H,ua=.186*H,fa=.146*H,th=.245*H,shin=.246*H,ank=.039*H); CH=D['pelvisY']+D['spine']; K=H/1.7400739; ANG=np.radians(42)
unit=lambda v:v/np.maximum(1e-9,np.linalg.norm(v,axis=-1,keepdims=True)); sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))
G=lambda P:np.stack([P[:,0],P[:,2],-P[:,1]],1)*K                      # blender -> game axes, 1.78 m
def frame(y,z): y=unit(y); x=unit(np.cross(y,z)); return np.stack([x,y,np.cross(x,y)],1)
def named(p):
    z=np.load(p); n=[x.decode() for x in z['names'].item().split(b'\0')]; o={}; k=0
    for i,m in enumerate(z['cnt'].tolist()): o[n[i]]=(z['idx'][k:k+m],z['weights'][k:k+m]); k+=m
    return o
FLEX=dict(open=[[8,14,8],[12,18,10],[16,20,12],[20,22,13]],grip=[[20,22,10],[74,92,48],[80,96,52],[84,96,52]],fist=[[80,98,58]]*4)
SPREAD=dict(open=[7,1,-5,-12],grip=[26,4,-3,-9],fist=[2,0,-2,-4])
THUMB=dict(open=[[.020,.021,.009],[.016,.014,.004],[.016,.010,.000]],grip=[[.023,.016,.015],[.017,.012,.008],[.016,.009,.001]],fist=[[.024,.010,.016],[.016,-.009,.013],[.005,-.015,.004]])
FI={2:'index',3:'middle',4:'ring',5:'pinky'}
class Rig:
    def __init__(s,R):
        s.J=named(R+'joints/gamerig.npz'); w=named(R+'weights/gamerig.npz'); s.N=173928; s.W={}
        for n,(i,x) in w.items(): a=np.zeros(s.N,np.float32); a[i]=x; s.W[n]=a
        tot=sum(s.W[n] for n in s.W); s.W={n:a/np.maximum(tot,1e-6) for n,a in s.W.items()}
    def j(s,P,n): i,w=s.J['joint_'+n]; return (P[i]*w[:,None]).sum(0)/w.sum()
    def w(s,*n): return sum(s.W[x] for x in n)
    def pose(s,P):
        """P: all vertices in game axes. Returns {'open','grip','fist': positions}"""
        W=s.w; trunk=W('Pelvis','root','Group','spine_01','spine_02','spine_03','neck_01','neck_02','head','breast_l','breast_r') if 'breast_l' in s.W else None
        z=np.interp(P[:,1],[.94,1.42,1.60],[.036,.066,.058]); T0=P+np.stack([0*z,0*z,z],1); base=T0*trunk[:,None]; wsum=trunk.copy(); hands={k:np.zeros_like(P) for k in FLEX}
        for si,S in enumerate('lr'):
            sg=1-2*si; J=lambda b,e='head':s.j(P,f'{b}_{S}_{e}'); a=np.array([sg*np.sin(ANG),-np.cos(ANG),0]); zf=np.array([0,0,1.])
            sh,el,wr=J('upperarm'),J('lowerarm'),J('hand'); shm=np.array([sg*D['sh'],CH-D['drop'],0]); elm=shm+a*D['ua']; wrm=elm+a*D['fa']
            # clavicle: glides with the shoulder joint
            c=W(f'clavicle_{S}'); base+=c[:,None]*(P+(shm-sh)*.8+np.stack([0*z,0*z,(z-(shm-sh)[2])*.2],1)); wsum+=c
            U,F=unit(el-sh),unit(wr-el); fl=unit(np.array([0,0,1.])-U*U[2]); fF=unit(np.array([0,0,1.])-F*F[2]); hd=unit(J('middle_01')-wr); th=J('index_01')-J('pinky_01'); th=unit(th-hd*(th@hd)); M=frame(a,zf); MU,MF,MH=frame(U,fl),frame(F,fF),frame(hd,th); lu,lf=np.linalg.norm(el-sh),np.linalg.norm(wr-el)
            tw=unit(th-F*(th@F)); ta=np.arctan2(np.cross(fF,tw)@F,fF@tw)
            seg=lambda o,Bm,l,L,r:((P-o)@Bm)*np.array([r,L/l,r]); wu=W(f'upperarm_{S}',f'upperarm_twist_01_{S}',f'upperarm_twist_02_{S}'); wf=W(f'lowerarm_{S}',f'lowerarm_twist_01_{S}',f'lowerarm_twist_02_{S}')
            pU=shm+seg(sh,MU,lu,D['ua'],1.07)@M.T; q=seg(el,MF,lf,D['fa'],1.05); t=np.clip(((P-el)@F)/lf,0,1); an=-ta*sm(.1,1.,t); cs,sn=np.cos(an),np.sin(an); q=np.stack([q[:,0]*cs+q[:,2]*sn,q[:,1],-q[:,0]*sn+q[:,2]*cs],1); pF=elm+q@M.T
            base+=wu[:,None]*pU+wf[:,None]*pF; wsum+=wu+wf; loc=lambda X:((X-wr)@MH)*1.03; palm=1 if (J('middle_03','tail')-J('middle_01'))@MH[:,0]>0 else -1; pn=M[:,0]*palm; want=np.array([-sg*np.cos(ANG),-np.sin(ANG),0]); s.palm=pn@want
            wh=W(f'hand_{S}'); qa=loc(P)
            for kind in FLEX:
                acc=wh[:,None]*qa
                for k in range(2,6):
                    f=FI[k]; js=[loc(J(f'{f}_0{j}')) if f'joint_{f}_0{j}_{S}_head' in s.J else loc(J(f'{f}_0{j-1}','tail')) for j in (1,2,3)]+[loc(J(f'{f}_03','tail'))]; sp=np.radians(SPREAD[kind][k-2]); d0=np.array([0,np.cos(sp),np.sin(sp)]); p=np.array([palm,0,0.]); o=js[0]*1.; ang=0
                    for j in range(3):
                        d=unit(js[j+1]-js[j]); ax=unit(np.cross(d,p)); ang+=np.radians(FLEX[kind][k-2][j]); nd=d0*np.cos(ang)+p*np.sin(ang); nax=unit(np.cross(d0,p)); acc=acc+W(f'{f}_0{j+1}_{S}')[:,None]*(((qa-js[j])@frame(d,ax))@frame(nd,nax).T+o); o=o+nd*np.linalg.norm(js[j+1]-js[j])
                js=[loc(J('thumb_01')),loc(J('thumb_01','tail')),loc(J('thumb_02','tail')),loc(J('thumb_03','tail'))]; o=js[0]
                for j in range(3):
                    d=unit(js[j+1]-js[j]); v=THUMB[kind][j]; nd=unit(np.array([v[2]*palm,v[0],v[1]])); ref=np.array([palm,0,-.6]); acc=acc+W(f'thumb_0{j+1}_{S}')[:,None]*(((qa-js[j])@frame(d,unit(np.cross(d,ref))))@frame(nd,unit(np.cross(nd,ref))).T+o); o=o+nd*np.linalg.norm(js[j+1]-js[j])
                wa=wh+sum(W(f'{f}_0{j}_{S}') for f in (*FI.values(),'thumb') for j in (1,2,3)); hands[kind]+=wrm*wa[:,None]+acc@M.T
            wsum+=wa; hp,kn,an_=J('thigh'),J('calf'),J('foot'); hm=np.array([sg*D['hip'],D['pelvisY'],0]); am=np.array([sg*(D['hip']+.025),D['ank'],0]); al=unit(am-hm); km=hm+al*D['th']; f=np.array([0,0,1.]); Ml=frame(al,f); U,F=unit(kn-hp),unit(an_-kn)
            wt=W(f'thigh_{S}',f'thigh_twist_01_{S}',f'thigh_twist_02_{S}'); wc=W(f'calf_{S}',f'calf_twist_01_{S}',f'calf_twist_02_{S}',f'foot_{S}',f'ball_{S}')
            base+=wt[:,None]*(hm+(((P-hp)@frame(U,f))*np.array([1,D['th']/np.linalg.norm(kn-hp),1]))@Ml.T)+wc[:,None]*(km+(((P-kn)@frame(F,f))*np.array([1,D['shin']/np.linalg.norm(an_-kn),1]))@Ml.T); wsum+=wt+wc
        s.wsum=wsum; return {k:(base+h)/np.maximum(wsum,1e-6)[:,None] for k,h in hands.items()}
    # ---- weights for the bones of human.ts
    def skin(s,P):
        """P in the bind pose, open hand"""
        W=s.w; o=np.zeros((len(P),38),np.float32); PE,S1,S2,CHb,NE,HE=range(6)
        o[:,PE]+=W('Pelvis','root','Group'); o[:,S1]+=W('spine_01'); o[:,S2]+=W('spine_02'); o[:,CHb]+=W('spine_03','breast_l','breast_r'); o[:,NE]+=W('neck_01')+.55*W('neck_02'); o[:,HE]+=W('head')+.45*W('neck_02')
        for si,S in enumerate('lr'):
            sg=1-2*si; b=(6,16)[si]; a=np.array([sg*np.sin(ANG),-np.cos(ANG),0]); sh=np.array([sg*D['sh'],CH-D['drop'],0]); t=(P-sh)@a; o[:,b]+=W(f'clavicle_{S}'); wa=sum(W(n) for n in s.W if n.endswith('_'+S) and n.split('_')[0] in ('upperarm','lowerarm','hand','index','middle','ring','pinky','thumb')); Lu,Lf=D['ua'],D['fa']
            tr=track(t,[[-.03,b+1],[.075,b+2],[Lu-.05,b+2],[Lu,b+3],[Lu+.05,b+4],[Lu+.42*Lf,b+5],[Lu+.78*Lf,b+6],[Lu+Lf+.012,b+7]],38); hw=wa-W(*[f'{n}_{S}' for n in ('upperarm','upperarm_twist_01','upperarm_twist_02','lowerarm','lowerarm_twist_01','lowerarm_twist_02')]); k=hw>.9; tr[k]=0; tr[k,b+7]=1; o+=tr*wa[:,None]
            b=(26,31)[si]; hm=np.array([sg*D['hip'],D['pelvisY'],0]); am=np.array([sg*(D['hip']+.025),D['ank'],0]); al=unit(am-hm); t=(P-hm)@al; Lt,Ls=D['th'],D['shin']; wl=sum(W(n) for n in s.W if n.endswith('_'+S) and n.split('_')[0] in ('thigh','calf','foot','ball')); o+=track(t,[[-.035,b],[.11,b+1],[Lt-.055,b+1],[Lt,b+2],[Lt+.055,b+3],[Lt+Ls-.035,b+3],[Lt+Ls+.012,b+4]],38)*wl[:,None]
        return o/np.maximum(o.sum(1,keepdims=True),1e-6)
def track(t,an,n):
    o=np.zeros((len(t),n),np.float32); T=np.array([a[0] for a in an])
    i=np.clip(np.searchsorted(T,t,'right')-1,0,len(an)-2); u=sm(0,1,(t-T[i])/(T[i+1]-T[i])); b=np.array([a[1] for a in an]); r=np.arange(len(t)); o[r,b[i]]+=1-u; o[r,b[i+1]]+=u; return o
def top4(o): i=np.argsort(-o,1)[:,:4]; w=np.take_along_axis(o,i,1); w/=np.maximum(w.sum(1,keepdims=True),1e-6); q=np.round(w*255).astype(int); q[:,0]+=255-q.sum(1); return i.astype(np.uint8),q.astype(np.uint8)
