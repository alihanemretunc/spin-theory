"""Builds the anime characters of Rally Beat from the free MakeHuman model (CC0).

  python hero.py <mh folder> <hair folder> <out folder> [cast.json]

The real anatomy (skull, ears, neck, hands, arms, legs) is kept; the face is reshaped into anime proportions and its
realistic details are smoothed away. Everything is moved onto the skeleton of src/render/human.ts in its bind pose.
Output: hero.bin (positions as int16) and hero.json (what is where).
"""
import collections, json, os, sys
import numpy as np

MH, HAIR, OUT = sys.argv[1:4]
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))

# ---------------------------------------------------------------- the model
def load_obj(f):
    V, G, g = [], collections.OrderedDict(), 'all'
    for l in open(f, encoding='utf8'):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('g '): g = l.split()[1]
        elif l.startswith('f '): G.setdefault(g, []).append([int(t.split('/')[0]) - 1 for t in l.split()[1:]])
    return np.array(V), G
V0, G = load_obj(f'{MH}/base.obj'); N = len(V0); BODY = G['body']
_t = {}
def target(n):
    if n not in _t:
        d = np.zeros((N, 3)); f = f'{MH}/t/{n}.target'; f = f if os.path.exists(f) else f'{MH}/{n}.target'
        for l in open(f, encoding='utf8'):
            if l[0] not in '#\n': i, x, y, z = l.split(); d[int(i)] = float(x), float(y), float(z)
        _t[n] = d
    return _t[n]
def mix(W): return sum((target(k) * w for k, w in W.items()), np.zeros((N, 3)))
both = lambda n, w: {f'eyes_l-eye-{n}': w, f'eyes_r-eye-{n}': w}
cheek = lambda n, w: {f'cheek_l-cheek-{n}': w, f'cheek_r-cheek-{n}': w}

MAN = {'caucasian-male-young': 1, 'universal-male-young-averagemuscle-averageweight': .55, 'universal-male-young-maxmuscle-averageweight': .45}
FACE = {**both('bag-decr', 1), **both('eyefold-up', .4), **cheek('volume-decr', .5), 'nose_nose-scale-horiz-decr': .8, 'nose_nose-flaring-decr': 1, 'nose_nose-width1-decr': .7, 'nose_nose-width3-decr': 1, 'nose_nose-volume-decr': .8, 'nose_nose-hump-decr': 1,
        'mouth_mouth-scale-horiz-decr': .55, 'mouth_mouth-upperlip-volume-decr': 1, 'mouth_mouth-lowerlip-volume-decr': .8, 'mouth_mouth-laugh-lines-in': 0, 'chin_chin-cleft-decr': 1, 'chin_chin-prominent-incr': .55, 'chin_chin-jaw-drop-decr': .5, 'neck_neck-scale-depth-decr': .7, 'chin_chin-bones-incr': .35, 'head_head-age-decr': .35, 'neck_neck-scale-horiz-decr': .45,
        'ears_l-ear-wing-decr': .6, 'ears_r-ear-wing-decr': .6}
X = 'expression_units_caucasian_'
two = lambda n, w: {X + n.replace('*', 'left'): w, X + n.replace('*', 'right'): w}
MOODS = {
    'blink': {**two('eye-*-closure', 1)},
    'fierce': {**two('eyebrows-*-down', .9), **two('eye-*-slit', .25), X + 'mouth-compression': .5},
    'shout': {X + 'mouth-open': 1.0, X + 'mouth-upward-retraction': .2, X + 'mouth-corner-puller': .15, **two('eyebrows-*-down', .75), **two('eye-*-opened-up', .35)},
    'smile': {X + 'mouth-corner-puller': 1.0, X + 'mouth-parling': .55, X + 'mouth-open': .22, **two('eyebrows-*-up', .35), **two('eye-*-slit', .3)},
    'hurt': {**two('eyebrows-*-inner-up', 1.0), X + 'mouth-depression': .7, X + 'mouth-open': .12, **two('eye-*-slit', .35)},
}

# ---------------------------------------------------------------- topology helpers
near = collections.defaultdict(set); faces_of = collections.defaultdict(list); edge_face = collections.defaultdict(list)
for k, q in enumerate(BODY):
    for a, b in zip(q, q[1:] + q[:1]): near[a].add(b); near[b].add(a); edge_face[(min(a, b), max(a, b))].append(k)
    for a in q: faces_of[a].append(k)
def loop(a, b, stop=80):
    """follow an edge loop: straight on through every crossing of four edges"""
    L = [a, b]
    while len(L) < stop:
        p, v = L[-2:]; ef = set(edge_face[(min(p, v), max(p, v))]); nx = [w for w in near[v] if w != p and not ef & set(edge_face[(min(v, w), max(v, w))])]
        if len(near[v]) != 4 or len(nx) != 1: break
        if nx[0] == L[0]: L.append(nx[0]); break
        L.append(nx[0])
    return L
