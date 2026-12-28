import sys; sys.path.insert(0,'work'); from lib import *
import numpy as np, time
R=S+'/vit/Vitruvian/'
def yaml(p):
    d={}; sec=None
    for l in open(R+p):
        l=l.rstrip()
        if l and l[0]!=' ': sec=l.split(':')[0]; d[sec]={}
        elif ':' in l:
            k,v=l.strip().rsplit(':',1)
            try: d[sec][k]=float(v)
            except: d[sec][k]=[float(x) for x in v.strip(' []').split(',')] if '[' in v else v
    return d
def delta(n,lv='L2'):
    p=f'{R}morphs/{lv}/{n}'; z=np.load(p+'.npz'); d=np.zeros((173928,3)); d[z['idx']]=z['delta']; return d
BASE=np.load(R+'morphs/L1/Default.npy')
def shape(m):
    P=BASE.copy()
    for k,v in m.items():
        if v and not k.startswith('Fantasy') and os.path.exists(f'{R}morphs/L2/{k}.npz'): P+=delta(k)*v
    return P
def append(f,*names):
    with bpy.data.libraries.load(R+f) as (a,b): b.objects=[n for n in names]
    for o in b.objects: bpy.context.collection.objects.link(o)
    return b.objects
def body(P):
    o,=append('char.blend','cm_vitruvian'); assert len(o.data.vertices)==len(P); 
    if o.data.shape_keys: o.shape_key_clear()
    o.data.vertices.foreach_set('co',P.reshape(-1)); o.data.update(); return o
