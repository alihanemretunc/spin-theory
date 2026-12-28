"""Step 1 of 2: reads TT4D rally files (https://nimsi123.github.io/tt4d/) into plain numbers.

  python extract.py tt4d_pickles_small.zip raw.json

Pickle files can run code when they are opened normally. This reader builds only numpy arrays and plain containers;
every other class becomes an inert record. World frame of the output = the game's: x across, y up, z along the table (m).
"""
import glob, io, json, os, pickle, sys, zipfile
import numpy as np

ALLOWED = {(m, n) for c in ('numpy.core', 'numpy._core') for m, n in ((c + '.multiarray', '_reconstruct'), (c + '.multiarray', 'scalar'))} | {('numpy', 'ndarray'), ('numpy', 'dtype')}

class Record:
    def __setstate__(self, s): self.__dict__.update(s)

class Safe(pickle.Unpickler):
    def find_class(self, module, name):
        if (module, name) in ALLOWED: return super().find_class(module.replace('numpy.core', 'numpy._core') if hasattr(np, '_core') else module, name)
        return type(name, (Record,), {'__module__': 'inert'})

def turn(a): return np.asarray(a, float)[..., [1, 2, 0]]           # (along, across, up) -> (across, up, along)

def smooth(a, sigma):                                               # along time, edges repeated
    r = max(1, int(3 * sigma)); k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum()
    p = np.concatenate([np.repeat(a[:1], r, 0), a, np.repeat(a[-1:], r, 0)])
    return np.stack([np.convolve(p[:, i], k, 'valid') for i in range(p.shape[1])], 1)

# playing hands that are known (WTT Champions, men): video id -> 'RR' both right-handed, 'LR' one left-hander
KNOWN = {'53HEdbN2GuE': 'LR', 'KPZErIKDnpI': 'RR', 'Y6bB30mPxY8': 'RR', 'beBMdnI7398': 'LR', 'RIn4i4S8awU': 'LR', 'onQdUOYsAvk': 'RR', 'SocQiMtlvbk': 'RR', 'un2RCvjQbbA': 'LR', 'XIx355L80Dg': 'LR', 'wLqZ4xf6bAw': 'RR', 'c8ZZ2i2_xmo': 'LR',
         # WTT Contender and Star Contender, men (names read from the scoreboard of each video)
         'rB-dZZr6vBI': 'RR', 'TU7rYY_94VE': 'RR', 'RAwEr9ezmsM': 'RR', 'RVBAHTfVAEs': 'RR', '8bWwHhGsjBA': 'LR', 'kKndHTCjzIQ': 'LR', 'DAO1uoiHxts': 'RR', 'tx10u2xANfE': 'LR', '4ipLhYHzE6Y': 'LR', '-HiS8djHPsE': 'LR', '8YxUET8qQ0o': 'LR'}
def fix_hands(clip, hand, right):
    k = KNOWN.get(clip[:11])
    if k == 'RR': return [1, 1]
    if k == 'LR': return [1, -1] if right[0] >= right[1] else [-1, 1]
    return hand

out = []
if os.path.isdir(sys.argv[1]): files = [(os.path.basename(f), open(f, 'rb').read) for f in sorted(glob.glob(sys.argv[1] + '/*.pkl'))]
else:
    z = zipfile.ZipFile(sys.argv[1]); files = [(f, lambda f=f: z.read(f)) for f in sorted(n for n in z.namelist() if n.endswith('.pkl'))]
for f, read in files:
    o = Safe(io.BytesIO(read())).load()
    if o.label != 'singles' or o.invalid: continue
    fps = float(o.fps); ball = turn(o.interpolated_ball_3d); n = len(ball); hits = [int(h) for h in o.hit_indices]
    bodies = []
    for sk in o._processed_skeletons:
        j = turn(sk); j[..., 1] -= np.percentile(j[..., 1].min(1), 5) - 0.02   # the tracker leaves the feet below the floor
        bodies.append(j)
    bodies.sort(key=lambda b: b[:, 0, 2].mean())                    # [far (z < 0), near (z > 0)]
    # which hand holds the racket: the wrist that is nearer to the ball when this player hits
    hand = []; right = []
    for i, b in enumerate(bodies):
        own = [h for h in hits[:-1] if (ball[h, 2] > 0) == (i == 1)]
        r = sum(np.linalg.norm(b[h, 12] - ball[h]) < np.linalg.norm(b[h, 8] - ball[h]) for h in own); hand.append(1 if r * 2 >= len(own) else -1)
        right.append(float(np.mean([np.linalg.norm(b[h, 8] - ball[h]) - np.linalg.norm(b[h, 12] - ball[h]) for h in own])) if own else 0.0)
    clip = f.split('/')[-1].replace('_tt4d_processed.pkl', ''); start = int(clip[12:].split('_')[0]) / float(o.video_fps)   # seconds into the original video
    out.append(dict(clip=clip, id=clip[:11], start=round(start), fps=fps, hits=hits, hand=fix_hands(clip, hand, right), ball=[[None if np.isnan(v) else round(float(v), 4) for v in p] for p in ball], bodies=[np.round(b, 4).tolist() for b in bodies],
                    # measured spin, turns per second in the ball's own travel frame: [topspin, about the vertical axis]
                    spin=[[float(np.nanmedian(o.spin_3d[int(a) + 1:max(int(a) + 3, int(e) - 1), 1])), float(np.nanmedian(o.spin_3d[int(a) + 1:max(int(a) + 3, int(e) - 1), 2]))] for a, e in o.segments],
                    init=[[turn(v).tolist() for v in s] for s in o.initial_ball_states]))
json.dump(out, open(sys.argv[2], 'w')); print(len(out), 'singles rallies')