def side(v, s): return max(near[v], key=lambda w: s * V0[w, 0] - abs(V0[w, 1] - V0[v, 1]) * .6 - abs(V0[w, 2] - V0[v, 2]) * .4)
def flood(start, wall):
    seen, st = set(wall), [start]
    while st:
        v = st.pop()
        if v in seen: continue
        seen.add(v); st += near[v]
    return seen - set(wall)
mirror = {}
_k = {tuple(np.round(p * [1, 1, 1], 3)): i for i, p in enumerate(V0[:13380])}
for i, p in enumerate(V0[:13380]): mirror[i] = _k.get(tuple(np.round(p * [-1, 1, 1], 3)), None)

LID_L = loop(6785, side(6785, 1)); LID_L = LID_L[:-1] if LID_L[-1] == LID_L[0] else LID_L
LID_R = [mirror[i] for i in LID_L]
UP_LIP = [i for i in reversed(loop(474, side(474, -1), 16)[1:])] + loop(474, side(474, 1), 16)
LO_LIP = [i for i in reversed(loop(493, side(493, -1), 16)[1:])] + loop(493, side(493, 1), 16)
def corners(L):
    x = V0[L][:, 0]; m = int(np.argmin(np.abs(x))); a, b = m, m
    while b + 1 < len(L) and x[b + 1] > x[b] + 1e-3: b += 1
    while a > 0 and x[a - 1] < x[a] - 1e-3: a -= 1
    return L[a:b + 1]
UP_RING, LO_RING = UP_LIP, LO_LIP; UP_LIP, LO_LIP = corners(UP_LIP), corners(LO_LIP)
SOCK = flood(8019, LID_L) if len(LID_L) > 20 else set(); SOCK_R = {mirror[i] for i in SOCK}
MOUTH = flood(656, UP_RING + LO_RING)
if '-v' in sys.argv: print('lid', len(LID_L), 'socket', len(SOCK), 'lips', len(UP_LIP), len(LO_LIP), 'mouth', len(MOUTH), V0[UP_LIP][:, 0].round(2), V0[LO_LIP][:, 0].round(2))
assert 40 < len(SOCK) < 900 and 40 < len(MOUTH) < 1500, (len(SOCK), len(MOUTH))

# ---------------------------------------------------------------- anime proportions
EYE = np.array([.315, 7.285])
def anime(P, c):
    """bends the space around the face: big eyes, small nose and mouth, a clean jaw. Works on moved vertices too, so expressions fit."""
    P = P.copy(); x, y, z = P.T; s = np.sign(x) + (x == 0); ax = np.abs(x); front = sm(.75, 1.05, z)
    # nose: only its tip stays
    zp = 1.545 + .05 * sm(7.35, 6.75, y); w = sm(.34, .1, ax) * sm(6.74, 6.86, y) * sm(7.5, 7.2, y) * sm(1.45, 1.55, z); z = z - w * (z - zp) * c.get('nose', .42) * (z > zp); x = x * (1 - .28 * w)
    # mouth
    w = sm(.55, .3, np.hypot(ax, (y - 6.62) * 1.4)) * front; z = z - w * np.maximum(0, z - 1.53) * .55; x = x * (1 - .1 * w)
    # eyes
    ex, ey = c.get('ex', 1.30), c.get('ey', 1.75); dx, dy = np.abs(x) - EYE[0], y - EYE[1]; w = sm(1.35, .55, np.sqrt((dx / .40) ** 2 + (dy / .30) ** 2)) * front * sm(.0, .15, ax)
    tilt = c.get('tilt', .10); nx = EYE[0] + .035 + dx * ex; ny = EYE[1] - .05 + dy * ey + dx * tilt
    x, y = np.where(ax < 1e-6, 0, s) * (np.abs(x) * (1 - w) + nx * w), y * (1 - w) + ny * w
    # jaw and chin; the skull a little larger
    j = sm(7.0, 6.2, y) * sm(.1, .9, z); x = x * (1 - c.get('jaw', .055) * j); y = np.where(y < 6.9, 6.9 + (y - 6.9) * (1 - c.get('short', .0) * sm(.3, 1., z)), y); z = z - .05 * sm(6.55, 6.2, y) * sm(.9, 1.3, z)
    w = sm(6.62, 6.25, y) * sm(.55, 1.0, z) * sm(.5, .1, np.abs(x)); y = y - .05 * w; k = sm(7.2, 8.0, y); x = x * (1 + .05 * k); z = z + (z - .3) * .04 * k; y = y + .10 * k
    return np.stack([x, y, z], 1)
