"""The five worlds of Rally Beat, each in five states from barren to full. -- <world> <state 0..4> <out> [pano W | view] """
import sys; sys.path.insert(0,'work'); from tree import *; import time
q=sys.argv[sys.argv.index('--')+1:]; WORLD=q[0]; U=float(q[1])/4; OUT=q[2]; PANO=q[3]=='pano'; W=int(q[4]) if len(q)>4 else 1024; t0=time.time()
s=reset(int(q[5]) if len(q)>5 else 32,W,W//2 if PANO else W*9//16); s.render.threads_mode='FIXED'; s.render.threads=int(q[6]) if len(q)>6 else 11
s.view_settings.look='AgX - High Contrast'; s.view_settings.exposure=-.35
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(max(0,min(1,(x-a)/(b-a)))); mix=lambda a,b,t:a+(b-a)*t; mixc=lambda a,b,t:tuple(mix(x,y,t) for x,y in zip(a,b)); R=random.Random(11)
def link(m): return m.node_tree.nodes,m.node_tree.links
def noise_ground(name,c1,c2,scale=.3,rough=.9,bump=.3,bs=6,wet=0,c3=None):
    m,b=mat(name,c1,rough); n,l=link(m); t=n.new('ShaderNodeTexCoord'); a=n.new('ShaderNodeTexNoise'); a.inputs['Scale'].default_value=scale; a.inputs['Detail'].default_value=9; l.new(t.outputs['Object'],a.inputs['Vector']); r=n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.35; r.color_ramp.elements[1].position=.68; r.color_ramp.elements[0].color=(*c1,1); r.color_ramp.elements[1].color=(*c2,1); l.new(a.outputs[0],r.inputs[0]); l.new(r.outputs[0],b.inputs['Base Color']); d=n.new('ShaderNodeTexNoise'); d.inputs['Scale'].default_value=bs; d.inputs['Detail'].default_value=6; l.new(t.outputs['Object'],d.inputs['Vector']); u=n.new('ShaderNodeBump'); u.inputs['Distance'].default_value=bump; l.new(d.outputs[0],u.inputs['Height']); l.new(u.outputs[0],b.inputs['Normal'])
    if wet:
        w=n.new('ShaderNodeValToRGB'); w.color_ramp.elements[0].position=.42; w.color_ramp.elements[1].position=.55; w.color_ramp.elements[0].color=(.04,)*3+(1,); w.color_ramp.elements[1].color=(rough,)*3+(1,); l.new(a.outputs[0],w.inputs[0]); l.new(w.outputs[0],b.inputs['Roughness'])
    return m
def water(col=(.045,.075,.085),h=-.02,wave=.010,scale=1.1,size=9000,rough=.03):
    m,b=mat('water',col,rough,Specular_IOR_Level=.6); n,l=link(m); t=n.new('ShaderNodeTexCoord'); a=n.new('ShaderNodeTexNoise'); a.inputs['Scale'].default_value=scale; a.inputs['Detail'].default_value=4; l.new(t.outputs['Object'],a.inputs['Vector']); u=n.new('ShaderNodeBump'); u.inputs['Distance'].default_value=wave; u.inputs['Strength'].default_value=.6; l.new(a.outputs[0],u.inputs['Height']); l.new(u.outputs[0],b.inputs['Normal']); return mesh('sea',[(-size,-size,h),(size,-size,h),(size,size,h),(-size,size,h)],[(0,1,2,3)],m)
def terrain(m,f,size=700,n=260,cx=0,cy=0,flat=9):
    """height field; dense near the table"""
    ax=[math.copysign(abs(i/n*2-1)**2.4,i/n*2-1)*size for i in range(n+1)]; V=[(x+cx,y+cy,f(x+cx,y+cy)*sm(flat,flat*2.6,math.hypot(x+cx,y+cy))) for y in ax for x in ax]; F=[(j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i) for j in range(n) for i in range(n)]; return mesh('land',V,F,m)
nz=lambda x,y,s,o=0:noise.noise(Vector((x/s+o,y/s-o,o*1.7)))
fbm=lambda x,y,s,o=0:nz(x,y,s,o)+.5*nz(x,y,s/2.1,o+3)+.25*nz(x,y,s/4.3,o+7)+.12*nz(x,y,s/9,o+9)
ridge=lambda x,y,s,o=0:sum((1-abs(nz(x,y,s/2.1**k,o+k*5))*2)*.5**k for k in range(5))
def rock(i): o=model(i); o.hide_render=True; return o
def ring(o,n,r0,r1,z,s0,s1,seed=1,skip=0,flip=False):
    """rocks all round, none in front of the opponent if skip"""
    r=random.Random(seed)
    for i in range(n):
        a=i/n*6.283+r.uniform(-.25,.25)
        if abs(math.atan2(math.sin(a),math.cos(a)))<skip: continue
        d=r.uniform(r0,r1); copy(o,(math.sin(a)*d,math.cos(a)*d,z+r.uniform(-1,0)*s0),r.uniform(s0,s1),(math.pi if flip else 0,0,r.random()*6.28))
def glow(col,power): m=bpy.data.materials.new('glow'); m.use_nodes=True; n,l=link(m); n.clear(); o=n.new('ShaderNodeOutputMaterial'); e=n.new('ShaderNodeEmission'); e.inputs[0].default_value=(*col,1); e.inputs[1].default_value=power; l.new(e.outputs[0],o.inputs[0]); return m
def blades(area,n,child,seed=2,scale=(.8,1.3),keep=None,h=None,tilt=.12):
    r=random.Random(seed); P=[]
    for i in range(n):
        a=r.random()*6.283; d=area[0]+(area[1]-area[0])*r.random()**1.7; x,y=math.sin(a)*d,math.cos(a)*d
        if keep and not keep(x,y): continue
        P.append(Matrix.Translation((x,y,h(x,y) if h else 0))@Matrix.Rotation(r.uniform(-tilt,tilt),4,'X')@Matrix.Rotation(r.uniform(-tilt,tilt),4,'Y')@Matrix.Rotation(r.random()*6.28,4,'Z')@Matrix.Scale(r.uniform(*scale)*(1+d/90),4))
    return scatter(P,child)
def tuft(m,n,h,w,spread,head=None,seed=1,bend=.25):
    r=random.Random(seed); V=[];F=[];M=[]
    for i in range(n):
        x,y=r.gauss(0,spread),r.gauss(0,spread); a=r.random()*6.28; b=r.uniform(.2,1)*bend; hh=h*r.uniform(.75,1.15); dx,dy=math.cos(a)*b*hh,math.sin(a)*b*hh; px,py=-math.sin(a)*w,math.cos(a)*w; k=len(V)
        for t in (0,.5,1): V+=[(x+dx*t*t-px*(1-t*.8),y+dy*t*t-py*(1-t*.8),hh*t),(x+dx*t*t+px*(1-t*.8),y+dy*t*t+py*(1-t*.8),hh*t)]
        F+=[(k,k+1,k+3,k+2),(k+2,k+3,k+5,k+4)]; M+=[0,0]
        if head:
            for j in range(9):                                      # the ear: grains in two rows with awns
                t=j/9; c=Vector((x+dx*(1+t*.18),y+dy*(1+t*.18),hh+t*h*.13)); 
                for g in (-1,1): k=len(V); o=Vector((-math.sin(a)*g,math.cos(a)*g,0))*w*1.7; V+=[tuple(c),tuple(c+o+Vector((0,0,h*.012))),tuple(c+o*.7+Vector((0,0,h*.075))),tuple(c+Vector((dx*.02,dy*.02,h*.035)))]; F.append((k,k+1,k+2,k+3)); M.append(1)
    o=mesh('tuft',V,F,None,False); o.data.materials.append(m); 
    if head: o.data.materials.append(head)
    o.data.polygons.foreach_set('material_index',M); return o
def fogs(den,col,h=120,an=.35): return fog(den,col,(2400,2400,h),an)

def w_tree():       # rooted: stays where it is, and what it needs comes to it
    world('belfast_sunset_puresky',yaw=.3,strength=mix(.55,.72,U),tint=mixc((.78,.84,1),(1.10,.95,.84),U),sat=mix(.55,1.15,U)); sun((math.radians(74),0,math.radians(-62)),mix(.8,6.0,U),mixc((.9,.92,1),(1,.72,.42),U),.03)
    if U<.3: g=noise_ground('dry',(.20,.15,.11),(.42,.34,.26),.05,.95,.12,2.2); cr=terrain(g,lambda x,y:fbm(x,y,60)*2.5,900)
    water(mixc((.09,.08,.07),(.03,.07,.08),U),mix(-.45,-.03,sm(0,.35,U)),mix(.004,.010,U))
    H=[8,16,27,38,46][round(U*4)]; tr,tips=grow(seed=5,H=H,bark=barkmat(),trunk=H*.078); at=Vector((-11,58+H*1.15,-.35)); tr.location=at; lf=[.10,.45,.75,1,1.35][round(U*4)]; lm=leafmat(mixc((.20,.17,.08),(.09,.17,.05),U),mixc((.32,.24,.10),(.50,.46,.12),U)); P=[]
    for p,d in tips:
        for k in range(3):
            if R.random()<lf/1.35*(.9 if U>.1 else .5): P.append(Matrix.Translation(at+p+Vector((R.gauss(0,1),R.gauss(0,1),R.gauss(0,.8)))*H*.018)@Matrix.Rotation(R.random()*6.28,4,Vector((R.random()-.5,R.random()-.5,R.random()-.5)).normalized())@Matrix.Scale(H*.034*(.7+.7*R.random()),4))
    scatter(P,leafcluster(lm,34,1.0)); c=rock('namaqualand_cliff_02'); r=rock('rock_face_01'); copy(c,at+Vector((3,H*.09,-3.2)),.5+H*.022,(0,0,1.2)); copy(c,at+Vector((-H*.2,H*.18,-3.6)),.4+H*.02,(0,0,3.6))
    n=round(mix(3,30,U))                                              # stones that have forgotten their weight
    for i in range(n):
        a=R.uniform(-3.1,3.1); d=R.uniform(60,280); 
        if abs(a)<.55 and d<130: continue
        copy(c if i%2 else r,(math.sin(a)*d,math.cos(a)*d,R.uniform(9,60)*(d/140)**.8),R.uniform(.12,.5)*d/80*(1 if i%2 else 2.4),(R.uniform(2.6,3.6),R.uniform(-.3,.3),R.random()*6))
    ring(rock('mountainside'),9,520,760,-14,5,9,3); fogs(mix(.0016,.0009,U),mixc((.72,.74,.80),(1,.80,.64),U),150)
def w_bread():      # the field, the mill, the oven: no step can be skipped
    world('rural_evening_road' if False else 'belfast_sunset_puresky',yaw=2.4,strength=mix(.5,.62,U),tint=mixc((.72,.80,.98),(1.12,.92,.76),U),sat=mix(.7,1.25,U)); sun((math.radians(mix(60,78,U)),0,math.radians(38)),mix(1.5,6,U),mixc((.95,.95,1),(1,.64,.32),U),.03)
    h=lambda x,y:fbm(x,y,130,2)*7+.18*math.sin(x*3.6)*(1-sm(.0,.4,U)); g=noise_ground('soil',(.055,.035,.022),(.14,.09,.055),.5,.95,.10,5); terrain(g,h,900,300,flat=7)
    H=lambda x,y:h(x,y)*sm(7,18,math.hypot(x,y))
    st=round(U*4); green=sm(.1,.4,U)*(1-sm(.45,.75,U)); stem,_=mat('stem',mixc((.42,.30,.10),(.10,.22,.035),green),.7,Transmission_Weight=0); ear,_=mat('ear',mixc((.72,.46,.13),(.22,.33,.06),green),.55)
    if st>=1: hh=[0,.22,.72,.95,1.0][st]; T=tuft(stem,46,hh,.0028+hh*.0018,.17,ear if st>=2 else None,3,.22); rad=(9.4,120); blades(rad,[0,26000,34000,42000,42000][st],T,5,(.85,1.2),None,H,.10)
    # millstones hanging in the evening sky, turning slower than the eye can see
    ms=noise_ground('stone',(.22,.19,.16),(.42,.38,.32),.6,.92,.35,3); 
    def stone(at,r,rot):
        V=[];F=[];n=96; prof=[(.16,-.11),(.16,.11),(.9,.13),(1,.09),(1,-.09),(.9,-.13)]
        for i in range(n):
            a=i/n*6.283
            for pr,pz in prof: g_=1-.012*math.sin(a*24)**8; V.append((math.cos(a)*pr*r*g_,math.sin(a)*pr*r*g_,pz*r))
        m=len(prof)
        for i in range(n):
            for j in range(m): F.append((i*m+j,((i+1)%n)*m+j,((i+1)%n)*m+(j+1)%m,i*m+(j+1)%m))
        o=mesh('mill',V,F,ms,False); o.location=at; o.rotation_euler=rot; return o
    k=sm(.2,.8,U); 
    if st>=2: stone((-34,120,34),20*mix(.8,1,k),(1.18,.22,.4)); stone((40,170,58),15,(1.32,-.25,1)); 
    if st>=3: stone((-6,235,92),30,(1.25,.04,2)); stone((95,90,40),9,(1.0,.5,0)); stone((-120,40,46),14,(1.1,.7,0))
    # the oven: a clay dome on the hill whose mouth shines like a second sun
    clay=noise_ground('clay',(.36,.20,.11),(.55,.34,.20),.35,.95,.25,4); 
    if st>=1:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=96,ring_count=48,radius=1,location=(17,78,H(17,78)-1)); o=bpy.context.object; sc=mix(5,11,U); o.scale=(sc,sc,sc*.86); o.data.materials.append(clay); bpy.ops.object.shade_smooth(); 
        bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=.36*sc,depth=.7*sc,location=(17-.20*sc,78-.86*sc,H(17,78)-1+.26*sc),rotation=(math.pi/2,0,-.23)); b_=o.modifiers.new('b','BOOLEAN'); b_.object=bpy.context.object; b_.operation='DIFFERENCE'; b_.object.hide_render=True
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.5*sc,location=(17,78,H(17,78)-.8+.1*sc)); bpy.context.object.data.materials.append(glow((1,.30,.06),mix(2,26,U)))
        L=bpy.data.lights.new('o','POINT'); L.energy=mix(500,9000,U); L.color=(1,.45,.15); L.shadow_soft_size=.3*sc; lo=bpy.data.objects.new('o',L); bpy.context.collection.objects.link(lo); lo.location=(17-.2*sc,78-1.25*sc,H(17,78)+.3*sc)
    ring(rock('mountainside'),10,480,700,-20,4,8,5); fogs(mix(.0020,.0013,U),mixc((.70,.74,.82),(1,.72,.48),U),90)
