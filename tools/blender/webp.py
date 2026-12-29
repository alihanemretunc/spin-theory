import bpy,sys,os,glob
D=sys.argv[sys.argv.index('--')+1]; os.makedirs(D,exist_ok=True)
for p in glob.glob('pano/*_f.png')+(glob.glob('side/*_r.png') if glob.glob('side/*_r.png') else glob.glob('pano/*_r.png')):
    o=f'{D}/{os.path.basename(p)[:-4]}.webp'
    if os.path.exists(o) and os.path.getmtime(o)>os.path.getmtime(p): continue
    i=bpy.data.images.load(os.path.abspath(p)); _=i.pixels[0]; i.filepath_raw=o; i.file_format='WEBP'; i.save(quality=88 if '_f' in p else 84); print('WEBP',os.path.basename(o),os.path.getsize(o)//1024)