head_v = np.array([V0[i, 1] > 5.2 and abs(V0[i, 0]) < .85 for i in range(13380)])
A = [np.array(sorted(near[i]), int) if near[i] else np.array([i]) for i in range(13380)]
def smooth_mask():
    x, y, z = V0[:13380].T; m = sm(5.9, 6.3, y) * sm(.45, .8, z) * sm(8.3, 8.0, y)
    e = np.hypot((np.abs(x) - EYE[0]) / .27, (y - EYE[1]) / .13); m *= sm(.75, 1.5, e); l = np.hypot(np.abs(x) / .42, (y - 6.6) / .16); m *= .12 + .88 * sm(.7, 1.3, l); nose = np.hypot(x / .2, (y - 6.93) / .25); m *= .35 + .65 * sm(.6, 1.2, nose)
    m[list(MOUTH) + list(SOCK) + list(SOCK_R)] = 0; ear = (np.abs(x) > .72) & (y > 6.7) & (y < 7.7) & (z < .75); m[ear] = 0; return m[:, None]
SM = smooth_mask(); _w = max(len(a) for a in A); NB = np.stack([np.resize(a, _w) for a in A]); NC = np.stack([np.arange(_w) < len(a) for a in A])[..., None]
def relax(P, n=14):
    Q = P[:13380].copy()
    for _ in range(n): Q += SM * .5 * ((Q[NB] * NC).sum(1) / NC.sum(1) - Q)
    P = P.copy(); P[:13380] = Q; i = INNER; k = 1 - .34 * sm(0, .12, 1.50 - P[i, 2]); P[i, 0] *= k; return P  # the inside of the mouth stays inside the slimmer cheeks

INNER = np.array(sorted(MOUTH) + sorted({a for g in ('helper-upper-teeth', 'helper-tongue') for q in G[g] for a in q}))

# ---------------------------------------------------------------- my skeleton in its bind pose (src/render/human.ts, 1.78 m, build 0.15)
H = 1.78; D = dict(pelvisY=.530 * H, hip=.050 * H * (1 - .35 * .08), spine=.288 * H, neck=.117 * H, sh=.1 * H * (1 - .35 * .06), drop=.022 * H, ua=.186 * H, fa=.146 * H, th=.245 * H, shin=.246 * H, ank=.039 * H)
CHEST_Y = D['pelvisY'] + D['spine']; HEAD_P = np.array([0, CHEST_Y + D['neck'] * np.cos(.1), D['neck'] * np.sin(.1)]); HS = .117; HO = np.array([0, 7.22, .35])
sk = json.load(open(f'{MH}/default.mhskel')); WT = json.load(open(f'{MH}/default_weights.mhw'))['weights']
def joint(P, b, e='head'): return P[sk['joints'][sk['bones'][b][e]]].mean(0)
def weight(names):
    w = np.zeros(N)
    for b in names:
        for i, x in WT.get(b, []): w[int(i)] += x
    return w

_e = lambda P: (P[LID_L].mean(0) + P[LID_R].mean(0)) / 2
HK = (V0[132, 1] - V0[791, 1]) / ((V0 + mix(MAN))[132, 1] - (V0 + mix(MAN))[791, 1])
def home(P):
    """the grown man's head back where the measurements of the face were taken"""
    return (P - _e(V0 + mix(MAN))) * HK + _e(V0)
def place_head(P):
    """neck and head onto the skeleton; the neck is stretched to reach the shirt"""
    Q = (P - HO) * HS; x, y, z = P.T; low = sm(6.42, 5.8, y) * sm(1.15, .75, z); Q[:, 1] -= low * .030; Q[:, 0] *= 1 - .07 * sm(6.75, 6.1, y) * sm(1.05, .75, z); b = sm(6.25, 5.75, y); Q[:, 0] *= 1 - .55 * b; Q[:, 2] = Q[:, 2] * (1 - .5 * b) - .010 * b; return Q + HEAD_P

# ---------------------------------------------------------------- lashes, brows, the line of the mouth: drawn shapes that ride on the skin
def ribbon(edge, away, width, lift, rows=2):
    out = []
    for r in range(rows + 1): out.append(edge + away * (width * r / rows)[:, None] + np.array([0, 0, 1.]) * (lift * (1 - .25 * r / rows)))
    return np.concatenate(out)
def rib_faces(n, rows=2, flip=False):
    F = []
    for r in range(rows):
        for i in range(n - 1): a, b = r * n + i, (r + 1) * n + i; q = [a, a + 1, b + 1, b]; F.append(q[::-1] if flip else q)
    return F
def lid_order(L, P, s):
    p = P[L]; o = np.argmin(p[:, 0] * s), np.argmax(p[:, 0] * s); a, b = o; n = len(L); f = [L[(a + i) % n] for i in range((b - a) % n + 1)]; g = [L[(a - i) % n] for i in range((a - b) % n + 1)]
    return (f, g) if P[f][:, 1].mean() > P[g][:, 1].mean() else (g, f)
