import sys; sys.path.insert(0,'work'); from person import *
# hair, brows and lashes as plain point lists on the unshaped head
reset(1,64,64); out={}
for n in ('SlickedBack','Combover_zoro_d','Back1','SceneHair_1_O4saken','Bob','mind_eyebrows_02','mind_eyebrows_05','mind_eyebrows_08','mind_eyebrows_11_Default','mind_eyebrows_14'):
    k,=append('hair.blend',n); d=k.data; a=np.zeros(len(d.points)*3,np.float32); d.attributes['position'].data.foreach_get('vector',a); sz=np.array([len(c.points) for c in d.curves]); a=a.reshape(-1,3); out[n]=a; out[n+'_n']=sz; r=a[np.r_[0,np.cumsum(sz)[:-1]]]; print('INFO',n,len(sz),np.unique(sz)[:5],'root',r.min(0).round(3),r.max(0).round(3),'all',a.min(0).round(3),a.max(0).round(3))
o,=append('char.blend','cm_vitruvian'); dg=bpy.context.evaluated_depsgraph_get(); e=o.evaluated_get(dg)
for ps in e.particle_systems:
    ns=ps.settings; print('INFO psys',ps.name,ns.count,ns.hair_step,ns.display_step,len(ps.particles),ns.child_type)
    P=[]; 
    for i in range(len(ps.particles)): P.append([list(h.co) for h in ps.particles[i].hair_keys])
    P=[np.array(p) for p in P]; P=[np.stack([np.interp(np.linspace(0,1,5),np.linspace(0,1,len(p)),p[:,k]) for k in range(3)],1) for p in P if len(p)>1]; q=np.array(P,np.float32); print('INFO keys',q.shape,q.reshape(-1,3).min(0),q.reshape(-1,3).max(0)); out['ps_'+ps.name]=q
me=o.data
for n in ('BeardShadowMask','HairAO','ColLipMask'):
    a=me.attributes[n]; print('INFO attr',n,a.domain,a.data_type,len(a.data))
    if a.data_type in('FLOAT_COLOR','BYTE_COLOR'): v=np.zeros(len(a.data)*4,np.float32); a.data.foreach_get('color',v); v=v.reshape(-1,4)[:,0]
    else: v=np.zeros(len(a.data),np.float32); a.data.foreach_get('value',v)
    if a.domain=='CORNER': L=np.zeros(len(me.loops),int); me.loops.foreach_get('vertex_index',L); w=np.zeros(len(me.vertices),np.float32); w[L]=v; v=w
    out[n]=v; print('INFO',v.min(),v.max(),v.mean())
np.savez_compressed('work/strands.npz',**out)
