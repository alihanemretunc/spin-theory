cd "$1"; B=app/blender-5.2.6-windows-x64/blender.exe
for st in 4 3 2 1 0; do for w in tree bread stairs door night; do
 [ -s pano/${w}${st}_f.png ] || $B -b --factory-startup -Y -P work/worlds.py -- $w $st pano/${w}${st}_f.png pano 2048 28 9 front 2>&1 | grep DONE
 [ -s pano/${w}${st}_r.png ] || $B -b --factory-startup -Y -P work/worlds.py -- $w $st pano/${w}${st}_r.png pano 1280 14 9 2>&1 | grep DONE
done; done