def resample(p, n):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; t = np.linspace(0, d[-1], n); return np.stack([np.interp(t, d, p[:, k]) for k in range(3)], 1)
def soft(p, n=2):
    p = p.copy()
    for _ in range(n): p[1:-1] = p[1:-1] * .5 + (p[:-2] + p[2:]) * .25
    return p
def lines(P, base, c):
    """P: moved face, base: the calm one (gives the order along the lids)"""
    out = {}
    lash, lower, crease, brow = [], [], [], []
    for L, s in ((LID_L, 1), (LID_R, -1)):
        up, lo = lid_order(L, base, s); n = 15; u = np.linspace(0, 1, n); e = soft(resample(P[up], n)); ce = P[L].mean(0)
        away = unit((e - ce) * [1, 1, 0] * [.35, 1, 0] + np.array([s * .02, .03, 0])); w = .012 + c.get('lash', .047) * np.sin(np.pi * np.clip(u * .62 + .13, 0, 1)) ** 1.5 * (.45 + .75 * u)
        wing = np.zeros((n, 3)); k = sm(.72, 1, u); wing[:, 0] = s * .062 * k; wing[:, 1] = .012 * k; wing[:, 2] = -.02 * k; lash.append(ribbon(e + wing - away * .006, away, w, .016))
        g = soft(resample(P[lo], n)); aw = unit((g - ce) * [.4, 1, 0]); lower.append(ribbon(g, aw, .003 + .017 * sm(.35, .8, u) * sm(1.02, .93, u), .012))
        h = unit((e - ce) * [.5, 1, 0]); crease.append(ribbon(e + h * (.075 + .02 * np.sin(np.pi * u))[:, None], h, .003 + .010 * np.sin(np.pi * u), .010))
    return dict(lash=lash, lower=lower, crease=crease)
FR = np.array([i for i in range(13380) if V0[i, 2] > 1.05 and 7.3 < V0[i, 1] < 8.2 and i not in SOCK and i not in SOCK_R])
LIFT = {'fierce': (-.115, -.015), 'shout': (-.10, .02), 'hurt': (.075, -.05), 'smile': (.03, .045), 'blink': (-.01, -.01)}
def brows(P, base, c, amp=1.2, mood=None):
    out = []
    for s in (1, -1):
        n = 13; u = np.linspace(0, 1, n); px = s * (.135 + .52 * u); py = 7.66 + c.get('arch', .06) * np.sin(np.pi * np.clip(u * .85 + .1, 0, 1)) + c.get('browtilt', .09) * u - .05 * sm(.75, 1, u); q = np.stack([px, py], 1)
        d = np.linalg.norm(base[FR][None, :, :2] - q[:, None], axis=2); o = np.argsort(d, 1)[:, :6]; w = 1 / (np.take_along_axis(d, o, 1) + .004) ** 2; w /= w.sum(1, keepdims=True)
        z = (base[FR][o][..., 2] * w).sum(1); mv = ((P - base)[FR][o] * w[..., None]).sum(1); mv = soft(mv, 6) * amp; e = np.column_stack([q, z]) + mv; hi, ho = LIFT.get(mood, (0, 0)); e[:, 1] += hi * (1 - u) ** 1.3 + ho * u; e[:, 0] -= s * .02 * (hi < -.05) * (1 - u)
        wd = c.get('brow', .075) * (sm(-.12, .12, u) * (1 - .82 * u ** 1.6)); out.append(ribbon(soft(e, 1) - np.array([0, 1, 0]) * (wd * .5)[:, None], np.tile([0, 1., 0], (n, 1)), wd, .030))
    return out
def mouth(P):
    out = []
    for L, s in ((UP_LIP, 1), (LO_LIP, -1)):
        n = 21; e = soft(resample(P[L], n), 1); u = np.linspace(-1, 1, n); out.append(ribbon(e, np.tile([0, s, 0.], (n, 1)), (.017 if s > 0 else .007) * np.maximum(0, 1 - u ** 4) + .001, .013, 1))
    return out