def w_stairs():     # every step carries the next; whoever jumps, falls
    world('kiara_1_dawn' if False else 'belfast_sunset_puresky',yaw=4.0,strength=mix(.45,.62,U),tint=mixc((.52,.70,1),(1.0,.93,.90),U),sat=mix(.8,1.05,U)); sun((math.radians(56),0,math.radians(142)),mix(1.0,4.6,U),mixc((.8,.88,1),(1,.80,.58),U),.02)
    water((.012,.035,.045),mix(-1.2,-5,U),.35,.09,rough=.05); st=noise_ground('st',(.20,.19,.18),(.44,.41,.37),.25,.8,.12,4); n=[7,16,28,42,64][round(U*4)]
    def step(p,w,d,h_,rz):
        V=[]; r=random.Random(int(p[0]*31+p[1]*7)); 
        for z_ in (0,-1):
            for i in range(20):
                a=i/20*6.283; c,s_=math.cos(a),math.sin(a); e=5; x=math.copysign(abs(c)**(2/e),c)*w/2; y=math.copysign(abs(s_)**(2/e),s_)*d/2; k=1 if z_==0 else r.uniform(.55,.8); V.append((x*k,y*k,z_*h_*(1 if z_==0 else r.uniform(.8,1.5))))
        F=[tuple(range(20)),tuple(range(39,19,-1))]+[(i,i+20,(i+1)%20+20,(i+1)%20) for i in range(20)]; o=mesh('step',V,F,st,False); o.location=p; o.rotation_euler=(r.uniform(-.02,.02),r.uniform(-.02,.02),rz); b=o.modifiers.new('b','BEVEL'); b.width=.10; b.segments=3
    for i in range(n):                                                  # a wide turn into the clouds, seen from the table
        u=i/64; a=-.62+u*3.3; r_=36+u*120; x=math.sin(a*.9)*r_*.75-6; y=22+i*2.5+u*30; z=-1.0+i*1.02+u*u*24; step((x,y,z),9+u*5,3.6+u*1.8,1.1+u,-a*.55)
    c=rock('namaqualand_cliff_02'); cl=rock('coast_line_01'); ring(c,16,17,34,-7.5,.7,1.5,4,.42); ring(cl,7,150,260,-9,1.6,3,6,.35)
    for i in range(round(mix(2,12,U))): a=R.uniform(-3.1,3.1); d=R.uniform(110,300); copy(c,(math.sin(a)*d,math.cos(a)*d,R.uniform(25,120)),R.uniform(.8,2.4),(3.1+R.uniform(-.3,.3),R.uniform(-.2,.2),R.random()*6))
    slab=noise_ground('slab',(.13,.13,.13),(.27,.26,.25),.9,.55,.03,9); V=[(math.sin(i/64*6.283)*8.6*(1+.03*math.sin(i*2.3)),math.cos(i/64*6.283)*8.6*(1+.03*math.cos(i*1.7)),-.02) for i in range(64)]; mesh('slab',V+[(x*.7,y*.7,-9) for x,y,_ in V],[tuple(range(63,-1,-1))]+[(i,(i+1)%64,(i+1)%64+64,i+64) for i in range(64)],slab,False)
    fogs(mix(.0032,.0012,U),mixc((.55,.66,.80),(.98,.90,.84),U),70)
