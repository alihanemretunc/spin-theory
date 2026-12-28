import sys; sys.path.insert(0,'work'); from person import *
T=R+'textures/4K/'; which=sys.argv[sys.argv.index('--')+1:]
def load(f,n):
    i=bpy.data.images.load(T+f+'.exr' if '/' not in f else f); 
    if max(i.size)!=n: i.scale(n,n)
    a=np.zeros(n*n*4,np.float32); i.pixels.foreach_get(a); bpy.data.images.remove(i); return a.reshape(n,n,4)
def save(a,f,srgb=True,q=86):
    a=np.clip(a,0,1).astype(np.float32); a=np.where(a<=.0031308,a*12.92,1.055*a**(1/2.4)-.055) if srgb else a; n=a.shape[0]; j=bpy.data.images.new(f,a.shape[1],n); b=np.ones((n,a.shape[1],4),np.float32); b[...,:3]=a[...,:3]; j.pixels.foreach_set(b.reshape(-1)); j.filepath_raw=f'{S}/game/{f}.webp'; j.file_format='WEBP'; j.save(quality=q); print('INFO',f,os.path.getsize(f'{S}/game/{f}.webp')//1024,'KB')
def normal(f,n,target):
    h=load(f,n)[...,0]; print('INFO disp',f,h.min(),h.max(),h.std()); b=h.copy()
    for _ in range(3): b=(b+np.roll(b,24,0)+np.roll(b,-24,0)+np.roll(b,24,1)+np.roll(b,-24,1))/5     # keep pores and wrinkles, not the big form
    h=h-b*.55; gx=(np.roll(h,-1,1)-np.roll(h,1,1)); gy=(np.roll(h,-1,0)-np.roll(h,1,0)); s=np.sqrt((gx**2+gy**2)); k=target/np.percentile(s[s>0],80); gx=np.clip(gx*k,-1.2,1.2); gy=np.clip(gy*k,-1.2,1.2); z=1/np.sqrt(1+gx*gx+gy*gy); return np.stack([-gx*z*.5+.5,-gy*z*.5+.5,z*.5+.5],-1)
if 'face' in which:
    save(load('skin_light_col.1001',2048),'face_light'); save(load('skin_dark_col.1001',2048),'face_dark'); r=load('skin_cavity_rough_coat.1001',1024); print('INFO rough',r[...,:3].reshape(-1,3).mean(0),r[...,:3].reshape(-1,3).min(0),r[...,:3].reshape(-1,3).max(0)); save(r,'face_rough',False,80)
    save(normal('skin_disp.1001',2048,.16),'face_nor',False,88); save(load('mouth_col.1006',512),'mouth')
if 'body' in which:
    for t,n in ((1003,'arm'),(1004,'leg')): save(load(f'skin_light_col.{t}',1024),n+'_light'); save(load(f'skin_dark_col.{t}',1024),n+'_dark'); save(normal(f'skin_disp.{t}',1024,.14),n+'_nor',False)
    # the eye seen from the front: white, iris in neutral grey (tinted in the game), pupil, dark ring
    s=load('sclera_col.1005',1024); i=load('iris_col.1007',512); save(s,'eye_white'); g=i[...,:3]@np.array([.3,.6,.1]); g=g/np.percentile(g[g>.01],70)*.55; save(np.repeat(g[...,None],3,2),'eye_iris')
    save(load(S+'/mhx/clothes/punkduck_running_shoes_01/runningshoes.png',512)[...,:3]**2.2,'shoe')