# ---------------------------------------------------------------- hands, arms, legs: from MakeHuman's pose into my bind pose
def frame(y, z): y = unit(y); x = unit(np.cross(y, z)); return np.stack([x, y, np.cross(x, y)], 1)
def rot(axis, a): a = np.asarray(a); k = unit(axis); K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
ANG = np.radians(42)
FLEX = dict(open=[[8, 14, 8], [12, 18, 10], [16, 20, 12], [20, 22, 13]], grip=[[20, 22, 10], [74, 92, 48], [80, 96, 52], [84, 96, 52]], fist=[[80, 98, 58]] * 4)
SPREAD = dict(open=[7, 1, -5, -12], grip=[26, 4, -3, -9], fist=[2, 0, -2, -4])
THUMB = dict(open=[[.020, .021, .009], [.016, .014, .004], [.016, .010, .000]], grip=[[.023, .016, .015], [.017, .012, .008], [.016, .009, .001]], fist=[[.024, .010, .016], [.016, -.009, .013], [.005, -.015, .004]])
def arm(P, si):
    s, S = (1, 'L') if si == 0 else (-1, 'R'); J = lambda b, e='head': joint(P, f'{b}.{S}', e)
    sh, el, wr = J('upperarm01'), J('lowerarm01'), J('wrist'); U, F = unit(el - sh), unit(wr - el); fl = unit(F - U * (F @ U)); fF = unit(-(U - F * (U @ F)))
    hd = unit(J('finger3-1') - wr); th = J('finger2-1') - J('finger5-1'); th = unit(th - hd * (th @ hd)); a = np.array([s * np.sin(ANG), -np.cos(ANG), 0]); zf = np.array([0, 0, 1.])
    shm = np.array([s * D['sh'], CHEST_Y - D['drop'], 0]); elm = shm + a * D['ua']; wrm = elm + a * D['fa']
    MU, MF, MHd = frame(U, fl), frame(F, fF), frame(hd, th); M = frame(a, zf); lu, lf = np.linalg.norm(el - sh), np.linalg.norm(wr - el); R = .100; RH = .0975
    # roll between the elbow and the hand in MakeHuman's pose, spread over the forearm
    tw = th - F * (th @ F); tw = unit(tw); ta = np.arctan2(np.cross(fF, tw) @ F, fF @ tw)
    def seg(X, o, B, l, L, R): q = (X - o) @ B; return q * np.array([R, L / l, R])
    fing = [f'finger{k}-{j}.{S}' for k in range(1, 6) for j in (1, 2, 3)]; meta = [f'metacarpal{k}.{S}' for k in (1, 2, 3, 4)]
    wU = weight([f'upperarm01.{S}', f'upperarm02.{S}', f'shoulder01.{S}', f'clavicle.{S}']); wF = weight([f'lowerarm01.{S}', f'lowerarm02.{S}']); wH = weight([f'wrist.{S}'] + meta); wFi = {b: weight([b]) for b in fing}; wA = wH + sum(wFi.values())
    use = np.where((wU + wF + wA)[:13380] > .5)[0]; X = P[use]
    t = ((X - el) @ F) / lf; c = np.clip(t, 0, 1); an = -ta * sm(.15, 1., c); qF = seg(X, el, MF, lf, D['fa'], R); cs, sn = np.cos(an), np.sin(an); qF = np.stack([qF[:, 0] * cs + qF[:, 2] * sn, qF[:, 1], -qF[:, 0] * sn + qF[:, 2] * cs], 1)
    if s < 0: pass
    pU = shm + seg(X, sh, MU, lu, D['ua'], R) @ M.T; pF = elm + qF @ M.T; loc = lambda X: ((X - wr) @ MHd) * RH  # x = across, y = along the hand, z = toward the thumb
    # which sign of local x is the palm: it must be the side the fingers bend to
    palm = -s if False else (1 if (J('finger3-3', 'tail') - J('finger3-1')) @ MHd[:, 0] > 0 else -1)
    out = {}
    for kind in ('open', 'grip', 'fist'):
        T = {}
        for k in range(2, 6):
            js = [loc(J(f'finger{k}-{j}')) for j in (1, 2, 3)] + [loc(J(f'finger{k}-3', 'tail'))]; sp = np.radians(SPREAD[kind][k - 2]); d0 = np.array([0, np.cos(sp), np.sin(sp)]); pn = np.array([palm, 0, 0.]); o = js[0] * 1.; ang = 0
            for j in range(3):
                d = unit(js[j + 1] - js[j]); ax = unit(np.cross(d, pn)); ang += np.radians(FLEX[kind][k - 2][j]); nd = d0 * np.cos(ang) + pn * np.sin(ang); nax = unit(np.cross(d0, pn)); T[f'finger{k}-{j + 1}.{S}'] = (js[j], frame(d, ax), o, frame(nd, nax)); o = o + nd * np.linalg.norm(js[j + 1] - js[j])
        js = [loc(J(f'finger1-{j}')) for j in (1, 2, 3)] + [loc(J('finger1-3', 'tail'))]; o = js[0];
        for j in range(3):
            d = unit(js[j + 1] - js[j]); q = THUMB[kind][j]; nd = unit(np.array([q[2] * palm, q[0], q[1]])); ref = np.array([palm, 0, -.6]); T[f'finger1-{j + 1}.{S}'] = (js[j], frame(d, unit(np.cross(d, ref))), o, frame(nd, unit(np.cross(nd, ref)))); o = o + nd * np.linalg.norm(js[j + 1] - js[j])
        q = loc(X); acc = wH[use][:, None] * q
        for b, (o0, B0, o1, B1) in T.items(): acc = acc + wFi[b][use][:, None] * (((q - o0) @ B0) @ B1.T + o1)
        pH = wrm * wA[use][:, None] + acc @ M.T; tot = (wU + wF + wA)[use][:, None]; out[kind] = (wU[use][:, None] * pU + wF[use][:, None] * pF + pH) / tot
    # palm side in my skeleton: local x must point to (-cos, -sin, 0) * side
    pn = M[:, 0] * palm; want = np.array([-s * np.cos(ANG), -np.sin(ANG), 0]); assert pn @ want > .9, ('palm', pn, want)
    return use, out, wA[use] / (wU + wF + wA)[use]
