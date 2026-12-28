import sys; sys.path.insert(0,'work'); from person import *
o=body(BASE); [o.modifiers.remove(m) for m in list(o.modifiers)]; me=o.data; bpy.context.view_layer.objects.active=o
a=me.attributes.new('orig','INT','POINT'); a.data.foreach_set('value',np.arange(len(me.vertices)))
uv=me.uv_layers['VitruvianUV_UDIM'].data; U=np.zeros(len(uv)*2); uv.foreach_get('uv',U); U=U.reshape(-1,2)
mi=np.zeros(len(me.polygons),int); me.polygons.foreach_get('material_index',mi); F=np.zeros(len(me.loops),int); me.loops.foreach_get('vertex_index',F); F=F.reshape(-1,4); til=np.floor(U.reshape(-1,4,2)[:,:,0].mean(1)).astype(int)
for t in range(8):
    k=til==t; 
    if k.any(): v=BASE[F[k].reshape(-1)]; print('INFO tile',1001+t,k.sum(),'mats',np.unique(mi[k]),v.min(0).round(2),v.max(0).round(2))
for it in (2,4):
    m=o.modifiers.new('d','DECIMATE'); m.decimate_type='UNSUBDIV'; m.iterations=it; dg=bpy.context.evaluated_depsgraph_get(); e=o.evaluated_get(dg).to_mesh(); n=len(e.vertices); L=np.zeros(len(e.loops),int); e.loops.foreach_get('vertex_index',L); lt=np.zeros(len(e.polygons),int); e.polygons.foreach_get('loop_total',lt); pm=np.zeros(len(e.polygons),int); e.polygons.foreach_get('material_index',pm)
    ori=np.zeros(n,int); e.attributes['orig'].data.foreach_get('value',ori); u2=np.zeros(len(e.loops)*2); e.uv_layers['VitruvianUV_UDIM'].data.foreach_get('uv',u2); co=np.zeros(n*3); e.vertices.foreach_get('co',co); print('INFO iter',it,'verts',n,'polys',len(lt),np.bincount(lt),'mats',np.bincount(pm),'drift',np.abs(co.reshape(-1,3)-BASE[ori]).max())
    np.savez(f'work/red{it}.npz',loops=L,lt=lt,mat=pm,orig=ori,uv=u2.reshape(-1,2)); o.modifiers.remove(m)
# small previews of the maps
for f in ('skin_light_col.1001','skin_light_col.1002','skin_light_col.1003','skin_light_col.1004','iris_col.1007','sclera_col.1005'):
    i=bpy.data.images.load(R+'textures/4K/'+f+'.exr'); i.scale(320,320); x=np.zeros(320*320*4,np.float32); i.pixels.foreach_get(x); np.save('work/prev_'+f+'.npy',x.reshape(320,320,4)); bpy.data.images.remove(i)
c=np.concatenate([np.concatenate([np.load('work/prev_'+f+'.npy') for f in g],1) for g in (('skin_light_col.1002','skin_light_col.1003','skin_light_col.1004'),('skin_light_col.1001','sclera_col.1005','iris_col.1007'))][:2],0); c[...,:3]=np.clip(c[...,:3],0,1)**(1/2.2); c[...,3]=1
j=bpy.data.images.new('c',c.shape[1],c.shape[0]); j.pixels.foreach_set(c.astype(np.float32).reshape(-1)); j.filepath_raw=S+'/out/maps.png'; j.file_format='PNG'; j.save()
th=[('sys',x) for x in ('shoes01','shoes02','shoes03','shoes04','shoes05','shoes06')]
