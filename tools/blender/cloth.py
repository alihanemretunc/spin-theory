import sys; sys.path.insert(0,'work'); from person import *; import warp as Wp, time
from mathutils.kdtree import KDTree
s=reset(16,900,620); t0=time.time(); rig=Wp.Rig(R); M={'Gender_Male':1.0,'BodyType_Lean':.35,'BodyType_MesoMorph':.25}; P0=shape(M); Pg=Wp.G(P0); Q=rig.pose(Pg); q=Q['open']; print('INFO palm',rig.palm,'wsum',rig.wsum.min(),rig.wsum.max(),'t',time.time()-t0)
np.savez_compressed('work/body.npz',open=Q['open'],grip=Q['grip'],fist=Q['fist'],P0=P0)
Z=lambda p:np.stack([p[:,0],-p[:,2],p[:,1]],1)                     # game -> blender axes, metres in the bind pose
r=np.load('work/red4.npz'); st=np.r_[0,np.cumsum(r['lt'])]; F=[r['orig'][r['loops'][st[i]:st[i+1]]].tolist() for i in range(len(r['lt'])) if r['mat'][i] in (1,2)]; vs=sorted({a for f in F for a in f}); ix={v:i for i,v in enumerate(vs)}
bodyO=mesh('body',Z(q[vs]).tolist(),[[ix[a] for a in f] for f in F]); sk,_=mat('grey',(.55,.42,.36),.6); bodyO.data.materials.append(sk)
# garments follow the surface they were made for
kd=KDTree(len(vs)); [kd.insert(BASE[v],i) for i,v in enumerate(vs)]; kd.balance(); BQ=Z(q)
def carry(co,inflate=0):
    """moves garment points with the nearest skin: rigid piece by piece, so the cloth keeps its folds"""
    out=np.zeros_like(co); sc=Wp.K
    for i,v in enumerate(co):
        a=np.zeros(3); w=0
        for c,j,d in kd.find_n(v,8): k=1/(d*d+1e-5); a+=(BQ[vs[j]]+(v-BASE[vs[j]])*sc)*k; w+=k
        out[i]=a/w
    return out
def garment(f,n):
    o,=append(f,n); c=np.zeros(len(o.data.vertices)*3); o.data.vertices.foreach_get('co',c); return o,c.reshape(-1,3)
sh,c=garment('assets/Shirt.blend','Shirt'); print('INFO shirt z',c.min(0),c.max(0)); c=carry(c); 
def relaxed(o,c,n,w=.5):
    e=np.zeros(len(o.data.edges)*2,int); o.data.edges.foreach_get('vertices',e); e=e.reshape(-1,2); deg=np.bincount(e.reshape(-1),minlength=len(c))[:,None]
    for _ in range(n): a=np.zeros_like(c); np.add.at(a,e[:,0],c[e[:,1]]); np.add.at(a,e[:,1],c[e[:,0]]); c=c*(1-w)+w*a/np.maximum(deg,1)
    return c
sh.data.vertices.foreach_set('co',c.reshape(-1)); sh.data.update()
# shorts: the trousers, cut below the knee and widened
pa,c=garment('assets/Pants.blend','Pants'); print('INFO pants z',c.min(0),c.max(0)); c=carry(c); cut=.405
import bmesh
for si in (0,1):
    sg=1-2*si; k=(c[:,0]*sg>0); hz=Wp.D['pelvisY']; t=np.clip((hz-.02-c[:,2])/(hz-cut),0,1); ax=sg*(Wp.D['hip']+.025*np.clip((hz-c[:,2])/.87,0,1)+.012*t); g=1+.62*t**.8
    x=np.where(k,ax+(c[:,0]-ax)*g,c[:,0]); y=np.where(k,-.0+(c[:,1]+.0)*(1+.52*t**.8),c[:,1]); inner=(x*sg<.006)&k; x=np.where(inner,sg*.006,x); c=np.stack([x,y,c[:,2]],1)
