import bpy, math, random, sys, os
from mathutils import Vector, Matrix, noise
S=os.getcwd()
def reset(samples=96,w=1280,h=720,bounces=6):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='CUDA'; p.get_devices()
    for d in p.devices: d.use=d.type=='CUDA'
    c=s.cycles; c.device='CPU'; c.samples=samples; c.use_adaptive_sampling=True; c.adaptive_threshold=.03; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=bounces; c.transparent_max_bounces=12; c.caustics_reflective=c.caustics_refractive=False; c.sample_clamp_indirect=6
    s.render.resolution_x=w; s.render.resolution_y=h; s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'; s.render.image_settings.file_format='PNG'; return s
def world(sky,yaw=0,strength=1,tint=(1,1,1),sat=1):
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; n=w.node_tree.nodes; l=w.node_tree.links; bg=n.get('Background') or n.new('ShaderNodeBackground'); out=n.get('World Output') or n.new('ShaderNodeOutputWorld'); l.new(bg.outputs[0],out.inputs[0])
    e=n.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(f'{S}/sky/{sky}.hdr'); m=n.new('ShaderNodeMapping'); t=n.new('ShaderNodeTexCoord'); m.inputs['Rotation'].default_value[2]=yaw; l.new(t.outputs['Generated'],m.inputs[0]); l.new(m.outputs[0],e.inputs[0])
    h=n.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value=sat; l.new(e.outputs[0],h.inputs['Color']); x=n.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[7].default_value=(*tint,1); l.new(h.outputs[0],x.inputs[6]); l.new(x.outputs[2],bg.inputs[0]); bg.inputs[1].default_value=strength; return w
def cam(pano=False,pos=(0,1.9,4.7),look=(0,.95,0),fov=60):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); bpy.context.scene.camera=o; c.clip_end=20000
    P=Vector((pos[0],-pos[2],pos[1])); o.location=P
    if pano: c.type='PANO'; c.panorama_type='EQUIRECTANGULAR' if hasattr(c,'panorama_type') else None; o.rotation_euler=(math.pi/2,0,0)
    else: o.rotation_euler=(Vector((look[0],-look[2],look[1]))-P).to_track_quat('-Z','Y').to_euler(); c.sensor_fit='VERTICAL'; c.angle=math.radians(fov)
    return o
def mat(name,base=(.5,.5,.5),rough=.6,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(*base,1); b.inputs['Roughness'].default_value=rough
    for a,v in k.items(): b.inputs[a.replace('_',' ')].default_value=v
    return m,b
def mesh(name,v,f,m=None,smooth=True,col=None):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.update(); o=bpy.data.objects.new(name,me); (col or bpy.context.collection).objects.link(o)
    if m: me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def model(i):
    a=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{S}/models/{i}/{i}.gltf'); return [o for o in bpy.data.objects if o not in a and o.type=='MESH'][0]
def copy(o,loc,scale=1,rot=(0,0,0)):
    c=o.copy(); bpy.context.collection.objects.link(c); c.parent=None; c.location=loc; c.scale=(scale,)*3 if not hasattr(scale,'__len__') else scale; c.rotation_mode='XYZ'; c.rotation_euler=rot; return c
def fog(den=.002,col=(.8,.75,.7),size=(3000,3000,400),aniso=.4,falloff=None):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,size[2]/2-2)); o=bpy.context.object; o.scale=size; m=bpy.data.materials.new('fog'); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; n.clear(); out=n.new('ShaderNodeOutputMaterial'); v=n.new('ShaderNodeVolumePrincipled'); v.inputs['Color'].default_value=(*col,1); v.inputs['Density'].default_value=den; v.inputs['Anisotropy'].default_value=aniso; l.new(v.outputs[0],out.inputs['Volume']); o.data.materials.append(m); return o
def sun(rot,power=3,col=(1,.85,.65),angle=.02):
    d=bpy.data.lights.new('s','SUN'); d.energy=power; d.color=col; d.angle=angle; o=bpy.data.objects.new('s',d); bpy.context.collection.objects.link(o); o.rotation_euler=rot; return o
def tube(paths,m,sides=10):
    """paths: list of [(point, radius), ...] -> one bark mesh with uv"""
    V=[];F=[];U=[]
    for path in paths:
        base=len(V); up=Vector((.13,.99,.05)); L=0
        for i,(p,r) in enumerate(path):
            d=((path[min(i+1,len(path)-1)][0])-(path[max(i-1,0)][0])).normalized(); a=d.cross(up).normalized(); b=d.cross(a).normalized(); 
            if i: L+=(p-path[i-1][0]).length
            for k in range(sides+1):
                t=k/sides*2*math.pi; q=1+.16*noise.noise(Vector((p.x*.9+math.cos(t)*1.4,p.y*.9+math.sin(t)*1.4,p.z*.35)))*min(1,r*2); V.append(p+(a*math.cos(t)+b*math.sin(t))*r*q); U.append((k/sides*max(1,round(r*2.2)),L*.35))
        for i in range(len(path)-1):
            for k in range(sides): x=base+i*(sides+1)+k; F.append((x,x+1,x+sides+2,x+sides+1))
    o=mesh('bark',V,F,m); uv=o.data.uv_layers.new(name='UVMap'); 
    for l in o.data.loops: uv.data[l.index].uv=U[l.vertex_index]
    return o
def scatter(points,child,name='sc'):
    """points: list of Matrix. Real instances through one-triangle-per-point faces"""
    V=[];F=[]
    for M in points:
        s=M.to_scale().x; b=len(V); 
        for x,y in ((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)): V.append(M@Vector((x,y,0)))
        F.append((b,b+1,b+2,b+3))
    o=mesh(name,V,F,None,False); o.instance_type='FACES'; o.use_instance_faces_scale=True; o.show_instancer_for_render=False; child.parent=o; child.location=(0,0,0); return o