def w_door():       # the visitor comes one minute after you stop waiting
    night=1-sm(.35,.9,U); world('rogland_clear_night' if False else 'qwantani_night_puresky' if U<.6 else 'belfast_sunset_puresky',yaw=1.2 if U<.6 else 5.2,strength=mix(1.3,.55,U),tint=mixc((.55,.70,1),(1.05,.84,.80),U),sat=1); sun((math.radians(66),0,math.radians(200)),mix(.35,2.6,sm(.4,1,U)),mixc((.55,.68,1),(1,.62,.38),U),.02)
    d=lambda x,y:((1-abs(nz(x,y*.55,46,4)))**2*9+fbm(x,y,20,1)*.8-2.2)*(.12+.88*sm(7,26,abs(x+.05*y))); g=noise_ground('sand',mixc((.40,.27,.18),(.46,.25,.13),U),mixc((.50,.36,.25),(.60,.36,.20),U),.08,.95,.05,14); n_,l_=link(g); terrain(g,d,900,330,flat=8)
    Hh=lambda x,y:d(x,y)*sm(8,20.8,math.hypot(x,y)); at=(-3,60); z=Hh(*at)-.4; pl,_=mat('pl',(.80,.76,.70),.75); wood=noise_ground('wd',(.13,.06,.03),(.26,.13,.06),.9,.6,.04,6); 
    def box(x,y,z_,a,b,c,m,rz=0): bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z_)); o=bpy.context.object; o.scale=(a,b,c); o.rotation_euler[2]=rz; o.data.materials.append(m); v=o.modifiers.new('b','BEVEL'); v.width=.06; v.segments=2; return o
    k=1.45; box(at[0]-3.4*k,at[1],z+4.6*k,1.5*k,1.7*k,9.2*k,pl); box(at[0]+3.4*k,at[1],z+4.6*k,1.5*k,1.7*k,9.2*k,pl)          # a tall gate with an arch, alone in the sand
    V=[];F=[];N=40
    for i in range(N+1):
        a=math.pi*i/N
        for r_ in (2.65*k,4.15*k):
            for y_ in (-.85*k,.85*k): V.append((at[0]+math.cos(a)*r_,at[1]+y_,z+9.2*k+math.sin(a)*r_))
        if i<N: b=i*4; F+=[(b,b+4,b+5,b+1),(b+2,b+3,b+7,b+6),(b,b+2,b+6,b+4),(b+1,b+5,b+7,b+3)]
    mesh('arch',V,F,pl); op=sm(.15,1,U)*1.9
    for sg in (-1,1): hx=at[0]+sg*2.65*k; w_=2.62*k; a=-sg*op; box(hx-sg*math.cos(op)*w_/2,at[1]+math.sin(op)*w_/2,z+5.7*k,w_,.22*k,11.2*k,wood,(math.pi-op if sg>0 else op) if True else 0)
    if U>.1:
        q_=glow(mixc((1,.62,.26),(1,.80,.55),U),mix(2,6,U)); mesh('light',[(at[0]-2.6*k,at[1]+5,z),(at[0]+2.6*k,at[1]+5,z),(at[0]+2.6*k,at[1]+5,z+11.6*k),(at[0]-2.6*k,at[1]+5,z+11.6*k)],[(0,1,2,3)],q_); L=bpy.data.lights.new('o','AREA'); L.energy=mix(2500,60000,U); L.size=4*k; L.color=(1,.70,.38); o=bpy.data.objects.new('o',L); bpy.context.collection.objects.link(o); o.location=(at[0],at[1]+4,z+5*k); o.rotation_euler=(-math.pi/2+.25+math.pi,0,0) if False else (math.pi/2-.2,0,math.pi) if False else (math.radians(-78),0,0)
    ln=glow((1,.55,.2),30); nl=round(mix(1,9,U))                         # lanterns that light up one by one towards the gate
    for i in range(9):
        for sg in (-1,1):
            x,y=sg*(6.2+i*.1),21+i*4.2; zz=Hh(x,y); box(x,y,zz+.75,.13,.13,1.7,wood); on=i<nl; bpy.ops.mesh.primitive_uv_sphere_add(radius=.30,location=(x,y,zz+1.85)); bpy.context.object.data.materials.append(ln if on else wood)
            if on: L=bpy.data.lights.new('l','POINT'); L.energy=mix(120,300,U); L.color=(1,.58,.25); L.shadow_soft_size=.2; o=bpy.data.objects.new('l',L); bpy.context.collection.objects.link(o); o.location=(x,y,zz+2.3)
    fogs(mix(.0010,.0016,U),mixc((.35,.42,.62),(1,.76,.56),U),60)