def leg(P, si):
    s, S = (1, 'L') if si == 0 else (-1, 'R'); J = lambda b, e='head': joint(P, f'{b}.{S}', e); hp, kn, an = J('upperleg01'), J('lowerleg01'), J('foot'); hm = np.array([s * D['hip'], D['pelvisY'], 0]); am = np.array([s * (D['hip'] + .025 * H / 1.78), D['ank'], 0]); a = unit(am - hm); km = hm + a * D['th']
    f = np.array([0, 0, 1.]); M = frame(a, f); U, F = unit(kn - hp), unit(an - kn); MU, MF = frame(U, f), frame(F, f); lu, lf = np.linalg.norm(kn - hp), np.linalg.norm(an - kn); R = .1; wU = weight([f'upperleg01.{S}', f'upperleg02.{S}', f'pelvis.{S}']); wF = weight([f'lowerleg01.{S}', f'lowerleg02.{S}']); wO = weight([f'foot.{S}'])
    use = np.where((wU + wF + wO)[:13380] > .6)[0]; X = P[use]; seg = lambda o, B, l, L: ((X - o) @ B) * np.array([R, L / l, R]); pU = hm + seg(hp, MU, lu, D['th']) @ M.T; pF = km + seg(kn, MF, lf, D['shin']) @ M.T; tot = (wU + wF + wO)[use][:, None]; Q = (wU[use][:, None] * pU + (wF + wO)[use][:, None] * pF) / tot; return use, Q, (Q - hm) @ a

# ---------------------------------------------------------------- weights for my bones
NBONE = dict(CHEST=3, NECK=4, HEAD=5); ARM0, LEG0 = (6, 16), (26, 31)
def track(t, an):
    B = np.zeros((len(t), 40));
    for i, x in enumerate(t):
        if x <= an[0][0]: B[i, an[0][1]] = 1
        elif x >= an[-1][0]: B[i, an[-1][1]] = 1
        else:
            k = 0
            while x > an[k + 1][0]: k += 1
            u = float(sm(an[k][0], an[k + 1][0], x)); B[i, an[k][1]] += 1 - u; B[i, an[k + 1][1]] += u
    return B
def top4(B): o = np.argsort(-B, 1)[:, :4]; w = np.take_along_axis(B, o, 1); w /= w.sum(1, keepdims=True); return o.astype(np.uint8), np.round(w * 255).astype(np.uint8)
def tri(F): return [[q[0], q[k + 1], q[k + 2]] for q in F for k in range(len(q) - 2)]

# ---------------------------------------------------------------- put it together
CAST = json.load(open(sys.argv[4], encoding='utf8')); blob = bytearray(); meta = {'parts': {}, 'cast': {}, 'moods': list(MOODS)}
def put(a, dt):
    a = np.asarray(a);
    while len(blob) % 4: blob.append(0)
    o = len(blob); q = np.round(a * 8000).astype(np.int16) if dt == 'pos' else np.round(a * 16000).astype(np.int16) if dt == 'mor' else a.astype(dt); blob.extend(q.tobytes()); return [o, int(q.size)]
