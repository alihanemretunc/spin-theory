"""Step 3: writes the chosen rallies for the first-person mode.  python pick.py raw.json fits.json src/pov/data/rallies.json"""
import base64, json, sys
import numpy as np
RAW, FIT, OUT = sys.argv[1:4]
WANT = [('53HEdbN2GuE', 492, 'Fan Zhendong vs Lin Yun-Ju', 'WTT Champions Macao 2022, semi-final'), ('KPZErIKDnpI', 735, 'Truls Möregårdh vs Mattias Falck', 'WTT Champions Macao 2022'), ('c8ZZ2i2_xmo', 700, 'Kristian Karlsson vs Kanak Jha', 'WTT Champions Macao 2022'),
        ('wLqZ4xf6bAw', 1030, 'Ma Long vs Omar Assar', 'WTT Champions Frankfurt 2023'), ('wLqZ4xf6bAw', 6917, 'Dang Qiu vs Félix Lebrun', 'WTT Champions Frankfurt 2023'), ('un2RCvjQbbA', 705, 'Félix Lebrun vs Simon Gauzy', 'WTT Champions Frankfurt 2023'), ('Y6bB30mPxY8', 724, 'Mattias Falck vs Tomokazu Harimoto', 'WTT Champions Macao 2022'), ('SocQiMtlvbk', 1006, 'Lin Shidong vs Dang Qiu', 'WTT Champions Xinxiang 2023')]
def smooth(a, s):
    r = max(1, int(3 * s)); k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2); k /= k.sum(); p = np.concatenate([np.repeat(a[:1], r, 0), a, np.repeat(a[-1:], r, 0)]); return np.stack([np.convolve(p[:, i], k, 'valid') for i in range(a.shape[1])], 1)
raw = {r['clip']: r for r in json.load(open(RAW))}; out = []
for vid, t, who, event in WANT:
    f = next(f for f in json.load(open(FIT)) if f['id'] == vid and f['start'] == t); r = raw[f['clip']]; b = []
    for q in r['bodies']: a = np.asarray(q, float)[f['hits'][0]:]; b.append(smooth(a.reshape(len(a), -1), max(0.7, f['fps'] * 0.032)))
    out.append(dict(id=vid, start=t, title=who, event=event, fps=f['fps'], hand=f['hand'], shots=[{k: s[k] for k in ('t', 'who', 'T', 'p', 'v', 'w', 'land', 'top', 'side')} for s in f['shots']], frames=len(b[0]), bodies=[base64.b64encode(np.round(x * 1000).astype('<i2').tobytes()).decode() for x in b]))
json.dump(out, open(OUT, 'w', encoding='utf8'), ensure_ascii=False); print(len(out), 'rallies', [len(o['shots']) for o in out], 'worst error cm', [round(100 * next(f['worst'] for f in json.load(open(FIT)) if f['id'] == o['id'] and f['start'] == o['start'])) for o in out])
