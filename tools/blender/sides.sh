# sharper pictures of everything beside and behind the player; waits for the first round
cd "$1"; B=app/blender-5.2.6-windows-x64/blender.exe; mkdir -p side
while tasklist | grep -q "blender.exe"; do sleep 5; done
bash work/all.sh "$1"
for st in 4 3 2 1 0; do for w in tree bread stairs door night; do [ -s side/${w}${st}_r.png ] || $B -b --factory-startup -Y -P work/worlds.py -- $w $st side/${w}${st}_r.png pano 2560 14 10 2>&1 | grep DONE; done; done