def w_night():      # sleep comes to the one who lets go: from storm to a still sea of clouds
    calm=U; world('qwantani_night_puresky',yaw=2.0,strength=mix(.45,.85,U),tint=mixc((.42,.52,.82),(.42,.58,1.15),U),sat=mix(.7,1.2,U)); sun((math.radians(48),0,math.radians(-28)),mix(.25,.55,U),(.60,.74,1),.01)
    ridged=lambda x,y:(ridge(x,y,190,3)*34-26)*sm(110,260,math.hypot(x,y))-3+fbm(x,y,14,2)*.5; sn=noise_ground('snow',mixc((.10,.11,.14),(.30,.35,.44),U),mixc((.20,.21,.24),(.50,.56,.66),U),.12,mix(.9,.55,U),.10,3); terrain(sn,ridged,1000,330,flat=8)
    water((.006,.012,.022),mix(-.6,-.16,U),mix(.16,.004,U),mix(.35,.9,U)); 
    # the moon, near enough to touch, resting on the water
    r=mix(9,24,U); mo=noise_ground('moon',(.42,.42,.44),(.80,.79,.76),1.6,.95,.02,9); b=next(x for x in mo.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); rp=next(x for x in mo.node_tree.nodes if x.type=='VALTORGB'); mo.node_tree.links.new(rp.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=mix(.25,.85,U); 
    next(x for x in mo.node_tree.nodes if x.type=='TEX_NOISE').inputs['Scale'].default_value=2.2
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128,ring_count=64,radius=1,location=(mix(-30,-14,U),128,mix(6,r*.86,U))); o=bpy.context.object; o.scale=(r,)*3; o.data.materials.append(mo); bpy.ops.object.shade_smooth()
    L=bpy.data.lights.new('m','POINT'); L.energy=mix(9e3,9e4,U); L.color=(.80,.88,1); L.shadow_soft_size=r*.8; lo=bpy.data.objects.new('m',L); bpy.context.collection.objects.link(lo); lo.location=(o.location.x,128-r*1.25,o.location.z+r*.2)
    c=rock('namaqualand_cliff_02'); ring(c,9,26,60,-3,.5,1.3,9,.5); sl=noise_ground('slab',(.11,.12,.14),(.24,.25,.28),.9,.45,.02,9); V=[(math.sin(i/64*6.283)*8.6*(1+.02*math.sin(i*2.3)),math.cos(i/64*6.283)*8.6*(1+.02*math.cos(i*1.7)),.03) for i in range(64)]; mesh('slab',V+[(x*.8,y*.8,-5) for x,y,_ in V],[tuple(range(63,-1,-1))]+[(i,i+64,(i+1)%64+64,(i+1)%64) for i in range(64)],sl,False)
    ln=glow((1,.62,.30),14); 
    for i in range(round(mix(0,46,U))): a=R.uniform(-2.6,2.6); d_=R.uniform(16,130); bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10,radius=.10+d_*.0022,location=(math.sin(a)*d_,math.cos(a)*d_,.05)); bpy.context.object.data.materials.append(ln)
    fogs(mix(.0036,.0008,U),mixc((.10,.12,.18),(.16,.24,.44),U),mix(90,26,U))
for_l=None
dict(tree=w_tree,bread=w_bread,stairs=w_stairs,door=w_door,night=w_night)[WORLD](); [setattr(o,'visible_glossy',False) for o in bpy.data.objects if o.type=='LIGHT' and o.data.type!='SUN']; t1=time.time()
if PANO:
    cam(True,(0,1.7,0)); d=s.camera.data; d.panorama_type='EQUIRECTANGULAR'
    if q[3]=='pano' and len(q)>7 and q[7]=='front': d.longitude_min,d.longitude_max=math.radians(-62),math.radians(62); d.latitude_min,d.latitude_max=math.radians(-40),math.radians(38); s.render.resolution_y=round(W*78/124)
else: cam(False,(0,2.05,5.1),(0,1.25,0),58)
s.render.filepath=os.path.abspath(OUT); s.render.image_settings.file_format='PNG'; bpy.ops.render.render(write_still=True); print('DONE',WORLD,U,'build',round(t1-t0),'total',round(time.time()-t0))
