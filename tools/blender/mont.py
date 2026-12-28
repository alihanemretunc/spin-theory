import bpy,sys,numpy as np,os
q=sys.argv[sys.argv.index('--')+1:]; out,cols,w,h=q[0],int(q[1]),int(q[2]),int(q[3]); f=q[4:]; rows=-(-len(f)//cols); C=np.zeros((rows*h,cols*w,4),np.float32); C[...,3]=1
for i,p in enumerate(f):
    if not os.path.exists(p): continue
    im=bpy.data.images.load(os.path.abspath(p)); im.scale(w,h); a=np.zeros(w*h*4,np.float32); im.pixels.foreach_get(a); r,c=divmod(i,cols); C[(rows-1-r)*h:(rows-r)*h,c*w:(c+1)*w]=a.reshape(h,w,4)
C[...,3]=1; j=bpy.data.images.new('m',cols*w,rows*h); j.pixels.foreach_set(C.reshape(-1)); j.filepath_raw=os.path.abspath(out); j.file_format='PNG'; j.save()
