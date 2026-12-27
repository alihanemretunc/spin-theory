"""Pro stroke library: every measured hit, lined up on the moment of contact, cleaned with the hits most like it.

  python strokes.py raw.json fits.json strokes.json

A video has 25-30 pictures a second and the tracker is noisy, so one stroke alone is a blur. Hundreds of strokes,
each sampled at slightly different moments around the contact, together show the movement sharply.
Everything is stored as bone directions seen from behind the hitter (x right, y up, z back), mirrored to a right-hander.
"""
import json, sys
import numpy as np
RAW, FIT, OUT = sys.argv[1:4]
PAR = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]
SWAP = [0, 1, 2, 3, 4, 9, 10, 11, 12, 5, 6, 7, 8, 17, 18, 19, 20, 13, 14, 15, 16]          # left <-> right
TAU = np.arange(-11, 12) * 0.04                                                         # -0.44 .. 0.44 s
raw = {r['clip']: r for r in json.load(open(RAW))}; fits = json.load(open(FIT))
S = []
for f in fits:
    r = raw[f['clip']]; fps = r['fps']; t0 = r['hits'][0]
    for i, s in enumerate(f['shots']):
        w = s['who']; J = np.asarray(r['bodies'][w], float); n = len(J); c = t0 + s['t'] * fps; hand = f['hand'][w]; sg = 1 if w == 1 else -1
        P = J * [sg, 1, sg]                                                             # hitter on the near side
        ball = np.array(s['p']) * [sg, 1, sg]; v = np.array(s['v']) * [sg, 1, sg]
        if hand < 0: P = P[:, SWAP] * [-1, 1, 1]; ball = ball * [-1, 1, 1]; v = v * [-1, 1, 1]
        x = c + TAU * fps
        if x[0] < -fps * 0.45 or x[-1] > n - 1 + fps * 0.45: continue
        xi = np.clip(x, 0, n - 1.001); k = xi.astype(int); u = (xi - k)[:, None, None]; Q = P[k] * (1 - u) + P[k + 1] * u
        D = Q[:, 1:] - Q[:, [PAR[j] for j in range(1, 21)]]; L = np.linalg.norm(D, axis=2, keepdims=True); D = D / L
        cut = np.array([(0 <= a <= n - 1) for a in x])
        m = 11; sh = Q[m, 10] - Q[m, 6]; sh = sh / np.linalg.norm(sh); rel = ball - (Q[m, 10] + Q[m, 6]) / 2
        hip = (Q[m, 13] + Q[m, 17]) / 2; wr = Q[m, 12]
        speed = float(np.linalg.norm(v)); top = s['top']
        # forehand or backhand? The tracker misplaces bodies, so not the ball decides but the movement. Clustering all
        # attacks gives two clear groups: a forehand turns the trunk by 60-80 degrees and the hand crosses to the free
        # side; a backhand hardly turns and the hand opens to the racket side.
        def arm(q):
            c = Q[q, 10] - Q[q, 6]; yaw = np.arctan2(c[2], c[0]); w = Q[q, 12] - Q[q, 10]; return yaw, w[0] * np.cos(yaw) + w[2] * np.sin(yaw)
        (y0, x0), (y1, x1), (_, xc) = arm(7), arm(15), arm(11); turn = np.degrees(np.angle(np.exp(1j * (y0 - y1))))
        kind = 'serve' if i == 0 else 'touch' if speed < 7 and top < 170 else 'attack'
        score = (turn / 40 - (x1 - x0) / 0.15 - 0.9) if kind == 'attack' else xc - 0.15
        S.append(dict(clip=f['clip'], i=i, D=D, cut=cut, wing='fh' if score > 0 else 'bh', score=score, kind=kind,
                      h=float(ball[1]), speed=speed, reach=float(np.linalg.norm(wr - ball)), feet=(Q[m, [15, 19]] - hip)[:, [0, 2]], hipY=float(hip[1]), len=L.mean(0)[:, 0]))
print(len(S), 'hits', {k: sum(1 for s in S if s['wing'] + ' ' + s['kind'] == k) for k in sorted({s['wing'] + ' ' + s['kind'] for s in S})})
print('score histogram', np.histogram([q['score'] for q in S if q['kind'] == 'attack'], bins=12)[0].tolist())
print('bone lengths (cm)', np.round(100 * np.median([s['len'] for s in S], 0)).astype(int).tolist())
KEY = [5, 8, 11, 14, 17]; arm = np.ones(20); arm[[10, 11]] = 2.2; arm[[8, 9]] = 1.4; arm[[0, 1, 2]] = 1.6      # racket arm and trunk count more
feat = np.array([(s['D'][KEY] * arm[None, :, None]).reshape(-1) for s in S])
out = {}; spread = []
for a, s in enumerate(S):
    same = np.array([b for b, q in enumerate(S) if q['wing'] == s['wing'] and q['kind'] == s['kind']])
    d = np.linalg.norm(feat[same] - feat[a], axis=1) + 6 * abs(np.array([S[b]['h'] for b in same]) - s['h'])
    o = same[np.argsort(d)[:16]]; dd = np.sort(d)[:16]; w = np.exp(-0.5 * (dd / max(dd[min(6, len(dd) - 1)], 1e-6)) ** 2); w[0] = max(w[0], 0.3 * w[1:].sum())
    W = np.array([S[b]['cut'] * wi for b, wi in zip(o, w)])                                # frames outside a clip do not vote
    M = (np.array([S[b]['D'] for b in o]) * W[:, :, None, None]).sum(0); M /= np.maximum(np.linalg.norm(M, axis=2, keepdims=True), 1e-6)
    for _ in range(1):                                                                     # a touch of smoothing along time
        ok = np.abs(M).sum((1, 2)) > 1; g = np.flatnonzero(ok); M = M[g[np.abs(np.arange(23)[:, None] - g[None]).argmin(1)]]; T = M.copy(); T[1:-1] = 0.25 * M[:-2] + 0.5 * M[1:-1] + 0.25 * M[2:]; M = T / np.linalg.norm(T, axis=2, keepdims=True)
    ok = ~np.isnan(M).any((1, 2)) & (np.abs(M).sum((1, 2)) > 1); g = np.flatnonzero(ok)          # nobody measured before a serve: hold the first known pose
    M = M[g[np.abs(np.arange(23)[:, None] - g[None]).argmin(1)]]
    feet = np.average([S[b]['feet'] for b in o], axis=0, weights=w); spread.append(float(np.degrees(np.arccos(np.clip((M * s['D']).sum(2), -1, 1))).mean()))
    out[f"{s['clip']}#{s['i']}"] = dict(w=s['wing'], k=s['kind'], d=np.round(M * 127).astype(int).reshape(-1).tolist(), f=np.round(feet, 3).reshape(-1).tolist(), h=round(float(np.average([S[b]['hipY'] for b in o], weights=w)), 3))
json.dump(dict(tau=TAU.round(3).tolist(), len=np.median([s['len'] for s in S], 0).round(4).tolist(), strokes=out), open(OUT, 'w'))
j = lambda X: np.degrees(np.linalg.norm(np.diff(X, 2, axis=0), axis=2)).mean()
print('own movement kept: mean change', round(float(np.mean(spread)), 1), 'deg; shake before/after', round(float(np.mean([j(s['D']) for s in S])), 2), round(float(np.mean([j(np.array(out[f"{s['clip']}#{s['i']}"]['d']).reshape(23, 20, 3) / 127) for s in S])), 2))