pa.data.vertices.foreach_set('co',c.reshape(-1)); pa.data.update(); bm=bmesh.new(); bm.from_mesh(pa.data); bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,cut),plane_no=(0,0,-1),clear_outer=True); bm.to_mesh(pa.data); bm.free()
for o,col in ((sh,(.03,.09,.35)),(pa,(.02,.02,.03))): m,_=mat('c',col,.8); o.data.materials.clear(); o.data.materials.append(m)
# drape: a real cloth simulation over the body
bodyO.modifiers.new('col','COLLISION'); bodyO.collision.thickness_outer=.006; bodyO.collision.cloth_friction=8
def drape(o,pin,frames,mass=.25,shrink=0.0):
    vg=o.vertex_groups.new(name='pin'); 
    for v in o.data.vertices:
        w=pin(v.co); 
        if w>0: vg.add([v.index],w,'REPLACE')
    m=o.modifiers.new('cl','CLOTH'); st=m.settings; st.quality=8; st.mass=mass; st.tension_stiffness=st.compression_stiffness=14; st.shear_stiffness=6; st.bending_stiffness=.08; st.vertex_group_mass='pin'; st.pin_stiffness=1; st.shrink_min=shrink; cs=m.collision_settings; cs.use_collision=True; cs.distance_min=.004; cs.collision_quality=3; cs.use_self_collision=False; m.point_cache.frame_end=frames; return m
hzz=Wp.D['pelvisY']; sc=bpy.context.scene; sc.frame_start=1; sc.frame_end=30
def save(o,n):
    dg=bpy.context.evaluated_depsgraph_get(); e=o.evaluated_get(dg).to_mesh(); c=np.zeros(len(e.vertices)*3); e.vertices.foreach_get('co',c); c=c.reshape(-1,3); L=np.zeros(len(e.loops),int); e.loops.foreach_get('vertex_index',L); lt=np.zeros(len(e.polygons),int); e.polygons.foreach_get('loop_total',lt); uv=np.zeros(len(e.loops)*2); (e.uv_layers.active and e.uv_layers.active.data.foreach_get('uv',uv)); np.savez_compressed(f'work/{n}.npz',co=c,loops=L,lt=lt,uv=uv.reshape(-1,2)); print('INFO',n,len(c),len(lt),c.min(0).round(3),c.max(0).round(3)); return c
def run(o,n):
    for f in range(1,31): sc.frame_set(f)
    c=save(o,n); [o.modifiers.remove(m) for m in list(o.modifiers)]; o.data.vertices.foreach_set('co',c.reshape(-1)); o.data.update(); sc.frame_set(1)
sh.hide_viewport=True; drape(pa,lambda v:1 if v.z>hzz+.075 else 0,30,.3,-.02); run(pa,'shorts'); pa.modifiers.new('col','COLLISION'); pa.collision.thickness_outer=.007; sh.hide_viewport=False
# the hem starts outside the shorts
c=np.zeros(len(sh.data.vertices)*3); sh.data.vertices.foreach_get('co',c); c=c.reshape(-1,3); k=1+.16*Wp.sm(1.14,1.0,c[:,2])*(np.abs(c[:,0])<.24); c[:,0]*=k; c[:,1]=(c[:,1]-.0)*k; sh.data.vertices.foreach_set('co',c.reshape(-1)); drape(sh,lambda v:1 if v.z>1.44 else 0,30,.2,-.06); run(sh,'shirt')
print('INFO sim',time.time()-t0)
world('belfast_sunset_puresky',yaw=2,strength=.8); sun((.9,0,.6),3); cam(False,(0,1.0,5.2),(0,.92,0),24); s.view_settings.look='None'
b2=[copy(o,(-.95,0,0)) for o in (bodyO,sh,pa)]
for o in (bodyO,sh,pa): o.location.x=0
# back view: turn the evaluated copies
for o in b2: 
    for m in list(o.modifiers): o.modifiers.remove(m)
for o,n in zip(b2[1:],('shirt','shorts')): z=np.load(f'work/{n}.npz'); o.data=o.data.copy(); o.data.vertices.foreach_set('co',z['co'].reshape(-1)); o.data.update()
for o in b2: o.rotation_euler=(0,0,math.pi)
s.render.filepath=S+'/out/cloth.png'; bpy.ops.render.render(write_still=True); print('INFO DONE',time.time()-t0)
