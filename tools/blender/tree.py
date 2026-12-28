from lib import *
def grow(seed=3,H=26,age=1.0,spread=1.0,leafy=1.0,bark=None,leafmat=None,lean=.0,trunk=2.0):
    """an old olive tree: a twisted trunk, wide crown. age 0..1 = seedling to giant"""
    R=random.Random(seed); paths=[]; tips=[]
    def go(p,d,r,L,depth):
        n=max(4,int(L/ (H*.022))); path=[(p.copy(),r)]; q=p.copy(); step=L/n
        for i in range(n):
            w=Vector((R.gauss(0,1),R.gauss(0,1),R.gauss(0,.6)))*(.16 if depth else .10); d=(d+w+Vector((0,0,.05 if depth<3 else -.02))).normalized(); q=q+d*step; rr=r*(1-.42*(i+1)/n) ; path.append((q.copy(),rr))
            if depth>=1 and i>n*.35 and R.random()<.33 and depth<5: go(q,(d+Vector((R.gauss(0,1),R.gauss(0,1),R.gauss(.15,.5)))*.75).normalized(),rr*.5,L*.55,depth+2)
            if depth>=4: tips.append((q.copy(),d.copy()))
        paths.append(path)
        if depth<6:
            for k in range(3 if depth<2 else 2):
                a=R.random()*6.283; t=(.62 if depth==0 else .5)*spread*(.7+.6*R.random()); s=d.orthogonal().normalized(); s=(Matrix.Rotation(a+k*2.1,3,d)@s); go(q,(d*math.cos(t)+s*math.sin(t)).normalized(),path[-1][1]*(.78 if k==0 else .62),L*(.80+.1*R.random()),depth+1)
        else: tips.append((q.copy(),d.copy()))
    # three trunks twisted round each other, as very old olives have
    for k in range(3):
        a=k*2.1; pts=[]; h=H*.26; n=16
        for i in range(n+1): u=i/n; t=a+u*2.6; rr=trunk*.42*(1-u*.45); pts.append((Vector((math.cos(t)*rr+lean*u*u*4,math.sin(t)*rr,u*h-.6)),trunk*(.95-.45*u)*(1+1.1*max(0,.16-u)*4)))
        paths.append(pts); d=(pts[-1][0]-pts[-3][0]).normalized(); d=(d+Vector((math.cos(a+2.6),math.sin(a+2.6),.5))*.7*spread).normalized(); go(pts[-1][0],d,pts[-1][1]*.8,H*.20,1)
    # roots
    for k in range(13):
        a=k/13*6.283+R.random()*.3; q=Vector((math.cos(a)*trunk*.5,math.sin(a)*trunk*.5,trunk*.55)); d=Vector((math.cos(a),math.sin(a),-.28)); r=trunk*(.36+.2*R.random()); pts=[(q.copy(),r)]
        for i in range(16): d=(d+Vector((R.gauss(0,.22),R.gauss(0,.22),0))).normalized(); d.z=-.30+.24*min(1,i/7)+.10*math.sin(i*1.3+k); q=q+d*trunk*.42; r*=.86; pts.append((q.copy(),r))
        paths.append(pts)
    b=tube(paths,bark,12); return b,tips
def leafcluster(m,n=26,size=.5,seed=1,shape=(.075,.30)):
    R=random.Random(seed); V=[];F=[]
    for i in range(n):
        p=Vector((R.gauss(0,.30),R.gauss(0,.30),R.gauss(0,.26)))*size; d=Vector((R.gauss(0,1),R.gauss(0,1),R.gauss(.1,.8))).normalized(); s=d.orthogonal().normalized(); s=Matrix.Rotation(R.random()*6.28,3,d)@s; L=shape[1]*size*(.7+.6*R.random()); W=shape[0]*size; u=d.cross(s); b=len(V)
        V+=[p,p+d*L*.4+s*W+u*W*.25,p+d*L,p+d*L*.4-s*W+u*W*.25]; F+=[(b,b+1,b+2),(b,b+2,b+3)]
    return mesh('leaf',V,F,m,False)
def leafmat(c1,c2,trans=.5,name='leafm'):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; n.clear(); o=n.new('ShaderNodeOutputMaterial'); a=n.new('ShaderNodeBsdfPrincipled'); t=n.new('ShaderNodeBsdfTranslucent'); x=n.new('ShaderNodeMixShader'); x.inputs[0].default_value=trans; i=n.new('ShaderNodeObjectInfo'); r=n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color=(*c1,1); r.color_ramp.elements[1].color=(*c2,1); l.new(i.outputs['Random'],r.inputs[0]); l.new(r.outputs[0],a.inputs['Base Color']); l.new(r.outputs[0],t.inputs[0]); a.inputs['Roughness'].default_value=.45; l.new(a.outputs[0],x.inputs[1]); l.new(t.outputs[0],x.inputs[2]); l.new(x.outputs[0],o.inputs[0]); return m
def barkmat(scale=1):
    m,b=mat('bark',rough=.9); n=m.node_tree.nodes; l=m.node_tree.links; d=f'{S}/models/dead_tree_trunk_02/textures/dead_tree_trunk_02_'; 
    c=n.new('ShaderNodeTexCoord'); mp=n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(.22,.22,.22); l.new(c.outputs['Object'],mp.inputs[0])
    def tex(f,nc):
        t=n.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(d+f); t.projection='BOX'; t.projection_blend=.4; l.new(mp.outputs[0],t.inputs[0]); 
        if nc: t.image.colorspace_settings.name='Non-Color'
        return t
    a=tex('diff_2k.jpg',False); h=n.new('ShaderNodeTexNoise'); h.inputs['Scale'].default_value=2.2; h.inputs['Detail'].default_value=8; mp2=n.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value=(1.6,1.6,.35); l.new(c.outputs['Object'],mp2.inputs[0]); l.new(mp2.outputs[0],h.inputs['Vector']); bu=n.new('ShaderNodeBump'); bu.inputs['Distance'].default_value=.35; l.new(h.outputs[0],bu.inputs['Height']); l.new(bu.outputs[0],b.inputs['Normal']); l.new(a.outputs[0],b.inputs['Base Color']); return m