man = V0 + mix(MAN)
# body parts are the same for everyone
for si in (0, 1):
    use, P3, hw = arm(man, si); ix = {v: i for i, v in enumerate(use)}; F = tri([[ix[a] for a in q] for q in BODY if all(a in ix for a in q)]); sh = np.array([(1 - 2 * si) * D['sh'], CHEST_Y - D['drop'], 0]); a = np.array([(1 - 2 * si) * np.sin(ANG), -np.cos(ANG), 0]); b = ARM0[si]; Lu, Lf = D['ua'], D['fa']
    t = (P3['open'] - sh) @ a; keep = t > .115; core = sh + t[:, None] * a; sl = 1 - .20 * sm(.225, .18, t); P3 = {k: core + (p - core) * sl[:, None] for k, p in P3.items()}; F = np.array([f for f in F if keep[f].all()]); B = track(t, [[-.04, b], [0, b + 1], [.085, b + 2], [Lu - .05, b + 2], [Lu, b + 3], [Lu + .05, b + 4], [Lu + .42 * Lf, b + 5], [Lu + .78 * Lf, b + 6], [Lu + Lf + .012, b + 7]]); B[hw > .9] = 0; B[hw > .9, b + 7] = 1
    vs = np.unique(F); re = -np.ones(len(use), int); re[vs] = np.arange(len(vs)); w = top4(B[vs]); meta['parts'][f'arm{si}'] = dict(n=len(vs), **{k: put(P3[k][vs], 'pos') for k in P3}, index=put(re[F].ravel(), np.uint16), bone=put(w[0], np.uint8), weight=put(w[1], np.uint8)); print('arm', si, len(vs), 'verts', len(F), 'tris; hand length', round(float((t.max() - Lu - Lf)), 3))
    use, Q, t = leg(man, si); ix = {v: i for i, v in enumerate(use)}; F = tri([[ix[a] for a in q] for q in BODY if all(a in ix for a in q)]); b = LEG0[si]; Lt, Ls = D['th'], D['shin']; keep = (t > Lt - .1) & (t < Lt + Ls + .035); F = np.array([f for f in F if keep[f].all()]); B = track(t, [[-.035, b], [.11, b + 1], [Lt - .055, b + 1], [Lt, b + 2], [Lt + .055, b + 3], [Lt + Ls - .035, b + 3], [Lt + Ls + .012, b + 4]])
    vs = np.unique(F); re = -np.ones(len(use), int); re[vs] = np.arange(len(vs)); w = top4(B[vs]); meta['parts'][f'leg{si}'] = dict(n=len(vs), pos=put(Q[vs], 'pos'), t=put(t[vs] - Lt, np.float32), index=put(re[F].ravel(), np.uint16), bone=put(w[0], np.uint8), weight=put(w[1], np.uint8)); print('leg', si, len(vs), 'verts')
# head: one set of triangles, its own shape and moods for each character
hf = [q for q in BODY if all(head_v[a] for a in q) and not any(a in SOCK or a in SOCK_R for a in q)]; hv = sorted({a for q in hf for a in q}); hx = {v: i for i, v in enumerate(hv)}
teeth = G['helper-upper-teeth'] + G['helper-tongue']; tv = sorted({a for q in teeth for a in q}); tx = {v: i + len(hv) for i, v in enumerate(tv)}; eyes = G['helper-l-eye'] + G['helper-r-eye']; ev = sorted({a for q in eyes for a in q}); ex = {v: i for i, v in enumerate(ev)}
kindv = np.array([3 if a in MOUTH else 0 for a in hv] + [2 if a in set(sum(G['helper-upper-teeth'], [])) else 4 for a in tv], np.uint8)
hb = np.zeros((N, 40)); neck = weight(['neck01', 'neck02', 'neck03']); trunk = weight([f'clavicle.{s}' for s in 'LR'] + [f'shoulder01.{s}' for s in 'LR'] + ['spine01', 'spine02'] + [f'upperarm01.{s}' for s in 'LR']); w3 = weight(['neck03']); hb[:, 4] = neck - .45 * w3; hb[:, 3] = trunk; hb[:, 5] = np.maximum(0, 1 - neck - trunk) + .45 * w3
hw = top4(hb[hv + tv]); face = sm(.55, .95, V0[hv][:, 2]) * sm(6.15, 6.4, V0[hv][:, 1]) * sm(8.2, 7.9, V0[hv][:, 1]); face[[hx[a] for a in MOUTH if a in hx]] = 0; face = np.r_[face, np.zeros(len(tv))]
meta['head'] = dict(n=len(hv) + len(tv), index=put(np.array(tri([[hx[a] for a in q] for q in hf]) + tri([[tx[a] for a in q] for q in teeth])).ravel(), np.uint16), skinTris=len(tri(hf)), bone=put(hw[0], np.uint8), weight=put(hw[1], np.uint8), kind=put(kindv, np.uint8), face=put(np.round(face * 255), np.uint8))
meta['eye'] = dict(n=len(ev), index=put(np.array(tri([[ex[a] for a in q] for q in eyes])).ravel(), np.uint16), left=sum(1 for a in ev if V0[a, 0] > 0))
def line_mesh(P, base, c, mood=None):
    L = lines(P, base, c); br = brows(P, base, c, mood=mood); mo = mouth(P); return [(L['lash'][0], 15, 2, 0), (L['lash'][1], 15, 2, 1), (L['lower'][0], 15, 2, 1), (L['lower'][1], 15, 2, 0), (L['crease'][0], 15, 2, 0), (L['crease'][1], 15, 2, 1), (br[0], 13, 2, 0), (br[1], 13, 2, 1), (mo[0], 21, 1, 0), (mo[1], 21, 1, 1)]
