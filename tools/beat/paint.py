"""Turns a photographed place (Poly Haven, CC0, .hdr panorama) into an anime background painting.

  python paint.py place_4k.hdr out.png [exposure] [warmth] [saturation]
"""
import struct, sys, zlib
import numpy as np
from scipy import ndimage as nd

def read_hdr(f):
    b = open(f, 'rb').read(); i = b.index(b'\n\n') + 2; j = b.index(b'\n', i); _, h, _, w = b[i:j].split(); h, w = int(h), int(w); p = j + 1; out = np.empty((h, w, 4), np.uint8); a = np.frombuffer(b, np.uint8)
    for y in range(h):
        assert a[p] == 2 and a[p + 1] == 2; p += 4
        for c in range(4):
            x = 0; row = np.empty(w, np.uint8)
            while x < w:
                n = int(a[p]); p += 1
                if n > 128: row[x:x + n - 128] = a[p]; p += 1; x += n - 128
                else: row[x:x + n] = a[p:p + n]; p += n; x += n
            out[y, :, c] = row
    e = np.ldexp(1.0, out[..., 3].astype(int) - 136); return (out[..., :3] * e[..., None]).astype(np.float32)

def write_png(f, im):
    h, w, _ = im.shape; raw = np.concatenate([np.zeros((h, 1), np.uint8), im.reshape(h, -1)], 1).tobytes(); ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(f, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 3)) + ch(b'IEND', b''))

blur = lambda a, s: nd.gaussian_filter(a, (s, s) + (0,) * (a.ndim - 2), mode=('nearest', 'wrap') + ('nearest',) * (a.ndim - 2), truncate=2.5)
lum = lambda c: c @ np.array([0.3, 0.59, 0.11], np.float32)

def brush(im, r):
    """Kuwahara filter with 8 soft sectors: every pixel takes the calmest patch next to it, as a flat brush would"""
    L = lum(im); best = np.zeros_like(im); ws = np.zeros(L.shape, np.float32); s = r * 0.55
    mI = blur(im, s); mL = blur(L, s); mQ = blur(L * L, s); var = np.maximum(mQ - mL * mL, 0)
    for k in range(8):
        a = k * np.pi / 4; dy, dx = int(round(np.sin(a) * r * 0.8)), int(round(np.cos(a) * r * 0.8)); v = np.roll(np.roll(var, dy, 0), dx, 1); w = 1 / (1e-5 + v) ** 2.2; w = np.minimum(w, 1e16).astype(np.float64)
        best = best + np.roll(np.roll(mI, dy, 0), dx, 1) * w[..., None]; ws = ws + w
    return (best / ws[..., None]).astype(np.float32)

if __name__ == '__main__':
    f, out = sys.argv[1:3]; ex, warm, sat = (float(x) for x in (sys.argv[3:6] + ['1', '0', '1.25'][len(sys.argv[3:6]):]))
    im = read_hdr(f); L = lum(im); mid = np.exp(np.log(L[300:1700] + 1e-4).mean()); im *= 0.2 * ex / mid
    hot = np.minimum(np.maximum(im - 1.2, 0), 14); im = im / (1 + 0.62 * im)                               # light sources are kept for the glow
    im = np.clip(im * 1.12, 0, 1) ** (1 / 2.2)
    im = brush(im, 9); im = brush(im, 5)
    L = lum(im)[..., None]; g = L; im = np.clip(g + (im - g) * sat * 1.12, 0, 1)
    # cel light: a gentle step between shadow and light, violet shadows, warm lights
    t = np.clip((L - 0.36) / 0.2, 0, 1); t = t * t * (3 - 2 * t); shade = np.array([0.74, 0.76, 1.06], np.float32); light = np.array([1.09 + 0.05 * warm, 1.03 + 0.01 * warm, 0.93 - 0.06 * warm], np.float32)
    im = im * (shade * (1 - t) + light * t) * (0.93 + 0.13 * t) + np.array([0.02, 0.012, 0.05], np.float32) * (1 - t)
    # the ink of the layout sheet
    d = blur(L[..., 0], 1.2) - blur(L[..., 0], 3.4); ink = np.clip(-d * 9 - 0.12, 0, 0.5)[..., None]; im = im * (1 - ink * 0.75) + np.array([0.13, 0.08, 0.2], np.float32) * ink * 0.75
    # glow of lamps and windows
    glow = blur(hot, 14) * 0.05 + blur(hot, 60) * 0.045; glow = glow / (1 + glow); im = 1 - (1 - np.clip(im, 0, 1)) * (1 - glow * np.array([1.0, 0.93 - 0.04 * warm, 0.78 - 0.1 * warm], np.float32))
    # paper: long soft strokes
    rng = np.random.default_rng(3); n = nd.gaussian_filter(rng.normal(size=L.shape[:2]).astype(np.float32), (1.2, 9), mode='wrap'); im = im * (1 + 0.014 * (n / n.std())[..., None])
    write_png(out, (np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)); print(out, im.shape, round(float(lum(im).mean()), 2))