KIND = [0, 0, 1, 1, 1, 1, 2, 2, 3, 3]; first = True
hairs = {}
for name in ('05', '06', '02'):
    d = f'{HAIR}/culturalibre_hair_{name}'; o = [f for f in os.listdir(d) if f.endswith('.obj')][0]; hvv, hg = load_obj(f'{d}/{o}'); T = [l.split() for l in open(f'{d}/{o}') if l.startswith('vt ')]; m = open([f'{d}/{f}' for f in os.listdir(d) if f.endswith('.mhclo')][0], encoding='utf8').read(); sc = {}
    for l in m.splitlines():
        q = l.split()
        if len(q) == 4 and q[0] in ('x_scale', 'y_scale', 'z_scale'): sc[q[0][0]] = (int(q[1]), int(q[2]), float(q[3]))
    rows = [l.split() for l in m.split('verts 0')[1].splitlines() if len(l.split()) == 9][:len(hvv)]; assert len(rows) == len(hvv)
    hairs[name] = (np.array([[int(x) for x in r[:3]] for r in rows]), np.array([[float(x) for x in r[3:]] for r in rows]), [q for g in hg.values() for q in g], sc)
for cid, c in CAST.items():
    W = {**FACE, **{k: v for k, v in c.get('shape', {}).items()}}; raw = man + mix(W); base = relax(anime(home(raw), c)); P = place_head(base); m = dict(pos=put(P[hv + tv], 'pos'), eye=put(P[ev], 'pos'), mor={}, eyec=[])
    for L in (LID_L, LID_R): q = P[L]; m['eyec'].append([*(float(round(v, 5)) for v in ((q.min(0) + q.max(0)) / 2)), *(float(round(v, 5)) for v in (q.max(0) - q.min(0))[:2] / 2)])
    lm = line_mesh(base, base, c); m['line'] = put(place_head(np.concatenate([a for a, *_ in lm])), 'pos')
    if first:
        F, K, o = [], [], 0
        for (a, n, r, fl), k in zip(lm, KIND): F += [[i + o for i in q] for q in rib_faces(n, r, not fl)]; K += [k] * len(a); o += len(a)
        meta['line'] = dict(n=o, index=put(np.array(tri(F)).ravel(), np.uint16), kind=put(np.array(K), np.uint8)); first = False
    for mood, E in MOODS.items():
        ex2 = relax(anime(home(raw + mix(E)), c)); d = place_head(ex2) - P; l2 = line_mesh(ex2, base, c, mood); m['mor'][mood] = [put(d[hv + tv], 'mor'), put(place_head(np.concatenate([a for a, *_ in l2])) - place_head(np.concatenate([a for a, *_ in lm])), 'mor')]
    # hair: every lock follows the skull it was made for
    tr, wo, hq, sc = hairs[c.get('hair', '05')]; skull = man + mix({k: v for k, v in W.items() if k.startswith('head')}); skull = anime(home(skull), {**c, 'ex': 1, 'ey': 1}); k = [abs(skull[a, i] - skull[b, i]) / l for i, (a, b, l) in enumerate((sc['x'], sc['y'], sc['z']))]; Hh = (skull[tr] * wo[:, :3, None]).sum(1) + wo[:, 3:] * k; Hh = place_head(Hh) - HEAD_P; g = c.get('hs', [1, 1, 1]); Hh = Hh * g + np.array(c.get('ho', [0, 0, 0])); m['hair'] = dict(name=c.get('hair', '05'), flip=bool(np.prod(g) < 0), pos=put(Hh, 'pos')); m['height'] = 1.78
    meta['cast'][cid] = m
def strands(h):
    """0 at the root .. 1 at the tip of every lock, and a number for each lock"""
    p = list(range(len(h[0])))
    def f(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for q in h[2]:
        for a in q[1:]: p[f(a)] = f(q[0])
    X = (man[h[0]] * h[1][:, :3, None]).sum(1); R = np.array([f(i) for i in range(len(p))]); T = np.zeros(len(p)); I = np.zeros(len(p))
    for k, r_ in enumerate(np.unique(R)):
        i = np.where(R == r_)[0]; q = X[i] - X[i].mean(0); ax = np.linalg.svd(q, full_matrices=False)[2][0]; t = q @ ax; t = (t - t.min()) / max(1e-6, np.ptp(t)); top = np.array([0, 8.5, 0.]); a, b = X[i][t < .25].mean(0), X[i][t > .75].mean(0)
        if np.linalg.norm(a - top) > np.linalg.norm(b - top): t = 1 - t
        T[i] = t; I[i] = (k * 97) % 256
    return put(np.round(T * 255), np.uint8), put(I, np.uint8)
meta['hair'] = {n: dict(zip(('t', 'lock'), strands(h)), n=len(h[0]), index=put(np.array(tri(h[2])).ravel(), np.uint16)) for n, h in hairs.items()}
os.makedirs(OUT, exist_ok=True); open(f'{OUT}/hero.bin', 'wb').write(blob); json.dump(meta, open(f'{OUT}/hero.json', 'w'), separators=(',', ':')); print('head verts', len(hv), 'tris', len(tri(hf)), 'bin', round(len(blob) / 1e6, 2), 'MB')
